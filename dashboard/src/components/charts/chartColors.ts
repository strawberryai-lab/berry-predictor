// Shared color constants matching CSS custom properties
export const COLORS = {
  green: '#22c55e',
  greenDim: 'rgba(34, 197, 94, 0.15)',
  red: '#ef4444',
  redDim: 'rgba(239, 68, 68, 0.15)',
  amber: '#fbbf24',
  amberDim: 'rgba(251, 191, 36, 0.15)',
  teal: '#32a287',
  purple: '#a78bfa',
  muted: '#525252',
  textSecondary: '#a3a3a3',
  bgCard: '#141414',
  bgSurface: '#262626',
  border: 'rgba(163, 163, 163, 0.12)',
  gridStroke: 'rgba(163, 163, 163, 0.08)',
} as const;

export const AXIS_STYLE = {
  fontSize: 13,
  fontFamily: "'Geist Mono', 'SF Mono', monospace",
  fill: '#525252',
} as const;

export const GRID_PROPS = {
  strokeDasharray: '3 3',
  stroke: COLORS.gridStroke,
} as const;
