export type StatusTone = "warn" | "info" | "good" | "bad" | "neutral" | "accent";

const ORDER_STATUS: Record<string, { label: string; tone: StatusTone }> = {
  PENDING: { label: "To review", tone: "warn" },
  CONFIRMED: { label: "Confirmed", tone: "accent" },
  PROCESSING: { label: "Processing", tone: "accent" },
  IN_PRODUCTION: { label: "In production", tone: "accent" },
  QUALITY_CHECK: { label: "Quality check", tone: "accent" },
  READY_TO_SHIP: { label: "Ready to ship", tone: "info" },
  DISPATCHED: { label: "Dispatched", tone: "info" },
  SHIPPED: { label: "Shipped", tone: "info" },
  DELIVERED: { label: "Delivered", tone: "good" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
  CATALOGUE_ENQUIRY: { label: "Enquiry", tone: "neutral" },
};

export function orderStatusMeta(status: string): { label: string; tone: StatusTone } {
  const key = status.toUpperCase();
  return ORDER_STATUS[key] ?? { label: key.charAt(0) + key.slice(1).toLowerCase().replace(/_/g, " "), tone: "neutral" };
}

export function orderRef(order: { id: string; orderNumber?: number | null }): string {
  return order.orderNumber ? `#TT-${String(order.orderNumber).padStart(4, "0")}` : `#${order.id.slice(-6).toUpperCase()}`;
}

export function inr(n: number): string {
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}

/** Compact rupees for axes and tight spaces: ₹950, ₹12.4K, ₹3.2L, ₹1.1Cr. */
export function inrCompact(n: number): string {
  const abs = Math.abs(n);
  const trim = (v: number) => (v >= 100 ? Math.round(v).toString() : v.toFixed(1).replace(/\.0$/, ""));
  if (abs >= 1e7) return `₹${trim(n / 1e7)}Cr`;
  if (abs >= 1e5) return `₹${trim(n / 1e5)}L`;
  if (abs >= 1e3) return `₹${trim(n / 1e3)}K`;
  return `₹${Math.round(n)}`;
}

const TZ = "Asia/Kolkata";

export function shortDate(d: Date | string): string {
  return new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: TZ });
}

export function shortDateTime(d: Date | string): string {
  return new Date(d).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: TZ,
  });
}

/** "just now", "5m ago", "3h ago", "Yesterday", "4 Dec". `now` is passed in so server and client agree. */
export function relativeTime(d: Date | string, now: Date | string): string {
  const diff = new Date(now).getTime() - new Date(d).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  if (hrs < 48) return "Yesterday";
  return shortDate(d);
}
