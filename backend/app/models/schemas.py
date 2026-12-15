from pydantic import BaseModel
from typing import Dict, List, Optional


class PricePoint(BaseModel):
    date: str
    close: float
    ma5: Optional[float] = None
    ma10: Optional[float] = None


class StockResponse(BaseModel):
    ticker: str
    company_name: str
    current_price: float
    price_change_pct: float
    prices: List[PricePoint]


class Headline(BaseModel):
    title: str
    url: str
    source: str
    published_at: str
    sentiment: str
    score: float
    probs: Optional[Dict[str, float]] = None
    contribution: Optional[float] = None


class DailySentiment(BaseModel):
    date: str
    avg_score: float
    count: int


class SentimentResponse(BaseModel):
    ticker: str
    company_name: Optional[str] = None
    model: Optional[str] = None
    model_note: Optional[str] = None
    count: int
    relevance_checked: bool = True  # False when the company name couldn't be looked up
    left_out: int = 0  # headlines dropped because they don't name the company
    missing_sources: List[str] = []  # news sources that failed, so fewer headlines than usual
    avg_score: Optional[float] = None
    pct_positive: Optional[float] = None
    pct_neutral: Optional[float] = None
    pct_negative: Optional[float] = None
    headlines: List[Headline]
    top_headlines: List[Headline]
    daily: List[DailySentiment]
    message: Optional[str] = None


class PredictionResponse(BaseModel):
    ticker: str
    prediction: str
    confidence: float
    direction: str
