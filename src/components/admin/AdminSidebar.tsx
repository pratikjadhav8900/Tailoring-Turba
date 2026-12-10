"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { ArrowUpRight, LogOut, Search } from "lucide-react";
import { ADMIN_NAV, type AdminNavCounts, initialsOf, isNavItemActive } from "./adminNav";
import { openAdminCommandPalette } from "./AdminCommandPalette";
import styles from "./AdminSidebar.module.css";

interface AdminSidebarProps {
  user: { name: string | null; email: string | null; image: string | null; role: string };
  counts: AdminNavCounts;
}

export default function AdminSidebar({ user, counts }: AdminSidebarProps) {
  const pathname = usePathname();
  const roleLabel = user.role === "SUPER_ADMIN" ? "Super admin" : "Admin";

  return (
    <aside className={styles.sidebar}>
      <Link href="/admin" className={styles.brand} aria-label="Tailoring Turba admin home">
        <span className={styles.monogram} aria-hidden="true">T</span>
        <span className={styles.brandText}>
          <span className={styles.brandName}>Tailoring Turba</span>
          <span className={styles.brandSub}>Admin</span>
        </span>
      </Link>

      <button type="button" className={styles.search} onClick={openAdminCommandPalette}>
        <Search size={15} strokeWidth={2} aria-hidden="true" />
        <span className={styles.searchText}>Search</span>
        <kbd className={styles.kbd}>Ctrl K</kbd>
      </button>

      <nav className={styles.nav} aria-label="Admin">
        {ADMIN_NAV.map((group, gi) => (
          <div key={group.label ?? gi} className={styles.group}>
            {group.label && <div className={styles.groupLabel}>{group.label}</div>}
            {group.items.map((item) => {
              const active = isNavItemActive(item.href, pathname);
              const badge = item.badgeKey ? counts[item.badgeKey] : 0;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`${styles.item} ${active ? styles.active : ""}`}
                  aria-current={active ? "page" : undefined}
                >
                  <Icon size={17} strokeWidth={active ? 2.2 : 1.8} className={styles.icon} aria-hidden="true" />
                  <span className={styles.label}>{item.label}</span>
                  {badge > 0 && (
                    <span className={styles.badge} aria-label={`${badge} need attention`}>
                      {badge > 99 ? "99+" : badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className={styles.footer}>
        <Link href="/" className={styles.storeLink}>
          <span>View store</span>
          <ArrowUpRight size={14} aria-hidden="true" />
        </Link>

        <div className={styles.user}>
          {user.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.image} alt="" className={styles.avatar} referrerPolicy="no-referrer" />
          ) : (
            <span className={styles.avatar} aria-hidden="true">{initialsOf(user.name || user.email)}</span>
          )}
          <span className={styles.userText}>
            <span className={styles.userName}>{user.name || user.email || "Admin"}</span>
            <span className={styles.userRole}>{roleLabel}</span>
          </span>
          <button
            type="button"
            className={styles.signOut}
            onClick={() => signOut({ callbackUrl: "/" })}
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut size={15} />
          </button>
        </div>
      </div>
    </aside>
  );
}
