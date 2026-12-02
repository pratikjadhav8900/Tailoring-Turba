import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockCrmAuth, mockPrisma } = vi.hoisted(() => {
  const prismaMock: any = {
    lead: {
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    leadActivity: {
      findMany: vi.fn(),
      createMany: vi.fn(),
    },
    leadTask: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
    employee: {
      findMany: vi.fn(),
    },
    $transaction: vi.fn(async (cb: any) => cb(prismaMock)),
  };
  return {
    mockCrmAuth: vi.fn(),
    mockPrisma: prismaMock,
  };
});

vi.mock("@/lib/crm/auth", () => ({
  requireCrmAuth: () => mockCrmAuth(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}));

import { GET as getDashboardStats } from "@/app/api/crm/dashboard/stats/route";
import { POST as bulkUpdateLeads } from "@/app/api/crm/leads/bulk/route";

describe("CRM LeadSquared-style KPI Calculations & Bulk Status Tracking", () => {
  const pratikContext = {
    employee: { id: "emp-pratik", name: "Pratik Jadhav", employeeCode: "TT003" },
    userRole: "ADMIN",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockCrmAuth.mockResolvedValue({ context: pratikContext });
  });

  it("excludes system logs from response time, uses earliest human touch, and calculates LeadSquared KPIs accurately", async () => {
    const t0 = new Date(Date.now() - 10 * 3600 * 1000); // 10 hours ago
    const t0Plus2h = new Date(t0.getTime() + 2 * 3600 * 1000);
    const t0Plus8h = new Date(t0.getTime() + 8 * 3600 * 1000);
    const t1 = new Date(Date.now() - 6 * 3600 * 1000); // 6 hours ago
    const t1Plus4h = new Date(t1.getTime() + 4 * 3600 * 1000);

    mockPrisma.lead.findMany.mockResolvedValueOnce([
      {
        id: "lead-1",
        status: "CONVERTED",
        source: "WEBSITE",
        score: 9,
        expectedValue: 50000,
        quantity: 200,
        assignedToId: "emp-pratik",
        createdAt: t0,
        updatedAt: t0Plus2h,
        convertedAt: t0Plus2h,
        lastContactedAt: t0Plus8h,
        nextFollowUpAt: null,
      },
      {
        id: "lead-2",
        status: "INTERESTED",
        source: "META_ADS",
        score: 7,
        expectedValue: 30000,
        quantity: 100,
        assignedToId: "emp-pratik",
        createdAt: t1,
        updatedAt: t1Plus4h,
        convertedAt: null,
        lastContactedAt: t1Plus4h,
        nextFollowUpAt: new Date(Date.now() - 3600 * 1000), // overdue follow-up
      },
      {
        id: "lead-3",
        status: "NEW_LEAD",
        source: "OLD_CUSTOMER_DATA",
        score: 0,
        expectedValue: null,
        quantity: 500,
        assignedToId: null,
        createdAt: t1,
        updatedAt: t1,
        convertedAt: null,
        lastContactedAt: null,
        nextFollowUpAt: null,
      },
      {
        id: "lead-4",
        status: "NOT_INTERESTED",
        source: "OLD_CUSTOMER_DATA",
        score: 1,
        expectedValue: 10000,
        quantity: 50,
        assignedToId: "emp-pratik",
        createdAt: t1,
        updatedAt: t1Plus4h,
        convertedAt: null,
        lastContactedAt: t1Plus4h,
        nextFollowUpAt: null,
      },
    ]);

    // First-call activities only come from Prisma with employeeId != null in production,
    // verify BOTH earliest activity selection (2h not 8h on lead-1) AND activity counting.
    mockPrisma.leadActivity.findMany.mockResolvedValueOnce([
      { leadId: "lead-1", type: "CALL", employeeId: "emp-pratik", createdAt: t0Plus2h },
      { leadId: "lead-1", type: "WHATSAPP", employeeId: "emp-pratik", createdAt: t0Plus8h },
      { leadId: "lead-2", type: "EMAIL", employeeId: "emp-pratik", createdAt: t1Plus4h },
    ]);

    mockPrisma.leadTask.findMany.mockResolvedValueOnce([
      { dueAt: new Date(Date.now() - 1800 * 1000), assignedToId: "emp-pratik" },
      { dueAt: new Date(Date.now() + 1800 * 1000), assignedToId: "emp-pratik" },
    ]);
    mockPrisma.leadTask.count.mockResolvedValueOnce(1);
    mockPrisma.employee.findMany.mockResolvedValueOnce([
      { id: "emp-pratik", name: "Pratik Jadhav", employeeCode: "TT003", roleTitle: "Sales" },
    ]);

    const res = await getDashboardStats(
      new NextRequest("http://localhost:3000/api/crm/dashboard/stats?range=30d")
    );
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.totalLeads).toBe(4);
    expect(data.contactCoverage).toEqual({
      contacted: 3, // lead-1, lead-2, lead-4 (lead-3 untouched)
      untouched: 1,
      ratePct: 75,
      unassignedActive: 1,
    });
    // Response diffs: lead-1 = 2h (earliest human touch, not 8h), lead-2 = 4h, lead-4 fallback lastContactedAt = 4h => avg = (2+4+4)/3 = 3.3h, median = 4h
    expect(data.avgResponseTimeHours).toBe(3.3);
    expect(data.medianResponseTimeHours).toBe(4);
    expect(data.within24hRatePct).toBe(100);
    expect(data.respondedLeadCount).toBe(3);

    // LeadSquared Conversion Rate: 1 / 4 = 25%, Win Rate: 1 / (1 + 1) = 50%
    expect(data.conversionRatePct).toBe(25);
    expect(data.winRatePct).toBe(50);

    // Active pipeline (non-terminal = lead-2 + lead-3): value = 30000, units = 100 + 500 = 600 pcs
    expect(data.pipelineValue).toBe(30000);
    expect(data.pricedOpenLeadCount).toBe(1);
    expect(data.totalPipelineUnits).toBe(600);
    expect(data.wonValueInPeriod).toBe(50000);
    expect(data.avgDealValue).toBe(50000);

    // Activities breakdown
    expect(data.activityCounts).toEqual({
      calls: 1,
      whatsapp: 1,
      emails: 1,
      meetings: 0,
      notes: 0,
      totalTouchpoints: 3,
      tasksCompleted: 1,
    });

    // Source breakdown & rep leaderboard populated
    expect(data.sourceBreakdown.length).toBe(3);
    expect(data.repLeaderboard[0]).toMatchObject({
      id: "emp-pratik",
      ownedLeads: 3,
      contactedLeads: 3,
      convertedCount: 1,
      activitiesCount: 3,
      openTasks: 2,
      overdueTasks: 1,
    });
  });

  it("bulk status update to CONVERTED stamps both lastContactedAt and convertedAt", async () => {
    mockPrisma.lead.updateMany.mockResolvedValueOnce({ count: 2 });
    mockPrisma.leadActivity.createMany.mockResolvedValueOnce({ count: 2 });

    const req = new NextRequest("http://localhost:3000/api/crm/leads/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        leadIds: ["lead-a", "lead-b"],
        action: "status",
        value: "CONVERTED",
      }),
    });

    const res = await bulkUpdateLeads(req);
    expect(res.status).toBe(200);
    expect(mockPrisma.lead.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["lead-a", "lead-b"] } },
      data: expect.objectContaining({
        status: "CONVERTED",
        lastContactedAt: expect.any(Date),
        convertedAt: expect.any(Date),
      }),
    });
  });
});
