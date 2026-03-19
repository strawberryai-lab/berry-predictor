# Berry Predictor

BTC price prediction tool for Polymarket 5m/15m "Up or Down" markets.

## Project Structure

```
scripts/
  fetch_polymarket.py   # Main script: market state + BTC prices + order book + derivatives
  fetch_5minute.py      # 5-min OHLCV candles from Binance (30m|1hr|4hr)
  fetch_hourly.py       # Hourly OHLCV candles from Binance (24hr|72hr|7d)
  fetch_daily.py        # Daily OHLCV candles from Binance (7d|14d|30d|1yr)
  utils/
    binance.py          # Binance spot + futures API (klines, order book, funding, OI)
    coingecko.py        # CoinGecko API (legacy, used only by OHLCV fetch scripts' old versions)
    storage.py          # Parquet file saving with year/month partitioning
dashboard/              # React dashboard (Vite + Express)
data/
  bitcoin/{daily,hourly,5minute}/{YYYY}/{MM}/*.parquet
  prediction_journal.json       # Per-trade predictions, recalibrations, results
  market_structure_journal.json  # Hourly macro/micro analysis and strategic notes
```

## Running Scripts

Always activate the venv first:

```bash
cd ~/Desktop/berry-predictor && source .venv/bin/activate && cd scripts
```

### Market Data

```bash
python fetch_polymarket.py 15m   # or 5m — outputs JSON to stdout
python fetch_5minute.py 1hr      # outputs parquet file path
python fetch_hourly.py 24hr      # outputs parquet file path
python fetch_daily.py 7d         # outputs parquet file path
```

## Prediction Loop

When the cron fires or prediction is requested, follow this flow:

### Step 1: Check for active position

Read `data/prediction_journal.json`. If the last entry has `"result": "n/a"` AND its `market_slug` matches the CURRENT window → this is a **mid-window recalibration** (go to Step 5).

### Step 2: Fetch data

1. `python fetch_polymarket.py 15m` — current market state
2. `python fetch_5minute.py 1hr` — recent candles for technicals
3. `python fetch_taker_volume.py 1hr` — taker buy/sell pressure per candle
4. `python fetch_volatility.py 1hr` — ATR, body ratio, OI changes, long/short ratio

After fetching, load the parquet files with pandas and analyze on the fly — compute rolling averages, compare ATR to price delta vs beat, check taker buy ratio trends, OI rate of change direction, long/short divergences. Use python directly to derive insights rather than just reading raw numbers.

### Step 3: Resolve previous positions

For any entry with `"result": "n/a"` whose window has ended:

- Determine winner from Binance prices (previous_btc_open vs previous_btc_close)
- Set `result` to "won" or "lost"
- Set `final_up_odds` / `final_down_odds` (1.0/0.0 based on winner)
- If `exit_timestamp` is null (held to resolution): set `exit_timestamp` to window end, `exit_action` to "hold", `exit_up_odds`/`exit_down_odds` to final odds
- Compute `position_held_seconds` from entry timestamp to exit_timestamp

### Step 4: New prediction

- If `seconds_remaining <= 300`: skip, print "Skipping — less than 5 minutes remaining"
- Otherwise: analyze signals, print `Up|Down - <thesis>`, append new journal entry

### Step 5: Mid-window recalibration

When the cron fires and we have an active position on the current window:

1. Fetch fresh market data
2. Compare current state vs entry thesis
3. Decide: **hold**, **cut_loss**, or **take_profit**
4. Append to the entry's `recalibrations` array
5. If cutting/taking profit: set `exit_timestamp`, `exit_action`, `exit_up_odds`/`exit_down_odds`, compute `position_held_seconds`
6. Print: `RECAL [hold|cut_loss|take_profit] - <reason>`

#### When to cut/exit:

There are no fixed thresholds. Every recalibration decision must be reasoned from the current market context, recent patterns, and the volatility regime — not from hardcoded rules. Before deciding, load the latest taker volume and volatility parquets and analyze:

- How does the current ATR compare to the price delta vs beat? A $50 lead means nothing if ATR is $200/candle.
- Is taker buy ratio trending with or against our position? A sustained shift matters more than a single candle.
- Is OI rising or falling? Rising OI into an adverse move = new money betting against us (dangerous). Falling OI = position unwinding (less threatening).
- Are long/short ratios at extremes that suggest a squeeze could flip direction?
- What patterns emerged from the journal? If the last 3 losses all shared a pattern (e.g., held too long in high-vol, or cut too early in a mean-reverting market), adapt.

Use these signals to reason about the specific situation. Sometimes cutting at 60% against is right (high vol, OI spiking against us). Sometimes holding at 80% against is right (low vol, taker flow reversing, price near a wall). The decision framework is adaptive, not rule-based.

### Journal Format

```json
{
  "id": 1,
  "timestamp": "ISO8601",
  "market_slug": "btc-updown-15m-{unix_ts}",
  "market_window": "start to end",
  "seconds_remaining": 887,
  "btc_spot_price": 71716.89,
  "btc_price_to_beat": 71595.21,
  "btc_price_change_at_prediction": 121.68,
  "up_odds": 0.465,
  "down_odds": 0.535,
  "order_book_imbalance": 0.8848,
  "funding_rate": 2.418e-5,
  "prediction": "Up",
  "thesis": "...",
  "recalibrations": [
    {
      "timestamp": "ISO8601",
      "seconds_remaining": 400,
      "btc_spot_price": 71750.0,
      "btc_price_change": 154.79,
      "up_odds": 0.72,
      "down_odds": 0.28,
      "order_book_imbalance": 0.55,
      "action": "hold",
      "note": "Price extended further above beat, thesis intact"
    }
  ],
  "exit_timestamp": "ISO8601 or null",
  "exit_action": "hold|cut_loss|take_profit|null",
  "exit_up_odds": 0.72,
  "exit_down_odds": 0.28,
  "final_up_odds": 1.0,
  "final_down_odds": 0.0,
  "position_held_seconds": 884,
  "result": "won|lost|n/a"
}
```

**Field definitions:**

- `up_odds / down_odds` — odds at time of initial prediction
- `exit_up_odds / exit_down_odds` — odds at time of exiting position (if hold: same as final odds)
- `final_up_odds / final_down_odds` — odds at market resolution (always 1.0/0.0)
- `exit_action` — "hold" (waited for resolution), "cut_loss" (exited against us), "take_profit" (exited in our favor)
- `position_held_seconds` — seconds from prediction timestamp to exit timestamp
- `recalibrations` — array of mid-window check-ins with action taken

## Market Structure Journal

Hourly log at `data/market_structure_journal.json`. Updated every hour (cron at :07). This is the strategic layer — zoomed out analysis that informs per-trade decisions.

### When to update

Every hour, or when a significant regime change is observed mid-session.

### How to update

1. Fetch: `python fetch_polymarket.py 15m`, `python fetch_5minute.py 4hr`, `python fetch_hourly.py 24hr`
2. Analyze macro (hourly candles: 24h direction, up/down count, key hourly candles) and micro (5min: RSI regime, SMA cross, candle streaks, range position)
3. Read previous entry to identify shifts
4. Append new entry to `data/market_structure_journal.json`

### Journal Format

```json
{
  "id": 1,
  "timestamp": "ISO8601",
  "btc_spot_price": 71073.25,
  "macro_trend": "bear|bull|range",
  "macro_detail": "24h narrative with key hourly candles",
  "micro_trend": "bear|bull|range",
  "micro_detail": "SMA cross, range position, candle streaks",
  "rsi_regime": "oversold|neutral|overbought",
  "rsi_value": 32.2,
  "rsi_note": "RSI trajectory and what it means in current context",
  "order_book_regime": "bid-heavy|balanced|ask-heavy",
  "order_book_imbalance": 0.24,
  "order_book_note": "How reliable are walls in this regime",
  "funding_sentiment": "longs_pay|shorts_pay|neutral",
  "funding_rate": 2.418e-5,
  "funding_note": "Rate context and shift since last entry",
  "open_interest_btc": 86812.0,
  "open_interest_note": "OI direction + price direction = positioning signal",
  "key_levels": {
    "support_4h": 70933.85,
    "resistance_4h": 72000.5,
    "current_range_position_pct": 14,
    "note": "What happens if support/resistance breaks"
  },
  "prediction_performance": {
    "record": "6W-2L",
    "win_rate_pct": 75,
    "current_streak": "3W (all Down calls)",
    "note": "What's working, what's not, pattern in losses"
  },
  "shifts_observed": ["List of changes since last entry"],
  "notes_for_future_self": [
    "Tactical insights, pattern observations",
    "What signals are reliable vs misleading in current regime",
    "Mistakes to avoid, edges to exploit"
  ]
}
```

### How predictions should use this journal

Before making a new prediction, read the latest market structure entry to:

- Know the macro regime (don't call Up in a bear trend unless strong reversal signal)
- Check which signals are reliable vs misleading (e.g., order book walls unreliable in trends)
- Review notes_for_future_self for recent lessons
- Compare current key levels to spot price for context

## Key Design Decisions

- **Binance for BTC prices** — Chainlink's BTC/USD feed sources from Binance, so our reference prices match the resolution source
- **Parquet format** — typed, compact, native to pandas
- **All API calls parallelized** via ThreadPoolExecutor — polymarket script fetches 9 endpoints concurrently (~2s total)
- **Polymarket slugs are deterministic**: `btc-updown-{5m|15m}-{floor(time/window)*window}`
- **Resolution lags**: Polymarket takes 1-3 windows to resolve, so lookback walks up to 6 past windows in parallel
- **Order book depth** (100 levels) provides short-term pressure signal — imbalance > 0.5 = strong directional lean
- **Funding rate** from Binance futures — sentiment indicator for leveraged positions
- **Mid-window recalibration** — cron checks active positions to cut losses early or take profit, tracked in recalibrations array
