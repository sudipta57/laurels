import { useEffect, useRef, useState } from "react";

export interface Series {
  name: string;
  /** A chart colour (checked against the card surface); text never wears it. */
  color: string;
  values: number[];
}

const HEIGHT = 190;
const PAD = { top: 12, right: 14, bottom: 26, left: 40 };

/** "2026-12-21" → "21 Dec". */
export function shortDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** A round top for the y-axis, close above the highest value, whose middle tick is a whole number. */
export function niceMax(max: number): number {
  if (max <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 3, 4, 5, 6, 8, 10]) {
    const top = m * step;
    if (top >= max && top % 2 === 0) return top;
  }
  return 10 * step;
}

/**
 * Daily lines on one axis, with a crosshair and a tooltip listing every series for the
 * day under the pointer (or chosen with the arrow keys), and the same numbers as a table.
 */
export function LineChart({ days, series, label, partialLast = false }: { days: string[]; series: Series[]; label: string; partialLast?: boolean }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [at, setAt] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(240, Math.floor(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values)));
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (days.length < 2 ? plotW / 2 : (i / (days.length - 1)) * plotW);
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;
  const ticks = [0, max / 2, max];
  const xLabels = [0, Math.floor((days.length - 1) / 2), days.length - 1];

  const pick = (clientX: number) => {
    const box = wrap.current?.getBoundingClientRect();
    if (!box || !days.length) return;
    const rel = (clientX - box.left - PAD.left) / plotW;
    setAt(Math.max(0, Math.min(days.length - 1, Math.round(rel * (days.length - 1)))));
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    setAt((i) => Math.max(0, Math.min(days.length - 1, (i ?? days.length - 1) + (e.key === "ArrowLeft" ? -1 : 1))));
  };

  return (
    <div className="chart">
      {series.length > 1 && (
        <ul className="legend" aria-hidden="true">
          {series.map((s) => (
            <li key={s.name}>
              <span className="line-key" style={{ background: s.color }} />
              {s.name}
            </li>
          ))}
        </ul>
      )}
      <div
        ref={wrap}
        className="chart-plot"
        tabIndex={0}
        role="img"
        aria-label={`${label}. Use the arrow keys to read each day, or open the table below.`}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerLeave={() => setAt(null)}
        onFocus={() => setAt((i) => i ?? days.length - 1)}
        onBlur={() => setAt(null)}
        onKeyDown={onKey}
      >
        <svg width={width} height={HEIGHT} aria-hidden="true">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className="grid" />
              <text x={PAD.left - 8} y={y(t)} className="tick" textAnchor="end" dominantBaseline="middle">
                {t.toLocaleString()}
              </text>
            </g>
          ))}
          {xLabels.map((i, n) => (
            <text key={n} x={x(i)} y={HEIGHT - 6} className="tick" textAnchor={n === 0 ? "start" : n === 2 ? "end" : "middle"}>
              {days[i] ? shortDay(days[i]!) : ""}
            </text>
          ))}
          {at !== null && <line x1={x(at)} x2={x(at)} y1={PAD.top} y2={PAD.top + plotH} className="crosshair" />}
          {series.map((s) => (
            <g key={s.name}>
              {series.length === 1 && (
                <path d={`M${x(0)},${y(0)} ${s.values.map((v, i) => `L${x(i)},${y(v)}`).join(" ")} L${x(s.values.length - 1)},${y(0)}Z`} fill={s.color} opacity={0.1} />
              )}
              {/* Today isn't over: its stretch is dashed so a low count doesn't read as a drop. */}
              <polyline
                points={(partialLast ? s.values.slice(0, -1) : s.values).map((v, i) => `${x(i)},${y(v)}`).join(" ")}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {partialLast && s.values.length > 1 && (
                <line
                  x1={x(s.values.length - 2)}
                  y1={y(s.values[s.values.length - 2]!)}
                  x2={x(s.values.length - 1)}
                  y2={y(s.values[s.values.length - 1]!)}
                  stroke={s.color}
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  strokeLinecap="round"
                />
              )}
              {at !== null && <circle cx={x(at)} cy={y(s.values[at] ?? 0)} r={4.5} fill={s.color} className="dot" />}
            </g>
          ))}
        </svg>
        {at !== null && (
          <div className="tip" style={{ left: Math.min(Math.max(x(at), 80), width - 80) }}>
            <span className="tip-day">
              {shortDay(days[at]!)}
              {partialLast && at === days.length - 1 ? " · today, so far" : ""}
            </span>
            {series.map((s) => (
              <span key={s.name} className="tip-row">
                <span className="line-key" style={{ background: s.color }} />
                <strong>{(s.values[at] ?? 0).toLocaleString()}</strong> <span className="muted">{s.name}</span>
              </span>
            ))}
          </div>
        )}
      </div>
      <details className="chart-table">
        <summary className="small">Show as a table</summary>
        <table className="table numbers-table">
          <thead>
            <tr>
              <th>Day</th>
              {series.map((s) => (
                <th key={s.name}>{s.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...days.keys()].reverse().map((i) => (
              <tr key={days[i]}>
                <td>
                  {shortDay(days[i]!)}
                  {partialLast && i === days.length - 1 ? " (so far)" : ""}
                </td>
                {series.map((s) => (
                  <td key={s.name}>{(s.values[i] ?? 0).toLocaleString()}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
