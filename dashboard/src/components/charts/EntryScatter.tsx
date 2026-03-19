import {
  ResponsiveContainer, ScatterChart, Scatter, XAxis, YAxis, CartesianGrid,
  Tooltip, ZAxis, Cell,
} from 'recharts';
import type { JournalEntry } from '../../types';
import ChartCard from './ChartCard';
import ChartTooltip from './ChartTooltip';
import { COLORS, AXIS_STYLE, GRID_PROPS } from './chartColors';

interface Props { journal: JournalEntry[] }

function entryOdds(e: JournalEntry): number {
  return e.prediction === 'Up' ? e.up_odds : e.down_odds;
}

export default function EntryScatter({ journal }: Props) {
  if (journal.length === 0) return null;

  const data = journal.map((e) => ({
    id: e.id,
    imbalance: e.order_book_imbalance,
    odds: entryOdds(e) * 100,
    delta: Math.abs(e.btc_price_change_at_prediction),
    result: e.result,
    prediction: e.prediction,
  }));

  const maxDelta = Math.max(...data.map((d) => d.delta), 1);

  return (
    <ChartCard title="Entry Conditions">
      <ResponsiveContainer width="100%" height={260}>
        <ScatterChart margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <CartesianGrid {...GRID_PROPS} />
          <XAxis
            dataKey="imbalance"
            type="number"
            domain={[-1, 1]}
            tick={AXIS_STYLE}
            tickLine={false}
            axisLine={false}
            name="Imbalance"
            tickFormatter={(v: number) => v.toFixed(1)}
          />
          <YAxis
            dataKey="odds"
            type="number"
            domain={[0, 100]}
            tick={AXIS_STYLE}
            tickLine={false}
            axisLine={false}
            name="Entry Odds"
            unit="%"
          />
          <ZAxis
            dataKey="delta"
            type="number"
            range={[30, 200]}
            domain={[0, maxDelta]}
          />
          <Tooltip
            content={({ active, payload }) => (
              <ChartTooltip
                active={active}
                payload={payload as never}
                formatter={() => {
                  const d = payload?.[0]?.payload;
                  if (!d) return null;
                  const color = d.result === 'won' ? COLORS.green : d.result === 'lost' ? COLORS.red : COLORS.muted;
                  return (
                    <div>
                      <div style={{ color: COLORS.muted }}>Trade #{d.id} &middot; {d.prediction}</div>
                      <div>Imbalance: {d.imbalance.toFixed(3)}</div>
                      <div>Entry Odds: {d.odds.toFixed(1)}%</div>
                      <div>|Delta|: ${d.delta.toFixed(2)}</div>
                      <div style={{ color }}>{d.result.toUpperCase()}</div>
                    </div>
                  );
                }}
              />
            )}
          />
          <Scatter data={data} isAnimationActive={false}>
            {data.map((d, i) => (
              <Cell
                key={i}
                fill={d.result === 'won' ? COLORS.green : d.result === 'lost' ? COLORS.red : COLORS.muted}
                fillOpacity={0.7}
              />
            ))}
          </Scatter>
        </ScatterChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
