import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import crypto from "crypto";

vi.mock("@/lib/prisma", () => {
  const mockPrisma: any = {
    inquiry: { create: vi.fn() },
    lead: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    leadActivity: {
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    whatsAppBroadcastRecipient: {
      updateMany: vi.fn(),
    },
    $transaction: vi.fn(async (arg: any) => {
      if (Array.isArray(arg)) return Promise.all(arg);
      if (typeof arg === "function") return arg(mockPrisma);
      return arg;
    }),
  };
  return { prisma: mockPrisma };
});

vi.mock("@/lib/mail", () => ({
  sendMail: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock("@/lib/pdf", () => ({
  generateInvoicePdf: vi.fn().mockResolvedValue(Buffer.from("pdf")),
}));

import { prisma } from "@/lib/prisma";
import { ingestInboundLead, buildPhoneCandidates } from "@/lib/crm/inbound-leads";
import { POST as whatsappWebhookPost } from "@/app/api/crm/webhooks/whatsapp/route";
import { POST as metaWebhookPost } from "@/app/api/crm/webhooks/meta/route";
import { POST as contactPost } from "@/app/api/contact/route";
import { resetRateLimitStores } from "@/lib/rate-limit";

describe("CRM Inbound Lead Ingestion (Website & WhatsApp)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitStores();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("buildPhoneCandidates expands Indian E.164 and 10-digit formats", () => {
    const res = buildPhoneCandidates("9876543210");
    expect(res.storedPhone).toBe("+919876543210");
    expect(res.candidates).toEqual(
      expect.arrayContaining(["9876543210", "+919876543210", "919876543210", "09876543210"])
    );
  });

  it("ingestInboundLead creates a new Lead + LeadActivity and normalizes phone", async () => {
    (prisma.lead.findFirst as any).mockResolvedValue(null);
    (prisma.lead.create as any).mockResolvedValue({ id: "lead_1" });
    (prisma.leadActivity.create as any).mockResolvedValue({ id: "act_1" });

    const res = await ingestInboundLead({
      name: "Asha Apparels",
      phone: "9876543210",
      email: "asha@example.com",
      requirements: "500 polo t-shirts",
      source: "WEBSITE",
      sourceDetail: "Website Contact Form",
      activityType: "EMAIL",
      activityNote: "500 polo t-shirts",
    });

    expect(res).toEqual({ leadId: "lead_1", created: true, deduplicated: false });
    expect(prisma.lead.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "Asha Apparels",
          phone: "+919876543210",
          email: "asha@example.com",
          source: "WEBSITE",
        }),
      })
    );
    expect(prisma.leadActivity.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          leadId: "lead_1",
          type: "EMAIL",
          note: "500 polo t-shirts",
        }),
      })
    );
  });

  it("ingestInboundLead attaches activity to existing Lead matched by phone and backfills missing name", async () => {
    (prisma.lead.findFirst as any)
      .mockResolvedValueOnce(null) // externalLeadId lookup
      .mockResolvedValueOnce({
        id: "lead_existing",
        name: "9876543210",
        phone: "9876543210",
        email: null,
        companyName: null,
        requirements: null,
        quantity: null,
        expectedValue: null,
      });
    (prisma.leadActivity.findFirst as any).mockResolvedValue(null);
    (prisma.lead.update as any).mockResolvedValue({ id: "lead_existing" });
    (prisma.leadActivity.create as any).mockResolvedValue({ id: "act_2" });

    const res = await ingestInboundLead({
      name: "Rohan",
      phone: "+919876543210",
      requirements: "Need hoodies quote",
      source: "WHATSAPP",
      sourceDetail: "Inbound WhatsApp",
      externalLeadId: "wamid.123",
      activityType: "WHATSAPP",
      activityNote: "Need hoodies quote",
      activityExternalId: "wamid.123",
    });

    expect(res).toEqual({ leadId: "lead_existing", created: false, deduplicated: false });
    expect(prisma.lead.create).not.toHaveBeenCalled();
    expect(prisma.lead.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "lead_existing" },
        data: expect.objectContaining({
          name: "Rohan",
          requirements: "Need hoodies quote",
        }),
      })
    );
  });

  it("ingestInboundLead deduplicates repeated WhatsApp message retries by activityExternalId", async () => {
    (prisma.lead.findFirst as any).mockResolvedValueOnce({ id: "lead_existing" });
    (prisma.leadActivity.findFirst as any).mockResolvedValueOnce({ id: "act_dup" });

    const res = await ingestInboundLead({
      name: "Rohan",
      phone: "+919876543210",
      source: "WHATSAPP",
      externalLeadId: "wamid.123",
      activityType: "WHATSAPP",
      activityNote: "Hello",
      activityExternalId: "wamid.123",
    });

    expect(res).toEqual({ leadId: "lead_existing", created: false, deduplicated: true });
    expect(prisma.leadActivity.create).not.toHaveBeenCalled();
  });

  it("WhatsApp webhook processes inbound Click-to-WhatsApp message, status update, and skips reactions", async () => {
    const secret = "test_wa_secret";
    process.env.META_WHATSAPP_APP_SECRET = secret;

    const payload = JSON.stringify({
      entry: [
        {
          changes: [
            {
              field: "messages",
              value: {
                contacts: [{ wa_id: "919811223344", profile: { name: "Kabir Bistro" } }],
                messages: [
                  {
                    from: "919811223344",
                    id: "wamid.inbound1",
                    timestamp: "1733123456",
                    type: "text",
                    text: { body: "Hi, quote for 200 chef aprons" },
                    referral: {
                      source_type: "ad",
                      source_id: "ad_999",
                      headline: "Custom Hospitality Uniforms",
                    },
                  },
                  {
                    from: "919811223344",
                    id: "wamid.react1",
                    type: "reaction",
                    reaction: { emoji: "👍" },
                  },
                ],
                statuses: [{ id: "wamid.outbound1", status: "delivered" }],
              },
            },
          ],
        },
      ],
    });

    const sig = "sha256=" + crypto.createHmac("sha256", secret).update(payload).digest("hex");

    (prisma.whatsAppBroadcastRecipient.updateMany as any).mockResolvedValue({ count: 1 });
    (prisma.lead.findFirst as any).mockResolvedValue(null);
    (prisma.lead.create as any).mockResolvedValue({ id: "lead_wa_1" });
    (prisma.leadActivity.create as any).mockResolvedValue({ id: "act_wa_1" });

    const req = new Request("http://localhost:3000/api/crm/webhooks/whatsapp", {
      method: "POST",
      headers: { "x-hub-signature-256": sig },
      body: payload,
    });

    const res = await whatsappWebhookPost(req as any);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data).toEqual({
      success: true,
      updated: 1,
      leadsCreated: 1,
      messagesLogged: 1,
    });
    expect(prisma.lead.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "Kabir Bistro",
          phone: "+919811223344",
          source: "WHATSAPP",
          sourceDetail: "Click-to-WhatsApp Ad: Custom Hospitality Uniforms",
          requirements: "Hi, quote for 200 chef aprons",
        }),
      })
    );
  });

  function signedMetaLeadgenRequest(secret: string) {
    const payload = JSON.stringify({
      object: "page",
      entry: [
        {
          id: "page_1",
          changes: [
            {
              field: "leadgen",
              value: { leadgen_id: "lg_1", form_id: "form_1", page_id: "page_1", ad_id: "ad_1" },
            },
          ],
        },
      ],
    });
    const sig = "sha256=" + crypto.createHmac("sha256", secret).update(payload).digest("hex");
    return new Request("http://localhost:3000/api/crm/webhooks/meta", {
      method: "POST",
      headers: { "x-hub-signature-256": sig },
      body: payload,
    });
  }

  const graphLead = {
    form_id: "form_1",
    ad_id: "ad_1",
    campaign_id: "camp_1",
    platform: "ig",
    field_data: [
      { name: "full_name", values: ["Meera Shah"] },
      { name: "email", values: ["meera@example.com"] },
      { name: "phone_number", values: ["+919812345678"] },
      { name: "city", values: ["Pune"] },
      { name: "how_many_pieces_do_you_need?", values: ["100-250"] },
      { name: "which_product?", values: ["Hoodies"] },
    ],
  };
  const graphForm = {
    name: "Tshirt - Hoodies",
    questions: [{ key: "how_many_pieces_do_you_need?", label: "How many pieces do you need?" }],
  };

  it("Meta webhook saves every form answer, city, and the campaign name", async () => {
    process.env.META_APP_SECRET = "test_meta_secret";
    process.env.META_PAGE_ACCESS_TOKEN = "page_token";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ...graphLead, ad_name: "Hoodie Ad", campaign_name: "Winter Hoodies" })
        )
      )
      .mockResolvedValueOnce(new Response(JSON.stringify(graphForm)));
    vi.stubGlobal("fetch", fetchMock);

    (prisma.lead.findFirst as any).mockResolvedValue(null);
    (prisma.lead.create as any).mockResolvedValue({ id: "lead_meta_1" });
    (prisma.leadActivity.create as any).mockResolvedValue({ id: "act_meta_1" });

    const res = await metaWebhookPost(signedMetaLeadgenRequest("test_meta_secret") as any);

    expect(await res.json()).toEqual({ success: true, created: 1 });
    expect(prisma.lead.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "Meera Shah",
          email: "meera@example.com",
          phone: "+919812345678",
          city: "Pune",
          source: "META_ADS",
          externalLeadId: "lg_1",
          sourceDetail: "Winter Hoodies · Instagram",
          requirements: "How many pieces do you need?: 100-250\nWhich product?: Hoodies",
        }),
      })
    );
  });

  it("Meta webhook falls back to the form name when ad/campaign names aren't permitted", async () => {
    process.env.META_APP_SECRET = "test_meta_secret";
    process.env.META_PAGE_ACCESS_TOKEN = "page_token";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 200 } }), { status: 403 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(graphLead)))
      .mockResolvedValueOnce(new Response(JSON.stringify(graphForm)));
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "warn").mockImplementation(() => {});

    (prisma.lead.findFirst as any).mockResolvedValue(null);
    (prisma.lead.create as any).mockResolvedValue({ id: "lead_meta_2" });
    (prisma.leadActivity.create as any).mockResolvedValue({ id: "act_meta_2" });

    await metaWebhookPost(signedMetaLeadgenRequest("test_meta_secret") as any);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(prisma.lead.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "Meera Shah",
          sourceDetail: "Tshirt - Hoodies · Instagram",
        }),
      })
    );
  });

  it("POST /api/contact creates both Inquiry and plain-text WEBSITE CRM Lead", async () => {
    (prisma.inquiry.create as any).mockResolvedValue({ id: "inq_1" });
    (prisma.lead.findFirst as any).mockResolvedValue(null);
    (prisma.lead.create as any).mockResolvedValue({ id: "lead_web_1" });
    (prisma.leadActivity.create as any).mockResolvedValue({ id: "act_web_1" });

    const req = new Request("http://localhost:3000/api/contact", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "10.0.0.99",
      },
      body: JSON.stringify({
        name: "Riya & Co",
        email: "riya@example.com",
        phone: "9876543210",
        company: "Riya Hospitality",
        quantity: 250,
        message: "Need custom hoodies & tees",
      }),
    });

    const res = await contactPost(req as any);
    expect(res.status).toBe(200);
    expect(prisma.inquiry.create).toHaveBeenCalledTimes(1);
    expect(prisma.lead.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "Riya & Co",
          email: "riya@example.com",
          phone: "+919876543210",
          companyName: "Riya Hospitality",
          quantity: 250,
          requirements: "Need custom hoodies & tees",
          source: "WEBSITE",
        }),
      })
    );
  });
});
