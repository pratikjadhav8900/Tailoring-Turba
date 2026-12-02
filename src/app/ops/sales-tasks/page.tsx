"use client";

import React, { useCallback, useEffect, useState } from "react";
import { OpsLayout } from "@/components/ops/layout/OpsLayout";
import { SalesTaskCard } from "@/components/ops/tasks/SalesTaskCard";
import { CompleteLeadTaskModal } from "@/components/shared/CompleteLeadTaskModal";
import type { SalesTaskItem } from "@/types/ops";
import toast from "react-hot-toast";
import { RefreshCw, CheckCircle2 } from "lucide-react";

export default function SalesTasksPage() {
  const [tasks, setTasks] = useState<SalesTaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"assigned" | "created">("assigned");
  const [statusFilter, setStatusFilter] = useState<"ACTIVE" | "COMPLETED" | "ALL">("ACTIVE");
  const [currentEmployeeId, setCurrentEmployeeId] = useState("");
  const [completingTask, setCompletingTask] = useState<SalesTaskItem | null>(null);
  const [startingId, setStartingId] = useState<string | null>(null);

  const fetchTasks = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ view, status: statusFilter });
      const res = await fetch(`/api/ops/sales-tasks?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setTasks(data.tasks || []);
        setCurrentEmployeeId(data.currentEmployeeId || "");
      }
    } catch (e) {
      console.error("Failed to load sales tasks", e);
    } finally {
      setLoading(false);
    }
  }, [view, statusFilter]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  const handleStart = async (task: SalesTaskItem) => {
    setStartingId(task.id);
    try {
      const res = await fetch(`/api/ops/sales-tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "IN_PROGRESS" }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Failed to update task");
      fetchTasks();
    } catch (err: any) {
      toast.error(err.message || "Failed to update task");
    } finally {
      setStartingId(null);
    }
  };

  return (
    <OpsLayout
      pageTitle="Sales Tasks"
      pageSubtitle="Quotations and other requests handed to you from the sales team"
      headerAction={
        <button
          type="button"
          onClick={fetchTasks}
          className="w-9 h-9 rounded-full bg-white border border-[#ECEEF2] text-[#4B5563] hover:text-[#111827] flex items-center justify-center shadow-xs transition-colors"
          title="Refresh"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      }
    >
      <div className="space-y-6 w-full max-w-5xl mx-auto">
        <div className="p-4 rounded-2xl bg-white border border-[#ECEEF2] flex flex-wrap items-center justify-between gap-4 shadow-xs">
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#F4F6F9] border border-[#ECEEF2]">
            <button
              type="button"
              onClick={() => setView("assigned")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                view === "assigned" ? "bg-white text-[#111827] shadow-xs" : "text-[#6B7280] hover:text-[#111827]"
              }`}
            >
              Assigned to Me
            </button>
            <button
              type="button"
              onClick={() => setView("created")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                view === "created" ? "bg-white text-[#111827] shadow-xs" : "text-[#6B7280] hover:text-[#111827]"
              }`}
            >
              Requested by Me
            </button>
          </div>

          <div className="flex items-center gap-2">
            {[
              { id: "ACTIVE", label: "Active" },
              { id: "COMPLETED", label: "Completed" },
              { id: "ALL", label: "All" },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStatusFilter(s.id as any)}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition-all ${
                  statusFilter === s.id
                    ? "bg-[#00A86B] text-white shadow-2xs"
                    : "bg-white border border-[#ECEEF2] text-[#6B7280] hover:bg-[#F9FAFB]"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="p-12 text-center text-xs text-[#9CA3AF]">Loading tasks...</div>
        ) : tasks.length === 0 ? (
          <div className="p-12 text-center rounded-2xl bg-white border border-[#ECEEF2] space-y-2">
            <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 mx-auto flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6 stroke-[2]" />
            </div>
            <h3 className="text-base font-bold text-[#111827]">Nothing here</h3>
            <p className="text-xs text-[#6B7280] max-w-sm mx-auto">
              {view === "assigned"
                ? "No sales tasks are currently assigned to you."
                : "You haven't handed off any tasks to another department yet."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {tasks.map((task) => (
              <SalesTaskCard
                key={task.id}
                task={task}
                currentEmployeeId={currentEmployeeId}
                view={view}
                startingId={startingId}
                onStart={handleStart}
                onComplete={setCompletingTask}
              />
            ))}
          </div>
        )}
      </div>

      {completingTask && (
        <CompleteLeadTaskModal
          isOpen
          onClose={() => setCompletingTask(null)}
          onSuccess={() => {
            toast.success("Task marked complete and sent to requester");
            fetchTasks();
          }}
          taskId={completingTask.id}
          taskTitle={completingTask.title}
          taskType={completingTask.type}
          existingAttachments={completingTask.attachments}
          uploadEndpoint={`/api/ops/sales-tasks/${completingTask.id}/attachments`}
          patchEndpoint={`/api/ops/sales-tasks/${completingTask.id}`}
        />
      )}
    </OpsLayout>
  );
}
