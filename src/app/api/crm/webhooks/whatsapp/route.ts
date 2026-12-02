import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { ingestInboundLead } from "@/lib/crm/inbound-leads";

export const dynamic = "force-dynamic";

// Meta's one-time webhook handshake (Meta App Dashboard > Webhooks > WhatsApp Business Account).
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (mode === "subscribe" && token === process.env.META_WHATSAPP_WEBHOOK_VERIFY_TOKEN) {
    return new NextResponse(challenge || "", { status: 200 });
  }
  return NextResponse.json({ error: "Verification failed" }, { status: 403 });
}

const STATUS_MAP: Record<string, { status: "DELIVERED" | "READ" | "FAILED"; field: "deliveredAt" | "readAt" | "failedAt" }> = {
  delivered: { status: "DELIVERED", field: "deliveredAt" },
  read: { status: "READ", field: "readAt" },
  failed: { status: "FAILED", field: "failedAt" },
};

function extractWhatsAppMessageSummary(msg: any): string | null {
  const type = String(msg?.type || "");
  if (type === "reaction" || type === "system" || type === "unsupported") {
    return null;
  }
  if (type === "text" && msg.text?.body) {
    return String(msg.text.body).trim();
  }
  if (type === "button" && msg.button?.text) {
    return String(msg.button.text).trim();
  }
  if (type === "interactive") {
    const reply =
      msg.interactive?.button_reply?.title ||
      msg.interactive?.list_reply?.title ||
      msg.interactive?.nfm_reply?.body;
    if (reply) return String(reply).trim();
  }
  if (type === "image") {
    return msg.image?.caption ? `[Image] ${msg.image.caption}` : "[Image attachment]";
  }
  if (type === "document") {
    const filename = msg.document?.filename || "file";
    return msg.document?.caption ? `[Document: ${filename}] ${msg.document.caption}` : `[Document: ${filename}]`;
  }
  if (type === "video") {
    return msg.video?.caption ? `[Video] ${msg.video.caption}` : "[Video attachment]";
  }
  if (type === "audio") {
    return "[Voice / Audio message]";
  }
  if (type === "location") {
    const label = msg.location?.name || (msg.location ? `${msg.location.latitude}, ${msg.location.longitude}` : "");
    return label ? `[Location: ${label}]` : "[Location]";
  }
  if (type === "contacts") {
    return "[Shared contact]";
  }
  return `[WhatsApp ${type || "message"}]`;
}

/**
 * Handles both:
 * 1. Delivery-status updates (`statuses[]`) for outbound WhatsApp broadcasts.
 * 2. Inbound WhatsApp messages (`messages[]` — direct chats and Click-to-WhatsApp ads),
 *    creating or updating a CRM Lead and logging an inbound WHATSAPP activity.
 */
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const configuredSecret = process.env.META_WHATSAPP_APP_SECRET;
    if (!configuredSecret) {
      console.error("[WHATSAPP_WEBHOOK] META_WHATSAPP_APP_SECRET is not configured.");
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
      console.warn("[WHATSAPP_WEBHOOK] Invalid or missing X-Hub-Signature-256.");
      return NextResponse.json({ success: false }, { status: 200 });
    }

    const body = JSON.parse(rawBody);
    const entries = Array.isArray(body.entry) ? body.entry : [];
    let updated = 0;
    let leadsCreated = 0;
    let messagesLogged = 0;

    for (const entry of entries) {
      for (const change of entry.changes || []) {
        if (change.field !== "messages") continue;
        const statuses = change.value?.statuses || [];

        for (const statusUpdate of statuses) {
          const mapped = STATUS_MAP[statusUpdate.status as string];
          if (!mapped || !statusUpdate.id) continue;

          const result = await prisma.whatsAppBroadcastRecipient.updateMany({
            where: { waMessageId: statusUpdate.id },
            data: {
              status: mapped.status,
              [mapped.field]: new Date(),
              ...(mapped.status === "FAILED"
                ? { errorMessage: statusUpdate.errors?.[0]?.title || "Delivery failed" }
                : {}),
            },
          });
          updated += result.count;
        }

        const contacts = Array.isArray(change.value?.contacts) ? change.value.contacts : [];
        const contactNames = new Map<string, string>();
        for (const c of contacts) {
          if (c?.wa_id && c?.profile?.name) {
            contactNames.set(String(c.wa_id), String(c.profile.name));
          }
        }

        const messages = Array.isArray(change.value?.messages) ? change.value.messages : [];
        for (const msg of messages) {
          if (!msg?.from || !msg?.id) continue;
          const summary = extractWhatsAppMessageSummary(msg);
          if (!summary) continue;

          const waId = String(msg.from).trim();
          const e164Phone = waId.startsWith("+") ? waId : `+${waId}`;
          const contactName = contactNames.get(waId) || null;
          const referral = msg.referral || null;
          const sourceDetail = referral
            ? `Click-to-WhatsApp Ad${referral.headline ? `: ${referral.headline}` : ""}`
            : "Inbound WhatsApp";

          const result = await ingestInboundLead({
            name: contactName,
            phone: e164Phone,
            requirements: summary,
            source: "WHATSAPP",
            sourceDetail,
            externalLeadId: String(msg.id),
            activityType: "WHATSAPP",
            activityNote: summary,
            activityExternalId: String(msg.id),
            metadata: {
              direction: "inbound",
              waId,
              waMessageId: String(msg.id),
              messageType: msg.type || "text",
              timestamp: msg.timestamp || null,
              referral,
            },
          });

          if (result.created) leadsCreated++;
          if (!result.deduplicated) messagesLogged++;
        }
      }
    }

    return NextResponse.json({ success: true, updated, leadsCreated, messagesLogged });
  } catch (error: any) {
    console.error("[WHATSAPP_WEBHOOK_ERROR]", error);
    return NextResponse.json({ success: false }, { status: 200 });
  }
}
