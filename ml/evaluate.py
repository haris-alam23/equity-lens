"""Walk-forward evaluation for next-day direction models.

Expanding window: each fold trains on everything before its test block and tests on the next
block, so the model is never scored on days it could have seen. The baseline in each fold is
"always predict the most common class in that fold's training data".
"""
from typing import Callable, Dict, Any

import numpy as np
import pandas as pd
from sklearn.model_selection import TimeSeriesSplit

N_SPLITS = 5


def noise_band(n_days: int) -> float:
    """Approximate 95% binomial noise on an accuracy measured over n_days coin-flip-like days."""
    return 1.96 * float(np.sqrt(0.25 / n_days))


def walk_forward(X: pd.DataFrame, y: pd.Series, make_model: Callable, n_splits: int = N_SPLITS) -> Dict[str, Any]:
    accs, bases, sizes = [], [], []
    for train_idx, test_idx in TimeSeriesSplit(n_splits=n_splits).split(X):
        model = make_model()
        model.fit(X.iloc[train_idx], y.iloc[train_idx])
        pred = model.predict(X.iloc[test_idx])
        majority = int(y.iloc[train_idx].mean() >= 0.5)
        accs.append(float((pred == y.iloc[test_idx].to_numpy()).mean()))
        bases.append(float((y.iloc[test_idx].to_numpy() == majority).mean()))
        sizes.append(len(test_idx))

    test_days = int(sum(sizes))
    acc, base = float(np.mean(accs)), float(np.mean(bases))
    band = noise_band(test_days)
    return {
        "accuracy": round(acc, 4),
        "accuracy_fold_std": round(float(np.std(accs)), 4),
        "baseline_accuracy": round(base, 4),
        "edge": round(acc - base, 4),
        "noise_band": round(band, 4),
        "has_edge": bool(acc - base > band),
        "n_folds": len(sizes),
        "test_days": test_days,
        "fold_accuracies": [round(a, 4) for a in accs],
    }


def verdict(ev: Dict[str, Any]) -> str:
    edge_pts = ev["edge"] * 100
    if ev["has_edge"]:
        return (
            f"Beat the baseline by {edge_pts:.1f} points over {ev['test_days']} test days, "
            f"more than the ±{ev['noise_band'] * 100:.1f} point noise band. Still a weak, unproven signal."
        )
    return (
        f"No reliable edge over the baseline: {ev['accuracy'] * 100:.1f}% vs {ev['baseline_accuracy'] * 100:.1f}% "
        f"over {ev['test_days']} test days (noise is about ±{ev['noise_band'] * 100:.1f} points)."
    )
