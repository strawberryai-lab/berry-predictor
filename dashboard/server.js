import express from 'express';
import cors from 'cors';
import { readFile } from 'fs/promises';
import { execFile } from 'child_process';
import { fileURLToPath } from 'url';
import path from 'path';
import PolymarketWS from './polymarket-ws.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3001;

app.use(cors());

const JOURNAL_PATH = path.resolve(__dirname, '..', 'data', 'prediction_journal.json');
const STRUCTURE_JOURNAL_PATH = path.resolve(__dirname, '..', 'data', 'market_structure_journal.json');
const SCRIPTS_DIR = path.resolve(__dirname, '..', 'scripts');
const PYTHON = path.resolve(__dirname, '..', '.venv', 'bin', 'python');

// --- Polymarket WebSocket for real-time prices ---
const pws = new PolymarketWS('15m');

// Cached full data from Python script (slow-changing fields)
let fullLiveData = null;
let lastFullFetch = 0;
const FULL_FETCH_INTERVAL = 30_000; // 30s for funding, OI, order book, etc.

/** Fetch full data from Python script and cache it */
function fetchFullData() {
  return new Promise((resolve) => {
    execFile(
      PYTHON,
      ['fetch_polymarket.py', '15m'],
      { cwd: SCRIPTS_DIR, timeout: 30000 },
      (err, stdout, stderr) => {
        if (err) {
          console.error('[server] Python script error:', stderr || err.message);
          resolve(null);
          return;
        }
        try {
          const data = JSON.parse(stdout);
          fullLiveData = data;
          lastFullFetch = Date.now();
          // Seed WebSocket state with price-to-beat if not yet set
          if (pws.btcPriceToBeat == null && data.btc_price_to_beat != null) {
            pws.btcPriceToBeat = data.btc_price_to_beat;
          }
          resolve(data);
        } catch (parseErr) {
          console.error('[server] JSON parse error:', parseErr.message);
          resolve(null);
        }
      }
    );
  });
}

/** Periodically refresh slow-changing data */
function startFullDataLoop() {
  fetchFullData();
  setInterval(fetchFullData, FULL_FETCH_INTERVAL);
}

// SSE clients for real-time push
const sseClients = new Set();

pws.on('update', (state) => {
  const payload = JSON.stringify(state);
  for (const res of sseClients) {
    res.write(`data: ${payload}\n\n`);
  }
});

// --- Routes ---

app.get('/api/journal', async (_req, res) => {
  try {
    const data = await readFile(JOURNAL_PATH, 'utf-8');
    res.json(JSON.parse(data));
  } catch (err) {
    console.error('Error reading journal:', err.message);
    res.status(500).json({ error: 'Failed to read journal' });
  }
});

app.get('/api/lessons', async (_req, res) => {
  try {
    const data = await readFile(STRUCTURE_JOURNAL_PATH, 'utf-8');
    res.json(JSON.parse(data));
  } catch (err) {
    console.error('Error reading structure journal:', err.message);
    res.status(500).json({ error: 'Failed to read structure journal' });
  }
});

/** Full live data — merges cached Python data with real-time WS prices */
app.get('/api/live', async (_req, res) => {
  // If no cached data yet, fetch synchronously
  if (!fullLiveData) {
    const data = await fetchFullData();
    if (!data) {
      res.status(500).json({ error: 'Failed to fetch live data' });
      return;
    }
  }

  // Overlay real-time prices from WebSocket
  const wsState = pws.getState();
  const merged = { ...fullLiveData };

  if (wsState.up_price != null) merged.up_price = wsState.up_price;
  if (wsState.down_price != null) merged.down_price = wsState.down_price;
  if (wsState.btc_spot_price != null) merged.btc_spot_price = wsState.btc_spot_price;
  if (wsState.btc_price_change != null) merged.btc_price_change = wsState.btc_price_change;
  if (wsState.current_slug != null) merged.current_slug = wsState.current_slug;

  // Recompute seconds_remaining from window timestamps
  if (merged.market_end_timestamp) {
    const endMs = new Date(merged.market_end_timestamp).getTime();
    merged.seconds_remaining = Math.max(0, Math.round((endMs - Date.now()) / 1000));
  }

  res.json(merged);
});

/** SSE endpoint for real-time price streaming */
app.get('/api/live/stream', (_req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });

  // Send current state immediately
  const state = pws.getState();
  res.write(`data: ${JSON.stringify(state)}\n\n`);

  sseClients.add(res);
  _req.on('close', () => sseClients.delete(res));
});

// Serve Vite build in production
const distPath = path.join(__dirname, 'dist');
app.use(express.static(distPath));
app.get('{*path}', (_req, res) => {
  res.sendFile(path.join(distPath, 'index.html'));
});

app.listen(PORT, async () => {
  console.log(`Berry Predictor API running on http://localhost:${PORT}`);

  // Start WebSocket connections
  try {
    await pws.start();
    console.log('[server] Polymarket WebSocket connected');
  } catch (err) {
    console.error('[server] WebSocket init failed:', err.message);
    console.log('[server] Falling back to polling-only mode');
  }

  // Start periodic full data refresh
  startFullDataLoop();
});
