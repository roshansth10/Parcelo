import Link from "next/link";
import { CheckCircle2, Clock, DollarSign, Package } from "lucide-react";
import { requirePermission } from "@/server/auth/context";
import { getBranchById } from "@/server/services/branches";
import { ROLE_LABELS } from "@/server/rbac/permissions";
import { formatMoney } from "@/lib/money";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { DateText, Money } from "@/components/app/money-date";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata = {
  title: "Branch Overview",
};

export default async function BranchDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const ctx = await requirePermission("branch.view");
  const { id } = await props.params;
  const branch = await getBranchById(ctx, id, 30);
  const canFinance = ctx.permissions.has("finance.view");

  return (
    <div className="space-y-5">
      <PageHeader
        title={`${branch.name} (${branch.code})`}
        backHref="/branches"
        backLabel="Branches"
        badge={<StatusBadge status={branch.isActive ? "ACTIVE" : "INACTIVE"} />}
        description={`${branch.addressLine}, ${branch.city}, ${branch.country} · Manager: ${
          branch.managerName ?? "Unassigned"
        }`}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="30-Day Bookings"
          value={branch.performance.bookings}
          icon={Package}
        />
        <StatCard
          label="Delivered (30d)"
          value={branch.performance.delivered}
          icon={CheckCircle2}
        />
        <StatCard
          label="Avg Delivery Time"
          value={
            branch.performance.avgDeliveryHours !== null
              ? `${branch.performance.avgDeliveryHours}h`
              : "—"
          }
          icon={Clock}
        />
        {canFinance ? (
          <StatCard
            label="30-Day Revenue"
            value={formatMoney(branch.performance.revenue, ctx.settings.currency)}
            icon={DollarSign}
            mono
          />
        ) : null}
      </div>

      <Tabs defaultValue="employees" className="space-y-4">
        <TabsList>
          <TabsTrigger value="employees">
            Employees ({branch.employees.length})
          </TabsTrigger>
          <TabsTrigger value="outgoing">
            Outgoing ({branch.outgoingShipments.length})
          </TabsTrigger>
          <TabsTrigger value="incoming">
            Incoming ({branch.incomingShipments.length})
          </TabsTrigger>
          <TabsTrigger value="transfers">Transfers</TabsTrigger>
        </TabsList>

        <TabsContent value="employees">
          <Card className="shadow-xs">
            <CardContent className="p-0">
              <Table className="text-[13px]">
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead className="pl-4">Name</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead className="pr-4">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {branch.employees.map((u) => (
                    <TableRow key={u.id}>
                      <TableCell className="pl-4 font-medium">{u.name}</TableCell>
                      <TableCell>{ROLE_LABELS[u.role]}</TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {u.email}
                      </TableCell>
                      <TableCell className="pr-4">
                        <StatusBadge status={u.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="outgoing">
          <Card className="shadow-xs">
            <CardContent className="p-0">
              <Table className="text-[13px]">
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead className="pl-4">Tracking #</TableHead>
                    <TableHead>Receiver</TableHead>
                    <TableHead>Destination</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="pr-4 text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {branch.outgoingShipments.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="pl-4 font-mono font-semibold">
                        <Link
                          href={`/shipments/${s.id}`}
                          className="text-[var(--brand-secondary)] hover:underline"
                        >
                          {s.trackingNumber}
                        </Link>
                      </TableCell>
                      <TableCell>{s.receiverName}</TableCell>
                      <TableCell>{s.destinationCity}</TableCell>
                      <TableCell>
                        <StatusBadge status={s.currentStatus} />
                      </TableCell>
                      <TableCell className="pr-4 text-right">
                        <Money amount={s.totalAmount} currency={s.currency} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="incoming">
          <Card className="shadow-xs">
            <CardContent className="p-0">
              <Table className="text-[13px]">
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead className="pl-4">Tracking #</TableHead>
                    <TableHead>Sender</TableHead>
                    <TableHead>Origin</TableHead>
                    <TableHead className="pr-4">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {branch.incomingShipments.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="pl-4 font-mono font-semibold">
                        <Link
                          href={`/shipments/${s.id}`}
                          className="text-[var(--brand-secondary)] hover:underline"
                        >
                          {s.trackingNumber}
                        </Link>
                      </TableCell>
                      <TableCell>{s.senderName}</TableCell>
                      <TableCell>{s.originCity}</TableCell>
                      <TableCell className="pr-4">
                        <StatusBadge status={s.currentStatus} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="transfers" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="shadow-xs">
            <CardContent className="space-y-2 p-4 text-xs">
              <p className="font-semibold">Outgoing Manifests</p>
              {branch.outgoingManifests.length === 0 ? (
                <p className="text-muted-foreground">None</p>
              ) : (
                branch.outgoingManifests.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between border-t border-border pt-2"
                  >
                    <div>
                      <Link
                        href={`/dispatch/manifests/${m.id}`}
                        className="font-mono font-semibold text-[var(--brand-secondary)] hover:underline"
                      >
                        {m.manifestNumber}
                      </Link>
                      <p className="text-muted-foreground">
                        → {m.destinationName} ({m.itemCount} items)
                      </p>
                    </div>
                    <StatusBadge status={m.status} />
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="shadow-xs">
            <CardContent className="space-y-2 p-4 text-xs">
              <p className="font-semibold">Incoming Manifests</p>
              {branch.incomingManifests.length === 0 ? (
                <p className="text-muted-foreground">None</p>
              ) : (
                branch.incomingManifests.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between border-t border-border pt-2"
                  >
                    <div>
                      <Link
                        href={`/dispatch/manifests/${m.id}`}
                        className="font-mono font-semibold text-[var(--brand-secondary)] hover:underline"
                      >
                        {m.manifestNumber}
                      </Link>
                      <p className="text-muted-foreground">
                        From {m.originName} ({m.itemCount} items) ·{" "}
                        <DateText
                          value={m.createdAt}
                          timezone={ctx.settings.timezone}
                          dateFormat={ctx.settings.dateFormat}
                        />
                      </p>
                    </div>
                    <StatusBadge status={m.status} />
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
