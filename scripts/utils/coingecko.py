"""CoinGecko free API client for Bitcoin market data."""

import threading
import time
import requests
import pandas as pd

BASE_URL = "https://api.coingecko.com/api/v3"

# Rate limit: ~10-30 req/min on free tier.
# The lock ensures concurrent calls batch together instead of serializing
# through a per-call sleep. We track a per-minute request count.
_lock = threading.Lock()
_request_timestamps: list[float] = []
_MAX_PER_MINUTE = 10  # conservative budget for free tier
_MAX_RETRIES = 3


def _rate_limit():
    """Thread-safe rate limiter. Allows concurrent requests within the per-minute budget."""
    with _lock:
        now = time.time()
        # Purge timestamps older than 60s
        _request_timestamps[:] = [t for t in _request_timestamps if now - t < 60]
        if len(_request_timestamps) >= _MAX_PER_MINUTE:
            # Wait until the oldest request falls out of the 60s window
            wait = 60 - (now - _request_timestamps[0]) + 0.1
            time.sleep(max(0, wait))
        _request_timestamps.append(time.time())


def fetch_market_chart(days: float, vs_currency: str = "usd") -> pd.DataFrame:
    """
    Fetch Bitcoin price + volume from /coins/bitcoin/market_chart.

    CoinGecko auto-granularity (free tier):
      days=1      → ~5-min intervals
      days=2-90   → hourly intervals
      days=91+    → daily intervals

    Returns DataFrame with columns: [timestamp, price, volume]
    """
    params = {"vs_currency": vs_currency, "days": days}

    for attempt in range(_MAX_RETRIES):
        _rate_limit()
        resp = requests.get(f"{BASE_URL}/coins/bitcoin/market_chart", params=params, timeout=30)
        if resp.status_code == 429:
            wait = _MIN_INTERVAL * (2 ** (attempt + 1))
            print(f"Rate limited, waiting {wait}s...", file=__import__('sys').stderr)
            time.sleep(wait)
            continue
        resp.raise_for_status()
        break
    else:
        resp.raise_for_status()  # raise on final failure
    data = resp.json()

    prices = pd.DataFrame(data["prices"], columns=["timestamp", "price"])
    volumes = pd.DataFrame(data["total_volumes"], columns=["timestamp", "volume"])

    # Merge on nearest timestamp (they can differ by a few ms)
    prices["timestamp"] = pd.to_datetime(prices["timestamp"], unit="ms", utc=True)
    volumes["timestamp"] = pd.to_datetime(volumes["timestamp"], unit="ms", utc=True)

    df = pd.merge_asof(
        prices.sort_values("timestamp"),
        volumes.sort_values("timestamp"),
        on="timestamp",
        tolerance=pd.Timedelta("2min"),
    )
    return df


def fetch_spot_price(vs_currency: str = "usd") -> float:
    """Fetch current Bitcoin spot price via /simple/price."""
    for attempt in range(_MAX_RETRIES):
        _rate_limit()
        resp = requests.get(
            f"{BASE_URL}/simple/price",
            params={"ids": "bitcoin", "vs_currencies": vs_currency},
            timeout=15,
        )
        if resp.status_code == 429:
            wait = _MIN_INTERVAL * (2 ** (attempt + 1))
            time.sleep(wait)
            continue
        resp.raise_for_status()
        break
    else:
        resp.raise_for_status()
    return resp.json()["bitcoin"][vs_currency]


def resample_ohlcv(df: pd.DataFrame, freq: str) -> pd.DataFrame:
    """
    Resample price+volume data into OHLCV candles.

    Args:
        df: DataFrame with [timestamp, price, volume] columns
        freq: pandas frequency string (e.g. '1D', '1h', '5min')

    Returns DataFrame with columns: [timestamp, open, high, low, close, volume]
    """
    df = df.set_index("timestamp").sort_index()

    ohlcv = df["price"].resample(freq).ohlc()
    ohlcv["volume"] = df["volume"].resample(freq).sum()
    ohlcv = ohlcv.dropna(subset=["open"])
    ohlcv = ohlcv.reset_index()
    ohlcv.columns = ["timestamp", "open", "high", "low", "close", "volume"]
    return ohlcv
