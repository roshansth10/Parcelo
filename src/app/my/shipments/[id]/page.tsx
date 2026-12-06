import Link from "next/link";
import { FileText, Printer } from "lucide-react";
import { requireTenantAuth } from "@/server/auth/context";
import { getShipmentById } from "@/server/services/shipments";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { DateText, Money } from "@/components/app/money-date";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = {
  title: "Shipment Details",
};

export default async function CustomerShipmentDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const ctx = await requireTenantAuth();
  const { id } = await props.params;
  const shipment = await getShipmentById(ctx, id);

  return (
    <div className="space-y-5">
      <PageHeader
        title={shipment.trackingNumber}
        backHref="/my"
        backLabel="My Shipments"
        badge={
          <StatusBadge
            status={shipment.currentStatus}
            label={shipment.statusLabel}
          />
        }
        description={`${shipment.originCity} → ${shipment.destinationCity} · ${shipment.serviceTypeName}`}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link
              href={`/print/shipments/${shipment.id}/receipt`}
              target="_blank"
            >
              <Printer className="mr-1.5 size-3.5" />
              Print Receipt
            </Link>
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              Shipment Summary
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Sender</span>
              <span className="font-medium">{shipment.senderName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Receiver</span>
              <span className="font-medium">{shipment.receiverName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Weight / Pieces</span>
              <span className="font-mono">
                {shipment.weight} {ctx.settings.weightUnit} ({shipment.pieces}{" "}
                pcs)
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total Amount</span>
              <Money
                amount={shipment.totalAmount}
                currency={shipment.currency}
                className="font-semibold"
              />
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Payment Status</span>
              <StatusBadge status={shipment.paymentStatus} />
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              Tracking Timeline
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="space-y-3 border-l border-border pl-4 text-xs">
              {shipment.events.map((ev, idx) => (
                <li key={ev.id} className="relative">
                  <span
                    className={
                      idx === 0
                        ? "absolute top-1 -left-[21px] size-2 rounded-full bg-primary"
                        : "absolute top-1 -left-[21px] size-2 rounded-full bg-muted-foreground/50"
                    }
                  />
                  <p className="font-semibold">{ev.statusLabel}</p>
                  <p className="text-muted-foreground">{ev.location}</p>
                  <p className="text-[11px] text-muted-foreground/80">
                    <DateText
                      value={ev.createdAt}
                      timezone={ctx.settings.timezone}
                      dateFormat={ctx.settings.dateFormat}
                      withTime
                    />
                  </p>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>

      {shipment.documents.length > 0 ? (
        <Card className="shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Documents</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {shipment.documents.map((d) => (
              <a
                key={d.id}
                href={`/api/files/${d.fileId}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded border border-border p-2.5 text-xs hover:bg-muted/40"
              >
                <FileText className="size-4 text-muted-foreground" />
                <span className="truncate font-medium">{d.originalName}</span>
              </a>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
