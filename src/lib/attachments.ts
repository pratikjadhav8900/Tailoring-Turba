import { cloudinary } from "@/lib/cloudinary";
import { prisma } from "@/lib/prisma";
import { sanitizeAttachmentFileName } from "@/lib/attachment-utils";

export { sanitizeAttachmentFileName } from "@/lib/attachment-utils";

export const MAX_ATTACHMENT_SIZE_BYTES = 15 * 1024 * 1024;
/** Files up to 4MB are stored in PostgreSQL as well so PDF downloads never depend solely on CDN delivery. */
export const MAX_DB_ATTACHMENT_BYTES = 4 * 1024 * 1024;

interface MagicByteResult {
  isValid: boolean;
  detectedMime?: string;
}

/** Same signatures accepted by the public /api/upload route (PNG/JPEG/WEBP/PDF). */
export function validateAttachmentMagicBytes(buffer: Buffer): MagicByteResult {
  if (buffer.length < 4) return { isValid: false };

  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return { isValid: true, detectedMime: "image/png" };
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { isValid: true, detectedMime: "image/jpeg" };
  }
  if (
    buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
    buffer.length >= 12 &&
    buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50
  ) {
    return { isValid: true, detectedMime: "image/webp" };
  }
  if (buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46) {
    return { isValid: true, detectedMime: "application/pdf" };
  }

  return { isValid: false };
}

export function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_CLOUD_NAME !== "[SENSITIVE]" &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_KEY !== "[SENSITIVE]" &&
      process.env.CLOUDINARY_API_SECRET &&
      process.env.CLOUDINARY_API_SECRET !== "[SENSITIVE]"
  );
}

/**
 * Uploads a validated internal-tool attachment (quotation PDFs, etc.) to
 * Cloudinary while preserving a readable filename in the public ID.
 */
export async function uploadAttachmentToCloudinary(
  buffer: Buffer,
  folder: string,
  options?: { fileName?: string; mimeType?: string }
): Promise<{ url: string; publicId: string }> {
  if (!isCloudinaryConfigured()) {
    throw new Error("File storage is not configured. Contact an admin before uploading attachments.");
  }

  const safeName = sanitizeAttachmentFileName(options?.fileName, options?.mimeType || "application/pdf");
  const baseName = safeName.replace(/\.[^.]+$/, "");
  const uniquePublicId = `${baseName}-${Date.now().toString(36)}`;

  const result: any = await new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: "auto",
        public_id: uniquePublicId,
        use_filename: true,
        unique_filename: false,
      },
      (error, res) => {
        if (error) reject(error);
        else resolve(res);
      }
    );
    uploadStream.end(buffer);
  });

  return { url: result.secure_url, publicId: result.public_id };
}

/**
 * Persists a validated LeadTask attachment (quotation PDF / image).
 * Stores a clean original filename + binary payload (up to 4MB) in PostgreSQL
 * alongside Cloudinary cloud backup (when configured) so downloads work on
 * both CRM and Ops domains even if public CDN PDF delivery is restricted.
 */
export async function saveLeadTaskAttachment(params: {
  taskId: string;
  fileName?: string | null;
  mimeType: string;
  buffer: Buffer;
  uploadedById?: string | null;
  folder?: string;
}): Promise<{
  attachmentId: string;
  url: string;
  fileName: string;
  storageUrl: string | null;
}> {
  const safeName = sanitizeAttachmentFileName(params.fileName, params.mimeType);
  let storageUrl: string | null = null;

  if (isCloudinaryConfigured()) {
    try {
      const uploaded = await uploadAttachmentToCloudinary(
        params.buffer,
        params.folder || "crm_task_attachments",
        { fileName: safeName, mimeType: params.mimeType }
      );
      storageUrl = uploaded.url;
    } catch (err) {
      if (params.buffer.length > MAX_DB_ATTACHMENT_BYTES) {
        throw err;
      }
      console.warn("[TASK_ATTACHMENT_CLOUDINARY_FALLBACK]", err);
    }
  }

  const canStoreInDb = params.buffer.length <= MAX_DB_ATTACHMENT_BYTES;
  if (!storageUrl && !canStoreInDb) {
    throw new Error("Files over 4MB require Cloudinary storage configuration. Contact an admin.");
  }

  const created = await prisma.leadTaskAttachment.create({
    data: {
      taskId: params.taskId,
      fileName: safeName,
      mimeType: params.mimeType,
      sizeBytes: params.buffer.length,
      storageUrl,
      data: canStoreInDb ? params.buffer : null,
      uploadedById: params.uploadedById || null,
    },
    select: { id: true, fileName: true, storageUrl: true },
  });

  return {
    attachmentId: created.id,
    url: `/api/task-attachments/${created.id}?name=${encodeURIComponent(created.fileName)}`,
    fileName: created.fileName,
    storageUrl: created.storageUrl,
  };
}

/**
 * Fetches binary content from a Cloudinary URL using signed API download first
 * (bypasses CDN "untrusted PDF delivery" 401 blocks) with direct fetch fallback.
 */
export async function fetchCloudinaryAssetBuffer(storageUrl: string): Promise<Buffer | null> {
  try {
    const parsed = new URL(storageUrl);
    if (parsed.hostname !== "res.cloudinary.com") {
      return null;
    }

    const match = parsed.pathname.match(/\/(image|raw|video)\/upload\/(?:v\d+\/)?(.+)$/);
    if (match && isCloudinaryConfigured()) {
      const resourceType = match[1] as "image" | "raw" | "video";
      const pathWithExt = decodeURIComponent(match[2]);
      const extMatch = pathWithExt.match(/\.([a-zA-Z0-9]+)$/);
      const format = extMatch ? extMatch[1] : "";
      const publicId = resourceType === "raw" ? pathWithExt : pathWithExt.replace(/\.[^.]+$/, "");

      try {
        const signedUrl = cloudinary.utils.private_download_url(publicId, format, {
          resource_type: resourceType,
          type: "upload",
          attachment: true,
        });
        const apiRes = await fetch(signedUrl, { cache: "no-store" });
        if (apiRes.ok) {
          return Buffer.from(await apiRes.arrayBuffer());
        }
      } catch (err) {
        console.warn("[CLOUDINARY_PRIVATE_DOWNLOAD_FALLBACK]", err);
      }
    }

    const directRes = await fetch(storageUrl, { cache: "no-store" });
    if (directRes.ok) {
      return Buffer.from(await directRes.arrayBuffer());
    }
    return null;
  } catch (err) {
    console.warn("[FETCH_CLOUDINARY_ASSET_ERROR]", err);
    return null;
  }
}

export function canEmployeeAccessTaskAttachment(
  employee: { id: string; department?: string | null; roleTitle?: string | null },
  userRole: string,
  task: { assignedToId?: string | null; createdById?: string | null; lead?: { assignedToId?: string | null } | null }
): boolean {
  if (userRole === "ADMIN" || userRole === "SUPER_ADMIN") return true;
  if (employee.department?.toUpperCase() === "SALES" || employee.roleTitle?.toLowerCase().includes("sales")) {
    return true;
  }
  return (
    task.assignedToId === employee.id ||
    task.createdById === employee.id ||
    task.lead?.assignedToId === employee.id
  );
}

export function guessMimeTypeFromFileName(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  return "application/pdf";
}
