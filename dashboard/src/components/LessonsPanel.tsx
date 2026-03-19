import { useState, useEffect, useCallback } from 'react';

interface KeyLevels {
  support_4h: number;
  resistance_4h: number;
  current_range_position_pct: number;
  note: string;
}

interface PredictionPerformance {
  record: string;
  win_rate_pct: number;
  current_streak: string;
  note: string;
}

interface LessonEntry {
  id: number;
  timestamp: string;
  btc_spot_price: number;
  macro_trend: string;
  macro_detail: string;
  micro_trend: string;
  micro_detail: string;
  rsi_regime: string;
  rsi_value: number;
  rsi_note: string;
  order_book_regime: string;
  order_book_imbalance: number;
  order_book_note: string;
  funding_sentiment: string;
  funding_rate: number;
  funding_note: string;
  open_interest_btc: number;
  open_interest_note: string;
  key_levels: KeyLevels;
  prediction_performance: PredictionPerformance;
  shifts_observed: string[];
  notes_for_future_self: string[];
}

function trendColor(trend: string): string {
  switch (trend) {
    case 'bear': return 'var(--red)';
    case 'bull': return 'var(--green)';
    case 'neutral':
    case 'choppy':
      return 'var(--amber)';
    default: return 'var(--text-secondary)';
  }
}

function regimeColor(regime: string): string {
  if (regime.includes('oversold') || regime.includes('ask-heavy')) return 'var(--red)';
  if (regime.includes('overbought') || regime.includes('bid-heavy')) return 'var(--green)';
  return 'var(--amber)';
}

function formatTime(ts: string): string {
  const d = new Date(ts);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatPrice(n: number): string {
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function LessonsPanel() {
  const [lessons, setLessons] = useState<LessonEntry[]>([]);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const fetchLessons = useCallback(async () => {
    try {
      const res = await fetch('/api/lessons');
      if (!res.ok) throw new Error('Failed');
      const data = await res.json();
      setLessons(data);
    } catch (err) { console.error('[LessonsPanel] fetch failed:', err); }
  }, []);

  useEffect(() => {
    fetchLessons();
  }, [fetchLessons]);

  if (lessons.length === 0) {
    return (
      <div className="card p-10 mb-6">
        <div className="text-center text-[16px]" style={{ color: 'var(--text-muted)' }}>
          No market structure lessons yet.
        </div>
      </div>
    );
  }

  const sorted = [...lessons].sort((a, b) => b.id - a.id);

  return (
    <div className="mb-6">
      <div className="flex items-center justify-between mb-3">
        <h2 className="section-label">Market Structure Diary</h2>
        <span className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
          {lessons.length} entries
        </span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {sorted.map((entry) => {
          const isExpanded = expandedId === entry.id;

          return (
            <div
              key={entry.id}
              className="card"
              style={{ padding: 0, overflow: 'hidden' }}
            >
              {/* Header row - always visible */}
              <button
                onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '12px 16px',
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <span
                  className="data"
                  style={{ color: 'var(--text-muted)', fontSize: '12px', minWidth: '24px' }}
                >
                  #{entry.id}
                </span>
                <span style={{ color: 'var(--text-secondary)', fontSize: '13px', minWidth: '110px' }}>
                  {formatTime(entry.timestamp)}
                </span>
                <span
                  className="data"
                  style={{ color: 'var(--text-primary)', fontSize: '13px', minWidth: '90px' }}
                >
                  ${formatPrice(entry.btc_spot_price)}
                </span>
                <span
                  className="badge"
                  style={{
                    background: `${trendColor(entry.macro_trend)}18`,
                    color: trendColor(entry.macro_trend),
                    fontSize: '11px',
                    textTransform: 'uppercase',
                  }}
                >
                  {entry.macro_trend}
                </span>
                <span
                  className="badge"
                  style={{
                    background: `${regimeColor(entry.rsi_regime)}18`,
                    color: regimeColor(entry.rsi_regime),
                    fontSize: '11px',
                    textTransform: 'uppercase',
                  }}
                >
                  RSI {entry.rsi_value.toFixed(1)}
                </span>
                <span
                  className="badge"
                  style={{
                    background: 'var(--purple)18',
                    color: 'var(--purple)',
                    fontSize: '11px',
                  }}
                >
                  {entry.prediction_performance.record}
                </span>
                <span style={{ marginLeft: 'auto', color: 'var(--text-muted)', fontSize: '14px' }}>
                  {isExpanded ? '\u25B2' : '\u25BC'}
                </span>
              </button>

              {/* Expanded content */}
              {isExpanded && (
                <div style={{ padding: '0 16px 16px', borderTop: '1px solid var(--border)' }}>
                  {/* Regime overview */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                      gap: '12px',
                      marginTop: '12px',
                    }}
                  >
                    <div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '11px', textTransform: 'uppercase', marginBottom: '4px', letterSpacing: '0.5px' }}>
                        Macro
                      </div>
                      <div style={{ color: 'var(--text-secondary)', fontSize: '13px', lineHeight: '1.5' }}>
                        {entry.macro_detail}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '11px', textTransform: 'uppercase', marginBottom: '4px', letterSpacing: '0.5px' }}>
                        Micro
                      </div>
                      <div style={{ color: 'var(--text-secondary)', fontSize: '13px', lineHeight: '1.5' }}>
                        {entry.micro_detail}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '11px', textTransform: 'uppercase', marginBottom: '4px', letterSpacing: '0.5px' }}>
                        RSI
                      </div>
                      <div style={{ color: 'var(--text-secondary)', fontSize: '13px', lineHeight: '1.5' }}>
                        {entry.rsi_note}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '11px', textTransform: 'uppercase', marginBottom: '4px', letterSpacing: '0.5px' }}>
                        Order Book ({entry.order_book_regime})
                      </div>
                      <div style={{ color: 'var(--text-secondary)', fontSize: '13px', lineHeight: '1.5' }}>
                        {entry.order_book_note}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '11px', textTransform: 'uppercase', marginBottom: '4px', letterSpacing: '0.5px' }}>
                        Open Interest ({formatPrice(entry.open_interest_btc)} BTC)
                      </div>
                      <div style={{ color: 'var(--text-secondary)', fontSize: '13px', lineHeight: '1.5' }}>
                        {entry.open_interest_note}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '11px', textTransform: 'uppercase', marginBottom: '4px', letterSpacing: '0.5px' }}>
                        Key Levels
                      </div>
                      <div style={{ color: 'var(--text-secondary)', fontSize: '13px', lineHeight: '1.5' }}>
                        S: <span className="data" style={{ color: 'var(--green)' }}>${formatPrice(entry.key_levels.support_4h)}</span>
                        {' / '}
                        R: <span className="data" style={{ color: 'var(--red)' }}>${formatPrice(entry.key_levels.resistance_4h)}</span>
                        {' / '}
                        Range: <span className="data">{entry.key_levels.current_range_position_pct}%</span>
                        <br />
                        {entry.key_levels.note}
                      </div>
                    </div>
                  </div>

                  {/* Performance */}
                  <div style={{ marginTop: '16px' }}>
                    <div style={{ color: 'var(--text-muted)', fontSize: '11px', textTransform: 'uppercase', marginBottom: '4px', letterSpacing: '0.5px' }}>
                      Performance ({entry.prediction_performance.record} / {entry.prediction_performance.win_rate_pct}% / Streak: {entry.prediction_performance.current_streak})
                    </div>
                    <div style={{ color: 'var(--text-secondary)', fontSize: '13px', lineHeight: '1.5' }}>
                      {entry.prediction_performance.note}
                    </div>
                  </div>

                  {/* Shifts Observed */}
                  <div style={{ marginTop: '16px' }}>
                    <div style={{ color: 'var(--amber)', fontSize: '11px', textTransform: 'uppercase', marginBottom: '6px', letterSpacing: '0.5px', fontWeight: 600 }}>
                      Shifts Observed
                    </div>
                    <ul style={{ margin: 0, paddingLeft: '16px', listStyle: 'none' }}>
                      {entry.shifts_observed.map((shift, i) => (
                        <li
                          key={i}
                          style={{
                            color: 'var(--text-secondary)',
                            fontSize: '13px',
                            lineHeight: '1.6',
                            paddingLeft: '8px',
                            position: 'relative',
                          }}
                        >
                          <span style={{ position: 'absolute', left: '-12px', color: 'var(--amber)', opacity: 0.6 }}>-</span>
                          {shift}
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Notes for Future Self (the lessons) */}
                  <div style={{ marginTop: '16px' }}>
                    <div style={{ color: 'var(--purple)', fontSize: '11px', textTransform: 'uppercase', marginBottom: '6px', letterSpacing: '0.5px', fontWeight: 600 }}>
                      Lessons
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {entry.notes_for_future_self.map((note, i) => (
                        <div
                          key={i}
                          style={{
                            padding: '8px 12px',
                            background: 'rgba(167, 139, 250, 0.06)',
                            borderLeft: '2px solid var(--purple)',
                            borderRadius: '0 4px 4px 0',
                            color: 'var(--text-secondary)',
                            fontSize: '13px',
                            lineHeight: '1.5',
                          }}
                        >
                          {note}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
