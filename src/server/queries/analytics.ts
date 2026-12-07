import { Prisma } from "@prisma/client";
import type { TenantAuthContext } from "@/server/auth/context";
import { assertPermission } from "@/server/auth/context";
import { prisma } from "@/server/db";
import { isBranchScopedRole } from "@/server/rbac/permissions";
import { getStatusLabel } from "@/server/rbac/workflow";

export interface DashboardFilterInput {
  dateFrom: Date;
  dateTo: Date;
  branchId?: string | null;
  granularity?: "day" | "week" | "month";
}

export async function getDashboardData(
  ctx: TenantAuthContext,
  input: DashboardFilterInput
) {
  assertPermission(ctx, "dashboard.view");

  const effectiveBranchId =
    isBranchScopedRole(ctx.role) ? ctx.branchId : input.branchId || null;

  const canViewFinance = ctx.permissions.has("finance.view");
  const tz = ctx.settings.timezone || "UTC";
  const granularity = input.granularity ?? "day";
  const truncUnit =
    granularity === "month"
      ? "month"
      : granularity === "week"
      ? "week"
      : "day";

  const branchSql = effectiveBranchId
    ? Prisma.sql`AND ("originBranchId" = ${effectiveBranchId} OR "destinationBranchId" = ${effectiveBranchId} OR "currentBranchId" = ${effectiveBranchId})`
    : Prisma.empty;

  const prismaBranchFilter: Prisma.ShipmentWhereInput = effectiveBranchId
    ? {
        OR: [
          { originBranchId: effectiveBranchId },
          { destinationBranchId: effectiveBranchId },
          { currentBranchId: effectiveBranchId },
        ],
      }
    : {};

  const rangeWhere: Prisma.ShipmentWhereInput = {
    createdAt: { gte: input.dateFrom, lte: input.dateTo },
    bookingConfirmation: "CONFIRMED",
    ...prismaBranchFilter,
  };

  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);

  const [
    totalInRange,
    todayBookings,
    statusCounts,
    scopeCounts,
    paymentCounts,
    trendRows,
    recentShipments,
    recentEvents,
    branches,
    topDestRows,
    branchPerfRows,
  ] = await Promise.all([
    ctx.db.shipment.count({ where: rangeWhere }),
    ctx.db.shipment.count({
      where: {
        createdAt: { gte: todayStart },
        bookingConfirmation: "CONFIRMED",
        ...prismaBranchFilter,
      },
    }),
    ctx.db.shipment.groupBy({
      by: ["currentStatus"],
      where: rangeWhere,
      _count: { _all: true },
    }),
    ctx.db.shipment.groupBy({
      by: ["scope"],
      where: rangeWhere,
      _count: { _all: true },
    }),
    ctx.db.shipment.groupBy({
      by: ["paymentStatus"],
      where: { ...rangeWhere, currentStatus: { not: "CANCELLED" } },
      _count: { _all: true },
      _sum: { totalAmount: true, amountPaid: true },
    }),
    prisma.$queryRaw<
      Array<{ bucket: Date; shipments: number; revenue: number }>
    >`
      SELECT
        date_trunc(${truncUnit}, ("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}) AS bucket,
        COUNT(*)::int AS shipments,
        COALESCE(SUM(CASE WHEN "currentStatus" != 'CANCELLED' AND "paymentStatus" = 'PAID' THEN "amountPaid" ELSE 0 END), 0)::float8 AS revenue
      FROM "shipments"
      WHERE "companyId" = ${ctx.companyId}
        AND "bookingConfirmation" = 'CONFIRMED'
        AND "createdAt" >= ${input.dateFrom}
        AND "createdAt" <= ${input.dateTo}
        ${branchSql}
      GROUP BY 1
      ORDER BY 1 ASC
    `,
    ctx.db.shipment.findMany({
      where: rangeWhere,
      orderBy: { createdAt: "desc" },
      take: 8,
      include: {
        serviceType: { select: { name: true } },
        originBranch: { select: { name: true } },
      },
    }),
    ctx.db.shipmentEvent.findMany({
      where: {
        createdAt: { gte: input.dateFrom, lte: input.dateTo },
        shipment: { bookingConfirmation: "CONFIRMED" },
        ...(effectiveBranchId ? { branchId: effectiveBranchId } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 10,
      include: {
        shipment: { select: { id: true, trackingNumber: true } },
        createdBy: { select: { name: true } },
      },
    }),
    ctx.db.branch.findMany({
      where: { isActive: true },
      select: { id: true, name: true, code: true },
      orderBy: { name: "asc" },
    }),
    prisma.$queryRaw<
      Array<{ city: string; country: string; count: number }>
    >`
      SELECT "destinationCity" AS city, "destinationCountry" AS country, COUNT(*)::int AS count
      FROM "shipments"
      WHERE "companyId" = ${ctx.companyId}
        AND "bookingConfirmation" = 'CONFIRMED'
        AND "createdAt" >= ${input.dateFrom}
        AND "createdAt" <= ${input.dateTo}
        ${branchSql}
      GROUP BY 1, 2
      ORDER BY 3 DESC
      LIMIT 6
    `,
    prisma.$queryRaw<
      Array<{
        branchId: string;
        bookings: number;
        delivered: number;
        revenue: number;
        onTime: number;
      }>
    >`
      SELECT
        "originBranchId" AS "branchId",
        COUNT(*)::int AS bookings,
        COUNT(*) FILTER (WHERE "currentStatus" = 'DELIVERED')::int AS delivered,
        COALESCE(SUM(CASE WHEN "currentStatus" != 'CANCELLED' AND "paymentStatus" = 'PAID' THEN "amountPaid" ELSE 0 END), 0)::float8 AS revenue,
        COUNT(*) FILTER (
          WHERE "currentStatus" = 'DELIVERED'
            AND ("estimatedDeliveryDate" IS NULL OR "deliveredAt" <= "estimatedDeliveryDate")
        )::int AS "onTime"
      FROM "shipments"
      WHERE "companyId" = ${ctx.companyId}
        AND "bookingConfirmation" = 'CONFIRMED'
        AND "createdAt" >= ${input.dateFrom}
        AND "createdAt" <= ${input.dateTo}
        ${effectiveBranchId ? Prisma.sql`AND "originBranchId" = ${effectiveBranchId}` : Prisma.empty}
      GROUP BY 1
    `,
  ]);

  const statusMap = new Map<string, number>();
  for (const row of statusCounts) {
    statusMap.set(row.currentStatus, row._count._all);
  }

  const pendingCount =
    (statusMap.get("BOOKED") ?? 0) +
    (statusMap.get("RECEIVED") ?? 0) +
    (statusMap.get("PROCESSING") ?? 0) +
    (statusMap.get("READY_FOR_DISPATCH") ?? 0) +
    (statusMap.get("ON_HOLD") ?? 0);

  const inTransitCount =
    (statusMap.get("DISPATCHED") ?? 0) +
    (statusMap.get("IN_TRANSIT") ?? 0) +
    (statusMap.get("ARRIVED_AT_HUB") ?? 0);

  const outForDeliveryCount = statusMap.get("OUT_FOR_DELIVERY") ?? 0;
  const deliveredCount = statusMap.get("DELIVERED") ?? 0;
  const returnedCount = statusMap.get("RETURNED") ?? 0;

  const perfByBranch = new Map(branchPerfRows.map((r) => [r.branchId, r]));

  // Revenue counts ONLY PAID shipments; unpaid/partial remaining balances are tracked separately
  let paidRevenueTotal = 0;
  let outstandingTotal = 0;
  for (const row of paymentCounts) {
    const sumTotal = Number(row._sum.totalAmount ?? 0);
    const sumPaid = Number(row._sum.amountPaid ?? 0);
    if (row.paymentStatus === "PAID") {
      paidRevenueTotal += sumPaid;
    } else if (
      row.paymentStatus === "UNPAID" ||
      row.paymentStatus === "PARTIAL"
    ) {
      outstandingTotal += Math.max(0, sumTotal - sumPaid);
    }
  }

  return {
    canViewFinance,
    effectiveBranchId,
    currency: ctx.settings.currency,
    stats: {
      totalShipments: totalInRange,
      todayBookings,
      pendingShipments: pendingCount,
      inTransitShipments: inTransitCount,
      outForDelivery: outForDeliveryCount,
      delivered: deliveredCount,
      returned: returnedCount,
      totalRevenue: canViewFinance
        ? Number(paidRevenueTotal.toFixed(2))
        : null,
      outstandingRevenue: canViewFinance
        ? Number(outstandingTotal.toFixed(2))
        : null,
    },
    volumeTrend: trendRows.map((r) => ({
      date: r.bucket.toISOString(),
      shipments: r.shipments,
      revenue: canViewFinance ? Number(r.revenue.toFixed(2)) : 0,
    })),
    scopeBreakdown: scopeCounts.map((s) => ({
      scope: s.scope,
      count: s._count._all,
    })),
    statusDistribution: Array.from(statusMap.entries()).map(([status, count]) => ({
      status,
      label: getStatusLabel(ctx.settings.statusWorkflow, status as never),
      count,
    })),
    paymentBreakdown: canViewFinance
      ? paymentCounts.map((p) => ({
          status: p.paymentStatus,
          count: p._count._all,
          totalAmount: Number(p._sum.totalAmount ?? 0),
          amountPaid: Number(p._sum.amountPaid ?? 0),
        }))
      : [],
    recentShipments: recentShipments.map((s) => ({
      id: s.id,
      trackingNumber: s.trackingNumber,
      receiverName: s.receiverName,
      destinationCity: s.destinationCity,
      destinationCountry: s.destinationCountry,
      serviceName: s.serviceType.name,
      originBranchName: s.originBranch.name,
      currentStatus: s.currentStatus,
      statusLabel: getStatusLabel(ctx.settings.statusWorkflow, s.currentStatus),
      paymentStatus: s.paymentStatus,
      onlinePaymentStatus: s.onlinePaymentStatus,
      totalAmount: Number(s.totalAmount),
      currency: s.currency,
      createdAt: s.createdAt.toISOString(),
    })),
    recentActivities: recentEvents.map((e) => ({
      id: e.id,
      shipmentId: e.shipment.id,
      trackingNumber: e.shipment.trackingNumber,
      status: e.status,
      statusLabel: getStatusLabel(ctx.settings.statusWorkflow, e.status),
      location: e.location,
      actorName: e.createdBy?.name ?? "System",
      createdAt: e.createdAt.toISOString(),
    })),
    branchPerformance: branches
      .filter((b) => !effectiveBranchId || b.id === effectiveBranchId)
      .map((b) => {
        const p = perfByBranch.get(b.id);
        const bookings = p?.bookings ?? 0;
        const delivered = p?.delivered ?? 0;
        const onTimeRate =
          delivered > 0 ? Math.round(((p?.onTime ?? 0) / delivered) * 100) : null;
        return {
          id: b.id,
          name: b.name,
          code: b.code,
          bookings,
          delivered,
          onTimeRate,
          revenue: canViewFinance ? Number((p?.revenue ?? 0).toFixed(2)) : null,
        };
      }),
    topDestinations: topDestRows,
    branches,
  };
}
