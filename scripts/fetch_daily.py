#!/usr/bin/env python3
"""
Fetch daily Bitcoin OHLCV candles from Binance.

Usage:
    python scripts/fetch_daily.py 7d
    python scripts/fetch_daily.py 14d
    python scripts/fetch_daily.py 30d
    python scripts/fetch_daily.py 1yr

Output: absolute path to the saved parquet file (one line, stdout).
"""

import sys
from datetime import timezone

import pandas as pd

from utils.binance import fetch_klines
from utils.storage import save_ohlcv

INTERVALS = {
    "7d": 7,
    "14d": 14,
    "30d": 30,
    "1yr": 365,
}


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in INTERVALS:
        print(f"Usage: python {sys.argv[0]} <{'|'.join(INTERVALS.keys())}>", file=sys.stderr)
        sys.exit(1)

    days = INTERVALS[sys.argv[1]]
    df = fetch_klines(interval="1d", limit=days)

    now = pd.Timestamp.now(tz=timezone.utc)
    start = now - pd.Timedelta(days=days)

    path = save_ohlcv(df, timeframe="daily", start_dt=start, end_dt=now)
    print(path)


if __name__ == "__main__":
    main()
