"""
Feature engineering for the EquityLens model.

One function, `make_features`, computes every feature from price history. Training and live
prediction both use it, so the two cannot drift apart. A row for day t uses only data up to the
close of day t. The target for day t is whether the close on day t+1 is higher than the close on
day t, so the final row has no target and is never used for training.
"""
import time
from datetime import datetime, time as dtime
from typing import Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
import yfinance as yf

# Candidate features, grouped so evaluate_features.py can test each group out of sample.
FEATURE_GROUPS: Dict[str, List[str]] = {
    "base": [
        "daily_return",
        "ma5_ratio",
        "ma10_ratio",
        "volatility_5d",
        "momentum_3d",
        "momentum_10d",
        "volume_ratio",
    ],
    "rsi": ["rsi_14"],
    "macd": ["macd_hist_pct"],
    "volume_change": ["volume_change_1d"],
    "market": ["mkt_return_1d", "mkt_momentum_5d"],
}

# The set the model actually uses. Chosen by ml/evaluate_features.py; see ml/metrics_basket.json.
SELECTED_GROUPS = ["base"]
FEATURE_COLS: List[str] = [c for g in SELECTED_GROUPS for c in FEATURE_GROUPS[g]]

ALL_FEATURES: List[str] = [c for cols in FEATURE_GROUPS.values() for c in cols]

MARKET_TICKER = "SPY"
_NY = ZoneInfo("America/New_York")


def _rsi(close: pd.Series, period: int = 14) -> pd.Series:
    delta = close.diff()
    gain = delta.clip(lower=0).ewm(alpha=1 / period, min_periods=period, adjust=False).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1 / period, min_periods=period, adjust=False).mean()
    rs = gain / loss.replace(0, np.nan)
    return 100 - 100 / (1 + rs)


def _day_index(df: pd.DataFrame) -> pd.DatetimeIndex:
    return pd.DatetimeIndex(df.index).tz_localize(None).normalize()


def make_features(hist: pd.DataFrame, market: Optional[pd.DataFrame] = None) -> pd.DataFrame:
    """Compute all candidate features for every day in `hist` (needs Close and Volume).

    Rows with missing values (the warm-up period) are dropped. The last row is the latest day and
    is kept: it is what live prediction uses.
    """
    close, volume = hist["Close"], hist["Volume"]
    out = pd.DataFrame(index=hist.index)

    ret = close.pct_change()
    out["daily_return"] = ret
    out["ma5_ratio"] = close / close.rolling(5).mean()
    out["ma10_ratio"] = close / close.rolling(10).mean()
    out["volatility_5d"] = ret.rolling(5).std()
    out["momentum_3d"] = close.pct_change(3)
    out["momentum_10d"] = close.pct_change(10)
    out["volume_ratio"] = volume / volume.rolling(5).mean()

    out["rsi_14"] = _rsi(close)
    macd = close.ewm(span=12, adjust=False).mean() - close.ewm(span=26, adjust=False).mean()
    out["macd_hist_pct"] = (macd - macd.ewm(span=9, adjust=False).mean()) / close
    out["volume_change_1d"] = volume.pct_change()

    if market is not None:
        m = market["Close"].copy()
        m.index = _day_index(market)
        mret = m.pct_change()
        mmom = m.pct_change(5)
        days = _day_index(hist)
        out["mkt_return_1d"] = mret.reindex(days).to_numpy()
        out["mkt_momentum_5d"] = mmom.reindex(days).to_numpy()
    else:
        out["mkt_return_1d"] = np.nan
        out["mkt_momentum_5d"] = np.nan

    return out.replace([np.inf, -np.inf], np.nan)


def build_dataset(
    hist: pd.DataFrame, market: Optional[pd.DataFrame], cols: List[str]
) -> Tuple[pd.DataFrame, pd.Series]:
    """Training rows: features for day t, target = close(t+1) > close(t).

    The final day has no next close, so it is dropped *before* the target is built. (Building the
    target first turns NaN > x into False, which silently labels the last row as "down".)
    """
    feats = make_features(hist, market)[cols]
    close = hist["Close"]
    nxt = close.shift(-1)
    df = feats.copy()
    df["target"] = (nxt > close).astype(int)
    df = df[nxt.notna()].dropna()
    return df[cols], df["target"]


def latest_row(hist: pd.DataFrame, market: Optional[pd.DataFrame], cols: List[str]) -> pd.DataFrame:
    """Features for the most recent complete day, for live prediction."""
    feats = make_features(hist, market)[cols].dropna()
    if feats.empty:
        raise ValueError("Not enough price history to compute features.")
    return feats.iloc[[-1]]


def drop_incomplete_bar(hist: pd.DataFrame, now: Optional[datetime] = None) -> pd.DataFrame:
    """yfinance includes today's in-progress bar during market hours. Its volume is partial, which
    never happens in training rows, so live prediction uses the last completed day instead."""
    now = (now or datetime.now(_NY)).astimezone(_NY)
    last = pd.Timestamp(hist.index[-1])
    last_day = last.date() if last.tzinfo is None else last.tz_convert(_NY).date()
    is_weekday = now.weekday() < 5
    before_close = now.time() < dtime(16, 0)
    if last_day == now.date() and is_weekday and before_close:
        return hist.iloc[:-1]
    return hist


_hist_cache: Dict[Tuple[str, str], Tuple[float, pd.DataFrame]] = {}
HIST_TTL = 900
HIST_CACHE_MAX = 12


def fetch_history(ticker: str, period: str = "5y") -> pd.DataFrame:
    key = (ticker, period)
    hit = _hist_cache.get(key)
    if hit and time.time() - hit[0] < HIST_TTL:
        return hit[1]
    hist = yf.Ticker(ticker).history(period=period)
    if hist.empty:
        raise ValueError(f"No price data found for ticker '{ticker}'.")
    hist = hist[["Close", "Volume"]].dropna()
    _hist_cache[key] = (time.time(), hist)
    while len(_hist_cache) > HIST_CACHE_MAX:  # oldest first; keeps memory bounded
        _hist_cache.pop(next(iter(_hist_cache)))
    return hist
