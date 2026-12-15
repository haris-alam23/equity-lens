import logging
from typing import Any, Dict, Optional

import pandas as pd
import yfinance as yf

from app.services import sec_edgar, yahoo_info

log = logging.getLogger(__name__)

# How far back each period reaches. The year of history is fetched once; the shorter periods are
# cut from it, so the 52-week range, volume and dividends always come from a full year.
PERIOD_BACK = {
    "7d": pd.DateOffset(days=7),
    "1mo": pd.DateOffset(months=1),
    "3mo": pd.DateOffset(months=3),
    "6mo": pd.DateOffset(months=6),
    "1y": pd.DateOffset(years=1),
}
FULL_YEAR_DAYS = 350  # less history than this means it hasn't traded for a year


def _compute_rsi(series: pd.Series, period: int = 14) -> pd.Series:
    """Compute RSI using Wilder's smoothing method."""
    delta = series.diff()
    gain = delta.clip(lower=0)
    loss = -delta.clip(upper=0)

    # First average using simple mean for the seed
    avg_gain = gain.ewm(alpha=1 / period, min_periods=period, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1 / period, min_periods=period, adjust=False).mean()

    rs = avg_gain / avg_loss.replace(0, float('nan'))
    rsi = 100 - (100 / (1 + rs))
    return rsi


def _format_market_cap(value: Optional[float]) -> Optional[str]:
    if value is None:
        return None
    if value >= 1e12:
        return f"${value / 1e12:.2f}T"
    if value >= 1e9:
        return f"${value / 1e9:.2f}B"
    if value >= 1e6:
        return f"${value / 1e6:.2f}M"
    return f"${value:,.0f}"


def year_stats(full: pd.DataFrame, current_price: float) -> Dict[str, Any]:
    """52-week range, average daily volume and dividends, worked out from a year of daily prices.

    `full` is Yahoo's one-year history, before any row without a price is dropped (a dividend can
    sit on such a row). dividend_paid is True/False when the history has dividend data, and None
    when it does not, so "paid nothing" and "could not tell" stay different."""
    priced = full.dropna(subset=["Close"])
    out: Dict[str, Any] = {}

    out["week_52_high"] = round(float(priced["High"].max()), 2) if "High" in priced and priced["High"].notna().any() else None
    out["week_52_low"] = round(float(priced["Low"].min()), 2) if "Low" in priced and priced["Low"].notna().any() else None
    first = priced.index[0]
    out["range_from"] = first.strftime("%Y-%m-%d")
    out["range_partial"] = (priced.index[-1] - first).days < FULL_YEAR_DAYS

    vol = priced["Volume"].dropna() if "Volume" in priced else None
    out["avg_volume"] = int(round(float(vol.mean()))) if vol is not None and len(vol) else None

    if "Dividends" in full.columns:
        paid = float(full["Dividends"].fillna(0).sum())
        out["dividend_paid"] = paid > 0
        out["dividend_12m"] = round(paid, 4) if paid > 0 else 0.0
        out["dividend_yield"] = round(paid / current_price * 100, 2) if paid > 0 and current_price else None
    else:
        out["dividend_paid"] = None
        out["dividend_12m"] = None
        out["dividend_yield"] = None
    return out


def _splits(full: pd.DataFrame):
    if "Stock Splits" not in full.columns:
        return []
    s = full["Stock Splits"].fillna(0)
    return [(d.date(), float(r)) for d, r in s[s > 0].items()]


def fill_from_sec(stats: Dict[str, Any], ticker: str, price: float, full: pd.DataFrame) -> Optional[Dict[str, Any]]:
    """Fill market size, P/E and EPS from SEC filings, only for what Yahoo's details left empty.

    Returns what was used, for the page to label, or None when nothing came from the SEC. With
    Yahoo's details loaded, or no SEC contact set, the SEC is not contacted at all."""
    if not sec_edgar.enabled() or (stats["market_cap"] is not None and stats["pe_ratio"] is not None):
        return None
    f = sec_edgar.fundamentals(ticker, price, _splits(full))
    used = []
    if stats["market_cap"] is None and f["market_cap"] is not None:
        stats["market_cap"] = _format_market_cap(f["market_cap"])
        used.append("market_cap")
    if stats["pe_ratio"] is None and f["pe_ratio"] is not None:
        stats["pe_ratio"] = f["pe_ratio"]
        used.append("pe_ratio")
    if stats["eps"] is None and f["eps"] is not None:
        stats["eps"] = f["eps"]  # a negative figure is what lets the page say "Not profitable"
        used.append("eps")
    if not used and not f["error"]:
        return None
    return {"used": used, "shares_as_of": f["shares_as_of"], "eps_end": f["eps_end"], "eps_basis": f["eps_basis"], "error": f["error"]}


def get_stock_data(ticker: str, period: str = "3mo") -> Dict[str, Any]:
    """Fetch a year of price history, compute moving averages, volume, RSI, and key stats."""
    stock = yf.Ticker(ticker)
    full = stock.history(period="1y")
    # Yahoo sometimes returns a day with no prices (seen on a dividend date). A blank value
    # can't be sent as JSON and would fail the whole request.
    hist = full.dropna(subset=["Close"])

    if hist.empty:
        raise ValueError(f"No price data found for ticker '{ticker}'. Check the symbol and try again.")

    back = PERIOD_BACK.get(period)
    if back is not None:
        hist = hist[hist.index >= hist.index[-1] - back].copy()

    info, details_error = yahoo_info.get_info(ticker)
    company_name = info.get("longName") or info.get("shortName") or ticker

    hist["ma5"] = hist["Close"].rolling(window=5).mean()
    hist["ma10"] = hist["Close"].rolling(window=10).mean()
    hist["rsi"] = _compute_rsi(hist["Close"], period=14)

    prices = []
    for date, row in hist.iterrows():
        prices.append({
            "date": date.strftime("%Y-%m-%d"),
            "close": round(float(row["Close"]), 2),
            "ma5": round(float(row["ma5"]), 2) if not pd.isna(row["ma5"]) else None,
            "ma10": round(float(row["ma10"]), 2) if not pd.isna(row["ma10"]) else None,
            "volume": int(row["Volume"]) if not pd.isna(row["Volume"]) else None,
            "rsi": round(float(row["rsi"]), 2) if not pd.isna(row["rsi"]) else None,
        })

    current_price = float(hist["Close"].iloc[-1])
    prev_price = float(hist["Close"].iloc[-2]) if len(hist) > 1 else current_price
    price_change_pct = ((current_price - prev_price) / prev_price) * 100

    # Worked out from the year of prices here. Market size, P/E, EPS and beta can only come from
    # Yahoo's company details, which may not load: then they stay empty (None).
    stats = {
        **year_stats(full, current_price),
        "market_cap": _format_market_cap(info.get("marketCap")),
        "pe_ratio": round(float(info["trailingPE"]), 2) if info.get("trailingPE") is not None else None,
        "eps": round(float(info["trailingEps"]), 2) if info.get("trailingEps") is not None else None,
        "beta": round(float(info["beta"]), 2) if info.get("beta") is not None else None,
        # None when Yahoo's company details loaded; otherwise the error class, so a blocked or
        # rate-limited server is visible in the API response and not only in the logs.
        "details_error": details_error,
    }

    stats["sec"] = fill_from_sec(stats, ticker, current_price, full)

    return {
        "ticker": ticker.upper(),
        "company_name": company_name,
        "current_price": round(current_price, 2),
        "price_change_pct": round(price_change_pct, 2),
        "prices": prices,
        "stats": stats,
    }
