#!/usr/bin/env python3
"""
Fetch hourly Bitcoin OHLCV candles from Binance.

Usage:
    python scripts/fetch_hourly.py 24hr
    python scripts/fetch_hourly.py 72hr
    python scripts/fetch_hourly.py 7d

Output: absolute path to the saved parquet file (one line, stdout).
"""

import sys
from datetime import timezone

import pandas as pd

from utils.binance import fetch_klines
from utils.storage import save_ohlcv

INTERVALS = {
    "24hr": 24,
    "72hr": 72,
    "7d": 168,
}


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in INTERVALS:
        print(f"Usage: python {sys.argv[0]} <{'|'.join(INTERVALS.keys())}>", file=sys.stderr)
        sys.exit(1)

    hours = INTERVALS[sys.argv[1]]
    df = fetch_klines(interval="1h", limit=hours)

    now = pd.Timestamp.now(tz=timezone.utc)
    start = now - pd.Timedelta(hours=hours)

    path = save_ohlcv(df, timeframe="hourly", start_dt=start, end_dt=now)
    print(path)


if __name__ == "__main__":
    main()
