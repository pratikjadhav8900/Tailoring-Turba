"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { X, CheckCheck, Bell, ArrowRight, CheckCircle2, Download, FileText } from "lucide-react";
import type { CrmNotificationItem } from "@/types/crm";
import { extractAttachmentFileName, getAttachmentDownloadHref } from "@/lib/attachment-utils";

interface CrmNotificationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CrmNotificationDrawer: React.FC<CrmNotificationDrawerProps> = ({ isOpen, onClose }) => {
  const [notifications, setNotifications] = useState<CrmNotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterTab, setFilterTab] = useState<"all" | "unread">("all");

  const fetchNotifications = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/crm/notifications");
      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications || []);
      }
    } catch (e) {
      console.error("Failed to load notifications", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) fetchNotifications();
  }, [isOpen]);

  const handleMarkAllRead = async () => {
    const res = await fetch("/api/crm/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    });
    if (res.ok) {
      setNotifications((prev) => prev.map((n) => ({ ...n, isReadByMe: true })));
    }
  };

  const handleMarkRead = async (id: string) => {
    const res = await fetch("/api/crm/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notificationId: id }),
    });
    if (res.ok) {
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isReadByMe: true } : n)));
    }
  };

  if (!isOpen) return null;

  const unreadCount = notifications.filter((n) => !n.isReadByMe).length;
  const displayed = filterTab === "unread" ? notifications.filter((n) => !n.isReadByMe) : notifications;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden select-none">
      <div className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity" onClick={onClose} />

      <div className="fixed inset-y-0 right-0 max-w-full flex">
        <div className="w-screen max-w-md bg-white border-l border-[#ECEEF2] shadow-2xl flex flex-col font-sans">
          <div className="p-4 sm:p-5 border-b border-[#ECEEF2] flex items-center justify-between bg-white shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#EEF2EF] text-[#294238] flex items-center justify-center shadow-xs">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-[#111827]">Notifications</h3>
                  {unreadCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[#EEF2EF] text-[#294238] border border-[#D3DDD6]">
                      {unreadCount} new
                    </span>
                  )}
                </div>
                <p className="text-[13px] text-[#9CA3AF] mt-0.5">Task handoffs across your pipeline</p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="text-[13px] font-semibold text-[#294238] hover:text-[#1F332B] px-2.5 py-1.5 rounded-lg hover:bg-[#EEF2EF] flex items-center gap-1 transition-colors"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Mark read</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#9CA3AF] hover:text-[#111827] hover:bg-[#F4F6F9] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="px-4 py-2.5 bg-[#F8F9FB] border-b border-[#ECEEF2] flex items-center justify-between text-sm shrink-0">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setFilterTab("all")}
                className={`px-3 py-1 rounded-lg text-sm font-semibold transition-all ${
                  filterTab === "all" ? "bg-white text-[#111827] shadow-xs border border-[#ECEEF2]" : "text-[#6B7280] hover:text-[#111827]"
                }`}
              >
                All ({notifications.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterTab("unread")}
                className={`px-3 py-1 rounded-lg text-sm font-semibold transition-all ${
                  filterTab === "unread" ? "bg-white text-[#111827] shadow-xs border border-[#ECEEF2]" : "text-[#6B7280] hover:text-[#111827]"
                }`}
              >
                Unread ({unreadCount})
              </button>
            </div>
            <button type="button" onClick={fetchNotifications} className="text-[13px] text-[#6B7280] hover:text-[#111827] transition-colors">
              Refresh
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {loading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="p-4 rounded-xl bg-white border border-[#ECEEF2] space-y-2.5 animate-pulse shadow-xs">
                    <div className="h-3.5 w-32 bg-[#F3F4F6] rounded-md" />
                    <div className="h-3 w-48 bg-[#F3F4F6] rounded-md" />
                  </div>
                ))}
              </div>
            ) : displayed.length === 0 ? (
              <div className="py-16 px-4 text-center flex flex-col items-center justify-center space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-[#EEF2EF] text-[#294238] flex items-center justify-center shadow-xs">
                  <Bell className="w-7 h-7" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-base font-bold text-[#111827]">All caught up!</h4>
                  <p className="text-sm text-[#9CA3AF] max-w-xs leading-relaxed">
                    {filterTab === "unread"
                      ? "You have zero unread notifications."
                      : "Task assignments and completions handed to or from another department will show up here."}
                  </p>
                </div>
              </div>
            ) : (
              displayed.map((item) => (
                <div
                  key={item.id}
                  onClick={() => !item.isReadByMe && handleMarkRead(item.id)}
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer shadow-xs ${
                    item.isReadByMe ? "bg-white border-[#ECEEF2] hover:border-[#D1D5DB]" : "bg-[#F7FAF8] border-[#D3DDD6] hover:border-[#294238]/60"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5">
                      <div className="w-7 h-7 rounded-lg shrink-0 flex items-center justify-center mt-0.5 bg-[#EEF2EF] text-[#294238]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-sm text-[#111827]">{item.title}</span>
                          {!item.isReadByMe && <span className="w-2 h-2 rounded-full bg-[#294238] shrink-0" />}
                        </div>
                        <p className="text-sm text-[#4B5563] mt-0.5 leading-relaxed">{item.message}</p>
                      </div>
                    </div>
                    <span className="text-xs text-[#9CA3AF] whitespace-nowrap shrink-0 mt-0.5 font-medium">
                      {new Date(item.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>

                  {(item.leadId || (item.attachments && item.attachments.length > 0)) && (
                    <div className="flex items-center justify-between gap-2 flex-wrap text-[13px] text-[#9CA3AF] mt-2.5 pt-2 border-t border-[#F3F4F6]">
                      <div className="flex items-center gap-2 flex-wrap">
                        {(item.attachments || []).map((url) => {
                          const fileName = extractAttachmentFileName(url);
                          return (
                            <a
                              key={url}
                              href={getAttachmentDownloadHref(url, item.leadTaskId || undefined)}
                              download={fileName}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EEF2EF] text-[#294238] hover:bg-[#DDE6DF] font-semibold text-xs transition-colors"
                              title={`Download ${fileName}`}
                            >
                              <FileText className="w-3 h-3 shrink-0" />
                              <span className="truncate max-w-[140px]">{fileName}</span>
                              <Download className="w-3 h-3 shrink-0" />
                            </a>
                          );
                        })}
                      </div>
                      {item.leadId && (
                        <Link
                          href={`/crm/leads/${item.leadId}`}
                          onClick={onClose}
                          className="text-[#294238] hover:underline font-semibold flex items-center gap-1 text-[13px] ml-auto"
                        >
                          <span>View Lead</span>
                          <ArrowRight className="w-3 h-3" />
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
