import asyncio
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
