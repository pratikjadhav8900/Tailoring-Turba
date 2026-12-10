import { prisma, withRetry } from "@/lib/prisma";
import type { OrderStatus } from "@prisma/client";

/** Orders that represent real, confirmed sales (not abandoned checkouts, cancellations or enquiries). */
const NON_SALE_STATUSES: OrderStatus[] = ["PENDING", "CANCELLED", "CATALOGUE_ENQUIRY"];

/** Days of history loaded for the trend chart: enough for a 90-day range plus its comparison period. */
export const SERIES_DAYS = 180;

const IST_OFFSET_MS = 330 * 60 * 1000;

/** Calendar day (YYYY-MM-DD) in India time, so buckets don't depend on the server's timezone. */
export function istDayKey(d: Date): string {
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export interface DailyPoint {
  date: string;
  revenue: number;
  orders: number;
  customers: number;
}

export interface PipelineStage {
  key: string;
  label: string;
  hint: string;
  count: number;
  href: string;
}

export async function loadDashboardData() {
  const now = new Date();
  const since = new Date(now.getTime() - SERIES_DAYS * 24 * 60 * 60 * 1000);

  const [
    orderStatusGroups,
    inquiryStatusGroups,
    requestedBookingsCount,
    customerCount,
    productCount,
    allTimeSales,
    pendingOrders,
    newInquiries,
    requestedBookings,
    recentOrders,
    recentProducts,
    categories,
    seriesOrders,
    seriesCustomers,
  ] = await withRetry(() =>
    Promise.all([
      prisma.order.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.inquiry.groupBy({ by: ["status"], _count: { _all: true } }),
      prisma.booking.count({ where: { status: "REQUESTED" } }),
      prisma.user.count({ where: { role: "USER" } }),
      prisma.product.count({ where: { isActive: true } }),
      prisma.order.aggregate({
        _sum: { totalAmount: true },
        _count: { _all: true },
        where: { status: { notIn: NON_SALE_STATUSES } },
      }),
      prisma.order.findMany({
        where: { status: "PENDING" },
        take: 3,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          orderNumber: true,
          totalAmount: true,
          createdAt: true,
          user: { select: { name: true, companyName: true, email: true } },
        },
      }),
      prisma.inquiry.findMany({
        where: { status: "NEW" },
        take: 3,
        orderBy: { createdAt: "desc" },
        select: { id: true, name: true, companyName: true, quantity: true, createdAt: true },
      }),
      prisma.booking.findMany({
        where: { status: "REQUESTED" },
        take: 3,
        orderBy: { date: "asc" },
        select: { id: true, guestName: true, date: true, timeSlot: true, user: { select: { name: true } } },
      }),
      prisma.order.findMany({
        take: 12,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          orderNumber: true,
          totalAmount: true,
          remainingAmount: true,
          isSplitPayment: true,
          status: true,
          createdAt: true,
          user: { select: { name: true, email: true, companyName: true } },
          items: { select: { quantity: true, product: { select: { name: true } } } },
        },
      }),
      prisma.product.findMany({
        take: 4,
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          name: true,
          images: true,
          basePrice: true,
          minOrderQuantity: true,
          isActive: true,
          updatedAt: true,
          category: { select: { name: true } },
        },
      }),
      prisma.category.findMany({
        select: { id: true, name: true, _count: { select: { products: true } } },
        orderBy: { products: { _count: "desc" } },
        take: 6,
      }),
      prisma.order.findMany({
        where: { createdAt: { gte: since }, status: { notIn: NON_SALE_STATUSES } },
        select: { createdAt: true, totalAmount: true },
      }),
      prisma.user.findMany({
        where: { createdAt: { gte: since }, role: "USER" },
        select: { createdAt: true },
      }),
    ])
  );

  // ── Daily series (oldest → newest, ending today in IST) ──
  const byDay = new Map<string, DailyPoint>();
  const todayKey = istDayKey(now);
  const todayUtcMidnight = Date.parse(`${todayKey}T00:00:00Z`);
  const series: DailyPoint[] = [];
  for (let i = SERIES_DAYS - 1; i >= 0; i--) {
    const date = new Date(todayUtcMidnight - i * 86400000).toISOString().slice(0, 10);
    const point = { date, revenue: 0, orders: 0, customers: 0 };
    byDay.set(date, point);
    series.push(point);
  }
  for (const o of seriesOrders) {
    const p = byDay.get(istDayKey(o.createdAt));
    if (p) {
      p.revenue += o.totalAmount;
      p.orders += 1;
    }
  }
  for (const u of seriesCustomers) {
    const p = byDay.get(istDayKey(u.createdAt));
    if (p) p.customers += 1;
  }

  // ── Pipeline ──
  const os = Object.fromEntries(orderStatusGroups.map((g) => [g.status, g._count._all])) as Partial<Record<OrderStatus, number>>;
  const is = Object.fromEntries(inquiryStatusGroups.map((g) => [g.status, g._count._all])) as Record<string, number>;
  const n = (...keys: OrderStatus[]) => keys.reduce((sum, k) => sum + (os[k] ?? 0), 0);

  const pipeline: PipelineStage[] = [
    { key: "inquiries", label: "New inquiries", hint: "Bulk quote requests", count: is.NEW ?? 0, href: "/admin/inquiries" },
    { key: "quoted", label: "Quoted & sampling", hint: "Waiting on the client", count: (is.QUOTED ?? 0) + (is.SAMPLE_SENT ?? 0), href: "/admin/inquiries" },
    { key: "review", label: "To review", hint: "New orders", count: n("PENDING"), href: "/admin/orders" },
    { key: "production", label: "In production", hint: "Cutting, stitching, QC", count: n("CONFIRMED", "PROCESSING", "IN_PRODUCTION", "QUALITY_CHECK"), href: "/admin/orders" },
    { key: "shipping", label: "Shipping", hint: "Packed or in transit", count: n("READY_TO_SHIP", "DISPATCHED", "SHIPPED"), href: "/admin/orders" },
    { key: "delivered", label: "Delivered", hint: "All time", count: n("DELIVERED"), href: "/admin/orders" },
  ];

  return {
    nowIso: now.toISOString(),
    series,
    allTime: { revenue: allTimeSales._sum.totalAmount ?? 0, orders: allTimeSales._count._all },
    totals: {
      customers: customerCount,
      products: productCount,
      pendingOrders: n("PENDING"),
      inProduction: pipeline[3].count,
      newInquiries: is.NEW ?? 0,
      requestedBookings: requestedBookingsCount,
    },
    pipeline,
    pendingOrders,
    newInquiries,
    requestedBookings,
    recentOrders,
    recentProducts,
    categories: categories.map((c) => ({ id: c.id, name: c.name, count: c._count.products })),
  };
}

export type DashboardData = Awaited<ReturnType<typeof loadDashboardData>>;
