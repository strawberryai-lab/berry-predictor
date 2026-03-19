"""Binance public API client for Bitcoin spot and futures data."""

import requests
import pandas as pd

SPOT_URL = "https://api.binance.com/api/v3"
FUTURES_URL = "https://fapi.binance.com/fapi/v1"


# ---------------------------------------------------------------------------
# Spot price
# ---------------------------------------------------------------------------

def fetch_spot_price(symbol: str = "BTCUSDT") -> float:
    """Fetch current spot price from Binance."""
    resp = requests.get(
        f"{SPOT_URL}/ticker/price",
        params={"symbol": symbol},
        timeout=10,
    )
    resp.raise_for_status()
    return float(resp.json()["price"])


# ---------------------------------------------------------------------------
# Klines (OHLCV)
# ---------------------------------------------------------------------------

def fetch_kline_at(timestamp_s: int, symbol: str = "BTCUSDT") -> dict:
    """
    Fetch the 1-minute kline that contains the given unix timestamp.

    Returns dict with: open, high, low, close, volume, open_time
    """
    resp = requests.get(
        f"{SPOT_URL}/klines",
        params={
            "symbol": symbol,
            "interval": "1m",
            "startTime": timestamp_s * 1000,
            "limit": 1,
        },
        timeout=10,
    )
    resp.raise_for_status()
    k = resp.json()[0]
    return {
        "open_time": k[0] / 1000,
        "open": float(k[1]),
        "high": float(k[2]),
        "low": float(k[3]),
        "close": float(k[4]),
        "volume": float(k[5]),
    }


def fetch_klines(interval: str, limit: int, symbol: str = "BTCUSDT",
                 end_time_ms: int | None = None) -> pd.DataFrame:
    """
    Fetch OHLCV klines from Binance.

    Args:
        interval: Binance interval string (1m, 5m, 15m, 1h, 1d, etc.)
        limit: Number of candles (max 1000)
        symbol: Trading pair
        end_time_ms: Optional end timestamp in ms (default: now)

    Returns DataFrame with columns: [timestamp, open, high, low, close, volume]
    """
    params = {"symbol": symbol, "interval": interval, "limit": min(limit, 1000)}
    if end_time_ms is not None:
        params["endTime"] = end_time_ms

    resp = requests.get(f"{SPOT_URL}/klines", params=params, timeout=15)
    resp.raise_for_status()

    rows = []
    for k in resp.json():
        rows.append({
            "timestamp": pd.Timestamp(k[0], unit="ms", tz="UTC"),
            "open": float(k[1]),
            "high": float(k[2]),
            "low": float(k[3]),
            "close": float(k[4]),
            "volume": float(k[5]),
        })

    return pd.DataFrame(rows)


def fetch_klines_with_taker_volume(interval: str, limit: int, symbol: str = "BTCUSDT",
                                    end_time_ms: int | None = None) -> pd.DataFrame:
    """
    Fetch OHLCV klines from Binance with taker buy volume included.

    Returns DataFrame with columns:
        [timestamp, open, high, low, close, volume, taker_buy_volume,
         taker_buy_ratio]

    taker_buy_ratio = taker_buy_volume / volume (0-1 scale).
    > 0.5 means aggressive buyers dominate, < 0.5 means sellers.
    """
    params = {"symbol": symbol, "interval": interval, "limit": min(limit, 1000)}
    if end_time_ms is not None:
        params["endTime"] = end_time_ms

    resp = requests.get(f"{SPOT_URL}/klines", params=params, timeout=15)
    resp.raise_for_status()

    rows = []
    for k in resp.json():
        vol = float(k[5])
        taker_buy = float(k[9])
        rows.append({
            "timestamp": pd.Timestamp(k[0], unit="ms", tz="UTC"),
            "open": float(k[1]),
            "high": float(k[2]),
            "low": float(k[3]),
            "close": float(k[4]),
            "volume": vol,
            "taker_buy_volume": taker_buy,
            "taker_buy_ratio": round(taker_buy / vol, 4) if vol > 0 else 0.5,
        })

    return pd.DataFrame(rows)


# ---------------------------------------------------------------------------
# Order book
# ---------------------------------------------------------------------------

def fetch_order_book(symbol: str = "BTCUSDT", limit: int = 100) -> dict:
    """
    Fetch order book depth and compute buy/sell pressure summary.

    Returns dict with:
        bid_volume: total BTC on bid side
        ask_volume: total BTC on ask side
        bid_value_usd: total USD value on bid side
        ask_value_usd: total USD value on ask side
        imbalance: (bid_vol - ask_vol) / (bid_vol + ask_vol), range [-1, 1]
        best_bid / best_ask / spread
        bid_wall_price / bid_wall_size: largest single bid
        ask_wall_price / ask_wall_size: largest single ask
    """
    resp = requests.get(
        f"{SPOT_URL}/depth",
        params={"symbol": symbol, "limit": limit},
        timeout=10,
    )
    resp.raise_for_status()
    data = resp.json()

    bids = [(float(p), float(q)) for p, q in data["bids"]]
    asks = [(float(p), float(q)) for p, q in data["asks"]]

    bid_vol = sum(q for _, q in bids)
    ask_vol = sum(q for _, q in asks)
    bid_value = sum(p * q for p, q in bids)
    ask_value = sum(p * q for p, q in asks)

    best_bid = bids[0][0] if bids else 0
    best_ask = asks[0][0] if asks else 0

    # Find walls (largest single order)
    bid_wall = max(bids, key=lambda x: x[1]) if bids else (0, 0)
    ask_wall = max(asks, key=lambda x: x[1]) if asks else (0, 0)

    total = bid_vol + ask_vol
    imbalance = (bid_vol - ask_vol) / total if total > 0 else 0

    return {
        "bid_volume": round(bid_vol, 4),
        "ask_volume": round(ask_vol, 4),
        "bid_value_usd": round(bid_value, 2),
        "ask_value_usd": round(ask_value, 2),
        "imbalance": round(imbalance, 4),
        "best_bid": best_bid,
        "best_ask": best_ask,
        "spread": round(best_ask - best_bid, 2),
        "bid_wall_price": bid_wall[0],
        "bid_wall_size": bid_wall[1],
        "ask_wall_price": ask_wall[0],
        "ask_wall_size": ask_wall[1],
    }


# ---------------------------------------------------------------------------
# Futures: funding rate + open interest
# ---------------------------------------------------------------------------

def fetch_funding_rate(symbol: str = "BTCUSDT") -> dict:
    """
    Fetch latest funding rate from Binance futures.

    Returns dict with:
        funding_rate: current rate (positive = longs pay shorts)
        funding_time: next funding timestamp
    """
    resp = requests.get(
        f"{FUTURES_URL}/fundingRate",
        params={"symbol": symbol, "limit": 1},
        timeout=10,
    )
    resp.raise_for_status()
    data = resp.json()[0]
    return {
        "funding_rate": float(data["fundingRate"]),
        "funding_time": pd.Timestamp(data["fundingTime"], unit="ms", tz="UTC").isoformat(),
    }


def fetch_open_interest(symbol: str = "BTCUSDT") -> dict:
    """
    Fetch open interest from Binance futures.

    Returns dict with:
        open_interest_btc: total open contracts in BTC
    """
    resp = requests.get(
        f"{FUTURES_URL}/openInterest",
        params={"symbol": symbol},
        timeout=10,
    )
    resp.raise_for_status()
    data = resp.json()
    return {
        "open_interest_btc": float(data["openInterest"]),
    }


def fetch_open_interest_hist(symbol: str = "BTCUSDT", period: str = "5m",
                              limit: int = 12) -> pd.DataFrame:
    """
    Fetch open interest history from Binance futures.

    Returns DataFrame with columns:
        [timestamp, open_interest_btc, open_interest_usd]
    """
    resp = requests.get(
        "https://fapi.binance.com/futures/data/openInterestHist",
        params={"symbol": symbol, "period": period, "limit": limit},
        timeout=10,
    )
    resp.raise_for_status()

    rows = []
    for d in resp.json():
        rows.append({
            "timestamp": pd.Timestamp(d["timestamp"], unit="ms", tz="UTC"),
            "open_interest_btc": float(d["sumOpenInterest"]),
            "open_interest_usd": float(d["sumOpenInterestValue"]),
        })
    return pd.DataFrame(rows)


def fetch_long_short_ratio(symbol: str = "BTCUSDT", period: str = "5m",
                            limit: int = 12) -> pd.DataFrame:
    """
    Fetch top trader long/short account ratio from Binance futures.

    Returns DataFrame with columns:
        [timestamp, long_account_ratio, short_account_ratio, long_short_ratio]

    long_short_ratio > 1 = more accounts long than short.
    """
    resp = requests.get(
        "https://fapi.binance.com/futures/data/topLongShortAccountRatio",
        params={"symbol": symbol, "period": period, "limit": limit},
        timeout=10,
    )
    resp.raise_for_status()

    rows = []
    for d in resp.json():
        rows.append({
            "timestamp": pd.Timestamp(d["timestamp"], unit="ms", tz="UTC"),
            "long_account_ratio": float(d["longAccount"]),
            "short_account_ratio": float(d["shortAccount"]),
            "long_short_ratio": float(d["longShortRatio"]),
        })
    return pd.DataFrame(rows)
