"""Storage utilities for saving OHLCV data to parquet files."""

import os
from pathlib import Path
import pandas as pd

DATA_ROOT = Path(__file__).resolve().parent.parent.parent / "data" / "bitcoin"


def save_ohlcv(
    df: pd.DataFrame,
    timeframe: str,
    start_dt: pd.Timestamp,
    end_dt: pd.Timestamp,
) -> str:
    """
    Save OHLCV DataFrame to a parquet file with organized directory structure.

    Directory layout: data/bitcoin/{timeframe}/{YYYY}/{MM}/
    File name: bitcoin_{timeframe}_{start}_to_{end}.parquet

    Args:
        df: OHLCV DataFrame
        timeframe: one of 'daily', 'hourly', '5minute'
        start_dt: range start timestamp
        end_dt: range end timestamp

    Returns:
        Absolute path to the saved parquet file.
    """
    date_fmt = "%Y-%m-%dT%H%M" if timeframe != "daily" else "%Y-%m-%d"
    start_str = start_dt.strftime(date_fmt)
    end_str = end_dt.strftime(date_fmt)

    # Organize by year/month of the end date
    out_dir = DATA_ROOT / timeframe / end_dt.strftime("%Y") / end_dt.strftime("%m")
    out_dir.mkdir(parents=True, exist_ok=True)

    filename = f"bitcoin_{timeframe}_{start_str}_to_{end_str}.parquet"
    filepath = out_dir / filename

    df.to_parquet(filepath, index=False, engine="pyarrow")
    return str(filepath.resolve())
