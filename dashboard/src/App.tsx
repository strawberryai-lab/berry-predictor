import { useState, useEffect, useCallback, useRef } from 'react';
import type { LiveData, JournalEntry } from './types';
import LivePanel from './components/LivePanel';
import StatsPanel from './components/StatsPanel';
import ChartsPanel from './components/charts/ChartsPanel';
import JournalTable from './components/JournalTable';
import LessonsPanel from './components/LessonsPanel';
import useLiveStream from './hooks/useLiveStream';
import './App.css';

function StrawberryLogo({ size = 28 }: { size?: number }) {
  const scale = size / 60;
  return (
    <svg
      width={size * 1.2}
      height={size}
      viewBox="0 0 72 60"
      xmlns="http://www.w3.org/2000/svg"
      style={{ display: 'block' }}
    >
      <g transform={`scale(${scale})`}>
        <path
          fill="#32a287"
          d="M 21.855469 25.40625 C 22.175781 25.921875 21.792969 26.652344 21.1875 26.683594 C 16.382812 26.933594 11.832031 29.652344 9.4375 34.234375 L 8.949219 35.171875 C 8.722656 35.605469 8.890625 36.136719 9.320312 36.363281 L 10.253906 36.855469 C 17.140625 40.46875 25.640625 37.800781 29.246094 30.894531 C 29.464844 30.480469 29.679688 30.0625 29.898438 29.644531 C 33.5 22.742188 30.839844 14.214844 23.957031 10.601562 L 23.023438 10.109375 C 22.589844 9.886719 22.058594 10.050781 21.835938 10.484375 L 21.34375 11.421875 C 18.953125 16.003906 19.320312 21.304688 21.855469 25.40625 Z"
        />
        <path
          fill="#ff2d62"
          d="M 47.226562 6.589844 C 46.625 5.722656 45.316406 5.804688 44.828125 6.742188 L 18.992188 56.25 C 18.5 57.1875 19.179688 58.3125 20.234375 58.316406 L 41.8125 58.363281 C 43.714844 58.367188 45.460938 57.308594 46.34375 55.621094 L 54.867188 39.285156 C 55.222656 38.605469 56.058594 38.34375 56.738281 38.699219 C 57.414062 39.054688 57.679688 39.894531 57.324219 40.574219 L 49.511719 55.542969 C 48.839844 56.832031 49.769531 58.378906 51.222656 58.382812 L 54.902344 58.390625 C 57.921875 58.398438 60.691406 56.71875 62.089844 54.039062 L 67.582031 43.515625 C 68.980469 40.835938 68.777344 37.597656 67.050781 35.113281 L 56.449219 19.859375 C 55.617188 18.664062 53.820312 18.777344 53.148438 20.066406 L 38.96875 47.234375 C 38.613281 47.914062 37.777344 48.175781 37.097656 47.820312 C 36.417969 47.464844 36.15625 46.625 36.511719 45.945312 L 50.5625 19.023438 C 51.960938 16.34375 51.753906 13.105469 50.03125 10.625 Z"
        />
      </g>
    </svg>
  );
}

function App() {
  const [live, setLive] = useState<LiveData | null>(null);
  const [journal, setJournal] = useState<JournalEntry[]>([]);
  const [liveError, setLiveError] = useState(false);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);

  const liveRef = useRef(live);
  liveRef.current = live;

  const fetchLive = useCallback(async () => {
    try {
      const res = await fetch('/api/live');
      if (!res.ok) throw new Error('Failed');
      setLive(await res.json());
      setLiveError(false);
      setLastRefresh(new Date());
    } catch { setLiveError(true); }
  }, []);

  const fetchJournal = useCallback(async () => {
    try {
      const res = await fetch('/api/journal');
      if (!res.ok) throw new Error('Failed');
      setJournal(await res.json());
    } catch { /* silent */ }
  }, []);

  // Real-time price updates via SSE — overlays onto full data
  useLiveStream((prices) => {
    if (!liveRef.current) return;
    setLive((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        ...(prices.up_price != null && { up_price: prices.up_price }),
        ...(prices.down_price != null && { down_price: prices.down_price }),
        ...(prices.btc_spot_price != null && { btc_spot_price: prices.btc_spot_price }),
        ...(prices.btc_price_change != null && { btc_price_change: prices.btc_price_change }),
      };
    });
    setLiveError(false);
    setLastRefresh(new Date());
  });

  useEffect(() => {
    fetchLive();
    fetchJournal();
    // Full data refresh every 15s (slow-changing: funding, OI, order book)
    // Real-time prices come via SSE stream above
    const interval = setInterval(() => { fetchLive(); fetchJournal(); }, 15000);
    return () => clearInterval(interval);
  }, [fetchLive, fetchJournal]);

  const decided = journal.filter((e) => e.result !== 'n/a');
  const wins = decided.filter((e) => e.result === 'won').length;
  const winRate = decided.length > 0 ? ((wins / decided.length) * 100).toFixed(0) : '—';

  return (
    <div className="min-h-screen p-6 max-w-[1500px] mx-auto">
      {/* Header */}
      <header className="flex items-center justify-between mb-6 pb-4 border-b border-[var(--border)] animate-entrance">
        <div className="flex items-center gap-4">
          <StrawberryLogo size={40} />
          <h1
            className="text-[24px] font-semibold leading-none"
            style={{ color: 'var(--text-primary)', letterSpacing: '-0.5px' }}
          >
            Berry Predictor
          </h1>
          <span
            className="badge"
            style={{ background: 'var(--brand-dim)', color: 'var(--brand)' }}
          >
            BTC 15m
          </span>
          {decided.length > 0 && (
            <span className="text-[14px] ml-1" style={{ color: 'var(--text-muted)' }}>
              {wins}W-{decided.length - wins}L
              <span className="mx-1.5" style={{ opacity: 0.3 }}>/</span>
              <span style={{
                color: Number(winRate) >= 55 ? 'var(--green)' : Number(winRate) >= 45 ? 'var(--amber)' : 'var(--red)',
                fontWeight: 600,
              }}>
                {winRate}%
              </span>
            </span>
          )}
        </div>
        <div className="flex items-center gap-4">
          {lastRefresh && (
            <span className="text-[14px]" style={{ color: 'var(--text-muted)' }}>
              {lastRefresh.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          )}
          <div className="flex items-center gap-2">
            <span
              className="w-2 h-2 rounded-full"
              style={{
                background: liveError ? 'var(--red)' : 'var(--green)',
                boxShadow: `0 0 8px ${liveError ? 'var(--red-dim)' : 'var(--green-dim)'}`,
              }}
            />
            <span
              className="text-[12px] font-semibold tracking-wide"
              style={{ color: liveError ? 'var(--red)' : 'var(--green)' }}
            >
              {liveError ? 'OFFLINE' : 'LIVE'}
            </span>
          </div>
        </div>
      </header>

      <div className="animate-entrance animate-entrance-1">
        <LivePanel data={live} error={liveError} journal={journal} />
      </div>
      <div className="animate-entrance animate-entrance-2">
        <StatsPanel journal={journal} />
      </div>
      <div className="animate-entrance animate-entrance-3">
        <ChartsPanel journal={journal} />
      </div>
      <div className="animate-entrance animate-entrance-4">
        <LessonsPanel />
      </div>
      <div className="animate-entrance animate-entrance-5">
        <JournalTable journal={journal} />
      </div>

      <footer className="mt-8 pt-4 border-t border-[var(--border)]">
        <div className="flex justify-between items-center">
          <span className="text-[13px]" style={{ color: 'var(--text-muted)' }}>Polymarket BTC Up/Down</span>
          <span className="text-[13px]" style={{ color: 'var(--text-muted)' }}>Binance spot + futures / Chainlink resolution</span>
        </div>
      </footer>
    </div>
  );
}

export default App;
