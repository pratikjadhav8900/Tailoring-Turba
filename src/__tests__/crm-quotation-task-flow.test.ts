import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockOpsAuth, mockCrmAuth, mockPrisma } = vi.hoisted(() => {
  const prismaMock: any = {
    leadTask: {
      findUnique: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
    },
    leadTaskAttachment: {
      create: vi.fn(),
      findUnique: vi.fn(),
    },
    leadActivity: {
      create: vi.fn(),
    },
    lead: {
      update: vi.fn(),
    },
    opsNotification: {
      create: vi.fn(),
      findMany: vi.fn(),
    },
    $transaction: vi.fn(async (cb: any) => cb(prismaMock)),
  };
  return {
    mockOpsAuth: vi.fn(),
    mockCrmAuth: vi.fn(),
    mockPrisma: prismaMock,
  };
});

vi.mock("@/lib/ops/auth", () => ({
  requireOpsAuth: () => mockOpsAuth(),
}));

vi.mock("@/lib/crm/auth", () => ({
  requireCrmAuth: () => mockCrmAuth(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}));

vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, remaining: 19, retryAfterSeconds: 0 })),
}));

import {
  sanitizeAttachmentFileName,
  extractAttachmentFileName,
  getAttachmentDownloadHref,
  getAttachmentViewHref,
} from "@/lib/attachment-utils";
import { POST as uploadOpsTaskAttachment } from "@/app/api/ops/sales-tasks/[taskId]/attachments/route";
import { PATCH as patchOpsSalesTask } from "@/app/api/ops/sales-tasks/[taskId]/route";
import { GET as getCrmNotifications } from "@/app/api/crm/notifications/route";
import { GET as downloadTaskAttachment } from "@/app/api/task-attachments/[attachmentId]/route";

describe("CRM Quotation Task Handoff, PDF Upload & Download Flow", () => {
  const maheshContext = {
    employee: { id: "emp-mahesh", name: "Mahesh Ghavale", employeeCode: "TT004", department: null, roleTitle: "Worker" },
    userRole: "EMPLOYEE",
  };
  const pratikContext = {
    employee: { id: "emp-pratik", name: "Pratik Jadhav", employeeCode: "TT003", department: "SALES", roleTitle: "Sales, Marketing & Software Developer" },
    userRole: "ADMIN",
  };
  const ajayContext = {
    employee: { id: "emp-ajay", name: "Ajay", employeeCode: "TT005", department: null, roleTitle: "Worker" },
    userRole: "EMPLOYEE",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.CLOUDINARY_CLOUD_NAME;
    delete process.env.CLOUDINARY_API_KEY;
    delete process.env.CLOUDINARY_API_SECRET;
  });

  it("formats readable filenames and same-origin download URLs", () => {
    expect(sanitizeAttachmentFileName("Aromas Quote (Final).pdf", "application/pdf")).toBe(
      "Aromas_Quote_(Final).pdf"
    );
    const internalUrl = "/api/task-attachments/att-1?name=Aromas_Quote.pdf";
    expect(extractAttachmentFileName(internalUrl)).toBe("Aromas_Quote.pdf");
    expect(getAttachmentViewHref(internalUrl, "task-1")).toBe(internalUrl);
    expect(getAttachmentDownloadHref(internalUrl, "task-1")).toBe(
      "/api/task-attachments/att-1?name=Aromas_Quote.pdf&download=1"
    );

    const legacyCloudinaryUrl = "https://res.cloudinary.com/demo/image/upload/v1/crm_task_attachments/abc.pdf";
    expect(getAttachmentDownloadHref(legacyCloudinaryUrl, "task-1")).toBe(
      `/api/task-attachments/proxy?taskId=task-1&url=${encodeURIComponent(legacyCloudinaryUrl)}&download=1`
    );
  });

  it("lets assignee Mahesh upload a quotation PDF while blocking unassigned workers", async () => {
    const pdfBytes = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF");
    const makeRequest = () => {
      const formData = new FormData();
      formData.append("file", new File([pdfBytes], "Aromas Quote.pdf", { type: "application/pdf" }));
      return new NextRequest("http://localhost:3000/api/ops/sales-tasks/task-q1/attachments", {
        method: "POST",
        body: formData,
      });
    };

    mockPrisma.leadTask.findUnique.mockResolvedValue({
      id: "task-q1",
      assignedToId: "emp-mahesh",
    });

    mockOpsAuth.mockResolvedValueOnce({ context: ajayContext });
    const forbiddenRes = await uploadOpsTaskAttachment(makeRequest(), { params: { taskId: "task-q1" } });
    expect(forbiddenRes.status).toBe(403);

    mockOpsAuth.mockResolvedValueOnce({ context: maheshContext });
    mockPrisma.leadTaskAttachment.create.mockResolvedValueOnce({
      id: "att-1",
      fileName: "Aromas_Quote.pdf",
      storageUrl: null,
    });

    const okRes = await uploadOpsTaskAttachment(makeRequest(), { params: { taskId: "task-q1" } });
    expect(okRes.status).toBe(200);
    const body = await okRes.json();
    expect(body.success).toBe(true);
    expect(body.fileName).toBe("Aromas_Quote.pdf");
    expect(body.url).toBe("/api/task-attachments/att-1?name=Aromas_Quote.pdf");
    expect(mockPrisma.leadTaskAttachment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          taskId: "task-q1",
          fileName: "Aromas_Quote.pdf",
          mimeType: "application/pdf",
          uploadedById: "emp-mahesh",
        }),
      })
    );
  });

  it("requires an uploaded quote file on SEND_QUOTATION completion and notifies Pratik with attachments", async () => {
    mockOpsAuth.mockResolvedValue({ context: maheshContext });
    mockPrisma.leadTask.findUnique.mockResolvedValue({
      id: "task-q1",
      leadId: "lead-1",
      type: "SEND_QUOTATION",
      title: "Create Quotation for Aromas Cafe",
      assignedToId: "emp-mahesh",
      createdById: "emp-pratik",
      completionNotes: null,
      attachments: [],
      lead: { id: "lead-1", name: "Aromas Cafe", assignedToId: "emp-pratik" },
    });

    const missingFileReq = new NextRequest("http://localhost:3000/api/ops/sales-tasks/task-q1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "COMPLETED" }),
    });
    const badRes = await patchOpsSalesTask(missingFileReq, { params: { taskId: "task-q1" } });
    expect(badRes.status).toBe(400);

    const attachmentUrl = "/api/task-attachments/att-1?name=Aromas_Quote.pdf";
    mockPrisma.leadTask.update.mockResolvedValueOnce({
      id: "task-q1",
      leadId: "lead-1",
      title: "Create Quotation for Aromas Cafe",
      status: "COMPLETED",
      attachments: [attachmentUrl],
      assignedTo: { id: "emp-mahesh", name: "Mahesh Ghavale" },
      lead: { id: "lead-1", name: "Aromas Cafe" },
    });

    const validReq = new NextRequest("http://localhost:3000/api/ops/sales-tasks/task-q1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: "COMPLETED",
        completionNotes: "Sent 200 pcs quote",
        attachments: [attachmentUrl],
      }),
    });
    const okRes = await patchOpsSalesTask(validReq, { params: { taskId: "task-q1" } });
    expect(okRes.status).toBe(200);
    expect(mockPrisma.opsNotification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: "CRM_TASK_COMPLETED",
          metadata: expect.objectContaining({
            targetEmployeeId: "emp-pratik",
            leadId: "lead-1",
            leadTaskId: "task-q1",
            attachments: [attachmentUrl],
          }),
        }),
      })
    );
  });

  it("includes attachment download metadata in CRM notifications and serves downloadable PDF bytes", async () => {
    const attachmentUrl = "/api/task-attachments/att-1?name=Aromas_Quote.pdf";
    mockCrmAuth.mockResolvedValue({ context: pratikContext });
    mockPrisma.opsNotification.findMany.mockResolvedValueOnce([
      {
        id: "notif-1",
        type: "CRM_TASK_COMPLETED",
        title: "Task Completed: Create Quotation",
        message: "Mahesh Ghavale marked it done.",
        actorName: "Mahesh Ghavale",
        readBy: [],
        createdAt: new Date("2026-12-02T10:00:00Z"),
        metadata: {
          targetEmployeeId: "emp-pratik",
          leadId: "lead-1",
          leadTaskId: "task-q1",
          attachments: [attachmentUrl],
        },
      },
    ]);

    const notifRes = await getCrmNotifications(new NextRequest("http://localhost:3000/api/crm/notifications"));
    expect(notifRes.status).toBe(200);
    const notifJson = await notifRes.json();
    expect(notifJson.notifications).toHaveLength(1);
    expect(notifJson.notifications[0].leadTaskId).toBe("task-q1");
    expect(notifJson.notifications[0].attachments).toEqual([attachmentUrl]);

    const pdfBytes = Buffer.from("%PDF-1.4\nQuote PDF");
    mockPrisma.leadTaskAttachment.findUnique.mockResolvedValue({
      id: "att-1",
      fileName: "Aromas_Quote.pdf",
      mimeType: "application/pdf",
      sizeBytes: pdfBytes.length,
      storageUrl: null,
      data: pdfBytes,
      task: {
        id: "task-q1",
        assignedToId: "emp-mahesh",
        createdById: "emp-pratik",
        lead: { assignedToId: "emp-pratik" },
      },
    });

    mockOpsAuth.mockResolvedValueOnce({ context: ajayContext });
    const denied = await downloadTaskAttachment(
      new NextRequest("http://localhost:3000/api/task-attachments/att-1?download=1"),
      { params: { attachmentId: "att-1" } }
    );
    expect(denied.status).toBe(403);

    mockOpsAuth.mockResolvedValueOnce({ context: pratikContext });
    const dlRes = await downloadTaskAttachment(
      new NextRequest("http://localhost:3000/api/task-attachments/att-1?download=1"),
      { params: { attachmentId: "att-1" } }
    );
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get("content-type")).toBe("application/pdf");
    expect(dlRes.headers.get("content-disposition")).toBe('attachment; filename="Aromas_Quote.pdf"');
  });
});
