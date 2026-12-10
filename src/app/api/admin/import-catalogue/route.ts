/**
 * Admin-only runner for the 2026 PDF catalogue import, executed inside the deployment so it
 * uses the site's own production database.
 *   GET  → dry run: shows the plan, writes nothing, offers an "Apply" button
 *   POST → applies (form POST from that page; session cookies are SameSite=Lax, so a
 *          cross-site form can't trigger it), revalidates /products, returns a backup download
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { runCatalogueImport, type CatalogueEntry } from "@/lib/catalogue-import";
import catalogue from "../../../../../prisma/data/catalogue-2026.json";

const entries = catalogue as CatalogueEntry[];

async function requireAdmin() {
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role;
  return !!session && (role === "ADMIN" || role === "SUPER_ADMIN");
}

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

function page(title: string, body: string) {
  return new NextResponse(
    `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{font-family:system-ui,sans-serif;margin:32px;color:#1b2b3a;max-width:1100px}
pre{background:#f6f4ef;padding:16px;border-radius:8px;font-size:13px;white-space:pre-wrap}
button{background:#0b4f7a;color:#fff;border:0;padding:12px 22px;border-radius:8px;font-size:16px;cursor:pointer}
.ok{color:#0a7d45}.warn{color:#b45309}</style></head><body>${body}</body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }
  );
}

export async function GET() {
  if (!(await requireAdmin())) {
    return page("Not allowed", `<h2>Please log in as an admin first.</h2><p><a href="/login?callbackUrl=%2Fapi%2Fadmin%2Fimport-catalogue">Log in</a> with your admin account, then reopen this page.</p>`);
  }
  try {
    const r = await runCatalogueImport(prisma, entries, { apply: false });
    const ready = r.counts.skip === 0;
    return page(
      "Catalogue import — dry run",
      `<h1>2026 catalogue import — dry run</h1>
<p><b>${r.counts.create}</b> new, <b>${r.counts.update}</b> updates, <b>${r.counts.skip}</b> skipped. Nothing has been written yet.</p>
${ready ? "" : `<p class="warn">Some entries were skipped — check the SKIP lines before applying.</p>`}
<form method="POST"><input type="hidden" name="confirm" value="apply"><button type="submit">Apply to live site</button></form>
<pre>${esc(r.lines.join("\n"))}</pre>`
    );
  } catch (err: any) {
    return page("Import error", `<h2>Dry run failed</h2><pre>${esc(String(err?.message || err))}</pre>`);
  }
}

export async function POST(req: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  // Defence in depth on top of SameSite cookies: only accept the form from this same site.
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) {
    return NextResponse.json({ error: "Cross-site request rejected." }, { status: 403 });
  }
  const form = await req.formData().catch(() => null);
  if (form?.get("confirm") !== "apply") {
    return NextResponse.json({ error: "Missing confirmation." }, { status: 400 });
  }
  const backupRows: unknown[] = [];
  const backupLink = () =>
    `<a download="catalogue-import-backup.json" href="data:application/json;base64,${Buffer.from(JSON.stringify(backupRows, null, 2)).toString("base64")}">Download backup of the ${backupRows.length} products as they were before this update</a> — keep this file.`;
  try {
    const r = await runCatalogueImport(prisma, entries, { apply: true, onBeforeUpdate: (row) => backupRows.push(row) });
    revalidatePath("/products");
    revalidatePath("/");
    return page(
      "Catalogue import — done",
      `<h1 class="ok">Catalogue import applied</h1>
<p><b>${r.counts.create}</b> created, <b>${r.counts.update}</b> updated, <b>${r.counts.skip}</b> skipped.</p>
<p>${backupLink()}</p>
<p><a href="/products">Open the products page →</a></p>
<pre>${esc(r.lines.join("\n"))}</pre>`
    );
  } catch (err: any) {
    return page(
      "Import error",
      `<h2>Import stopped with an error</h2><p>Products before this point were already written; re-running is safe (it converges).</p><p>${backupLink()}</p><pre>${esc(String(err?.message || err))}</pre>`
    );
  }
}
