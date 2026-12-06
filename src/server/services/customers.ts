import type { CustomerType, Prisma } from "@prisma/client";
import type { TenantAuthContext } from "@/server/auth/context";
import { assertPermission } from "@/server/auth/context";
import { ConflictError, NotFoundError } from "@/server/errors";
import { normalizeEmail, normalizePhone } from "@/lib/format";
import {
  customerAddressSchema,
  customerNoteSchema,
  customerSchema,
} from "@/lib/validators/customer";
import type { z } from "zod";
import { writeAuditLog } from "./audit";

export type CustomerInput = z.infer<typeof customerSchema>;
export type CustomerAddressInput = z.infer<typeof customerAddressSchema>;

export async function findDuplicateCustomers(
  ctx: TenantAuthContext,
  phone: string,
  email?: string | null,
  excludeId?: string
) {
  const rule = ctx.settings.customerMatchRule;
  if (rule === "NONE") return [];

  const phoneNorm = normalizePhone(phone);
  const emailNorm = normalizeEmail(email);

  const orClauses: Prisma.CustomerWhereInput[] = [];
  if (
    (rule === "PHONE" || rule === "PHONE_OR_EMAIL") &&
    phoneNorm.length >= 5
  ) {
    orClauses.push({ phoneNormalized: phoneNorm });
  }
  if ((rule === "EMAIL" || rule === "PHONE_OR_EMAIL") && emailNorm) {
    orClauses.push({ emailNormalized: emailNorm });
  }
  if (orClauses.length === 0) return [];

  const matches = await ctx.db.customer.findMany({
    where: {
      OR: orClauses,
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    take: 5,
    select: {
      id: true,
      name: true,
      businessName: true,
      phone: true,
      email: true,
      type: true,
    },
  });

  return matches;
}

export async function listCustomers(
  ctx: TenantAuthContext,
  filters: {
    q?: string;
    type?: CustomerType;
    sort?: string;
    dir?: "asc" | "desc";
    page?: number;
    pageSize?: number;
  } = {}
) {
  assertPermission(ctx, "customer.view");

  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 20));
  const dir = filters.dir ?? "desc";

  const where: Prisma.CustomerWhereInput = {};
  if (filters.type) where.type = filters.type;
  if (filters.q?.trim()) {
    const q = filters.q.trim();
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { businessName: { contains: q, mode: "insensitive" } },
      { phone: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
    ];
  }

  const orderBy: Prisma.CustomerOrderByWithRelationInput =
    filters.sort === "name"
      ? { name: dir }
      : { createdAt: dir };

  const [total, customers] = await Promise.all([
    ctx.db.customer.count({ where }),
    ctx.db.customer.findMany({
      where,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        sentShipments: {
          select: {
            totalAmount: true,
            amountPaid: true,
            paymentStatus: true,
            currentStatus: true,
          },
        },
        addresses: {
          where: { isDefault: true },
          take: 1,
        },
      },
    }),
  ]);

  const items = customers.map((c) => {
    const nonCancelled = c.sentShipments.filter(
      (s) => s.currentStatus !== "CANCELLED"
    );
    const totalSpend = nonCancelled.reduce(
      (sum, s) => sum + Number(s.totalAmount),
      0
    );
    const outstanding = nonCancelled
      .filter((s) => s.paymentStatus !== "PAID")
      .reduce(
        (sum, s) =>
          sum + Math.max(0, Number(s.totalAmount) - Number(s.amountPaid)),
        0
      );

    return {
      id: c.id,
      type: c.type,
      name: c.name,
      businessName: c.businessName,
      phone: c.phone,
      email: c.email,
      city: c.addresses[0]?.city ?? null,
      country: c.addresses[0]?.country ?? null,
      totalShipments: c.sentShipments.length,
      totalSpend: Number(totalSpend.toFixed(2)),
      outstanding: Number(outstanding.toFixed(2)),
      createdAt: c.createdAt.toISOString(),
    };
  });

  if (filters.sort === "shipments") {
    items.sort((a, b) =>
      dir === "asc"
        ? a.totalShipments - b.totalShipments
        : b.totalShipments - a.totalShipments
    );
  } else if (filters.sort === "spend") {
    items.sort((a, b) =>
      dir === "asc" ? a.totalSpend - b.totalSpend : b.totalSpend - a.totalSpend
    );
  }

  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function searchCustomersForSelect(
  ctx: TenantAuthContext,
  q: string
) {
  assertPermission(ctx, "shipment.view");
  const term = q.trim();
  const customers = await ctx.db.customer.findMany({
    where: term
      ? {
          OR: [
            { name: { contains: term, mode: "insensitive" } },
            { businessName: { contains: term, mode: "insensitive" } },
            { phone: { contains: term, mode: "insensitive" } },
            { email: { contains: term, mode: "insensitive" } },
          ],
        }
      : {},
    take: 15,
    orderBy: { name: "asc" },
    include: {
      addresses: {
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
        take: 1,
      },
    },
  });

  return customers.map((c) => ({
    id: c.id,
    name: c.name,
    businessName: c.businessName,
    phone: c.phone,
    email: c.email,
    address: c.addresses[0]?.line1 ?? "",
    city: c.addresses[0]?.city ?? "",
    country: c.addresses[0]?.country ?? ctx.company.country,
    postalCode: c.addresses[0]?.postalCode ?? "",
  }));
}

export async function getCustomerById(
  ctx: TenantAuthContext,
  customerId: string
) {
  assertPermission(ctx, "customer.view");

  const customer = await ctx.db.customer.findUnique({
    where: { id: customerId },
    include: {
      addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] },
      customerNotes: {
        orderBy: { createdAt: "desc" },
        include: { author: { select: { id: true, name: true } } },
      },
      sentShipments: {
        orderBy: { createdAt: "desc" },
        take: 50,
        include: {
          serviceType: { select: { name: true } },
        },
      },
      receivedShipments: {
        orderBy: { createdAt: "desc" },
        take: 25,
        include: {
          serviceType: { select: { name: true } },
        },
      },
    },
  });

  if (!customer) {
    throw new NotFoundError("Customer not found");
  }

  const nonCancelled = customer.sentShipments.filter(
    (s) => s.currentStatus !== "CANCELLED"
  );
  const totalSpend = nonCancelled.reduce(
    (sum, s) => sum + Number(s.totalAmount),
    0
  );
  const outstanding = nonCancelled
    .filter((s) => s.paymentStatus !== "PAID")
    .reduce(
      (sum, s) =>
        sum + Math.max(0, Number(s.totalAmount) - Number(s.amountPaid)),
      0
    );

  const auditLogs = await ctx.db.auditLog.findMany({
    where: { entityType: "Customer", entityId: customer.id },
    orderBy: { createdAt: "desc" },
    take: 30,
    include: { actor: { select: { name: true } } },
  });

  return {
    id: customer.id,
    type: customer.type,
    name: customer.name,
    businessName: customer.businessName,
    phone: customer.phone,
    email: customer.email,
    taxId: customer.taxId,
    notes: customer.notes,
    createdAt: customer.createdAt.toISOString(),
    totalShipments: customer.sentShipments.length,
    totalSpend: Number(totalSpend.toFixed(2)),
    outstanding: Number(outstanding.toFixed(2)),
    addresses: customer.addresses.map((a) => ({
      id: a.id,
      label: a.label,
      line1: a.line1,
      line2: a.line2,
      city: a.city,
      state: a.state,
      postalCode: a.postalCode,
      country: a.country,
      isDefault: a.isDefault,
    })),
    customerNotes: customer.customerNotes.map((n) => ({
      id: n.id,
      body: n.body,
      authorName: n.author.name,
      createdAt: n.createdAt.toISOString(),
    })),
    shipments: customer.sentShipments.map((s) => ({
      id: s.id,
      trackingNumber: s.trackingNumber,
      role: "Sender" as const,
      partyName: s.receiverName,
      destinationCity: s.destinationCity,
      destinationCountry: s.destinationCountry,
      serviceName: s.serviceType.name,
      totalAmount: Number(s.totalAmount),
      currency: s.currency,
      paymentStatus: s.paymentStatus,
      currentStatus: s.currentStatus,
      createdAt: s.createdAt.toISOString(),
    })),
    receivedShipments: customer.receivedShipments.map((s) => ({
      id: s.id,
      trackingNumber: s.trackingNumber,
      role: "Receiver" as const,
      partyName: s.senderName,
      destinationCity: s.destinationCity,
      destinationCountry: s.destinationCountry,
      serviceName: s.serviceType.name,
      totalAmount: Number(s.totalAmount),
      currency: s.currency,
      paymentStatus: s.paymentStatus,
      currentStatus: s.currentStatus,
      createdAt: s.createdAt.toISOString(),
    })),
    auditLogs: auditLogs.map((a) => ({
      id: a.id,
      action: a.action,
      actorName: a.actor?.name ?? "System",
      createdAt: a.createdAt.toISOString(),
    })),
  };
}

export async function createCustomer(
  ctx: TenantAuthContext,
  rawInput: CustomerInput
) {
  assertPermission(ctx, "customer.manage");
  const input = customerSchema.parse(rawInput);

  const duplicates = await findDuplicateCustomers(ctx, input.phone, input.email);
  if (duplicates.length > 0) {
    if (ctx.settings.blockDuplicateCustomers || !input.forceCreate) {
      throw new ConflictError(
        `Matching customer already exists: ${duplicates[0].name} (${duplicates[0].phone})`
      );
    }
  }

  return ctx.db.$transaction(async (tx) => {
    const customer = await tx.customer.create({
      data: {
        companyId: ctx.companyId,
        type: input.type,
        name: input.name,
        businessName: input.businessName?.trim() || null,
        phone: input.phone,
        phoneNormalized: normalizePhone(input.phone) || input.phone,
        email: input.email?.trim() || null,
        emailNormalized: normalizeEmail(input.email),
        taxId: input.taxId?.trim() || null,
        notes: input.notes?.trim() || null,
      },
    });

    if (input.address) {
      await tx.customerAddress.create({
        data: {
          companyId: ctx.companyId,
          customerId: customer.id,
          label: input.address.label,
          line1: input.address.line1,
          line2: input.address.line2?.trim() || null,
          city: input.address.city,
          state: input.address.state?.trim() || null,
          postalCode: input.address.postalCode?.trim() || null,
          country: input.address.country.toUpperCase(),
          isDefault: true,
        },
      });
    }

    await writeAuditLog(tx, {
      companyId: ctx.companyId,
      actorId: ctx.userId,
      action: "customer.created",
      entityType: "Customer",
      entityId: customer.id,
      metadata: { name: customer.name },
    });

    return { id: customer.id, name: customer.name };
  });
}

export async function updateCustomer(
  ctx: TenantAuthContext,
  customerId: string,
  rawInput: CustomerInput
) {
  assertPermission(ctx, "customer.manage");
  const input = customerSchema.parse(rawInput);

  const existing = await ctx.db.customer.findUnique({
    where: { id: customerId },
  });
  if (!existing) throw new NotFoundError("Customer not found");

  if (ctx.settings.blockDuplicateCustomers) {
    const duplicates = await findDuplicateCustomers(
      ctx,
      input.phone,
      input.email,
      customerId
    );
    if (duplicates.length > 0) {
      throw new ConflictError(
        `Another customer already uses this phone or email: ${duplicates[0].name}`
      );
    }
  }

  const updated = await ctx.db.customer.update({
    where: { id: customerId },
    data: {
      type: input.type,
      name: input.name,
      businessName: input.businessName?.trim() || null,
      phone: input.phone,
      phoneNormalized: normalizePhone(input.phone) || input.phone,
      email: input.email?.trim() || null,
      emailNormalized: normalizeEmail(input.email),
      taxId: input.taxId?.trim() || null,
      notes: input.notes?.trim() || null,
    },
  });

  await writeAuditLog(ctx.db, {
    companyId: ctx.companyId,
    actorId: ctx.userId,
    action: "customer.updated",
    entityType: "Customer",
    entityId: updated.id,
  });

  return { id: updated.id };
}

export async function addCustomerAddress(
  ctx: TenantAuthContext,
  customerId: string,
  rawInput: CustomerAddressInput
) {
  assertPermission(ctx, "customer.manage");
  const input = customerAddressSchema.parse(rawInput);

  const customer = await ctx.db.customer.findUnique({
    where: { id: customerId },
  });
  if (!customer) throw new NotFoundError("Customer not found");

  return ctx.db.$transaction(async (tx) => {
    if (input.isDefault) {
      await tx.customerAddress.updateMany({
        where: { customerId },
        data: { isDefault: false },
      });
    }
    const addr = await tx.customerAddress.create({
      data: {
        companyId: ctx.companyId,
        customerId,
        label: input.label,
        line1: input.line1,
        line2: input.line2?.trim() || null,
        city: input.city,
        state: input.state?.trim() || null,
        postalCode: input.postalCode?.trim() || null,
        country: input.country.toUpperCase(),
        isDefault: input.isDefault,
      },
    });
    return { id: addr.id };
  });
}

export async function addCustomerNote(
  ctx: TenantAuthContext,
  rawInput: z.infer<typeof customerNoteSchema>
) {
  assertPermission(ctx, "customer.manage");
  const input = customerNoteSchema.parse(rawInput);

  const customer = await ctx.db.customer.findUnique({
    where: { id: input.customerId },
  });
  if (!customer) throw new NotFoundError("Customer not found");

  const note = await ctx.db.customerNote.create({
    data: {
      companyId: ctx.companyId,
      customerId: input.customerId,
      authorId: ctx.userId,
      body: input.body,
    },
  });
  return { id: note.id };
}
