import { describe, it, expect } from "vitest";
import { parseCsvWithHeaders } from "@/lib/crm/csv";
import { autoMapCsvHeaders, extractLeadFromCsvRow } from "@/lib/crm/lead-import";

describe("CRM adaptive CSV lead import", () => {
  const sampleCsv = `\uFEFFBusiness Name,Owner Name,Mobile Number,E,Address,Remark,Followups
Signature Family Restaurant & Bar,Manish,9665969942,NULL,Lullanagar 14th Main Road 93,,
Toscana Restaurant,Ikram khant,9623254040,sohotoscana@gmail.com,Nagar Road Phase -1,,Call Monday
Hite Bar Restaurant,NULL,9921216120,NULL,Wanowarie 7th Cross 4th Main Road 28,Uniforms,
,,,NULL,,,`;

  it("strips UTF-8 BOM and auto-maps arbitrary column headers", () => {
    const parsed = parseCsvWithHeaders(sampleCsv);
    expect(parsed.headers).toEqual([
      "business name",
      "owner name",
      "mobile number",
      "e",
      "address",
      "remark",
      "followups",
    ]);
    expect(parsed.rows).toHaveLength(4);

    const mapping = autoMapCsvHeaders(parsed.headers, parsed.rows);
    expect(mapping["business name"]).toBe("companyName");
    expect(mapping["owner name"]).toBe("name");
    expect(mapping["mobile number"]).toBe("phone");
    expect(mapping["e"]).toBe("email");
    expect(mapping["address"]).toBe("city");
    expect(mapping["remark"]).toBe("notes");
    expect(mapping["followups"]).toBe("requirements");
  });

  it("cleans NULL placeholders, falls back to companyName when owner is NULL, and skips empty rows", () => {
    const parsed = parseCsvWithHeaders(sampleCsv);
    const mapping = autoMapCsvHeaders(parsed.headers, parsed.rows);

    const row1 = extractLeadFromCsvRow(parsed.rows[0], mapping);
    expect(row1).toMatchObject({
      name: "Manish",
      companyName: "Signature Family Restaurant & Bar",
      phone: "9665969942",
      email: null,
      city: "Lullanagar 14th Main Road 93",
    });

    const row2 = extractLeadFromCsvRow(parsed.rows[1], mapping);
    expect(row2).toMatchObject({
      name: "Ikram khant",
      email: "sohotoscana@gmail.com",
      requirements: "Call Monday",
    });

    const row3 = extractLeadFromCsvRow(parsed.rows[2], mapping);
    expect(row3).toMatchObject({
      name: "Hite Bar Restaurant",
      companyName: "Hite Bar Restaurant",
      phone: "9921216120",
      email: null,
      notes: "Uniforms",
      requirements: "Uniforms",
    });

    const row4 = extractLeadFromCsvRow(parsed.rows[3], mapping);
    expect(row4).toBeNull();
  });

  it("infers email and phone from sample values even when headers are unfamiliar", () => {
    const csv = `ColA,ColB,ColC
Acme Co,sales@acme.in,9876543210`;
    const parsed = parseCsvWithHeaders(csv);
    const mapping = autoMapCsvHeaders(parsed.headers, parsed.rows);

    expect(mapping["colb"]).toBe("email");
    expect(mapping["colc"]).toBe("phone");
  });
});
