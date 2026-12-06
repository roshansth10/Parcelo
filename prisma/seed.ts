import "dotenv/config";
import { faker } from "@faker-js/faker";
import type {
  ContentType,
  CustomerType,
  PaymentMethod,
  Prisma,
  ShipmentScope,
  ShipmentStatus,
} from "@prisma/client";
import { prisma } from "../src/server/db";
import { getTenantDb } from "../src/server/tenant-db";
import { hashPassword } from "../src/server/auth/password";
import { DEFAULT_STATUS_WORKFLOW } from "../src/server/rbac/workflow";
import { calculateShipmentQuote } from "../src/server/services/pricing";
import {
  generateManifestNumber,
  generatePickupNumber,
  generateTrackingNumber,
} from "../src/server/services/sequences";
import { normalizeEmail, normalizePhone } from "../src/lib/format";
import { addDays } from "../src/lib/dates";

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to run seed in production environment.");
  process.exit(1);
}

faker.seed(42);

const STATUS_PROGRESSION: Record<ShipmentStatus, ShipmentStatus[]> = {
  BOOKED: ["BOOKED"],
  RECEIVED: ["BOOKED", "RECEIVED"],
  PROCESSING: ["BOOKED", "RECEIVED", "PROCESSING"],
  READY_FOR_DISPATCH: ["BOOKED", "RECEIVED", "PROCESSING", "READY_FOR_DISPATCH"],
  DISPATCHED: [
    "BOOKED",
    "RECEIVED",
    "PROCESSING",
    "READY_FOR_DISPATCH",
    "DISPATCHED",
  ],
  IN_TRANSIT: [
    "BOOKED",
    "RECEIVED",
    "PROCESSING",
    "READY_FOR_DISPATCH",
    "DISPATCHED",
    "IN_TRANSIT",
  ],
  ARRIVED_AT_HUB: [
    "BOOKED",
    "RECEIVED",
    "PROCESSING",
    "READY_FOR_DISPATCH",
    "DISPATCHED",
    "IN_TRANSIT",
    "ARRIVED_AT_HUB",
  ],
  OUT_FOR_DELIVERY: [
    "BOOKED",
    "RECEIVED",
    "PROCESSING",
    "READY_FOR_DISPATCH",
    "DISPATCHED",
    "IN_TRANSIT",
    "ARRIVED_AT_HUB",
    "OUT_FOR_DELIVERY",
  ],
  DELIVERED: [
    "BOOKED",
    "RECEIVED",
    "PROCESSING",
    "READY_FOR_DISPATCH",
    "DISPATCHED",
    "IN_TRANSIT",
    "ARRIVED_AT_HUB",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
  ],
  DELIVERY_FAILED: [
    "BOOKED",
    "RECEIVED",
    "PROCESSING",
    "READY_FOR_DISPATCH",
    "DISPATCHED",
    "IN_TRANSIT",
    "ARRIVED_AT_HUB",
    "OUT_FOR_DELIVERY",
    "DELIVERY_FAILED",
  ],
  ON_HOLD: ["BOOKED", "RECEIVED", "ON_HOLD"],
  RETURNED: [
    "BOOKED",
    "RECEIVED",
    "PROCESSING",
    "READY_FOR_DISPATCH",
    "DISPATCHED",
    "IN_TRANSIT",
    "ARRIVED_AT_HUB",
    "OUT_FOR_DELIVERY",
    "DELIVERY_FAILED",
    "RETURNED",
  ],
  CANCELLED: ["BOOKED", "CANCELLED"],
};

function pickStatusFromMix(index: number, total: number): ShipmentStatus {
  const ratio = index / total;
  if (ratio < 0.45) return "DELIVERED";
  if (ratio < 0.55) return "IN_TRANSIT";
  if (ratio < 0.63) return "OUT_FOR_DELIVERY";
  if (ratio < 0.67) return "BOOKED";
  if (ratio < 0.71) return "RECEIVED";
  if (ratio < 0.75) return "PROCESSING";
  if (ratio < 0.8) return "READY_FOR_DISPATCH";
  if (ratio < 0.84) return "DELIVERY_FAILED";
  if (ratio < 0.87) return "RETURNED";
  if (ratio < 0.9) return "CANCELLED";
  if (ratio < 0.92) return "ON_HOLD";
  if (ratio < 0.96) return "ARRIVED_AT_HUB";
  return "DISPATCHED";
}

async function clearDatabase() {
  await prisma.auditLog.deleteMany();
  await prisma.deliveryProof.deleteMany();
  await prisma.deliveryAttempt.deleteMany();
  await prisma.deliveryAssignment.deleteMany();
  await prisma.handover.deleteMany();
  await prisma.manifestItem.deleteMany();
  await prisma.dispatchManifest.deleteMany();
  await prisma.partnerTrackingReference.deleteMany();
  await prisma.customsDeclaration.deleteMany();
  await prisma.pickupRequest.deleteMany();
  await prisma.shipmentDocument.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.invoiceLine.deleteMany();
  await prisma.invoice.deleteMany();
  await prisma.expense.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.shipmentEvent.deleteMany();
  await prisma.shipmentCharge.deleteMany();
  await prisma.shipmentItem.deleteMany();
  await prisma.shipment.deleteMany();
  await prisma.shippingRate.deleteMany();
  await prisma.serviceType.deleteMany();
  await prisma.courierPartner.deleteMany();
  await prisma.customerNote.deleteMany();
  await prisma.customerAddress.deleteMany();
  await prisma.passwordResetToken.deleteMany();
  await prisma.session.deleteMany();
  await prisma.storedFile.deleteMany();
  await prisma.sequence.deleteMany();
  await prisma.user.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.branch.deleteMany();
  await prisma.companySettings.deleteMany();
  await prisma.company.deleteMany();
}

async function main() {
  console.log("Clearing existing data in courier_cms...");
  await clearDatabase();

  const demoPasswordHash = await hashPassword("Demo@12345");

  // Super Admin
  await prisma.user.create({
    data: {
      role: "SUPER_ADMIN",
      name: "Platform Administrator",
      email: "admin@parcelo.app",
      passwordHash: demoPasswordHash,
      status: "ACTIVE",
    },
  });

  // =========================================================================
  // TENANT A: SwiftRoute Couriers (NPR, Asia/Kathmandu)
  // =========================================================================
  const swift = await prisma.company.create({
    data: {
      name: "SwiftRoute Couriers",
      slug: "swiftroute",
      legalName: "SwiftRoute Couriers Pvt. Ltd.",
      registrationNo: "REG-NP-48291",
      taxId: "PAN-601928374",
      email: "hello@swiftroute.demo",
      phone: "+977-1-5550100",
      website: "https://swiftroute.demo",
      addressLine: "Durbar Marg, Ward 1",
      city: "Kathmandu",
      country: "NP",
      status: "ACTIVE",
      plan: "ENTERPRISE",
    },
  });

  const swiftSettingsRaw = await prisma.companySettings.create({
    data: {
      companyId: swift.id,
      currency: "NPR",
      timezone: "Asia/Kathmandu",
      dateFormat: "dd MMM yyyy",
      weightUnit: "kg",
      dimensionUnit: "cm",
      volumetricDivisor: 5000,
      trackingPrefix: "SWR",
      trackingFormat: "{PREFIX}{YY}{MM}{SEQ:6}",
      taxEnabled: true,
      taxLabel: "VAT",
      taxRate: 13,
      customerMatchRule: "PHONE_OR_EMAIL",
      blockDuplicateCustomers: false,
      statusWorkflow: DEFAULT_STATUS_WORKFLOW as unknown as Prisma.InputJsonValue,
      brandPrimary: "#A20F18",
      brandSecondary: "#176B9D",
      portalHeadline: "Fast, Reliable Domestic & Global Delivery",
      portalTagline:
        "Track your parcel in real time or schedule a doorstep pickup with SwiftRoute Couriers.",
      receiptFooter: "Thank you for shipping with SwiftRoute Couriers.",
    },
  });

  const swiftSettings = {
    currency: swiftSettingsRaw.currency,
    volumetricDivisor: swiftSettingsRaw.volumetricDivisor,
    taxEnabled: swiftSettingsRaw.taxEnabled,
    taxRate: Number(swiftSettingsRaw.taxRate),
    trackingPrefix: swiftSettingsRaw.trackingPrefix,
    trackingFormat: swiftSettingsRaw.trackingFormat,
  };

  const swiftBranches = await Promise.all([
    prisma.branch.create({
      data: {
        companyId: swift.id,
        name: "Kathmandu HQ",
        code: "KTM",
        isHub: true,
        addressLine: "Durbar Marg, Central Hub",
        city: "Kathmandu",
        country: "NP",
        phone: "+977-1-5550101",
        email: "ktm@swiftroute.demo",
      },
    }),
    prisma.branch.create({
      data: {
        companyId: swift.id,
        name: "Lalitpur Hub",
        code: "LTP",
        isHub: false,
        addressLine: "Pulchowk Road 12",
        city: "Lalitpur",
        country: "NP",
        phone: "+977-1-5550102",
        email: "ltp@swiftroute.demo",
      },
    }),
    prisma.branch.create({
      data: {
        companyId: swift.id,
        name: "Pokhara Station",
        code: "PKR",
        isHub: false,
        addressLine: "Lakeside Main Street",
        city: "Pokhara",
        country: "NP",
        phone: "+977-61-550103",
        email: "pkr@swiftroute.demo",
      },
    }),
    prisma.branch.create({
      data: {
        companyId: swift.id,
        name: "Biratnagar Station",
        code: "BIR",
        isHub: false,
        addressLine: "Main Road, Traffic Chowk",
        city: "Biratnagar",
        country: "NP",
        phone: "+977-21-550104",
        email: "bir@swiftroute.demo",
      },
    }),
  ]);

  const [ktmBranch, ltpBranch, pkrBranch, birBranch] = swiftBranches;

  const swiftAdmin = await prisma.user.create({
    data: {
      companyId: swift.id,
      branchId: ktmBranch.id,
      role: "COMPANY_ADMIN",
      name: "Aarav Shrestha",
      email: "admin@swiftroute.demo",
      phone: "+977-9801000001",
      jobTitle: "Operations Director",
      passwordHash: demoPasswordHash,
    },
  });
  const swiftManager = await prisma.user.create({
    data: {
      companyId: swift.id,
      branchId: ktmBranch.id,
      role: "BRANCH_MANAGER",
      name: "Sita Gurung",
      email: "manager@swiftroute.demo",
      phone: "+977-9801000002",
      jobTitle: "KTM Hub Manager",
      passwordHash: demoPasswordHash,
    },
  });
  const swiftBooking = await prisma.user.create({
    data: {
      companyId: swift.id,
      branchId: ktmBranch.id,
      role: "BOOKING_STAFF",
      name: "Rohan Thapa",
      email: "booking@swiftroute.demo",
      phone: "+977-9801000003",
      jobTitle: "Booking Counter Specialist",
      passwordHash: demoPasswordHash,
    },
  });
  const swiftDispatch = await prisma.user.create({
    data: {
      companyId: swift.id,
      branchId: ktmBranch.id,
      role: "DISPATCH_STAFF",
      name: "Nabin Karki",
      email: "dispatch@swiftroute.demo",
      phone: "+977-9801000004",
      jobTitle: "Dispatch Coordinator",
      passwordHash: demoPasswordHash,
    },
  });
  const swiftAgents = await Promise.all([
    prisma.user.create({
      data: {
        companyId: swift.id,
        branchId: ktmBranch.id,
        role: "DELIVERY_AGENT",
        name: "Bikash Tamang",
        email: "agent1@swiftroute.demo",
        phone: "+977-9801000005",
        jobTitle: "Senior Courier Rider",
        passwordHash: demoPasswordHash,
      },
    }),
    prisma.user.create({
      data: {
        companyId: swift.id,
        branchId: ltpBranch.id,
        role: "DELIVERY_AGENT",
        name: "Prakash Rai",
        email: "agent2@swiftroute.demo",
        phone: "+977-9801000006",
        jobTitle: "Delivery Rider",
        passwordHash: demoPasswordHash,
      },
    }),
    prisma.user.create({
      data: {
        companyId: swift.id,
        branchId: pkrBranch.id,
        role: "DELIVERY_AGENT",
        name: "Dipendra Magar",
        email: "agent3@swiftroute.demo",
        phone: "+977-9801000007",
        jobTitle: "Delivery Rider",
        passwordHash: demoPasswordHash,
      },
    }),
  ]);
  await prisma.user.create({
    data: {
      companyId: swift.id,
      branchId: ktmBranch.id,
      role: "ACCOUNTANT",
      name: "Maya Adhikari",
      email: "accounts@swiftroute.demo",
      phone: "+977-9801000008",
      jobTitle: "Finance Officer",
      passwordHash: demoPasswordHash,
    },
  });

  await prisma.branch.update({
    where: { id: ktmBranch.id },
    data: { managerId: swiftManager.id },
  });

  // 80 Customers for SwiftRoute
  const swiftCustomers: { id: string; name: string; phone: string; email: string | null; address: string; city: string; country: string }[] = [];
  const nepalCities = ["Kathmandu", "Lalitpur", "Pokhara", "Biratnagar", "Bhaktapur", "Chitwan"];

  for (let i = 0; i < 80; i++) {
    const isBusiness = i % 3 === 0;
    const type: CustomerType = isBusiness ? "BUSINESS" : "INDIVIDUAL";
    const name = faker.person.fullName();
    const businessName = isBusiness ? faker.company.name() : null;
    const phone = `+977-98${String(10000000 + i * 137).slice(0, 8)}`;
    const email =
      i === 0
        ? "customer@swiftroute.demo"
        : i % 5 === 0
        ? null
        : faker.internet.email({ firstName: name.split(" ")[0] }).toLowerCase();
    const city = nepalCities[i % nepalCities.length];
    const line1 = faker.location.streetAddress();

    const c = await prisma.customer.create({
      data: {
        companyId: swift.id,
        type,
        name: i === 0 ? "Himalaya Retail Pvt Ltd" : name,
        businessName: i === 0 ? "Himalaya Retail Pvt Ltd" : businessName,
        phone,
        phoneNormalized: normalizePhone(phone),
        email,
        emailNormalized: normalizeEmail(email),
        notes: isBusiness ? "Priority commercial account" : null,
      },
    });
    await prisma.customerAddress.create({
      data: {
        companyId: swift.id,
        customerId: c.id,
        label: "Primary",
        line1,
        city,
        country: "NP",
        isDefault: true,
      },
    });
    swiftCustomers.push({
      id: c.id,
      name: c.name,
      phone: c.phone,
      email: c.email,
      address: line1,
      city,
      country: "NP",
    });
  }

  // Link customer@swiftroute.demo to first customer
  await prisma.user.create({
    data: {
      companyId: swift.id,
      customerId: swiftCustomers[0].id,
      role: "CUSTOMER",
      name: swiftCustomers[0].name,
      email: "customer@swiftroute.demo",
      phone: swiftCustomers[0].phone,
      passwordHash: demoPasswordHash,
    },
  });

  // 4 Service types + ShippingRates
  const swiftServices = await Promise.all([
    prisma.serviceType.create({
      data: {
        companyId: swift.id,
        name: "Domestic Standard",
        code: "DOM-STD",
        scope: "DOMESTIC",
        description: "Reliable 2-4 day ground courier across Nepal.",
        estimatedDaysMin: 2,
        estimatedDaysMax: 4,
        handlingFee: 50,
      },
    }),
    prisma.serviceType.create({
      data: {
        companyId: swift.id,
        name: "Domestic Express",
        code: "DOM-EXP",
        scope: "DOMESTIC",
        description: "Next-day priority air & hub delivery.",
        estimatedDaysMin: 1,
        estimatedDaysMax: 2,
        handlingFee: 100,
      },
    }),
    prisma.serviceType.create({
      data: {
        companyId: swift.id,
        name: "International Economy",
        code: "INT-ECO",
        scope: "INTERNATIONAL",
        description: "Cost-effective 5-10 day cross-border parcel service.",
        estimatedDaysMin: 5,
        estimatedDaysMax: 10,
        handlingFee: 350,
      },
    }),
    prisma.serviceType.create({
      data: {
        companyId: swift.id,
        name: "International Express",
        code: "INT-EXP",
        scope: "INTERNATIONAL",
        description: "Priority 2-5 day international air freight.",
        estimatedDaysMin: 2,
        estimatedDaysMax: 5,
        handlingFee: 600,
      },
    }),
  ]);

  const [domStd, domExp, intEco, intExp] = swiftServices;

  await prisma.shippingRate.createMany({
    data: [
      {
        companyId: swift.id,
        name: "Domestic Standard Nationwide",
        scope: "DOMESTIC",
        serviceTypeId: domStd.id,
        minWeight: 0,
        maxWeight: 500,
        baseCharge: 180,
        perKgCharge: 65,
        minCharge: 180,
      },
      {
        companyId: swift.id,
        name: "Domestic Express Priority",
        scope: "DOMESTIC",
        serviceTypeId: domExp.id,
        minWeight: 0,
        maxWeight: 500,
        baseCharge: 320,
        perKgCharge: 110,
        minCharge: 320,
      },
      {
        companyId: swift.id,
        name: "International Economy Global",
        scope: "INTERNATIONAL",
        serviceTypeId: intEco.id,
        minWeight: 0,
        maxWeight: 1000,
        baseCharge: 2400,
        perKgCharge: 950,
        minCharge: 2400,
      },
      {
        companyId: swift.id,
        name: "International Express Global",
        scope: "INTERNATIONAL",
        serviceTypeId: intExp.id,
        minWeight: 0,
        maxWeight: 1000,
        baseCharge: 4200,
        perKgCharge: 1450,
        minCharge: 4200,
      },
    ],
  });

  // 3 Generic Courier Partners
  const swiftPartners = await Promise.all([
    prisma.courierPartner.create({
      data: {
        companyId: swift.id,
        name: "AeroLink Worldwide",
        code: "AEROLINK",
        type: "INTERNATIONAL",
        contactPerson: "David Chen",
        email: "ops@aerolink.demo",
        phone: "+65-6700-1122",
        accountNumber: "AL-90412",
        trackingUrlTemplate: "https://track.aerolink.demo/awb/{awb}",
        integrationProvider: "MANUAL",
      },
    }),
    prisma.courierPartner.create({
      data: {
        companyId: swift.id,
        name: "TransAsia Cargo",
        code: "TRANSASIA",
        type: "INTERNATIONAL",
        contactPerson: "Priya Nair",
        email: "support@transasia.demo",
        phone: "+971-4-5502200",
        accountNumber: "TA-44019",
        trackingUrlTemplate: "https://transasia.demo/track?ref={awb}",
        integrationProvider: "MANUAL",
      },
    }),
    prisma.courierPartner.create({
      data: {
        companyId: swift.id,
        name: "Valley Express Logistics",
        code: "VALLEYEXP",
        type: "DOMESTIC",
        contactPerson: "Kiran Basnet",
        email: "dispatch@valleyexpress.demo",
        phone: "+977-1-4409988",
        accountNumber: "VEL-2201",
        integrationProvider: "MANUAL",
      },
    }),
  ]);

  const swiftTdb = getTenantDb(swift.id);
  const now = new Date();
  const intlDestinations = [
    { city: "Sydney", country: "AU" },
    { city: "London", country: "GB" },
    { city: "New York", country: "US" },
    { city: "Dubai", country: "AE" },
    { city: "Singapore", country: "SG" },
    { city: "Tokyo", country: "JP" },
    { city: "New Delhi", country: "IN" },
  ];

  const domesticTargetCities = [
    { city: "Kathmandu", country: "NP", branch: ktmBranch },
    { city: "Lalitpur", country: "NP", branch: ltpBranch },
    { city: "Pokhara", country: "NP", branch: pkrBranch },
    { city: "Biratnagar", country: "NP", branch: birBranch },
  ];

  const createdSwiftShipments: Array<{
    id: string;
    trackingNumber: string;
    status: ShipmentStatus;
    scope: ShipmentScope;
    originBranchId: string;
    destinationBranchId: string | null;
    currentBranchId: string | null;
    totalAmount: number;
    amountPaid: number;
    createdAt: Date;
    receiverName: string;
  }> = [];

  const SWIFT_TOTAL = 260;
  for (let i = 0; i < SWIFT_TOTAL; i++) {
    const isToday = i < 8;
    const daysAgo = isToday ? 0 : faker.number.int({ min: 1, max: 89 });
    const createdAt = new Date(
      now.getTime() -
        daysAgo * 24 * 60 * 60 * 1000 -
        faker.number.int({ min: 1000, max: 3600 * 1000 * (isToday ? 6 : 20) })
    );

    const isIntl = i % 4 === 0; // ~25% international
    const scope: ShipmentScope = isIntl ? "INTERNATIONAL" : "DOMESTIC";
    const service = isIntl
      ? i % 8 === 0
        ? intExp
        : intEco
      : i % 3 === 0
      ? domExp
      : domStd;
    const contentType: ContentType = i % 5 === 0 ? "DOCUMENT" : "PARCEL";
    const originBranch = swiftBranches[i % swiftBranches.length];
    const domesticDest =
      domesticTargetCities[(i + 1) % domesticTargetCities.length];
    const intlDest = intlDestinations[i % intlDestinations.length];
    const destPair = isIntl ? intlDest : domesticDest;
    const destBranch = isIntl ? null : domesticDest.branch;

    const sender = swiftCustomers[i % swiftCustomers.length];
    const receiverCust = swiftCustomers[(i + 17) % swiftCustomers.length];
    const weight = Number(
      faker.number.float({ min: 0.4, max: isIntl ? 18 : 25, fractionDigits: 2 })
    );

    const quote = await calculateShipmentQuote({
      db: swiftTdb,
      settings: swiftSettings,
      allowPriceOverride: true,
      input: {
        scope,
        serviceTypeId: service.id,
        destinationCountry: destPair.country,
        destinationCity: destPair.city,
        weight,
        additionalCharges:
          i % 6 === 0
            ? [{ type: "PACKAGING", label: "Protective Box", amount: 150 }]
            : [],
        discount: i % 10 === 0 ? 100 : 0,
      },
    });

    const targetStatus = pickStatusFromMix(i, SWIFT_TOTAL);
    const trackingNumber = await generateTrackingNumber(
      prisma,
      swift.id,
      swiftSettings,
      originBranch.code,
      createdAt
    );

    let paymentStatus: "UNPAID" | "PARTIAL" | "PAID" = "PAID";
    let amountPaid = quote.totalAmount;
    let paymentMethod: PaymentMethod | null = "CASH";

    if (targetStatus === "CANCELLED") {
      paymentStatus = "UNPAID";
      amountPaid = 0;
      paymentMethod = null;
    } else if (i % 7 === 0) {
      paymentStatus = "UNPAID";
      amountPaid = 0;
      paymentMethod = null;
    } else if (i % 11 === 0) {
      paymentStatus = "PARTIAL";
      amountPaid = Number((quote.totalAmount * 0.5).toFixed(2));
      paymentMethod = "BANK_TRANSFER";
    } else if (i % 3 === 0) {
      paymentMethod = "DIGITAL_WALLET";
    }

    const currentBranchId =
      ["ARRIVED_AT_HUB", "OUT_FOR_DELIVERY", "DELIVERED", "DELIVERY_FAILED"].includes(
        targetStatus
      ) && destBranch
        ? destBranch.id
        : originBranch.id;

    const partner = isIntl ? swiftPartners[i % 2] : null;
    const progression = STATUS_PROGRESSION[targetStatus];
    const deliveredAt =
      targetStatus === "DELIVERED"
        ? new Date(createdAt.getTime() + 36 * 3600 * 1000)
        : null;

    const shipment = await prisma.shipment.create({
      data: {
        companyId: swift.id,
        trackingNumber,
        scope,
        contentType,
        serviceTypeId: service.id,
        originBranchId: originBranch.id,
        destinationBranchId: destBranch?.id ?? null,
        currentBranchId,
        originCity: originBranch.city,
        originCountry: "NP",
        destinationCity: destPair.city,
        destinationCountry: destPair.country,
        senderCustomerId: sender.id,
        senderName: sender.name,
        senderPhone: sender.phone,
        senderEmail: sender.email,
        senderAddress: sender.address,
        senderCity: sender.city,
        senderCountry: "NP",
        receiverCustomerId: isIntl ? null : receiverCust.id,
        receiverName: isIntl ? faker.person.fullName() : receiverCust.name,
        receiverPhone: isIntl
          ? faker.phone.number({ style: "international" })
          : receiverCust.phone,
        receiverEmail: isIntl ? null : receiverCust.email,
        receiverAddress: isIntl
          ? faker.location.streetAddress()
          : receiverCust.address,
        receiverCity: destPair.city,
        receiverCountry: destPair.country,
        weight: quote.actualWeight,
        chargeableWeight: quote.chargeableWeight,
        pieces: (i % 3) + 1,
        declaredValue: isIntl ? faker.number.int({ min: 5000, max: 80000 }) : null,
        currency: "NPR",
        baseCharge: quote.baseCharge,
        additionalChargesTotal: quote.additionalChargesTotal,
        discount: quote.discount,
        taxAmount: quote.taxAmount,
        totalAmount: quote.totalAmount,
        amountPaid,
        paymentMethod,
        paymentStatus,
        currentStatus: targetStatus,
        estimatedDeliveryDate: addDays(createdAt, service.estimatedDaysMax),
        deliveredAt,
        cancelledAt: targetStatus === "CANCELLED" ? new Date(createdAt.getTime() + 3600 * 1000) : null,
        cancelReason: targetStatus === "CANCELLED" ? "Cancelled by sender request" : null,
        courierPartnerId: partner?.id ?? null,
        createdById: swiftBooking.id,
        createdAt,
      },
    });

    await prisma.shipmentCharge.create({
      data: {
        companyId: swift.id,
        shipmentId: shipment.id,
        type: "BASE",
        label: `Base Freight (${quote.matchedRateName ?? service.name})`,
        amount: quote.baseCharge,
      },
    });

    if (amountPaid > 0 && paymentMethod) {
      await prisma.payment.create({
        data: {
          companyId: swift.id,
          shipmentId: shipment.id,
          amount: amountPaid,
          method: paymentMethod,
          receivedById: swiftBooking.id,
          receivedAt: createdAt,
          notes: "Seeded payment",
        },
      });
    }

    // Chronologically consistent events
    for (let stepIdx = 0; stepIdx < progression.length; stepIdx++) {
      const st = progression[stepIdx];
      const evTime = new Date(
        createdAt.getTime() + stepIdx * 4 * 3600 * 1000
      );
      const loc =
        ["ARRIVED_AT_HUB", "OUT_FOR_DELIVERY", "DELIVERED", "DELIVERY_FAILED"].includes(st)
          ? `${destPair.city}, ${destPair.country}`
          : `${originBranch.name}, ${originBranch.city}`;
      await prisma.shipmentEvent.create({
        data: {
          companyId: swift.id,
          shipmentId: shipment.id,
          status: st,
          location: loc,
          branchId: currentBranchId,
          remarks:
            st === "CANCELLED"
              ? "Cancelled by sender request"
              : st === "DELIVERY_FAILED"
              ? "Recipient unavailable at premise"
              : null,
          isPublic: true,
          createdById: swiftDispatch.id,
          createdAt: evTime,
        },
      });
    }

    if (isIntl && partner) {
      await prisma.customsDeclaration.create({
        data: {
          companyId: swift.id,
          shipmentId: shipment.id,
          purpose: i % 2 === 0 ? "COMMERCIAL" : "GIFT",
          contentsDescription: "Handicrafts, garments & packaged samples",
          declaredValue: Number(shipment.declaredValue ?? 12000),
          currency: "NPR",
          incoterm: "DAP",
        },
      });
      await prisma.shipmentItem.create({
        data: {
          companyId: swift.id,
          shipmentId: shipment.id,
          description: "Packaged commercial goods",
          quantity: 2,
          unitValue: Number((Number(shipment.declaredValue ?? 12000) / 2).toFixed(2)),
          hsCode: "6204.42",
          originCountry: "NP",
          weight: quote.actualWeight,
        },
      });
      if (i % 5 !== 0) {
        await prisma.partnerTrackingReference.create({
          data: {
            companyId: swift.id,
            shipmentId: shipment.id,
            partnerId: partner.id,
            awbNumber: `AWB-${partner.code.slice(0, 3)}-${100000 + i}`,
            handedOverAt:
              ["DISPATCHED", "IN_TRANSIT", "ARRIVED_AT_HUB", "OUT_FOR_DELIVERY", "DELIVERED"].includes(targetStatus)
                ? new Date(createdAt.getTime() + 12 * 3600 * 1000)
                : null,
          },
        });
      }
    }

    createdSwiftShipments.push({
      id: shipment.id,
      trackingNumber: shipment.trackingNumber,
      status: targetStatus,
      scope,
      originBranchId: originBranch.id,
      destinationBranchId: destBranch?.id ?? null,
      currentBranchId,
      totalAmount: quote.totalAmount,
      amountPaid,
      createdAt,
      receiverName: shipment.receiverName,
    });
  }

  // Seed Dispatch Manifests & Handovers
  const transferCandidates = createdSwiftShipments
    .filter(
      (s) =>
        s.scope === "DOMESTIC" &&
        s.destinationBranchId &&
        s.destinationBranchId !== s.originBranchId &&
        ["DISPATCHED", "IN_TRANSIT", "ARRIVED_AT_HUB"].includes(s.status)
    )
    .slice(0, 12);

  if (transferCandidates.length > 0) {
    const firstDest = transferCandidates[0].destinationBranchId!;
    const batch = transferCandidates.filter(
      (s) => s.originBranchId === transferCandidates[0].originBranchId && s.destinationBranchId === firstDest
    );
    if (batch.length > 0) {
      const mfNum = await generateManifestNumber(prisma, swift.id, now);
      const manifest = await prisma.dispatchManifest.create({
        data: {
          companyId: swift.id,
          manifestNumber: mfNum,
          type: "BRANCH_TRANSFER",
          status: "DISPATCHED",
          originBranchId: batch[0].originBranchId,
          destinationBranchId: firstDest,
          vehicleNumber: "BA-2-KHA-4821",
          driverName: "Hari Bahadur",
          driverPhone: "+977-9841002211",
          createdById: swiftDispatch.id,
          dispatchedAt: new Date(now.getTime() - 6 * 3600 * 1000),
        },
      });
      for (const s of batch) {
        await prisma.manifestItem.create({
          data: {
            companyId: swift.id,
            manifestId: manifest.id,
            shipmentId: s.id,
          },
        });
      }
      await prisma.handover.create({
        data: {
          companyId: swift.id,
          manifestId: manifest.id,
          type: "DISPATCH",
          handedById: swiftDispatch.id,
          receivedByName: "Hari Bahadur",
          remarks: "Sealed linehaul bag",
        },
      });
    }
  }

  // Seed Delivery Assignments & Proofs (recipient name only, no fake image files)
  const deliverableShipments = createdSwiftShipments.filter((s) =>
    ["OUT_FOR_DELIVERY", "DELIVERED", "DELIVERY_FAILED"].includes(s.status)
  );
  for (let idx = 0; idx < deliverableShipments.length; idx++) {
    const s = deliverableShipments[idx];
    const agent = swiftAgents[idx % swiftAgents.length];
    const branchId = s.currentBranchId ?? s.originBranchId;
    const assignStatus =
      s.status === "DELIVERED"
        ? "DELIVERED"
        : s.status === "DELIVERY_FAILED"
        ? "FAILED"
        : "OUT_FOR_DELIVERY";

    const assignment = await prisma.deliveryAssignment.create({
      data: {
        companyId: swift.id,
        shipmentId: s.id,
        agentId: agent.id,
        assignedById: swiftDispatch.id,
        branchId,
        status: assignStatus,
        attemptCount: assignStatus === "OUT_FOR_DELIVERY" ? 0 : 1,
        assignedAt: new Date(s.createdAt.getTime() + 24 * 3600 * 1000),
        startedAt: new Date(s.createdAt.getTime() + 25 * 3600 * 1000),
        completedAt:
          assignStatus === "DELIVERED" || assignStatus === "FAILED"
            ? new Date(s.createdAt.getTime() + 30 * 3600 * 1000)
            : null,
      },
    });

    if (assignStatus === "DELIVERED") {
      await prisma.deliveryAttempt.create({
        data: {
          companyId: swift.id,
          assignmentId: assignment.id,
          outcome: "DELIVERED",
          remarks: `Handed to ${s.receiverName}`,
        },
      });
      await prisma.deliveryProof.create({
        data: {
          companyId: swift.id,
          assignmentId: assignment.id,
          recipientName: s.receiverName,
          relationship: "Self",
          remarks: "Verified ID upon delivery",
        },
      });
    } else if (assignStatus === "FAILED") {
      await prisma.deliveryAttempt.create({
        data: {
          companyId: swift.id,
          assignmentId: assignment.id,
          outcome: "FAILED",
          failureReason: "RECIPIENT_UNAVAILABLE",
          remarks: "Phone unanswered after 2 calls",
        },
      });
    }
  }

  // 15 Pickup Requests
  for (let p = 0; p < 15; p++) {
    const reqNum = await generatePickupNumber(prisma, swift.id);
    const status = p < 5 ? "NEW" : p < 10 ? "CONFIRMED" : p < 13 ? "COMPLETED" : "CANCELLED";
    await prisma.pickupRequest.create({
      data: {
        companyId: swift.id,
        requestNumber: reqNum,
        name: faker.person.fullName(),
        phone: `+977-984${faker.string.numeric(7)}`,
        email: faker.internet.email().toLowerCase(),
        pickupAddress: faker.location.streetAddress(),
        city: nepalCities[p % nepalCities.length],
        preferredDate: addDays(now, 1),
        timeWindow: "10:00 AM - 1:00 PM",
        parcelDescription: "Boxed documents and retail parcels",
        approxWeight: faker.number.float({ min: 1, max: 12, fractionDigits: 1 }),
        destinationCity: p % 3 === 0 ? "Pokhara" : "Sydney",
        destinationCountry: p % 3 === 0 ? "NP" : "AU",
        status,
        assignedToId: status === "CONFIRMED" ? swiftBooking.id : null,
      },
    });
  }

  // Sample Audit Logs
  await prisma.auditLog.createMany({
    data: [
      {
        companyId: swift.id,
        actorId: swiftAdmin.id,
        action: "settings.branding.updated",
        entityType: "CompanySettings",
        entityId: swiftSettingsRaw.id,
      },
      {
        companyId: swift.id,
        actorId: swiftManager.id,
        action: "branch.updated",
        entityType: "Branch",
        entityId: ktmBranch.id,
      },
    ],
  });

  // =========================================================================
  // TENANT B: Northline Express (AUD, Australia/Sydney)
  // =========================================================================
  const north = await prisma.company.create({
    data: {
      name: "Northline Express",
      slug: "northline",
      legalName: "Northline Express Logistics Pty Ltd",
      registrationNo: "ACN-609-442-118",
      taxId: "ABN-44609442118",
      email: "ops@northline.demo",
      phone: "+61-2-8000-1100",
      website: "https://northline.demo",
      addressLine: "420 George Street",
      city: "Sydney",
      country: "AU",
      status: "ACTIVE",
      plan: "GROWTH",
    },
  });

  const northSettingsRaw = await prisma.companySettings.create({
    data: {
      companyId: north.id,
      currency: "AUD",
      timezone: "Australia/Sydney",
      dateFormat: "dd MMM yyyy",
      weightUnit: "kg",
      dimensionUnit: "cm",
      volumetricDivisor: 5000,
      trackingPrefix: "NLE",
      trackingFormat: "{PREFIX}{YY}{MM}{SEQ:6}",
      taxEnabled: true,
      taxLabel: "GST",
      taxRate: 10,
      customerMatchRule: "PHONE_OR_EMAIL",
      blockDuplicateCustomers: true,
      statusWorkflow: DEFAULT_STATUS_WORKFLOW as unknown as Prisma.InputJsonValue,
      brandPrimary: "#176B9D",
      brandSecondary: "#202B38",
      portalHeadline: "Northline Express Parcel Tracking",
      portalTagline: "Interstate and international freight across Australia and beyond.",
      receiptFooter: "Northline Express Logistics Pty Ltd",
    },
  });

  const northSettings = {
    currency: northSettingsRaw.currency,
    volumetricDivisor: northSettingsRaw.volumetricDivisor,
    taxEnabled: northSettingsRaw.taxEnabled,
    taxRate: Number(northSettingsRaw.taxRate),
    trackingPrefix: northSettingsRaw.trackingPrefix,
    trackingFormat: northSettingsRaw.trackingFormat,
  };

  const northBranches = await Promise.all([
    prisma.branch.create({
      data: {
        companyId: north.id,
        name: "Sydney Hub",
        code: "SYD",
        isHub: true,
        addressLine: "18 Mascot Freight Ave",
        city: "Sydney",
        state: "NSW",
        postalCode: "2020",
        country: "AU",
        phone: "+61-2-8000-1101",
      },
    }),
    prisma.branch.create({
      data: {
        companyId: north.id,
        name: "Melbourne Depot",
        code: "MEL",
        isHub: false,
        addressLine: "90 Tullamarine Park",
        city: "Melbourne",
        state: "VIC",
        postalCode: "3045",
        country: "AU",
        phone: "+61-3-8000-1102",
      },
    }),
    prisma.branch.create({
      data: {
        companyId: north.id,
        name: "Brisbane Depot",
        code: "BNE",
        isHub: false,
        addressLine: "15 Eagle Farm Rd",
        city: "Brisbane",
        state: "QLD",
        postalCode: "4009",
        country: "AU",
        phone: "+61-7-8000-1103",
      },
    }),
  ]);

  const [sydBranch, melBranch, bneBranch] = northBranches;

  const northAdmin = await prisma.user.create({
    data: {
      companyId: north.id,
      branchId: sydBranch.id,
      role: "COMPANY_ADMIN",
      name: "Liam Mitchell",
      email: "admin@northline.demo",
      phone: "+61-400-111-222",
      passwordHash: demoPasswordHash,
    },
  });
  await prisma.user.create({
    data: {
      companyId: north.id,
      branchId: sydBranch.id,
      role: "BOOKING_STAFF",
      name: "Chloe Nguyen",
      email: "booking@northline.demo",
      phone: "+61-400-111-333",
      passwordHash: demoPasswordHash,
    },
  });
  await prisma.user.create({
    data: {
      companyId: north.id,
      branchId: sydBranch.id,
      role: "DELIVERY_AGENT",
      name: "Jack Wilson",
      email: "agent1@northline.demo",
      phone: "+61-400-111-444",
      passwordHash: demoPasswordHash,
    },
  });

  const northServices = await Promise.all([
    prisma.serviceType.create({
      data: {
        companyId: north.id,
        name: "Domestic Road",
        code: "AU-ROAD",
        scope: "DOMESTIC",
        estimatedDaysMin: 2,
        estimatedDaysMax: 5,
        handlingFee: 4,
      },
    }),
    prisma.serviceType.create({
      data: {
        companyId: north.id,
        name: "Domestic Air Express",
        code: "AU-AIR",
        scope: "DOMESTIC",
        estimatedDaysMin: 1,
        estimatedDaysMax: 2,
        handlingFee: 8,
      },
    }),
    prisma.serviceType.create({
      data: {
        companyId: north.id,
        name: "International Air",
        code: "INT-AIR",
        scope: "INTERNATIONAL",
        estimatedDaysMin: 3,
        estimatedDaysMax: 7,
        handlingFee: 15,
      },
    }),
  ]);

  await prisma.shippingRate.createMany({
    data: [
      {
        companyId: north.id,
        name: "AU Road Standard",
        scope: "DOMESTIC",
        serviceTypeId: northServices[0].id,
        minWeight: 0,
        maxWeight: 500,
        baseCharge: 16,
        perKgCharge: 3.5,
        minCharge: 16,
      },
      {
        companyId: north.id,
        name: "AU Air Express",
        scope: "DOMESTIC",
        serviceTypeId: northServices[1].id,
        minWeight: 0,
        maxWeight: 500,
        baseCharge: 28,
        perKgCharge: 6.5,
        minCharge: 28,
      },
      {
        companyId: north.id,
        name: "International Air Freight",
        scope: "INTERNATIONAL",
        serviceTypeId: northServices[2].id,
        minWeight: 0,
        maxWeight: 1000,
        baseCharge: 55,
        perKgCharge: 19,
        minCharge: 55,
      },
    ],
  });

  const northCustomers: Array<{ id: string; name: string; phone: string; email: string | null; address: string; city: string }> = [];
  const auCities = ["Sydney", "Melbourne", "Brisbane"];
  for (let i = 0; i < 25; i++) {
    const name = i === 0 ? "Pacific Supply Co" : faker.person.fullName();
    const phone = `+61-4${String(10000000 + i * 271).slice(0, 8)}`;
    const email =
      i === 0
        ? "customer@northline.demo"
        : faker.internet.email({ firstName: name.split(" ")[0] }).toLowerCase();
    const city = auCities[i % auCities.length];
    const line1 = faker.location.streetAddress();
    const cust = await prisma.customer.create({
      data: {
        companyId: north.id,
        type: i % 3 === 0 ? "BUSINESS" : "INDIVIDUAL",
        name,
        businessName: i === 0 ? "Pacific Supply Co" : null,
        phone,
        phoneNormalized: normalizePhone(phone),
        email,
        emailNormalized: normalizeEmail(email),
      },
    });
    await prisma.customerAddress.create({
      data: {
        companyId: north.id,
        customerId: cust.id,
        label: "Primary",
        line1,
        city,
        country: "AU",
        isDefault: true,
      },
    });
    northCustomers.push({ id: cust.id, name, phone, email, address: line1, city });
  }

  await prisma.user.create({
    data: {
      companyId: north.id,
      customerId: northCustomers[0].id,
      role: "CUSTOMER",
      name: northCustomers[0].name,
      email: "customer@northline.demo",
      phone: northCustomers[0].phone,
      passwordHash: demoPasswordHash,
    },
  });

  const northTdb = getTenantDb(north.id);
  const northBranchList = [sydBranch, melBranch, bneBranch];

  for (let i = 0; i < 60; i++) {
    const daysAgo = i < 3 ? 0 : faker.number.int({ min: 1, max: 60 });
    const createdAt = new Date(now.getTime() - daysAgo * 24 * 3600 * 1000);
    const isIntl = i % 5 === 0;
    const scope: ShipmentScope = isIntl ? "INTERNATIONAL" : "DOMESTIC";
    const service = isIntl
      ? northServices[2]
      : i % 2 === 0
      ? northServices[1]
      : northServices[0];
    const origin = northBranchList[i % northBranchList.length];
    const destBranch = !isIntl
      ? northBranchList[(i + 1) % northBranchList.length]
      : null;
    const destCity = isIntl ? "Auckland" : destBranch!.city;
    const destCountry = isIntl ? "NZ" : "AU";
    const sender = northCustomers[i % northCustomers.length];
    const receiver = northCustomers[(i + 7) % northCustomers.length];
    const weight = Number(faker.number.float({ min: 0.5, max: 14, fractionDigits: 2 }));

    const quote = await calculateShipmentQuote({
      db: northTdb,
      settings: northSettings,
      allowPriceOverride: true,
      input: {
        scope,
        serviceTypeId: service.id,
        destinationCountry: destCountry,
        destinationCity: destCity,
        weight,
      },
    });

    const trackingNumber = await generateTrackingNumber(
      prisma,
      north.id,
      northSettings,
      origin.code,
      createdAt
    );

    const status = pickStatusFromMix(i, 60);
    const shipment = await prisma.shipment.create({
      data: {
        companyId: north.id,
        trackingNumber,
        scope,
        contentType: "PARCEL",
        serviceTypeId: service.id,
        originBranchId: origin.id,
        destinationBranchId: destBranch?.id ?? null,
        currentBranchId: origin.id,
        originCity: origin.city,
        originCountry: "AU",
        destinationCity: destCity,
        destinationCountry: destCountry,
        senderCustomerId: sender.id,
        senderName: sender.name,
        senderPhone: sender.phone,
        senderEmail: sender.email,
        senderAddress: sender.address,
        senderCity: sender.city,
        senderCountry: "AU",
        receiverCustomerId: isIntl ? null : receiver.id,
        receiverName: receiver.name,
        receiverPhone: receiver.phone,
        receiverAddress: receiver.address,
        receiverCity: destCity,
        receiverCountry: destCountry,
        weight: quote.actualWeight,
        chargeableWeight: quote.chargeableWeight,
        pieces: 1,
        currency: "AUD",
        baseCharge: quote.baseCharge,
        additionalChargesTotal: quote.additionalChargesTotal,
        discount: 0,
        taxAmount: quote.taxAmount,
        totalAmount: quote.totalAmount,
        amountPaid: status === "CANCELLED" ? 0 : quote.totalAmount,
        paymentMethod: status === "CANCELLED" ? null : "CARD",
        paymentStatus: status === "CANCELLED" ? "UNPAID" : "PAID",
        currentStatus: status,
        estimatedDeliveryDate: addDays(createdAt, service.estimatedDaysMax),
        deliveredAt: status === "DELIVERED" ? addDays(createdAt, 2) : null,
        createdById: northAdmin.id,
        createdAt,
      },
    });

    const prog = STATUS_PROGRESSION[status];
    for (let k = 0; k < prog.length; k++) {
      await prisma.shipmentEvent.create({
        data: {
          companyId: north.id,
          shipmentId: shipment.id,
          status: prog[k],
          location: `${origin.name}, ${origin.city}`,
          branchId: origin.id,
          isPublic: true,
          createdById: northAdmin.id,
          createdAt: new Date(createdAt.getTime() + k * 3 * 3600 * 1000),
        },
      });
    }
  }

  console.log("Seed completed successfully.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
