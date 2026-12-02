/**
 * Client-safe helpers for displaying and downloading LeadTask attachment URLs
 * across CRM and Ops without importing server SDKs (e.g. cloudinary) into
 * browser bundles.
 */

const MIME_TO_EXTENSION: Record<string, string> = {
  "application/pdf": ".pdf",
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
};

/** Normalizes a user-uploaded filename and ensures its extension matches the detected MIME type. */
export function sanitizeAttachmentFileName(rawName: string | undefined | null, detectedMime: string): string {
  const expectedExt = MIME_TO_EXTENSION[detectedMime] || ".pdf";
  const cleaned = (rawName || "")
    .trim()
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_");

  const withoutExt = cleaned.replace(/\.[^.]+$/, "").replace(/^_+|_+$/g, "");
  const base = (withoutExt || "Quotation").slice(0, 80);
  return `${base}${expectedExt}`;
}

/** Extracts a readable filename from an internal attachment URL or legacy Cloudinary URL. */
export function extractAttachmentFileName(url: string): string {
  try {
    const parsed = new URL(url, "https://tailoringturba.com");
    const explicitName = parsed.searchParams.get("name");
    if (explicitName && explicitName.trim()) {
      return explicitName.trim();
    }
    const segment = parsed.pathname.split("/").pop();
    return segment ? decodeURIComponent(segment) : "attachment";
  } catch {
    return "attachment";
  }
}

/** Returns a same-origin URL suitable for inline viewing (PDF viewer / image tab). */
export function getAttachmentViewHref(url: string, taskId?: string): string {
  if (!url) return "#";
  if (url.startsWith("/api/task-attachments/")) {
    return url.replace(/([?&])download=1(&|$)/, (_, sep, trailing) => (trailing ? sep : ""));
  }
  if (taskId && (url.startsWith("https://") || url.startsWith("http://"))) {
    return `/api/task-attachments/proxy?taskId=${encodeURIComponent(taskId)}&url=${encodeURIComponent(url)}`;
  }
  return url;
}

/** Returns a same-origin URL that forces `Content-Disposition: attachment` download. */
export function getAttachmentDownloadHref(url: string, taskId?: string): string {
  const viewHref = getAttachmentViewHref(url, taskId);
  if (viewHref === "#") return "#";
  if (viewHref.startsWith("/api/task-attachments/")) {
    return `${viewHref}${viewHref.includes("?") ? "&" : "?"}download=1`;
  }
  return viewHref;
}
