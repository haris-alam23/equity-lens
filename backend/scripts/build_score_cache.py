"""Docker build step: save FinBERT scores for the default stocks' current headlines.

Always exits 0, so a news outage at build time can never fail the build.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, ".."), os.path.join(HERE, "..", "..")]  # backend/ and the repo root (ml/)

if __name__ == "__main__":
    try:
        from app.services import nlp
        from app.services.score_seed import DEFAULT_TICKERS, build_seed

        saved = build_seed(sys.argv[1:] or DEFAULT_TICKERS, nlp.SEED_PATH)
        print(f"score seed: {len(saved['scores'])} headline scores")
        for ticker, result in saved["per_stock"].items():
            print(f"  {ticker}: {result}")
    except Exception as exc:
        print(f"score seed: nothing saved ({type(exc).__name__}: {exc})")
