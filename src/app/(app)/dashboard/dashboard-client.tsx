"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  CalendarPlus,
  CheckCircle2,
  Clock,
  DollarSign,
  MapPin,
  Package,
  Plus,
  RotateCcw,
  SearchCheck,
  Truck,
  UserPlus,
} from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { DateText, Money } from "@/components/app/money-date";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatMoney } from "@/lib/money";
import { getCountryName } from "@/lib/constants";
import type { getDashboardData } from "@/server/queries/analytics";

type DashboardData = Awaited<ReturnType<typeof getDashboardData>>;

interface DashboardClientProps {
  data: DashboardData;
  rangeKey: string;
  fromStr: string;
  toStr: string;
  granularity: "day" | "week" | "month";
  selectedBranchId: string;
  branchLocked: boolean;
  timezone: string;
  dateFormat: string;
  permissions: {
    canCreateShipment: boolean;
    canManageCustomer: boolean;
    canAssignDelivery: boolean;
    canViewShipment: boolean;
  };
}

const volumeChartConfig: ChartConfig = {
  shipments: {
    label: "Shipments",
    color: "var(--chart-1)",
  },
  revenue: {
    label: "Revenue",
    color: "var(--chart-2)",
  },
};

const scopeChartConfig: ChartConfig = {
  DOMESTIC: { label: "Domestic", color: "var(--chart-1)" },
  INTERNATIONAL: { label: "International", color: "var(--chart-2)" },
};

const statusChartConfig: ChartConfig = {
  count: { label: "Shipments", color: "var(--chart-1)" },
};

export function DashboardClient({
  data,
  rangeKey,
  fromStr,
  toStr,
  granularity,
  selectedBranchId,
  branchLocked,
  timezone,
  dateFormat,
  permissions,
}: DashboardClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [customFrom, setCustomFrom] = React.useState(fromStr);
  const [customTo, setCustomTo] = React.useState(toStr);

  const pushParams = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (!v) next.delete(k);
      else next.set(k, v);
    }
    router.push(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const formattedTrend = data.volumeTrend.map((pt) => {
    const d = new Date(pt.date);
    const label =
      granularity === "month"
        ? d.toLocaleDateString("en-US", { month: "short", year: "2-digit" })
        : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    return {
      ...pt,
      label,
    };
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operations Dashboard"
        description="Live shipment volume, transit status, and branch performance."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={rangeKey}
              onValueChange={(v) => {
                if (v !== "custom") {
                  pushParams({ range: v, from: null, to: null });
                } else {
                  pushParams({ range: "custom", from: customFrom, to: customTo });
                }
              }}
            >
              <SelectTrigger className="h-8 w-36 text-[12px]">
                <SelectValue placeholder="Date range" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="today">Today</SelectItem>
                <SelectItem value="7d">Last 7 days</SelectItem>
                <SelectItem value="30d">Last 30 days</SelectItem>
                <SelectItem value="month">This month</SelectItem>
                <SelectItem value="custom">Custom range</SelectItem>
              </SelectContent>
            </Select>

            {rangeKey === "custom" ? (
              <div className="flex items-center gap-1.5">
                <Input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="h-8 w-34 text-[12px]"
                />
                <span className="text-xs text-muted-foreground">–</span>
                <Input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="h-8 w-34 text-[12px]"
                />
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-8 px-2.5 text-xs"
                  onClick={() =>
                    pushParams({ range: "custom", from: customFrom, to: customTo })
                  }
                >
                  Apply
                </Button>
              </div>
            ) : null}

            <Select
              value={selectedBranchId}
              disabled={branchLocked}
              onValueChange={(v) =>
                pushParams({ branchId: v === "ALL" ? null : v })
              }
            >
              <SelectTrigger className="h-8 w-44 text-[12px]">
                <SelectValue placeholder="Branch" />
              </SelectTrigger>
              <SelectContent>
                {!branchLocked ? (
                  <SelectItem value="ALL">All Branches</SelectItem>
                ) : null}
                {data.branches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        }
      />

      {/* Quick Actions */}
      <div className="flex flex-wrap items-center gap-2">
        {permissions.canCreateShipment ? (
          <Button asChild size="sm">
            <Link href="/shipments/new">
              <Plus className="mr-1.5 size-4" />
              Create Shipment
            </Link>
          </Button>
        ) : null}
        {permissions.canManageCustomer ? (
          <Button asChild variant="outline" size="sm">
            <Link href="/customers?new=1">
              <UserPlus className="mr-1.5 size-4" />
              Add Customer
            </Link>
          </Button>
        ) : null}
        {permissions.canAssignDelivery ? (
          <Button asChild variant="outline" size="sm">
            <Link href="/delivery">
              <MapPin className="mr-1.5 size-4" />
              Assign Delivery
            </Link>
          </Button>
        ) : null}
        {permissions.canViewShipment ? (
          <Button asChild variant="outline" size="sm">
            <Link href="/tracking">
              <SearchCheck className="mr-1.5 size-4" />
              Track Shipment
            </Link>
          </Button>
        ) : null}
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Shipments"
          value={data.stats.totalShipments.toLocaleString()}
          hint="In selected period"
          icon={Package}
        />
        <StatCard
          label="Today's Bookings"
          value={data.stats.todayBookings.toLocaleString()}
          hint="Booked since 00:00 UTC"
          icon={CalendarPlus}
        />
        <StatCard
          label="Pending Processing"
          value={data.stats.pendingShipments.toLocaleString()}
          hint="Booked, received & ready"
          icon={Clock}
        />
        <StatCard
          label="In Transit"
          value={data.stats.inTransitShipments.toLocaleString()}
          hint="Dispatched & hub transit"
          icon={Truck}
        />
        <StatCard
          label="Out for Delivery"
          value={data.stats.outForDelivery.toLocaleString()}
          hint="With delivery riders"
          icon={MapPin}
        />
        <StatCard
          label="Delivered"
          value={data.stats.delivered.toLocaleString()}
          hint="Completed deliveries"
          icon={CheckCircle2}
        />
        <StatCard
          label="Returned"
          value={data.stats.returned.toLocaleString()}
          hint="Returned to sender"
          icon={RotateCcw}
        />
        {data.canViewFinance && data.stats.totalRevenue !== null ? (
          <StatCard
            label="Total Revenue"
            value={formatMoney(data.stats.totalRevenue, data.currency)}
            hint="Excludes cancelled bookings"
            icon={DollarSign}
            mono
          />
        ) : null}
      </div>

      {/* Volume Trend + Domestic vs International */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="shadow-xs lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-semibold">
              Shipment Volume Trend
            </CardTitle>
            <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5 text-[11px]">
              {(["day", "week", "month"] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => pushParams({ granularity: g })}
                  className={
                    granularity === g
                      ? "rounded bg-card px-2 py-0.5 font-medium text-foreground shadow-2xs"
                      : "px-2 py-0.5 text-muted-foreground hover:text-foreground"
                  }
                >
                  {g === "day" ? "Daily" : g === "week" ? "Weekly" : "Monthly"}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent>
            {formattedTrend.length === 0 ? (
              <p className="py-16 text-center text-[13px] text-muted-foreground">
                No shipment volume in this period.
              </p>
            ) : (
              <ChartContainer config={volumeChartConfig} className="h-64 w-full">
                <AreaChart data={formattedTrend}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    fontSize={11}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    fontSize={11}
                    allowDecimals={false}
                  />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Area
                    type="monotone"
                    dataKey="shipments"
                    stroke="var(--color-shipments)"
                    fill="var(--color-shipments)"
                    fillOpacity={0.14}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              Domestic vs International
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.scopeBreakdown.length === 0 ? (
              <p className="py-16 text-center text-[13px] text-muted-foreground">
                No shipments recorded.
              </p>
            ) : (
              <div className="space-y-3">
                <ChartContainer
                  config={scopeChartConfig}
                  className="mx-auto h-48 w-full max-w-[240px]"
                >
                  <PieChart>
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Pie
                      data={data.scopeBreakdown}
                      dataKey="count"
                      nameKey="scope"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={3}
                    >
                      {data.scopeBreakdown.map((entry) => (
                        <Cell
                          key={entry.scope}
                          fill={
                            entry.scope === "DOMESTIC"
                              ? "var(--chart-1)"
                              : "var(--chart-2)"
                          }
                        />
                      ))}
                    </Pie>
                  </PieChart>
                </ChartContainer>
                <div className="space-y-1.5 border-t border-border pt-3 text-[12px]">
                  {data.scopeBreakdown.map((item) => (
                    <div
                      key={item.scope}
                      className="flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className="size-2.5 rounded-full"
                          style={{
                            backgroundColor:
                              item.scope === "DOMESTIC"
                                ? "var(--chart-1)"
                                : "var(--chart-2)",
                          }}
                        />
                        <span className="capitalize">
                          {item.scope.toLowerCase()}
                        </span>
                      </span>
                      <span className="font-mono font-medium tabular-nums">
                        {item.count}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Status Distribution + Revenue / Payment Breakdown */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              Shipment Status Distribution
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.statusDistribution.length === 0 ? (
              <p className="py-12 text-center text-[13px] text-muted-foreground">
                No status data available.
              </p>
            ) : (
              <ChartContainer config={statusChartConfig} className="h-64 w-full">
                <BarChart
                  data={data.statusDistribution}
                  layout="vertical"
                  margin={{ left: 16 }}
                >
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" fontSize={11} allowDecimals={false} />
                  <YAxis
                    dataKey="label"
                    type="category"
                    width={130}
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                  />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar
                    dataKey="count"
                    fill="var(--color-count)"
                    radius={[0, 4, 4, 0]}
                  />
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>

        {data.canViewFinance ? (
          <Card className="shadow-xs">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">
                Revenue Trend & Payment Breakdown
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {formattedTrend.length > 0 ? (
                <ChartContainer
                  config={volumeChartConfig}
                  className="h-40 w-full"
                >
                  <BarChart data={formattedTrend}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="label"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis fontSize={11} tickLine={false} axisLine={false} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Bar
                      dataKey="revenue"
                      fill="var(--color-revenue)"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ChartContainer>
              ) : null}

              <div className="grid grid-cols-1 gap-2 border-t border-border pt-3 sm:grid-cols-3">
                {data.paymentBreakdown.map((p) => (
                  <div
                    key={p.status}
                    className="rounded-md border border-border bg-muted/30 p-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <StatusBadge status={p.status} />
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        {p.count}
                      </span>
                    </div>
                    <p className="mt-1.5 font-mono text-sm font-semibold tabular-nums">
                      {formatMoney(p.totalAmount, data.currency)}
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card className="shadow-xs">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">
                Top Destinations
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="divide-y divide-border text-[13px]">
                {data.topDestinations.map((dest) => (
                  <li
                    key={`${dest.city}-${dest.country}`}
                    className="flex items-center justify-between py-2.5"
                  >
                    <span>
                      {dest.city}, {getCountryName(dest.country)}
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      {dest.count}
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Recent Shipments + Recent Activity */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="shadow-xs xl:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle className="text-sm font-semibold">
              Recent Shipments
            </CardTitle>
            <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
              <Link href="/shipments">
                View all <ArrowRight className="ml-1 size-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table className="text-[13px]">
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead className="pl-4">Tracking #</TableHead>
                    <TableHead>Receiver</TableHead>
                    <TableHead>Destination</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="pr-4 text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.recentShipments.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="pl-4 font-mono font-medium">
                        <Link
                          href={`/shipments/${s.id}`}
                          className="text-[var(--brand-secondary)] hover:underline"
                        >
                          {s.trackingNumber}
                        </Link>
                      </TableCell>
                      <TableCell className="max-w-36 truncate">
                        {s.receiverName}
                      </TableCell>
                      <TableCell>
                        {s.destinationCity}, {s.destinationCountry}
                      </TableCell>
                      <TableCell>
                        <StatusBadge
                          status={s.currentStatus}
                          label={s.statusLabel}
                        />
                      </TableCell>
                      <TableCell className="pr-4 text-right">
                        <Money amount={s.totalAmount} currency={s.currency} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold">
              Recent Operational Activity
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.recentActivities.length === 0 ? (
              <p className="py-8 text-center text-[13px] text-muted-foreground">
                No recent events.
              </p>
            ) : (
              <ol className="space-y-3 border-l border-border pl-4">
                {data.recentActivities.map((act) => (
                  <li key={act.id} className="relative text-[12px]">
                    <span className="absolute top-1.5 -left-[21px] size-2 rounded-full bg-[var(--brand-secondary)]" />
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        href={`/shipments/${act.shipmentId}`}
                        className="font-mono font-semibold text-foreground hover:underline"
                      >
                        {act.trackingNumber}
                      </Link>
                      <span className="text-muted-foreground">•</span>
                      <span className="font-medium text-foreground">
                        {act.statusLabel}
                      </span>
                    </div>
                    <p className="text-muted-foreground">
                      {act.location} · by {act.actorName}
                    </p>
                    <p className="text-[11px] text-muted-foreground/80">
                      <DateText
                        value={act.createdAt}
                        timezone={timezone}
                        dateFormat={dateFormat}
                        withTime
                      />
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Branch Performance + Top Destinations */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="shadow-xs lg:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold">
              Branch Performance
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table className="text-[13px]">
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead className="pl-4">Branch</TableHead>
                    <TableHead className="text-right">Bookings</TableHead>
                    <TableHead className="text-right">Delivered</TableHead>
                    <TableHead className="text-right">On-Time %</TableHead>
                    {data.canViewFinance ? (
                      <TableHead className="pr-4 text-right">Revenue</TableHead>
                    ) : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.branchPerformance.map((bp) => (
                    <TableRow key={bp.id}>
                      <TableCell className="pl-4 font-medium">
                        <Link
                          href={`/branches/${bp.id}`}
                          className="hover:underline"
                        >
                          {bp.name}
                        </Link>{" "}
                        <span className="font-mono text-xs text-muted-foreground">
                          ({bp.code})
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {bp.bookings}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {bp.delivered}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {bp.onTimeRate !== null ? `${bp.onTimeRate}%` : "—"}
                      </TableCell>
                      {data.canViewFinance ? (
                        <TableCell className="pr-4 text-right">
                          <Money
                            amount={bp.revenue ?? 0}
                            currency={data.currency}
                          />
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        {data.canViewFinance ? (
          <Card className="shadow-xs">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">
                Top Destinations
              </CardTitle>
            </CardHeader>
            <CardContent>
              {data.topDestinations.length === 0 ? (
                <p className="py-8 text-center text-[13px] text-muted-foreground">
                  No destinations yet.
                </p>
              ) : (
                <ul className="divide-y divide-border text-[13px]">
                  {data.topDestinations.map((dest) => (
                    <li
                      key={`${dest.city}-${dest.country}`}
                      className="flex items-center justify-between py-2.5"
                    >
                      <span className="truncate">
                        {dest.city}, {getCountryName(dest.country)}
                      </span>
                      <span className="font-mono font-semibold tabular-nums">
                        {dest.count}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
