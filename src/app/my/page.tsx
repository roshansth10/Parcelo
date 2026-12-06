import Link from "next/link";
import { Package, Printer } from "lucide-react";
import { requireTenantAuth } from "@/server/auth/context";
import { buildShipmentWhere } from "@/server/services/shipments";
import { getStatusLabel } from "@/server/rbac/workflow";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { DateText, Money } from "@/components/app/money-date";
import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const metadata = {
  title: "My Shipments",
};

export default async function CustomerShipmentsPage() {
  const ctx = await requireTenantAuth();
  const where = buildShipmentWhere(ctx, {});

  const shipments = await ctx.db.shipment.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      serviceType: { select: { name: true } },
    },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="My Shipments"
        description="Track your active deliveries and download booking receipts."
      />

      {shipments.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No shipments yet"
          description="Shipments linked to your customer account will appear here."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {shipments.map((s) => (
            <Card key={s.id} className="shadow-xs">
              <CardContent className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/my/shipments/${s.id}`}
                      className="font-mono text-sm font-bold text-[var(--brand-secondary)] hover:underline"
                    >
                      {s.trackingNumber}
                    </Link>
                    <StatusBadge
                      status={s.currentStatus}
                      label={getStatusLabel(
                        ctx.settings.statusWorkflow,
                        s.currentStatus
                      )}
                    />
                    <StatusBadge status={s.paymentStatus} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {s.originCity} → {s.destinationCity} ({s.destinationCountry}
                    ) · {s.serviceType.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Booked{" "}
                    <DateText
                      value={s.createdAt.toISOString()}
                      timezone={ctx.settings.timezone}
                      dateFormat={ctx.settings.dateFormat}
                    />{" "}
                    ·{" "}
                    <Money
                      amount={Number(s.totalAmount)}
                      currency={s.currency}
                      className="font-semibold text-foreground"
                    />
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Button asChild variant="outline" size="sm" className="h-8 text-xs">
                    <Link
                      href={`/print/shipments/${s.id}/receipt`}
                      target="_blank"
                    >
                      <Printer className="mr-1.5 size-3.5" />
                      Receipt
                    </Link>
                  </Button>
                  <Button asChild size="sm" className="h-8 text-xs">
                    <Link href={`/my/shipments/${s.id}`}>View Timeline</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
