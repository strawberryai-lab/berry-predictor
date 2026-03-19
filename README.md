# Berry Predictor

Autonomous BTC prediction agent for Polymarket 15-minute markets, built with Claude Code.

## What It Does

Berry Predictor is an autonomous trading agent that predicts Bitcoin's 15-minute price direction on Polymarket "Up or Down" markets. It fetches live market data from Binance and Polymarket, makes directional calls, recalibrates mid-window, and journals every decision with full reasoning. The system runs in a terminal loop via Claude Code's `/loop` command, evolving its strategy in real-time based on its own track record.

## Prerequisites

- Python 3.12+
- Node.js (for the dashboard)
- [Claude Code](https://docs.anthropic.com/en/docs/claude-code)

## Setup

1. **Clone the repo**
   ```bash
   git clone <repo-url>
   cd berry-predictor
   ```

2. **Create and activate the virtual environment**
   ```bash
   python -m venv .venv && source .venv/bin/activate
   ```

3. **Install Python dependencies**
   ```bash
   pip install -r requirements.txt
   ```

4. **Test the data pipeline**
   ```bash
   cd scripts && python fetch_polymarket.py 15m
   ```

5. **Run the dashboard**
   ```bash
   cd dashboard && npm install
   npm run server    # Express API on port 3001
   npm run dev       # Vite dev server on port 5173
   ```

6. **Start the prediction agent**
   ```
   /loop 5m Fetch the latest 15m Polymarket market and BTC data, resolve any pending positions, and make a new prediction (or recalibrate if mid-window). Follow the full prediction loop in CLAUDE.md.
   ```

## Project Structure

```
scripts/
  fetch_polymarket.py     # Market state + BTC prices + order book + derivatives
  fetch_5minute.py        # 5-min OHLCV candles from Binance
  fetch_hourly.py         # Hourly OHLCV candles from Binance
  fetch_daily.py          # Daily OHLCV candles from Binance
  fetch_taker_volume.py   # Taker buy/sell pressure per candle
  fetch_volatility.py     # ATR, body ratio, OI changes, long/short ratio
  utils/
    binance.py            # Binance spot + futures API
    coingecko.py          # CoinGecko API (legacy)
    storage.py            # Parquet file saving with partitioning
dashboard/                # React + Vite + Express live dashboard
data/
  prediction_journal.json         # Per-trade predictions and results
  market_structure_journal.json   # Hourly macro/micro analysis
```

## Key Stats (23-hour session)

- **65 predictions** across 15-minute Polymarket windows
- **13/13 take-profits** hit (100% precision on early exits)
- Adaptive strategy that evolved from simple price-vs-beat to multi-signal analysis (taker flow, OI rate of change, funding sentiment, order book imbalance)
- Full recalibration system with mid-window position management

## Article

See [article.md](article.md) for the full write-up on how the system was built and what it learned.
