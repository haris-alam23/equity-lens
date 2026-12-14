from fastapi import APIRouter, HTTPException
from app.services.sentiment_service import get_sentiment_analysis
from app.models.schemas import SentimentResponse

router = APIRouter()


@router.get("/sentiment/{ticker}", response_model=SentimentResponse, summary="FinBERT news sentiment: all headlines, top movers, daily series")
async def get_sentiment(ticker: str):
    try:
        return await get_sentiment_analysis(ticker.upper())
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Sentiment analysis failed: {str(e)}")
