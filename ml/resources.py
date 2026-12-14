"""Process-wide lock for memory-heavy work (model training and FinBERT scoring).

The server runs one worker on a small memory budget. Training and scoring each allocate large
temporary buffers, so they take this lock and run one at a time instead of overlapping.
"""
import threading

HEAVY = threading.Lock()
