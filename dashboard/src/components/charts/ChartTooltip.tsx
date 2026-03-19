import { COLORS } from './chartColors';

interface ChartTooltipProps {
  active?: boolean;
  payload?: Array<{ name: string; value: number; color?: string }>;
  label?: string | number;
  formatter?: (payload: Array<{ name: string; value: number; color?: string }>, label: string | number | undefined) => React.ReactNode;
}

export default function ChartTooltip({ active, payload, label, formatter }: ChartTooltipProps) {
  if (!active || !payload?.length) return null;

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
      }}
    >
      {formatter ? (
        formatter(payload, label)
      ) : (
        <>
          {label !== undefined && (
            <div style={{ color: COLORS.muted, marginBottom: 4 }}>{label}</div>
          )}
          {payload.map((p, i) => (
            <div key={i} style={{ color: p.color || '#fafafa' }}>
              {p.name}: {typeof p.value === 'number' ? p.value.toFixed(2) : p.value}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
