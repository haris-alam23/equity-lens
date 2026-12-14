import re

from fastapi import HTTPException

# Letters, digits and the punctuation used by real symbols (BRK-B, ^GSPC, EURUSD=X, 7203.T).
_TICKER = re.compile(r"^[A-Z0-9^][A-Z0-9.\-=^]{0,11}$")


def clean_ticker(raw: str) -> str:
    ticker = raw.strip().upper()
    if not _TICKER.match(ticker):
        raise HTTPException(status_code=400, detail="That doesn't look like a ticker symbol.")
    return ticker
