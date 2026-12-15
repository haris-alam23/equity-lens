"""Basic per-client rate limiting for /api, in memory (one worker).

Two sliding one-minute windows per client: all API calls, and the expensive ones (sentiment and
prediction). Limits come from RATE_LIMIT_PER_MIN and RATE_LIMIT_HEAVY_PER_MIN.

Client identity is the last X-Forwarded-For entry (the one added by the nearest proxy, e.g. the
host's load balancer), falling back to the socket address. This is basic abuse protection, not a
security boundary.
"""
import os
import time
from collections import deque
from math import ceil
from typing import Callable, Deque, Dict, Optional

from fastapi import Request
from fastapi.responses import JSONResponse

WINDOW = 60.0
MAX_CLIENTS = 2000
HEAVY_PREFIXES = ("/api/sentiment/", "/api/predict/")


class SlidingWindow:
    def __init__(self, limit: int, clock: Callable[[], float] = time.monotonic):
        self.limit = limit
        self._clock = clock
        self._hits: Dict[str, Deque[float]] = {}

    def check(self, client: str) -> Optional[int]:
        """Record a hit. Returns None if allowed, else seconds until the client may retry."""
        now = self._clock()
        hits = self._hits.get(client)
        if hits is None:
            while len(self._hits) >= MAX_CLIENTS:
                self._hits.pop(next(iter(self._hits)))
            hits = self._hits[client] = deque()
        while hits and now - hits[0] >= WINDOW:
            hits.popleft()
        if len(hits) >= self.limit:
            return max(1, ceil(WINDOW - (now - hits[0])))
        hits.append(now)
        return None


general = SlidingWindow(int(os.getenv("RATE_LIMIT_PER_MIN", "120")))
heavy = SlidingWindow(int(os.getenv("RATE_LIMIT_HEAVY_PER_MIN", "40")))


def client_id(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[-1].strip()
    return request.client.host if request.client else "unknown"


async def rate_limit_middleware(request: Request, call_next):
    path = request.url.path
    if path.startswith("/api/") and request.method != "OPTIONS":
        who = client_id(request)
        wait = general.check(who)
        if wait is None and path.startswith(HEAVY_PREFIXES):
            wait = heavy.check(who)
        if wait is not None:
            return JSONResponse(
                {"detail": f"Too many requests. Try again in {wait} seconds."},
                status_code=429,
                headers={"Retry-After": str(wait)},
            )
    return await call_next(request)
