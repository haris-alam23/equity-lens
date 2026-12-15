"""Small in-memory TTL cache with request coalescing.

One worker process, so a dict is enough. Concurrent requests for the same key share a single
computation instead of hitting yfinance or the model several times. Size is bounded because the
server has a small memory budget. Errors are never cached.
"""
import asyncio
import time
from typing import Any, Awaitable, Callable, Dict, Hashable, Tuple


class TTLCache:
    def __init__(self, ttl: float, max_entries: int, clock: Callable[[], float] = time.monotonic):
        self.ttl = ttl
        self.max_entries = max_entries
        self._clock = clock
        self._data: Dict[Hashable, Tuple[float, Any]] = {}
        self._locks: Dict[Hashable, asyncio.Lock] = {}

    def _get(self, key):
        hit = self._data.get(key)
        if hit and self._clock() - hit[0] < self.ttl:
            return True, hit[1]
        return False, None

    async def get_or_compute(
        self,
        key: Hashable,
        compute: Callable[[], Awaitable[Any]],
        cache_if: Callable[[Any], bool] = lambda value: True,
    ) -> Any:
        found, value = self._get(key)
        if found:
            return value
        lock = self._locks.setdefault(key, asyncio.Lock())
        try:
            async with lock:
                found, value = self._get(key)  # another request may have filled it while we waited
                if found:
                    return value
                value = await compute()
                if cache_if(value):
                    self._data.pop(key, None)
                    self._data[key] = (self._clock(), value)
                    while len(self._data) > self.max_entries:  # oldest first
                        self._data.pop(next(iter(self._data)))
                return value
        finally:
            if not lock.locked():
                self._locks.pop(key, None)
