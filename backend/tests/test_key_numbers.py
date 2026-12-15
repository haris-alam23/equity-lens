"""Key numbers: worked out from a year of prices where possible, and honest about what is missing."""
import json
import logging

import numpy as np
import pandas as pd
import pytest

from app.services import news_service, stock_service, yahoo_info


def year_of_prices(rows=252, dividends=(), end="2026-12-14", no_price_on=None):
    """A fake year of daily history. `dividends` are (row number, amount) pairs."""
    idx = pd.bdate_range(end=end, periods=rows)
    close = np.linspace(100.0, 150.0, rows)
    df = pd.DataFrame({
        "Open": close, "High": close + 2, "Low": close - 3, "Close": close,
        "Volume": np.arange(1, rows + 1) * 1000.0, "Dividends": 0.0, "Stock Splits": 0.0,
    }, index=idx)
    for row, amount in dividends:
        df.iloc[row, df.columns.get_loc("Dividends")] = amount
    if no_price_on is not None:
        df.iloc[no_price_on, df.columns.get_loc("Close")] = np.nan
    return df


class FakeYahoo:
    """Stands in for yf.Ticker; counts how often the company details are asked for."""
    asked = 0

    def __init__(self, history, info=None, info_error=None):
        self._history, self._info, self._error = history, info if info is not None else {}, info_error

    def __call__(self, ticker):
        outer = self

        class T:
            def history(self, period):
                return outer._history.copy()

            @property
            def info(self):
                FakeYahoo.asked += 1
                if outer._error:
                    raise outer._error
                return outer._info

        return T()


@pytest.fixture
def yahoo(monkeypatch):
    FakeYahoo.asked = 0

    def use(history, info=None, info_error=None):
        monkeypatch.setattr(stock_service.yf, "Ticker", FakeYahoo(history, info, info_error))

    return use


def test_range_volume_and_dividends_come_from_the_year_of_prices(yahoo):
    hist = year_of_prices(dividends=[(60, 0.25), (120, 0.25), (180, 0.25), (240, 0.25)])
    yahoo(hist)  # company details empty: nothing below depends on them
    s = stock_service.get_stock_data("KO", "3mo")["stats"]
    assert s["week_52_high"] == round(hist["High"].max(), 2) and s["week_52_low"] == round(hist["Low"].min(), 2)
    assert s["avg_volume"] == round(hist["Volume"].mean())
    assert s["dividend_paid"] is True and s["dividend_12m"] == 1.0
    assert s["dividend_yield"] == pytest.approx(1.0 / 150.0 * 100, abs=0.01)  # a year of payments over the price
    assert s["range_partial"] is False


def test_stock_that_paid_nothing_is_none_not_unknown(yahoo):
    yahoo(year_of_prices())
    s = stock_service.get_stock_data("TSLA")["stats"]
    assert s["dividend_paid"] is False and s["dividend_yield"] is None and s["dividend_12m"] == 0.0


def test_missing_dividend_data_is_unknown_not_none(yahoo):
    yahoo(year_of_prices().drop(columns=["Dividends"]))
    s = stock_service.get_stock_data("XYZ")["stats"]
    assert s["dividend_paid"] is None and s["dividend_yield"] is None and s["dividend_12m"] is None


def test_a_dividend_on_a_day_with_no_price_still_counts(yahoo):
    yahoo(year_of_prices(dividends=[(100, 0.5)], no_price_on=100))
    out = stock_service.get_stock_data("UNH")
    assert out["stats"]["dividend_12m"] == 0.5 and out["stats"]["dividend_paid"] is True
    assert len(out["prices"]) < 252  # the day without a price is still left out of the chart


def test_shorter_periods_are_cut_from_the_year_but_stats_use_all_of_it(yahoo):
    hist = year_of_prices()
    yahoo(hist)
    month, year = stock_service.get_stock_data("A", "1mo"), stock_service.get_stock_data("A", "1y")
    assert 18 <= len(month["prices"]) <= 23 and len(year["prices"]) == 252
    assert month["stats"] == {**year["stats"], "details_error": month["stats"]["details_error"]}
    assert month["stats"]["week_52_low"] == round(hist["Low"].min(), 2)  # the year's low, not the month's


def test_a_stock_with_less_than_a_year_of_history_says_so(yahoo):
    yahoo(year_of_prices(rows=90))
    s = stock_service.get_stock_data("NEW")["stats"]
    assert s["range_partial"] is True and s["range_from"] == year_of_prices(rows=90).index[0].strftime("%Y-%m-%d")


def test_when_yahoo_company_details_fail_the_error_is_logged_and_reported(yahoo, caplog):
    class Refused(Exception):
        response = type("R", (), {"status_code": 429})()

    yahoo(year_of_prices(), info_error=Refused("Too Many Requests. Rate limited."))
    with caplog.at_level(logging.WARNING):
        out = stock_service.get_stock_data("AAPL")
    s = out["stats"]
    assert s["details_error"] == "Refused"
    assert s["market_cap"] is None and s["pe_ratio"] is None and s["eps"] is None
    assert s["week_52_high"] is not None and s["avg_volume"] is not None  # these no longer depend on it
    assert out["company_name"] == "AAPL"
    logged = " ".join(r.getMessage() for r in caplog.records)
    assert "AAPL" in logged and "Refused" in logged and "HTTP 429" in logged and "Too Many Requests" in logged


def test_an_empty_answer_from_yahoo_is_reported_too(yahoo, caplog):
    yahoo(year_of_prices(), info={})
    with caplog.at_level(logging.WARNING):
        assert stock_service.get_stock_data("AAPL")["stats"]["details_error"] == "EmptyResponse"
    assert any("no fields" in r.getMessage() for r in caplog.records)


def test_company_details_that_load_fill_market_size_and_pe(yahoo):
    yahoo(year_of_prices(), info={"longName": "Apple Inc.", "marketCap": 3.2e12, "trailingPE": 31.456, "trailingEps": 6.0})
    out = stock_service.get_stock_data("AAPL")
    assert out["company_name"] == "Apple Inc." and out["stats"]["market_cap"] == "$3.20T"
    assert out["stats"]["pe_ratio"] == 31.46 and out["stats"]["details_error"] is None


def test_company_details_are_asked_for_once_for_prices_and_news(yahoo):
    yahoo(year_of_prices(), info={"longName": "Apple Inc.", "shortName": "Apple"})
    stock_service.get_stock_data("AAPL")
    assert news_service.get_company_name("AAPL") == "Apple"
    stock_service.get_stock_data("AAPL", "1y")
    assert FakeYahoo.asked == 1


def test_a_failure_is_not_retried_on_every_request_but_is_retried_later(yahoo, monkeypatch):
    yahoo(year_of_prices(), info_error=RuntimeError("blocked"))
    stock_service.get_stock_data("AAPL")
    stock_service.get_stock_data("AAPL")
    assert FakeYahoo.asked == 1
    later = yahoo_info.time.time() + yahoo_info.FAIL_TTL + 1
    monkeypatch.setattr(yahoo_info.time, "time", lambda: later)
    stock_service.get_stock_data("AAPL")
    assert FakeYahoo.asked == 2


def test_the_response_is_valid_json_even_with_gaps(yahoo):
    yahoo(year_of_prices(dividends=[(10, 0.2)], no_price_on=5))
    json.dumps(stock_service.get_stock_data("A"), allow_nan=False)  # NaN would fail here
