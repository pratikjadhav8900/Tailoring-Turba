import { NextRequest, NextResponse } from "next/server";
import { requireOpsAuth } from "@/lib/ops/auth";
import { prisma } from "@/lib/prisma";
import {
  canEmployeeAccessTaskAttachment,
  fetchCloudinaryAssetBuffer,
} from "@/lib/attachments";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: { attachmentId: string } }
) {
  const auth = await requireOpsAuth();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const attachment = await prisma.leadTaskAttachment.findUnique({
      where: { id: params.attachmentId },
      include: {
        task: {
          select: {
            id: true,
            assignedToId: true,
            createdById: true,
            lead: { select: { assignedToId: true } },
          },
        },
      },
    });

    if (!attachment) {
      return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
    }

    if (!canEmployeeAccessTaskAttachment(auth.context.employee, auth.context.userRole, attachment.task)) {
      return NextResponse.json({ error: "Access denied for this task attachment." }, { status: 403 });
    }

    let fileBuffer: Buffer | null = attachment.data ? Buffer.from(attachment.data) : null;
    if (!fileBuffer && attachment.storageUrl) {
      fileBuffer = await fetchCloudinaryAssetBuffer(attachment.storageUrl);
    }

    if (!fileBuffer) {
      return NextResponse.json({ error: "Attachment binary could not be retrieved." }, { status: 404 });
    }

    const isDownload = new URL(req.url).searchParams.get("download") === "1";
    const safeHeaderName = attachment.fileName.replace(/["\r\n]/g, "_");

    return new NextResponse(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        "Content-Type": attachment.mimeType || "application/pdf",
        "Content-Disposition": `${isDownload ? "attachment" : "inline"}; filename="${safeHeaderName}"`,
        "Content-Length": String(fileBuffer.length),
        "Cache-Control": "private, no-cache, no-store, must-revalidate",
      },
    });
  } catch (error: any) {
    console.error("[TASK_ATTACHMENT_DOWNLOAD_ERROR]", error);
    return NextResponse.json({ error: "Failed to retrieve task attachment." }, { status: 500 });
  }
}
