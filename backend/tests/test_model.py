from datetime import datetime
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
import pytest
from sklearn.dummy import DummyClassifier
from sklearn.linear_model import LogisticRegression

from ml.evaluate import noise_band, verdict, walk_forward
from ml.features import FEATURE_COLS, build_dataset, drop_incomplete_bar, latest_row, make_features


def synthetic_hist(n=400, seed=0):
    rng = np.random.default_rng(seed)
    close = 100 * np.exp(np.cumsum(rng.normal(0, 0.01, n)))
    idx = pd.bdate_range("2023-01-02", periods=n, tz="America/New_York")
    return pd.DataFrame({"Close": close, "Volume": rng.integers(1_000_000, 2_000_000, n).astype(float)}, index=idx)


def test_last_row_is_dropped_not_labeled_down():
    # Strictly rising prices: every day's next close is higher, so every target must be 1.
    # The old code labeled the final row 0 (NaN > x is False), which would show up here.
    idx = pd.bdate_range("2023-01-02", periods=120, tz="America/New_York")
    hist = pd.DataFrame({"Close": np.linspace(100, 200, 120), "Volume": np.full(120, 1e6)}, index=idx)
    X, y = build_dataset(hist, None, FEATURE_COLS)
    assert (y == 1).all()
    assert X.index.max() == idx[-2]  # the latest day has no next close, so it is not a training row


def test_target_uses_next_day_close():
    hist = synthetic_hist()
    X, y = build_dataset(hist, None, FEATURE_COLS)
    d = X.index[10]
    i = hist.index.get_loc(d)
    assert y.loc[d] == int(hist["Close"].iloc[i + 1] > hist["Close"].iloc[i])


def test_features_use_no_future_data():
    # Features for day t computed from history cut at t must equal that row computed from the full history.
    hist = synthetic_hist()
    full = make_features(hist)[FEATURE_COLS]
    cut = make_features(hist.iloc[:300])[FEATURE_COLS]
    pd.testing.assert_series_equal(cut.iloc[-1], full.iloc[299], check_names=False)


def test_live_row_matches_training_row_for_same_day():
    hist = synthetic_hist()
    train_X, _ = build_dataset(hist, None, FEATURE_COLS)
    live = latest_row(hist.iloc[:-1], None, FEATURE_COLS)  # as if hist[-2] were "today"
    np.testing.assert_allclose(live.iloc[0].to_numpy(), train_X.loc[live.index[0]].to_numpy())


def test_drop_incomplete_bar_only_during_market_hours():
    hist = synthetic_hist(n=5)
    ny = ZoneInfo("America/New_York")
    last = hist.index[-1]
    during = datetime(last.year, last.month, last.day, 11, 0, tzinfo=ny)
    after = datetime(last.year, last.month, last.day, 17, 0, tzinfo=ny)
    assert len(drop_incomplete_bar(hist, now=during)) == 4
    assert len(drop_incomplete_bar(hist, now=after)) == 5


def test_walk_forward_baseline_is_train_majority_and_noise_scores_no_edge():
    rng = np.random.default_rng(1)
    n = 1200
    X = pd.DataFrame(rng.normal(size=(n, 3)), columns=list("abc"))
    y = pd.Series((rng.random(n) < 0.55).astype(int))  # 55% up, features are pure noise
    ev = walk_forward(X, y, lambda: DummyClassifier(strategy="most_frequent"))
    assert ev["test_days"] == 1000 and ev["n_folds"] == 5
    assert ev["accuracy"] == pytest.approx(ev["baseline_accuracy"])
    assert not ev["has_edge"]
    assert ev["baseline_accuracy"] > 0.5
    assert "No reliable edge" in verdict(ev)


def test_walk_forward_detects_a_real_signal():
    rng = np.random.default_rng(2)
    n = 1200
    x = rng.normal(size=n)
    y = pd.Series((x + rng.normal(scale=0.5, size=n) > 0).astype(int))
    ev = walk_forward(pd.DataFrame({"x": x}), y, LogisticRegression)
    assert ev["has_edge"] and ev["edge"] > noise_band(ev["test_days"])
