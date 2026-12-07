import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { ForbiddenError } from "./errors";

export const TENANT_MODELS = new Set<string>([
  "CompanySettings",
  "User",
  "Branch",
  "ServiceType",
  "Customer",
  "CustomerAddress",
  "CustomerNote",
  "Shipment",
  "ShipmentItem",
  "ShipmentCharge",
  "ShipmentEvent",
  "StoredFile",
  "ShipmentDocument",
  "Sequence",
  "ShippingRate",
  "Payment",
  "Invoice",
  "InvoiceLine",
  "Expense",
  "Notification",
  "CourierPartner",
  "PartnerTrackingReference",
  "CustomsDeclaration",
  "DispatchManifest",
  "ManifestItem",
  "Handover",
  "DeliveryAssignment",
  "DeliveryAttempt",
  "DeliveryProof",
  "PickupRequest",
  "AuditLog",
  "GatewayPayment",
  "GatewayPaymentEvent",
  "TenantPaymentSettings",
  "BankAccount",
  "BankTransferProof",
]);

function assertNoCrossTenantWhere(
  where: Record<string, unknown> | undefined,
  companyId: string
): Record<string, unknown> {
  if (
    where &&
    "companyId" in where &&
    where.companyId !== undefined &&
    where.companyId !== companyId
  ) {
    throw new ForbiddenError("Cross-tenant access denied");
  }
  return { ...(where ?? {}), companyId };
}

function attachCompanyIdToData(
  data: Record<string, unknown> | undefined,
  companyId: string
): Record<string, unknown> {
  if (
    data &&
    "companyId" in data &&
    data.companyId !== undefined &&
    data.companyId !== companyId
  ) {
    throw new ForbiddenError("Cross-tenant write denied");
  }
  return { ...(data ?? {}), companyId };
}

export function getTenantDb(companyId: string) {
  if (!companyId) {
    throw new ForbiddenError("Tenant companyId is required");
  }

  return prisma.$extends({
    name: "tenantScope",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!model || !TENANT_MODELS.has(model)) {
            return query(args);
          }

          const a = (args ?? {}) as Record<string, unknown>;

          switch (operation) {
            case "findUnique":
            case "findUniqueOrThrow":
            case "findFirst":
            case "findFirstOrThrow":
            case "findMany":
            case "count":
            case "aggregate":
            case "groupBy":
            case "updateMany":
            case "deleteMany": {
              a.where = assertNoCrossTenantWhere(
                a.where as Record<string, unknown> | undefined,
                companyId
              );
              return query(a as never);
            }

            case "update":
            case "delete": {
              a.where = assertNoCrossTenantWhere(
                a.where as Record<string, unknown> | undefined,
                companyId
              );
              if (operation === "update" && a.data && typeof a.data === "object") {
                const dataObj = a.data as Record<string, unknown>;
                if (
                  "companyId" in dataObj &&
                  dataObj.companyId !== undefined &&
                  dataObj.companyId !== companyId
                ) {
                  throw new ForbiddenError("Cannot reassign record to another tenant");
                }
              }
              return query(a as never);
            }

            case "create": {
              a.data = attachCompanyIdToData(
                a.data as Record<string, unknown> | undefined,
                companyId
              );
              return query(a as never);
            }

            case "createMany":
            case "createManyAndReturn": {
              if (Array.isArray(a.data)) {
                a.data = a.data.map((item) =>
                  attachCompanyIdToData(item as Record<string, unknown>, companyId)
                );
              } else if (a.data && typeof a.data === "object") {
                a.data = attachCompanyIdToData(
                  a.data as Record<string, unknown>,
                  companyId
                );
              }
              return query(a as never);
            }

            case "upsert": {
              a.where = assertNoCrossTenantWhere(
                a.where as Record<string, unknown> | undefined,
                companyId
              );
              a.create = attachCompanyIdToData(
                a.create as Record<string, unknown> | undefined,
                companyId
              );
              if (a.update && typeof a.update === "object") {
                const updObj = a.update as Record<string, unknown>;
                if (
                  "companyId" in updObj &&
                  updObj.companyId !== undefined &&
                  updObj.companyId !== companyId
                ) {
                  throw new ForbiddenError("Cannot reassign record to another tenant");
                }
              }
              return query(a as never);
            }

            default:
              return query(args);
          }
        },
      },
    },
  });
}

export type TenantPrismaClient = ReturnType<typeof getTenantDb>;
export type TenantTransactionClient = Parameters<
  Parameters<TenantPrismaClient["$transaction"]>[0]
>[0];
export type TenantDbOrTx = TenantPrismaClient | TenantTransactionClient;

export function isRecordNotFoundError(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    err.code === "P2025"
  );
}
