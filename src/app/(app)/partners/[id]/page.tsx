import Link from "next/link";
import { ExternalLink, Info } from "lucide-react";
import { requirePermission } from "@/server/auth/context";
import { getPartnerById } from "@/server/services/partners";
import { buildExternalTrackingUrl } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { DateText } from "@/components/app/money-date";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata = {
  title: "Courier Partner Details",
};

export default async function PartnerDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const ctx = await requirePermission("partner.view");
  const { id } = await props.params;
  const partner = await getPartnerById(ctx, id);

  return (
    <div className="space-y-5">
      <PageHeader
        title={`${partner.name} (${partner.code})`}
        backHref="/partners"
        backLabel="Courier Partners"
        badge={<StatusBadge status={partner.isActive ? "ACTIVE" : "INACTIVE"} />}
        description={`${partner.type} · Account: ${
          partner.accountNumber ?? "—"
        }${partner.contactPerson ? ` · Contact: ${partner.contactPerson}` : ""}`}
      />

      <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
        <Info className="size-4 shrink-0 text-[var(--brand-secondary)]" />
        <span>
          {partner.integrationLabel}
          {partner.maskedApiCredentials
            ? ` · Encrypted credential stored (${partner.maskedApiCredentials})`
            : ""}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="shadow-xs lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              Airway Bill (AWB) Handover References
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {partner.trackingReferences.length === 0 ? (
              <p className="p-8 text-center text-xs text-muted-foreground">
                No shipments handed over to this partner yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <Table className="text-[13px]">
                  <TableHeader>
                    <TableRow className="bg-muted/40 hover:bg-muted/40">
                      <TableHead className="pl-4">Shipment</TableHead>
                      <TableHead>Destination</TableHead>
                      <TableHead>Partner AWB</TableHead>
                      <TableHead className="pr-4">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {partner.trackingReferences.map((r) => {
                      const extUrl = buildExternalTrackingUrl(
                        partner.trackingUrlTemplate,
                        r.awbNumber
                      );
                      return (
                        <TableRow key={r.id}>
                          <TableCell className="pl-4">
                            <Link
                              href={`/shipments/${r.shipmentId}`}
                              className="font-mono font-semibold text-[var(--brand-secondary)] hover:underline"
                            >
                              {r.trackingNumber}
                            </Link>
                            <p className="text-xs text-muted-foreground">
                              {r.receiverName}
                            </p>
                          </TableCell>
                          <TableCell>
                            {r.destinationCity}, {r.destinationCountry}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {r.awbNumber ? (
                              extUrl ? (
                                <a
                                  href={extUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-[var(--brand-secondary)] hover:underline"
                                >
                                  {r.awbNumber}
                                  <ExternalLink className="size-3" />
                                </a>
                              ) : (
                                r.awbNumber
                              )
                            ) : (
                              "Pending"
                            )}
                          </TableCell>
                          <TableCell className="pr-4">
                            <StatusBadge status={r.currentStatus} />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              Partner Handover Manifests
            </CardTitle>
          </CardHeader>
          <CardContent>
            {partner.manifests.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">
                No partner manifests created yet.
              </p>
            ) : (
              <div className="divide-y divide-border text-xs">
                {partner.manifests.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between py-2.5"
                  >
                    <div>
                      <Link
                        href={`/dispatch/manifests/${m.id}`}
                        className="font-mono font-semibold text-[var(--brand-secondary)] hover:underline"
                      >
                        {m.manifestNumber}
                      </Link>
                      <p className="text-muted-foreground">
                        {m.originBranchName} · {m.itemCount} items ·{" "}
                        <DateText
                          value={m.createdAt}
                          timezone={ctx.settings.timezone}
                          dateFormat={ctx.settings.dateFormat}
                        />
                      </p>
                    </div>
                    <StatusBadge status={m.status} />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
