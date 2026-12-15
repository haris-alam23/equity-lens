"""Headline sentiment: FinBERT (ProsusAI/finbert, int8 ONNX export) with a small finance word-list fallback.

score = P(positive) - P(negative), in [-1, 1]. Label is the model's argmax class.
Scores are cached by headline text, so the same headline is never scored twice, whichever
source or URL it came from. The cache can be filled at startup from a file made at build time
(see services/score_seed.py); a score depends only on the text and the model, so it stays valid.
"""
import json
import logging
import os
import re
import threading
import time
from typing import Dict, List, Optional

from ml.resources import HEAVY

log = logging.getLogger(__name__)

MODEL_REPO = "Xenova/finbert"  # int8 ONNX export of ProsusAI/finbert
MODEL_FILES = ("onnx/model_int8.onnx", "tokenizer.json", "config.json")
# Identifies the exact model a saved score came from. A file made with another model is ignored.
MODEL_ID = f"{MODEL_REPO}:{MODEL_FILES[0]}"
SEED_PATH = os.environ.get("SCORE_SEED_PATH") or os.path.join(os.path.dirname(__file__), "..", "..", "score_seed.json")
BATCH_SIZE = 8
MAX_LENGTH = 64
RETRY_AFTER_SECONDS = 300
SCORE_CACHE_MAX = 3000  # a full watchlist of 20 is about 2,000 headlines

_lock = threading.Lock()
_session = None
_tokenizer = None
_id2label: Dict[int, str] = {}
_failed_at: Optional[float] = None
_score_cache: Dict[str, Dict] = {}


def _load() -> bool:
    """Load the ONNX model once. Returns False if it cannot be loaded (retried after 5 minutes).

    Files come from the Hugging Face cache; scripts/download_model.py fills it at build time,
    and hf_hub_download fetches anything missing on first run.
    """
    global _session, _tokenizer, _id2label, _failed_at
    if _session is not None:
        return True
    with _lock:
        if _session is not None:
            return True
        if _failed_at and time.time() - _failed_at < RETRY_AFTER_SECONDS:
            return False
        try:
            import json

            import onnxruntime as ort
            from huggingface_hub import hf_hub_download
            from tokenizers import Tokenizer

            model_path, tok_path, cfg_path = (hf_hub_download(MODEL_REPO, f) for f in MODEL_FILES)
            tok = Tokenizer.from_file(tok_path)
            tok.enable_truncation(max_length=MAX_LENGTH)
            tok.enable_padding()  # pad each batch to its longest sequence
            opts = ort.SessionOptions()
            # The server has a fraction of one CPU. Extra or busy-waiting threads spend that
            # quota doing nothing: at 0.1 CPU, one non-spinning thread was ~40% faster than two.
            opts.intra_op_num_threads = 1
            opts.add_session_config_entry("session.intra_op.allow_spinning", "0")
            # The CPU arena keeps the largest buffers ever requested; with variable-length headline
            # batches that is wasted memory on a small instance. Disable it and the shape-based planner.
            opts.enable_cpu_mem_arena = False
            opts.enable_mem_pattern = False
            with HEAVY:
                sess = ort.InferenceSession(model_path, opts, providers=["CPUExecutionProvider"])
            _id2label = {int(i): l.lower() for i, l in json.load(open(cfg_path))["id2label"].items()}
            _tokenizer, _session = tok, sess
            _failed_at = None
            log.info("FinBERT (int8 ONNX) loaded")
            return True
        except Exception as exc:
            _failed_at = time.time()
            log.warning("FinBERT could not be loaded, using word-list fallback: %s", exc)
            return False


def preload() -> None:
    _load()


def seed_cache(path: str = SEED_PATH) -> int:
    """Load scores saved at build time into the cache. Returns how many were loaded.

    A missing, unreadable or mismatched file loads nothing and is not an error: the app just
    scores everything live."""
    try:
        with open(path) as f:
            saved = json.load(f)
        if saved.get("model") != MODEL_ID:
            log.warning("score seed ignored: made with %r, this server uses %r", saved.get("model"), MODEL_ID)
            return 0
        entries = saved["scores"].items()
    except FileNotFoundError:
        return 0
    except (OSError, ValueError, KeyError, AttributeError) as exc:
        log.warning("score seed could not be read: %s", exc)
        return 0
    loaded = 0
    for text, s in entries:
        try:
            if loaded >= SCORE_CACHE_MAX // 2:  # leave room for live scores
                break
            label, score, probs = s["label"], float(s["score"]), s.get("probs")
            if label not in ("positive", "neutral", "negative") or not -1 <= score <= 1 or not isinstance(text, str):
                continue
            _score_cache.setdefault(text, {"label": label, "score": score, "probs": probs, "model": "finbert"})
            loaded += 1
        except (KeyError, TypeError, ValueError, AttributeError):
            continue
    log.info("score seed: %d headline scores loaded", loaded)
    return loaded


def export_scores(texts: List[str]) -> Dict[str, Dict]:
    """The cached FinBERT scores for these texts, in the form seed_cache reads."""
    out = {}
    for t in texts:
        s = _score_cache.get(t)
        if s and s["model"] == "finbert":
            out[t] = {"label": s["label"], "score": s["score"], "probs": s["probs"]}
    return out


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
    import numpy as np

    input_names = {i.name for i in _session.get_inputs()}
    out: List[Dict] = []
    for start in range(0, len(texts), BATCH_SIZE):
        encs = _tokenizer.encode_batch(texts[start : start + BATCH_SIZE])
        feed = {
            "input_ids": np.array([e.ids for e in encs], dtype=np.int64),
            "attention_mask": np.array([e.attention_mask for e in encs], dtype=np.int64),
            "token_type_ids": np.array([e.type_ids for e in encs], dtype=np.int64),
        }
        logits = _session.run(None, {k: v for k, v in feed.items() if k in input_names})[0]
        e = np.exp(logits - logits.max(axis=-1, keepdims=True))
        probs = e / e.sum(axis=-1, keepdims=True)
        for row in probs.tolist():
            by_label = {_id2label[i]: p for i, p in enumerate(row)}
            label = max(by_label, key=by_label.get)
            out.append({
                "label": label,
                "score": round(by_label["positive"] - by_label["negative"], 3),
                "probs": {k: round(v, 3) for k, v in by_label.items()},
            })
    return out


def score_texts(texts: List[str], keys: Optional[List[str]] = None) -> Dict:
    """Score texts. Returns {"model": "finbert"|"lexicon", "results": [...]} aligned with `texts`.

    `keys` are cache keys; they default to the text itself, which is what callers should use.
    Cached entries keep the model they were scored with, so a fallback score is never
    presented as FinBERT.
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

    log.info("scoring: %d new headlines, %d already cached", len(todo_idx), len(texts) - len(todo_idx))
    if todo_idx:
        todo_texts = [texts[i] for i in todo_idx]
        if use_finbert:
            with HEAVY:  # one heavy job at a time (see ml/resources.py)
                scored = _finbert_scores(todo_texts)
        else:
            scored = [_lexicon_score(t) for t in todo_texts]
        for i, s in zip(todo_idx, scored):
            s = {**s, "model": model_name}
            _score_cache[keys[i]] = s
            results[i] = s
        while len(_score_cache) > SCORE_CACHE_MAX:  # oldest first; keeps memory bounded
            _score_cache.pop(next(iter(_score_cache)))

    used = "finbert" if all(r["model"] == "finbert" for r in results) else "lexicon"
    return {"model": used if results else model_name, "results": results}
