"""Market size and P/E from SEC filings. The fixtures are real AAPL filing data from the SEC."""
import json
import logging
import os
from datetime import date

import httpx
import pytest

from app.services import sec_edgar, stock_service
from tests.test_key_numbers import FakeYahoo, year_of_prices

HERE = os.path.join(os.path.dirname(__file__), "fixtures")
EPS = json.load(open(os.path.join(HERE, "sec_aapl_eps_diluted.json")))["units"]["USD/shares"]
SHARES = json.load(open(os.path.join(HERE, "sec_aapl_shares.json")))["units"]["shares"]
CONTACT = "someone-private@example.org"


def eps_at(row_end, filed_before):
    """Only what was filed by a date: what the SEC would have shown then."""
    return [r for r in EPS if r["filed"] <= filed_before]


# ── reading the filings ────────────────────────────────────────────────────────────────
def test_latest_shares_is_the_newest_cover_page_count():
    assert sec_edgar.latest_shares(SHARES) == {"shares": 14532182000.0, "as_of": "2026-10-23"}
    assert sec_edgar.latest_shares([]) is None


def test_eps_is_the_fiscal_year_when_no_newer_quarters_are_filed():
    out = sec_edgar.trailing_eps(EPS)
    assert out["eps"] == 8.98 and out["basis"] == "fiscal year" and out["end"] == "2026-09-26"


def test_eps_adds_the_year_so_far_and_takes_off_the_same_part_of_last_year():
    # as of August 2026: fiscal 2025 was 7.46, nine months of fiscal 2026 were 6.88, the same nine months of 2025 were 5.62
    out = sec_edgar.trailing_eps(eps_at("2026-06-27", "2026-08-15"))
    assert out["basis"] == "trailing 12 months" and out["end"] == "2026-06-27"
    assert out["eps"] == pytest.approx(7.46 + 6.88 - 5.62)


def test_eps_falls_back_to_the_whole_year_when_last_years_matching_part_is_missing():
    rows = [r for r in eps_at("2026-06-27", "2026-08-15") if not (r["start"] == "2024-09-29" and r["end"] == "2025-06-28")]
    out = sec_edgar.trailing_eps(rows)
    assert out["basis"] == "fiscal year" and out["eps"] == 7.46 and out["end"] == "2025-09-27"


def test_a_restated_period_uses_the_newest_filing():
    rows = [{"start": "2025-01-01", "end": "2025-12-31", "val": 5.0, "filed": "2026-02-01"},
            {"start": "2025-01-01", "end": "2025-12-31", "val": 4.5, "filed": "2027-02-01"}]
    assert sec_edgar.trailing_eps(rows)["eps"] == 4.5


def test_eps_is_none_without_a_full_year_of_data():
    assert sec_edgar.trailing_eps([]) is None
    assert sec_edgar.trailing_eps([{"start": "2026-01-01", "end": "2026-03-31", "val": 1.0, "filed": "2026-05-01"}]) is None


def test_split_factor_counts_only_splits_after_the_date():
    splits = [(date(2026, 6, 1), 4.0), (date(2026, 12, 1), 10.0), (date(2026, 12, 5), 0.5)]
    assert sec_edgar.split_factor(splits, "2026-10-23") == 5.0
    assert sec_edgar.split_factor(splits, "2026-12-31") == 1.0
    assert sec_edgar.split_factor([], "2026-01-01") == 1.0


def test_ticker_map_reads_the_sec_format():
    data = {"0": {"cik_str": 320193, "ticker": "AAPL", "title": "Apple Inc."}, "1": {"cik_str": 789019, "ticker": "msft", "title": "MICROSOFT CORP"}}
    assert sec_edgar.parse_ticker_map(data) == {"AAPL": 320193, "MSFT": 789019}


# ── the SEC, faked ─────────────────────────────────────────────────────────────────────
class FakeSEC:
    """Stands in for httpx.get against the SEC; records requests and can fail or omit facts."""

    def __init__(self, monkeypatch, shares=True, eps=True, filer=True, fail=None):
        self.calls, self.headers = [], []
        self.shares, self.eps, self.filer, self.fail = shares, eps, filer, fail
        monkeypatch.setattr(sec_edgar.httpx, "get", self)

    def __call__(self, url, headers=None, **kw):
        self.calls.append(url)
        self.headers.append(headers)
        if self.fail:
            raise self.fail
        request = httpx.Request("GET", url)
        Response = lambda status, json=None: httpx.Response(status, json=json, request=request)
        if "company_tickers" in url:
            return Response(200, json={"0": {"cik_str": 320193, "ticker": "AAPL", "title": "Apple Inc."}} if self.filer else {})
        if "EntityCommonStockSharesOutstanding" in url:
            return Response(200, json={"units": {"shares": SHARES}}) if self.shares else Response(404)
        if "EarningsPerShareDiluted" in url:
            return Response(200, json={"units": {"USD/shares": EPS}}) if self.eps else Response(404)
        raise AssertionError(url)


@pytest.fixture
def sec(monkeypatch):
    monkeypatch.setenv(sec_edgar.CONTACT_ENV, CONTACT)
    return lambda **kw: FakeSEC(monkeypatch, **kw)


def test_market_size_and_pe_from_the_filings(sec):
    fake = sec()
    out = sec_edgar.fundamentals("AAPL", 300.0, [])
    assert out["market_cap"] == pytest.approx(14532182000 * 300.0)
    assert out["eps"] == 8.98 and out["pe_ratio"] == round(300.0 / 8.98, 2) and out["error"] is None
    assert out["shares_as_of"] == "2026-10-23" and out["eps_basis"] == "fiscal year"
    n = len(fake.calls)
    sec_edgar.fundamentals("AAPL", 310.0, [])
    assert len(fake.calls) == n  # the filings are cached; only the price changed
    assert sec_edgar.fundamentals("AAPL", 310.0, [])["market_cap"] == pytest.approx(14532182000 * 310.0)


def test_a_split_after_the_filings_changes_shares_and_eps(sec):
    sec()
    out = sec_edgar.fundamentals("AAPL", 30.0, [(date(2026, 12, 1), 10.0)])  # 10-for-1, after both filings
    assert out["market_cap"] == pytest.approx(14532182000 * 10 * 30.0)
    assert out["eps"] == 0.9 and out["pe_ratio"] == round(30.0 / 0.898, 2)


def test_a_company_with_no_total_share_count_still_gets_pe(sec):
    sec(shares=False)  # companies with several share classes report counts per class, which this data omits
    out = sec_edgar.fundamentals("AAPL", 300.0, [])
    assert out["market_cap"] is None and out["pe_ratio"] is not None


def test_a_negative_eps_gives_no_pe(sec, monkeypatch):
    sec()
    monkeypatch.setattr(sec_edgar, "trailing_eps", lambda rows: {"eps": -1.2, "end": "2026-09-26", "basis": "fiscal year", "filed": "2026-11-03"})
    out = sec_edgar.fundamentals("AAPL", 300.0, [])
    assert out["eps"] == -1.2 and out["pe_ratio"] is None


def test_an_unknown_ticker_gets_nothing_and_no_error(sec):
    sec(filer=False)
    out = sec_edgar.fundamentals("SPY", 500.0, [])
    assert out["market_cap"] is None and out["pe_ratio"] is None and out["error"] is None


def test_without_a_contact_nothing_is_sent(monkeypatch):
    monkeypatch.delenv(sec_edgar.CONTACT_ENV, raising=False)
    monkeypatch.setattr(sec_edgar.httpx, "get", lambda *a, **k: pytest.fail("the SEC must not be contacted"))
    assert not sec_edgar.enabled()
    assert sec_edgar.fundamentals("AAPL", 300.0, [])["market_cap"] is None


def test_the_contact_is_sent_to_the_sec_but_never_logged_or_returned(sec, caplog):
    fake = sec()
    with caplog.at_level(logging.DEBUG):
        out = sec_edgar.fundamentals("AAPL", 300.0, [])
    assert all(CONTACT in h["User-Agent"] for h in fake.headers)
    assert CONTACT not in json.dumps(out) and CONTACT not in caplog.text


def test_a_sec_failure_is_logged_reported_and_retried_later(sec, caplog, monkeypatch):
    fake = sec(fail=httpx.ConnectError("connection refused"))
    with caplog.at_level(logging.WARNING):
        out = sec_edgar.fundamentals("AAPL", 300.0, [])
    assert out["error"] == "ConnectError" and out["market_cap"] is None
    assert "AAPL" in caplog.text and "ConnectError" in caplog.text and CONTACT not in caplog.text
    n = len(fake.calls)
    sec_edgar.fundamentals("AAPL", 300.0, [])
    assert len(fake.calls) == n  # not retried on every request
    later = sec_edgar.time.time() + sec_edgar.FAIL_TTL + 1
    monkeypatch.setattr(sec_edgar.time, "time", lambda: later)
    fake.fail = None
    assert sec_edgar.fundamentals("AAPL", 300.0, [])["market_cap"] is not None


# ── in the stock response ─────────────────────────────────────────────────────────────
@pytest.fixture
def yahoo(monkeypatch):
    FakeYahoo.asked = 0
    return lambda history, info=None, info_error=None: monkeypatch.setattr(stock_service.yf, "Ticker", FakeYahoo(history, info, info_error))


def test_sec_fills_what_yahoo_could_not(yahoo, sec):
    sec()
    yahoo(year_of_prices(), info_error=RuntimeError("blocked"))
    out = stock_service.get_stock_data("AAPL")
    s = out["stats"]
    assert s["market_cap"].startswith("$") and s["pe_ratio"] > 0 and s["eps"] == 8.98
    assert s["sec"]["used"] == ["market_cap", "pe_ratio", "eps"] and s["sec"]["shares_as_of"] == "2026-10-23"
    assert s["details_error"] == "RuntimeError"  # Yahoo's failure is still reported
    json.dumps(out, allow_nan=False)


def test_yahoo_numbers_win_and_the_sec_is_not_contacted(yahoo, sec):
    fake = sec()
    yahoo(year_of_prices(), info={"longName": "Apple Inc.", "marketCap": 3.2e12, "trailingPE": 31.4, "trailingEps": 9.5})
    s = stock_service.get_stock_data("AAPL")["stats"]
    assert s["market_cap"] == "$3.20T" and s["pe_ratio"] == 31.4 and s["sec"] is None and fake.calls == []


def test_the_sec_fills_only_the_missing_field(yahoo, sec):
    sec()
    yahoo(year_of_prices(), info={"longName": "Apple Inc.", "marketCap": 3.2e12})
    s = stock_service.get_stock_data("AAPL")["stats"]
    assert s["market_cap"] == "$3.20T" and s["sec"]["used"] == ["pe_ratio", "eps"]


def test_without_a_contact_the_stock_response_has_no_sec_part(yahoo, monkeypatch):
    monkeypatch.setattr(sec_edgar.httpx, "get", lambda *a, **k: pytest.fail("the SEC must not be contacted"))
    yahoo(year_of_prices(), info_error=RuntimeError("blocked"))
    s = stock_service.get_stock_data("AAPL")["stats"]
    assert s["market_cap"] is None and s["sec"] is None


def test_an_unreachable_sec_leaves_the_numbers_empty_and_says_why(yahoo, sec):
    sec(fail=httpx.ConnectError("down"))
    yahoo(year_of_prices(), info_error=RuntimeError("blocked"))
    s = stock_service.get_stock_data("AAPL")["stats"]
    assert s["market_cap"] is None and s["pe_ratio"] is None and s["sec"] == {"used": [], "shares_as_of": None, "eps_end": None, "eps_basis": None, "error": "ConnectError"}


def test_a_split_in_the_price_history_is_passed_to_the_sec_calculation(yahoo, sec):
    sec()
    hist = year_of_prices()
    hist.iloc[-5, hist.columns.get_loc("Stock Splits")] = 10.0  # a 10-for-1 split in the last few days
    yahoo(hist, info_error=RuntimeError("blocked"))
    price = hist["Close"].iloc[-1]
    s = stock_service.get_stock_data("AAPL")["stats"]
    assert s["eps"] == 0.9  # 8.98 before the split is 0.898 a share after, shown as 0.9
    assert s["market_cap"] == stock_service._format_market_cap(14532182000 * 10 * price)
