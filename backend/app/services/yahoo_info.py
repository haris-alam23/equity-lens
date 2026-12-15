"""Yahoo's company details (name, market cap, P/E) for a ticker, fetched once and cached.

Both the key numbers and the news relevance filter need these. The call can fail on a hosted
server (Yahoo may refuse or rate-limit a data-center address), so the real error is logged and
returned as a short code instead of being swallowed.
"""
import logging
import time
from typing import Any, Dict, Optional, Tuple

import yfinance as yf

log = logging.getLogger(__name__)

OK_TTL = 6 * 3600  # company details rarely change
FAIL_TTL = 120  # a failure is retried soon, but not on every request
MAX_ENTRIES = 64
_cache: Dict[str, Tuple[float, Dict[str, Any], Optional[str]]] = {}


def _describe(exc: Exception) -> str:
    """The error as it would appear in a log: class, HTTP status if there is one, and the message."""
    status = getattr(getattr(exc, "response", None), "status_code", None)
    return f"{type(exc).__name__}{f' (HTTP {status})' if status else ''}: {str(exc)[:300]}"


def get_info(ticker: str) -> Tuple[Dict[str, Any], Optional[str]]:
    """Returns (details, error). `error` is None on success, else the error class name
    (for example "YFRateLimitError"), or "EmptyResponse" if Yahoo answered with nothing."""
    hit = _cache.get(ticker)
    if hit and time.time() - hit[0] < (FAIL_TTL if hit[2] else OK_TTL):
        return hit[1], hit[2]

    info: Dict[str, Any] = {}
    error: Optional[str] = None
    try:
        info = yf.Ticker(ticker).info or {}
        if not info:
            error = "EmptyResponse"
            log.warning("Yahoo company details for %s: answered with no fields", ticker)
        elif not any(info.get(k) is not None for k in ("longName", "shortName", "marketCap", "trailingPE")):
            error = "EmptyResponse"
            log.warning("Yahoo company details for %s: answered with %d fields but no name or market data", ticker, len(info))
    except Exception as exc:
        info, error = {}, type(exc).__name__
        log.warning("Yahoo company details for %s failed: %s", ticker, _describe(exc))

    _cache[ticker] = (time.time(), info, error)
    while len(_cache) > MAX_ENTRIES:  # oldest first
        _cache.pop(next(iter(_cache)))
    return info, error
