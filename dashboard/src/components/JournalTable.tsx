import { useState } from 'react';
import type { JournalEntry, Recalibration } from '../types';

interface Props {
  journal: JournalEntry[];
}

type SortKey =
  | 'id' | 'timestamp' | 'prediction' | 'btc_spot_price'
  | 'up_odds' | 'order_book_imbalance' | 'result' | 'exit_action' | 'position_held_seconds';

export default function JournalTable({ journal }: Props) {
  const [sortKey, setSortKey] = useState<SortKey>('id');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [expandedId, setExpandedId] = useState<number | null>(null);

  if (journal.length === 0) {
    return (
      <div className="card p-10">
        <div className="text-center text-[16px]" style={{ color: 'var(--text-muted)' }}>No predictions recorded yet.</div>
      </div>
    );
  }

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('desc'); }
  };

  const sorted = [...journal].sort((a, b) => {
    const av = a[sortKey], bv = b[sortKey];
    let cmp = 0;
    if (av == null && bv == null) cmp = 0;
    else if (av == null) cmp = -1;
    else if (bv == null) cmp = 1;
    else if (typeof av === 'number' && typeof bv === 'number') cmp = av - bv;
    else cmp = String(av).localeCompare(String(bv));
    return sortDir === 'asc' ? cmp : -cmp;
  });

  const SortHeader = ({ label, field, className = '' }: { label: string; field: SortKey; className?: string }) => (
    <th
      className={`px-4 py-3 text-left cursor-pointer select-none transition-colors ${className}`}
      style={{ color: sortKey === field ? 'var(--text-secondary)' : 'var(--text-muted)' }}
      onClick={() => handleSort(field)}
    >
      <span className="text-[12px] font-medium uppercase tracking-wide">
        {label}
        {sortKey === field && <span className="ml-1">{sortDir === 'asc' ? '\u25B2' : '\u25BC'}</span>}
      </span>
    </th>
  );

  const resultBadge = (result: string) => {
    if (result === 'won') return <span className="badge" style={{ background: 'var(--green-dim)', color: 'var(--green)' }}>WON</span>;
    if (result === 'lost') return <span className="badge" style={{ background: 'var(--red-dim)', color: 'var(--red)' }}>LOST</span>;
    return <span className="badge" style={{ background: 'var(--bg-surface)', color: 'var(--text-muted)' }}>PENDING</span>;
  };

  const predBadge = (pred: string) => {
    if (pred === 'Up') return <span className="badge" style={{ background: 'var(--green-dim)', color: 'var(--green)' }}>UP</span>;
    return <span className="badge" style={{ background: 'var(--red-dim)', color: 'var(--red)' }}>DOWN</span>;
  };

  const exitBadge = (action: string | null) => {
    if (!action || action === 'hold') return <span className="data text-[13px]" style={{ color: 'var(--text-muted)' }}>hold</span>;
    if (action === 'cut_loss') return <span className="badge" style={{ background: 'var(--amber-dim)', color: 'var(--amber)' }}>CUT</span>;
    if (action === 'take_profit') return <span className="badge" style={{ background: 'var(--teal-dim)', color: 'var(--teal)' }}>TP</span>;
    return <span className="data text-[13px]" style={{ color: 'var(--text-muted)' }}>—</span>;
  };

  const fmtTime = (ts: string) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const fmtWindow = (w: string) => {
    const parts = w.split(' to ');
    if (parts.length !== 2) return w;
    const f = (ts: string) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return `${f(parts[0])}-${f(parts[1])}`;
  };
  const fmtDur = (secs: number) => `${Math.floor(secs / 60)}:${String(Math.round(secs % 60)).padStart(2, '0')}`;

  const oddsMovement = (entry: JournalEntry) => {
    const eOdds = entry.prediction === 'Up' ? entry.up_odds : entry.down_odds;
    const xOdds = entry.exit_up_odds != null && entry.exit_down_odds != null
      ? (entry.prediction === 'Up' ? entry.exit_up_odds : entry.exit_down_odds) : null;
    return xOdds != null ? xOdds - eOdds : null;
  };

  const recalColor = (a: string) => a === 'hold' ? 'var(--text-secondary)' : a === 'cut_loss' ? 'var(--amber)' : a === 'take_profit' ? 'var(--teal)' : 'var(--text-muted)';
  const recalLabel = (a: string) => a === 'hold' ? 'HOLD' : a === 'cut_loss' ? 'CUT LOSS' : a === 'take_profit' ? 'TAKE PROFIT' : a.toUpperCase();

  const rowBg = (result: string, hover: boolean) => {
    if (result === 'won') return hover ? 'rgba(34, 197, 94, 0.06)' : 'rgba(34, 197, 94, 0.02)';
    if (result === 'lost') return hover ? 'rgba(239, 68, 68, 0.06)' : 'rgba(239, 68, 68, 0.02)';
    return hover ? 'var(--bg-elevated)' : 'transparent';
  };

  const renderExpanded = (entry: JournalEntry) => {
    const recals = entry.recalibrations || [];
    const movement = oddsMovement(entry);
    const entryOdds = entry.prediction === 'Up' ? entry.up_odds : entry.down_odds;

    return (
      <tr key={`${entry.id}-detail`}>
        <td colSpan={11} style={{ background: 'var(--bg-base)', padding: 0 }}>
          <div className="px-8 py-5" style={{ borderLeft: '3px solid var(--brand)', marginLeft: 1 }}>
            {/* Thesis */}
            <div className="mb-5">
              <span className="stat-label block mb-2">Thesis</span>
              <div className="text-[15px] leading-relaxed" style={{ color: 'var(--text-secondary)', maxWidth: 900 }}>
                {entry.thesis}
              </div>
            </div>

            {/* Position metrics */}
            <div className="flex flex-wrap gap-6 mb-5 p-4 rounded-lg" style={{ background: 'var(--bg-card)', border: '1px solid var(--border)' }}>
              <div>
                <span className="text-[11px] uppercase font-medium" style={{ color: 'var(--text-muted)' }}>Entry</span>
                <div className="data text-[16px] font-medium mt-0.5" style={{ color: 'var(--text-primary)' }}>{(entryOdds * 100).toFixed(1)}%</div>
              </div>
              {entry.exit_up_odds != null && (
                <div>
                  <span className="text-[11px] uppercase font-medium" style={{ color: 'var(--text-muted)' }}>Exit</span>
                  <div className="data text-[16px] font-medium mt-0.5" style={{ color: 'var(--text-primary)' }}>
                    {((entry.prediction === 'Up' ? entry.exit_up_odds : entry.exit_down_odds)! * 100).toFixed(1)}%
                  </div>
                </div>
              )}
              {movement != null && (
                <div>
                  <span className="text-[11px] uppercase font-medium" style={{ color: 'var(--text-muted)' }}>Move</span>
                  <div className="data text-[16px] font-semibold mt-0.5" style={{ color: movement >= 0 ? 'var(--green)' : 'var(--red)' }}>
                    {movement >= 0 ? '+' : ''}{(movement * 100).toFixed(1)}pp
                  </div>
                </div>
              )}
              {entry.position_held_seconds != null && (
                <div>
                  <span className="text-[11px] uppercase font-medium" style={{ color: 'var(--text-muted)' }}>Duration</span>
                  <div className="data text-[16px] font-medium mt-0.5" style={{ color: 'var(--text-primary)' }}>{fmtDur(entry.position_held_seconds)}</div>
                </div>
              )}
              {entry.exit_action && (
                <div>
                  <span className="text-[11px] uppercase font-medium" style={{ color: 'var(--text-muted)' }}>Exit Type</span>
                  <div className="mt-1">{exitBadge(entry.exit_action)}</div>
                </div>
              )}
            </div>

            {/* Recalibrations */}
            {recals.length > 0 && (
              <div>
                <span className="stat-label block mb-3">Recalibrations ({recals.length})</span>
                <div className="space-y-0">
                  {recals.map((r: Recalibration, i: number) => {
                    const ourOdds = entry.prediction === 'Up' ? r.up_odds : r.down_odds;
                    const oddsVsEntry = ourOdds - entryOdds;
                    return (
                      <div key={i} className="flex items-start gap-5 py-3"
                        style={{
                          borderLeft: `3px solid ${recalColor(r.action)}`,
                          paddingLeft: 16,
                          borderBottom: i < recals.length - 1 ? '1px solid var(--border)' : 'none',
                        }}
                      >
                        <span className="data text-[13px] flex-shrink-0 w-20" style={{ color: 'var(--text-muted)' }}>{fmtTime(r.timestamp)}</span>
                        <span className="text-[13px] font-semibold flex-shrink-0 w-20" style={{ color: recalColor(r.action) }}>{recalLabel(r.action)}</span>
                        <span className="data text-[13px] flex-shrink-0 w-12" style={{ color: 'var(--text-muted)' }}>{r.seconds_remaining}s</span>
                        <span className="data text-[13px] flex-shrink-0 w-14" style={{ color: oddsVsEntry >= 0 ? 'var(--green)' : 'var(--red)' }}>
                          {(ourOdds * 100).toFixed(1)}%
                        </span>
                        <span className="data text-[13px] flex-shrink-0 w-20" style={{ color: r.btc_price_change >= 0 ? 'var(--green)' : 'var(--red)' }}>
                          {r.btc_price_change >= 0 ? '+' : ''}${r.btc_price_change.toFixed(2)}
                        </span>
                        <span className="text-[14px] flex-1" style={{ color: 'var(--text-secondary)' }}>{r.note}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div className="card overflow-hidden">
      <div className="px-6 py-4 border-b border-[var(--border)] flex items-center justify-between">
        <span className="section-label">Prediction Journal</span>
        <span className="data text-[13px]" style={{ color: 'var(--text-muted)' }}>{journal.length} entries</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full" style={{ borderCollapse: 'separate', borderSpacing: 0 }}>
          <thead>
            <tr style={{ background: 'var(--bg-elevated)' }}>
              <SortHeader label="#" field="id" className="w-14" />
              <SortHeader label="Time" field="timestamp" />
              <th className="px-4 py-3 text-left"><span className="text-[12px] font-medium uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>Window</span></th>
              <SortHeader label="Pred" field="prediction" />
              <SortHeader label="Odds" field="up_odds" />
              <SortHeader label="BTC Price" field="btc_spot_price" />
              <th className="px-4 py-3 text-left"><span className="text-[12px] font-medium uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>Delta</span></th>
              <SortHeader label="Imbal" field="order_book_imbalance" />
              <SortHeader label="Exit" field="exit_action" />
              <SortHeader label="Held" field="position_held_seconds" />
              <SortHeader label="Result" field="result" />
            </tr>
          </thead>
          <tbody>
            {sorted.map((entry) => {
              const isExpanded = expandedId === entry.id;
              const delta = entry.btc_price_change_at_prediction;
              const recalCount = entry.recalibrations?.length || 0;
              return (
                <>
                  <tr
                    key={entry.id}
                    className="cursor-pointer transition-colors"
                    style={{ background: rowBg(entry.result, false), borderBottom: '1px solid var(--border)' }}
                    onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                    onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = rowBg(entry.result, true); }}
                    onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = rowBg(entry.result, false); }}
                  >
                    <td className="px-4 py-3">
                      <span className="data text-[14px]" style={{ color: 'var(--text-muted)' }}>{entry.id}</span>
                      {recalCount > 0 && (
                        <span className="ml-1.5 data text-[11px]" style={{ color: 'var(--purple)' }} title={`${recalCount} recalibration(s)`}>
                          {recalCount}r
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="data text-[14px] whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>{fmtTime(entry.timestamp)}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="data text-[13px] whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>{fmtWindow(entry.market_window)}</span>
                    </td>
                    <td className="px-4 py-3">{predBadge(entry.prediction)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="data text-[14px]" style={{ color: 'var(--text-secondary)' }}>
                        {(entry.up_odds * 100).toFixed(0)}/{(entry.down_odds * 100).toFixed(0)}
                      </span>
                      {(() => {
                        const mv = oddsMovement(entry);
                        if (mv == null) return null;
                        return (
                          <span className="ml-2 data text-[12px] font-semibold" style={{ color: mv >= 0 ? 'var(--green)' : 'var(--red)' }}>
                            {mv >= 0 ? '+' : ''}{(mv * 100).toFixed(0)}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-3">
                      <span className="data text-[14px] whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>
                        ${entry.btc_spot_price.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="data text-[14px] whitespace-nowrap" style={{ color: delta >= 0 ? 'var(--green)' : 'var(--red)' }}>
                        {delta >= 0 ? '+' : ''}${delta.toFixed(2)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="data text-[14px]" style={{
                        color: (entry.order_book_imbalance ?? 0) > 0.1 ? 'var(--green)' : (entry.order_book_imbalance ?? 0) < -0.1 ? 'var(--red)' : 'var(--text-secondary)',
                      }}>
                        {entry.order_book_imbalance != null ? `${entry.order_book_imbalance > 0 ? '+' : ''}${entry.order_book_imbalance.toFixed(2)}` : '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3">{exitBadge(entry.exit_action)}</td>
                    <td className="px-4 py-3">
                      <span className="data text-[13px] whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                        {entry.position_held_seconds != null ? fmtDur(entry.position_held_seconds) : '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3">{resultBadge(entry.result)}</td>
                  </tr>
                  {isExpanded && renderExpanded(entry)}
                </>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
