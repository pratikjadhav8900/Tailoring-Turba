export type CrmImportField =
  | "skip"
  | "name"
  | "phone"
  | "email"
  | "companyName"
  | "city"
  | "requirements"
  | "quantity"
  | "expectedValue"
  | "notes";

export const IMPORT_FIELD_OPTIONS: { value: CrmImportField; label: string }[] = [
  { value: "skip", label: "Skip column" },
  { value: "name", label: "Contact Name" },
  { value: "phone", label: "Phone / Mobile" },
  { value: "email", label: "Email" },
  { value: "companyName", label: "Company / Business Name" },
  { value: "city", label: "City / Address" },
  { value: "requirements", label: "Requirements / Inquiry" },
  { value: "quantity", label: "Quantity" },
  { value: "expectedValue", label: "Expected Value (₹)" },
  { value: "notes", label: "Notes / Remarks" },
];

const PLACEHOLDER_VALUES = new Set(["null", "nil", "n/a", "na", "none", "-", "--", "undefined"]);

/** Strips whitespace and ignores common spreadsheet placeholders like "NULL" or "N/A". */
export function cleanImportCell(value?: string | null): string {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return "";
  if (PLACEHOLDER_VALUES.has(trimmed.toLowerCase())) return "";
  return trimmed;
}

const HEADER_ALIASES: { field: Exclude<CrmImportField, "skip">; aliases: string[] }[] = [
  {
    field: "name",
    aliases: [
      "name",
      "full name",
      "contact name",
      "owner name",
      "owner",
      "customer",
      "customer name",
      "client",
      "client name",
      "person",
      "contact person",
      "lead name",
      "poc",
    ],
  },
  {
    field: "phone",
    aliases: [
      "phone",
      "phone number",
      "phone no",
      "mobile",
      "mobile number",
      "mobile no",
      "contact number",
      "contact no",
      "contact",
      "whatsapp",
      "whatsapp number",
      "tel",
      "telephone",
      "cell",
      "ph",
    ],
  },
  {
    field: "email",
    aliases: ["email", "e mail", "email address", "mail", "e"],
  },
  {
    field: "companyName",
    aliases: [
      "company",
      "company name",
      "business",
      "business name",
      "restaurant",
      "firm",
      "organization",
      "organisation",
      "brand",
      "shop",
      "store",
      "enterprise",
    ],
  },
  {
    field: "city",
    aliases: ["city", "town", "location", "area", "address", "place", "state", "region"],
  },
  {
    field: "requirements",
    aliases: [
      "requirements",
      "requirement",
      "inquiry",
      "enquiry",
      "product",
      "products",
      "interest",
      "interested in",
      "description",
      "details",
      "followups",
      "followup",
      "follow up",
    ],
  },
  {
    field: "quantity",
    aliases: ["quantity", "qty", "pieces", "pcs", "units", "count"],
  },
  {
    field: "expectedValue",
    aliases: ["expected value", "value", "budget", "deal value", "amount", "price", "estimate"],
  },
  {
    field: "notes",
    aliases: ["notes", "note", "remark", "remarks", "comment", "comments", "feedback"],
  },
];

const SINGLE_TARGET_FIELDS = new Set<CrmImportField>([
  "name",
  "phone",
  "email",
  "companyName",
  "city",
  "quantity",
  "expectedValue",
]);

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * Infers the best CRM field for each CSV column header using exact/normalized aliases
 * and sample-cell heuristics (emails, phone numbers) for cryptic headers like "E".
 */
export function autoMapCsvHeaders(
  headers: string[],
  sampleRows: Record<string, string>[] = []
): Record<string, CrmImportField> {
  const mapping: Record<string, CrmImportField> = {};
  const usedSingleTargets = new Set<CrmImportField>();

  // Pass 1: exact normalized alias match
  for (const h of headers) {
    const norm = normalizeHeader(h);
    let matched: CrmImportField | null = null;
    for (const group of HEADER_ALIASES) {
      if (group.aliases.includes(norm)) {
        if (!SINGLE_TARGET_FIELDS.has(group.field) || !usedSingleTargets.has(group.field)) {
          matched = group.field;
          break;
        }
      }
    }
    if (matched) {
      mapping[h] = matched;
      if (SINGLE_TARGET_FIELDS.has(matched)) usedSingleTargets.add(matched);
    }
  }

  // Pass 2: substring + sample-value fallback for unmapped columns
  for (const h of headers) {
    if (mapping[h]) continue;
    const norm = normalizeHeader(h);
    const samples = sampleRows.map((r) => cleanImportCell(r[h])).filter(Boolean);

    let inferred: CrmImportField = "skip";

    if (samples.some((v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) && !usedSingleTargets.has("email")) {
      inferred = "email";
    } else if (
      samples.length > 0 &&
      samples.every((v) => /^[+\d][\d\s\-()]{7,16}$/.test(v)) &&
      !usedSingleTargets.has("phone")
    ) {
      inferred = "phone";
    } else {
      for (const group of HEADER_ALIASES) {
        if (group.aliases.some((alias) => alias.length >= 4 && norm.includes(alias))) {
          if (!SINGLE_TARGET_FIELDS.has(group.field) || !usedSingleTargets.has(group.field)) {
            inferred = group.field;
            break;
          }
        }
      }
    }

    mapping[h] = inferred;
    if (SINGLE_TARGET_FIELDS.has(inferred)) usedSingleTargets.add(inferred);
  }

  return mapping;
}

export interface ExtractedLeadRow {
  name: string;
  phone: string | null;
  email: string | null;
  companyName: string | null;
  city: string | null;
  requirements: string | null;
  quantity: number | null;
  expectedValue: number | null;
  notes: string | null;
}

export function extractLeadFromCsvRow(
  row: Record<string, string>,
  mapping: Record<string, CrmImportField>
): ExtractedLeadRow | null {
  let name = "";
  let phone = "";
  let email = "";
  let companyName = "";
  let city = "";
  let quantityRaw = "";
  let expectedValueRaw = "";
  const requirementParts: string[] = [];
  const noteParts: string[] = [];

  for (const [header, field] of Object.entries(mapping)) {
    if (field === "skip") continue;
    const val = cleanImportCell(row[header]);
    if (!val) continue;

    switch (field) {
      case "name":
        if (!name) name = val;
        break;
      case "phone":
        if (!phone) phone = val;
        break;
      case "email":
        if (!email) email = val;
        break;
      case "companyName":
        if (!companyName) companyName = val;
        break;
      case "city":
        if (!city) city = val;
        break;
      case "quantity":
        if (!quantityRaw) quantityRaw = val;
        break;
      case "expectedValue":
        if (!expectedValueRaw) expectedValueRaw = val;
        break;
      case "requirements":
        requirementParts.push(val);
        break;
      case "notes":
        noteParts.push(val);
        break;
    }
  }

  const resolvedName = name || companyName || phone;
  if (!resolvedName && !phone) {
    return null;
  }

  const parsedQty = quantityRaw ? Number(quantityRaw.replace(/[^\d.]/g, "")) : NaN;
  const parsedValue = expectedValueRaw ? Number(expectedValueRaw.replace(/[^\d.]/g, "")) : NaN;
  const notes = noteParts.length > 0 ? noteParts.join(" | ") : null;
  const requirements = requirementParts.length > 0 ? requirementParts.join(" | ") : notes;

  return {
    name: resolvedName,
    phone: phone || null,
    email: email || null,
    companyName: companyName || null,
    city: city || null,
    requirements,
    quantity: Number.isFinite(parsedQty) && parsedQty > 0 ? Math.round(parsedQty) : null,
    expectedValue: Number.isFinite(parsedValue) && parsedValue > 0 ? parsedValue : null,
    notes,
  };
}
