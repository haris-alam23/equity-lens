"""Does a headline actually name the company? News search returns plenty that don't
(market round-ups, fund articles, rivals), and they were being scored as the company's news.

This is a plain name/ticker match on the headline. It can't tell a passing mention from a
story about the company, and it misses headlines that only name a product or a person.
"""
import re
from typing import List, Optional

# Names headlines use that can't be worked out from the registered company name.
ALIASES = {
    "AMZN": ["Amazon"],
    "BAC": ["Bank of America", "BofA"],
    "BRK-B": ["Berkshire"],
    "DIS": ["Disney"],
    "GOOG": ["Google", "Alphabet"],
    "GOOGL": ["Google", "Alphabet"],
    "JPM": ["JPMorgan", "JPMorganChase", "JP Morgan", "J.P. Morgan"],
    "KO": ["Coca-Cola", "Coke"],
    "META": ["Meta", "Facebook"],
    "QQQ": ["Nasdaq 100", "Nasdaq-100"],
    "SPY": ["S&P 500"],
    "XOM": ["Exxon"],
}

# Legal and filler endings: "Apple Inc." -> "Apple".
_SUFFIX = re.compile(
    r"[\s,]+(incorporated|inc|corporation|corp|company|co|limited|ltd|plc|holdings?|group|n\.v|s\.a|se|ag|"
    r"class [abc]|common stock|etf|trust|fund|&)\.?$",
    re.IGNORECASE,
)
# Descriptive endings that headlines drop: "Palantir Technologies" -> "Palantir".
_DESCRIPTIVE = re.compile(
    r"\s+(technologies|technology|motors?|industries|international|systems|solutions|pharmaceuticals|"
    r"therapeutics|financial|communications|platforms)$",
    re.IGNORECASE,
)
# First words too ordinary to stand in for a company on their own.
_TOO_COMMON = {
    "advanced", "american", "applied", "capital", "digital", "energy", "first", "general", "global",
    "health", "home", "international", "national", "new", "public", "royal", "standard", "united",
}


def company_aliases(ticker: str, company_name: Optional[str]) -> List[str]:
    """Names to look for. Empty when the company name is unknown and there is no known alias."""
    names = list(ALIASES.get(ticker, []))
    if company_name and company_name.upper() != ticker:
        name = re.sub(r"\(the\)", "", company_name, flags=re.IGNORECASE).strip()
        name = re.sub(r"^the\s+", "", name, flags=re.IGNORECASE)
        while True:
            shorter = _SUFFIX.sub("", name).strip(" ,&")
            shorter = re.sub(r"\.com$", "", shorter, flags=re.IGNORECASE)
            if shorter == name or not shorter:
                break
            name = shorter
        names.append(name)
        short = _DESCRIPTIVE.sub("", name)
        if short != name and " " not in short and len(short) >= 4 and short.lower() not in _TOO_COMMON:
            names.append(short)
    return names


def names_company(title: str, ticker: str, aliases: List[str]) -> bool:
    for alias in aliases:
        if re.search(rf"(?<![\w]){re.escape(alias)}(?![\w])", title, re.IGNORECASE):
            return True
    t = re.escape(ticker)
    # Short tickers are also ordinary words or letters, so they need stock-style punctuation.
    if len(ticker) > 2:
        pattern = rf"(?<![\w]){t}(?![\w])"
    else:
        pattern = rf"(\${t}\b|\({t}\)|:\s?{t}\b)"
        if len(ticker) == 2:
            pattern += rf"|\b{t}\s+(?:[Ss]tock|[Ss]hares)\b"  # "KO Stock Slides"
    return re.search(pattern, title) is not None  # case-sensitive: tickers are written in capitals
