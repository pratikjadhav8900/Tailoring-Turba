-- Durable storage and metadata for LeadTask attachments (e.g. quotation PDFs)
-- so original filenames are preserved and CRM/Ops users can reliably preview
-- or download PDFs regardless of external CDN PDF delivery restrictions.
CREATE TABLE "LeadTaskAttachment" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageUrl" TEXT,
    "data" BYTEA,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeadTaskAttachment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "LeadTaskAttachment_taskId_idx" ON "LeadTaskAttachment"("taskId");

ALTER TABLE "LeadTaskAttachment" ADD CONSTRAINT "LeadTaskAttachment_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "LeadTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;
