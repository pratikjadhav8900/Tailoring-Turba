/**
 * Minimal RFC4180-ish CSV parser (handles UTF-8 BOM, quoted fields, commas,
 * and newlines inside quotes) so we don't need an extra dependency for
 * one-off lead imports of the owner's old customer lists.
 */
export interface ParsedCsvResult {
  /** Normalized lowercase trimmed header keys used as row object keys. */
  headers: string[];
  /** Original header labels as written in the CSV file. */
  rawHeaders: string[];
  rows: Record<string, string>[];
}

export function parseCsvWithHeaders(text: string): ParsedCsvResult {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const pushField = () => {
    row.push(field);
    field = "";
  };
  const pushRow = () => {
    pushField();
    rows.push(row);
    row = [];
  };

  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  for (let i = 0; i < normalized.length; i++) {
    const char = normalized[i];
    if (inQuotes) {
      if (char === '"') {
        if (normalized[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      pushField();
    } else if (char === "\n") {
      pushRow();
    } else {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) pushRow();

  const nonEmptyRows = rows.filter((r) => r.some((c) => c.trim() !== ""));
  if (nonEmptyRows.length === 0) return { headers: [], rawHeaders: [], rows: [] };

  const rawHeaders = nonEmptyRows[0].map((h) => h.trim());
  const headers = rawHeaders.map((h) => h.toLowerCase());
  const parsedRows = nonEmptyRows.slice(1).map((r) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (!h) return;
      obj[h] = (r[idx] || "").trim();
    });
    return obj;
  });

  return { headers: headers.filter(Boolean), rawHeaders, rows: parsedRows };
}

export function parseCsv(text: string): Record<string, string>[] {
  return parseCsvWithHeaders(text).rows;
}
