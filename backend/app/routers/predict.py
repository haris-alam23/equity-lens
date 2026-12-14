import sys
import os
import asyncio
from fastapi import APIRouter, HTTPException

# Ensure /ml is importable when running from /backend
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", ".."))

router = APIRouter()


@router.get("/predict/{ticker}", summary="Next-day direction from a walk-forward-validated model")
async def predict(ticker: str):
    try:
        from ml.model import predict_direction

        # Training (first request per ticker) and inference are blocking; keep them off the event loop.
        return await asyncio.to_thread(predict_direction, ticker.upper())
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Prediction failed: {str(e)}")
