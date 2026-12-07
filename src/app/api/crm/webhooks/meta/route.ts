import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { ingestInboundLead } from "@/lib/crm/inbound-leads";

export const dynamic = "force-dynamic";

const GRAPH_API_VERSION = process.env.META_GRAPH_API_VERSION || "v21.0";

// Meta's standard question keys that map onto Lead columns; every other answer goes into requirements.
const MAPPED_KEYS = new Set([
  "full_name",
  "first_name",
  "last_name",
  "email",
  "work_email",
  "phone_number",
  "work_phone_number",
  "company_name",
  "city",
]);

const PLATFORM_LABELS: Record<string, string> = {
  fb: "Facebook",
  ig: "Instagram",
  msg: "Messenger",
  wa: "WhatsApp",
};

// Meta's one-time webhook handshake (Meta App Dashboard > Webhooks > Lead Ads).
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (mode === "subscribe" && token === process.env.META_WEBHOOK_VERIFY_TOKEN) {
    return new NextResponse(challenge || "", { status: 200 });
  }
  return NextResponse.json({ error: "Verification failed" }, { status: 403 });
}

async function graphGet(path: string, fields: string, accessToken: string): Promise<any | null> {
  const url = new URL(`https://graph.facebook.com/${GRAPH_API_VERSION}/${path}`);
  url.searchParams.set("fields", fields);
  url.searchParams.set("access_token", accessToken);
  const res = await fetch(url);
  if (!res.ok) {
    console.warn(`[CRM_META_WEBHOOK] Graph GET /${path} failed (${res.status}): ${await res.text()}`);
    return null;
  }
  return res.json();
}

function humanizeKey(key: string) {
  const text = key.replace(/_/g, " ").replace(/\s+/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

async function fetchLeadFromGraph(leadgenId: string, formIdHint?: string) {
  const accessToken = process.env.META_PAGE_ACCESS_TOKEN;
  if (!accessToken) {
    console.warn("[CRM_META_WEBHOOK] META_PAGE_ACCESS_TOKEN is not configured; saving lead without contact details.");
    return null;
  }

  // Ad/adset/campaign names need ads permissions the Page token may not carry — retry
  // without them rather than lose the contact details.
  const lead =
    (await graphGet(
      leadgenId,
      "field_data,form_id,ad_id,ad_name,adset_name,campaign_id,campaign_name,platform",
      accessToken
    )) ?? (await graphGet(leadgenId, "field_data,form_id,ad_id,campaign_id,platform", accessToken));
  if (!lead) return null;

  const formId: string | undefined = lead.form_id || formIdHint;
  const form = formId ? await graphGet(formId, "name,questions{key,label}", accessToken) : null;
  const labels = new Map<string, string>();
  for (const q of form?.questions || []) {
    if (q?.key && q?.label) labels.set(q.key, q.label);
  }

  const answers: Record<string, string> = {};
  for (const f of lead.field_data || []) {
    const value = (Array.isArray(f.values) ? f.values : [f.values]).filter(Boolean).join(", ");
    if (f.name && value) answers[f.name] = value;
  }

  const extraAnswers = Object.entries(answers)
    .filter(([key]) => !MAPPED_KEYS.has(key))
    .map(([key, value]) => `${labels.get(key) || humanizeKey(key)}: ${value}`);

  return {
    name: answers.full_name || [answers.first_name, answers.last_name].filter(Boolean).join(" "),
    email: answers.email || answers.work_email,
    phone: answers.phone_number || answers.work_phone_number,
    companyName: answers.company_name,
    city: answers.city,
    requirements: extraAnswers.join("\n"),
    answers,
    formId,
    formName: form?.name as string | undefined,
    adId: lead.ad_id as string | undefined,
    adName: lead.ad_name as string | undefined,
    adsetName: lead.adset_name as string | undefined,
    campaignId: lead.campaign_id as string | undefined,
    campaignName: lead.campaign_name as string | undefined,
    platform: lead.platform as string | undefined,
  };
}

export async function POST(req: NextRequest) {
  try {
    // SECURITY: verify Meta's HMAC-SHA256 payload signature before trusting anything in
    // the body — otherwise anyone who found this URL could POST fake leads into the pipeline.
    const rawBody = await req.text();
    const configuredSecret = process.env.META_APP_SECRET;
    if (!configuredSecret) {
      console.error("[CRM_META_WEBHOOK] META_APP_SECRET is not configured.");
      return NextResponse.json({ success: false }, { status: 200 }); // 200 so Meta doesn't disable the subscription
    }
    const signatureHeader = req.headers.get("x-hub-signature-256") || "";
    const expectedSignature =
      "sha256=" + crypto.createHmac("sha256", configuredSecret).update(rawBody).digest("hex");
    const incomingBuffer = Buffer.from(signatureHeader);
    const expectedBuffer = Buffer.from(expectedSignature);
    if (
      incomingBuffer.length !== expectedBuffer.length ||
      !crypto.timingSafeEqual(incomingBuffer, expectedBuffer)
    ) {
      console.warn("[CRM_META_WEBHOOK] Invalid or missing X-Hub-Signature-256.");
      return NextResponse.json({ success: false }, { status: 200 }); // 200 so Meta doesn't disable the subscription
    }

    const body = JSON.parse(rawBody);

    // Meta sends a batch of entry[].changes[] for page leadgen events.
    const entries = Array.isArray(body.entry) ? body.entry : [];
    let created = 0;

    for (const entry of entries) {
      for (const change of entry.changes || []) {
        if (change.field !== "leadgen") continue;
        const leadgenId = String(change.value?.leadgen_id || "");
        if (!leadgenId) continue;

        // Meta retries deliveries — skip the Graph round-trips for a lead we already have.
        const existing = await prisma.lead.findFirst({
          where: { source: "META_ADS", externalLeadId: leadgenId },
          select: { id: true },
        });
        if (existing) continue;

        const details = await fetchLeadFromGraph(leadgenId, change.value?.form_id);
        const platformLabel = details?.platform
          ? PLATFORM_LABELS[details.platform] || details.platform
          : null;
        const formLabel = details?.formName ? `"${details.formName}"` : "a Meta lead form";
        const activityNote = [
          `Submitted ${formLabel}${platformLabel ? ` on ${platformLabel}` : ""}.`,
          details?.requirements,
        ]
          .filter(Boolean)
          .join("\n");

        const result = await ingestInboundLead({
          name: details?.name,
          email: details?.email,
          phone: details?.phone,
          companyName: details?.companyName,
          city: details?.city,
          requirements: details?.requirements,
          source: "META_ADS",
          sourceDetail: [details?.campaignName || details?.formName || "Meta Lead Ads", platformLabel]
            .filter(Boolean)
            .join(" · "),
          externalLeadId: leadgenId,
          activityType: "NOTE",
          activityNote,
          activityExternalId: leadgenId,
          metadata: {
            channel: "meta_lead_ads",
            leadgenId,
            formId: details?.formId ?? change.value?.form_id ?? null,
            formName: details?.formName ?? null,
            adId: details?.adId ?? change.value?.ad_id ?? null,
            adName: details?.adName ?? null,
            adsetName: details?.adsetName ?? null,
            campaignId: details?.campaignId ?? null,
            campaignName: details?.campaignName ?? null,
            platform: details?.platform ?? null,
            answers: details?.answers ?? null,
            raw: change.value,
          },
        });
        if (result.created) created++;
      }
    }

    return NextResponse.json({ success: true, created });
  } catch (error: any) {
    console.error("[CRM_META_WEBHOOK_ERROR]", error);
    // Always 200 so Meta doesn't disable the subscription after a transient error.
    return NextResponse.json({ success: false }, { status: 200 });
  }
}
