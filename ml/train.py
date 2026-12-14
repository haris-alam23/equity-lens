"""
Standalone training and evaluation script. Run from the repo root.

    python -m ml.train           # SPY (default); also writes ml/saved_meta.json
    python -m ml.train AAPL
"""
import json
import os
import sys

from ml.model import train_model

if __name__ == "__main__":
    ticker = (sys.argv[1] if len(sys.argv) > 1 else "SPY").upper()
    print(f"Training and evaluating on {ticker}...")
    meta = train_model(ticker)
    ev = meta["evaluation"]
    print(f"Walk-forward over {ev['n_folds']} folds, {ev['test_days']} test days")
    print(f"  model accuracy:    {ev['accuracy'] * 100:.1f}%  (fold std {ev['accuracy_fold_std'] * 100:.1f})")
    print(f"  baseline accuracy: {ev['baseline_accuracy'] * 100:.1f}%  (always predict the training-set majority class)")
    print(f"  {ev['verdict']}")
    if ticker == "SPY":
        path = os.path.join(os.path.dirname(__file__), "saved_meta.json")
        with open(path, "w") as f:
            json.dump(meta, f, indent=2)
        print(f"Wrote {path}")
