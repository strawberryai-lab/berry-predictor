#!/usr/bin/env python3
"""
Fetch current and previous BTC up/down market data from Polymarket.

Usage:
    python scripts/fetch_polymarket.py 5m
    python scripts/fetch_polymarket.py 15m

Output (JSON to stdout):
    {
        "timeframe": "5m",
        "current_timestamp": "2026-03-18T15:00:00+00:00",
        "market_start_timestamp": "2026-03-18T15:00:00+00:00",
        "market_end_timestamp": "2026-03-18T15:05:00+00:00",
        "seconds_remaining": 187,
        "up_price": 0.535,
        "down_price": 0.465,
        "btc_spot_price": 71200.50,
        "btc_price_to_beat": 71387.16,
        "btc_price_change": -186.66,
        "current_slug": "btc-updown-5m-1773846000",
        "previous_winner": "Up",
        "previous_slug": "btc-updown-5m-1773845400"
    }
"""

import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone

import requests

sys.path.insert(0, __import__("os").path.dirname(__file__))
from utils.binance import (
    fetch_kline_at, fetch_spot_price,
    fetch_order_book, fetch_funding_rate, fetch_open_interest,
    fetch_klines_with_taker_volume, fetch_open_interest_hist,
    fetch_long_short_ratio,
)

GAMMA_API = "https://gamma-api.polymarket.com"

_MAX_LOOKBACK = 6

TIMEFRAMES = {
    "5m": {"seconds": 300, "slug_prefix": "btc-updown-5m"},
    "15m": {"seconds": 900, "slug_prefix": "btc-updown-15m"},
}


def _current_window_ts(window_seconds: int) -> int:
    """Get the start timestamp of the current window."""
    return int(time.time() // window_seconds) * window_seconds


def _fetch_event(slug: str) -> dict | None:
    """Fetch a Polymarket event by slug. Returns None if not found."""
    resp = requests.get(f"{GAMMA_API}/events", params={"slug": slug}, timeout=15)
    resp.raise_for_status()
    data = resp.json()
    if not data:
        return None
    return data[0]


def _parse_market_prices(market: dict) -> dict:
    """Extract Up/Down prices from a market dict."""
    outcomes = json.loads(market["outcomes"])
    prices = json.loads(market["outcomePrices"])
    up_idx = outcomes.index("Up")
    down_idx = outcomes.index("Down")
    return {
        "up_price": float(prices[up_idx]),
        "down_price": float(prices[down_idx]),
    }


def _find_last_resolved(window_ts: int, window_seconds: int, slug_prefix: str) -> dict | None:
    """
    Fire all lookback requests in parallel, return the most recent resolved market.
    """
    candidates = []
    for i in range(1, _MAX_LOOKBACK + 1):
        ts = window_ts - (window_seconds * i)
        candidates.append((i, ts, f"{slug_prefix}-{ts}"))

    results = {}

    with ThreadPoolExecutor(max_workers=_MAX_LOOKBACK) as pool:
        future_to_idx = {
            pool.submit(_fetch_event, slug): (idx, ts, slug)
            for idx, ts, slug in candidates
        }
        for future in as_completed(future_to_idx):
            idx, ts, slug = future_to_idx[future]
            try:
                event = future.result()
            except Exception:
                continue
            if not event:
                continue

            market = event["markets"][0]
            is_closed = market.get("closed", False)
            prices = _parse_market_prices(market)

            if is_closed and (prices["up_price"] in (0.0, 1.0)):
                results[idx] = {
                    "previous_winner": "Up" if prices["up_price"] == 1.0 else "Down",
                    "previous_up_close_price": prices["up_price"],
                    "previous_down_close_price": prices["down_price"],
                    "previous_slug": slug,
                    "previous_window_start": datetime.fromtimestamp(ts, tz=timezone.utc).isoformat(),
                    "previous_window_end": datetime.fromtimestamp(ts + window_seconds, tz=timezone.utc).isoformat(),
                }

    if not results:
        return None
    return results[min(results)]


def _build_btc_prices(window_ts: int, prev_window_ts: int, window_seconds: int,
                       spot: float, open_kline: dict, prev_open_kline: dict, prev_close_kline: dict) -> dict:
    """Build BTC price context from pre-fetched Binance data."""
    return {
        "btc_spot_price": spot,
        "btc_price_to_beat": open_kline["open"],
        "btc_price_to_beat_timestamp": datetime.fromtimestamp(open_kline["open_time"], tz=timezone.utc).isoformat(),
        "btc_price_change": round(spot - open_kline["open"], 2),
        "previous_btc_open_price": prev_open_kline["open"],
        "previous_btc_close_price": prev_close_kline["close"],
        "previous_btc_price_change": round(prev_close_kline["close"] - prev_open_kline["open"], 2),
        "btc_price_source": "binance BTCUSDT spot (same source as Chainlink BTC/USD feed)",
    }


def fetch_current_market(timeframe: str) -> dict:
    """
    Fetch the active BTC market and the last resolved one for a given timeframe.

    All independent API calls run in parallel:
      - Current market event (Polymarket)
      - BTC spot price (Binance)
      - BTC kline at current window open (Binance)
      - BTC klines at previous window open + close (Binance)
      - All lookback windows for previous resolved market (Polymarket)
    """
    tf = TIMEFRAMES[timeframe]
    window_seconds = tf["seconds"]
    slug_prefix = tf["slug_prefix"]

    now = time.time()
    window_ts = _current_window_ts(window_seconds)
    prev_window_ts = window_ts - window_seconds
    slug = f"{slug_prefix}-{window_ts}"

    # Previous window close = last 1m kline before current window start
    prev_close_ts = window_ts - 60

    with ThreadPoolExecutor(max_workers=12) as pool:
        future_event = pool.submit(_fetch_event, slug)
        future_spot = pool.submit(fetch_spot_price)
        future_open_kline = pool.submit(fetch_kline_at, window_ts)
        future_prev_open = pool.submit(fetch_kline_at, prev_window_ts)
        future_prev_close = pool.submit(fetch_kline_at, prev_close_ts)
        future_resolved = pool.submit(
            _find_last_resolved, window_ts, window_seconds, slug_prefix
        )
        future_book = pool.submit(fetch_order_book)
        future_funding = pool.submit(fetch_funding_rate)
        future_oi = pool.submit(fetch_open_interest)
        future_taker = pool.submit(fetch_klines_with_taker_volume, "5m", 6)
        # Batch futures-data endpoints sequentially to avoid rate limits
        def _fetch_futures_data():
            oi_h, ls_r = None, None
            try:
                oi_h = fetch_open_interest_hist("BTCUSDT", "5m", 6)
            except Exception:
                pass
            try:
                ls_r = fetch_long_short_ratio("BTCUSDT", "5m", 3)
            except Exception:
                pass
            return oi_h, ls_r
        future_futures = pool.submit(_fetch_futures_data)

        event = future_event.result()
        if not event:
            print(f"No market found for {slug}, market may not be active yet.", file=sys.stderr)
            sys.exit(1)

        spot = future_spot.result()
        open_kline = future_open_kline.result()
        prev_open_kline = future_prev_open.result()
        prev_close_kline = future_prev_close.result()
        resolved = future_resolved.result()
        order_book = future_book.result()
        funding = future_funding.result()
        oi = future_oi.result()

        # New signals — wrapped in try/except so they don't break the main flow
        try:
            taker_df = future_taker.result()
        except Exception:
            taker_df = None
        try:
            oi_hist_df, ls_df = future_futures.result()
        except Exception:
            oi_hist_df, ls_df = None, None

    market = event["markets"][0]
    prices = _parse_market_prices(market)

    market_start = datetime.fromtimestamp(window_ts, tz=timezone.utc)
    market_end = datetime.fromtimestamp(window_ts + window_seconds, tz=timezone.utc)
    seconds_remaining = max(0, (window_ts + window_seconds) - int(now))

    result = {
        "timeframe": timeframe,
        "current_timestamp": datetime.now(timezone.utc).isoformat(),
        "market_start_timestamp": market_start.isoformat(),
        "market_end_timestamp": market_end.isoformat(),
        "seconds_remaining": seconds_remaining,
        "up_price": prices["up_price"],
        "down_price": prices["down_price"],
        "current_slug": slug,
    }

    btc_prices = _build_btc_prices(
        window_ts, prev_window_ts, window_seconds,
        spot, open_kline, prev_open_kline, prev_close_kline,
    )
    result.update(btc_prices)
    result["order_book"] = order_book
    result["funding_rate"] = funding["funding_rate"]
    result["funding_time"] = funding["funding_time"]
    result["open_interest_btc"] = oi["open_interest_btc"]

    # Taker buy/sell pressure (last 6 x 5-min candles = 30 min)
    if taker_df is not None and not taker_df.empty:
        latest_taker = taker_df.iloc[-1]["taker_buy_ratio"]
        avg_taker = round(taker_df["taker_buy_ratio"].mean(), 4)
        trend = "buyers" if avg_taker > 0.52 else "sellers" if avg_taker < 0.48 else "neutral"
        result["taker_pressure"] = {
            "latest_ratio": latest_taker,
            "avg_30m": avg_taker,
            "dominant": trend,
            "ratios": [round(r, 4) for r in taker_df["taker_buy_ratio"].tolist()],
        }
    else:
        result["taker_pressure"] = None

    # OI history (last 6 x 5-min = 30 min trend)
    if oi_hist_df is not None and not oi_hist_df.empty:
        oi_start = oi_hist_df.iloc[0]["open_interest_btc"]
        oi_end = oi_hist_df.iloc[-1]["open_interest_btc"]
        oi_delta = round(oi_end - oi_start, 2)
        oi_direction = "rising" if oi_delta > 50 else "falling" if oi_delta < -50 else "flat"
        result["oi_trend"] = {
            "oi_30m_start": round(oi_start, 2),
            "oi_30m_end": round(oi_end, 2),
            "oi_30m_delta": oi_delta,
            "direction": oi_direction,
        }
    else:
        result["oi_trend"] = None

    # Long/short ratio (top traders, last 3 x 5-min)
    if ls_df is not None and not ls_df.empty:
        latest_ls = ls_df.iloc[-1]
        result["long_short"] = {
            "ratio": round(float(latest_ls["long_short_ratio"]), 4),
            "long_pct": round(float(latest_ls["long_account_ratio"]) * 100, 1),
            "short_pct": round(float(latest_ls["short_account_ratio"]) * 100, 1),
            "crowded_side": "long" if float(latest_ls["long_short_ratio"]) > 1.2 else "short" if float(latest_ls["long_short_ratio"]) < 0.8 else "balanced",
        }
    else:
        result["long_short"] = None

    if resolved:
        result.update(resolved)
    else:
        result["previous_winner"] = None
        result["previous_up_close_price"] = None
        result["previous_down_close_price"] = None
        result["previous_slug"] = None
        result["previous_window_start"] = None
        result["previous_window_end"] = None

    return result


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in TIMEFRAMES:
        print(f"Usage: python {sys.argv[0]} <{'|'.join(TIMEFRAMES.keys())}>", file=sys.stderr)
        sys.exit(1)

    timeframe = sys.argv[1]
    data = fetch_current_market(timeframe)
    print(json.dumps(data, indent=2))


if __name__ == "__main__":
    main()
