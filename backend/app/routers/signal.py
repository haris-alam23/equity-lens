import asyncio
from fastapi import APIRouter, HTTPException
from app.services.signal_service import compute_signal
from app.services.sentiment_service import get_sentiment_analysis

router = APIRouter()


@router.get("/signal/{ticker}", summary="Market signal score (0–100) with Bullish/Neutral/Bearish label")
async def get_signal(ticker: str):
    try:
        sentiment = await get_sentiment_analysis(ticker.upper())
        return await asyncio.to_thread(
            compute_signal,
            ticker.upper(),
            # No news -> no sentiment. 0.0 here means "neutral input", not a measured score.
            sentiment["avg_score"] or 0.0,
            sentiment["pct_positive"] or 0.0,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Signal computation failed: {str(e)}")
