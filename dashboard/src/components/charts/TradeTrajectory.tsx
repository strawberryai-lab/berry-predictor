import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip,
} from 'recharts';
import type { JournalEntry } from '../../types';
import ChartCard from './ChartCard';
import { COLORS, AXIS_STYLE, GRID_PROPS } from './chartColors';

interface Props { journal: JournalEntry[] }

interface TradePoint {
  secsRemaining: number;
  [tradeKey: string]: number;
}

function predictedOdds(prediction: 'Up' | 'Down', up: number, down: number): number {
  return (prediction === 'Up' ? up : down) * 100;
}

/** Linearly interpolate a value at `t` from sorted (ascending by t) control points */
function lerp(points: Array<{ t: number; v: number }>, t: number): number | null {
  if (points.length === 0) return null;
  if (t <= points[0].t) return points[0].v;
  if (t >= points[points.length - 1].t) return points[points.length - 1].v;
  for (let i = 0; i < points.length - 1; i++) {
    if (t >= points[i].t && t <= points[i + 1].t) {
      const frac = (t - points[i].t) / (points[i + 1].t - points[i].t);
      return points[i].v + frac * (points[i + 1].v - points[i].v);
    }
  }
  return null;
}

const AVG_SAMPLES = 20; // number of evenly-spaced sample points for average curves

export default function TradeTrajectory({ journal }: Props) {
  // Only show trades with recalibrations
  const trades = journal.filter((e) => e.recalibrations.length > 0);
  if (trades.length === 0) return null;

  // Build a unified time axis from all trades' data points
  const timePoints = new Set<number>();
  const tradeLines: Array<{
    key: string;
    color: string;
    points: Array<{ secsRemaining: number; odds: number }>;
  }> = [];

  trades.forEach((e) => {
    const key = `t${e.id}`;
    const color = e.result === 'won' ? COLORS.green : e.result === 'lost' ? COLORS.red : COLORS.muted;
    const points: Array<{ secsRemaining: number; odds: number }> = [];

    // Entry point
    points.push({
      secsRemaining: e.seconds_remaining,
      odds: predictedOdds(e.prediction, e.up_odds, e.down_odds),
    });
    timePoints.add(e.seconds_remaining);

    // Recalibrations
    e.recalibrations.forEach((r) => {
      points.push({
        secsRemaining: r.seconds_remaining,
        odds: predictedOdds(e.prediction, r.up_odds, r.down_odds),
      });
      timePoints.add(r.seconds_remaining);
    });

    // Exit point (if available)
    if (e.exit_up_odds != null && e.exit_down_odds != null) {
      const exitSecs = e.position_held_seconds != null
        ? Math.max(0, e.seconds_remaining - e.position_held_seconds)
        : 0;
      points.push({
        secsRemaining: exitSecs,
        odds: predictedOdds(e.prediction, e.exit_up_odds, e.exit_down_odds),
      });
      timePoints.add(exitSecs);
    }

    // Sort by time remaining descending (left to right = 900 → 0)
    points.sort((a, b) => b.secsRemaining - a.secsRemaining);
    tradeLines.push({ key, color, points });
  });

  // --- Average curves via linear interpolation ---
  // Normalize each trade to 0→1 (entry = 0, window end = 1), interpolate at uniform samples, average per group
  const buildNormalized = (e: JournalEntry, pts: Array<{ secsRemaining: number; odds: number }>) => {
    const maxSecs = e.seconds_remaining || 900;
    return pts
      .map((p) => ({ t: 1 - p.secsRemaining / maxSecs, v: p.odds }))
      .sort((a, b) => a.t - b.t);
  };

  const wonTrades = tradeLines
    .filter((_, i) => trades[i].result === 'won')
    .map((tl, i) => buildNormalized(trades.filter((e) => e.result === 'won')[i], tl.points));
  const lostTrades = tradeLines
    .filter((_, i) => trades[i].result === 'lost')
    .map((tl, i) => buildNormalized(trades.filter((e) => e.result === 'lost')[i], tl.points));

  // Sample at uniform t values, average across trades in each group
  const sampleAvg = (group: Array<Array<{ t: number; v: number }>>) => {
    if (group.length === 0) return null;
    const result: Array<{ secsRemaining: number; odds: number }> = [];
    for (let s = 0; s <= AVG_SAMPLES; s++) {
      const t = s / AVG_SAMPLES;
      const values = group.map((pts) => lerp(pts, t)).filter((v): v is number => v !== null);
      if (values.length > 0) {
        const avg = values.reduce((a, b) => a + b, 0) / values.length;
        result.push({ secsRemaining: Math.round((1 - t) * 900), odds: avg });
      }
    }
    return result;
  };

  const avgWon = sampleAvg(wonTrades);
  const avgLost = sampleAvg(lostTrades);

  // --- Average up/down odds (raw, not predicted-direction) for tooltip ---
  const buildNormRaw = (e: JournalEntry, field: 'up' | 'down') => {
    const maxSecs = e.seconds_remaining || 900;
    const pts: Array<{ t: number; v: number }> = [];
    pts.push({ t: 0, v: (field === 'up' ? e.up_odds : e.down_odds) * 100 });
    e.recalibrations.forEach((r) => {
      const t = 1 - r.seconds_remaining / maxSecs;
      pts.push({ t, v: (field === 'up' ? r.up_odds : r.down_odds) * 100 });
    });
    if (field === 'up' ? e.exit_up_odds != null : e.exit_down_odds != null) {
      const exitSecs = e.position_held_seconds != null
        ? Math.max(0, e.seconds_remaining - e.position_held_seconds) : 0;
      const val = (field === 'up' ? e.exit_up_odds! : e.exit_down_odds!) * 100;
      pts.push({ t: 1 - exitSecs / maxSecs, v: val });
    }
    return pts.sort((a, b) => a.t - b.t);
  };

  const allNormUp = trades.map((e) => buildNormRaw(e, 'up'));
  const allNormDown = trades.map((e) => buildNormRaw(e, 'down'));

  const sampleAvgRaw = (group: Array<Array<{ t: number; v: number }>>) => {
    const result: Array<{ secsRemaining: number; value: number }> = [];
    for (let s = 0; s <= AVG_SAMPLES; s++) {
      const t = s / AVG_SAMPLES;
      const values = group.map((pts) => lerp(pts, t)).filter((v): v is number => v !== null);
      if (values.length > 0) {
        result.push({
          secsRemaining: Math.round((1 - t) * 900),
          value: values.reduce((a, b) => a + b, 0) / values.length,
        });
      }
    }
    return result;
  };

  const avgUp = sampleAvgRaw(allNormUp);
  const avgDown = sampleAvgRaw(allNormDown);

  // --- Flip risk line ---
  const allNormalized = tradeLines.map((tl, i) => buildNormalized(trades[i], tl.points));
  const flipRisk: Array<{ secsRemaining: number; odds: number }> = [];
  for (let s = 0; s <= AVG_SAMPLES; s++) {
    const t = s / AVG_SAMPLES;
    let flipped = 0;
    let total = 0;
    allNormalized.forEach((pts) => {
      if (pts.length === 0 || pts[0].t > t) return;
      total++;
      const didFlip = pts.some((p) => p.t >= t && p.v < 50);
      if (didFlip) flipped++;
    });
    if (total > 0) {
      flipRisk.push({
        secsRemaining: Math.round((1 - t) * 900),
        odds: (flipped / total) * 100,
      });
    }
  }

  // Merge all time points
  avgWon?.forEach((p) => timePoints.add(p.secsRemaining));
  avgLost?.forEach((p) => timePoints.add(p.secsRemaining));
  avgUp.forEach((p) => timePoints.add(p.secsRemaining));
  avgDown.forEach((p) => timePoints.add(p.secsRemaining));
  flipRisk.forEach((p) => timePoints.add(p.secsRemaining));

  // Build unified data array sorted by secsRemaining ascending (reversed XAxis flips to 900→0)
  const sortedTimes = [...timePoints].sort((a, b) => a - b);
  const data: TradePoint[] = sortedTimes.map((t) => {
    const point: TradePoint = { secsRemaining: t };
    tradeLines.forEach(({ key, points }) => {
      const match = points.find((p) => p.secsRemaining === t);
      if (match) point[key] = match.odds;
    });
    const wonMatch = avgWon?.find((p) => p.secsRemaining === t);
    if (wonMatch) point.avgWon = wonMatch.odds;
    const lostMatch = avgLost?.find((p) => p.secsRemaining === t);
    if (lostMatch) point.avgLost = lostMatch.odds;
    const upMatch = avgUp.find((p) => p.secsRemaining === t);
    if (upMatch) point.avgUp = upMatch.value;
    const downMatch = avgDown.find((p) => p.secsRemaining === t);
    if (downMatch) point.avgDown = downMatch.value;
    const flipMatch = flipRisk.find((p) => p.secsRemaining === t);
    if (flipMatch) point.flipRisk = flipMatch.odds;
    return point;
  });

  // Tooltip row helper
  const tipRow = (label: string, value: string, color: string, bold = false) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, color, fontWeight: bold ? 600 : 400 }}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );

  return (
    <ChartCard title="Intra-Trade Odds Trajectory" fullWidth>
      <ResponsiveContainer width="100%" height={300}>
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <CartesianGrid {...GRID_PROPS} />
          <XAxis
            dataKey="secsRemaining"
            type="number"
            domain={['dataMin', 'dataMax']}
            tick={AXIS_STYLE}
            tickLine={false}
            axisLine={false}
            reversed
            tickFormatter={(v: number) => `${Math.floor((900 - v) / 60)}m`}
          />
          <YAxis
            domain={[0, 100]}
            tick={AXIS_STYLE}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: number) => `${v}%`}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const pt = payload[0]?.payload as TradePoint | undefined;
              if (!pt) return null;

              const secs = pt.secsRemaining;
              const mins = Math.floor(secs / 60);
              const sec = secs % 60;
              const up = pt.avgUp;
              const down = pt.avgDown;
              const flip = pt.flipRisk;
              const hasOdds = up != null && down != null;

              // Polymarket: buy at odds, win pays $1. Profit = 1-price, Loss = price.
              // Show from the favored side's perspective (whichever > 50%)
              const favored = hasOdds ? Math.max(up, down) : null;
              const profit = favored != null ? 100 - favored : null;
              const loss = favored;
              const rr = profit != null && loss != null && loss > 0
                ? (profit / loss).toFixed(2) : null;

              const sep = <div style={{ borderTop: `1px solid ${COLORS.border}`, margin: '4px 0' }} />;

              return (
                <div
                  style={{
                    background: COLORS.bgCard,
                    border: `1px solid ${COLORS.border}`,
                    borderRadius: 8,
                    padding: '8px 12px',
                    fontFamily: "'Geist Mono', monospace",
                    fontSize: 12,
                    color: '#fafafa',
                    minWidth: 180,
                  }}
                >
                  <div style={{ color: COLORS.muted, marginBottom: 4 }}>{mins}m {sec}s remaining</div>
                  {hasOdds && (
                    <>
                      {tipRow('Prob Up', `${up.toFixed(1)}%`, up >= down ? COLORS.green : COLORS.red, true)}
                      {tipRow('Prob Down', `${down.toFixed(1)}%`, down >= up ? COLORS.green : COLORS.red, true)}
                      {sep}
                      {rr != null && tipRow('Risk / Reward', `1 : ${rr}`, COLORS.textSecondary)}
                      {profit != null && tipRow('Potential Profit', `+${profit.toFixed(1)}\u00a2`, COLORS.green)}
                      {loss != null && tipRow('Potential Loss', `\u2212${loss.toFixed(1)}\u00a2`, COLORS.red)}
                    </>
                  )}
                  {flip != null && (
                    <>
                      {hasOdds && sep}
                      {tipRow('Flip Risk', `${flip.toFixed(1)}%`, COLORS.amber, true)}
                    </>
                  )}
                </div>
              );
            }}
          />
          {tradeLines.map(({ key, color }) => (
            <Line
              key={key}
              dataKey={key}
              stroke={color}
              strokeWidth={1.5}
              strokeOpacity={0.35}
              dot={{ r: 2, fill: color, stroke: 'none', fillOpacity: 0.4 }}
              connectNulls
              isAnimationActive={false}
            />
          ))}
          {avgWon && (
            <Line
              key="avgWon"
              dataKey="avgWon"
              stroke={COLORS.green}
              strokeWidth={3}
              dot={false}
              connectNulls
              isAnimationActive={false}
              type="monotone"
            />
          )}
          {avgLost && (
            <Line
              key="avgLost"
              dataKey="avgLost"
              stroke={COLORS.red}
              strokeWidth={3}
              dot={false}
              connectNulls
              isAnimationActive={false}
              type="monotone"
            />
          )}
          {flipRisk.length > 0 && (
            <Line
              key="flipRisk"
              dataKey="flipRisk"
              stroke={COLORS.amber}
              strokeWidth={2.5}
              strokeDasharray="6 3"
              dot={false}
              connectNulls
              isAnimationActive={false}
              type="monotone"
            />
          )}
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
