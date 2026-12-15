"""Scores saved at build time: loading them, using them, and building them without ever failing."""
import json
import os
import re

import pytest

from app.services import news_service, nlp, score_seed, sentiment_service


@pytest.fixture
def scorer(monkeypatch):
    """FinBERT replaced by a stub that records what it was asked to score."""
    monkeypatch.setattr(nlp, "_score_cache", {})
    monkeypatch.setattr(nlp, "_load", lambda: True)
    asked = []

    def fake(texts):
        asked.extend(texts)
        return [{"label": "positive", "score": 0.5, "probs": {"positive": 0.7, "neutral": 0.2, "negative": 0.1}} for _ in texts]

    monkeypatch.setattr(nlp, "_finbert_scores", fake)
    return asked


def write_seed(path, scores, model=None):
    path.write_text(json.dumps({"model": model or nlp.MODEL_ID, "scores": scores}))
    return str(path)


SEEDED = {"label": "negative", "score": -0.8, "probs": {"positive": 0.05, "neutral": 0.1, "negative": 0.85}}


def test_seeded_headlines_are_not_scored_again(tmp_path, scorer):
    assert nlp.seed_cache(write_seed(tmp_path / "s.json", {"Apple recalls chargers": SEEDED})) == 1
    out = nlp.score_texts(["Apple recalls chargers", "Apple opens new store"])
    assert scorer == ["Apple opens new store"]
    assert out["results"][0]["score"] == -0.8 and out["results"][0]["model"] == "finbert"
    assert out["model"] == "finbert"


def test_seed_is_ignored_when_made_with_another_model(tmp_path, scorer):
    assert nlp.seed_cache(write_seed(tmp_path / "s.json", {"x": SEEDED}, model="some/other-model")) == 0
    assert nlp._score_cache == {}


def test_missing_or_broken_seed_files_load_nothing(tmp_path, scorer):
    assert nlp.seed_cache(str(tmp_path / "nope.json")) == 0
    (tmp_path / "bad.json").write_text("{not json")
    assert nlp.seed_cache(str(tmp_path / "bad.json")) == 0
    (tmp_path / "list.json").write_text("[1, 2]")
    assert nlp.seed_cache(str(tmp_path / "list.json")) == 0


def test_invalid_entries_are_skipped_and_valid_ones_kept(tmp_path, scorer):
    scores = {"ok": SEEDED, "bad label": {**SEEDED, "label": "great"}, "out of range": {**SEEDED, "score": 7}, "no score": {"label": "neutral"}, "junk": 5}
    assert nlp.seed_cache(write_seed(tmp_path / "s.json", scores)) == 1
    assert list(nlp._score_cache) == ["ok"]


def test_same_headline_from_another_url_is_not_scored_twice(monkeypatch, scorer):
    def items(url):
        return {"company_name": "Apple Inc.", "missing": [], "items": [
            {"title": "Apple shares rise on strong iPhone demand", "url": url, "source": "A", "published_at": "2026-12-15T10:00:00Z"}]}

    monkeypatch.setattr(news_service, "fetch_news", lambda t: items("https://one.test/a"))
    sentiment_service._analyze_sync("AAPL")
    monkeypatch.setattr(news_service, "fetch_news", lambda t: items("https://two.test/b"))
    out = sentiment_service._analyze_sync("AAPL")
    assert scorer == ["Apple shares rise on strong iPhone demand"]
    assert out["count"] == 1


def fake_news(titles):
    return {"company_name": "Apple Inc.", "missing": [], "items": [
        {"title": t, "url": f"https://x.test/{i}", "source": "S", "published_at": "2026-12-15T10:00:00Z"} for i, t in enumerate(titles)]}


def test_build_saves_scores_and_the_server_can_load_them(monkeypatch, tmp_path, scorer):
    monkeypatch.setattr(news_service, "fetch_news", lambda t: fake_news([f"Apple news {t} one", f"Apple news {t} two"]))
    path = str(tmp_path / "seed.json")
    saved = score_seed.build_seed(["AAPL", "MSFT"], path)
    assert len(saved["scores"]) == 4 and saved["model"] == nlp.MODEL_ID
    nlp._score_cache.clear()
    assert nlp.seed_cache(path) == 4
    scorer.clear()
    nlp.score_texts(["Apple news AAPL one", "Apple news MSFT two"])
    assert scorer == []


def test_build_survives_one_stock_failing(monkeypatch, tmp_path, scorer):
    def fetch(t):
        if t == "MSFT":
            raise news_service.NewsUnavailable("Google News is not answering")
        return fake_news(["Apple beats estimates"])

    monkeypatch.setattr(news_service, "fetch_news", fetch)
    saved = score_seed.build_seed(["AAPL", "MSFT"], str(tmp_path / "seed.json"))
    assert list(saved["scores"]) == ["Apple beats estimates"]
    assert saved["per_stock"]["AAPL"] == 1 and saved["per_stock"]["MSFT"].startswith("failed")


def test_build_writes_an_empty_file_when_every_fetch_fails(monkeypatch, tmp_path, scorer):
    def boom(t):
        raise RuntimeError("no network")

    monkeypatch.setattr(news_service, "fetch_news", boom)
    path = tmp_path / "seed.json"
    saved = score_seed.build_seed(score_seed.DEFAULT_TICKERS, str(path))
    assert saved["scores"] == {} and json.loads(path.read_text())["scores"] == {}
    assert nlp.seed_cache(str(path)) == 0


def test_word_list_scores_are_never_saved(monkeypatch, tmp_path):
    monkeypatch.setattr(nlp, "_score_cache", {})
    monkeypatch.setattr(nlp, "_load", lambda: False)  # FinBERT could not load
    monkeypatch.setattr(news_service, "fetch_news", lambda t: fake_news(["Apple beats estimates and raises guidance"]))
    saved = score_seed.build_seed(["AAPL"], str(tmp_path / "seed.json"))
    assert saved["scores"] == {} and "word-list" in saved["per_stock"]["AAPL"]


def test_default_stocks_match_the_ones_the_app_starts_with():
    here = os.path.dirname(__file__)
    js = open(os.path.join(here, "..", "..", "frontend", "src", "hooks", "useWatchlist.js")).read()
    starter = re.search(r"STARTER = \[(.*?)\]", js).group(1)
    assert re.findall(r"'([A-Z]+)'", starter) == score_seed.DEFAULT_TICKERS


def test_dockerfile_busts_the_cache_and_cannot_fail_the_build():
    root = os.path.join(os.path.dirname(__file__), "..", "..")
    d = open(os.path.join(root, "Dockerfile")).read()
    step = next(line for line in d.splitlines() if "build_score_cache" in line)
    assert "$RENDER_GIT_COMMIT" in step and "$CACHE_BUST" in step  # the step's text changes with them
    assert "ARG RENDER_GIT_COMMIT" in d and "ARG CACHE_BUST" in d
    assert "timeout 300" in step and ";" in step  # bounded, and its exit code is not the RUN's
