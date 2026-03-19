/**
 * Polymarket WebSocket client for real-time market prices.
 *
 * Connects to:
 *   1. CLOB WS — best_bid_ask events for Up/Down token prices
 *   2. RTDS WS — real-time BTC spot price from Binance
 *
 * Emits 'update' events with { up_price, down_price, btc_spot_price, btc_price_change }
 */

import { EventEmitter } from 'events';
import WebSocket from 'ws';

const CLOB_WS = 'wss://ws-subscriptions-clob.polymarket.com/ws/market';
const RTDS_WS = 'wss://ws-live-data.polymarket.com';
const GAMMA_API = 'https://gamma-api.polymarket.com';

const TIMEFRAMES = {
  '5m': { seconds: 300, slugPrefix: 'btc-updown-5m' },
  '15m': { seconds: 900, slugPrefix: 'btc-updown-15m' },
};

export default class PolymarketWS extends EventEmitter {
  constructor(timeframe = '15m') {
    super();
    const tf = TIMEFRAMES[timeframe];
    if (!tf) throw new Error(`Unknown timeframe: ${timeframe}`);
    this.tf = tf;
    this.timeframe = timeframe;

    // Current state
    this.upTokenId = null;
    this.downTokenId = null;
    this.upPrice = null;
    this.downPrice = null;
    this.btcSpot = null;
    this.btcPriceToBeat = null;
    this.currentSlug = null;
    this.windowTs = null;

    // WebSocket handles
    this._clobWs = null;
    this._rtdsWs = null;
    this._clobPing = null;
    this._rtdsPing = null;
    this._windowTimer = null;
    this._reconnectDelay = 2000;
    this._stopped = false;
  }

  async start() {
    this._stopped = false;
    await this._initWindow();
    this._connectClob();
    this._connectRtds();
    this._scheduleWindowTransition();
  }

  stop() {
    this._stopped = true;
    clearTimeout(this._windowTimer);
    clearInterval(this._clobPing);
    clearInterval(this._rtdsPing);
    if (this._clobWs) this._clobWs.close();
    if (this._rtdsWs) this._rtdsWs.close();
  }

  /** Current merged state snapshot */
  getState() {
    return {
      up_price: this.upPrice,
      down_price: this.downPrice,
      btc_spot_price: this.btcSpot,
      btc_price_to_beat: this.btcPriceToBeat,
      btc_price_change: this.btcSpot != null && this.btcPriceToBeat != null
        ? Math.round((this.btcSpot - this.btcPriceToBeat) * 100) / 100
        : null,
      current_slug: this.currentSlug,
    };
  }

  // --- Internal ---

  async _initWindow() {
    const now = Math.floor(Date.now() / 1000);
    this.windowTs = Math.floor(now / this.tf.seconds) * this.tf.seconds;
    this.currentSlug = `${this.tf.slugPrefix}-${this.windowTs}`;

    // Fetch token IDs from Gamma API
    const url = `${GAMMA_API}/events?slug=${this.currentSlug}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Gamma API error: ${res.status}`);
    const data = await res.json();
    if (!data.length) throw new Error(`No market found for ${this.currentSlug}`);

    const market = data[0].markets[0];
    const outcomes = JSON.parse(market.outcomes);
    const tokenIds = JSON.parse(market.clobTokenIds);
    const prices = JSON.parse(market.outcomePrices);
    const upIdx = outcomes.indexOf('Up');
    const downIdx = outcomes.indexOf('Down');

    this.upTokenId = tokenIds[upIdx];
    this.downTokenId = tokenIds[downIdx];
    this.upPrice = parseFloat(prices[upIdx]);
    this.downPrice = parseFloat(prices[downIdx]);

    console.log(`[polymarket-ws] Window: ${this.currentSlug}`);
    console.log(`[polymarket-ws] Up token: ${this.upTokenId.slice(0, 16)}...`);
    console.log(`[polymarket-ws] Down token: ${this.downTokenId.slice(0, 16)}...`);
    console.log(`[polymarket-ws] Initial prices: Up=${this.upPrice} Down=${this.downPrice}`);
  }

  _connectClob() {
    if (this._stopped) return;
    if (this._clobWs) {
      clearInterval(this._clobPing);
      this._clobWs.close();
    }

    const ws = new WebSocket(CLOB_WS);
    this._clobWs = ws;

    ws.on('open', () => {
      console.log('[polymarket-ws] CLOB connected');
      // Subscribe to current market tokens
      ws.send(JSON.stringify({
        assets_ids: [this.upTokenId, this.downTokenId],
        type: 'market',
        initial_dump: false,
        level: 2,
        custom_feature_enabled: true,
      }));
      // Heartbeat every 10s
      this._clobPing = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) ws.send('PING');
      }, 10000);
    });

    ws.on('message', (raw) => {
      const msg = raw.toString();
      if (msg === 'PONG') return;
      try {
        const events = JSON.parse(msg);
        const arr = Array.isArray(events) ? events : [events];
        for (const evt of arr) {
          this._handleClobEvent(evt);
        }
      } catch { /* ignore non-JSON */ }
    });

    ws.on('close', () => {
      console.log('[polymarket-ws] CLOB disconnected');
      clearInterval(this._clobPing);
      if (!this._stopped) setTimeout(() => this._connectClob(), this._reconnectDelay);
    });

    ws.on('error', (err) => {
      console.error('[polymarket-ws] CLOB error:', err.message);
    });
  }

  _handleClobEvent(evt) {
    if (evt.event_type === 'best_bid_ask' || evt.event_type === 'price_change') {
      const assetId = evt.asset_id;
      const bestBid = parseFloat(evt.best_bid);
      const bestAsk = parseFloat(evt.best_ask);
      if (isNaN(bestBid) || isNaN(bestAsk)) return;
      const mid = Math.round(((bestBid + bestAsk) / 2) * 10000) / 10000;

      let changed = false;
      if (assetId === this.upTokenId && mid !== this.upPrice) {
        this.upPrice = mid;
        changed = true;
      } else if (assetId === this.downTokenId && mid !== this.downPrice) {
        this.downPrice = mid;
        changed = true;
      }

      // Also handle price_change sub-items
      if (evt.price_changes) {
        for (const pc of evt.price_changes) {
          const pcBid = parseFloat(pc.best_bid);
          const pcAsk = parseFloat(pc.best_ask);
          if (isNaN(pcBid) || isNaN(pcAsk)) continue;
          const pcMid = Math.round(((pcBid + pcAsk) / 2) * 10000) / 10000;
          if (pc.asset_id === this.upTokenId && pcMid !== this.upPrice) {
            this.upPrice = pcMid;
            changed = true;
          } else if (pc.asset_id === this.downTokenId && pcMid !== this.downPrice) {
            this.downPrice = pcMid;
            changed = true;
          }
        }
      }

      if (changed) this._emitUpdate();
    }

    if (evt.event_type === 'last_trade_price') {
      const assetId = evt.asset_id;
      const price = parseFloat(evt.price);
      if (isNaN(price)) return;
      // Update with last trade as a fallback signal
      // Don't override mid-market, but emit for logging
    }
  }

  _connectRtds() {
    if (this._stopped) return;
    if (this._rtdsWs) {
      clearInterval(this._rtdsPing);
      this._rtdsWs.close();
    }

    const ws = new WebSocket(RTDS_WS);
    this._rtdsWs = ws;

    ws.on('open', () => {
      console.log('[polymarket-ws] RTDS connected');
      ws.send(JSON.stringify({
        action: 'subscribe',
        subscriptions: [{
          topic: 'crypto_prices',
          type: 'update',
          filters: 'btcusdt',
        }],
      }));
      // Heartbeat every 5s
      this._rtdsPing = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) ws.send('PING');
      }, 5000);
    });

    ws.on('message', (raw) => {
      const msg = raw.toString();
      if (msg === 'PONG') return;
      try {
        const data = JSON.parse(msg);
        if (data.topic === 'crypto_prices' && data.payload?.symbol === 'btcusdt') {
          const price = parseFloat(data.payload.value);
          if (!isNaN(price) && price !== this.btcSpot) {
            this.btcSpot = price;
            this._emitUpdate();
          }
        }
      } catch { /* ignore */ }
    });

    ws.on('close', () => {
      console.log('[polymarket-ws] RTDS disconnected');
      clearInterval(this._rtdsPing);
      if (!this._stopped) setTimeout(() => this._connectRtds(), this._reconnectDelay);
    });

    ws.on('error', (err) => {
      console.error('[polymarket-ws] RTDS error:', err.message);
    });
  }

  _emitUpdate() {
    this.emit('update', this.getState());
  }

  _scheduleWindowTransition() {
    if (this._stopped) return;
    const now = Math.floor(Date.now() / 1000);
    const windowEnd = this.windowTs + this.tf.seconds;
    const msUntilEnd = Math.max(0, (windowEnd - now) * 1000) + 3000; // 3s buffer for market creation

    clearTimeout(this._windowTimer);
    this._windowTimer = setTimeout(async () => {
      console.log('[polymarket-ws] Window ended, transitioning...');
      try {
        // Unsubscribe old tokens
        if (this._clobWs?.readyState === WebSocket.OPEN) {
          this._clobWs.send(JSON.stringify({
            operation: 'unsubscribe',
            assets_ids: [this.upTokenId, this.downTokenId],
          }));
        }

        // Init new window (may need retries — market takes a moment to appear)
        let retries = 5;
        while (retries > 0) {
          try {
            await this._initWindow();
            break;
          } catch (err) {
            retries--;
            if (retries === 0) throw err;
            console.log(`[polymarket-ws] New window not ready, retrying in 3s... (${retries} left)`);
            await new Promise((r) => setTimeout(r, 3000));
          }
        }

        // Subscribe to new tokens
        if (this._clobWs?.readyState === WebSocket.OPEN) {
          this._clobWs.send(JSON.stringify({
            operation: 'subscribe',
            assets_ids: [this.upTokenId, this.downTokenId],
            level: 2,
          }));
        }

        this._emitUpdate();
        this._scheduleWindowTransition();
      } catch (err) {
        console.error('[polymarket-ws] Window transition failed:', err.message);
        // Retry in 10s
        setTimeout(() => this._scheduleWindowTransition(), 10000);
      }
    }, msUntilEnd);

    const secs = Math.round(msUntilEnd / 1000);
    console.log(`[polymarket-ws] Next window in ${Math.floor(secs / 60)}m ${secs % 60}s`);
  }
}
