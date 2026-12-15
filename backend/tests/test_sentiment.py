"""Tests for news parsing/dedupe and sentiment scoring.

LABELED is a hand-labeled set of finance sentences written before running the model.
`test_model_agreement` prints how often each scorer agrees with the labels. Run with
`pytest -s` to see the numbers. Agreement is expected to be well below 100%.
"""
from datetime import datetime, timezone

import pytest

from app.services import news_service, nlp, sentiment_service
from app.services.relevance import company_aliases, names_company
from app.services.sentiment_service import build_daily_series, pick_headlines, select_spread, summarize

LABELED = [
    # positive
    ("Company beat estimates and raised full-year guidance", "positive"),
    ("Analysts upgrade the stock after record quarterly revenue", "positive"),
    ("Shares surge as profit tops Wall Street expectations", "positive"),
    ("Board approves $10 billion share buyback and higher dividend", "positive"),
    ("Company reduces debt and liabilities ahead of schedule", "positive"),
    ("FDA approves company's new drug", "positive"),
    ("Earnings beat estimates as demand stays strong", "positive"),
    # negative
    ("Short interest climbs to highest level in two years", "negative"),
    ("Company issues product recall after safety concerns", "negative"),
    ("Company faces $2 billion liability from lawsuit over defective product", "negative"),
    ("Shares plunge after company misses revenue estimates", "negative"),
    ("Analyst downgrades stock and cuts price target", "negative"),
    ("Regulators open investigation into accounting practices", "negative"),
    ("Company announces layoffs and warns of weak demand", "negative"),
    # neutral
    ("Company to report quarterly results on Thursday", "neutral"),
    ("Company schedules annual shareholder meeting for May", "neutral"),
    ("Company appoints new chief financial officer", "neutral"),
    ("Company files annual report with the SEC", "neutral"),
    ("Stock closes unchanged on Tuesday", "neutral"),
    ("Company to present at industry conference next week", "neutral"),
]


def _agreement(scorer):
    preds = scorer([t for t, _ in LABELED])
    hits = sum(p == y for p, (_, y) in zip(preds, LABELED))
    return hits / len(LABELED), preds


def test_lexicon_agreement():
    rate, _ = _agreement(lambda ts: [nlp._lexicon_score(t)["label"] for t in ts])
    print(f"\nlexicon fallback agreement with hand labels: {rate:.0%} of {len(LABELED)}")
    assert rate > 0.4  # sanity floor only; it is a crude word list


def test_model_agreement():
    if not nlp._load():
        pytest.skip("FinBERT could not be loaded (no network / weights?)")
    rate, preds = _agreement(lambda ts: [r["label"] for r in nlp.score_texts(ts)["results"]])
    print(f"\nFinBERT agreement with hand labels: {rate:.0%} of {len(LABELED)}")
    for p, (t, y) in zip(preds, LABELED):
        if p != y:
            print(f"  disagree: expected {y}, got {p}: {t}")
    assert rate >= 0.6  # well above the 33% chance level; not a claim of accuracy


def test_scores_are_cached_per_key():
    nlp._score_cache.clear()
    first = nlp.score_texts(["Company beat estimates"], keys=["url-1"])
    nlp._score_cache["url-1"]["score"] = 123.0  # tamper: a second call must return the cached entry
    second = nlp.score_texts(["Company beat estimates"], keys=["url-1"])
    assert second["results"][0]["score"] == 123.0
    assert first["results"][0]["label"] in {"positive", "neutral", "negative"}
    nlp._score_cache.clear()


def test_dedupe_by_title_ignores_case_and_punctuation():
    items = [
        {"title": "Apple beats estimates!", "url": "a", "source": "X", "published_at": ""},
        {"title": "apple BEATS estimates", "url": "b", "source": "Y", "published_at": ""},
        {"title": "Apple unveils new phone", "url": "c", "source": "Z", "published_at": ""},
    ]
    assert [i["url"] for i in news_service.dedupe(items)] == ["a", "c"]


def test_parse_yfinance_new_and_old_shapes():
    new = {"content": {"title": "T1", "pubDate": "2026-12-10T14:30:00Z",
                       "canonicalUrl": {"url": "https://x/1"}, "provider": {"displayName": "Reuters"}}}
    old = {"title": "T2", "link": "https://x/2", "publisher": "CNBC", "providerPublishTime": 1765377000}
    out = news_service.parse_yfinance_news([new, old, {"content": {"title": "no url"}}])
    assert [o["title"] for o in out] == ["T1", "T2"]
    assert out[0]["source"] == "Reuters" and out[0]["published_at"] == "2026-12-10T14:30:00Z"
    assert out[1]["source"] == "CNBC" and out[1]["published_at"].endswith("Z")


def test_parse_google_news_strips_source_suffix():
    xml = """<?xml version="1.0"?><rss version="2.0"><channel>
    <item><title>Apple beats estimates - Reuters</title><link>https://g/1</link>
    <pubDate>Wed, 10 Dec 2026 14:30:00 GMT</pubDate><source url="https://reuters.com">Reuters</source></item>
    </channel></rss>"""
    out = news_service.parse_google_news(xml)
    assert out == [{"title": "Apple beats estimates", "url": "https://g/1", "source": "Reuters",
                    "published_at": "2026-12-10T14:30:00Z"}]


def test_daily_series_averages_per_day_and_drops_old():
    now = datetime(2026, 12, 14, tzinfo=timezone.utc)
    hs = [
        {"published_at": "2026-12-13T10:00:00Z", "score": 0.5},
        {"published_at": "2026-12-13T12:00:00Z", "score": -0.1},
        {"published_at": "2026-12-01T12:00:00Z", "score": 0.2},
        {"published_at": "2026-10-01T12:00:00Z", "score": 0.9},  # outside 30 days
    ]
    assert build_daily_series(hs, now) == [
        {"date": "2026-12-01", "avg_score": 0.2, "count": 1},
        {"date": "2026-12-13", "avg_score": 0.2, "count": 2},
    ]


def test_contributions_sum_to_average(monkeypatch):
    from app.services import sentiment_service as ss
    items = [{"title": f"t{i}", "url": f"u{i}", "source": "S", "published_at": f"2026-12-{10 + i}T00:00:00Z"} for i in range(4)]
    monkeypatch.setattr(ss.news_service, "fetch_news", lambda t: {"company_name": "X", "items": items})
    scores = [0.9, -0.5, 0.1, 0.0]
    monkeypatch.setattr(ss.nlp, "score_texts", lambda texts, keys=None: {"model": "finbert", "results": [
        {"label": "positive", "score": s, "probs": None} for s in scores]})
    out = ss._analyze_sync("X")
    assert sum(h["contribution"] for h in out["headlines"]) == pytest.approx(out["avg_score"], abs=1e-3)
    assert out["top_headlines"][0]["score"] == 0.9


def test_summarize_shares_sum_to_100():
    hs = [{"sentiment": "positive", "score": 0.8}, {"sentiment": "negative", "score": -0.6},
          {"sentiment": "neutral", "score": 0.0}, {"sentiment": "neutral", "score": 0.0}]
    s = summarize(hs)
    assert s["avg_score"] == 0.05
    assert s["pct_positive"] + s["pct_neutral"] + s["pct_negative"] == pytest.approx(100.0)


def test_select_spread_covers_more_days_than_newest_n():
    items = [{"title": f"d3-{i}", "published_at": f"2026-12-13T{20-i:02d}:00:00Z"} for i in range(5)]
    items += [{"title": "d2", "published_at": "2026-12-10T10:00:00Z"}, {"title": "d1", "published_at": "2026-12-01T10:00:00Z"}]
    picked = select_spread(items, 4)
    assert {p["published_at"][:10] for p in picked} == {"2026-12-13", "2026-12-10", "2026-12-01"}
    assert [p["published_at"] for p in picked] == sorted((p["published_at"] for p in picked), reverse=True)


def test_daily_series_uses_new_york_days():
    now = datetime(2026, 12, 15, 4, 0, tzinfo=timezone.utc)
    hs = [
        {"published_at": "2026-12-15T01:30:00Z", "score": -0.4},  # 8:30 pm on the 14th in New York
        {"published_at": "2026-12-14T15:00:00Z", "score": 0.2},
    ]
    assert build_daily_series(hs, now) == [{"date": "2026-12-14", "avg_score": -0.1, "count": 2}]


@pytest.mark.parametrize("ticker,name,title,expected", [
    ("AAPL", "Apple Inc.", "$500,000 Put Into QYLD in 2014 Has Paid Out $583,357 in Monthly Checks", False),
    ("AAPL", "Apple Inc.", "Apple margin pressure and memory costs are temporary", True),
    ("AAPL", "Apple Inc.", "Pineapple growers post record profit", False),
    ("MSFT", "Microsoft Corporation", "Wall Street makes bold call on Anthropic stock after 46% rally", False),
    ("NVDA", "NVIDIA Corporation", "Asia stocks fall as chipmakers slide, AI concerns outweigh Oracle beat", False),
    ("NVDA", "NVIDIA Corporation", "Elon Musk calls Nvidia's chips the best", True),
    ("JPM", "JP Morgan Chase & Co.", "JPMorgan faces new defamation claim", True),
    ("KO", "Coca-Cola Company (The)", "Coca-Cola raises its dividend again", True),
    ("GOOGL", "Alphabet Inc.", "Google wins appeal", True),
    ("AMZN", "Amazon.com, Inc.", "Amazon adds 800 jobs", True),
    ("PLTR", "Palantir Technologies Inc.", "Palantir wins army contract", True),
    ("GM", "General Motors Company", "General strike halts French rail", False),
    ("F", "Ford Motor Company", "Plan F: what to do if rates rise", False),
    ("F", "Ford Motor Company", "Automaker (F) lifts outlook", True),
])
def test_headline_names_company(ticker, name, title, expected):
    assert names_company(title, ticker, company_aliases(ticker, name)) is expected


def test_unknown_company_name_is_not_filtered(monkeypatch):
    items = [{"title": "Widgets firm beats estimates", "url": "u", "source": "S", "published_at": "2026-12-13T10:00:00Z"}]
    monkeypatch.setattr(news_service, "fetch_news", lambda t: {"company_name": None, "items": items})
    monkeypatch.setattr(nlp, "score_texts", lambda texts, keys=None: {
        "model": "finbert", "results": [{"label": "positive", "score": 0.5, "probs": None} for _ in texts]})
    out = sentiment_service._analyze_sync("ZZZ")
    assert out["count"] == 1 and out["relevance_checked"] is False and out["left_out"] == 0


def test_only_off_topic_news_is_reported_as_such(monkeypatch):
    items = [{"title": "Markets close lower", "url": "u", "source": "S", "published_at": "2026-12-13T10:00:00Z"}]
    monkeypatch.setattr(news_service, "fetch_news", lambda t: {"company_name": "Apple Inc.", "items": items})
    out = sentiment_service._analyze_sync("AAPL")
    assert out["count"] == 0 and out["left_out"] == 1 and out["message"] == "No recent headlines name this company"


def test_select_spread_caps_each_day():
    items = [{"title": f"a{i}", "published_at": f"2026-12-13T{23 - i:02d}:00:00Z"} for i in range(12)]
    items.append({"title": "b", "published_at": "2026-12-01T10:00:00Z"})
    picked = select_spread(items, 100, per_day=8)
    assert len(picked) == 9 and picked[-1]["title"] == "b"


def test_failed_source_is_named_not_hidden(monkeypatch):
    item = {"title": "Apple rises", "url": "u", "source": "S", "published_at": "2026-12-13T10:00:00Z"}
    monkeypatch.setattr(news_service, "_news_cache", {})
    monkeypatch.setattr(news_service, "get_company_name", lambda t: "Apple Inc.")
    monkeypatch.setattr(news_service, "fetch_yfinance_news", lambda t: [item])
    monkeypatch.setattr(news_service, "fetch_google_news", lambda t, c: None)
    assert news_service.fetch_news("AAPL")["missing"] == ["Google News"]


@pytest.mark.parametrize("title,expected", [("KO Stock Slides 80 Cents", True), ("Fighter wins by KO in round two", False)])
def test_two_letter_ticker_before_stock(title, expected):
    assert names_company(title, "KO", company_aliases("KO", "Coca-Cola Company (The)")) is expected


def _stamped(hours_ago_list, now):
    from datetime import timedelta
    return [
        {"title": f"h{i}", "url": f"u{i}", "source": "s", "published_at": (now - timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M:%SZ")}
        for i, h in enumerate(sorted(hours_ago_list))
    ]


def test_pick_headlines_reserves_slots_for_the_last_24_hours():
    from datetime import datetime, timezone

    now = datetime(2026, 12, 15, 15, 0, tzinfo=timezone.utc)
    # 20 headlines in the last 24 h, then 2 a day for 29 older days
    items = _stamped([h * 1.0 for h in range(1, 21)] + [24 * d + k for d in range(2, 31) for k in (0.5, 5)], now)
    picked = pick_headlines(items, now, n=30, recent_slots=6)
    recent = [p for p in picked if p["title"] in {f"h{i}" for i in range(20)}]
    assert len(picked) == 30 and len(recent) == 6
    assert len({p["url"] for p in picked}) == 30


def test_pick_headlines_gives_unused_slots_back_to_the_last_24_hours():
    from datetime import datetime, timezone

    now = datetime(2026, 12, 15, 15, 0, tzinfo=timezone.utc)
    items = _stamped([h * 1.0 for h in range(1, 21)] + [60, 80, 100], now)  # only 3 older headlines
    picked = pick_headlines(items, now, n=30, recent_slots=6)
    assert len(picked) == 23  # nothing is dropped when there is room


def test_pick_headlines_handles_unreadable_dates():
    from datetime import datetime, timezone

    now = datetime(2026, 12, 15, 15, 0, tzinfo=timezone.utc)
    items = [{"title": "x", "url": "u", "source": "s", "published_at": ""}]
    assert pick_headlines(items, now) == items
