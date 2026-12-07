"use client";

import * as React from "react";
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
import { StatusBadge } from "@/components/app/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { formatMoney } from "@/lib/money";
import { getCountryName } from "@/lib/constants";
import type { getDashboardData } from "@/server/queries/analytics";

type DashboardData = Awaited<ReturnType<typeof getDashboardData>>;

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

export interface DashboardChartsProps {
  data: DashboardData;
  formattedTrend: Array<{
    date: string;
    shipments: number;
    revenue: number;
    label: string;
  }>;
  granularity: "day" | "week" | "month";
  onGranularityChange: (g: "day" | "week" | "month") => void;
}

export function DashboardCharts({
  data,
  formattedTrend,
  granularity,
  onGranularityChange,
}: DashboardChartsProps) {
  return (
    <>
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
                  onClick={() => onGranularityChange(g)}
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
    </>
  );
}
