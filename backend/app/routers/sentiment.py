import logging

from fastapi import APIRouter, HTTPException

from app.cache import TTLCache
from app.models.schemas import SentimentResponse
from app.services.news_service import NewsUnavailable
from app.services.sentiment_service import get_sentiment_analysis
from app.tickers import clean_ticker

router = APIRouter()
log = logging.getLogger(__name__)
_cache = TTLCache(ttl=600, max_entries=24)


@router.get("/sentiment/{ticker}", response_model=SentimentResponse, summary="FinBERT news sentiment: all headlines, top movers, daily series")
async def get_sentiment(ticker: str):
    t = clean_ticker(ticker)
    try:
        return await _cache.get_or_compute(
            t,
            lambda: get_sentiment_analysis(t),
            # an empty or partial result is often a transient source problem
            cache_if=lambda r: r["count"] > 0 and not r["missing_sources"],
        )
    except NewsUnavailable as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception:
        log.exception("sentiment request failed for %s", t)
        raise HTTPException(status_code=500, detail="Sentiment analysis failed. Try again in a minute.")
