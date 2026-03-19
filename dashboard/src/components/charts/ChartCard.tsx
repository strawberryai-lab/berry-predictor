interface ChartCardProps {
  title: string;
  children: React.ReactNode;
  fullWidth?: boolean;
}

export default function ChartCard({ title, children, fullWidth }: ChartCardProps) {
  return (
    <div
      className="card p-5"
      style={fullWidth ? { gridColumn: '1 / -1' } : undefined}
    >
      <div className="section-label mb-4">{title}</div>
      {children}
    </div>
  );
}
