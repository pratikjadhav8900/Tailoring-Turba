-- Product catalogue fields were added to schema.prisma (commit 6866527) without a migration.
-- Production already has these columns (applied out-of-band); fresh/dev databases do not.
-- IF NOT EXISTS keeps this migration a safe no-op wherever the columns already exist.
ALTER TABLE "Product"
  ADD COLUMN IF NOT EXISTS "careInstructions" TEXT,
  ADD COLUMN IF NOT EXISTS "collection" TEXT,
  ADD COLUMN IF NOT EXISTS "countryOfOrigin" TEXT DEFAULT 'India',
  ADD COLUMN IF NOT EXISTS "department" TEXT,
  ADD COLUMN IF NOT EXISTS "fabric" TEXT,
  ADD COLUMN IF NOT EXISTS "fabricComposition" TEXT,
  ADD COLUMN IF NOT EXISTS "fit" TEXT,
  ADD COLUMN IF NOT EXISTS "gender" TEXT,
  ADD COLUMN IF NOT EXISTS "gsm" INTEGER,
  ADD COLUMN IF NOT EXISTS "mediaMetadata" JSONB,
  ADD COLUMN IF NOT EXISTS "neckType" TEXT,
  ADD COLUMN IF NOT EXISTS "pattern" TEXT,
  ADD COLUMN IF NOT EXISTS "productType" TEXT,
  ADD COLUMN IF NOT EXISTS "qualityTier" TEXT,
  ADD COLUMN IF NOT EXISTS "shortDescription" TEXT,
  ADD COLUMN IF NOT EXISTS "sizes" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "sku" TEXT,
  ADD COLUMN IF NOT EXISTS "sleeveType" TEXT,
  ADD COLUMN IF NOT EXISTS "style" TEXT;
