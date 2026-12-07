import type { LeadActivityType, LeadSource, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { validateAndNormalizePhone } from "@/lib/phone";

export interface IngestInboundLeadInput {
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  companyName?: string | null;
  city?: string | null;
  requirements?: string | null;
  quantity?: number | null;
  expectedValue?: number | null;
  source: LeadSource;
  sourceDetail?: string | null;
  externalLeadId?: string | null;
  activityType: LeadActivityType;
  activityNote: string;
  activityExternalId?: string | null;
  metadata?: Record<string, unknown>;
}

export interface IngestInboundLeadResult {
  leadId: string;
  created: boolean;
  deduplicated: boolean;
}

/**
 * Builds exact phone candidates for deduplication (E.164 + national 10-digit forms for IN)
 * so an inbound WhatsApp message (`+919876543210`) matches a CSV/website lead (`9876543210`).
 */
export function buildPhoneCandidates(rawPhone?: string | null): {
  storedPhone: string | null;
  candidates: string[];
} {
  const trimmed = rawPhone?.trim() || "";
  if (!trimmed) return { storedPhone: null, candidates: [] };

  const set = new Set<string>([trimmed]);
  const { isValid, normalized } = validateAndNormalizePhone(trimmed, "IN");

  if (isValid && normalized) {
    set.add(normalized);
    if (normalized.startsWith("+91") && normalized.length === 13) {
      const local10 = normalized.slice(3);
      set.add(local10);
      set.add(`91${local10}`);
      set.add(`0${local10}`);
    }
    return { storedPhone: normalized, candidates: Array.from(set) };
  }

  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 10) {
    set.add(`+91${digits}`);
    set.add(`91${digits}`);
  }
  return { storedPhone: trimmed, candidates: Array.from(set) };
}

/**
 * Shared CRM lead ingestion helper used by inbound channels (Website quote forms,
 * inbound WhatsApp messages, etc.). Deduplicates by `(source, externalLeadId)` and
 * by normalized phone/email, and logs an activity entry on both create and match.
 */
export async function ingestInboundLead(
  input: IngestInboundLeadInput
): Promise<IngestInboundLeadResult> {
  const cleanName = input.name?.trim() || "";
  const cleanEmail = input.email?.trim() || "";
  const cleanCompany = input.companyName?.trim() || "";
  const cleanCity = input.city?.trim() || "";
  const cleanRequirements = input.requirements?.trim() || "";
  const { storedPhone, candidates: phoneCandidates } = buildPhoneCandidates(input.phone);

  const validQuantity =
    typeof input.quantity === "number" && Number.isFinite(input.quantity) && input.quantity > 0
      ? Math.round(input.quantity)
      : null;
  const validExpectedValue =
    typeof input.expectedValue === "number" &&
    Number.isFinite(input.expectedValue) &&
    input.expectedValue > 0
      ? input.expectedValue
      : null;

  const activityMeta: Record<string, unknown> = {
    ...(input.metadata || {}),
    ...(input.activityExternalId ? { externalMessageId: input.activityExternalId } : {}),
  };

  let existing = input.externalLeadId
    ? await prisma.lead.findFirst({
        where: { source: input.source, externalLeadId: input.externalLeadId },
      })
    : null;

  if (!existing && (phoneCandidates.length > 0 || cleanEmail)) {
    const matchConditions: Prisma.LeadWhereInput[] = [];
    if (phoneCandidates.length > 0) {
      matchConditions.push({ phone: { in: phoneCandidates } });
    }
    if (cleanEmail) {
      matchConditions.push({ email: { equals: cleanEmail, mode: "insensitive" } });
    }
    existing = await prisma.lead.findFirst({
      where: { OR: matchConditions },
      orderBy: { createdAt: "desc" },
    });
  }

  if (existing) {
    if (input.activityExternalId) {
      const alreadyLogged = await prisma.leadActivity.findFirst({
        where: {
          leadId: existing.id,
          metadata: { path: ["externalMessageId"], equals: input.activityExternalId },
        },
        select: { id: true },
      });
      if (alreadyLogged) {
        return { leadId: existing.id, created: false, deduplicated: true };
      }
    }

    const patch: Prisma.LeadUpdateInput = {};
    if (
      cleanName &&
      (!existing.name || existing.name === existing.phone || existing.name.endsWith(" Lead"))
    ) {
      patch.name = cleanName;
    }
    if (cleanEmail && !existing.email) patch.email = cleanEmail;
    if (storedPhone && !existing.phone) patch.phone = storedPhone;
    if (cleanCompany && !existing.companyName) patch.companyName = cleanCompany;
    if (cleanCity && !existing.city) patch.city = cleanCity;
    if (cleanRequirements && !existing.requirements) patch.requirements = cleanRequirements;
    if (validQuantity && !existing.quantity) patch.quantity = validQuantity;
    if (validExpectedValue && !existing.expectedValue) patch.expectedValue = validExpectedValue;

    await prisma.$transaction([
      ...(Object.keys(patch).length > 0
        ? [prisma.lead.update({ where: { id: existing.id }, data: patch })]
        : []),
      prisma.leadActivity.create({
        data: {
          leadId: existing.id,
          type: input.activityType,
          note: input.activityNote,
          employeeName: input.sourceDetail || "Inbound",
          metadata: activityMeta as Prisma.InputJsonValue,
        },
      }),
    ]);

    return { leadId: existing.id, created: false, deduplicated: false };
  }

  try {
    const createdLead = await prisma.$transaction(async (tx) => {
      const lead = await tx.lead.create({
        data: {
          name: cleanName || storedPhone || cleanEmail || "Inbound Lead",
          email: cleanEmail || null,
          phone: storedPhone || null,
          companyName: cleanCompany || null,
          city: cleanCity || null,
          requirements: cleanRequirements || null,
          quantity: validQuantity,
          expectedValue: validExpectedValue,
          source: input.source,
          sourceDetail: input.sourceDetail || null,
          externalLeadId: input.externalLeadId || null,
          metadata: input.metadata ? (input.metadata as Prisma.InputJsonValue) : undefined,
        },
      });

      await tx.leadActivity.create({
        data: {
          leadId: lead.id,
          type: input.activityType,
          note: input.activityNote,
          employeeName: input.sourceDetail || "Inbound",
          metadata: activityMeta as Prisma.InputJsonValue,
        },
      });

      return lead;
    });

    return { leadId: createdLead.id, created: true, deduplicated: false };
  } catch (err: any) {
    // Concurrent retry on the same (source, externalLeadId)
    if (err?.code === "P2002" && input.externalLeadId) {
      const winner = await prisma.lead.findFirst({
        where: { source: input.source, externalLeadId: input.externalLeadId },
        select: { id: true },
      });
      if (winner) {
        return { leadId: winner.id, created: false, deduplicated: true };
      }
    }
    throw err;
  }
}
