/**
 * Import / update products from the owner's 2026 PDF catalogues
 * (Tailoring_Turba_Winter_Catalog.pdf + Tailoring_Turba_Catalog_Tshirts.pdf).
 *
 * Data:   prisma/data/catalogue-2026.json   (one entry per product)
 * Images: public/products/catalogue-2026/*.webp (cropped from the PDF pages)
 *
 * Usage (DATABASE_URL decides which database is touched):
 *   npx tsx scripts/import-catalogue-2026.ts            # dry run — prints the plan, writes nothing
 *   npx tsx scripts/import-catalogue-2026.ts --apply    # writes; backs up every row it changes first
 *
 * Safety rules:
 *  - "update" entries must match an existing product by id AND (normalised) name, else they are
 *    skipped (protects against dev/prod id drift). Fallback: exact name match.
 *  - Updates never change name (unless an entry sets `rename`), category, isActive or an existing slug (keeps URLs + SEO equity).
 *  - Existing real product photos are kept first; the PDF photo replaces stock Unsplash
 *    placeholders (or fills an empty gallery), otherwise it is appended to the gallery. Existing per-colour photos are kept when the
 *    colour name still appears in the PDF.
 *  - Idempotent: re-running converges on the same state (creates are matched by slug/name).
 */
import { PrismaClient, Prisma } from "@prisma/client";
import * as fs from "fs";
import * as path from "path";

type Color = { name: string; hex: string };
type Entry = {
  key: string; // e.g. "winter-p02"
  action: "create" | "update";
  matchId?: string;
  matchName?: string;
  rename?: string; // update only: explicitly correct a wrong live name (slug is still kept)
  name: string;
  slug: string;
  categoryName: string; // used for creates only
  productType: string | null;
  style: string | null;
  gender: string | null;
  fabric: string | null;
  fabricComposition: string | null;
  gsm: number | null;
  neckType: string | null;
  sleeveType: string | null;
  fit: string | null;
  pattern: string | null;
  type: string | null;
  badge?: string | null;
  qualityTier?: string | null;
  features: string[];
  sizes: string[];
  basePrice: number;
  minOrderQuantity: number;
  colors: Color[];
  shortDescription: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;
  image: string | null; // public path, e.g. /products/catalogue-2026/winter-p02.webp
};

const APPLY = process.argv.includes("--apply");
const ROOT = path.join(__dirname, "..");

function loadEnv() {
  if (process.env.DATABASE_URL) return; // explicit env wins (e.g. production URL passed inline)
  const envPath = path.join(ROOT, ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnv();

const prisma = new PrismaClient();

const norm = (s: string | null | undefined) =>
  (s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const isPlaceholder = (url: string) => !url || /images\.unsplash\.com/i.test(url);

function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)+/g, "");
}

async function uniqueSlug(base: string, selfId?: string) {
  let slug = slugify(base) || "product";
  for (let n = 2; ; n++) {
    const hit = await prisma.product.findFirst({ where: { slug }, select: { id: true } });
    if (!hit || hit.id === selfId) return slug;
    slug = `${slugify(base)}-${n}`;
  }
}

function buildColorsJson(colors: Color[], existing: unknown) {
  const prev: any[] = Array.isArray(existing) ? existing : [];
  return colors.map((c) => {
    const old = prev.find((p) => norm(p?.name) === norm(c.name));
    const urls: string[] = old
      ? (Array.isArray(old.imageUrls) ? old.imageUrls : [old.image || old.imageUrl]).filter(Boolean)
      : [];
    return {
      name: c.name,
      hex: c.hex,
      value: c.hex,
      imageUrls: urls,
      ...(urls[0] ? { image: urls[0], imageUrl: urls[0] } : {}),
    };
  });
}

function specFields(e: Entry) {
  return {
    description: e.description,
    shortDescription: e.shortDescription,
    basePrice: e.basePrice,
    minOrderQuantity: e.minOrderQuantity,
    features: e.features,
    sizes: e.sizes,
    productType: e.productType,
    style: e.style,
    gender: e.gender,
    fabric: e.fabric,
    fabricComposition: e.fabricComposition,
    gsm: e.gsm,
    neckType: e.neckType,
    sleeveType: e.sleeveType,
    fit: e.fit,
    pattern: e.pattern,
    type: e.type,
    seoTitle: e.seoTitle,
    seoDescription: e.seoDescription,
    seoKeywords: e.seoKeywords,
    colors: e.colors.length,
    ...(e.qualityTier ? { qualityTier: e.qualityTier } : {}),
    ...(e.badge ? { badge: e.badge } : {}),
  };
}

async function main() {
  const dataPath = path.join(ROOT, "prisma/data/catalogue-2026.json");
  const entries: Entry[] = JSON.parse(fs.readFileSync(dataPath, "utf8"));
  const host = (process.env.DATABASE_URL || "").replace(/^.*@/, "").replace(/[/?].*$/, "");
  console.log(`${APPLY ? "APPLY" : "DRY RUN"} — ${entries.length} entries — DB host: ${host || "(unset)"}\n`);

  for (const e of entries) {
    if (e.image && !fs.existsSync(path.join(ROOT, "public", e.image))) {
      throw new Error(`${e.key}: image file missing: public${e.image}`);
    }
  }

  const backup: any[] = [];
  const backupDir = path.join(ROOT, "scratch");
  const backupFile = path.join(backupDir, `catalogue-import-backup-${Date.now()}.json`);
  if (APPLY) fs.mkdirSync(backupDir, { recursive: true });
  const counts = { create: 0, update: 0, skip: 0 };

  for (const e of entries) {
    // ── resolve target ────────────────────────────────────────────────
    let target: any = null;
    if (e.action === "update") {
      const byId = e.matchId ? await prisma.product.findUnique({ where: { id: e.matchId } }) : null;
      if (byId && norm(byId.name) === norm(e.matchName)) target = byId;
      else {
        target = await prisma.product.findFirst({ where: { name: e.matchName } });
        if (!target) {
          console.log(`SKIP   ${e.key}  "${e.name}" — expected existing "${e.matchName}" (id ${e.matchId}) not found`);
          counts.skip++;
          continue;
        }
      }
    } else {
      // idempotency: an earlier run may already have created it
      target = await prisma.product.findFirst({ where: { OR: [{ slug: e.slug }, { name: e.name }] } });
    }

    if (target) {
      // ── update ──────────────────────────────────────────────────────
      const currentImages: string[] = target.images || [];
      const replaceImages = !!e.image && currentImages.every(isPlaceholder);
      // Real photos stay first; the catalogue photo is appended to the end of the gallery.
      const appendImage = !!e.image && !replaceImages && !currentImages.includes(e.image);
      const currentMeta: any[] = Array.isArray(target.mediaMetadata) ? target.mediaMetadata : [];
      const data: Prisma.ProductUpdateInput = {
        ...specFields(e),
        ...(e.rename ? { name: e.rename } : {}),
        colorsJson: buildColorsJson(e.colors, target.colorsJson) as any,
        ...(target.slug ? {} : { slug: await uniqueSlug(e.slug, target.id) }),
        ...(replaceImages
          ? {
              images: [e.image!],
              mediaMetadata: [{ url: e.image, sortOrder: 0, isMain: true, viewType: "Front" }] as any,
            }
          : {}),
        ...(appendImage
          ? {
              images: [...currentImages, e.image!],
              ...(currentMeta.length
                ? {
                    mediaMetadata: [
                      ...currentMeta,
                      { url: e.image, sortOrder: currentMeta.length, isMain: false, viewType: "Detail" },
                    ] as any,
                  }
                : {}),
            }
          : {}),
      };
      console.log(
        `UPDATE ${e.key}  id=${target.id} "${target.name}"  ₹${target.basePrice}→₹${e.basePrice}` +
          `${replaceImages ? "  [photo: placeholder→PDF]" : ""}${appendImage ? "  [photo: +PDF]" : ""}${target.slug ? "" : "  [slug set]"}` +
          `${e.rename ? `  [rename → "${e.rename}"]` : ""}`
      );
      counts.update++;
      if (APPLY) {
        backup.push(target);
        fs.writeFileSync(backupFile, JSON.stringify(backup, null, 2)); // persisted before the write
        await prisma.product.update({ where: { id: target.id }, data });
      }
    } else {
      // ── create ──────────────────────────────────────────────────────
      console.log(`CREATE ${e.key}  "${e.name}"  ₹${e.basePrice}  → ${e.categoryName}`);
      counts.create++;
      if (APPLY) {
        const catSlug = slugify(e.categoryName);
        const category = await prisma.category.upsert({
          where: { name: e.categoryName },
          update: {},
          create: { name: e.categoryName, slug: catSlug, image: e.image || "" },
        });
        await prisma.product.create({
          data: {
            ...specFields(e),
            name: e.name,
            slug: await uniqueSlug(e.slug),
            categoryId: category.id,
            images: e.image ? [e.image] : [],
            mediaMetadata: e.image
              ? ([{ url: e.image, sortOrder: 0, isMain: true, viewType: "Front" }] as any)
              : undefined,
            colorsJson: buildColorsJson(e.colors, null) as any,
            department: "Apparel",
            brand: "Tailoring Turba",
            isActive: true,
          },
        });
      }
    }
  }

  if (APPLY && backup.length) console.log(`\nBackup of ${backup.length} pre-update rows: ${backupFile}`);
  console.log(`\n${counts.create} create, ${counts.update} update, ${counts.skip} skipped${APPLY ? "" : " (dry run — nothing written)"}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
