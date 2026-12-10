/**
 * CLI wrapper for the 2026 PDF catalogue import (logic: src/lib/catalogue-import.ts).
 * The same import can be run on the live site by an admin at /api/admin/import-catalogue.
 *
 * Usage (DATABASE_URL decides which database is touched):
 *   npx tsx scripts/import-catalogue-2026.ts            # dry run — prints the plan, writes nothing
 *   npx tsx scripts/import-catalogue-2026.ts --apply    # writes; backs up every row it changes first
 */
import { PrismaClient } from "@prisma/client";
import * as fs from "fs";
import * as path from "path";
import { runCatalogueImport, type CatalogueEntry } from "../src/lib/catalogue-import";

const APPLY = process.argv.includes("--apply");
const ROOT = path.join(__dirname, "..");

function loadEnv() {
  if (process.env.DATABASE_URL) return; // explicit env wins
  const envPath = path.join(ROOT, ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnv();

async function main() {
  const entries: CatalogueEntry[] = JSON.parse(
    fs.readFileSync(path.join(ROOT, "prisma/data/catalogue-2026.json"), "utf8")
  );
  for (const e of entries) {
    if (e.image && !fs.existsSync(path.join(ROOT, "public", e.image))) {
      throw new Error(`${e.key}: image file missing: public${e.image}`);
    }
  }
  const host = (process.env.DATABASE_URL || "").replace(/^.*@/, "").replace(/[/?].*$/, "");
  console.log(`${APPLY ? "APPLY" : "DRY RUN"} — ${entries.length} entries — DB host: ${host || "(unset)"}\n`);

  const backupFile = path.join(ROOT, "scratch", `catalogue-import-backup-${Date.now()}.json`);
  const backup: unknown[] = [];
  if (APPLY) fs.mkdirSync(path.dirname(backupFile), { recursive: true });

  const prisma = new PrismaClient();
  try {
    const result = await runCatalogueImport(prisma, entries, {
      apply: APPLY,
      onBeforeUpdate: (row) => {
        backup.push(row);
        fs.writeFileSync(backupFile, JSON.stringify(backup, null, 2)); // persisted before the write
      },
    });
    console.log(result.lines.join("\n"));
    if (APPLY && backup.length) console.log(`\nBackup of ${backup.length} pre-update rows: ${backupFile}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
