"use client";

import Link from "next/link";
import { Plus, Search, Package } from "lucide-react";
import { openAdminCommandPalette } from "../AdminCommandPalette";
import s from "./Dashboard.module.css";

interface DashboardHeaderProps {
  greeting: string;
  firstName: string | null;
  dateLabel: string;
  attentionCount: number;
}

export default function DashboardHeader({ greeting, firstName, dateLabel, attentionCount }: DashboardHeaderProps) {
  return (
    <header className={s.header}>
      <div>
        <p className={s.eyebrow}>{dateLabel}</p>
        <h1 className={s.greeting}>
          {greeting}
          {firstName ? `, ${firstName}` : ""}
        </h1>
        <p className={s.headerSub}>
          {attentionCount > 0 ? (
            <>
              You have <strong>{attentionCount} {attentionCount === 1 ? "thing" : "things"}</strong> waiting on you today.
            </>
          ) : (
            "You're all caught up. Here's how the store is doing."
          )}
        </p>
      </div>

      <div className={s.headerActions}>
        <button type="button" className={`${s.btnSecondary} ${s.mobileOnly}`} onClick={openAdminCommandPalette}>
          <Search size={15} aria-hidden="true" />
          Search
        </button>
        <Link href="/admin/orders" className={s.btnSecondary}>
          <Package size={15} aria-hidden="true" />
          Orders
        </Link>
        <Link href="/admin/products" className={s.btnPrimary}>
          <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
          Add product
        </Link>
      </div>
    </header>
  );
}
