"""Headline sentiment: FinBERT (ProsusAI/finbert) with a small finance word-list fallback.

score = P(positive) - P(negative), in [-1, 1]. Label is the model's argmax class.
Scores are cached per URL (or per normalized title when there is no URL) so the same
headline is never scored twice.
"""
import logging
import re
import threading
import time
from typing import Dict, List, Optional

log = logging.getLogger(__name__)

MODEL_NAME = "ProsusAI/finbert"
BATCH_SIZE = 16
MAX_LENGTH = 64
RETRY_AFTER_SECONDS = 300

_lock = threading.Lock()
_tokenizer = None
_model = None
_failed_at: Optional[float] = None
_score_cache: Dict[str, Dict] = {}


def _load() -> bool:
    """Load FinBERT once. Returns False if it cannot be loaded (retried after 5 minutes)."""
    global _tokenizer, _model, _failed_at
    if _model is not None:
        return True
    with _lock:
        if _model is not None:
            return True
        if _failed_at and time.time() - _failed_at < RETRY_AFTER_SECONDS:
            return False
        try:
            from transformers import AutoModelForSequenceClassification, AutoTokenizer

            _tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)
            _model = AutoModelForSequenceClassification.from_pretrained(MODEL_NAME)
            _model.eval()
            _failed_at = None
            log.info("FinBERT loaded")
            return True
        except Exception as exc:
            _failed_at = time.time()
            log.warning("FinBERT could not be loaded, using word-list fallback: %s", exc)
            return False


def preload() -> None:
    _load()


# ── Fallback: tiny finance word list (used only if FinBERT cannot load) ─────────────
POSITIVE_WORDS = {
    "beat", "beats", "surge", "surges", "soar", "soars", "jump", "jumps", "rally", "rallies",
    "gain", "gains", "rise", "rises", "record", "upgrade", "upgrades", "upgraded", "outperform",
    "growth", "profit", "profits", "strong", "raises", "raised", "boost", "boosts", "approval",
    "approved", "wins", "win", "buyback", "dividend", "bullish", "exceeds", "tops", "higher",
}
NEGATIVE_WORDS = {
    "miss", "misses", "missed", "plunge", "plunges", "fall", "falls", "drop", "drops", "slump",
    "downgrade", "downgrades", "downgraded", "underperform", "loss", "losses", "weak", "cuts",
    "cut", "lawsuit", "sues", "probe", "investigation", "recall", "recalls", "fraud", "layoffs",
    "bankruptcy", "default", "warning", "warns", "bearish", "lower", "decline", "declines",
    "fine", "fined", "penalty", "liability", "short", "slide", "slides",
}


def _lexicon_score(text: str) -> Dict:
    words = re.findall(r"[a-z']+", text.lower())
    pos = sum(w in POSITIVE_WORDS for w in words)
    neg = sum(w in NEGATIVE_WORDS for w in words)
    total = pos + neg
    score = 0.0 if total == 0 else (pos - neg) / total
    label = "positive" if score > 0.2 else "negative" if score < -0.2 else "neutral"
    # A word list has no class probabilities; don't invent them.
    return {"label": label, "score": round(score, 3), "probs": None}


# ── FinBERT ──────────────────────────────────────────────────────────────────────────
def _finbert_scores(texts: List[str]) -> List[Dict]:
    import torch

    out: List[Dict] = []
    id2label = {int(i): l.lower() for i, l in _model.config.id2label.items()}
    for start in range(0, len(texts), BATCH_SIZE):
        batch = texts[start : start + BATCH_SIZE]
        enc = _tokenizer(batch, padding=True, truncation=True, max_length=MAX_LENGTH, return_tensors="pt")
        with torch.no_grad():
            probs = torch.softmax(_model(**enc).logits, dim=-1)
        for row in probs.tolist():
            by_label = {id2label[i]: p for i, p in enumerate(row)}
            label = max(by_label, key=by_label.get)
            out.append({
                "label": label,
                "score": round(by_label["positive"] - by_label["negative"], 3),
                "probs": {k: round(v, 3) for k, v in by_label.items()},
            })
    return out


def score_texts(texts: List[str], keys: Optional[List[str]] = None) -> Dict:
    """Score texts. Returns {"model": "finbert"|"lexicon", "results": [...]} aligned with `texts`.

    `keys` are cache keys (URLs); defaults to the text itself. Cached entries keep the
    model they were scored with, so a fallback score is never presented as FinBERT.
    """
    keys = keys or texts
    use_finbert = _load()
    model_name = "finbert" if use_finbert else "lexicon"

    results: List[Optional[Dict]] = [None] * len(texts)
    todo_idx = []
    for i, k in enumerate(keys):
        cached = _score_cache.get(k)
        # Reuse a cached score unless we now have FinBERT and the cached one is a fallback.
        if cached and (cached["model"] == model_name or cached["model"] == "finbert"):
            results[i] = cached
        else:
            todo_idx.append(i)

    if todo_idx:
        todo_texts = [texts[i] for i in todo_idx]
        scored = _finbert_scores(todo_texts) if use_finbert else [_lexicon_score(t) for t in todo_texts]
        for i, s in zip(todo_idx, scored):
            s = {**s, "model": model_name}
            _score_cache[keys[i]] = s
            results[i] = s

    used = "finbert" if all(r["model"] == "finbert" for r in results) else "lexicon"
    return {"model": used if results else model_name, "results": results}
