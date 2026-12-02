import { NextRequest, NextResponse } from "next/server";
import { requireCrmAuth } from "@/lib/crm/auth";
import { prisma } from "@/lib/prisma";
import { LEAD_SOURCE_LABELS, LEAD_STAGE_LABELS, LEAD_STAGE_ORDER, WON_STAGES } from "@/types/crm";
import type { LeadSource, LeadStage } from "@/types/crm";

export const dynamic = "force-dynamic";

const QUALIFIED_PLUS_STAGES = new Set<LeadStage>(["INTERESTED", ...WON_STAGES]);
const WON_SET = new Set<LeadStage>(WON_STAGES);
const TOUCH_ACTIVITY_TYPES = new Set(["CALL", "WHATSAPP", "EMAIL", "MEETING"]);
const FIRST_RESPONSE_ACTIVITY_TYPES = new Set([
  "CALL",
  "WHATSAPP",
  "EMAIL",
  "MEETING",
  "FOLLOW_UP",
  "STATUS_CHANGE",
  "CONVERTED",
]);

function startOfDaysAgo(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(0, 0, 0, 0);
  return d;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function pctChange(current: number, prev: number): number {
  if (prev === 0) return current > 0 ? 100 : 0;
  return Math.round(((current - prev) / prev) * 1000) / 10;
}

function median(sortedAsc: number[]): number | null {
  if (sortedAsc.length === 0) return null;
  const mid = Math.floor(sortedAsc.length / 2);
  return sortedAsc.length % 2 === 0
    ? (sortedAsc[mid - 1] + sortedAsc[mid]) / 2
    : sortedAsc[mid];
}

export async function GET(req: NextRequest) {
  const auth = await requireCrmAuth();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const rangeParam = searchParams.get("range") || "30d";
    const range: "7d" | "30d" | "90d" | "all" =
      rangeParam === "7d" || rangeParam === "30d" || rangeParam === "90d" || rangeParam === "all"
        ? rangeParam
        : "30d";
    const assignedToFilter = searchParams.get("assignedToId") || "";

    const now = new Date();
    const todayStart = startOfDaysAgo(0);
    const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
    const rangeDays = range === "7d" ? 7 : range === "30d" ? 30 : range === "90d" ? 90 : null;
    const rangeStart = rangeDays ? startOfDaysAgo(rangeDays) : null;
    const prevRangeStart = rangeDays ? startOfDaysAgo(rangeDays * 2) : null;
    const since7 = startOfDaysAgo(7);
    const prev7 = startOfDaysAgo(14);
    const sparkDays = range === "7d" ? 7 : 14;
    const sparkStart = startOfDaysAgo(sparkDays - 1);

    const leadWhere: any = {};
    if (assignedToFilter === "unassigned") leadWhere.assignedToId = null;
    else if (assignedToFilter && assignedToFilter !== "all") leadWhere.assignedToId = assignedToFilter;

    const activityWhereLeadFilter: any =
      assignedToFilter && assignedToFilter !== "all" ? { lead: leadWhere } : {};

    const taskWhereFilter: any = {};
    if (assignedToFilter === "unassigned") taskWhereFilter.assignedToId = null;
    else if (assignedToFilter && assignedToFilter !== "all") taskWhereFilter.assignedToId = assignedToFilter;

    const [leads, humanActivities, openTasks, completedTasksCount, salesReps] = await Promise.all([
      prisma.lead.findMany({
        where: leadWhere,
        select: {
          id: true,
          status: true,
          source: true,
          score: true,
          expectedValue: true,
          quantity: true,
          assignedToId: true,
          createdAt: true,
          updatedAt: true,
          convertedAt: true,
          lastContactedAt: true,
          nextFollowUpAt: true,
        },
      }),
      prisma.leadActivity.findMany({
        where: {
          employeeId: { not: null },
          type: { in: ["CALL", "WHATSAPP", "EMAIL", "MEETING", "FOLLOW_UP", "NOTE", "STATUS_CHANGE", "CONVERTED"] },
          ...activityWhereLeadFilter,
        },
        select: {
          leadId: true,
          type: true,
          employeeId: true,
          createdAt: true,
        },
      }),
      prisma.leadTask.findMany({
        where: {
          status: { in: ["PENDING", "IN_PROGRESS"] },
          ...taskWhereFilter,
        },
        select: {
          dueAt: true,
          assignedToId: true,
        },
      }),
      prisma.leadTask.count({
        where: {
          status: "COMPLETED",
          ...(rangeStart ? { completedAt: { gte: rangeStart } } : {}),
          ...taskWhereFilter,
        },
      }),
      prisma.employee.findMany({
        where: {
          isActive: true,
          OR: [
            { department: { equals: "SALES", mode: "insensitive" } },
            { roleTitle: { contains: "sales", mode: "insensitive" } },
            { assignedLeads: { some: {} } },
            { leadActivities: { some: {} } },
            { user: { role: { in: ["ADMIN", "SUPER_ADMIN"] } } },
          ],
        },
        select: { id: true, name: true, employeeCode: true, roleTitle: true },
        orderBy: { name: "asc" },
      }),
    ]);

    // Map earliest human response per lead + activity counts in selected period
    const firstTouchMap = new Map<string, Date>();
    const activityLeadSet = new Set<string>();
    const activityCounts = {
      calls: 0,
      whatsapp: 0,
      emails: 0,
      meetings: 0,
      notes: 0,
      totalTouchpoints: 0,
    };
    const repActivityCounts = new Map<string, number>();

    for (const act of humanActivities) {
      if (FIRST_RESPONSE_ACTIVITY_TYPES.has(act.type)) {
        activityLeadSet.add(act.leadId);
        const existing = firstTouchMap.get(act.leadId);
        if (!existing || act.createdAt < existing) {
          firstTouchMap.set(act.leadId, act.createdAt);
        }
      }

      if (!rangeStart || act.createdAt >= rangeStart) {
        if (act.type === "CALL") activityCounts.calls++;
        else if (act.type === "WHATSAPP") activityCounts.whatsapp++;
        else if (act.type === "EMAIL") activityCounts.emails++;
        else if (act.type === "MEETING") activityCounts.meetings++;
        else if (act.type === "NOTE") activityCounts.notes++;

        if (TOUCH_ACTIVITY_TYPES.has(act.type)) {
          activityCounts.totalTouchpoints++;
          if (act.employeeId) {
            repActivityCounts.set(act.employeeId, (repActivityCounts.get(act.employeeId) || 0) + 1);
          }
        }
      }
    }

    const totalLeads = leads.length;
    let newInPeriod = 0;
    let newInPrevPeriod = 0;
    let newLast7 = 0;
    let newPrev7 = 0;
    let qualifiedTotal = 0;
    let qualifiedLast7 = 0;
    let qualifiedPrev7 = 0;
    let interestedTotal = 0;
    let wonTotal = 0;
    let wonInPeriod = 0;
    let lostInPeriod = 0;
    let lostTotal = 0;
    let hotLeads = 0;
    let contactedTotal = 0;
    let unassignedActive = 0;
    let overdueFollowUps = 0;
    let dueTodayFollowUps = 0;
    let pipelineValue = 0;
    let pricedOpenLeadCount = 0;
    let totalPipelineUnits = 0;
    let leadsWithQuantityCount = 0;
    let wonValueInPeriod = 0;
    let wonValueTotal = 0;

    const stageStatsMap = new Map<string, { count: number; value: number; units: number }>();
    const sourceStatsMap = new Map<
      string,
      { count: number; contacted: number; qualified: number; converted: number; value: number; units: number }
    >();
    const repStatsMap = new Map<
      string,
      {
        ownedLeads: number;
        contactedLeads: number;
        interestedCount: number;
        convertedCount: number;
        pipelineValue: number;
        wonValue: number;
        responseHours: number[];
      }
    >();
    const sparklineBuckets = new Array(sparkDays).fill(0);
    const responseHoursAll: number[] = [];
    const responseHoursInPeriod: number[] = [];

    for (const rep of salesReps) {
      repStatsMap.set(rep.id, {
        ownedLeads: 0,
        contactedLeads: 0,
        interestedCount: 0,
        convertedCount: 0,
        pipelineValue: 0,
        wonValue: 0,
        responseHours: [],
      });
    }

    let scopedLeadCount = 0;

    for (const lead of leads) {
      const status = lead.status as LeadStage;
      const isQualifiedPlus = QUALIFIED_PLUS_STAGES.has(status);
      const isWon = WON_SET.has(status);
      const isLost = status === "NOT_INTERESTED";
      const isTerminal = isWon || isLost;
      const value = lead.expectedValue || 0;
      const qty = lead.quantity || 0;

      // Stage breakdown
      const st = stageStatsMap.get(status) || { count: 0, value: 0, units: 0 };
      st.count++;
      st.value += value;
      st.units += qty;
      stageStatsMap.set(status, st);

      // Intake counts & sparkline
      if (lead.createdAt >= since7) newLast7++;
      else if (lead.createdAt >= prev7) newPrev7++;

      if (!rangeStart || lead.createdAt >= rangeStart) {
        newInPeriod++;
        scopedLeadCount++;
      } else if (prevRangeStart && lead.createdAt >= prevRangeStart) {
        newInPrevPeriod++;
      }

      if (lead.createdAt >= sparkStart) {
        const dayIndex = Math.floor((lead.createdAt.getTime() - sparkStart.getTime()) / 86400000);
        if (dayIndex >= 0 && dayIndex < sparkDays) {
          sparklineBuckets[dayIndex]++;
        }
      }

      // First touch & contact coverage
      const firstActivityAt = firstTouchMap.get(lead.id) || null;
      const effectiveFirstTouch = firstActivityAt || lead.lastContactedAt || null;
      const isContacted =
        lead.lastContactedAt != null || activityLeadSet.has(lead.id) || status !== "NEW_LEAD";

      if (isContacted) {
        contactedTotal++;
      }

      let responseHr: number | null = null;
      if (effectiveFirstTouch) {
        responseHr = Math.max(0, (effectiveFirstTouch.getTime() - lead.createdAt.getTime()) / 36e5);
        responseHoursAll.push(responseHr);
        if (!rangeStart || lead.createdAt >= rangeStart) {
          responseHoursInPeriod.push(responseHr);
        }
      }

      if (!isTerminal && !lead.assignedToId) unassignedActive++;

      if (status === "INTERESTED") interestedTotal++;
      if (isQualifiedPlus) {
        qualifiedTotal++;
        if (lead.updatedAt >= since7) qualifiedLast7++;
        else if (lead.updatedAt >= prev7) qualifiedPrev7++;
      }

      if (lead.score >= 8) hotLeads++;

      if (lead.nextFollowUpAt && !isTerminal) {
        if (lead.nextFollowUpAt < now) overdueFollowUps++;
        else if (lead.nextFollowUpAt >= todayStart && lead.nextFollowUpAt < todayEnd) dueTodayFollowUps++;
      }

      if (isWon) {
        wonTotal++;
        wonValueTotal += value;
        const wonDate = lead.convertedAt || lead.updatedAt;
        if (!rangeStart || wonDate >= rangeStart) {
          wonInPeriod++;
          wonValueInPeriod += value;
        }
      }
      if (isLost) {
        lostTotal++;
        if (!rangeStart || lead.updatedAt >= rangeStart) {
          lostInPeriod++;
        }
      }

      if (!isTerminal) {
        pipelineValue += value;
        if (value > 0) pricedOpenLeadCount++;
        totalPipelineUnits += qty;
        if (qty > 0) leadsWithQuantityCount++;
      }

      // Source performance breakdown
      const src = sourceStatsMap.get(lead.source) || {
        count: 0,
        contacted: 0,
        qualified: 0,
        converted: 0,
        value: 0,
        units: 0,
      };
      src.count++;
      if (isContacted) src.contacted++;
      if (isQualifiedPlus) src.qualified++;
      if (isWon) src.converted++;
      src.value += value;
      src.units += qty;
      sourceStatsMap.set(lead.source, src);

      // Rep performance breakdown
      if (lead.assignedToId && repStatsMap.has(lead.assignedToId)) {
        const rep = repStatsMap.get(lead.assignedToId)!;
        rep.ownedLeads++;
        if (isContacted) rep.contactedLeads++;
        if (status === "INTERESTED") rep.interestedCount++;
        if (isWon) rep.convertedCount++;
        if (!isTerminal) rep.pipelineValue += value;
        if (isWon) rep.wonValue += value;
        if (responseHr !== null) rep.responseHours.push(responseHr);
      }
    }

    const activeResponseHours =
      responseHoursInPeriod.length > 0 ? responseHoursInPeriod : responseHoursAll;
    activeResponseHours.sort((a, b) => a - b);
    const avgResponseHours =
      activeResponseHours.length > 0
        ? activeResponseHours.reduce((sum, x) => sum + x, 0) / activeResponseHours.length
        : null;
    const medianResponseHours = median(activeResponseHours);
    const within24hRatePct =
      activeResponseHours.length > 0
        ? round1((activeResponseHours.filter((h) => h <= 24).length / activeResponseHours.length) * 100)
        : null;

    // Task SLA counts
    let overdueTaskCount = 0;
    let todayTaskCount = 0;
    const repOpenTasks = new Map<string, number>();
    const repOverdueTasks = new Map<string, number>();

    for (const task of openTasks) {
      if (task.assignedToId) {
        repOpenTasks.set(task.assignedToId, (repOpenTasks.get(task.assignedToId) || 0) + 1);
      }
      if (task.dueAt < now) {
        overdueTaskCount++;
        if (task.assignedToId) {
          repOverdueTasks.set(task.assignedToId, (repOverdueTasks.get(task.assignedToId) || 0) + 1);
        }
      } else if (task.dueAt >= todayStart && task.dueAt < todayEnd) {
        todayTaskCount++;
      }
    }

    const funnel = LEAD_STAGE_ORDER.map((stage) => {
      const s = stageStatsMap.get(stage) || { count: 0, value: 0, units: 0 };
      return {
        stage,
        label: LEAD_STAGE_LABELS[stage],
        count: s.count,
        pct: totalLeads > 0 ? round1((s.count / totalLeads) * 100) : 0,
        value: s.value,
        units: s.units,
      };
    });

    const sourceBreakdown = Array.from(sourceStatsMap.entries())
      .map(([source, s]) => ({
        source,
        label: LEAD_SOURCE_LABELS[source as LeadSource] || source,
        count: s.count,
        pct: totalLeads > 0 ? round1((s.count / totalLeads) * 100) : 0,
        contacted: s.contacted,
        contactRatePct: s.count > 0 ? round1((s.contacted / s.count) * 100) : 0,
        qualified: s.qualified,
        converted: s.converted,
        conversionPct: s.count > 0 ? round1((s.converted / s.count) * 100) : 0,
        value: s.value,
        units: s.units,
      }))
      .sort((a, b) => b.count - a.count);

    const repLeaderboard = salesReps
      .map((rep) => {
        const r = repStatsMap.get(rep.id)!;
        const avgRepResp =
          r.responseHours.length > 0
            ? round1(r.responseHours.reduce((a, b) => a + b, 0) / r.responseHours.length)
            : null;
        return {
          id: rep.id,
          name: rep.name,
          employeeCode: rep.employeeCode,
          ownedLeads: r.ownedLeads,
          contactedLeads: r.contactedLeads,
          contactRatePct: r.ownedLeads > 0 ? round1((r.contactedLeads / r.ownedLeads) * 100) : 0,
          interestedCount: r.interestedCount,
          convertedCount: r.convertedCount,
          pipelineValue: r.pipelineValue,
          wonValue: r.wonValue,
          activitiesCount: repActivityCounts.get(rep.id) || 0,
          openTasks: repOpenTasks.get(rep.id) || 0,
          overdueTasks: repOverdueTasks.get(rep.id) || 0,
          avgResponseHours: avgRepResp,
        };
      })
      .sort((a, b) => b.convertedCount - a.convertedCount || b.activitiesCount - a.activitiesCount || b.ownedLeads - a.ownedLeads);

    // LeadSquared Conversion Rate: Converted / Total Leads * 100 (always numeric when leads > 0)
    const leadConversionRatePct = totalLeads > 0 ? round1((wonTotal / totalLeads) * 100) : 0;
    const winRatePct =
      wonInPeriod + lostInPeriod > 0
        ? round1((wonInPeriod / (wonInPeriod + lostInPeriod)) * 100)
        : null;
    const contactCoveragePct = totalLeads > 0 ? round1((contactedTotal / totalLeads) * 100) : 0;

    return NextResponse.json({
      range,
      totalLeads,
      scopedLeadCount,
      newLeads: {
        value: range === "7d" ? newLast7 : newInPeriod,
        last7: newLast7,
        changePct: rangeStart ? pctChange(newInPeriod, newInPrevPeriod) : pctChange(newLast7, newPrev7),
        sparkline: sparklineBuckets,
      },
      qualifiedLeads: {
        value: qualifiedTotal,
        interestedOnly: interestedTotal,
        changePct: pctChange(qualifiedLast7, qualifiedPrev7),
      },
      contactCoverage: {
        contacted: contactedTotal,
        untouched: Math.max(0, totalLeads - contactedTotal),
        ratePct: contactCoveragePct,
        unassignedActive,
      },
      hotLeads: { value: hotLeads },
      overdueFollowUps: { value: overdueFollowUps, dueToday: dueTodayFollowUps },
      wonInPeriod: { value: wonInPeriod, totalWon: wonTotal },
      lostInPeriod: { value: lostInPeriod, totalLost: lostTotal },
      // Keep legacy field names too so nothing breaks
      wonLast30Days: { value: wonInPeriod },
      lostLast30Days: { value: lostInPeriod },
      conversionRatePct: leadConversionRatePct,
      conversionRate30Days: winRatePct,
      winRatePct,
      pipelineValue,
      pricedOpenLeadCount,
      totalPipelineUnits,
      leadsWithQuantityCount,
      wonValueInPeriod,
      wonValueLast30Days: wonValueInPeriod,
      wonValueTotal,
      avgDealValue: wonTotal > 0 ? Math.round(wonValueTotal / wonTotal) : 0,
      avgResponseTimeHours: avgResponseHours !== null ? round1(avgResponseHours) : null,
      medianResponseTimeHours: medianResponseHours !== null ? round1(medianResponseHours) : null,
      within24hRatePct,
      respondedLeadCount: activeResponseHours.length,
      activityCounts: {
        ...activityCounts,
        tasksCompleted: completedTasksCount,
      },
      funnel,
      sourceBreakdown,
      repLeaderboard,
      salesReps,
      tasks: {
        overdue: overdueTaskCount,
        dueToday: todayTaskCount,
        totalOpen: openTasks.length,
        completedInPeriod: completedTasksCount,
      },
    });
  } catch (error: any) {
    console.error("[CRM_DASHBOARD_STATS_ERROR]", error);
    return NextResponse.json({ error: "Failed to load dashboard stats" }, { status: 500 });
  }
}
