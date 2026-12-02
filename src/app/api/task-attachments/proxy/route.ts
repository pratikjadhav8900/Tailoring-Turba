import { NextRequest, NextResponse } from "next/server";
import { requireOpsAuth } from "@/lib/ops/auth";
import { prisma } from "@/lib/prisma";
import {
  canEmployeeAccessTaskAttachment,
  fetchCloudinaryAssetBuffer,
  guessMimeTypeFromFileName,
} from "@/lib/attachments";
import { extractAttachmentFileName } from "@/lib/attachment-utils";

export const dynamic = "force-dynamic";

/**
 * Same-origin authenticated proxy for legacy Cloudinary attachment URLs stored on
 * LeadTask.attachments so "Download PDF" always forces Content-Disposition and avoids
 * public Cloudinary CDN PDF delivery restrictions.
 */
export async function GET(req: NextRequest) {
  const auth = await requireOpsAuth();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const taskId = searchParams.get("taskId");
    const targetUrl = searchParams.get("url");
    const isDownload = searchParams.get("download") === "1";

    if (!taskId || !targetUrl) {
      return NextResponse.json({ error: "taskId and url are required." }, { status: 400 });
    }

    const task = await prisma.leadTask.findUnique({
      where: { id: taskId },
      select: {
        id: true,
        assignedToId: true,
        createdById: true,
        attachments: true,
        lead: { select: { assignedToId: true } },
      },
    });

    if (!task || !task.attachments.includes(targetUrl)) {
      return NextResponse.json({ error: "Attachment not found on task." }, { status: 404 });
    }

    if (!canEmployeeAccessTaskAttachment(auth.context.employee, auth.context.userRole, task)) {
      return NextResponse.json({ error: "Access denied for this task attachment." }, { status: 403 });
    }

    const buffer = await fetchCloudinaryAssetBuffer(targetUrl);
    if (!buffer) {
      return NextResponse.json({ error: "Attachment could not be retrieved from cloud storage." }, { status: 502 });
    }

    const rawName = extractAttachmentFileName(targetUrl);
    const safeName = rawName.replace(/["\r\n]/g, "_");
    const mimeType = guessMimeTypeFromFileName(safeName);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Disposition": `${isDownload ? "attachment" : "inline"}; filename="${safeName}"`,
        "Content-Length": String(buffer.length),
        "Cache-Control": "private, no-cache, no-store, must-revalidate",
      },
    });
  } catch (error: any) {
    console.error("[TASK_ATTACHMENT_PROXY_ERROR]", error);
    return NextResponse.json({ error: "Failed to download attachment." }, { status: 500 });
  }
}
