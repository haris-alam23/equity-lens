"""Market size and P/E from SEC filings, for when Yahoo's company details are not available.

Free, no key. The SEC asks automated clients to declare who they are, so requests carry a contact
taken from the SEC_CONTACT_EMAIL setting. It is never written into the code or the logs, and the
whole feature stays off until it is set.

  shares outstanding  the cover page of the latest 10-K or 10-Q (a count as of that date)
  earnings per share  diluted EPS over the last 12 months, from the latest annual figure plus the
                      year to date minus the same part of the year before (or just the annual
                      figure when the pieces aren't all there)

Both are adjusted for stock splits that happened after the filing, and both are estimates: shares
can be up to three months old. Anything that can't be found stays empty. Nothing is guessed.
"""
import logging
import os
import time
from datetime import date
from typing import Any, Dict, List, Optional, Tuple

import httpx

log = logging.getLogger(__name__)

CONTACT_ENV = "SEC_CONTACT_EMAIL"
MAP_URL = "https://www.sec.gov/files/company_tickers.json"
CONCEPT_URL = "https://data.sec.gov/api/xbrl/companyconcept/CIK{cik:010d}/{taxonomy}/{tag}.json"
TIMEOUT = 10.0

OK_TTL = 12 * 3600  # filings change a few times a year
FAIL_TTL = 300
MAP_TTL = 24 * 3600
MAX_ENTRIES = 64

_ticker_ciks: Dict[str, int] = {}
_ticker_ciks_at = 0.0
_facts: Dict[str, Tuple[float, Dict[str, Any]]] = {}


def enabled() -> bool:
    return bool(os.environ.get(CONTACT_ENV, "").strip())


def _get_json(url: str) -> Optional[Any]:
    """The JSON at a SEC address, or None if the SEC has no such fact (404)."""
    r = httpx.get(
        url,
        headers={"User-Agent": f"EquityLens {os.environ[CONTACT_ENV].strip()}", "Accept-Encoding": "gzip, deflate"},
        timeout=TIMEOUT,
        follow_redirects=True,
    )
    if r.status_code == 404:
        return None
    r.raise_for_status()
    return r.json()


def parse_ticker_map(data: Dict[str, Any]) -> Dict[str, int]:
    """The SEC's company_tickers.json: {"0": {"cik_str": 320193, "ticker": "AAPL", ...}, ...}."""
    return {str(v["ticker"]).upper(): int(v["cik_str"]) for v in data.values() if v.get("ticker") and v.get("cik_str")}


def _cik(ticker: str) -> Optional[int]:
    global _ticker_ciks, _ticker_ciks_at
    if not _ticker_ciks or time.time() - _ticker_ciks_at > MAP_TTL:
        _ticker_ciks = parse_ticker_map(_get_json(MAP_URL) or {})
        _ticker_ciks_at = time.time()
    return _ticker_ciks.get(ticker.upper())


def _day(s: str) -> date:
    return date.fromisoformat(s)


def latest_shares(rows: List[Dict]) -> Optional[Dict[str, Any]]:
    """The most recent cover-page share count: {"shares", "as_of"}."""
    rows = [r for r in rows if r.get("end") and r.get("val") and r["val"] > 0]
    if not rows:
        return None
    r = max(rows, key=lambda r: (r["end"], r.get("filed", "")))
    return {"shares": float(r["val"]), "as_of": r["end"]}


def trailing_eps(rows: List[Dict]) -> Optional[Dict[str, Any]]:
    """Diluted EPS for the latest 12 months the filings allow.

    Returns {"eps", "end", "basis", "filed"}; basis is "trailing 12 months" or "fiscal year"."""
    # one value per period; if a period was restated, the newest filing wins
    periods: Dict[Tuple[str, str], Dict] = {}
    for r in rows:
        if r.get("start") and r.get("end") and r.get("val") is not None:
            k = (r["start"], r["end"])
            if k not in periods or r.get("filed", "") > periods[k].get("filed", ""):
                periods[k] = r
    items = [(_day(s), _day(e), r["val"], r.get("filed", "")) for (s, e), r in periods.items()]
    length = lambda i: (i[1] - i[0]).days

    annual = [i for i in items if 350 <= length(i) <= 380]
    if not annual:
        return None
    a = max(annual, key=lambda i: i[1])
    fiscal_year = {"eps": a[2], "end": a[1].isoformat(), "basis": "fiscal year", "filed": a[3]}

    # the new fiscal year so far: starts right after the annual period ends
    ytd = [i for i in items if i[1] > a[1] and abs((i[0] - a[1]).days) <= 7 and length(i) <= 290]
    if not ytd:
        return fiscal_year
    p = max(ytd, key=lambda i: i[1])
    # the same part of the year before: ends a year earlier and starts when the annual period started
    prior = [i for i in items if abs((p[1] - i[1]).days - 365) <= 10 and abs((i[0] - a[0]).days) <= 7 and abs(length(i) - length(p)) <= 10]
    if not prior:
        return fiscal_year  # can't build 12 months from the pieces, so use the whole year and say so
    q = prior[0]
    return {"eps": round(a[2] + p[2] - q[2], 2), "end": p[1].isoformat(), "basis": "trailing 12 months", "filed": max(a[3], p[3], q[3])}


def split_factor(splits: List[Tuple[date, float]], after: str) -> float:
    """How many shares one share became in splits after a date (a 10-for-1 split gives 10)."""
    factor = 1.0
    for when, ratio in splits:
        if when > _day(after) and ratio > 0:
            factor *= ratio
    return factor


def _load(ticker: str) -> Dict[str, Any]:
    """The raw filing facts for a ticker. Raises if the SEC can't be reached."""
    cik = _cik(ticker)
    if cik is None:
        return {"shares": None, "eps": None, "no_filer": True}
    shares = _get_json(CONCEPT_URL.format(cik=cik, taxonomy="dei", tag="EntityCommonStockSharesOutstanding"))
    eps = _get_json(CONCEPT_URL.format(cik=cik, taxonomy="us-gaap", tag="EarningsPerShareDiluted"))
    return {
        "shares": latest_shares((shares or {}).get("units", {}).get("shares", [])),
        "eps": trailing_eps((eps or {}).get("units", {}).get("USD/shares", [])),
        "no_filer": False,
    }


def fundamentals(ticker: str, price: float, splits: List[Tuple[date, float]]) -> Dict[str, Any]:
    """Estimated market size and P/E from filings. Never raises.

    Returns {"market_cap", "pe_ratio", "eps", "shares_as_of", "eps_end", "eps_basis", "error"}; fields
    are None when they can't be found. `error` is the error class if the SEC could not be reached."""
    out: Dict[str, Any] = {"market_cap": None, "pe_ratio": None, "eps": None, "shares_as_of": None, "eps_end": None, "eps_basis": None, "error": None}
    if not enabled():
        return out
    hit = _facts.get(ticker)
    if hit and time.time() - hit[0] < (FAIL_TTL if hit[1].get("error") else OK_TTL):
        raw = hit[1]
    else:
        try:
            raw = _load(ticker)
        except Exception as exc:
            status = getattr(getattr(exc, "response", None), "status_code", None)
            log.warning("SEC data for %s failed: %s%s: %s", ticker, type(exc).__name__, f" (HTTP {status})" if status else "", str(exc)[:300])
            raw = {"error": type(exc).__name__}
        _facts[ticker] = (time.time(), raw)
        while len(_facts) > MAX_ENTRIES:  # oldest first
            _facts.pop(next(iter(_facts)))
    if raw.get("error"):
        out["error"] = raw["error"]
        return out

    sh, ep = raw.get("shares"), raw.get("eps")
    if sh:
        shares = sh["shares"] * split_factor(splits, sh["as_of"])  # a split since then means more shares now
        out["market_cap"] = shares * price
        out["shares_as_of"] = sh["as_of"]
    if ep:
        eps = ep["eps"] / split_factor(splits, ep["filed"]) if ep["filed"] else ep["eps"]  # per-share figures shrink
        out["eps"] = round(eps, 2)
        out["eps_end"], out["eps_basis"] = ep["end"], ep["basis"]
        out["pe_ratio"] = round(price / eps, 2) if eps > 0 else None
    return out
