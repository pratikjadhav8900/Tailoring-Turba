import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import AdminSidebar from "@/components/admin/AdminSidebar";
import AdminMobileNav from "@/components/admin/AdminMobileNav";
import AdminCommandPalette from "@/components/admin/AdminCommandPalette";
import type { AdminNavCounts } from "@/components/admin/adminNav";
import { Inter } from "next/font/google";
import styles from "./layout.module.css";

// Admin typeface: Inter, self-hosted by next/font (no third-party font request, CSP-safe).
const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-admin" });

async function loadNavCounts(): Promise<AdminNavCounts> {
  try {
    const [pendingOrders, newInquiries, requestedBookings] = await Promise.all([
      prisma.order.count({ where: { status: "PENDING" } }),
      prisma.inquiry.count({ where: { status: "NEW" } }),
      prisma.booking.count({ where: { status: "REQUESTED" } }),
    ]);
    return { pendingOrders, newInquiries, requestedBookings };
  } catch {
    // Badges are a nicety — never block the admin shell on them.
    return { pendingOrders: 0, newInquiries: 0, requestedBookings: 0 };
  }
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const role = (session?.user as { role?: string })?.role;

  if (!session || (role !== "ADMIN" && role !== "SUPER_ADMIN")) {
    redirect("/login");
  }

  const counts = await loadNavCounts();
  const user = {
    name: session.user?.name ?? null,
    email: session.user?.email ?? null,
    image: session.user?.image ?? null,
    role: role!,
  };

  return (
    <div className={`${inter.variable} ${styles.shell}`}>
      <AdminSidebar user={user} counts={counts} />
      <main className={styles.main}>
        <div className={styles.mainInner}>{children}</div>
      </main>
      <AdminMobileNav counts={counts} />
      <AdminCommandPalette />
    </div>
  );
}
