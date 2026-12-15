import asyncio
import json
import logging
import os
import sys

from fastapi import APIRouter, HTTPException

from app.cache import TTLCache
from app.tickers import clean_ticker

# Ensure /ml is importable when running from /backend
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", ".."))

router = APIRouter()
log = logging.getLogger(__name__)
_cache = TTLCache(ttl=300, max_entries=32)
METRICS_FILE = os.path.join(os.path.dirname(__file__), "..", "..", "..", "ml", "metrics_basket.json")


@router.get("/model-summary", summary="Saved walk-forward results for a fixed set of test tickers")
def model_summary():
    """Reads the saved evaluation file. Nothing is trained or recomputed here."""
    try:
        with open(METRICS_FILE) as f:
            saved = json.load(f)
        # The results for the feature set the live model actually uses.
        rows = saved["per_ticker"]["+".join(saved["selected_groups"])]
        keys = ("accuracy", "baseline_accuracy", "has_edge", "noise_band", "test_days")
        return {
            "generated_at": saved["generated_at"],
            "tickers": [{"ticker": t, **{k: rows[t][k] for k in keys}} for t in saved["basket"]],
        }
    except (OSError, ValueError, KeyError):
        log.exception("could not read saved model results")
        raise HTTPException(status_code=503, detail="No saved model test results are available.")


@router.get("/predict/{ticker}", summary="Next-day direction from a walk-forward-validated model")
async def predict(ticker: str):
    t = clean_ticker(ticker)
    try:
        from ml.model import predict_direction

        # Training (first request per ticker) and inference are blocking; keep them off the event loop.
        return await _cache.get_or_compute(t, lambda: asyncio.to_thread(predict_direction, t))
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception:
        log.exception("prediction failed for %s", t)
        raise HTTPException(status_code=500, detail="The model could not run for this ticker. Try again in a minute.")
