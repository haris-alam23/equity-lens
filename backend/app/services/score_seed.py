"""Build-time step: score the default stocks' current headlines and save the scores by headline text.

At startup the server loads the file into its score cache (nlp.seed_cache). The app still fetches
news live; only headlines it has not seen before are scored. This never raises: a source that
fails, or a model that cannot load, just means fewer scores are saved.
"""
import json
import logging
import os
import tempfile
from datetime import datetime, timezone
from typing import Dict, List

from app.services import nlp
from app.services.sentiment_service import pick_headlines, relevant_news

log = logging.getLogger(__name__)

# The stocks a first-time visitor's watchlist starts with. Keep in step with STARTER in
# frontend/src/hooks/useWatchlist.js (a test checks this).
DEFAULT_TICKERS = ["AAPL", "MSFT", "NVDA", "TSLA", "JPM"]
PER_STOCK = 100  # the news sources return about this many; scoring them all covers whichever 30 are picked later


def build_seed(tickers: List[str], path: str) -> Dict:
    scores: Dict[str, Dict] = {}
    report = {}
    for t in tickers:
        try:
            _, named, _ = relevant_news(t)
            titles = [i["title"] for i in pick_headlines(named, datetime.now(timezone.utc), n=PER_STOCK)]
            if not titles:
                report[t] = "no headlines"
                continue
            result = nlp.score_texts(titles)
            if result["model"] != "finbert":
                report[t] = "skipped: FinBERT did not load, and word-list scores are never saved"
                continue
            got = nlp.export_scores(titles)
            scores.update(got)
            report[t] = len(got)
        except Exception as exc:  # any failure for one stock must not stop the others or the build
            report[t] = f"failed: {type(exc).__name__}: {exc}"
    saved = {"model": nlp.MODEL_ID, "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "per_stock": report, "scores": scores}
    try:
        # write to a temp file first so a half-written file is never read
        fd, tmp = tempfile.mkstemp(dir=os.path.dirname(os.path.abspath(path)), suffix=".tmp")
        with os.fdopen(fd, "w") as f:
            json.dump(saved, f)
        os.replace(tmp, path)
    except OSError as exc:
        report["file"] = f"could not be written: {exc}"
    return saved
