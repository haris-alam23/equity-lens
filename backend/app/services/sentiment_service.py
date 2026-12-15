import asyncio
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List
from zoneinfo import ZoneInfo

from app.services import news_service, nlp

MAX_HEADLINES = 30
WINDOW_DAYS = 30
TOP_N = 5
# Days are US market days, the calendar the price data uses. Grouping by UTC would file
# evening news in New York under tomorrow.
MARKET_TZ = ZoneInfo("America/New_York")

FALLBACK_NOTE = (
    "FinBERT could not be loaded on the server, so these scores come from a small finance "
    "word list. They are rougher and have no class probabilities."
)


def _parse(ts: str):
    try:
        return datetime.fromisoformat(ts.replace("Z", "+00:00"))
    except (ValueError, AttributeError):
        return None


def market_day(ts: str):
    """The New York calendar date (YYYY-MM-DD) of a timestamp, or None if unreadable."""
    dt = _parse(ts)
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(MARKET_TZ).date().isoformat()


def build_daily_series(headlines: List[Dict], now: datetime) -> List[Dict]:
    """Average score per New York calendar day over the last 30 days. Days with no news are omitted."""
    cutoff = now - timedelta(days=WINDOW_DAYS)
    by_day = defaultdict(list)
    for h in headlines:
        dt = _parse(h["published_at"])
        if dt and dt >= cutoff:
            by_day[market_day(h["published_at"])].append(h["score"])
    return [
        {"date": d, "avg_score": round(sum(v) / len(v), 3), "count": len(v)}
        for d, v in sorted(by_day.items())
    ]


def summarize(headlines: List[Dict]) -> Dict[str, float]:
    total = len(headlines)
    counts = {k: sum(1 for h in headlines if h["sentiment"] == k) for k in ("positive", "neutral", "negative")}
    return {
        "avg_score": round(sum(h["score"] for h in headlines) / total, 3),
        "pct_positive": round(counts["positive"] / total * 100, 1),
        "pct_neutral": round(counts["neutral"] / total * 100, 1),
        "pct_negative": round(counts["negative"] / total * 100, 1),
    }


def select_spread(items: List[Dict], n: int) -> List[Dict]:
    """Pick up to n items spread across days: newest from each day in turn, so a busy
    news day can't crowd out the rest of the 30-day window. Result is newest first."""
    by_day = defaultdict(list)
    for it in items:  # items arrive newest first
        by_day[market_day(it["published_at"]) or ""].append(it)
    days = sorted(by_day, reverse=True)
    picked: List[Dict] = []
    depth = 0
    while len(picked) < n and any(len(by_day[d]) > depth for d in days):
        for d in days:
            if len(by_day[d]) > depth and len(picked) < n:
                picked.append(by_day[d][depth])
        depth += 1
    return sorted(picked, key=lambda i: i["published_at"], reverse=True)


def _analyze_sync(ticker: str) -> Dict[str, Any]:
    news = news_service.fetch_news(ticker)
    items = select_spread(news["items"], MAX_HEADLINES)

    base = {"ticker": ticker, "company_name": news["company_name"]}
    if not items:
        return {
            **base,
            "model": None,
            "model_note": None,
            "count": 0,
            "avg_score": None,
            "pct_positive": None,
            "pct_neutral": None,
            "pct_negative": None,
            "headlines": [],
            "top_headlines": [],
            "daily": [],
            "message": "No recent news found",
        }

    scored = nlp.score_texts([i["title"] for i in items], keys=[i["url"] or i["title"] for i in items])
    headlines = [
        {
            "title": i["title"],
            "url": i["url"],
            "source": i["source"],
            "published_at": i["published_at"],
            "sentiment": s["label"],
            "score": s["score"],
            "probs": s["probs"],
            # This headline's share of the average: score / number of headlines. They sum to avg_score.
            "contribution": round(s["score"] / len(items), 4),
        }
        for i, s in zip(items, scored["results"])
    ]

    top = sorted(headlines, key=lambda h: abs(h["score"]), reverse=True)[:TOP_N]
    return {
        **base,
        "model": scored["model"],
        "model_note": FALLBACK_NOTE if scored["model"] == "lexicon" else None,
        "count": len(headlines),
        **summarize(headlines),
        "headlines": headlines,
        "top_headlines": top,
        "daily": build_daily_series(headlines, datetime.now(timezone.utc)),
        "message": None,
    }


async def get_sentiment_analysis(ticker: str) -> Dict[str, Any]:
    # Network I/O and model inference are blocking; keep them off the event loop.
    return await asyncio.to_thread(_analyze_sync, ticker)
