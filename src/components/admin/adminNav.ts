import {
  LayoutDashboard,
  Package,
  Users,
  Shirt,
  Layers,
  Calendar,
  CreditCard,
  Mail,
  Briefcase,
  ClipboardList,
} from "lucide-react";

/** Live counts shown as badges next to nav items (computed in the admin layout). */
export interface AdminNavCounts {
  pendingOrders: number;
  newInquiries: number;
  requestedBookings: number;
}

export interface AdminNavItem {
  icon: typeof LayoutDashboard;
  label: string;
  href: string;
  /** Short description, used by the command palette and the mobile "More" sheet. */
  desc: string;
  badgeKey?: keyof AdminNavCounts;
}

export interface AdminNavGroup {
  label: string | null;
  items: AdminNavItem[];
}

export const ADMIN_NAV: AdminNavGroup[] = [
  {
    label: null,
    items: [{ icon: LayoutDashboard, label: "Home", href: "/admin", desc: "Overview of your store" }],
  },
  {
    label: "Store",
    items: [
      { icon: Package, label: "Orders", href: "/admin/orders", desc: "Review and fulfil orders", badgeKey: "pendingOrders" },
      { icon: Shirt, label: "Products", href: "/admin/products", desc: "Catalogue, pricing and media" },
      { icon: Layers, label: "Categories", href: "/admin/categories", desc: "Organise the catalogue" },
      { icon: CreditCard, label: "Transactions", href: "/admin/transactions", desc: "Payments and refunds" },
    ],
  },
  {
    label: "Customers",
    items: [
      { icon: Users, label: "Customers", href: "/admin/users", desc: "Accounts and B2B approval" },
      { icon: ClipboardList, label: "Leads", href: "/admin/leads", desc: "Sales pipeline" },
      { icon: Mail, label: "Inquiries", href: "/admin/inquiries", desc: "Bulk quote requests", badgeKey: "newInquiries" },
    ],
  },
  {
    label: "Studio",
    items: [
      { icon: Calendar, label: "Bookings", href: "/admin/bookings", desc: "Showroom appointments", badgeKey: "requestedBookings" },
      { icon: Briefcase, label: "Jobs", href: "/admin/jobs", desc: "Openings and applications" },
    ],
  },
];

export const ADMIN_NAV_ITEMS: AdminNavItem[] = ADMIN_NAV.flatMap((g) => g.items);

export function isNavItemActive(href: string, pathname: string | null): boolean {
  if (!pathname) return false;
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function initialsOf(name?: string | null, fallback = "TT"): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback;
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
