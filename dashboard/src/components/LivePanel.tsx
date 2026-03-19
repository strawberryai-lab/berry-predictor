import { useState, useEffect } from 'react';
import type { LiveData, JournalEntry } from '../types';

interface Props {
  data: LiveData | null;
  error: boolean;
  journal: JournalEntry[];
}

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatPrice(n: number): string {
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatPct(n: number): string {
  return (n * 100).toFixed(1) + '%';
}

function CountdownRing({ seconds, total }: { seconds: number; total: number }) {
  const progress = total > 0 ? seconds / total : 0;
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - progress);
  const isCritical = seconds <= 60;
  const isWarning = seconds <= 180;

  const strokeColor = isCritical ? 'var(--red)' : isWarning ? 'var(--amber)' : 'var(--text-muted)';

  return (
    <div
      className={`relative flex items-center justify-center ${isCritical ? 'countdown-critical' : ''}`}
      style={{ width: 120, height: 120 }}
    >
      <svg width="120" height="120" viewBox="0 0 120 120" className="absolute">
        <circle cx="60" cy="60" r={radius} fill="none" stroke="var(--bg-surface)" strokeWidth="3" />
        <circle
          cx="60" cy="60" r={radius} fill="none"
          stroke={strokeColor} strokeWidth="3" strokeLinecap="round"
          strokeDasharray={circumference} strokeDashoffset={offset}
          transform="rotate(-90 60 60)"
          style={{ transition: 'stroke-dashoffset 1s linear, stroke 0.3s ease' }}
        />
      </svg>
      <div className="text-center z-10">
        <div className="font-semibold text-[36px] leading-none" style={{ color: strokeColor, letterSpacing: '-1px', fontFamily: 'var(--font-sans)' }}>
          {formatCountdown(seconds)}
        </div>
        <div className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>remaining</div>
      </div>
    </div>
  );
}

export default function LivePanel({ data, error, journal }: Props) {
  const [countdown, setCountdown] = useState(0);

  useEffect(() => {
    if (!data) return;
    const endTime = new Date(data.market_end_timestamp).getTime();
    const update = () => setCountdown(Math.max(0, Math.floor((endTime - Date.now()) / 1000)));
    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [data]);

  if (error && !data) {
    return (
      <div className="card p-10 mb-6">
        <div className="text-center text-[16px]" style={{ color: 'var(--red)' }}>Live data unavailable. Retrying...</div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="card p-10 mb-6">
        <div className="text-center text-[16px] animate-pulse" style={{ color: 'var(--text-muted)' }}>Loading live market data...</div>
      </div>
    );
  }

  const priceChange = data.btc_price_change;
  const isUp = priceChange >= 0;
  const upPct = data.up_price;
  const imbalance = data.order_book?.imbalance ?? 0;

  // Find active prediction for current window
  const activePrediction = journal.find(
    (e) => e.result === 'n/a' && e.market_slug === data.current_slug
  ) ?? null;

  // Is the prediction currently winning?
  const predictionWinning = activePrediction
    ? (activePrediction.prediction === 'Up' ? priceChange > 0 : priceChange < 0)
    : null;

  // Current odds for the predicted side
  const currentOddsForSide = activePrediction
    ? (activePrediction.prediction === 'Up' ? upPct : data.down_price)
    : null;

  // Entry odds for the predicted side
  const entryOddsForSide = activePrediction
    ? (activePrediction.prediction === 'Up' ? activePrediction.up_odds : activePrediction.down_odds)
    : null;

  // Odds movement since entry
  const oddsMove = currentOddsForSide != null && entryOddsForSide != null
    ? (currentOddsForSide - entryOddsForSide) * 100
    : null;

  return (
    <div className="card mb-6">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
        <span className="section-label">Live Market</span>
        <div className="flex items-center gap-4">
          {data.previous_winner && (
            <span className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
              prev:{' '}
              <span style={{ color: data.previous_winner === 'Up' ? 'var(--green)' : 'var(--red)', fontWeight: 600 }}>
                {data.previous_winner}
              </span>
            </span>
          )}
          <a
            href={`https://polymarket.com/event/${data.current_slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="data text-[12px] hover:underline"
            style={{ color: 'var(--text-muted)' }}
          >
            {data.current_slug} ↗
          </a>
        </div>
      </div>

      <div className="p-6">
        {/* Hero: BTC Price + Countdown — the two most critical datapoints */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex-1">
            <div className="stat-label mb-2">BTC Spot Price</div>
            <div className="flex items-baseline gap-4">
              <span
                className="font-semibold leading-none"
                style={{ fontSize: 56, letterSpacing: '-2px', color: 'var(--text-primary)', fontFamily: 'var(--font-sans)' }}
              >
                ${formatPrice(data.btc_spot_price)}
              </span>
              <span className="data font-semibold" style={{ fontSize: 20, color: isUp ? 'var(--green)' : 'var(--red)' }}>
                {isUp ? '+' : ''}${formatPrice(Math.abs(priceChange))}
              </span>
            </div>
            <div className="flex items-center gap-5 mt-3">
              <div>
                <span className="text-[13px]" style={{ color: 'var(--text-muted)' }}>beat </span>
                <span className="data text-[15px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                  ${formatPrice(data.btc_price_to_beat)}
                </span>
              </div>
              <div className="w-px h-4" style={{ background: 'var(--border-active)' }} />
              <div>
                <span className="text-[13px]" style={{ color: 'var(--text-muted)' }}>window </span>
                <span className="data text-[15px]" style={{ color: 'var(--text-secondary)' }}>
                  {new Date(data.market_start_timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  {' - '}
                  {new Date(data.market_end_timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            </div>
          </div>

          <CountdownRing seconds={countdown} total={15 * 60} />
        </div>

        {/* Active Prediction Banner */}
        {activePrediction ? (
          <div
            className="mb-6 rounded-lg p-4 flex items-center justify-between"
            style={{
              background: predictionWinning
                ? 'rgba(34, 197, 94, 0.08)'
                : 'rgba(239, 68, 68, 0.08)',
              border: `1px solid ${predictionWinning ? 'rgba(34, 197, 94, 0.25)' : 'rgba(239, 68, 68, 0.25)'}`,
            }}
          >
            <div className="flex items-center gap-4">
              <div
                className="flex items-center justify-center rounded-md font-bold"
                style={{
                  width: 48,
                  height: 48,
                  fontSize: 14,
                  letterSpacing: '0.05em',
                  fontFamily: 'var(--font-sans)',
                  background: activePrediction.prediction === 'Up' ? 'rgba(34, 197, 94, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                  color: activePrediction.prediction === 'Up' ? 'var(--green)' : 'var(--red)',
                }}
              >
                {activePrediction.prediction === 'Up' ? '▲' : '▼'}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className="font-bold"
                    style={{
                      fontSize: 22,
                      fontFamily: 'var(--font-sans)',
                      letterSpacing: '-0.5px',
                      color: activePrediction.prediction === 'Up' ? 'var(--green)' : 'var(--red)',
                    }}
                  >
                    {activePrediction.prediction.toUpperCase()}
                  </span>
                  <span
                    className="badge"
                    style={{
                      background: predictionWinning ? 'var(--green-dim)' : 'var(--red-dim)',
                      color: predictionWinning ? 'var(--green)' : 'var(--red)',
                      fontSize: 11,
                      fontWeight: 700,
                    }}
                  >
                    {predictionWinning ? 'WINNING' : 'LOSING'}
                  </span>
                </div>
                <div className="text-[13px] mt-1" style={{ color: 'var(--text-muted)', maxWidth: 500 }}>
                  {activePrediction.thesis.length > 80
                    ? activePrediction.thesis.slice(0, 80) + '…'
                    : activePrediction.thesis}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-6">
              {/* Price delta from beat */}
              <div className="text-right">
                <div className="stat-label mb-0.5">vs beat</div>
                <div
                  className="data font-semibold"
                  style={{
                    fontSize: 18,
                    color: predictionWinning ? 'var(--green)' : 'var(--red)',
                  }}
                >
                  {priceChange >= 0 ? '+' : ''}${formatPrice(Math.abs(priceChange))}
                </div>
              </div>

              {/* Current odds for our side */}
              <div className="text-right">
                <div className="stat-label mb-0.5">our odds</div>
                <div
                  className="data font-semibold"
                  style={{
                    fontSize: 18,
                    color: currentOddsForSide != null && currentOddsForSide >= 0.5
                      ? 'var(--green)'
                      : 'var(--red)',
                  }}
                >
                  {currentOddsForSide != null ? formatPct(currentOddsForSide) : '—'}
                </div>
              </div>

              {/* Odds movement since entry */}
              <div className="text-right">
                <div className="stat-label mb-0.5">odds move</div>
                <div
                  className="data font-semibold"
                  style={{
                    fontSize: 18,
                    color: oddsMove != null
                      ? (oddsMove >= 0 ? 'var(--green)' : 'var(--red)')
                      : 'var(--text-muted)',
                  }}
                >
                  {oddsMove != null ? `${oddsMove >= 0 ? '+' : ''}${oddsMove.toFixed(1)}pp` : '—'}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div
            className="mb-6 rounded-lg p-4 flex items-center justify-center"
            style={{
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
            }}
          >
            <span className="text-[14px]" style={{ color: 'var(--text-muted)' }}>
              No active prediction for this window
            </span>
          </div>
        )}

        {/* Odds bar — second most critical: what the market thinks */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-baseline gap-2">
              <span className="font-semibold" style={{ fontSize: 28, color: 'var(--green)', letterSpacing: '-0.5px', fontFamily: 'var(--font-sans)' }}>
                {formatPct(upPct)}
              </span>
              <span className="text-[14px] font-semibold" style={{ color: 'var(--green)' }}>UP</span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-[14px] font-semibold" style={{ color: 'var(--red)' }}>DOWN</span>
              <span className="font-semibold" style={{ fontSize: 28, color: 'var(--red)', letterSpacing: '-0.5px', fontFamily: 'var(--font-sans)' }}>
                {formatPct(data.down_price)}
              </span>
            </div>
          </div>
          <div className="w-full h-[8px] rounded-full overflow-hidden flex" style={{ background: 'var(--bg-surface)' }}>
            <div
              className="h-full rounded-l-full transition-all duration-700 ease-out"
              style={{ width: `${upPct * 100}%`, background: 'var(--green)' }}
            />
            <div className="w-[3px] h-full" style={{ background: 'var(--bg-card)' }} />
            <div
              className="h-full rounded-r-full transition-all duration-700 ease-out flex-1"
              style={{ background: 'var(--red)' }}
            />
          </div>
        </div>

        {/* Supporting signals — important but secondary */}
        <div className="grid grid-cols-3 gap-6 pt-5 border-t border-[var(--border)]">
          {/* Order Book Imbalance */}
          <div>
            <div className="stat-label mb-2">Order Book Imbalance</div>
            <div
              className="data font-semibold mb-2"
              style={{
                fontSize: 22,
                color: imbalance > 0.1 ? 'var(--green)' : imbalance < -0.1 ? 'var(--red)' : 'var(--text-secondary)',
              }}
            >
              {imbalance > 0 ? '+' : ''}{imbalance.toFixed(3)}
            </div>
            <div className="relative w-full h-[5px] rounded-full" style={{ background: 'var(--bg-surface)' }}>
              <div
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[2px] h-[12px] rounded-full"
                style={{ background: 'var(--text-muted)', opacity: 0.4 }}
              />
              <div
                className="absolute top-0 h-full rounded-full transition-all duration-500"
                style={{
                  left: imbalance >= 0 ? '50%' : `${50 + imbalance * 50}%`,
                  width: `${Math.abs(imbalance) * 50}%`,
                  background: imbalance >= 0 ? 'var(--green)' : 'var(--red)',
                }}
              />
            </div>
            <div className="flex justify-between mt-1.5">
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>-1</span>
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>0</span>
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>+1</span>
            </div>
          </div>

          {/* Funding Rate */}
          <div>
            <div className="stat-label mb-2">Funding Rate</div>
            <div
              className="data font-semibold"
              style={{
                fontSize: 22,
                color: data.funding_rate > 0 ? 'var(--green)' : data.funding_rate < 0 ? 'var(--red)' : 'var(--text-secondary)',
              }}
            >
              {data.funding_rate > 0 ? '+' : ''}{(data.funding_rate * 100).toFixed(4)}%
            </div>
            <div className="text-[13px] mt-1.5" style={{ color: 'var(--text-muted)' }}>
              {data.funding_rate > 0 ? 'Longs pay shorts' : 'Shorts pay longs'}
            </div>
          </div>

          {/* Open Interest */}
          <div>
            <div className="stat-label mb-2">Open Interest</div>
            <div className="data font-semibold" style={{ fontSize: 22, color: 'var(--text-secondary)' }}>
              {formatPrice(data.open_interest_btc)} BTC
            </div>
            <div className="data text-[13px] mt-1.5" style={{ color: 'var(--text-muted)' }}>
              ~${formatPrice(data.open_interest_btc * data.btc_spot_price)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
