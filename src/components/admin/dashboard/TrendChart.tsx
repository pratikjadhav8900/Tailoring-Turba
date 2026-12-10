"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import s from "./Dashboard.module.css";

export interface TrendPoint {
  date: string; // YYYY-MM-DD
  value: number;
}

interface TrendChartProps {
  current: TrendPoint[];
  previous: TrendPoint[];
  format: (v: number) => string;
  formatAxis: (v: number) => string;
  label: string;
  /** Integer-only axis (counts). */
  integer?: boolean;
}

const HEIGHT = 230;
const PAD = { top: 12, right: 8, bottom: 28, left: 52 };
const ACCENT = "#294238";
const PREV = "#b3b6ad";

function niceStep(raw: number, integer: boolean): number {
  if (raw <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / exp;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  const step = nice * exp;
  return integer ? Math.max(1, Math.ceil(step)) : step;
}

function dayLabel(date: string, withWeekday = false): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    ...(withWeekday ? { weekday: "short" } : {}),
    timeZone: "UTC",
  });
}

export default function TrendChart({ current, previous, format, formatAxis, label, integer = false }: TrendChartProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = current.length;
  const innerW = Math.max(0, width - PAD.left - PAD.right);
  const innerH = HEIGHT - PAD.top - PAD.bottom;

  const { ticks, yMax } = useMemo(() => {
    const max = Math.max(0, ...current.map((p) => p.value), ...previous.map((p) => p.value));
    const step = niceStep(max / 4 || (integer ? 1 : 1000), integer);
    const top = max > 0 ? Math.max(step, Math.ceil(max / step) * step) : step * 4;
    const t: number[] = [];
    for (let v = 0; v <= top + 1e-9; v += step) t.push(v);
    return { ticks: t, yMax: top };
  }, [current, previous, integer]);

  const x = (i: number) => PAD.left + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW);
  const y = (v: number) => PAD.top + innerH - (yMax ? (v / yMax) * innerH : 0);

  const linePath = (pts: TrendPoint[]) => pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join("");
  const curPath = linePath(current);
  const prevPath = linePath(previous);
  const areaPath = n ? `${curPath}L${x(n - 1).toFixed(1)},${y(0)}L${x(0).toFixed(1)},${y(0)}Z` : "";

  const xLabelIdx = useMemo(() => {
    if (n <= 1) return [0];
    const count = width < 480 ? 3 : 5;
    return Array.from({ length: count }, (_, k) => Math.round((k / (count - 1)) * (n - 1)));
  }, [n, width]);

  const allZero = current.every((p) => p.value === 0) && previous.every((p) => p.value === 0);

  const pickIndex = (clientX: number) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect || n === 0) return;
    const rel = clientX - rect.left - PAD.left;
    const i = Math.round((rel / innerW) * (n - 1));
    setHover(Math.min(n - 1, Math.max(0, i)));
  };

  const h = hover !== null ? Math.min(hover, n - 1) : null;
  const tipLeft = h !== null ? x(h) : 0;
  const tipOnLeft = h !== null && tipLeft > width - 200;

  return (
    <div ref={wrapRef} className={s.chartWrap}>
      {width > 0 && (
        <svg
          className={s.chartSvg}
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={`${label} by day. Use left and right arrow keys to read values.`}
          tabIndex={0}
          onPointerMove={(e) => pickIndex(e.clientX)}
          onPointerLeave={() => setHover(null)}
          onFocus={() => setHover(n - 1)}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") {
              e.preventDefault();
              setHover((v) => Math.max(0, (v ?? n - 1) - 1));
            } else if (e.key === "ArrowRight") {
              e.preventDefault();
              setHover((v) => Math.min(n - 1, (v ?? 0) + 1));
            }
          }}
        >
          <defs>
            <linearGradient id="tt-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={ACCENT} stopOpacity="0.14" />
              <stop offset="100%" stopColor={ACCENT} stopOpacity="0" />
            </linearGradient>
          </defs>

          {ticks.map((t) => (
            <g key={t}>
              <line className={s.gridLine} x1={PAD.left} x2={width - PAD.right} y1={Math.round(y(t)) + 0.5} y2={Math.round(y(t)) + 0.5} />
              <text className={s.axisText} x={PAD.left - 10} y={y(t)} dy="0.32em" textAnchor="end">
                {formatAxis(t)}
              </text>
            </g>
          ))}

          {xLabelIdx.map((i, k) => (
            <text
              key={i}
              className={s.axisText}
              x={x(i)}
              y={HEIGHT - 8}
              textAnchor={k === 0 ? "start" : k === xLabelIdx.length - 1 ? "end" : "middle"}
            >
              {current[i] ? dayLabel(current[i].date) : ""}
            </text>
          ))}

          <path d={prevPath} fill="none" stroke={PREV} strokeWidth={2} strokeDasharray="4 4" strokeLinecap="round" strokeLinejoin="round" />
          <path d={areaPath} fill="url(#tt-area)" />
          <path d={curPath} fill="none" stroke={ACCENT} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />

          {h !== null && current[h] && (
            <g pointerEvents="none">
              <line x1={x(h)} x2={x(h)} y1={PAD.top} y2={PAD.top + innerH} stroke="rgba(23,25,22,0.25)" strokeWidth={1} />
              {previous[h] && <circle cx={x(h)} cy={y(previous[h].value)} r={4} fill={PREV} stroke="#fff" strokeWidth={2} />}
              <circle cx={x(h)} cy={y(current[h].value)} r={5} fill={ACCENT} stroke="#fff" strokeWidth={2} />
            </g>
          )}

          {/* Generous transparent hit area so the pointer only needs to be near a date */}
          <rect x={PAD.left} y={0} width={innerW} height={HEIGHT} fill="transparent" />
        </svg>
      )}

      {allZero && width > 0 && (
        <div className={s.emptyNote}>
          <span>No activity in this period yet</span>
        </div>
      )}

      {h !== null && current[h] && (
        <div
          className={s.tooltip}
          style={tipOnLeft ? { right: width - tipLeft + 12 } : { left: tipLeft + 12 }}
          role="status"
          aria-live="polite"
        >
          <div className={s.ttRow}>
            <span className={s.ttKey} aria-hidden="true" />
            <span className={s.ttLabel}>{dayLabel(current[h].date, true)}</span>
            <span className={s.ttValue}>{format(current[h].value)}</span>
          </div>
          {previous[h] && (
            <div className={s.ttRow}>
              <span className={s.ttKeyPrev} aria-hidden="true" />
              <span className={s.ttLabel}>{dayLabel(previous[h].date, true)}</span>
              <span className={s.ttValue}>{format(previous[h].value)}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
