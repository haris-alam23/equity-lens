import pytest


@pytest.fixture(autouse=True)
def _fresh_yahoo_details():
    """Company details are cached per ticker; each test starts without them."""
    from app.services import yahoo_info

    yahoo_info._cache.clear()
    yield
    yahoo_info._cache.clear()
