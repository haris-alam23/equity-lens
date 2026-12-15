# EquityLens

See what the news says about your stocks. EquityLens scores recent headlines with a finance language model, lines up a month of news mood beside the price, and says plainly when its own forecast is no better than guessing.

A stock research project: FastAPI backend, React frontend, scikit-learn model. No paid API keys. For education only, not financial advice.

Live demo: https://equity-lens-ai.vercel.app/

![Home: every watchlist stock on one chart, with daily news scores](docs/screenshots/home.png)

## What it does

- **Home** – your watchlist's 30-day price changes on one chart, today's news score and a 30-day color strip for each stock, the biggest headlines of the last 24 hours, and alerts. Prices load first; the news is scored when you press "Score the news", because scoring is slow on a small server.
- **Research** – one stock: price with daily news mood underneath, three plain-language summary lines, every scored headline (filter good or bad), key numbers, and the model's test results.
- **Compare** – two or three stocks: 3-month % change, news strips on the same days, and a side-by-side table.

![Research: price, daily news mood and headlines](docs/screenshots/research.png)
![Compare: price change and news mood for three stocks](docs/screenshots/compare.png)

The watchlist and alerts are stored in your browser. A first visit starts with AAPL, MSFT, NVDA, TSLA and JPM. Alerts are checked only while Home is open and visible (prices about every 5 minutes, news every 10, and news only once scored). There is no email, push or pop-up.

## News sentiment

- Headlines come from Yahoo Finance (via `yfinance`) and Google News RSS.
- Only headlines that name the company or ticker are counted. This is a simple name match: a passing mention counts, and a headline naming only a product or a person is missed.
- Up to 30 headlines per stock: up to 6 from the last 24 hours, the rest picked one day at a time across about 30 days, so most older days rest on one or two. This keeps the app fast enough for a small free server.
- They are scored by FinBERT (`ProsusAI/finbert`, int8 ONNX export, CPU). Score = P(positive) − P(negative), from −1 to +1. Most headlines score as neutral, so averages sit near zero.
- Days are New York dates, the same calendar as prices.
- If there is no news the app says so. If a source fails, it says the result rests on fewer headlines. If FinBERT cannot load, a small word list is used and labeled.

**Check against hand labels:** on 20 finance sentences labeled before running the model, FinBERT agreed on 15 and the word list on 18. The 20-sentence set is small and keyword-heavy, which favors a word list, and the list was also adjusted using these same sentences, so its 18 is inflated. The int8 model is slightly less accurate than the full FinBERT (15 vs 16 of 20) and noisier (on 20 real headlines, 3 labels differed); I used it to fit the memory limit. FinBERT's misses include reading "short interest climbs to a two-year high" as positive. Run `python -m pytest -s -k agreement` in `backend/` to reproduce.

News sentiment is **not** an input to the forecast model: there is no history of it to train on.

## The forecast model

- **Predicts:** whether the next trading day's close will be higher than today's.
- **How:** one Random Forest (100 trees) per ticker on 7 price and volume features, trained on the first request.
- **Test:** 5-fold walk-forward validation. It trains on the past and is scored on days it has not seen, about 1,035 test days per ticker.
- **Baseline:** always guess the most common direction.
- **Result:** on 12 tickers (SPY, AAPL, MSFT, NVDA, TSLA, JPM, XOM, PFE, KO, AMZN, GOOGL, WMT) mean accuracy was **50.4%** against a **51.7%** baseline. **No ticker showed a reliable edge.** A gap under about 3 points is within noise: with about 1,035 test days, the standard error of an accuracy near 50% is about 1.6 points, so 3 points is about two standard errors.
- Adding RSI, MACD, volume change and market return did not help out of sample, so they are not used.
- **Limits:** daily direction is close to a coin flip. Fees, slippage and changing market conditions are ignored.

Saved results are in [`ml/metrics_basket.json`](ml/metrics_basket.json), measured on 14 December 2026.

## Run it locally

Needs Python 3.11 or 3.12 and Node 20 or newer.

```bash
# backend
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

The first run downloads the FinBERT model (about 110 MB). API docs are at http://localhost:8000/docs.

```bash
# frontend, in a second terminal
cd frontend
npm install
npm run dev
```

Open http://localhost:5173.

```bash
# tests
cd backend && python -m pytest

# optional: train and evaluate from the command line, run from the repo root
backend/.venv/bin/python -m ml.train AAPL
```

## Deploy

The `Dockerfile` builds the frontend and backend into one image that serves both, and downloads the model at build time. It runs one worker on purpose: the model and caches live in memory.

It is tuned for a small free server (Render's free plan: 512 MB of memory and 0.1 CPU). The model loads once when the server starts, and nothing is scored until someone asks. Measured in Docker with the same limits (0.1 CPU, memory capped at 450 MB), on a laptop, so Render's numbers will differ:

- The server answers about 11 to 14 seconds after it starts.
- Prices come back in 2 to 5 seconds. Scoring one stock's news takes 18 to 25 seconds, and all five default stocks about two minutes.
- Memory peaked at 384 MB in that run, and at 392 to 395 MB in a heavier test of 18 stocks plus 8 three-stock comparisons (no CPU limit, 30 headlines, stand-in news).

A free server sleeps when idle. The first request after that takes about a minute, and the site shows "Waking up the server" while it waits.

To host the frontend separately (for example on Vercel, with `frontend/` as the root), set `VITE_API_URL` to the backend's address.

| Variable | Where | Purpose |
|---|---|---|
| `VITE_API_URL` | frontend build | Backend address, if hosted separately |
| `RATE_LIMIT_PER_MIN` | backend | API calls per client per minute (default 120) |
| `RATE_LIMIT_HEAVY_PER_MIN` | backend | Sentiment and prediction calls per minute (default 40) |

## API

| Endpoint | Returns |
|---|---|
| `GET /api/stock/{ticker}?period=3mo` | Prices, moving averages, volume, RSI, key numbers |
| `GET /api/sentiment/{ticker}` | Scored headlines, averages, daily series |
| `GET /api/predict/{ticker}` | Next-day lean with walk-forward accuracy and baseline |
| `GET /api/model-summary` | Saved test results for the 12 tickers |
| `GET /healthz` | Health check |

Results are cached in memory: prices 60 seconds, predictions 5 minutes, sentiment up to 20 minutes.

## Layout

```
backend/   FastAPI app (app/), tests, model download script
frontend/  React + Vite + Tailwind (src/pages, src/components, src/hooks, src/lib)
ml/        features, walk-forward evaluation, training, saved results
docs/      screenshots
```

## Not built yet

SEC filings, a company-name search, accounts, and any look back at what prices did after bad news days (that needs a saved history of daily sentiment).
