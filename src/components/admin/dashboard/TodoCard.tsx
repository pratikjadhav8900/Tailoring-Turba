import Link from "next/link";
import { Calendar, Check, ChevronRight, Layers, Mail, Package, Plus, Scissors, Users } from "lucide-react";
import { inr, orderRef, shortDate } from "../format";
import type { DashboardData } from "@/lib/admin/dashboardData";
import s from "./Dashboard.module.css";

type Props = Pick<DashboardData, "pendingOrders" | "newInquiries" | "requestedBookings" | "totals">;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default function TodoCard({ pendingOrders, newInquiries, requestedBookings, totals }: Props) {
  const tasks: { key: string; icon: typeof Package; tone: string; title: string; sub: string; href: string }[] = [];

  if (totals.pendingOrders > 0) {
    const o = pendingOrders[0];
    const who = o?.user?.companyName || o?.user?.name || o?.user?.email || "a customer";
    tasks.push({
      key: "orders",
      icon: Package,
      tone: s.toneWarn,
      title: plural(totals.pendingOrders, "order to review", "orders to review"),
      sub: o ? `Latest: ${orderRef(o)} from ${who} · ${inr(o.totalAmount)}` : "Confirm before production starts",
      href: totals.pendingOrders === 1 && o ? `/admin/orders/${o.id}` : "/admin/orders",
    });
  }

  if (totals.newInquiries > 0) {
    const q = newInquiries[0];
    tasks.push({
      key: "inquiries",
      icon: Mail,
      tone: s.toneClay,
      title: plural(totals.newInquiries, "inquiry to quote", "inquiries to quote"),
      sub: q ? `${q.companyName || q.name} · ${q.quantity.toLocaleString("en-IN")} pcs` : "Bulk quote requests",
      href: "/admin/inquiries",
    });
  }

  if (totals.requestedBookings > 0) {
    const b = requestedBookings[0];
    tasks.push({
      key: "bookings",
      icon: Calendar,
      tone: s.toneInfo,
      title: plural(totals.requestedBookings, "booking to confirm", "bookings to confirm"),
      sub: b ? `${b.guestName || b.user?.name || "Guest"} · ${shortDate(b.date)}${b.timeSlot ? `, ${b.timeSlot}` : ""}` : "Showroom visits",
      href: "/admin/bookings",
    });
  }

  const urgent = tasks.length;

  if (totals.inProduction > 0) {
    tasks.push({
      key: "production",
      icon: Scissors,
      tone: s.toneAccent,
      title: plural(totals.inProduction, "order in production", "orders in production"),
      sub: "Keep an eye on due dates",
      href: "/admin/orders",
    });
  }

  return (
    <section className={s.card} aria-labelledby="todo-title">
      <div className={s.cardHead}>
        <div>
          <h2 id="todo-title" className={s.cardTitle}>
            To do
            {urgent > 0 && <span className={s.countChip}>{urgent}</span>}
          </h2>
          <p className={s.cardSub}>What needs you next</p>
        </div>
      </div>

      {urgent === 0 && (
        <div className={s.caughtUp}>
          <span className={s.caughtUpIcon}>
            <Check size={22} strokeWidth={2.4} />
          </span>
          <span className={s.caughtUpTitle}>You&apos;re all caught up</span>
          <p className={s.caughtUpSub}>No orders, inquiries or bookings are waiting on you.</p>
        </div>
      )}

      {tasks.length > 0 && (
        <ul className={s.todoList}>
          {tasks.map((t) => {
            const Icon = t.icon;
            return (
              <li key={t.key}>
                <Link href={t.href} className={s.todoItem}>
                  <span className={`${s.todoIcon} ${t.tone}`}>
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <span className={s.todoText}>
                    <span className={s.todoTitle}>{t.title}</span>
                    <span className={s.todoSub} style={{ display: "block" }}>{t.sub}</span>
                  </span>
                  <ChevronRight size={16} className={s.chev} aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <div className={s.divider} />

      <div className={s.quickGrid}>
        <Link href="/admin/products" className={s.quickLink}>
          <Plus size={15} aria-hidden="true" /> Add product
        </Link>
        <Link href="/admin/categories" className={s.quickLink}>
          <Layers size={15} aria-hidden="true" /> Categories
        </Link>
        <Link href="/admin/users" className={s.quickLink}>
          <Users size={15} aria-hidden="true" /> Customers
        </Link>
        <Link href="/admin/leads" className={s.quickLink}>
          <Mail size={15} aria-hidden="true" /> Leads
        </Link>
      </div>
    </section>
  );
}
