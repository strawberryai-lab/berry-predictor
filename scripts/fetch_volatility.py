#!/usr/bin/env python3
"""
Fetch 5-minute Bitcoin candles and compute volatility + derivatives from Binance.

Computes per-candle:
    - true_range: max(high-low, abs(high-prev_close), abs(low-prev_close))
    - atr_{period}: rolling average true range (default 6-period)
    - body_ratio: abs(close-open) / (high-low), 0-1 scale
        (low = indecision/wicks, high = strong directional candle)
    - taker_buy_ratio: taker_buy_volume / volume (aggressive buyer/seller pressure)

Also fetches futures positioning data:
    - open_interest_btc / open_interest_usd + OI rate of change
    - long/short account ratio (top traders)

Usage:
    python scripts/fetch_volatility.py 30m
    python scripts/fetch_volatility.py 1hr
    python scripts/fetch_volatility.py 4hr

Output: absolute path to the saved parquet file (one line, stdout).
"""

import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import timezone

import pandas as pd

from utils.binance import (
    fetch_klines_with_taker_volume,
    fetch_open_interest_hist,
    fetch_long_short_ratio,
)
from utils.storage import save_ohlcv

INTERVALS = {
    "30m": 6,
    "1hr": 12,
    "4hr": 48,
}

ATR_PERIOD = 6


def _compute_volatility(df: pd.DataFrame) -> pd.DataFrame:
    """Add true range, ATR, and body ratio columns to OHLCV DataFrame."""
    prev_close = df["close"].shift(1)

    # True Range
    df["true_range"] = pd.concat([
        df["high"] - df["low"],
        (df["high"] - prev_close).abs(),
        (df["low"] - prev_close).abs(),
    ], axis=1).max(axis=1)

    # ATR (rolling mean of true range)
    df[f"atr_{ATR_PERIOD}"] = df["true_range"].rolling(window=ATR_PERIOD, min_periods=1).mean().round(2)

    # Body ratio: how much of the candle is body vs wick (0 = all wick, 1 = no wick)
    candle_range = df["high"] - df["low"]
    df["body_ratio"] = ((df["close"] - df["open"]).abs() / candle_range).where(candle_range > 0, 0.0).round(4)

    return df


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in INTERVALS:
        print(f"Usage: python {sys.argv[0]} <{'|'.join(INTERVALS.keys())}>", file=sys.stderr)
        sys.exit(1)

    candles = INTERVALS[sys.argv[1]]

    # Fetch all three data sources in parallel
    with ThreadPoolExecutor(max_workers=3) as pool:
        future_klines = pool.submit(fetch_klines_with_taker_volume, interval="5m", limit=candles)
        future_oi = pool.submit(fetch_open_interest_hist, period="5m", limit=candles)
        future_ls = pool.submit(fetch_long_short_ratio, period="5m", limit=candles)

        df = future_klines.result()
        oi_df = future_oi.result()
        ls_df = future_ls.result()

    # Compute volatility metrics
    df = _compute_volatility(df)

    # Merge OI data (align by nearest timestamp)
    if not oi_df.empty:
        oi_df = oi_df.rename(columns={"timestamp": "oi_timestamp"})
        df = pd.merge_asof(
            df.sort_values("timestamp"),
            oi_df.sort_values("oi_timestamp"),
            left_on="timestamp",
            right_on="oi_timestamp",
            direction="nearest",
        )
        # OI rate of change (% change from previous period)
        df["oi_change_pct"] = df["open_interest_btc"].pct_change().round(4)
        df.drop(columns=["oi_timestamp"], inplace=True, errors="ignore")

    # Merge long/short ratio (align by nearest timestamp)
    if not ls_df.empty:
        ls_df = ls_df.rename(columns={"timestamp": "ls_timestamp"})
        df = pd.merge_asof(
            df.sort_values("timestamp"),
            ls_df.sort_values("ls_timestamp"),
            left_on="timestamp",
            right_on="ls_timestamp",
            direction="nearest",
        )
        df.drop(columns=["ls_timestamp"], inplace=True, errors="ignore")

    now = pd.Timestamp.now(tz=timezone.utc)
    start = df["timestamp"].iloc[0]

    path = save_ohlcv(df, timeframe="volatility", start_dt=start, end_dt=now)
    print(path)


if __name__ == "__main__":
    main()
