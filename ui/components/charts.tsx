import type { Slice } from "@/lib/mock/overview";

// Custom SVG charts (G3: zero new dependencies). Each chart has a text alternative
// and a legend with the values, so the data is readable without colour or sight.

const COLORS = ["#142B4A", "#2563EB", "#14B8A6", "#64748B", "#D97706", "#7C3AED"];
const color = (i: number) => COLORS[i % COLORS.length] ?? "#64748B";
const fmt = (n: number) => n.toLocaleString("en-US");

/** How a value is written in labels and legends. The default writes whole numbers; pass one for hours or percentages. */
export type ValueFormat = (n: number) => string;

function Legend({ data, format = fmt }: { data: Slice[]; format?: ValueFormat }) {
  return (
    <ul className="legend">
      {data.map((d, i) => (
        <li key={d.label}>
          <span className="swatch" style={{ background: color(i) }} aria-hidden="true" />
          {d.label}: <strong>{format(d.value)}</strong>
        </li>
      ))}
    </ul>
  );
}

export function DonutChart({ data, label, format = fmt }: { data: Slice[]; label: string; format?: ValueFormat }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const r = 15.915; // circumference = 100
  let offset = 25; // start at 12 o'clock
  return (
    <div className="chart-row">
      <svg viewBox="0 0 42 42" className="donut" role="img" aria-label={`${label}. Total ${format(total)}.`}>
        <title>{label}</title>
        <circle cx="21" cy="21" r={r} fill="none" stroke="#E2E8F0" strokeWidth="6" />
        {data.map((d, i) => {
          const pct = total === 0 ? 0 : (d.value / total) * 100;
          const el = (
            <circle
              key={d.label}
              cx="21"
              cy="21"
              r={r}
              fill="none"
              strokeWidth="6"
              style={{ stroke: color(i) }}
              strokeDasharray={`${pct} ${100 - pct}`}
              strokeDashoffset={offset}
            />
          );
          offset -= pct;
          return el;
        })}
        <text x="21" y="21.5" textAnchor="middle" className="donut-total" style={format(total).length > 5 ? { fontSize: `${Math.max(3.5, 30 / format(total).length)}px` } : undefined}>
          {format(total)}
        </text>
      </svg>
      <Legend data={data} format={format} />
    </div>
  );
}

/**
 * Horizontal bars. `labelWidth` is the room for the labels in the 320-wide drawing (default 64, as before).
 * A label too long for that room is cut with an ellipsis; the full text stays in the tooltip and the text alternative.
 */
export function BarChart({
  data,
  label,
  labelWidth = 64,
  format = fmt,
}: {
  data: Slice[];
  label: string;
  labelWidth?: number;
  format?: ValueFormat;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const rowH = 28;
  const h = data.length * rowH + 4;
  const barMax = 320 - labelWidth - 56;
  const maxChars = Math.max(4, Math.floor(labelWidth / 5.6));
  const short = (text: string) => (text.length > maxChars ? `${text.slice(0, maxChars - 1)}\u2026` : text);
  return (
    <div>
      <svg viewBox={`0 0 320 ${h}`} className="bars" role="img" aria-label={label}>
        <title>{label}</title>
        {data.map((d, i) => {
          const w = (d.value / max) * barMax;
          const y = i * rowH + 2;
          return (
            <g key={d.label}>
              <text x="0" y={y + 16} className="axis">
                <title>{d.label}</title>
                {short(d.label)}
              </text>
              <rect x={labelWidth} y={y + 3} width={w} height="16" rx="3" style={{ fill: color(1) }} />
              <text x={labelWidth + w + 6} y={y + 16} className="axis">
                {format(d.value)}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="sr-only">{data.map((d) => `${d.label}: ${format(d.value)}`).join(", ")}</p>
    </div>
  );
}

export function LineChart({ data, label }: { data: Slice[]; label: string }) {
  const W = 360;
  const H = 150;
  const pad = { l: 36, r: 8, t: 8, b: 22 };
  const max = Math.max(1, ...data.map((d) => d.value));
  const x = (i: number) => pad.l + (data.length <= 1 ? 0 : (i / (data.length - 1)) * (W - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - v / max) * (H - pad.t - pad.b);
  const points = data.map((d, i) => `${x(i)},${y(d.value)}`).join(" ");
  const ticks = [0, 0.5, 1].map((f) => Math.round(max * f));
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="line" role="img" aria-label={label}>
        <title>{label}</title>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#E2E8F0" />
            <text x={pad.l - 4} y={y(t) + 3} textAnchor="end" className="axis">
              {fmt(t)}
            </text>
          </g>
        ))}
        <polyline points={points} fill="none" strokeWidth="2" style={{ stroke: color(1) }} />
        {data.map((d, i) => (
          <circle key={d.label} cx={x(i)} cy={y(d.value)} r="2.5" style={{ fill: color(0) }} />
        ))}
        {data.map((d, i) =>
          i % 2 === 0 ? (
            <text key={d.label} x={x(i)} y={H - 6} textAnchor="middle" className="axis">
              {d.label}
            </text>
          ) : null,
        )}
      </svg>
      <p className="sr-only">
        {data.map((d) => `${d.label}: ${fmt(d.value)}`).join(", ")}
      </p>
    </div>
  );
}

export function StackedBar({ data, label, format = fmt }: { data: Slice[]; label: string; format?: ValueFormat }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  let x = 0;
  return (
    <div>
      <svg viewBox="0 0 100 10" preserveAspectRatio="none" className="stack" role="img" aria-label={`${label}. Total ${format(total)}.`}>
        <title>{label}</title>
        {data.map((d, i) => {
          const w = total === 0 ? 0 : (d.value / total) * 100;
          const el = <rect key={d.label} x={x} y="0" width={w} height="10" style={{ fill: color(i) }} />;
          x += w;
          return el;
        })}
      </svg>
      <Legend data={data} format={format} />
    </div>
  );
}
