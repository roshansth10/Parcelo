import type { TenantAuthContext } from "@/server/auth/context";
import { assertPermission } from "@/server/auth/context";
import { ConflictError, NotFoundError, ValidationError } from "@/server/errors";
import { decryptSecret, encryptSecret, maskSecret } from "@/server/security/crypto";
import { getPartnerTrackingProvider } from "@/server/integrations/partners/registry";
import { partnerReferenceSchema, partnerSchema } from "@/lib/validators/partner";
import type { z } from "zod";
import { writeAuditLog } from "./audit";

export type PartnerInput = z.infer<typeof partnerSchema>;

export async function listPartners(ctx: TenantAuthContext) {
  assertPermission(ctx, "partner.view");

  const partners = await ctx.db.courierPartner.findMany({
    orderBy: { name: "asc" },
    include: {
      _count: {
        select: {
          shipments: true,
          trackingReferences: true,
          dispatchManifests: true,
        },
      },
    },
  });

  return partners.map((p) => {
    let maskedKey = "";
    if (p.apiCredentialsEncrypted) {
      try {
        maskedKey = maskSecret(decryptSecret(p.apiCredentialsEncrypted));
      } catch {
        maskedKey = "••••••";
      }
    }
    return {
      id: p.id,
      name: p.name,
      code: p.code,
      type: p.type,
      contactPerson: p.contactPerson,
      email: p.email,
      phone: p.phone,
      website: p.website,
      accountNumber: p.accountNumber,
      trackingUrlTemplate: p.trackingUrlTemplate,
      integrationProvider: p.integrationProvider,
      integrationLabel: getPartnerTrackingProvider(p.integrationProvider).label,
      hasApiCredentials: Boolean(p.apiCredentialsEncrypted),
      maskedApiCredentials: maskedKey,
      isActive: p.isActive,
      shipmentCount: p._count.shipments,
      referenceCount: p._count.trackingReferences,
      manifestCount: p._count.dispatchManifests,
    };
  });
}

export async function getPartnerById(ctx: TenantAuthContext, partnerId: string) {
  assertPermission(ctx, "partner.view");

  const partner = await ctx.db.courierPartner.findUnique({
    where: { id: partnerId },
    include: {
      trackingReferences: {
        orderBy: { createdAt: "desc" },
        take: 50,
        include: {
          shipment: {
            select: {
              id: true,
              trackingNumber: true,
              receiverName: true,
              destinationCity: true,
              destinationCountry: true,
              currentStatus: true,
            },
          },
        },
      },
      dispatchManifests: {
        orderBy: { createdAt: "desc" },
        take: 30,
        include: {
          originBranch: { select: { name: true } },
          _count: { select: { items: true } },
        },
      },
    },
  });

  if (!partner) throw new NotFoundError("Courier partner not found");

  let maskedKey = "";
  if (partner.apiCredentialsEncrypted) {
    try {
      maskedKey = maskSecret(decryptSecret(partner.apiCredentialsEncrypted));
    } catch {
      maskedKey = "••••••";
    }
  }

  return {
    id: partner.id,
    name: partner.name,
    code: partner.code,
    type: partner.type,
    contactPerson: partner.contactPerson,
    email: partner.email,
    phone: partner.phone,
    website: partner.website,
    accountNumber: partner.accountNumber,
    trackingUrlTemplate: partner.trackingUrlTemplate,
    integrationProvider: partner.integrationProvider,
    integrationLabel: getPartnerTrackingProvider(partner.integrationProvider).label,
    maskedApiCredentials: maskedKey,
    isActive: partner.isActive,
    trackingReferences: partner.trackingReferences.map((r) => ({
      id: r.id,
      shipmentId: r.shipmentId,
      trackingNumber: r.shipment.trackingNumber,
      receiverName: r.shipment.receiverName,
      destinationCity: r.shipment.destinationCity,
      destinationCountry: r.shipment.destinationCountry,
      currentStatus: r.shipment.currentStatus,
      awbNumber: r.awbNumber,
      partnerReference: r.partnerReference,
      handedOverAt: r.handedOverAt?.toISOString() ?? null,
      notes: r.notes,
      createdAt: r.createdAt.toISOString(),
    })),
    manifests: partner.dispatchManifests.map((m) => ({
      id: m.id,
      manifestNumber: m.manifestNumber,
      status: m.status,
      originBranchName: m.originBranch.name,
      itemCount: m._count.items,
      dispatchedAt: m.dispatchedAt?.toISOString() ?? null,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

export async function createPartner(
  ctx: TenantAuthContext,
  rawInput: PartnerInput
) {
  assertPermission(ctx, "partner.manage");
  const input = partnerSchema.parse(rawInput);

  const dup = await ctx.db.courierPartner.findUnique({
    where: { companyId_code: { companyId: ctx.companyId, code: input.code } },
  });
  if (dup) throw new ConflictError(`Partner code "${input.code}" already exists`);

  const encrypted = input.apiKey?.trim()
    ? encryptSecret(input.apiKey.trim())
    : null;

  const partner = await ctx.db.courierPartner.create({
    data: {
      companyId: ctx.companyId,
      name: input.name,
      code: input.code,
      type: input.type,
      contactPerson: input.contactPerson?.trim() || null,
      email: input.email?.trim() || null,
      phone: input.phone?.trim() || null,
      website: input.website?.trim() || null,
      accountNumber: input.accountNumber?.trim() || null,
      trackingUrlTemplate: input.trackingUrlTemplate?.trim() || null,
      integrationProvider: "MANUAL",
      apiCredentialsEncrypted: encrypted,
      isActive: input.isActive,
    },
  });

  await writeAuditLog(ctx.db, {
    companyId: ctx.companyId,
    actorId: ctx.userId,
    action: "partner.created",
    entityType: "CourierPartner",
    entityId: partner.id,
    metadata: { code: partner.code, name: partner.name },
  });

  return { id: partner.id };
}

export async function updatePartner(
  ctx: TenantAuthContext,
  partnerId: string,
  rawInput: PartnerInput
) {
  assertPermission(ctx, "partner.manage");
  const input = partnerSchema.parse(rawInput);

  const existing = await ctx.db.courierPartner.findUnique({
    where: { id: partnerId },
  });
  if (!existing) throw new NotFoundError("Courier partner not found");

  if (input.code !== existing.code) {
    const dup = await ctx.db.courierPartner.findUnique({
      where: { companyId_code: { companyId: ctx.companyId, code: input.code } },
    });
    if (dup) throw new ConflictError(`Partner code "${input.code}" already exists`);
  }

  const encrypted = input.apiKey?.trim()
    ? encryptSecret(input.apiKey.trim())
    : existing.apiCredentialsEncrypted;

  await ctx.db.courierPartner.update({
    where: { id: partnerId },
    data: {
      name: input.name,
      code: input.code,
      type: input.type,
      contactPerson: input.contactPerson?.trim() || null,
      email: input.email?.trim() || null,
      phone: input.phone?.trim() || null,
      website: input.website?.trim() || null,
      accountNumber: input.accountNumber?.trim() || null,
      trackingUrlTemplate: input.trackingUrlTemplate?.trim() || null,
      apiCredentialsEncrypted: encrypted,
      isActive: input.isActive,
    },
  });

  await writeAuditLog(ctx.db, {
    companyId: ctx.companyId,
    actorId: ctx.userId,
    action: "partner.updated",
    entityType: "CourierPartner",
    entityId: partnerId,
  });

  return { id: partnerId };
}

export async function recordPartnerReference(
  ctx: TenantAuthContext,
  rawInput: z.infer<typeof partnerReferenceSchema>
) {
  assertPermission(ctx, "shipment.update");
  const input = partnerReferenceSchema.parse(rawInput);

  const [shipment, partner] = await Promise.all([
    ctx.db.shipment.findUnique({ where: { id: input.shipmentId } }),
    ctx.db.courierPartner.findUnique({ where: { id: input.partnerId } }),
  ]);
  if (!shipment) throw new NotFoundError("Shipment not found");
  if (!partner) throw new ValidationError("Courier partner not found");

  return ctx.db.$transaction(async (tx) => {
    await tx.shipment.update({
      where: { id: shipment.id },
      data: { courierPartnerId: partner.id },
    });

    const ref = await tx.partnerTrackingReference.create({
      data: {
        companyId: ctx.companyId,
        shipmentId: shipment.id,
        partnerId: partner.id,
        awbNumber: input.awbNumber?.trim() || null,
        partnerReference: input.partnerReference?.trim() || null,
        handedOverAt: new Date(),
        notes: input.notes?.trim() || null,
      },
    });

    await writeAuditLog(tx, {
      companyId: ctx.companyId,
      actorId: ctx.userId,
      action: "shipment.partner_ref.created",
      entityType: "Shipment",
      entityId: shipment.id,
      metadata: { partnerId: partner.id, awbNumber: ref.awbNumber },
    });

    return { id: ref.id };
  });
}
