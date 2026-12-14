import asyncio
import logging

from fastapi import APIRouter, HTTPException, Query

from app.cache import TTLCache
from app.services.stock_service import get_stock_data
from app.tickers import clean_ticker

router = APIRouter()
log = logging.getLogger(__name__)

VALID_PERIODS = {"7d", "1mo", "3mo", "6mo", "1y"}
_cache = TTLCache(ttl=60, max_entries=48)


@router.get("/stock/{ticker}", summary="Historical price data with moving averages, volume, RSI, and key stats")
async def get_stock(
    ticker: str,
    period: str = Query(default="3mo", description="History period: 7d | 1mo | 3mo | 6mo | 1y"),
):
    if period not in VALID_PERIODS:
        raise HTTPException(status_code=400, detail=f"Invalid period '{period}'. Choose from: {', '.join(sorted(VALID_PERIODS))}")
    t = clean_ticker(ticker)
    try:
        return await _cache.get_or_compute((t, period), lambda: asyncio.to_thread(get_stock_data, t, period))
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception:
        log.exception("stock request failed for %s", t)
        raise HTTPException(status_code=502, detail="Could not fetch price data right now. Try again in a minute.")
