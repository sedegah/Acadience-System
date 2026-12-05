import { useId, type CSSProperties } from "react";

export function BarChart({
  data,
  max = 100,
  height = 168,
}: {
  data: { label: string; value: number; meta?: string }[];
  max?: number;
  height?: number;
}) {
  return (
    <div>
      <div className="bar-chart" style={{ height }}>
        {data.map((point, index) => (
          <div className="bar-chart__col" key={`${point.label}-${index}`}>
            <div
              className="bar-chart__bar"
              data-value={`${Math.round(point.value)}%`}
              style={{ height: `${Math.max(2, (point.value / max) * 100)}%` }}
              title={`${point.label}: ${Math.round(point.value)}%${point.meta ? ` · ${point.meta}` : ""}`}
            />
          </div>
        ))}
      </div>
      <div className="bar-chart__labels">
        {data.map((point, index) => (
          <span key={`${point.label}-label-${index}`}>{point.label}</span>
        ))}
      </div>
    </div>
  );
}

export function Sparkline({
  data,
  height = 64,
}: {
  data: { label?: string; value: number }[];
  height?: number;
}) {
  const gradientId = useId().replace(/:/g, "");
  if (!data.length) return <div className="skeleton" style={{ height }} />;
  const width = 260;
  const pad = 5;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const max = Math.max(100, ...data.map((d) => d.value));
  const points = data.map((d, index) => {
    const x = pad + (index / Math.max(1, data.length - 1)) * innerW;
    const y = pad + (1 - d.value / max) * innerH;
    return { x, y, value: d.value };
  });
  const line = points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`).join(" ");
  const area = `${line} L${points[points.length - 1].x},${height - pad} L${points[0].x},${height - pad} Z`;
  return (
    <svg className="sparkline" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={`spark-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--orange)" stopOpacity=".55" />
          <stop offset="100%" stopColor="var(--orange)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path className="area" d={area} fill={`url(#spark-${gradientId})`} />
      <path className="line" d={line} />
      {points.map((point, index) => (
        <circle key={index} cx={point.x} cy={point.y} r={index === points.length - 1 ? 3.4 : 2} />
      ))}
    </svg>
  );
}

export function TrendChart({
  data,
  height = 214,
}: {
  data: { label: string; value: number; sessions?: number }[];
  height?: number;
}) {
  const gradientId = useId().replace(/:/g, "");
  if (!data.length) {
    return <div className="skeleton" style={{ height }} />;
  }
  const width = 640;
  const padLeft = 36;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 32;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;
  const points = data.map((d, index) => {
    const x = padLeft + (index / Math.max(1, data.length - 1)) * innerW;
    const y = padTop + (1 - Math.max(0, Math.min(100, d.value)) / 100) * innerH;
    return { x, y, ...d };
  });
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
  const area = `${line} L${points[points.length - 1].x},${height - padBottom} L${points[0].x},${height - padBottom} Z`;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      style={{ width: "100%", height: "auto", overflow: "visible" }}
      role="img"
      aria-label="Attendance trend"
    >
      <defs>
        <linearGradient id={`trend-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--orange)" stopOpacity=".32" />
          <stop offset="100%" stopColor="var(--orange)" stopOpacity=".015" />
        </linearGradient>
      </defs>
      {[0, 25, 50, 75, 100].map((tick) => {
        const y = padTop + (1 - tick / 100) * innerH;
        return (
          <g key={tick}>
            <line x1={padLeft} x2={width - padRight} y1={y} y2={y} className="trend-lines" />
            <text x={padLeft - 9} y={y + 3} textAnchor="end" fill="var(--muted-2)" fontSize="8.5" fontWeight="700">
              {tick}
            </text>
          </g>
        );
      })}
      <path d={area} fill={`url(#trend-${gradientId})`} />
      <path d={line} fill="none" stroke="var(--orange)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      {points.map((point, index) => (
        <g key={`${point.label}-${index}`}>
          <circle cx={point.x} cy={point.y} r="3.2" fill="var(--orange)" stroke="var(--panel)" strokeWidth="2" />
          <text
            x={point.x}
            y={height - 11}
            textAnchor="middle"
            fill="var(--muted-2)"
            fontSize="8"
            fontWeight="650"
          >
            {point.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function AttendanceRing({
  value,
  label = "Attendance",
  size = 96,
}: {
  value: number;
  label?: string;
  size?: number;
}) {
  return (
    <div
      className="ring"
      style={{ "--value": Math.max(0, Math.min(100, value)), width: size, height: size } as CSSProperties}
    >
      <div className="ring__text">
        <b>{Math.round(value)}%</b>
        <span>{label}</span>
      </div>
    </div>
  );
}

