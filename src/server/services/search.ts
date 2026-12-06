import type { Prisma } from "@prisma/client";
import type { TenantAuthContext } from "@/server/auth/context";
import { isBranchScopedRole } from "@/server/rbac/permissions";

export async function globalSearch(ctx: TenantAuthContext, rawQuery: string) {
  const q = rawQuery.trim();
  if (q.length < 2) return { shipments: [], customers: [] };

  const branchWhere: Prisma.ShipmentWhereInput =
    isBranchScopedRole(ctx.role) && ctx.branchId
      ? {
          OR: [
            { originBranchId: ctx.branchId },
            { destinationBranchId: ctx.branchId },
            { currentBranchId: ctx.branchId },
          ],
        }
      : {};

  const shipmentsPromise = ctx.permissions.has("shipment.view")
    ? ctx.db.shipment.findMany({
        where: {
          ...branchWhere,
          OR: [
            { trackingNumber: { contains: q, mode: "insensitive" } },
            { receiverName: { contains: q, mode: "insensitive" } },
            { receiverPhone: { contains: q, mode: "insensitive" } },
            { senderName: { contains: q, mode: "insensitive" } },
          ],
        },
        orderBy: { createdAt: "desc" },
        take: 6,
        select: {
          id: true,
          trackingNumber: true,
          receiverName: true,
          destinationCity: true,
          currentStatus: true,
        },
      })
    : Promise.resolve([]);

  const customersPromise = ctx.permissions.has("customer.view")
    ? ctx.db.customer.findMany({
        where: {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { businessName: { contains: q, mode: "insensitive" } },
            { phone: { contains: q, mode: "insensitive" } },
          ],
        },
        orderBy: { name: "asc" },
        take: 5,
        select: {
          id: true,
          name: true,
          businessName: true,
          phone: true,
        },
      })
    : Promise.resolve([]);

  const [shipments, customers] = await Promise.all([
    shipmentsPromise,
    customersPromise,
  ]);

  return { shipments, customers };
}
