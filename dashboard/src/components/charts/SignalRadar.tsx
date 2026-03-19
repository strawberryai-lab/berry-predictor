import {
  ResponsiveContainer, RadarChart, Radar, PolarGrid, PolarAngleAxis,
  PolarRadiusAxis, Tooltip, Legend,
} from 'recharts';
import type { JournalEntry } from '../../types';
import ChartCard from './ChartCard';
import ChartTooltip from './ChartTooltip';
import { COLORS } from './chartColors';

interface Props { journal: JournalEntry[] }

function normalize(value: number, min: number, max: number): number {
  if (max === min) return 0.5;
  return Math.max(0, Math.min(1, (value - min) / (max - min)));
}

export default function SignalRadar({ journal }: Props) {
  const decided = journal.filter((e) => e.result !== 'n/a');
  const wins = decided.filter((e) => e.result === 'won');
  const losses = decided.filter((e) => e.result === 'lost');
  if (wins.length === 0 && losses.length === 0) return null;

  const avg = (arr: number[]) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;

  // Compute raw averages for each signal
  const signals = [
    { key: '|Imbalance|', fn: (e: JournalEntry) => Math.abs(e.order_book_imbalance) },
    { key: 'Entry Odds', fn: (e: JournalEntry) => e.prediction === 'Up' ? e.up_odds : e.down_odds },
    { key: '|Price Delta|', fn: (e: JournalEntry) => Math.abs(e.btc_price_change_at_prediction) },
    { key: 'Secs Remaining', fn: (e: JournalEntry) => e.seconds_remaining },
    { key: '|Funding Rate|', fn: (e: JournalEntry) => Math.abs(e.funding_rate) },
  ];

  // Compute min/max across all decided entries for normalization
  const allValues = signals.map((s) => ({
    key: s.key,
    values: decided.map(s.fn),
    winAvg: avg(wins.map(s.fn)),
    lossAvg: avg(losses.map(s.fn)),
  }));

  const data = allValues.map((s) => {
    const min = Math.min(...s.values);
    const max = Math.max(...s.values);
    return {
      signal: s.key,
      wins: normalize(s.winAvg, min, max),
      losses: normalize(s.lossAvg, min, max),
    };
  });

  return (
    <ChartCard title="Signal Correlation">
      <ResponsiveContainer width="100%" height={260}>
        <RadarChart data={data} cx="50%" cy="50%" outerRadius="70%">
          <PolarGrid stroke={COLORS.gridStroke} />
          <PolarAngleAxis
            dataKey="signal"
            tick={{ fontSize: 11, fontFamily: "'Geist Mono', monospace", fill: COLORS.muted }}
          />
          <PolarRadiusAxis
            domain={[0, 1]}
            tick={false}
            axisLine={false}
          />
          <Tooltip
            content={({ active, payload }) => (
              <ChartTooltip
                active={active}
                payload={payload as never}
                formatter={() => {
                  const d = payload?.[0]?.payload;
                  if (!d) return null;
                  return (
                    <div>
                      <div style={{ color: COLORS.muted }}>{d.signal}</div>
                      <div style={{ color: COLORS.green }}>Wins: {d.wins.toFixed(2)}</div>
                      <div style={{ color: COLORS.red }}>Losses: {d.losses.toFixed(2)}</div>
                    </div>
                  );
                }}
              />
            )}
          />
          <Radar
            name="Wins"
            dataKey="wins"
            stroke={COLORS.green}
            fill={COLORS.green}
            fillOpacity={0.2}
            strokeWidth={2}
            isAnimationActive={false}
          />
          <Radar
            name="Losses"
            dataKey="losses"
            stroke={COLORS.red}
            fill={COLORS.red}
            fillOpacity={0.15}
            strokeWidth={2}
            isAnimationActive={false}
          />
          <Legend
            wrapperStyle={{ fontSize: 12, fontFamily: "'Geist Mono', monospace" }}
          />
        </RadarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
