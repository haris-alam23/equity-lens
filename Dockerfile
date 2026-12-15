# ── Stage 1: Build React frontend ──────────────────────────────────────────
FROM node:20-slim AS frontend-builder

WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm install
COPY frontend/ ./
RUN npm run build

# ── Stage 2: Python backend ─────────────────────────────────────────────────
FROM python:3.11-slim

WORKDIR /app

# System deps (needed for some Python packages)
RUN apt-get update && apt-get install -y --no-install-recommends gcc && rm -rf /var/lib/apt/lists/*

# Install Python dependencies
COPY backend/requirements.txt ./backend/
RUN pip install --no-cache-dir -r backend/requirements.txt

# Download the int8 ONNX FinBERT at build time (not committed to Git). HF_HOME keeps the cache in the image.
ENV HF_HOME=/app/.hf-cache
COPY backend/scripts/download_model.py ./download_model.py
RUN python download_model.py && rm download_model.py
# The model is in the image now, so don't contact Hugging Face again when the server starts.
ENV HF_HUB_OFFLINE=1

# Copy backend and ML module
COPY backend/ ./backend/
COPY ml/ ./ml/

# Copy built frontend from stage 1
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

# Fewer glibc malloc arenas: threaded Python otherwise fragments memory (measured ~30 MB saved).
ENV MALLOC_ARENA_MAX=2
# One thread for numeric libraries: the free server has a fraction of one CPU.
ENV OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1

# Compile ahead of time so startup doesn't have to.
RUN python -m compileall -q backend/app ml

WORKDIR /app/backend

# Score the default stocks' current headlines once, at build time, and save the scores. At startup
# the server loads them, so "Score the news" only has to score headlines it hasn't seen.
# The step can't fail the build. The two ARGs change the step's text, so a cached layer from an
# earlier build isn't reused: RENDER_GIT_COMMIT changes with every commit (Render passes service
# environment variables as build args), CACHE_BUST is for forcing it by hand.
ARG RENDER_GIT_COMMIT=none
ARG CACHE_BUST=none
RUN echo "score seed for commit $RENDER_GIT_COMMIT, bust $CACHE_BUST" && (timeout 300 python scripts/build_score_cache.py; echo "score seed step ended with code $?")

EXPOSE 8000

# One worker only: the model and caches live in process memory, and the memory budget is small.
CMD uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1
