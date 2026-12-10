/**
 * Shared logic for importing the owner's 2026 PDF catalogues
 * (data: prisma/data/catalogue-2026.json, photos: public/products/catalogue-2026/).
 * Used by scripts/import-catalogue-2026.ts and /api/admin/import-catalogue.
 *
 * Safety rules:
 *  - "update" entries must match an existing product by id AND (normalised) name, else they
 *    fall back to an exact-name match, else they are skipped.
 *  - Updates never change name (unless an entry sets `rename`), category, isActive or an
 *    existing slug (keeps URLs + SEO equity).
 *  - Existing real photos stay first; the PDF photo replaces stock Unsplash placeholders,
 *    otherwise it is appended to the gallery. Per-colour photos are kept when the colour
 *    name still appears in the PDF.
 *  - Idempotent: re-running converges on the same state (creates are matched by slug/name).
 */
import type { PrismaClient, Prisma } from "@prisma/client";

export type CatalogueColor = { name: string; hex: string };
export type CatalogueEntry = {
  key: string;
  action: "create" | "update";
  matchId?: string;
  matchName?: string;
  rename?: string;
  name: string;
  slug: string;
  categoryName: string;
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
  colors: CatalogueColor[];
  shortDescription: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;
  image: string | null;
};

export type ImportResult = {
  lines: string[];
  counts: { create: number; update: number; skip: number };
  backup: unknown[];
};

const norm = (s: string | null | undefined) =>
  (s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const isPlaceholder = (url: string) => !url || /images\.unsplash\.com/i.test(url);
const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)+/g, "");

function buildColorsJson(colors: CatalogueColor[], existing: unknown) {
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

function specFields(e: CatalogueEntry) {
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

/**
 * @param onBeforeUpdate called with the full pre-update row right before each write
 *        (the CLI uses it to persist a backup file before anything changes).
 */
export async function runCatalogueImport(
  prisma: PrismaClient,
  entries: CatalogueEntry[],
  opts: { apply: boolean; onBeforeUpdate?: (row: unknown) => void }
): Promise<ImportResult> {
  const { apply } = opts;
  const lines: string[] = [];
  const counts = { create: 0, update: 0, skip: 0 };
  const backup: unknown[] = [];

  // One read up front; kept in sync locally as we create/rename so later lookups stay correct.
  const all = await prisma.product.findMany();
  const usedSlugs = new Set(all.map((p) => p.slug).filter(Boolean) as string[]);
  const uniqueSlug = (base: string) => {
    let slug = slugify(base) || "product";
    for (let n = 2; usedSlugs.has(slug); n++) slug = `${slugify(base)}-${n}`;
    usedSlugs.add(slug);
    return slug;
  };
  const categoryIds = new Map<string, string>();

  for (const e of entries) {
    let target: any = null;
    if (e.action === "update") {
      const byId = e.matchId ? all.find((p) => p.id === e.matchId) : undefined;
      target =
        byId && norm(byId.name) === norm(e.matchName)
          ? byId
          : all.find((p) => p.name === e.matchName) || null;
      if (!target) {
        lines.push(`SKIP   ${e.key}  "${e.name}" — expected existing "${e.matchName}" (id ${e.matchId}) not found`);
        counts.skip++;
        continue;
      }
    } else {
      target = all.find((p) => p.slug === e.slug || p.name === e.name) || null;
    }

    if (target) {
      const currentImages: string[] = target.images || [];
      const replaceImages = !!e.image && currentImages.every(isPlaceholder);
      const appendImage = !!e.image && !replaceImages && !currentImages.includes(e.image);
      const currentMeta: any[] = Array.isArray(target.mediaMetadata) ? target.mediaMetadata : [];
      const data: Prisma.ProductUpdateInput = {
        ...specFields(e),
        ...(e.rename ? { name: e.rename } : {}),
        colorsJson: buildColorsJson(e.colors, target.colorsJson) as any,
        ...(target.slug ? {} : { slug: uniqueSlug(e.slug) }),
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
      lines.push(
        `UPDATE ${e.key}  id=${target.id} "${target.name}"  ₹${target.basePrice}→₹${e.basePrice}` +
          `${replaceImages ? "  [photo: placeholder→PDF]" : ""}${appendImage ? "  [photo: +PDF]" : ""}` +
          `${target.slug ? "" : "  [slug set]"}${e.rename ? `  [rename → "${e.rename}"]` : ""}`
      );
      counts.update++;
      if (apply) {
        backup.push(target);
        opts.onBeforeUpdate?.(target);
        await prisma.product.update({ where: { id: target.id }, data });
      }
    } else {
      lines.push(`CREATE ${e.key}  "${e.name}"  ₹${e.basePrice}  → ${e.categoryName}`);
      counts.create++;
      if (apply) {
        let categoryId = categoryIds.get(e.categoryName);
        if (!categoryId) {
          const category = await prisma.category.upsert({
            where: { name: e.categoryName },
            update: {},
            create: { name: e.categoryName, slug: slugify(e.categoryName), image: e.image || "" },
          });
          categoryId = category.id;
          categoryIds.set(e.categoryName, categoryId);
        }
        const created = await prisma.product.create({
          data: {
            ...specFields(e),
            name: e.name,
            slug: uniqueSlug(e.slug),
            categoryId,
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
        all.push(created);
      }
    }
  }
  lines.push(
    `${counts.create} create, ${counts.update} update, ${counts.skip} skipped${apply ? "" : " (dry run — nothing written)"}`
  );
  return { lines, counts, backup };
}
