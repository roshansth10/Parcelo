"use client";

import * as React from "react";
import Link from "next/link";
import { MapPin, Navigation, PackageCheck, Phone } from "lucide-react";
import type { listAgentAssignments } from "@/server/services/delivery";
import { StatusBadge } from "@/components/app/status-badge";
import { Money } from "@/components/app/money-date";
import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type AssignmentCard = Awaited<ReturnType<typeof listAgentAssignments>>[number];

export function AgentListClient({
  assignments,
  weightUnit,
}: {
  assignments: AssignmentCard[];
  weightUnit: string;
}) {
  const active = assignments.filter((a) =>
    ["ASSIGNED", "OUT_FOR_DELIVERY"].includes(a.status)
  );
  const completed = assignments.filter((a) =>
    ["DELIVERED", "FAILED"].includes(a.status)
  );

  const renderCard = (a: AssignmentCard) => {
    const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${a.shipment.receiverAddress}, ${a.shipment.receiverCity}`
    )}`;

    return (
      <div
        key={a.id}
        className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-xs"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-mono text-base font-bold text-foreground">
              {a.shipment.trackingNumber}
            </p>
            <p className="text-xs text-muted-foreground">
              {a.shipment.pieces} pcs · {a.shipment.weight} {weightUnit}
            </p>
          </div>
          <StatusBadge status={a.status} />
        </div>

        <div className="space-y-1 text-sm">
          <p className="font-semibold text-foreground">
            {a.shipment.receiverName}
          </p>
          <p className="text-xs text-muted-foreground">
            {a.shipment.receiverAddress}, {a.shipment.receiverCity}
          </p>
        </div>

        {a.cashToCollect > 0 ? (
          <div className="flex items-center justify-between rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
            <span>Collect Cash (COD)</span>
            <Money
              amount={a.cashToCollect}
              currency={a.shipment.currency}
              className="text-sm font-bold"
            />
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2 pt-1">
          <Button
            asChild
            variant="outline"
            className="min-h-11 text-xs font-medium"
          >
            <a href={`tel:${a.shipment.receiverPhone}`}>
              <Phone className="mr-1.5 size-4" />
              Call
            </a>
          </Button>
          <Button
            asChild
            variant="outline"
            className="min-h-11 text-xs font-medium"
          >
            <a href={mapsUrl} target="_blank" rel="noreferrer">
              <Navigation className="mr-1.5 size-4" />
              Directions
            </a>
          </Button>
        </div>

        <Button asChild className="min-h-11 w-full text-sm font-semibold">
          <Link href={`/agent/${a.id}`}>
            {["ASSIGNED", "OUT_FOR_DELIVERY"].includes(a.status)
              ? "Open & Record Delivery"
              : "View Summary"}
          </Link>
        </Button>
      </div>
    );
  };

  return (
    <Tabs defaultValue="today" className="space-y-4">
      <TabsList className="grid w-full grid-cols-2">
        <TabsTrigger value="today" className="min-h-10">
          Today ({active.length})
        </TabsTrigger>
        <TabsTrigger value="completed" className="min-h-10">
          Completed ({completed.length})
        </TabsTrigger>
      </TabsList>

      <TabsContent value="today" className="space-y-3">
        {active.length === 0 ? (
          <EmptyState
            icon={MapPin}
            title="All caught up"
            description="You have no active deliveries assigned right now."
          />
        ) : (
          active.map(renderCard)
        )}
      </TabsContent>

      <TabsContent value="completed" className="space-y-3">
        {completed.length === 0 ? (
          <EmptyState
            icon={PackageCheck}
            title="No completed runs yet"
            description="Completed and attempted deliveries appear here."
          />
        ) : (
          completed.map(renderCard)
        )}
      </TabsContent>
    </Tabs>
  );
}
