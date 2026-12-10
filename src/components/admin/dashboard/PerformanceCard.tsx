"use client";

import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, LineChart, Table2 } from "lucide-react";
import TrendChart, { type TrendPoint } from "./TrendChart";
import { inr, inrCompact } from "../format";
import type { DailyPoint } from "@/lib/admin/dashboardData";
import s from "./Dashboard.module.css";

type MetricKey = "revenue" | "orders" | "customers";

const RANGES = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
];

const METRICS: { key: MetricKey; label: string; format: (v: number) => string; axis: (v: number) => string; integer: boolean }[] = [
  { key: "revenue", label: "Revenue", format: inr, axis: inrCompact, integer: false },
  { key: "orders", label: "Orders", format: (v) => v.toLocaleString("en-IN"), axis: (v) => v.toLocaleString("en-IN"), integer: true },
  { key: "customers", label: "New customers", format: (v) => v.toLocaleString("en-IN"), axis: (v) => v.toLocaleString("en-IN"), integer: true },
];

function Delta({ cur, prev }: { cur: number; prev: number }) {
  if (prev === 0) {
    return <span className={`${s.delta} ${s.deltaFlat}`}>{cur > 0 ? "New" : "—"}</span>;
  }
  const pct = ((cur - prev) / prev) * 100;
  const rounded = Math.abs(pct) >= 10 ? Math.round(Math.abs(pct)) : Math.round(Math.abs(pct) * 10) / 10;
  if (rounded === 0) return <span className={`${s.delta} ${s.deltaFlat}`}>0%</span>;
  const up = pct > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`${s.delta} ${up ? s.deltaUp : s.deltaDown}`}>
      <Icon size={13} strokeWidth={2.4} aria-hidden="true" />
      <span className="sr-only">{up ? "up" : "down"} </span>
      {rounded}%
    </span>
  );
}

interface PerformanceCardProps {
  series: DailyPoint[];
  allTime: { revenue: number; orders: number };
}

export default function PerformanceCard({ series, allTime }: PerformanceCardProps) {
  const [days, setDays] = useState(30);
  const [metric, setMetric] = useState<MetricKey>("revenue");
  const [asTable, setAsTable] = useState(false);

  const { cur, prev } = useMemo(
    () => ({ cur: series.slice(-days), prev: series.slice(-days * 2, -days) }),
    [series, days]
  );

  const sum = (pts: DailyPoint[], k: MetricKey) => pts.reduce((a, p) => a + p[k], 0);
  const totals = {
    revenue: [sum(cur, "revenue"), sum(prev, "revenue")],
    orders: [sum(cur, "orders"), sum(prev, "orders")],
    customers: [sum(cur, "customers"), sum(prev, "customers")],
  } as const;
  const aov = totals.orders[0] ? totals.revenue[0] / totals.orders[0] : 0;

  const active = METRICS.find((m) => m.key === metric)!;
  const curPts: TrendPoint[] = cur.map((p) => ({ date: p.date, value: p[metric] }));
  const prevPts: TrendPoint[] = prev.map((p) => ({ date: p.date, value: p[metric] }));

  return (
    <section className={s.card} aria-labelledby="perf-title">
      <div className={s.perfHead}>
        <div>
          <h2 id="perf-title" className={s.cardTitle}>Performance</h2>
          <p className={s.cardSub}>Confirmed orders only, compared with the previous {days} days</p>
        </div>
        <div className={s.headTools}>
          <div className={s.segmented} role="group" aria-label="Date range">
            {RANGES.map((r) => (
              <button
                key={r.days}
                type="button"
                className={`${s.segBtn} ${days === r.days ? s.segOn : ""}`}
                aria-pressed={days === r.days}
                onClick={() => setDays(r.days)}
              >
                {r.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={`${s.iconBtn} ${asTable ? s.iconBtnOn : ""}`}
            onClick={() => setAsTable((v) => !v)}
            aria-pressed={asTable}
            aria-label={asTable ? "Show chart" : "Show as table"}
            title={asTable ? "Show chart" : "Show as table"}
          >
            {asTable ? <LineChart size={16} /> : <Table2 size={16} />}
          </button>
        </div>
      </div>

      <div className={s.metricTabs} role="tablist" aria-label="Metric">
        {METRICS.map((m) => {
          const [c, p] = totals[m.key];
          return (
            <button
              key={m.key}
              type="button"
              role="tab"
              aria-selected={metric === m.key}
              className={`${s.metricTab} ${metric === m.key ? s.metricOn : ""}`}
              onClick={() => setMetric(m.key)}
            >
              <span className={s.metricLabel}>{m.label}</span>
              <span className={s.metricValue}>{m.format(c)}</span>
              <span className={s.metricFoot}>
                <Delta cur={c} prev={p} />
                <span>
                  {m.key === "revenue"
                    ? aov
                      ? `· ${inr(aov)} avg. order`
                      : "vs previous period"
                    : "vs previous period"}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {asTable ? (
        <div className={s.tableView}>
          <table className={s.dataTable}>
            <caption className="sr-only">{active.label} by day</caption>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">{active.label}</th>
                <th scope="col">Same day, previous period</th>
              </tr>
            </thead>
            <tbody>
              {curPts
                .map((p, i) => ({ p, q: prevPts[i] }))
                .reverse()
                .map(({ p, q }) => (
                  <tr key={p.date}>
                    <td>
                      {new Date(`${p.date}T00:00:00Z`).toLocaleDateString("en-IN", {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        timeZone: "UTC",
                      })}
                    </td>
                    <td>{active.format(p.value)}</td>
                    <td>{q ? active.format(q.value) : "—"}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ) : (
        <TrendChart
          current={curPts}
          previous={prevPts}
          format={active.format}
          formatAxis={active.axis}
          label={active.label}
          integer={active.integer}
        />
      )}

      <div className={s.legend}>
        <span className={s.legendItem}>
          <span className={s.keyLine} aria-hidden="true" />
          Last {days} days
        </span>
        <span className={s.legendItem}>
          <span className={s.keyLinePrev} aria-hidden="true" />
          Previous {days} days
        </span>
        <span className={s.allTime}>
          All-time: {inr(allTime.revenue)} from {allTime.orders} order{allTime.orders === 1 ? "" : "s"}
        </span>
      </div>
    </section>
  );
}
