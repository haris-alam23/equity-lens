"""
Next-day price direction model.

Per-ticker Random Forest. Metrics come from walk-forward validation (ml/evaluate.py), not from a
single split. The final model served for live predictions is fit on all available history.
"""
import json
import os
import pickle
import threading
from datetime import datetime, timedelta, timezone
from typing import Any, Dict

from sklearn.ensemble import RandomForestClassifier

from ml.evaluate import verdict, walk_forward
from ml.resources import HEAVY
from ml.features import (
    FEATURE_COLS,
    MARKET_TICKER,
    build_dataset,
    drop_incomplete_bar,
    fetch_history,
    latest_row,
)

_MODEL_DIR = os.path.dirname(__file__)
HISTORY_PERIOD = "5y"
MAX_AGE = timedelta(days=7)

FEATURE_LABELS: Dict[str, str] = {
    "daily_return": "Daily Return",
    "ma5_ratio": "MA5 Ratio",
    "ma10_ratio": "MA10 Ratio",
    "volatility_5d": "5d Volatility",
    "momentum_3d": "3d Momentum",
    "momentum_10d": "10d Momentum",
    "volume_ratio": "Volume Ratio",
    "rsi_14": "RSI (14)",
    "macd_hist_pct": "MACD Histogram",
    "volume_change_1d": "Volume Change",
    "mkt_return_1d": "Market Return (SPY)",
    "mkt_momentum_5d": "Market 5d Momentum (SPY)",
}


def make_model() -> RandomForestClassifier:
    # Fixed, untuned settings. n_jobs=1: the server runs one worker with a small memory budget.
    return RandomForestClassifier(
        n_estimators=100, max_depth=4, min_samples_leaf=20, random_state=42, n_jobs=1
    )


def _path(ticker: str, kind: str) -> str:
    safe = "".join(c for c in ticker if c.isalnum() or c in "-.^=")
    return os.path.join(_MODEL_DIR, f"saved_{kind}_{safe}.{'pkl' if kind == 'model' else 'json'}")


def _complete_history(ticker: str, period: str = HISTORY_PERIOD):
    """Price history without today's in-progress bar, used for both training and live prediction."""
    return drop_incomplete_bar(fetch_history(ticker, period))


def _market_for(ticker: str):
    return _complete_history(MARKET_TICKER)


def train_model(ticker: str, period: str = HISTORY_PERIOD) -> Dict[str, Any]:
    """Evaluate with walk-forward validation, fit the final model on all data, persist both."""
    hist = _complete_history(ticker, period)
    market = _market_for(ticker)
    X, y = build_dataset(hist, market, FEATURE_COLS)
    if len(X) < 300:
        raise ValueError(f"Only {len(X)} usable days of history for {ticker}; need at least 300 to test the model.")

    with HEAVY:  # one heavy job at a time (see ml/resources.py)
        evaluation = walk_forward(X, y, make_model)
        model = make_model().fit(X, y)
    evaluation["verdict"] = verdict(evaluation)
    meta = {
        "ticker": ticker,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "features": FEATURE_COLS,
        "training_days": len(X),
        "pct_up_days": round(float(y.mean()), 4),
        "evaluation": evaluation,
    }
    with open(_path(ticker, "model"), "wb") as f:
        pickle.dump(model, f)
    with open(_path(ticker, "meta"), "w") as f:
        json.dump(meta, f, indent=2)
    return meta


_locks: Dict[str, threading.Lock] = {}
_cache: Dict[str, Any] = {}


CACHE_MAX = 8  # models kept in memory; others reload from disk


def _put(ticker: str, value) -> None:
    _cache.pop(ticker, None)
    _cache[ticker] = value
    while len(_cache) > CACHE_MAX:
        _cache.pop(next(iter(_cache)))


def _fresh(meta: Dict[str, Any]) -> bool:
    try:
        age = datetime.now(timezone.utc) - datetime.fromisoformat(meta["trained_at"])
    except (KeyError, ValueError):
        return False
    return age < MAX_AGE and meta.get("features") == FEATURE_COLS and "evaluation" in meta


def _load_or_train(ticker: str):
    if ticker in _cache and _fresh(_cache[ticker][1]):
        return _cache[ticker]
    lock = _locks.setdefault(ticker, threading.Lock())
    with lock:
        if ticker in _cache and _fresh(_cache[ticker][1]):
            return _cache[ticker]
        mp, jp = _path(ticker, "model"), _path(ticker, "meta")
        if os.path.exists(mp) and os.path.exists(jp):
            with open(jp) as f:
                meta = json.load(f)
            if _fresh(meta):
                with open(mp, "rb") as f:
                    _put(ticker, (pickle.load(f), meta))
                return _cache[ticker]
        meta = train_model(ticker)
        with open(_path(ticker, "model"), "rb") as f:
            _put(ticker, (pickle.load(f), meta))
        return _cache[ticker]


def predict_direction(ticker: str) -> Dict[str, Any]:
    model, meta = _load_or_train(ticker)

    X_live = latest_row(_complete_history(ticker), _market_for(ticker), FEATURE_COLS)

    proba = model.predict_proba(X_live)[0]
    prob_down, prob_up = round(float(proba[0]) * 100, 1), round(float(proba[1]) * 100, 1)
    direction = "Up" if prob_up >= prob_down else "Down"

    top = sorted(zip(FEATURE_COLS, model.feature_importances_), key=lambda x: x[1], reverse=True)[:5]
    ev = meta["evaluation"]
    return {
        "ticker": ticker,
        "prediction": direction,
        "direction": direction.lower(),
        "confidence": max(prob_up, prob_down),
        "prob_up": prob_up,
        "prob_down": prob_down,
        "as_of": str(X_live.index[-1].date()),
        "feature_importance": [
            {"feature": FEATURE_LABELS.get(c, c), "importance": round(float(i), 4)} for c, i in top
        ],
        "evaluation": {
            **ev,
            "training_days": meta["training_days"],
            "pct_up_days": meta["pct_up_days"],
            "trained_at": meta["trained_at"],
            "features": [FEATURE_LABELS.get(c, c) for c in meta["features"]],
        },
    }
