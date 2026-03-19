import type { JournalEntry } from '../types';

interface Props {
  journal: JournalEntry[];
}

export default function StatsPanel({ journal }: Props) {
  if (journal.length === 0) {
    return (
      <div className="card p-10 mb-6">
        <div className="text-center text-[16px]" style={{ color: 'var(--text-muted)' }}>No prediction data yet.</div>
      </div>
    );
  }

  const wins = journal.filter((e) => e.result === 'won');
  const losses = journal.filter((e) => e.result === 'lost');
  const pending = journal.filter((e) => e.result === 'n/a');
  const decided = wins.length + losses.length;
  const winRate = decided > 0 ? (wins.length / decided) * 100 : 0;

  let streak = 0;
  let streakType: 'won' | 'lost' | null = null;
  const decidedEntries = journal
    .filter((e) => e.result === 'won' || e.result === 'lost')
    .sort((a, b) => b.id - a.id);
  if (decidedEntries.length > 0) {
    streakType = decidedEntries[0].result as 'won' | 'lost';
    for (const entry of decidedEntries) {
      if (entry.result === streakType) streak++;
      else break;
    }
  }

  const avgChangeWins = wins.length > 0
    ? wins.reduce((s, e) => s + e.btc_price_change_at_prediction, 0) / wins.length : 0;
  const avgChangeLosses = losses.length > 0
    ? losses.reduce((s, e) => s + e.btc_price_change_at_prediction, 0) / losses.length : 0;

  const ups = journal.filter((e) => e.prediction === 'Up');
  const downs = journal.filter((e) => e.prediction === 'Down');
  const upWins = ups.filter((e) => e.result === 'won').length;
  const downWins = downs.filter((e) => e.result === 'won').length;
  const upDecided = ups.filter((e) => e.result === 'won' || e.result === 'lost').length;
  const downDecided = downs.filter((e) => e.result === 'won' || e.result === 'lost').length;
  const upWinRate = upDecided > 0 ? (upWins / upDecided) * 100 : 0;
  const downWinRate = downDecided > 0 ? (downWins / downDecided) * 100 : 0;

  const exitActions = decidedEntries.reduce((acc, e) => {
    const action = e.exit_action || 'hold';
    acc[action] = (acc[action] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);
  const holds = exitActions['hold'] || 0;
  const cutLosses = exitActions['cut_loss'] || 0;
  const takeProfits = exitActions['take_profit'] || 0;
  const holdWins = decidedEntries.filter((e) => (e.exit_action === 'hold' || !e.exit_action) && e.result === 'won').length;
  const holdWinRate = holds > 0 ? (holdWins / holds) * 100 : 0;

  const withHoldTime = decidedEntries.filter((e) => e.position_held_seconds != null);
  const avgHoldTime = withHoldTime.length > 0
    ? withHoldTime.reduce((s, e) => s + (e.position_held_seconds || 0), 0) / withHoldTime.length : 0;
  const winsWithTime = wins.filter((e) => e.position_held_seconds != null);
  const lossesWithTime = losses.filter((e) => e.position_held_seconds != null);
  const avgHoldWins = winsWithTime.length > 0
    ? winsWithTime.reduce((s, e) => s + (e.position_held_seconds || 0), 0) / winsWithTime.length : 0;
  const avgHoldLosses = lossesWithTime.length > 0
    ? lossesWithTime.reduce((s, e) => s + (e.position_held_seconds || 0), 0) / lossesWithTime.length : 0;

  // Max Drawdown: cumulative P&L from resolved trades, find largest peak-to-trough drop
  const sortedResolved = [...journal]
    .filter((e) => e.result === 'won' || e.result === 'lost')
    .sort((a, b) => a.id - b.id);
  let cumPnl = 0;
  let peak = 0;
  let maxDrawdown = 0;
  for (const entry of sortedResolved) {
    cumPnl += entry.result === 'won' ? 1 : -1;
    if (cumPnl > peak) peak = cumPnl;
    const dd = peak - cumPnl;
    if (dd > maxDrawdown) maxDrawdown = dd;
  }

  // Sharpe Ratio: mean return / stddev of returns (+1/-1 per resolved trade)
  let sharpeRatio = 0;
  if (sortedResolved.length >= 2) {
    const returns = sortedResolved.map((e) => (e.result === 'won' ? 1 : -1));
    const mean = returns.reduce((s, r) => s + r, 0) / returns.length;
    const variance = returns.reduce((s, r) => s + (r - mean) ** 2, 0) / returns.length;
    const stddev = Math.sqrt(variance);
    sharpeRatio = stddev > 0 ? mean / stddev : 0;
  }

  const totalRecals = journal.reduce((s, e) => s + (e.recalibrations?.length || 0), 0);
  const entriesWithRecals = journal.filter((e) => e.recalibrations?.length > 0).length;

  const avgEntryOdds = decided > 0
    ? decidedEntries.reduce((s, e) => s + (e.prediction === 'Up' ? e.up_odds : e.down_odds), 0) / decided : 0;

  const withExitOdds = decidedEntries.filter((e) => e.exit_up_odds != null && e.exit_down_odds != null);
  const avgOddsMovement = withExitOdds.length > 0
    ? withExitOdds.reduce((s, e) => {
        const entry = e.prediction === 'Up' ? e.up_odds : e.down_odds;
        const exit = e.prediction === 'Up' ? (e.exit_up_odds || 0) : (e.exit_down_odds || 0);
        return s + (exit - entry);
      }, 0) / withExitOdds.length : 0;

  const fmtDur = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.round(secs % 60);
    return `${m}m ${s.toString().padStart(2, '0')}s`;
  };

  const timeline = [...journal].sort((a, b) => a.id - b.id);

  const gaugeR = 34;
  const gaugeC = Math.PI * gaugeR;
  const gaugeOff = gaugeC * (1 - winRate / 100);

  return (
    <div className="card mb-6">
      <div className="px-6 py-4 border-b border-[var(--border)]">
        <span className="section-label">Performance</span>
      </div>

      <div className="p-6">
        {/* Row 1: Core metrics — analyst needs record + win rate at a glance */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-8">
          {/* Record + Win Rate Gauge */}
          <div className="flex items-start gap-4">
            <div className="flex-shrink-0" style={{ width: 76, height: 48 }}>
              <svg width="76" height="48" viewBox="0 0 76 48">
                <path d="M 4 44 A 34 34 0 0 1 72 44" fill="none" stroke="var(--bg-surface)" strokeWidth="3" strokeLinecap="round" />
                <path
                  d="M 4 44 A 34 34 0 0 1 72 44" fill="none"
                  stroke={winRate >= 55 ? 'var(--green)' : winRate >= 45 ? 'var(--amber)' : 'var(--red)'}
                  strokeWidth="3" strokeLinecap="round"
                  strokeDasharray={gaugeC} strokeDashoffset={gaugeOff}
                />
                <text x="38" y="40" textAnchor="middle"
                  fill={winRate >= 55 ? 'var(--green)' : winRate >= 45 ? 'var(--amber)' : 'var(--red)'}
                  fontSize="18" fontFamily="var(--font-sans)" fontWeight="600"
                >{winRate.toFixed(0)}%</text>
              </svg>
            </div>
            <div>
              <div className="stat-label mb-1">Record</div>
              <div className="flex items-baseline gap-1.5 font-semibold" style={{ fontSize: 24, fontFamily: 'var(--font-sans)', letterSpacing: '-0.5px' }}>
                <span style={{ color: 'var(--green)' }}>{wins.length}</span>
                <span style={{ color: 'var(--text-muted)', fontSize: 18 }}>-</span>
                <span style={{ color: 'var(--red)' }}>{losses.length}</span>
                {pending.length > 0 && (
                  <>
                    <span style={{ color: 'var(--text-muted)', fontSize: 18 }}>-</span>
                    <span style={{ color: 'var(--text-muted)' }}>{pending.length}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Streak */}
          <div>
            <div className="stat-label mb-1">Streak</div>
            <div className="flex items-baseline gap-2">
              <span className="font-semibold" style={{
                fontSize: 32, letterSpacing: '-1px', fontFamily: 'var(--font-sans)',
                color: streakType === 'won' ? 'var(--green)' : 'var(--red)',
              }}>
                {streak}
              </span>
              <span className="text-[14px]" style={{ color: 'var(--text-muted)' }}>
                {streakType === 'won' ? 'wins' : 'losses'}
              </span>
            </div>
          </div>

          {/* Avg Delta */}
          <div>
            <div className="stat-label mb-1">Avg Price Delta</div>
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full" style={{ background: 'var(--green)' }} />
                <span className="data text-[15px]" style={{ color: 'var(--green)' }}>
                  {avgChangeWins >= 0 ? '+' : ''}${Math.abs(avgChangeWins).toFixed(2)}
                </span>
                <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>wins</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full" style={{ background: 'var(--red)' }} />
                <span className="data text-[15px]" style={{ color: 'var(--red)' }}>
                  {avgChangeLosses >= 0 ? '+' : ''}${Math.abs(avgChangeLosses).toFixed(2)}
                </span>
                <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>losses</span>
              </div>
            </div>
          </div>

          {/* Direction */}
          <div>
            <div className="stat-label mb-1">By Direction</div>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <span className="badge" style={{ background: 'var(--green-dim)', color: 'var(--green)' }}>UP</span>
                <span className="data text-[14px]" style={{ color: 'var(--text-secondary)' }}>{ups.length}x</span>
                {upDecided > 0 && <span className="data text-[13px]" style={{ color: 'var(--text-muted)' }}>{upWinRate.toFixed(0)}%</span>}
              </div>
              <div className="flex items-center gap-2">
                <span className="badge" style={{ background: 'var(--red-dim)', color: 'var(--red)' }}>DN</span>
                <span className="data text-[14px]" style={{ color: 'var(--text-secondary)' }}>{downs.length}x</span>
                {downDecided > 0 && <span className="data text-[13px]" style={{ color: 'var(--text-muted)' }}>{downWinRate.toFixed(0)}%</span>}
              </div>
            </div>
          </div>

          {/* Entry Odds */}
          <div>
            <div className="stat-label mb-1">Avg Entry Odds</div>
            <div className="font-semibold" style={{ fontSize: 24, color: 'var(--text-primary)', fontFamily: 'var(--font-sans)', letterSpacing: '-0.5px' }}>
              {(avgEntryOdds * 100).toFixed(1)}%
            </div>
            {withExitOdds.length > 0 && (
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>move</span>
                <span className="data text-[14px] font-semibold" style={{ color: avgOddsMovement >= 0 ? 'var(--green)' : 'var(--red)' }}>
                  {avgOddsMovement >= 0 ? '+' : ''}{(avgOddsMovement * 100).toFixed(1)}pp
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Row 2: Position management */}
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-8 mt-6 pt-5 border-t border-[var(--border)]">
          {/* Exit Actions */}
          <div>
            <div className="stat-label mb-2">Exit Actions</div>
            <div className="flex flex-col gap-2">
              {[
                { label: 'Hold', count: holds, color: 'var(--text-secondary)', extra: holds > 0 ? `${holdWinRate.toFixed(0)}% WR` : '' },
                { label: 'Cut Loss', count: cutLosses, color: 'var(--amber)' },
                { label: 'Take Profit', count: takeProfits, color: 'var(--teal)' },
              ].map((item) => (
                <div key={item.label} className="flex items-center gap-2.5">
                  <span className="w-[4px] h-4 rounded-full flex-shrink-0" style={{ background: item.color }} />
                  <span className="text-[14px] w-20" style={{ color: item.color }}>{item.label}</span>
                  <span className="data text-[14px] font-medium" style={{ color: 'var(--text-secondary)' }}>{item.count}</span>
                  {item.extra && <span className="data text-[12px]" style={{ color: 'var(--text-muted)' }}>{item.extra}</span>}
                </div>
              ))}
            </div>
          </div>

          {/* Hold Time */}
          <div>
            <div className="stat-label mb-2">Avg Hold Time</div>
            {withHoldTime.length > 0 ? (
              <>
                <div className="font-semibold" style={{ fontSize: 24, color: 'var(--text-primary)', fontFamily: 'var(--font-sans)', letterSpacing: '-0.5px' }}>
                  {fmtDur(avgHoldTime)}
                </div>
                <div className="flex items-center gap-4 mt-1">
                  <span className="data text-[13px]">
                    <span style={{ color: 'var(--text-muted)' }}>W </span>
                    <span style={{ color: 'var(--green)' }}>{avgHoldWins > 0 ? fmtDur(avgHoldWins) : '—'}</span>
                  </span>
                  <span className="data text-[13px]">
                    <span style={{ color: 'var(--text-muted)' }}>L </span>
                    <span style={{ color: 'var(--red)' }}>{avgHoldLosses > 0 ? fmtDur(avgHoldLosses) : '—'}</span>
                  </span>
                </div>
              </>
            ) : (
              <span className="data text-[15px]" style={{ color: 'var(--text-muted)' }}>—</span>
            )}
          </div>

          {/* Recalibrations */}
          <div>
            <div className="stat-label mb-2">Recalibrations</div>
            <div className="font-semibold" style={{ fontSize: 24, color: 'var(--text-primary)', fontFamily: 'var(--font-sans)', letterSpacing: '-0.5px' }}>
              {totalRecals}
            </div>
            <div className="text-[13px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {entriesWithRecals}/{journal.length} trades checked
            </div>
          </div>

          {/* Max Drawdown */}
          <div>
            <div className="stat-label mb-2">Max Drawdown</div>
            <div className="font-semibold" style={{ fontSize: 24, color: maxDrawdown > 0 ? 'var(--red)' : 'var(--text-primary)', fontFamily: 'var(--font-sans)', letterSpacing: '-0.5px' }}>
              {maxDrawdown > 0 ? `-${maxDrawdown}` : '0'}
            </div>
            <div className="text-[13px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
              peak to trough
            </div>
          </div>

          {/* Sharpe Ratio */}
          <div>
            <div className="stat-label mb-2">Sharpe Ratio</div>
            <div className="font-semibold" style={{ fontSize: 24, color: sortedResolved.length < 2 ? 'var(--text-muted)' : sharpeRatio >= 0 ? 'var(--green)' : 'var(--red)', fontFamily: 'var(--font-sans)', letterSpacing: '-0.5px' }}>
              {sortedResolved.length < 2 ? '—' : sharpeRatio.toFixed(2)}
            </div>
            <div className="text-[13px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {sortedResolved.length} trades
            </div>
          </div>

          {/* Win Distribution */}
          <div>
            <div className="stat-label mb-2">Win Distribution</div>
            <div className="flex gap-[3px] items-end h-[44px] w-full overflow-hidden">
              {timeline.map((entry) => {
                const isWon = entry.result === 'won';
                const isLost = entry.result === 'lost';
                const isPending = entry.result === 'n/a';
                const ourOdds = entry.prediction === 'Up' ? entry.up_odds : entry.down_odds;
                const barH = Math.max(10, ourOdds * 44);
                return (
                  <div
                    key={entry.id}
                    className="flex-1 min-w-[6px] max-w-[28px] rounded-sm transition-all relative"
                    style={{
                      height: `${barH}px`,
                      background: isWon ? 'var(--green)' : isLost ? 'var(--red)' : 'var(--bg-surface)',
                      opacity: isPending ? 0.4 : 0.8,
                    }}
                    title={`#${entry.id} ${entry.prediction} ${entry.result}`}
                  >
                    {(entry.exit_action === 'cut_loss' || entry.exit_action === 'take_profit') && (
                      <div className="absolute -top-[6px] left-1/2 -translate-x-1/2 w-[5px] h-[5px] rounded-full"
                        style={{ background: entry.exit_action === 'cut_loss' ? 'var(--amber)' : 'var(--teal)' }}
                      />
                    )}
                    {entry.recalibrations?.length > 0 && (
                      <div className="absolute -bottom-[6px] left-1/2 -translate-x-1/2 w-[4px] h-[4px] rounded-full"
                        style={{ background: 'var(--purple)' }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex gap-4 mt-2.5">
              {[
                { color: 'var(--amber)', label: 'cut' },
                { color: 'var(--teal)', label: 'tp' },
                { color: 'var(--purple)', label: 'recal' },
              ].map((item) => (
                <span key={item.label} className="flex items-center gap-1">
                  <span className="w-[5px] h-[5px] rounded-full" style={{ background: item.color }} />
                  <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>{item.label}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
