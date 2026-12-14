# EquityLens — Financial Sentiment & Market Intelligence Platform

A full-stack MVP combining real-time stock data, news sentiment analysis, and ML predictions into a single, clean interface.

Access it here: https://equity-lens-ai.vercel.app/
---

## Project Structure

```
equityLens/
├── backend/          FastAPI API server
│   ├── app/
│   │   ├── main.py
│   │   ├── routers/  stock · sentiment · predict
│   │   ├── services/ stock_service · news_service · nlp · sentiment_service
│   │   └── models/   schemas.py (Pydantic)
│   ├── requirements.txt
│   └── .env.example
├── frontend/         React + Vite + Tailwind
│   └── src/
│       ├── App.jsx
│       ├── components/
│       ├── hooks/    useStockData.js
│       └── api/      client.js
├── ml/               Scikit-learn model
│   ├── features.py   Feature engineering
│   ├── features.py   One feature function used by training and live prediction
│   ├── evaluate.py   Walk-forward validation, baseline, verdict
│   ├── model.py      Train + predict
│   └── train.py      CLI training script
└── database/
    └── schema.sql    PostgreSQL schema
```

---

## Running Locally

### 1. Backend

```bash
cd backend

# Create and activate virtual env
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# No API keys needed. The first run downloads the FinBERT int8 ONNX model (~110 MB).

# Start the server
uvicorn app.main:app --reload --port 8000
```

API docs available at: http://localhost:8000/docs

---

### 2. Frontend

```bash
cd frontend

npm install
npm run dev
```

App available at: http://localhost:5173

---

### 3. ML Model (optional pre-training)

The model auto-trains on first prediction request. To pre-train manually:

```bash
# From the project root
cd backend
python -m ml.train          # trains on SPY (default)
python -m ml.train AAPL     # trains on a specific ticker
```

---

## API Endpoints

| Endpoint | Description |
|---|---|
| `GET /api/stock/{ticker}` | Price history + MA5/MA10 |
| `GET /api/sentiment/{ticker}` | FinBERT sentiment for up to 30 recent headlines: all scores, top movers, daily series |
| `GET /api/predict/{ticker}` | Next-day direction output plus walk-forward accuracy, baseline and test days |

---

## Features

- **Price Chart** — 3-month close price with 5-day and 10-day moving averages (Recharts)
- **Sentiment Analysis** — FinBERT (`ProsusAI/finbert`, int8 ONNX export, ~110 MB, CPU) scores up to 30 recent headlines from yfinance news and Google News RSS (no API key). If there is no news the UI says so; if FinBERT cannot load, a small word list is used and labeled as such. Run `cd backend && python -m pytest -s` to see how often the model agrees with hand-labeled finance sentences.
- **Signal breakdown** — momentum, news sentiment and the model verdict shown side by side, deliberately not blended into one score
- **Caching and rate limits** — in-memory caches (prices 60 s, predictions 5 min, sentiment up to 20 min, since headlines and results are each cached for 10) and per-client limits of 120 API calls a minute, 40 of them sentiment/prediction (`RATE_LIMIT_PER_MIN`, `RATE_LIMIT_HEAVY_PER_MIN`)
- **ML Prediction** — one Random Forest per ticker on price/volume features, trained on the first request (about 3 s). Accuracy is measured with 5-fold walk-forward validation (about 1,000 test days) and compared to an always-predict-the-majority-class baseline. On the 12 tickers tested (`ml/metrics_basket.json`) the model has **no reliable edge over the baseline**: mean accuracy 50.4% vs 51.7% baseline. The UI shows that verdict rather than hiding it. Sentiment is not a model input.
- **Dark UI** — Tailwind CSS dark theme with loading skeletons and per-section error handling

---

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Optional | PostgreSQL URL for user/watchlist features |

No API keys are required. Prices and news come from yfinance and Google News RSS.
