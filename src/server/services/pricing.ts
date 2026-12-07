import type { ShipmentScope } from "@prisma/client";
import type { CompanySettingsContextDTO } from "@/server/auth/context";
import type { TenantDbOrTx } from "@/server/tenant-db";
import { ValidationError } from "@/server/errors";
import {
  addMinor,
  fromMinorUnits,
  mulMinor,
  pctOfMinor,
  subMinor,
  toMinorUnits,
} from "@/lib/money";

export interface QuoteChargeInput {
  type:
    | "HANDLING"
    | "FUEL"
    | "INSURANCE"
    | "PACKAGING"
    | "REMOTE_AREA"
    | "OTHER";
  label: string;
  amount: number;
}

export interface QuoteInput {
  scope: ShipmentScope;
  serviceTypeId: string;
  destinationCountry: string;
  destinationCity: string;
  weight: number;
  length?: number | null;
  width?: number | null;
  height?: number | null;
  additionalCharges?: QuoteChargeInput[];
  discount?: number;
  manualBaseCharge?: number | null;
}

export interface QuoteResultDTO {
  currency: string;
  actualWeight: number;
  volumetricWeight: number;
  chargeableWeight: number;
  baseCharge: number;
  handlingFee: number;
  additionalChargesTotal: number;
  subtotal: number;
  discount: number;
  taxAmount: number;
  totalAmount: number;
  matchedRateId: string | null;
  matchedRateName: string | null;
  usedOverride: boolean;
}

export function computeChargeableWeights(params: {
  weight: number;
  length?: number | null;
  width?: number | null;
  height?: number | null;
  volumetricDivisor: number;
}): {
  actualWeight: number;
  volumetricWeight: number;
  chargeableWeight: number;
} {
  const actualWeight = Number(params.weight);
  let volumetricWeight = 0;
  if (params.length && params.width && params.height) {
    volumetricWeight = Number(
      (
        (Number(params.length) *
          Number(params.width) *
          Number(params.height)) /
        params.volumetricDivisor
      ).toFixed(3)
    );
  }
  const chargeableWeight = Number(
    Math.max(actualWeight, volumetricWeight).toFixed(3)
  );
  return { actualWeight, volumetricWeight, chargeableWeight };
}

export async function calculateShipmentQuote(params: {
  db: TenantDbOrTx;
  settings: Pick<
    CompanySettingsContextDTO,
    "currency" | "volumetricDivisor" | "taxEnabled" | "taxRate"
  >;
  allowPriceOverride: boolean;
  input: QuoteInput;
  preloadedServiceType?: {
    id: string;
    name: string;
    scope: ShipmentScope;
    handlingFee: unknown;
    isActive: boolean;
  } | null;
  preloadedRates?: Array<{
    id: string;
    name: string;
    destinationCountry: string | null;
    destinationCity: string | null;
    minWeight: unknown;
    baseCharge: unknown;
    perKgCharge: unknown;
    minCharge: unknown;
  }>;
}): Promise<QuoteResultDTO> {
  const {
    db,
    settings,
    allowPriceOverride,
    input,
    preloadedServiceType,
    preloadedRates,
  } = params;

  const serviceType =
    preloadedServiceType !== undefined
      ? preloadedServiceType
      : await db.serviceType.findUnique({
          where: { id: input.serviceTypeId },
        });
  if (!serviceType || !serviceType.isActive) {
    throw new ValidationError("Selected service type is invalid or inactive", {
      serviceTypeId: ["Select an active service type"],
    });
  }
  if (serviceType.scope !== input.scope) {
    throw new ValidationError(
      `Service type ${serviceType.name} does not match ${input.scope} scope`,
      { serviceTypeId: ["Service type scope mismatch"] }
    );
  }

  const { actualWeight, volumetricWeight, chargeableWeight } =
    computeChargeableWeights({
      weight: input.weight,
      length: input.length,
      width: input.width,
      height: input.height,
      volumetricDivisor: settings.volumetricDivisor,
    });

  // Find candidate active rates for scope & serviceType covering chargeableWeight
  const rates =
    preloadedRates !== undefined
      ? preloadedRates
      : await db.shippingRate.findMany({
          where: {
            scope: input.scope,
            serviceTypeId: input.serviceTypeId,
            isActive: true,
            minWeight: { lte: chargeableWeight },
            maxWeight: { gte: chargeableWeight },
          },
          orderBy: { createdAt: "desc" },
        });

  const destCountry = input.destinationCountry.trim().toUpperCase();
  const destCity = input.destinationCity.trim().toLowerCase();

  // Specificity: city+country (3) > country-only (2) > wildcard (1)
  const scored = rates
    .map((rate) => {
      const rCountry = rate.destinationCountry?.trim().toUpperCase() ?? null;
      const rCity = rate.destinationCity?.trim().toLowerCase() ?? null;
      if (rCountry && rCountry !== destCountry) return null;
      if (rCity && rCity !== destCity) return null;
      let score = 1;
      if (rCountry === destCountry && !rCity) score = 2;
      if (rCountry === destCountry && rCity === destCity) score = 3;
      return { rate, score };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => b.score - a.score);

  const matchedRate = scored[0]?.rate ?? null;

  let baseChargeMinor: number;
  let usedOverride = false;

  if (
    input.manualBaseCharge !== undefined &&
    input.manualBaseCharge !== null
  ) {
    if (!allowPriceOverride) {
      throw new ValidationError(
        "You do not have permission to override the base shipping charge",
        { manualBaseCharge: ["Price override requires shipment.price.override permission"] }
      );
    }
    baseChargeMinor = toMinorUnits(input.manualBaseCharge);
    usedOverride = true;
  } else if (matchedRate) {
    const rateBaseMinor = toMinorUnits(Number(matchedRate.baseCharge));
    const perKgMinor = toMinorUnits(Number(matchedRate.perKgCharge));
    const minChargeMinor = toMinorUnits(Number(matchedRate.minCharge));
    const extraKg = Math.max(
      0,
      chargeableWeight - Number(matchedRate.minWeight)
    );
    const computed = addMinor(rateBaseMinor, mulMinor(perKgMinor, extraKg));
    baseChargeMinor = Math.max(computed, minChargeMinor);
  } else {
    throw new ValidationError(
      "No active shipping rate matches this route and weight",
      {
        weight: [
          "No matching shipping rate configured for this service, destination, and weight",
        ],
      }
    );
  }

  const handlingFeeMinor = toMinorUnits(Number(serviceType.handlingFee));
  const extraMinor = (input.additionalCharges ?? []).reduce((sum, ch) => {
    if (ch.amount < 0) {
      throw new ValidationError("Additional charges cannot be negative");
    }
    return addMinor(sum, toMinorUnits(ch.amount));
  }, 0);

  const additionalChargesTotalMinor = addMinor(handlingFeeMinor, extraMinor);
  const subtotalMinor = addMinor(baseChargeMinor, additionalChargesTotalMinor);

  const discountMinor = toMinorUnits(input.discount ?? 0);
  if (discountMinor < 0) {
    throw new ValidationError("Discount cannot be negative", {
      discount: ["Discount must be 0 or greater"],
    });
  }
  if (discountMinor > subtotalMinor) {
    throw new ValidationError("Discount cannot exceed subtotal", {
      discount: ["Discount exceeds subtotal"],
    });
  }

  const taxableMinor = subMinor(subtotalMinor, discountMinor);
  const taxMinor = settings.taxEnabled
    ? pctOfMinor(taxableMinor, settings.taxRate)
    : 0;

  const totalMinor = addMinor(taxableMinor, taxMinor);

  return {
    currency: settings.currency,
    actualWeight,
    volumetricWeight,
    chargeableWeight,
    baseCharge: fromMinorUnits(baseChargeMinor),
    handlingFee: fromMinorUnits(handlingFeeMinor),
    additionalChargesTotal: fromMinorUnits(additionalChargesTotalMinor),
    subtotal: fromMinorUnits(subtotalMinor),
    discount: fromMinorUnits(discountMinor),
    taxAmount: fromMinorUnits(taxMinor),
    totalAmount: fromMinorUnits(totalMinor),
    matchedRateId: matchedRate?.id ?? null,
    matchedRateName: matchedRate?.name ?? null,
    usedOverride,
  };
}
