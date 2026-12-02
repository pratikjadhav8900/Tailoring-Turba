"use client";

import React from "react";
import type { SalesTaskItem } from "@/types/ops";
import { TaskAttachmentLinks } from "@/components/shared/TaskAttachmentLinks";
import {
  Check,
  Clock,
  AlertCircle,
  Building2,
  Phone,
  Mail,
  Package,
  IndianRupee,
  Upload,
} from "lucide-react";

const TASK_TYPE_LABELS: Record<string, string> = {
  FOLLOW_UP_CALL: "Follow-up Call",
  SEND_QUOTATION: "Send Quotation",
  SEND_WHATSAPP: "Send WhatsApp Message",
  SEND_EMAIL: "Send Email",
  SCHEDULE_MEETING: "Schedule Meeting",
  REQUIREMENT_COLLECTION: "Requirement Collection",
  PRICE_NEGOTIATION: "Price Negotiation",
  SAMPLE_FOLLOW_UP: "Sample Follow-up",
  PAYMENT_FOLLOW_UP: "Payment Follow-up",
  ORDER_CONFIRMATION: "Order Confirmation",
  CUSTOM: "Custom Task",
};

interface SalesTaskCardProps {
  task: SalesTaskItem;
  currentEmployeeId: string;
  view?: "assigned" | "created";
  startingId?: string | null;
  onStart: (task: SalesTaskItem) => void;
  onComplete: (task: SalesTaskItem) => void;
}

export const SalesTaskCard: React.FC<SalesTaskCardProps> = ({
  task,
  currentEmployeeId,
  view = "assigned",
  startingId,
  onStart,
  onComplete,
}) => {
  const isDone = task.status === "COMPLETED";
  const isOverdue = !isDone && new Date(task.dueAt) < new Date();
  const isMine = task.assignedToId === currentEmployeeId;
  const isQuotation = task.type === "SEND_QUOTATION";

  return (
    <div
      className={`p-5 rounded-2xl border transition-all ${
        isDone
          ? "bg-white/80 border-[#ECEEF2] opacity-85"
          : isQuotation
          ? "bg-white border-emerald-200 ring-1 ring-emerald-500/15 shadow-xs hover:border-[#00A86B]"
          : "bg-white border-[#ECEEF2] shadow-xs hover:border-[#CBD5E1]"
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-2.5 pb-2.5 border-b border-[#F3F4F6]">
        <div className="flex items-center gap-2 min-w-0">
          <Building2 className="w-3.5 h-3.5 text-[#9CA3AF] shrink-0" />
          <span className="font-bold text-sm text-[#111827] truncate">{task.lead.name}</span>
          {task.lead.companyName && (
            <span className="text-xs text-[#6B7280] truncate">· {task.lead.companyName}</span>
          )}
        </div>
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FFF1EB] text-[#FF6A39] shrink-0">
          {TASK_TYPE_LABELS[task.type] || task.type}
        </span>
      </div>

      <div className="space-y-1 mb-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-base font-bold text-[#111827]">{task.title}</h4>
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
              isDone
                ? "bg-emerald-100 text-emerald-800"
                : task.status === "IN_PROGRESS"
                ? "bg-blue-100 text-blue-800"
                : "bg-amber-100 text-amber-800"
            }`}
          >
            {isDone ? "✓ Done" : task.status === "IN_PROGRESS" ? "In Progress" : "Pending"}
          </span>
        </div>
        {task.description && <p className="text-xs text-[#4B5563] leading-relaxed">{task.description}</p>}
      </div>

      <div className="flex items-center gap-3 text-[11px] text-[#6B7280] mb-3 flex-wrap">
        {task.lead.phone && (
          <a href={`tel:${task.lead.phone}`} className="flex items-center gap-1 hover:text-[#FF6A39]">
            <Phone className="w-3 h-3" />
            {task.lead.phone}
          </a>
        )}
        {task.lead.email && (
          <a href={`mailto:${task.lead.email}`} className="flex items-center gap-1 hover:text-[#FF6A39]">
            <Mail className="w-3 h-3" />
            {task.lead.email}
          </a>
        )}
        {task.lead.quantity != null && (
          <span className="flex items-center gap-1">
            <Package className="w-3 h-3" />
            {task.lead.quantity} pcs
          </span>
        )}
        {task.lead.expectedValue != null && (
          <span className="flex items-center gap-1">
            <IndianRupee className="w-3 h-3" />
            {task.lead.expectedValue.toLocaleString("en-IN")}
          </span>
        )}
      </div>

      {task.lead.requirements && (
        <div className="p-3 rounded-xl bg-[#F8F9FB] border border-[#ECEEF2] text-xs text-[#374151] mb-3">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#6B7280] block mb-0.5">
            Requirements
          </span>
          <p className="leading-relaxed">{task.lead.requirements}</p>
        </div>
      )}

      {isDone && task.completionNotes && (
        <div className="text-[11px] text-[#4B5563] italic bg-[#F9FAFB] px-3 py-1.5 rounded-xl border border-[#ECEEF2] mb-3">
          &ldquo;{task.completionNotes}&rdquo;
        </div>
      )}

      <TaskAttachmentLinks taskId={task.id} attachments={task.attachments} accent="ops" className="mb-3" />

      <div className="pt-2 border-t border-[#F3F4F6] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
        <span className="text-[10px] text-[#9CA3AF] flex items-center gap-1 flex-wrap">
          {isOverdue ? <AlertCircle className="w-3 h-3 text-[#DC2626]" /> : <Clock className="w-3 h-3" />}
          <span className={isOverdue ? "text-[#DC2626] font-semibold" : ""}>
            {isDone && task.completedAt
              ? `Completed ${new Date(task.completedAt).toLocaleDateString("en-IN")}`
              : `Due ${new Date(task.dueAt).toLocaleString("en-IN")}`}
          </span>
          {view === "assigned" && task.createdBy && <span>· from {task.createdBy.name}</span>}
          {view === "created" && task.assignedTo && <span>· to {task.assignedTo.name}</span>}
        </span>

        {!isDone && isMine && (
          <div className="flex items-center gap-2">
            {task.status === "PENDING" && (
              <button
                type="button"
                onClick={() => onStart(task)}
                disabled={startingId === task.id}
                className="px-3.5 py-2 rounded-xl border border-[#D1D5DB] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-[#374151] disabled:opacity-50"
              >
                {startingId === task.id ? "Starting..." : "Start"}
              </button>
            )}
            <button
              type="button"
              onClick={() => onComplete(task)}
              className="px-4 py-2.5 rounded-xl bg-[#00A86B] hover:bg-[#00925d] text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-transform active:scale-98"
            >
              {isQuotation ? <Upload className="w-3.5 h-3.5" /> : <Check className="w-4 h-4 stroke-[3]" />}
              <span>{isQuotation ? "Upload Quote & Send" : "Mark Done"}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
