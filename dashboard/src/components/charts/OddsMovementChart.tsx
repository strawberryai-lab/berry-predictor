import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, Cell, ReferenceLine,
} from 'recharts';
import type { JournalEntry } from '../../types';
import ChartCard from './ChartCard';
import ChartTooltip from './ChartTooltip';
import { COLORS, AXIS_STYLE, GRID_PROPS } from './chartColors';

interface Props { journal: JournalEntry[] }

function entryOdds(e: JournalEntry): number {
  return e.prediction === 'Up' ? e.up_odds : e.down_odds;
}

function exitOdds(e: JournalEntry): number | null {
  if (e.exit_up_odds == null || e.exit_down_odds == null) return null;
  return e.prediction === 'Up' ? e.exit_up_odds : e.exit_down_odds;
}

export default function OddsMovementChart({ journal }: Props) {
  const withExit = journal.filter((e) => exitOdds(e) !== null);
  if (withExit.length === 0) return null;

  const data = withExit.map((e) => {
    const entry = entryOdds(e);
    const exit = exitOdds(e)!;
    const movement = (exit - entry) * 100; // percentage points
    return {
      id: e.id,
      movement,
      exitAction: e.exit_action,
      result: e.result,
      prediction: e.prediction,
    };
  });

  return (
    <ChartCard title="Odds Movement">
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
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
            tickFormatter={(v: number) => `${v > 0 ? '+' : ''}${v}pp`}
          />
          <Tooltip
            content={({ active, payload }) => (
              <ChartTooltip
                active={active}
                payload={payload as never}
                formatter={() => {
                  const d = payload?.[0]?.payload;
                  if (!d) return null;
                  const color = d.movement >= 0 ? COLORS.green : COLORS.red;
                  return (
                    <div>
                      <div style={{ color: COLORS.muted }}>Trade #{d.id} &middot; {d.prediction}</div>
                      <div style={{ color }}>
                        {d.movement >= 0 ? '+' : ''}{d.movement.toFixed(1)}pp
                      </div>
                      {d.exitAction && d.exitAction !== 'hold' && (
                        <div style={{ color: d.exitAction === 'cut_loss' ? COLORS.amber : COLORS.teal }}>
                          {d.exitAction === 'cut_loss' ? 'CUT LOSS' : 'TAKE PROFIT'}
                        </div>
                      )}
                      <div style={{ color: d.result === 'won' ? COLORS.green : d.result === 'lost' ? COLORS.red : COLORS.muted }}>
                        {d.result.toUpperCase()}
                      </div>
                    </div>
                  );
                }}
              />
            )}
          />
          <ReferenceLine y={0} stroke={COLORS.muted} strokeDasharray="3 3" />
          <Bar dataKey="movement" isAnimationActive={false} radius={[3, 3, 0, 0]}>
            {data.map((d, i) => (
              <Cell
                key={i}
                fill={d.movement >= 0 ? COLORS.green : COLORS.red}
                fillOpacity={0.75}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
