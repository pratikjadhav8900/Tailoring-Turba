"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CrmLayout } from "@/components/crm/layout/CrmLayout";
import { Sparkline } from "@/components/crm/ui/Sparkline";
import { LeadStatusBadge } from "@/components/crm/ui/LeadStatusBadge";
import { LEAD_SOURCE_LABELS } from "@/types/crm";
import type { CrmLead } from "@/types/crm";
import {
  ArrowUpRight,
  ArrowDownRight,
  Users,
  Clock,
  Target,
  Trophy,
  PhoneCall,
  IndianRupee,
  CheckCircle2,
  HelpCircle,
  TrendingUp,
} from "lucide-react";

interface DashboardStats {
  range: "7d" | "30d" | "90d" | "all";
  totalLeads: number;
  scopedLeadCount: number;
  newLeads: { value: number; last7: number; changePct: number; sparkline: number[] };
  qualifiedLeads: { value: number; interestedOnly: number; changePct: number };
  contactCoverage: {
    contacted: number;
    untouched: number;
    ratePct: number;
    unassignedActive: number;
  };
  hotLeads: { value: number };
  overdueFollowUps: { value: number; dueToday: number };
  wonInPeriod: { value: number; totalWon: number };
  lostInPeriod: { value: number; totalLost: number };
  conversionRatePct: number;
  winRatePct: number | null;
  pipelineValue: number;
  pricedOpenLeadCount: number;
  totalPipelineUnits: number;
  leadsWithQuantityCount: number;
  wonValueInPeriod: number;
  wonValueTotal: number;
  avgDealValue: number;
  avgResponseTimeHours: number | null;
  medianResponseTimeHours: number | null;
  within24hRatePct: number | null;
  respondedLeadCount: number;
  activityCounts: {
    calls: number;
    whatsapp: number;
    emails: number;
    meetings: number;
    notes: number;
    totalTouchpoints: number;
    tasksCompleted: number;
  };
  funnel: {
    stage: string;
    label: string;
    count: number;
    pct: number;
    value: number;
    units: number;
  }[];
  sourceBreakdown: {
    source: string;
    label: string;
    count: number;
    pct: number;
    contacted: number;
    contactRatePct: number;
    qualified: number;
    converted: number;
    conversionPct: number;
    value: number;
    units: number;
  }[];
  repLeaderboard: {
    id: string;
    name: string;
    employeeCode: string;
    ownedLeads: number;
    contactedLeads: number;
    contactRatePct: number;
    interestedCount: number;
    convertedCount: number;
    pipelineValue: number;
    wonValue: number;
    activitiesCount: number;
    openTasks: number;
    overdueTasks: number;
    avgResponseHours: number | null;
  }[];
  salesReps: { id: string; name: string; employeeCode: string }[];
  tasks: { overdue: number; dueToday: number; totalOpen: number; completedInPeriod: number };
}

function formatInr(value: number) {
  if (value >= 10000000) return `₹${(value / 10000000).toFixed(2)}Cr`;
  if (value >= 100000) return `₹${(value / 100000).toFixed(1)}L`;
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}

function formatDurationHours(hours: number | null): string {
  if (hours == null) return "0 contacted";
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  if (hours < 48) return `${hours.toFixed(1)}h`;
  return `${(hours / 24).toFixed(1)}d`;
}

const RANGE_OPTIONS: { key: "7d" | "30d" | "90d" | "all"; label: string }[] = [
  { key: "7d", label: "7 Days" },
  { key: "30d", label: "30 Days" },
  { key: "90d", label: "90 Days" },
  { key: "all", label: "All Time" },
];

export default function CrmDashboardPage() {
  const [range, setRange] = useState<"7d" | "30d" | "90d" | "all">("30d");
  const [assignedToId, setAssignedToId] = useState("");
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [recentLeads, setRecentLeads] = useState<CrmLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [showMethodology, setShowMethodology] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const statsParams = new URLSearchParams({ range });
      const leadsParams = new URLSearchParams({ limit: "6" });
      if (assignedToId) {
        statsParams.set("assignedToId", assignedToId);
        leadsParams.set("assignedToId", assignedToId);
      }
      const [statsData, leadsData] = await Promise.all([
        fetch(`/api/crm/dashboard/stats?${statsParams.toString()}`).then((r) => (r.ok ? r.json() : null)),
        fetch(`/api/crm/leads?${leadsParams.toString()}`).then((r) => (r.ok ? r.json() : null)),
      ]);
      if (statsData) setStats(statsData);
      if (leadsData) setRecentLeads(leadsData.leads || []);
    } finally {
      setLoading(false);
    }
  }, [range, assignedToId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const rangeLabel = RANGE_OPTIONS.find((r) => r.key === range)?.label || "30 Days";

  return (
    <CrmLayout
      pageTitle="Sales Command Center"
      pageSubtitle="Lead coverage, response velocity, source performance & team activity"
      headerAction={
        <Link
          href="/crm/leads"
          className="h-9 px-4 sm:px-5 rounded-full bg-[#294238] hover:bg-[#1F332B] text-white text-sm font-semibold flex items-center gap-2 shadow-xs transition-all active:scale-98"
        >
          View All Leads
        </Link>
      }
    >
      <div className="space-y-6">
        {/* LeadSquared-style Global Filters + KPI Formula Guide */}
        <div className="bg-white border border-[#ECEEF2] rounded-2xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 bg-[#F4F6F9] p-1 rounded-xl border border-[#ECEEF2]">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setRange(opt.key)}
                className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
                  range === opt.key ? "bg-white text-[#111827] shadow-xs" : "text-[#6B7280] hover:text-[#111827]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <select
              value={assignedToId}
              onChange={(e) => setAssignedToId(e.target.value)}
              className="bg-white border border-[#E5E8ED] rounded-xl px-3 py-2 text-sm font-semibold text-[#111827] focus:border-[#294238] outline-none"
            >
              <option value="">All Sales Reps</option>
              <option value="unassigned">Unassigned Only</option>
              {(stats?.salesReps || []).map((rep) => (
                <option key={rep.id} value={rep.id}>
                  {rep.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowMethodology((s) => !s)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition-colors ${
                showMethodology
                  ? "bg-[#EEF2EF] border-[#D3DDD6] text-[#294238]"
                  : "bg-white border-[#E5E8ED] text-[#4B5563] hover:border-[#D1D5DB]"
              }`}
            >
              <HelpCircle className="w-4 h-4" />
              <span>How KPIs Work</span>
            </button>
          </div>
        </div>

        {showMethodology && (
          <div className="bg-[#F7FAF8] border border-[#D3DDD6] rounded-2xl p-4 sm:p-5 text-xs sm:text-sm text-[#374151] grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <span className="font-bold text-[#294238] block">Avg First Response Time</span>
              Measures exact gap from <code className="text-xs">lead.createdAt</code> to the first human rep touch (Call, WhatsApp, Email, Meeting, Follow-up, or manual Stage change). Excludes automated CSV import or inbound webhook logs. Shows median &amp; 24h SLA rate once ≥1 lead is contacted.
            </div>
            <div>
              <span className="font-bold text-[#294238] block">Contact Coverage (%)</span>
              Percentage of total leads that have at least one logged rep touchpoint, <code className="text-xs">lastContactedAt</code>, or stage progression past New Lead. Highlights untouched leads needing immediate first-call action.
            </div>
            <div>
              <span className="font-bold text-[#294238] block">Lead Conversion &amp; Win Rate</span>
              <strong>Conversion Rate</strong> = <code className="text-xs">(Converted + Closed) / Total Leads × 100</code>. <strong>Win Rate</strong> = <code className="text-xs">Converted / (Converted + Not Interested) × 100</code> once deals reach final outcome.
            </div>
            <div>
              <span className="font-bold text-[#294238] block">Active Pipeline Value &amp; Units</span>
              Sum of <code className="text-xs">expectedValue</code> (₹) and <code className="text-xs">quantity</code> (pcs) across all non-terminal leads (excluding Converted, Closed, Not Interested).
            </div>
            <div>
              <span className="font-bold text-[#294238] block">Sales Activity Volume</span>
              Counts rep-logged Calls, WhatsApp messages, Emails, and Meetings within the selected period.
            </div>
            <div>
              <span className="font-bold text-[#294238] block">Source ROI &amp; Rep Leaderboard</span>
              Aggregates live leads, contacted %, converted %, revenue, and open tasks grouped by Lead Source and Owner.
            </div>
          </div>
        )}

        {loading || !stats ? (
          <div className="text-base text-[#9CA3AF]">Loading dashboard metrics...</div>
        ) : (
          <>
            {/* Attention Banner for Unassigned or Untouched Backlog */}
            {(stats.contactCoverage.unassignedActive > 0 || stats.contactCoverage.untouched > 0) && (
              <div className="bg-white border border-[#ECEEF2] border-l-4 border-l-[#D97706] rounded-2xl px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center divide-x divide-[#ECEEF2]">
                  {stats.contactCoverage.untouched > 0 && (
                    <div className="pr-4 sm:pr-5 flex items-baseline gap-1.5">
                      <span className="text-xl font-bold text-[#111827] leading-none">
                        {stats.contactCoverage.untouched.toLocaleString("en-IN")}
                      </span>
                      <span className="text-[12px] text-[#6B7280]">awaiting first contact</span>
                    </div>
                  )}
                  {stats.contactCoverage.unassignedActive > 0 && (
                    <div className="pl-4 sm:pl-5 flex items-baseline gap-1.5">
                      <span className="text-xl font-bold text-[#111827] leading-none">
                        {stats.contactCoverage.unassignedActive.toLocaleString("en-IN")}
                      </span>
                      <span className="text-[12px] text-[#6B7280]">unassigned, active</span>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {stats.contactCoverage.untouched > 0 && (
                    <Link
                      href="/crm/leads?untouched=1"
                      className="px-3.5 py-2 rounded-xl border border-[#E5E8ED] text-xs font-semibold text-[#4B5563] hover:border-[#D1D5DB] transition-colors"
                    >
                      Work untouched leads
                    </Link>
                  )}
                  {stats.contactCoverage.unassignedActive > 0 && (
                    <Link
                      href="/crm/leads?assignedToId=unassigned"
                      className="px-3.5 py-2 rounded-xl bg-[#294238] hover:bg-[#1F332B] text-xs font-semibold text-white transition-colors"
                    >
                      Assign owners
                    </Link>
                  )}
                </div>
              </div>
            )}

            {/* Row 1: Core LeadSquared Lead Management KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <Link
                href="/crm/leads"
                className="bg-white border border-[#ECEEF2] hover:border-[#294238] rounded-2xl p-5 shadow-[0_2px_12px_rgba(0,0,0,0.02)] flex items-center justify-between gap-4 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[#6B7280] text-sm font-semibold">
                    <Users className="w-4 h-4 text-[#294238]" />
                    <span>Total Leads</span>
                  </div>
                  <div className="flex items-baseline gap-2 mt-2">
                    <span className="text-3xl font-bold text-[#111827]">{stats.totalLeads.toLocaleString("en-IN")}</span>
                    <span
                      className={`flex items-center gap-0.5 text-sm font-semibold ${
                        stats.newLeads.changePct >= 0 ? "text-[#10B981]" : "text-[#EF4444]"
                      }`}
                    >
                      {stats.newLeads.changePct >= 0 ? (
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      ) : (
                        <ArrowDownRight className="w-3.5 h-3.5" />
                      )}
                      {Math.abs(stats.newLeads.changePct)}%
                    </span>
                  </div>
                  <div className="text-[13px] text-[#6B7280] mt-1">
                    +{stats.newLeads.value.toLocaleString("en-IN")} added ({range === "all" ? "all time" : rangeLabel.toLowerCase()}) ·{" "}
                    {stats.contactCoverage.unassignedActive} unassigned
                  </div>
                </div>
                {stats.newLeads.sparkline.length > 1 && <Sparkline data={stats.newLeads.sparkline} />}
              </Link>

              <Link
                href="/crm/leads?untouched=1"
                className="bg-white border border-[#ECEEF2] hover:border-[#294238] rounded-2xl p-5 shadow-[0_2px_12px_rgba(0,0,0,0.02)] transition-colors"
              >
                <div className="flex items-center gap-2 text-[#6B7280] text-sm font-semibold">
                  <Target className="w-4 h-4 text-[#294238]" />
                  <span>Contact Coverage</span>
                </div>
                <div className="flex items-baseline gap-2 mt-2">
                  <span className="text-3xl font-bold text-[#111827]">{stats.contactCoverage.ratePct}%</span>
                  <span className="text-xs font-semibold text-[#6B7280]">of leads reached</span>
                </div>
                <div className="text-[13px] text-[#6B7280] mt-1">
                  {stats.contactCoverage.contacted.toLocaleString("en-IN")} contacted ·{" "}
                  <span className={stats.contactCoverage.untouched > 0 ? "text-amber-700 font-semibold" : ""}>
                    {stats.contactCoverage.untouched.toLocaleString("en-IN")} untouched
                  </span>
                </div>
              </Link>

              <div className="bg-white border border-[#ECEEF2] rounded-2xl p-5 shadow-[0_2px_12px_rgba(0,0,0,0.02)]">
                <div className="flex items-center gap-2 text-[#6B7280] text-sm font-semibold">
                  <Clock className="w-4 h-4 text-[#294238]" />
                  <span>Avg 1st Response Time</span>
                </div>
                <div className="flex items-baseline gap-2 mt-2">
                  <span className="text-3xl font-bold text-[#111827]">
                    {formatDurationHours(stats.avgResponseTimeHours)}
                  </span>
                  {stats.within24hRatePct != null && (
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[#EEF2EF] text-[#294238]">
                      {stats.within24hRatePct}% ≤ 24h
                    </span>
                  )}
                </div>
                <div className="text-[13px] text-[#6B7280] mt-1">
                  {stats.respondedLeadCount > 0
                    ? `Median ${formatDurationHours(stats.medianResponseTimeHours)} · across ${stats.respondedLeadCount} contacted`
                    : `Time to 1st rep touch · ${stats.totalLeads} awaiting 1st call/message`}
                </div>
              </div>

              <div className="bg-white border border-[#ECEEF2] rounded-2xl p-5 shadow-[0_2px_12px_rgba(0,0,0,0.02)]">
                <div className="flex items-center gap-2 text-[#6B7280] text-sm font-semibold">
                  <Trophy className="w-4 h-4 text-[#294238]" />
                  <span>Lead Conversion Rate</span>
                </div>
                <div className="flex items-baseline gap-2 mt-2">
                  <span className="text-3xl font-bold text-[#111827]">{stats.conversionRatePct}%</span>
                  {stats.winRatePct != null && (
                    <span className="text-xs font-semibold text-[#10B981]">
                      Win rate {stats.winRatePct}%
                    </span>
                  )}
                </div>
                <div className="text-[13px] text-[#6B7280] mt-1">
                  {stats.wonInPeriod.totalWon} converted · {stats.qualifiedLeads.interestedOnly} interested · {stats.lostInPeriod.totalLost} lost
                </div>
              </div>
            </div>

            {/* Row 2: Pipeline Value, Revenue, Outbound Activity & Task SLAs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-[#ECEEF2] rounded-2xl p-5">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#6B7280] mb-1">
                  <IndianRupee className="w-4 h-4 text-[#294238]" />
                  <span>Active Pipeline Value</span>
                </div>
                <div className="text-3xl font-bold text-[#111827]">{formatInr(stats.pipelineValue)}</div>
                <div className="text-[13px] text-[#6B7280] mt-1">
                  {stats.totalPipelineUnits > 0
                    ? `${stats.totalPipelineUnits.toLocaleString("en-IN")} pcs requested · `
                    : ""}
                  {stats.pricedOpenLeadCount} priced active lead(s)
                </div>
              </div>

              <div className="bg-white border border-[#ECEEF2] rounded-2xl p-5">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#6B7280] mb-1">
                  <TrendingUp className="w-4 h-4 text-[#10B981]" />
                  <span>Converted Revenue ({rangeLabel})</span>
                </div>
                <div className="text-3xl font-bold text-[#10B981]">{formatInr(stats.wonValueInPeriod)}</div>
                <div className="text-[13px] text-[#6B7280] mt-1">
                  {stats.wonInPeriod.value} won in window · Avg deal {formatInr(stats.avgDealValue)}
                </div>
              </div>

              <div className="bg-white border border-[#ECEEF2] rounded-2xl p-5">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#6B7280] mb-1">
                  <PhoneCall className="w-4 h-4 text-[#294238]" />
                  <span>Sales Activities ({rangeLabel})</span>
                </div>
                <div className="text-3xl font-bold text-[#111827]">
                  {stats.activityCounts.totalTouchpoints.toLocaleString("en-IN")}
                </div>
                <div className="text-[13px] text-[#6B7280] mt-1">
                  Calls {stats.activityCounts.calls} · WA {stats.activityCounts.whatsapp} · Email {stats.activityCounts.emails} · Mtg {stats.activityCounts.meetings}
                </div>
              </div>

              <Link
                href="/crm/tasks?view=overdue"
                className="bg-white border border-[#ECEEF2] hover:border-[#294238] rounded-2xl p-5 transition-colors"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-[#6B7280] mb-1">
                  <CheckCircle2 className="w-4 h-4 text-[#294238]" />
                  <span>Tasks &amp; Follow-up SLA</span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span
                    className={`text-3xl font-bold ${
                      stats.tasks.overdue + stats.overdueFollowUps.value > 0 ? "text-[#EF4444]" : "text-[#111827]"
                    }`}
                  >
                    {stats.tasks.overdue + stats.overdueFollowUps.value}
                  </span>
                  <span className="text-xs font-semibold text-[#6B7280]">overdue</span>
                </div>
                <div className="text-[13px] text-[#6B7280] mt-1">
                  {stats.tasks.dueToday + stats.overdueFollowUps.dueToday} due today · {stats.tasks.totalOpen} open tasks · {stats.tasks.completedInPeriod} done
                </div>
              </Link>
            </div>

            {/* Row 3: Sales Funnel & Lead Source Performance */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white border border-[#ECEEF2] rounded-2xl p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-base font-bold text-[#111827]">Lead Stage Funnel</h2>
                    <p className="text-xs text-[#6B7280]">Click any stage to filter leads</p>
                  </div>
                </div>
                <div className="space-y-3">
                  {stats.funnel.map((f) => (
                    <Link
                      key={f.stage}
                      href={`/crm/leads?status=${encodeURIComponent(f.stage)}`}
                      className="block group"
                    >
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-semibold text-[#374151] group-hover:text-[#294238]">{f.label}</span>
                        <span className="text-[#6B7280]">
                          <strong className="text-[#111827]">{f.count}</strong> ({f.pct}%)
                          {f.units > 0 && ` · ${f.units.toLocaleString("en-IN")} pcs`}
                          {f.value > 0 && ` · ${formatInr(f.value)}`}
                        </span>
                      </div>
                      <div className="w-full bg-[#F1F3F7] rounded-full h-3 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#294238] group-hover:bg-[#1F332B] transition-all"
                          style={{ width: `${Math.max(f.pct, f.count > 0 ? 3 : 0)}%` }}
                        />
                      </div>
                    </Link>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-[#ECEEF2] rounded-2xl p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-base font-bold text-[#111827]">Lead Source Performance</h2>
                    <p className="text-xs text-[#6B7280]">Channel intake, contact coverage &amp; conversions</p>
                  </div>
                </div>
                {stats.sourceBreakdown.length === 0 ? (
                  <div className="text-sm text-[#9CA3AF] py-8 text-center">No leads found for this filter.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead>
                        <tr className="border-b border-[#ECEEF2] text-[#6B7280]">
                          <th className="py-2 pr-3 font-semibold">Source</th>
                          <th className="py-2 px-2 font-semibold text-right">Leads</th>
                          <th className="py-2 px-2 font-semibold text-right">Contacted</th>
                          <th className="py-2 px-2 font-semibold text-right">Converted</th>
                          <th className="py-2 pl-2 font-semibold text-right">Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F3F4F6]">
                        {stats.sourceBreakdown.map((src) => (
                          <tr key={src.source} className="hover:bg-[#F8F9FB]">
                            <td className="py-2.5 pr-3">
                              <Link
                                href={`/crm/leads?source=${encodeURIComponent(src.source)}`}
                                className="font-semibold text-[#111827] hover:text-[#294238]"
                              >
                                {src.label}
                              </Link>
                            </td>
                            <td className="py-2.5 px-2 text-right font-semibold text-[#111827]">
                              {src.count} <span className="text-[#9CA3AF] font-normal">({src.pct}%)</span>
                            </td>
                            <td className="py-2.5 px-2 text-right text-[#4B5563]">
                              {src.contacted} <span className="text-[#9CA3AF]">({src.contactRatePct}%)</span>
                            </td>
                            <td className="py-2.5 px-2 text-right text-[#10B981] font-semibold">
                              {src.converted} <span className="text-[#9CA3AF] font-normal">({src.conversionPct}%)</span>
                            </td>
                            <td className="py-2.5 pl-2 text-right font-semibold text-[#111827]">
                              {formatInr(src.value)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Row 4: Team Performance Leaderboard & Recent Leads */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 bg-white border border-[#ECEEF2] rounded-2xl p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-base font-bold text-[#111827]">Team Performance Leaderboard</h2>
                    <p className="text-xs text-[#6B7280]">Lead ownership, calls/messages logged &amp; response speed per rep</p>
                  </div>
                </div>
                {stats.repLeaderboard.length === 0 ? (
                  <div className="text-sm text-[#9CA3AF] py-6 text-center">No active sales reps found.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead>
                        <tr className="border-b border-[#ECEEF2] text-[#6B7280]">
                          <th className="py-2 pr-3 font-semibold">Rep</th>
                          <th className="py-2 px-2 font-semibold text-right">Owned</th>
                          <th className="py-2 px-2 font-semibold text-right">Contacted</th>
                          <th className="py-2 px-2 font-semibold text-right">Activities</th>
                          <th className="py-2 px-2 font-semibold text-right">Won</th>
                          <th className="py-2 pl-2 font-semibold text-right">Open Tasks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F3F4F6]">
                        {stats.repLeaderboard.map((rep) => (
                          <tr key={rep.id} className="hover:bg-[#F8F9FB]">
                            <td className="py-2.5 pr-3">
                              <Link
                                href={`/crm/leads?assignedToId=${encodeURIComponent(rep.id)}`}
                                className="font-semibold text-[#111827] hover:text-[#294238] block"
                              >
                                {rep.name}
                              </Link>
                              <span className="text-[11px] text-[#9CA3AF]">{rep.employeeCode}</span>
                            </td>
                            <td className="py-2.5 px-2 text-right font-semibold text-[#111827]">
                              {rep.ownedLeads}
                            </td>
                            <td className="py-2.5 px-2 text-right text-[#4B5563]">
                              {rep.contactedLeads} <span className="text-[#9CA3AF]">({rep.contactRatePct}%)</span>
                            </td>
                            <td className="py-2.5 px-2 text-right font-semibold text-[#294238]">
                              {rep.activitiesCount}
                            </td>
                            <td className="py-2.5 px-2 text-right font-semibold text-[#10B981]">
                              {rep.convertedCount}
                            </td>
                            <td className="py-2.5 pl-2 text-right">
                              <span className="font-semibold text-[#111827]">{rep.openTasks}</span>
                              {rep.overdueTasks > 0 && (
                                <span className="ml-1 text-xs font-bold text-[#EF4444]">({rep.overdueTasks} late)</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 bg-white border border-[#ECEEF2] rounded-2xl p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-bold text-[#111827]">Recent Leads</h2>
                  <Link href="/crm/leads" className="text-sm font-semibold text-[#294238] hover:text-[#1F332B]">
                    View all
                  </Link>
                </div>
                <div className="space-y-2">
                  {recentLeads.length === 0 && (
                    <div className="text-sm text-[#9CA3AF] py-6 text-center">No leads yet.</div>
                  )}
                  {recentLeads.map((lead) => (
                    <Link
                      key={lead.id}
                      href={`/crm/leads/${lead.id}`}
                      className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl hover:bg-[#F8F9FB] transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#111827] truncate">{lead.name}</div>
                        <div className="text-xs text-[#6B7280] truncate">
                          {lead.companyName || lead.phone || lead.email || "—"} ·{" "}
                          {LEAD_SOURCE_LABELS[lead.source] || lead.source}
                          {lead.quantity ? ` · ${lead.quantity} pcs` : ""}
                        </div>
                      </div>
                      <LeadStatusBadge status={lead.status} size="sm" />
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </CrmLayout>
  );
}
