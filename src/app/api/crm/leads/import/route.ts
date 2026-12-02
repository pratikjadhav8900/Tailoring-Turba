import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireCrmAuth } from "@/lib/crm/auth";
import { prisma } from "@/lib/prisma";
import { parseCsvWithHeaders } from "@/lib/crm/csv";
import {
  autoMapCsvHeaders,
  extractLeadFromCsvRow,
  IMPORT_FIELD_OPTIONS,
  type CrmImportField,
} from "@/lib/crm/lead-import";
import type { LeadSource, Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

const VALID_IMPORT_FIELDS = new Set<CrmImportField>(IMPORT_FIELD_OPTIONS.map((o) => o.value));

const VALID_SOURCES: LeadSource[] = [
  "META_ADS",
  "GOOGLE_ADS",
  "WEBSITE",
  "REFERRAL",
  "OLD_CUSTOMER_DATA",
  "WALK_IN",
  "PHONE_INQUIRY",
  "WHATSAPP",
  "INSTAGRAM",
  "OTHER",
];

export async function POST(req: NextRequest) {
  const auth = await requireCrmAuth();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const { csv, defaultSource = "OLD_CUSTOMER_DATA", defaultAssignedToId, columnMapping } = body as {
      csv: string;
      defaultSource?: string;
      defaultAssignedToId?: string;
      columnMapping?: Record<string, CrmImportField>;
    };

    if (!csv || typeof csv !== "string") {
      return NextResponse.json({ error: "CSV content is required" }, { status: 400 });
    }

    const { headers, rows } = parseCsvWithHeaders(csv);
    if (rows.length === 0) {
      return NextResponse.json({ error: "No data rows found in CSV" }, { status: 400 });
    }
    if (rows.length > 5000) {
      return NextResponse.json({ error: "Import limited to 5000 rows per file" }, { status: 400 });
    }

    const effectiveMapping: Record<string, CrmImportField> = autoMapCsvHeaders(headers, rows.slice(0, 15));
    if (columnMapping && typeof columnMapping === "object") {
      for (const h of headers) {
        const requested = columnMapping[h];
        if (requested && VALID_IMPORT_FIELDS.has(requested)) {
          effectiveMapping[h] = requested;
        }
      }
    }

    const source = VALID_SOURCES.includes(defaultSource as LeadSource)
      ? (defaultSource as LeadSource)
      : "OLD_CUSTOMER_DATA";

    let skipped = 0;
    const errors: string[] = [];
    const leadBatch: Prisma.LeadCreateManyInput[] = [];
    const activityBatch: Prisma.LeadActivityCreateManyInput[] = [];

    for (let i = 0; i < rows.length; i++) {
      const extracted = extractLeadFromCsvRow(rows[i], effectiveMapping);
      if (!extracted) {
        skipped++;
        errors.push(`Row ${i + 2}: missing name, company, and phone, skipped`);
        continue;
      }

      const id = crypto.randomUUID();

      leadBatch.push({
        id,
        name: extracted.name,
        email: extracted.email,
        phone: extracted.phone,
        companyName: extracted.companyName,
        city: extracted.city,
        requirements: extracted.requirements,
        quantity: extracted.quantity,
        expectedValue: extracted.expectedValue,
        notes: extracted.notes,
        source,
        sourceDetail: "CSV Import",
        assignedToId: defaultAssignedToId || null,
        createdById: auth.context.employee.id,
      });

      activityBatch.push({
        leadId: id,
        type: "IMPORTED",
        note: `Imported via CSV by ${auth.context.employee.name}`,
        employeeId: auth.context.employee.id,
        employeeName: auth.context.employee.name,
      });
    }

    const CHUNK_SIZE = 500;
    let created = 0;
    for (let offset = 0; offset < leadBatch.length; offset += CHUNK_SIZE) {
      const leadsChunk = leadBatch.slice(offset, offset + CHUNK_SIZE);
      const activitiesChunk = activityBatch.slice(offset, offset + CHUNK_SIZE);
      await prisma.$transaction([
        prisma.lead.createMany({ data: leadsChunk }),
        prisma.leadActivity.createMany({ data: activitiesChunk }),
      ]);
      created += leadsChunk.length;
    }

    return NextResponse.json({
      success: true,
      created,
      skipped,
      totalRows: rows.length,
      errors: errors.slice(0, 50),
    });
  } catch (error: any) {
    console.error("[CRM_IMPORT_LEADS_ERROR]", error);
    return NextResponse.json({ error: error.message || "Failed to import leads" }, { status: 500 });
  }
}
