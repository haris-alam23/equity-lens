import asyncio
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from app.services import news_service, nlp
from app.services.relevance import company_aliases, names_company

# 30 per stock keeps scoring time and memory low enough for a 0.1 CPU, 512 MB server. Older days
# are picked one day at a time, newest first; the daily cap stops one busy day filling the set.
MAX_HEADLINES = 30
RECENT_SLOTS = 6  # of those, up to this many are kept for the last 24 hours, so "today" has more than one headline
MAX_PER_DAY = 8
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


def select_spread(items: List[Dict], n: int, per_day: Optional[int] = None) -> List[Dict]:
    """Pick up to n items spread across days: newest from each day in turn, so a busy
    news day can't crowd out the rest of the 30-day window. Result is newest first."""
    by_day = defaultdict(list)
    for it in items:  # items arrive newest first
        by_day[market_day(it["published_at"]) or ""].append(it)
    days = sorted(by_day, reverse=True)
    picked: List[Dict] = []
    depth = 0
    while len(picked) < n and depth != per_day and any(len(by_day[d]) > depth for d in days):
        for d in days:
            if len(by_day[d]) > depth and len(picked) < n:
                picked.append(by_day[d][depth])
        depth += 1
    return sorted(picked, key=lambda i: i["published_at"], reverse=True)


def pick_headlines(items: List[Dict], now: datetime, n: int = MAX_HEADLINES, recent_slots: int = RECENT_SLOTS) -> List[Dict]:
    """Choose up to n headlines: the newest few from the last 24 hours, the rest spread across earlier days.

    Slots the older days can't fill go back to the last 24 hours, so a stock with little history keeps its news.
    Result is newest first."""
    cutoff = now - timedelta(hours=24)

    def is_recent(it):
        dt = _parse(it["published_at"])
        if dt is not None and dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt is not None and cutoff <= dt <= now

    recent = [i for i in items if is_recent(i)]  # items arrive newest first
    older = [i for i in items if not is_recent(i)]
    reserved = recent[:recent_slots]
    picked = reserved + select_spread(older, n - len(reserved), MAX_PER_DAY)
    if len(picked) < n:
        picked += recent[len(reserved): len(reserved) + n - len(picked)]
    return sorted(picked, key=lambda i: i["published_at"], reverse=True)


def relevant_news(ticker: str):
    """Fetch news and keep the headlines that name the company. Returns (news, named, checked)."""
    news = news_service.fetch_news(ticker)
    aliases = company_aliases(ticker, news["company_name"])
    # Without a company name a ticker-only match would drop nearly everything and look like
    # "no news", so in that case nothing is filtered and the response says so.
    checked = bool(aliases)
    named = [i for i in news["items"] if names_company(i["title"], ticker, aliases)] if checked else news["items"]
    return news, named, checked


def _analyze_sync(ticker: str) -> Dict[str, Any]:
    news, named, checked = relevant_news(ticker)
    items = pick_headlines(named, datetime.now(timezone.utc))

    base = {
        "ticker": ticker,
        "company_name": news["company_name"],
        "relevance_checked": checked,
        "left_out": len(news["items"]) - len(named),
        "missing_sources": news.get("missing", []),
    }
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
            "message": "No recent headlines name this company" if news["items"] else "No recent news found",
        }

    scored = nlp.score_texts([i["title"] for i in items])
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
