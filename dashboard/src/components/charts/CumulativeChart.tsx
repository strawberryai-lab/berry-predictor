import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, ReferenceLine, Dot,
} from 'recharts';
import type { JournalEntry } from '../../types';
import ChartCard from './ChartCard';
import ChartTooltip from './ChartTooltip';
import { COLORS, AXIS_STYLE, GRID_PROPS } from './chartColors';

interface Props { journal: JournalEntry[] }

export default function CumulativeChart({ journal }: Props) {
  const decided = journal.filter((e) => e.result !== 'n/a');
  if (decided.length === 0) return null;

  let running = 0;
  const data = decided.map((e) => {
    running += e.result === 'won' ? 1 : -1;
    return { id: e.id, value: running, result: e.result };
  });

  const min = Math.min(...data.map((d) => d.value));
  const max = Math.max(...data.map((d) => d.value));

  return (
    <ChartCard title="Cumulative Performance">
      <ResponsiveContainer width="100%" height={260}>
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <defs>
            <linearGradient id="cumGreen" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={COLORS.green} stopOpacity={0.3} />
              <stop offset="100%" stopColor={COLORS.green} stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="cumRed" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor={COLORS.red} stopOpacity={0.3} />
              <stop offset="100%" stopColor={COLORS.red} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid {...GRID_PROPS} />
          <XAxis
            dataKey="id"
            tick={AXIS_STYLE}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            tick={AXIS_STYLE}
            tickLine={false}
            axisLine={false}
            domain={[Math.min(min - 1, -1), Math.max(max + 1, 1)]}
            allowDecimals={false}
          />
          <Tooltip
            content={({ active, payload, label }) => (
              <ChartTooltip
                active={active}
                payload={payload as never}
                label={label}
                formatter={(_p, lbl) => {
                  const d = data.find((x) => x.id === lbl);
                  return (
                    <div>
                      <div style={{ color: COLORS.muted }}>Trade #{lbl}</div>
                      <div style={{ color: d?.result === 'won' ? COLORS.green : COLORS.red }}>
                        {d?.result?.toUpperCase()} &middot; Net: {d?.value != null && d.value > 0 ? '+' : ''}{d?.value}
                      </div>
                    </div>
                  );
                }}
              />
            )}
          />
          <ReferenceLine y={0} stroke={COLORS.muted} strokeDasharray="3 3" />
          {/* Green area above zero */}
          <Area
            type="stepAfter"
            dataKey={(d: typeof data[0]) => (d.value >= 0 ? d.value : 0)}
            stroke={COLORS.green}
            strokeWidth={2}
            fill="url(#cumGreen)"
            dot={(props: { cx?: number; cy?: number; payload?: { id?: number } }) => {
              const entry = data.find((d) => d.id === props.payload?.id);
              if (!entry || props.cx == null || props.cy == null) return <></>;
              return (
                <Dot
                  cx={props.cx}
                  cy={props.cy}
                  r={4}
                  fill={entry.result === 'won' ? COLORS.green : COLORS.red}
                  stroke="none"
                />
              );
            }}
            isAnimationActive={false}
          />
          {/* Red area below zero */}
          <Area
            type="stepAfter"
            dataKey={(d: typeof data[0]) => (d.value < 0 ? d.value : 0)}
            stroke={COLORS.red}
            strokeWidth={2}
            fill="url(#cumRed)"
            dot={false}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
