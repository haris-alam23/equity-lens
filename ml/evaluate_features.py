"""Which feature groups help out of sample?  Usage (from repo root): python -m ml.evaluate_features

Selection rule, fixed before the first run: add a group to the base set only if it raises the mean
walk-forward edge (accuracy minus baseline) across the basket by at least 0.5 points AND improves
the edge on at least 8 of the 12 tickers. Results are written to ml/metrics_basket.json.

Caveat: the final per-ticker evaluation reuses the same history, so choosing among six candidate
sets leaves a small selection bias. It is not zero.
"""
import json
import os
from datetime import datetime, timezone

import numpy as np

from ml.evaluate import walk_forward
from ml.features import FEATURE_GROUPS, MARKET_TICKER, build_dataset, drop_incomplete_bar, fetch_history
from ml.model import HISTORY_PERIOD, make_model

BASKET = ["SPY", "AAPL", "MSFT", "NVDA", "TSLA", "JPM", "XOM", "PFE", "KO", "AMZN", "GOOGL", "WMT"]
MIN_MEAN_GAIN = 0.005
MIN_TICKERS_IMPROVED = 8

CANDIDATES = {
    "base": ["base"],
    "base+rsi": ["base", "rsi"],
    "base+macd": ["base", "macd"],
    "base+volume_change": ["base", "volume_change"],
    "base+market": ["base", "market"],
    "all": list(FEATURE_GROUPS),
}


def main() -> None:
    market = drop_incomplete_bar(fetch_history(MARKET_TICKER, HISTORY_PERIOD))
    per = {name: {} for name in CANDIDATES}
    for t in BASKET:
        hist = drop_incomplete_bar(fetch_history(t, HISTORY_PERIOD))
        for name, groups in CANDIDATES.items():
            cols = [c for g in groups for c in FEATURE_GROUPS[g]]
            X, y = build_dataset(hist, market, cols)
            per[name][t] = walk_forward(X, y, make_model)
        print(t, {n: per[n][t]["edge"] for n in CANDIDATES}, flush=True)

    summary = {}
    for name in CANDIDATES:
        edges = [per[name][t]["edge"] for t in BASKET]
        summary[name] = {
            "mean_accuracy": round(float(np.mean([per[name][t]["accuracy"] for t in BASKET])), 4),
            "mean_baseline": round(float(np.mean([per[name][t]["baseline_accuracy"] for t in BASKET])), 4),
            "mean_edge": round(float(np.mean(edges)), 4),
            "tickers_with_reliable_edge": int(sum(per[name][t]["has_edge"] for t in BASKET)),
            "tickers_improved_vs_base": int(sum(per[name][t]["edge"] > per["base"][t]["edge"] for t in BASKET)),
        }
    selected = ["base"]
    for g in ["rsi", "macd", "volume_change", "market"]:
        s = summary[f"base+{g}"]
        gain = s["mean_edge"] - summary["base"]["mean_edge"]
        if gain >= MIN_MEAN_GAIN and s["tickers_improved_vs_base"] >= MIN_TICKERS_IMPROVED:
            selected.append(g)

    out = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "basket": BASKET,
        "history": HISTORY_PERIOD,
        "rule": f"add group if mean edge gain >= {MIN_MEAN_GAIN} and improved on >= {MIN_TICKERS_IMPROVED}/{len(BASKET)} tickers",
        "summary": summary,
        "selected_groups": selected,
        "per_ticker": {n: {t: {k: v for k, v in r.items() if k != "fold_accuracies"} for t, r in d.items()} for n, d in per.items()},
    }
    path = os.path.join(os.path.dirname(__file__), "metrics_basket.json")
    with open(path, "w") as f:
        json.dump(out, f, indent=2)
    print(json.dumps({"summary": summary, "selected_groups": selected}, indent=2))


if __name__ == "__main__":
    main()
