import Link from "next/link";
import { ArrowRight, Shirt } from "lucide-react";
import StatusPill from "../StatusPill";
import { inr } from "../format";
import type { DashboardData } from "@/lib/admin/dashboardData";
import s from "./Dashboard.module.css";

export function RecentProductsCard({ products, activeCount }: { products: DashboardData["recentProducts"]; activeCount: number }) {
  return (
    <section className={s.card} aria-labelledby="products-title">
      <div className={s.cardHead}>
        <div>
          <h2 id="products-title" className={s.cardTitle}>Recently updated products</h2>
          <p className={s.cardSub}>{activeCount.toLocaleString("en-IN")} products live in the catalogue</p>
        </div>
        <Link href="/admin/products" className={s.textLink}>
          Manage <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>

      {products.length === 0 ? (
        <div className={s.emptyBlock}>
          <Shirt size={26} aria-hidden="true" />
          No products yet.
          <Link href="/admin/products" className={s.btnPrimary}>Add your first product</Link>
        </div>
      ) : (
        <div className={s.productGrid}>
          {products.map((p) => (
            <Link key={p.id} href="/admin/products" className={s.productTile}>
              <span className={s.productMedia}>
                {!p.isActive && (
                  <span className={s.productFlag}>
                    <StatusPill tone="neutral">Hidden</StatusPill>
                  </span>
                )}
                {p.images[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.images[0]} alt="" loading="lazy" />
                ) : (
                  <Shirt size={28} aria-hidden="true" />
                )}
              </span>
              <span>
                <span className={s.productName}>{p.name}</span>
                <span className={s.productMeta}>
                  <span className={`${s.muted} ${s.ellipsis}`}>
                    {p.category?.name ?? "Uncategorised"} · MOQ {p.minOrderQuantity}
                  </span>
                  <span className={s.price}>{inr(p.basePrice)}</span>
                </span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

interface CategoriesCardProps {
  categories: DashboardData["categories"];
  totals: DashboardData["totals"];
}

export function CategoriesCard({ categories, totals }: CategoriesCardProps) {
  const max = Math.max(1, ...categories.map((c) => c.count));
  return (
    <section className={s.card} aria-labelledby="cats-title">
      <div className={s.cardHead}>
        <div>
          <h2 id="cats-title" className={s.cardTitle}>Top categories</h2>
          <p className={s.cardSub}>By number of products</p>
        </div>
        <Link href="/admin/categories" className={s.textLink}>
          Manage <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>

      {categories.length === 0 ? (
        <div className={s.emptyBlock}>No categories yet.</div>
      ) : (
        <ul className={s.catList}>
          {categories.map((c) => (
            <li key={c.id}>
              <div className={s.catTop}>
                <span className={s.catName}>{c.name}</span>
                <span className={s.catCount}>{c.count}</span>
              </div>
              <div className={s.catTrack}>
                <div className={s.catFill} style={{ width: c.count ? `${Math.max(3, (c.count / max) * 100)}%` : 0 }} />
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className={s.statPair}>
        <Link href="/admin/users" className={s.statMini} style={{ textDecoration: "none", color: "inherit" }}>
          <div className={s.muted}>Customers</div>
          <div className={s.statMiniValue}>{totals.customers.toLocaleString("en-IN")}</div>
        </Link>
        <Link href="/admin/products" className={s.statMini} style={{ textDecoration: "none", color: "inherit" }}>
          <div className={s.muted}>Live products</div>
          <div className={s.statMiniValue}>{totals.products.toLocaleString("en-IN")}</div>
        </Link>
      </div>
    </section>
  );
}
