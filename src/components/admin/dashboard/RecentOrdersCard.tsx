"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronRight, Package, Search } from "lucide-react";
import StatusPill from "../StatusPill";
import { initialsOf } from "../adminNav";
import { inr, orderRef, orderStatusMeta, relativeTime } from "../format";
import type { DashboardData } from "@/lib/admin/dashboardData";
import s from "./Dashboard.module.css";

type Order = DashboardData["recentOrders"][number];

const FILTERS: { key: string; label: string; statuses: string[] | null }[] = [
  { key: "all", label: "All", statuses: null },
  { key: "review", label: "To review", statuses: ["PENDING"] },
  { key: "production", label: "In production", statuses: ["CONFIRMED", "PROCESSING", "IN_PRODUCTION", "QUALITY_CHECK"] },
  { key: "shipping", label: "Shipping", statuses: ["READY_TO_SHIP", "DISPATCHED", "SHIPPED"] },
  { key: "delivered", label: "Delivered", statuses: ["DELIVERED"] },
];

/** Soft, stable avatar tints from the brand palette, picked by name. */
const AVATAR_TINTS = ["#e6ede8", "#f6ebe4", "#efe7d2", "#e5edf7", "#ece8f3", "#efeee8"];
function tintFor(key: string) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return AVATAR_TINTS[h % AVATAR_TINTS.length];
}

export default function RecentOrdersCard({ orders, nowIso }: { orders: Order[]; nowIso: string }) {
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");

  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f.key, f.statuses ? orders.filter((o) => f.statuses!.includes(o.status)).length : orders.length])),
    [orders]
  );

  const visible = useMemo(() => {
    const f = FILTERS.find((x) => x.key === filter)!;
    const q = query.trim().toLowerCase();
    return orders
      .filter((o) => !f.statuses || f.statuses.includes(o.status))
      .filter((o) => {
        if (!q) return true;
        const hay = [orderRef(o), o.user?.name, o.user?.email, o.user?.companyName, ...o.items.map((i) => i.product?.name)]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 8);
  }, [orders, filter, query]);

  return (
    <section className={s.card} aria-labelledby="orders-title">
      <div className={s.cardHead}>
        <div>
          <h2 id="orders-title" className={s.cardTitle}>Recent orders</h2>
          <p className={s.cardSub}>The latest {orders.length} orders across every stage</p>
        </div>
        <Link href="/admin/orders" className={s.textLink}>
          View all <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>

      <div className={s.ordersTools}>
        <div className={s.filterScroll}>
          <div className={s.segmented} role="group" aria-label="Filter by stage">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                className={`${s.segBtn} ${filter === f.key ? s.segOn : ""}`}
                aria-pressed={filter === f.key}
                onClick={() => setFilter(f.key)}
              >
                {f.label}
                {f.key !== "all" && counts[f.key] > 0 ? ` · ${counts[f.key]}` : ""}
              </button>
            ))}
          </div>
        </div>
        <label className={s.searchBox}>
          <Search size={14} aria-hidden="true" />
          <input
            className={s.searchInput}
            placeholder="Search orders, customers, products"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search recent orders"
          />
        </label>
      </div>

      {visible.length === 0 ? (
        <div className={s.emptyBlock}>
          <Package size={26} aria-hidden="true" />
          {query ? `No recent orders match “${query}”.` : "No recent orders in this stage."}
        </div>
      ) : (
        <>
          <div className={s.ordersHeadRow} aria-hidden="true">
            <span>Order</span>
            <span>Customer</span>
            <span>Items</span>
            <span className={s.alignRight}>Total</span>
            <span>Status</span>
            <span />
          </div>
          <ul className={s.ordersList}>
            {visible.map((o) => {
              const status = orderStatusMeta(o.status);
              const name = o.user?.companyName || o.user?.name || "Customer";
              const units = o.items.reduce((a, i) => a + (i.quantity || 0), 0);
              const first = o.items[0]?.product?.name ?? "Custom item";
              const more = o.items.length - 1;
              return (
                <li key={o.id}>
                  <Link href={`/admin/orders/${o.id}`} className={s.orderRow}>
                    <span className={s.refCell}>
                      <span className={s.ref}>{orderRef(o)}</span>
                      <span className={s.muted}>{relativeTime(o.createdAt, nowIso)}</span>
                    </span>
                    <span className={s.customerCell}>
                      <span className={s.avatar} style={{ background: tintFor(name) }} aria-hidden="true">
                        {initialsOf(name, "?")}
                      </span>
                      <span className={s.ellipsisCol}>
                        <span className={s.strong}>{name}</span>
                        <span className={`${s.muted} ${s.ellipsis}`}>
                          {o.user?.companyName && o.user?.name ? o.user.name : o.user?.email ?? ""}
                        </span>
                      </span>
                    </span>
                    <span className={s.ellipsisCol}>
                      <span className={`${s.ellipsis}`} style={{ fontSize: "0.85rem", color: "var(--a-ink-2)" }}>
                        {first}
                        {more > 0 ? ` +${more}` : ""}
                      </span>
                      <span className={s.muted}>{units.toLocaleString("en-IN")} pcs</span>
                    </span>
                    <span className={`${s.alignRight} ${s.ellipsisCol}`} style={{ alignItems: "flex-end" }}>
                      <span className={s.amount}>{inr(o.totalAmount)}</span>
                      {o.isSplitPayment && o.remainingAmount > 0 && (
                        <span className={s.muted}>{inr(o.remainingAmount)} due</span>
                      )}
                    </span>
                    <span>
                      <StatusPill tone={status.tone}>{status.label}</StatusPill>
                    </span>
                    <ChevronRight size={16} className={s.chev} aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
