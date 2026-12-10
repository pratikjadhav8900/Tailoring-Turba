export const dynamic = "force-dynamic";

import { auth } from "@/lib/auth";
import { loadDashboardData } from "@/lib/admin/dashboardData";
import DashboardHeader from "@/components/admin/dashboard/DashboardHeader";
import PerformanceCard from "@/components/admin/dashboard/PerformanceCard";
import TodoCard from "@/components/admin/dashboard/TodoCard";
import RecentOrdersCard from "@/components/admin/dashboard/RecentOrdersCard";
import PipelineCard from "@/components/admin/dashboard/PipelineCard";
import { CategoriesCard, RecentProductsCard } from "@/components/admin/dashboard/CatalogueCards";
import s from "@/components/admin/dashboard/Dashboard.module.css";

function greetingFor(now: Date): string {
  const hour = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(now));
  if (hour < 5) return "Working late";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default async function AdminDashboard() {
  const [session, data] = await Promise.all([auth(), loadDashboardData()]);

  const now = new Date(data.nowIso);
  const firstName = session?.user?.name?.trim().split(/\s+/)[0] ?? null;
  const dateLabel = now.toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Kolkata",
  });
  const { totals } = data;
  const attention = totals.pendingOrders + totals.newInquiries + totals.requestedBookings;

  return (
    <div className={s.page}>
      <DashboardHeader greeting={greetingFor(now)} firstName={firstName} dateLabel={dateLabel} attentionCount={attention} />

      <div className={s.gridTop}>
        <PerformanceCard series={data.series} allTime={data.allTime} />
        <TodoCard
          pendingOrders={data.pendingOrders}
          newInquiries={data.newInquiries}
          requestedBookings={data.requestedBookings}
          totals={totals}
        />
      </div>

      <div className={s.gridMid}>
        <RecentOrdersCard orders={data.recentOrders} nowIso={data.nowIso} />
        <PipelineCard stages={data.pipeline} />
      </div>

      <div className={s.gridBottom}>
        <RecentProductsCard products={data.recentProducts} activeCount={totals.products} />
        <CategoriesCard categories={data.categories} totals={totals} />
      </div>
    </div>
  );
}
