"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import { ArrowUpRight, LayoutDashboard, LogOut, MoreHorizontal, Package, Shirt, ClipboardList, X } from "lucide-react";
import { ADMIN_NAV_ITEMS, type AdminNavCounts, isNavItemActive } from "./adminNav";
import styles from "./AdminMobileNav.module.css";

const PRIMARY = [
  { href: "/admin", label: "Home", icon: LayoutDashboard },
  { href: "/admin/orders", label: "Orders", icon: Package, badgeKey: "pendingOrders" as const },
  { href: "/admin/products", label: "Products", icon: Shirt },
  { href: "/admin/leads", label: "Leads", icon: ClipboardList },
];

const MORE_ITEMS = ADMIN_NAV_ITEMS.filter((i) => !PRIMARY.some((p) => p.href === i.href));

export default function AdminMobileNav({ counts }: { counts: AdminNavCounts }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  const moreActive = MORE_ITEMS.some((i) => isNavItemActive(i.href, pathname));
  const moreBadge = MORE_ITEMS.reduce((a, i) => a + (i.badgeKey ? counts[i.badgeKey] : 0), 0);

  return (
    <>
      <nav className={styles.bar} aria-label="Admin">
        {PRIMARY.map((item) => {
          const active = !open && isNavItemActive(item.href, pathname);
          const badge = item.badgeKey ? counts[item.badgeKey] : 0;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`${styles.tab} ${active ? styles.tabActive : ""}`}
              aria-current={active ? "page" : undefined}
            >
              <span className={styles.iconWrap}>
                <Icon size={20} strokeWidth={active ? 2.2 : 1.8} aria-hidden="true" />
                {badge > 0 && <span className={styles.dot} aria-label={`${badge} need attention`} />}
              </span>
              <span className={styles.tabLabel}>{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          className={`${styles.tab} ${open || moreActive ? styles.tabActive : ""}`}
          aria-expanded={open}
          aria-controls="admin-more-sheet"
          onClick={() => setOpen((v) => !v)}
        >
          <span className={styles.iconWrap}>
            <MoreHorizontal size={20} strokeWidth={open || moreActive ? 2.2 : 1.8} aria-hidden="true" />
            {moreBadge > 0 && <span className={styles.dot} aria-hidden="true" />}
          </span>
          <span className={styles.tabLabel}>More</span>
        </button>
      </nav>

      <div className={`${styles.overlay} ${open ? styles.overlayOpen : ""}`} onClick={close} aria-hidden="true" />

      <div
        id="admin-more-sheet"
        className={`${styles.sheet} ${open ? styles.sheetOpen : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label="More pages"
        aria-hidden={!open}
      >
        <div className={styles.handle} aria-hidden="true" />
        <div className={styles.sheetHead}>
          <h2 className={styles.sheetTitle}>More</h2>
          <button type="button" className={styles.close} onClick={close} aria-label="Close" tabIndex={open ? 0 : -1}>
            <X size={18} />
          </button>
        </div>

        <ul className={styles.list}>
          {MORE_ITEMS.map((item) => {
            const active = isNavItemActive(item.href, pathname);
            const badge = item.badgeKey ? counts[item.badgeKey] : 0;
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className={`${styles.row} ${active ? styles.rowActive : ""}`}
                  onClick={close}
                  tabIndex={open ? 0 : -1}
                >
                  <span className={styles.rowIcon}>
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <span className={styles.rowText}>
                    <span className={styles.rowLabel}>{item.label}</span>
                    <span className={styles.rowDesc}>{item.desc}</span>
                  </span>
                  {badge > 0 && <span className={styles.badge}>{badge}</span>}
                </Link>
              </li>
            );
          })}
        </ul>

        <div className={styles.footer}>
          <Link href="/" className={styles.footerBtn} onClick={close} tabIndex={open ? 0 : -1}>
            View store <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
          <button
            type="button"
            className={`${styles.footerBtn} ${styles.signOut}`}
            onClick={() => signOut({ callbackUrl: "/" })}
            tabIndex={open ? 0 : -1}
          >
            <LogOut size={15} aria-hidden="true" /> Sign out
          </button>
        </div>
      </div>
    </>
  );
}
