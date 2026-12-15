import pytest


@pytest.fixture(autouse=True)
def _fresh_caches(monkeypatch):
    """Company details and SEC facts are cached per ticker; each test starts without them,
    and without a SEC contact unless it sets one."""
    from app.services import sec_edgar, yahoo_info

    yahoo_info._cache.clear()
    sec_edgar._facts.clear()
    monkeypatch.setattr(sec_edgar, "_ticker_ciks", {})
    monkeypatch.setattr(sec_edgar, "_ticker_ciks_at", 0.0)
    monkeypatch.delenv(sec_edgar.CONTACT_ENV, raising=False)
    yield
    yahoo_info._cache.clear()
    sec_edgar._facts.clear()
