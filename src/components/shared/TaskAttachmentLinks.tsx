"use client";

import React from "react";
import { Download, ExternalLink, FileText } from "lucide-react";
import {
  extractAttachmentFileName,
  getAttachmentDownloadHref,
  getAttachmentViewHref,
} from "@/lib/attachment-utils";

interface TaskAttachmentLinksProps {
  taskId: string;
  attachments: string[];
  accent?: "crm" | "ops";
  className?: string;
}

export const TaskAttachmentLinks: React.FC<TaskAttachmentLinksProps> = ({
  taskId,
  attachments,
  accent = "crm",
  className = "",
}) => {
  if (!attachments || attachments.length === 0) return null;

  const isOps = accent === "ops";
  const accentText = isOps ? "text-[#00A86B]" : "text-[#294238]";
  const badgeBg = isOps ? "bg-[#E6F7F0] hover:bg-[#D1F2E5]" : "bg-[#EEF2EF] hover:bg-[#DDE6DF]";

  return (
    <div className={`flex flex-wrap gap-2 ${className}`.trim()}>
      {attachments.map((url) => {
        const fileName = extractAttachmentFileName(url);
        return (
          <div
            key={url}
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#F8F9FB] border border-[#ECEEF2] text-xs text-[#374151]"
          >
            <FileText className={`w-3.5 h-3.5 shrink-0 ${accentText}`} />
            <span className="font-semibold truncate max-w-[180px]" title={fileName}>
              {fileName}
            </span>
            <a
              href={getAttachmentViewHref(url, taskId)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 text-[#4B5563] hover:text-[#111827] font-medium"
              title="Open file in new tab"
            >
              <ExternalLink className="w-3 h-3" />
              <span>View</span>
            </a>
            <a
              href={getAttachmentDownloadHref(url, taskId)}
              download={fileName}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold transition-colors ${badgeBg} ${accentText}`}
              title={`Download ${fileName}`}
            >
              <Download className="w-3 h-3" />
              <span>Download</span>
            </a>
          </div>
        );
      })}
    </div>
  );
};
