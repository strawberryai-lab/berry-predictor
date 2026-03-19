#!/usr/bin/env python3
"""
Fetch 5-minute Bitcoin OHLCV candles from Binance.

Usage:
    python scripts/fetch_5minute.py 30m
    python scripts/fetch_5minute.py 1hr
    python scripts/fetch_5minute.py 4hr

Output: absolute path to the saved parquet file (one line, stdout).
"""

import sys
from datetime import timezone

import pandas as pd

from utils.binance import fetch_klines
from utils.storage import save_ohlcv

INTERVALS = {
    "30m": 6,
    "1hr": 12,
    "4hr": 48,
}


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in INTERVALS:
        print(f"Usage: python {sys.argv[0]} <{'|'.join(INTERVALS.keys())}>", file=sys.stderr)
        sys.exit(1)

    candles = INTERVALS[sys.argv[1]]
    df = fetch_klines(interval="5m", limit=candles)

    now = pd.Timestamp.now(tz=timezone.utc)
    start = df["timestamp"].iloc[0]

    path = save_ohlcv(df, timeframe="5minute", start_dt=start, end_dt=now)
    print(path)


if __name__ == "__main__":
    main()
