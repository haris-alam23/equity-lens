import asyncio

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app import rate_limit
from app.cache import TTLCache
from app.main import app
from app.services import news_service
from app.tickers import clean_ticker


def test_cache_hits_expiry_coalescing_and_bounds():
    now = [0.0]
    cache = TTLCache(ttl=10, max_entries=2, clock=lambda: now[0])
    calls = []

    async def make(key):
        async def compute():
            calls.append(key)
            await asyncio.sleep(0.01)
            return key.upper()

        return await cache.get_or_compute(key, compute)

    async def scenario():
        assert await asyncio.gather(make("a"), make("a"), make("a")) == ["A", "A", "A"]
        assert calls == ["a"]  # concurrent requests shared one computation
        now[0] = 11
        await make("a")
        assert calls == ["a", "a"]  # expired
        await make("b")
        await make("c")
        assert len(cache._data) == 2  # bounded

    asyncio.run(scenario())


def test_cache_does_not_store_errors_or_rejected_values():
    cache = TTLCache(ttl=60, max_entries=4)

    async def scenario():
        async def boom():
            raise ValueError("no")

        with pytest.raises(ValueError):
            await cache.get_or_compute("k", boom)

        async def empty():
            return {"count": 0}

        await cache.get_or_compute("k", empty, cache_if=lambda r: r["count"] > 0)
        assert cache._data == {}

    asyncio.run(scenario())


def test_sliding_window_blocks_then_recovers():
    now = [0.0]
    w = rate_limit.SlidingWindow(limit=2, clock=lambda: now[0])
    assert w.check("x") is None and w.check("x") is None
    assert w.check("x") == 60
    assert w.check("y") is None  # separate clients
    now[0] = 61
    assert w.check("x") is None


def test_api_returns_429_with_retry_after_and_cors(monkeypatch):
    monkeypatch.setattr(rate_limit, "general", rate_limit.SlidingWindow(limit=1))
    client = TestClient(app)
    headers = {"Origin": "https://example.com"}
    client.get("/api/stock/!!!", headers=headers)
    r = client.get("/api/stock/!!!", headers=headers)
    assert r.status_code == 429
    assert int(r.headers["retry-after"]) >= 1
    assert r.headers["access-control-allow-origin"] == "*"
    assert client.get("/healthz").status_code == 200  # not limited


@pytest.mark.parametrize("raw,ok", [("aapl", "AAPL"), ("brk-b", "BRK-B"), ("^gspc", "^GSPC"), ("7203.t", "7203.T")])
def test_clean_ticker_accepts_real_symbols(raw, ok):
    assert clean_ticker(raw) == ok


@pytest.mark.parametrize("raw", ["", "../etc", "A B", "X" * 13, "<script>"])
def test_clean_ticker_rejects_junk(raw):
    with pytest.raises(HTTPException):
        clean_ticker(raw)


def test_source_failure_is_not_reported_as_no_news(monkeypatch):
    news_service._news_cache.clear()
    monkeypatch.setattr(news_service, "get_company_name", lambda t: None)
    monkeypatch.setattr(news_service, "fetch_yfinance_news", lambda t: [])
    monkeypatch.setattr(news_service, "fetch_google_news", lambda t, c: None)
    with pytest.raises(news_service.NewsUnavailable):
        news_service.fetch_news("ZZZ")
    monkeypatch.setattr(news_service, "fetch_google_news", lambda t, c: [])
    assert news_service.fetch_news("ZZZ")["items"] == []  # both answered: genuinely no news


def test_dividend_yield_is_not_multiplied_again(monkeypatch):
    import pandas as pd

    from app.services import stock_service

    class FakeTicker:
        info = {"dividendYield": 0.89}

        def __init__(self, t):
            pass

        def history(self, period):
            idx = pd.bdate_range("2026-11-02", periods=20)
            return pd.DataFrame({"Close": range(100, 120), "Volume": [1000] * 20}, index=idx)

    monkeypatch.setattr(stock_service.yf, "Ticker", FakeTicker)
    assert stock_service.get_stock_data("MSFT")["stats"]["dividend_yield"] == 0.89


def test_model_summary_serves_saved_metrics_only(monkeypatch, tmp_path):
    from app.routers import predict

    client = TestClient(app)
    body = client.get("/api/model-summary").json()
    assert len(body["tickers"]) == 12 and body["generated_at"]
    assert all(0 < t["accuracy"] < 1 and 0 < t["baseline_accuracy"] < 1 for t in body["tickers"])

    monkeypatch.setattr(predict, "METRICS_FILE", str(tmp_path / "missing.json"))
    assert client.get("/api/model-summary").status_code == 503


def test_stock_skips_days_with_no_price(monkeypatch):
    import pandas as pd

    from app.services import stock_service

    class FakeTicker:
        info = {}

        def __init__(self, t):
            pass

        def history(self, period):
            idx = pd.bdate_range("2026-11-02", periods=20)
            df = pd.DataFrame({"Close": [float(100 + i) for i in range(20)], "Volume": [1000] * 20}, index=idx)
            df.iloc[0] = [float("nan"), 0]
            return df

    monkeypatch.setattr(stock_service.yf, "Ticker", FakeTicker)
    out = stock_service.get_stock_data("UNH")
    assert len(out["prices"]) == 19 and out["prices"][0]["close"] == 101
