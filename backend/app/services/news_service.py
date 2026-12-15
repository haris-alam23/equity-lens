"""Free news sources, no API key: yfinance's news feed and Google News RSS.

Every function here returns real items or an empty list. There is no fallback
content: if both sources fail or return nothing, the caller gets [].
"""
import re
import time
import logging
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any, Dict, List, Optional
from urllib.parse import quote_plus

import feedparser
import httpx
import yfinance as yf

from app.services import yahoo_info

log = logging.getLogger(__name__)

GOOGLE_NEWS_URL = "https://news.google.com/rss/search?q={q}&hl=en-US&gl=US&ceid=US:en"
HTTP_HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; EquityLens/1.0)"}


class NewsUnavailable(Exception):
    """A news source failed and nothing came back, so we don't know whether there is news."""


def _iso(dt: Optional[datetime]) -> str:
    if dt is None:
        return ""
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _normalize_title(title: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", title.lower()).strip()


def parse_yfinance_news(items: List[Dict[str, Any]]) -> List[Dict[str, str]]:
    """Handle both yfinance news shapes (new nested `content`, old flat)."""
    out = []
    for item in items or []:
        content = item.get("content") if isinstance(item.get("content"), dict) else None
        if content:
            title = content.get("title") or ""
            url = (
                (content.get("canonicalUrl") or {}).get("url")
                or (content.get("clickThroughUrl") or {}).get("url")
                or ""
            )
            source = (content.get("provider") or {}).get("displayName") or "Yahoo Finance"
            pub = content.get("pubDate") or ""
            try:
                published = _iso(datetime.fromisoformat(pub.replace("Z", "+00:00"))) if pub else ""
            except ValueError:
                published = ""
        else:
            title = item.get("title") or ""
            url = item.get("link") or ""
            source = item.get("publisher") or "Yahoo Finance"
            ts = item.get("providerPublishTime")
            published = _iso(datetime.fromtimestamp(ts, tz=timezone.utc)) if ts else ""
        if title and url:
            out.append({"title": title.strip(), "url": url, "source": source, "published_at": published})
    return out


def parse_google_news(xml_text: str) -> List[Dict[str, str]]:
    feed = feedparser.parse(xml_text)
    out = []
    for e in feed.entries:
        title = (e.get("title") or "").strip()
        source = ((e.get("source") or {}).get("title") or "").strip()
        # Google appends " - Source" to titles; strip it so dedupe and scoring see the headline only.
        if source and title.endswith(f" - {source}"):
            title = title[: -len(source) - 3].rstrip()
        published = ""
        if e.get("published"):
            try:
                published = _iso(parsedate_to_datetime(e["published"]))
            except (TypeError, ValueError):
                published = ""
        url = e.get("link") or ""
        if title and url:
            out.append({"title": title, "url": url, "source": source or "Google News", "published_at": published})
    return out


def dedupe(items: List[Dict[str, str]]) -> List[Dict[str, str]]:
    seen, out = set(), []
    for it in items:
        key = _normalize_title(it["title"])
        if key and key not in seen:
            seen.add(key)
            out.append(it)
    return out


def fetch_yfinance_news(ticker: str) -> Optional[List[Dict[str, str]]]:
    """None means the source failed; [] means it answered with no news."""
    try:
        return parse_yfinance_news(yf.Ticker(ticker).news)
    except Exception as exc:
        log.warning("yfinance news failed for %s: %s", ticker, exc)
        return None


def fetch_google_news(ticker: str, company_name: Optional[str]) -> Optional[List[Dict[str, str]]]:
    terms = f'"{company_name}" OR {ticker}' if company_name and company_name.upper() != ticker else ticker
    query = f"({terms}) stock when:30d"
    try:
        r = httpx.get(
            GOOGLE_NEWS_URL.format(q=quote_plus(query)),
            headers=HTTP_HEADERS,
            timeout=10.0,
            follow_redirects=True,
        )
        r.raise_for_status()
        return parse_google_news(r.text)
    except Exception as exc:
        log.warning("Google News RSS failed for %s: %s", ticker, exc)
        return None


def get_company_name(ticker: str) -> Optional[str]:
    info, _ = yahoo_info.get_info(ticker)  # failures are logged there
    return info.get("shortName") or info.get("longName")


_news_cache: Dict[str, Any] = {}
NEWS_TTL_SECONDS = 600
PARTIAL_TTL_SECONDS = 120  # one source failed: try again sooner, but don't hammer it
NEWS_CACHE_MAX = 12


def fetch_news(ticker: str) -> Dict[str, Any]:
    """Return {company_name, items, missing} with deduped items, newest first.

    `missing` names the sources that failed. Cached 10 minutes, or 2 if a source failed."""
    hit = _news_cache.get(ticker)
    if hit and time.time() - hit[0] < (PARTIAL_TTL_SECONDS if hit[1]["missing"] else NEWS_TTL_SECONDS):
        return hit[1]

    company = get_company_name(ticker)
    sources = [fetch_yfinance_news(ticker), fetch_google_news(ticker, company)]
    items = dedupe([item for src in sources if src for item in src])
    if not items and any(src is None for src in sources):
        raise NewsUnavailable("News sources could not be reached, so sentiment is unknown. Try again in a minute.")
    items.sort(key=lambda i: i["published_at"], reverse=True)
    missing = [n for n, src in zip(("Yahoo Finance", "Google News"), sources) if src is None]
    result = {"company_name": company, "items": items, "missing": missing}
    # Don't cache empty results: they are usually a transient source failure.
    if items:
        _news_cache[ticker] = (time.time(), result)
        while len(_news_cache) > NEWS_CACHE_MAX:  # oldest first; keeps memory bounded
            _news_cache.pop(next(iter(_news_cache)))
    return result
