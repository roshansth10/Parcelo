import { z } from "zod";

export const SUPPORTED_NEPAL_BANKS = ["NABIL_BANK", "GLOBAL_IME_BANK"] as const;
export type SupportedNepalBankCode = (typeof SUPPORTED_NEPAL_BANKS)[number];

export const NEPAL_BANK_LABELS: Record<SupportedNepalBankCode, string> = {
  NABIL_BANK: "Nabil Bank",
  GLOBAL_IME_BANK: "Global IME Bank",
};

export const PAYMENT_GATEWAY_MODES = ["SANDBOX", "LIVE"] as const;
export type PaymentGatewayModeCode = (typeof PAYMENT_GATEWAY_MODES)[number];

export const paymentSettingsUpdateSchema = z.object({
  mode: z.enum(PAYMENT_GATEWAY_MODES),
  khaltiEnabled: z.boolean(),
  bankTransferEnabled: z.boolean(),
  requirePaymentBeforeConfirm: z.boolean().optional().default(false),
  pendingPaymentExpiryMinutes: z.coerce
    .number()
    .int()
    .min(5, "Minimum pending expiry is 5 minutes")
    .max(10080, "Maximum pending expiry is 7 days (10,080 minutes)")
    .optional()
    .default(60),
  khaltiSecretKey: z
    .string()
    .trim()
    .max(256, "Secret key is too long")
    .optional()
    .or(z.literal("")),
  clearKhaltiSecret: z.boolean().optional().default(false),
  paymentLinkTtlHours: z.coerce
    .number()
    .int()
    .min(1, "Minimum expiry is 1 hour")
    .max(720, "Maximum expiry is 30 days (720 hours)")
    .default(168),
});

export const bankAccountUpsertSchema = z.object({
  id: z.string().trim().optional().or(z.literal("")),
  bank: z.enum(SUPPORTED_NEPAL_BANKS, {
    errorMap: () => ({
      message: "Only Nabil Bank and Global IME Bank are supported",
    }),
  }),
  accountName: z
    .string()
    .trim()
    .min(2, "Account holder name is required")
    .max(140, "Account holder name is too long"),
  accountNumber: z
    .string()
    .trim()
    .min(5, "Account number is required")
    .max(40, "Account number is too long")
    .regex(/^[A-Za-z0-9\- ]+$/, "Invalid account number format"),
  branch: z
    .string()
    .trim()
    .min(2, "Branch name is required")
    .max(120, "Branch name is too long"),
  qrFileId: z.string().trim().optional().nullable().or(z.literal("")),
  isActive: z.boolean().default(true),
});

export const initiateKhaltiPaymentSchema = z.object({
  shipmentId: z.string().trim().min(1, "Shipment ID is required"),
  idempotencyKey: z
    .string()
    .trim()
    .min(8, "Idempotency key is required")
    .max(128, "Idempotency key is too long"),
  publicToken: z.string().trim().max(2048).optional().or(z.literal("")),
});

export const submitBankTransferFieldsSchema = z.object({
  shipmentId: z.string().trim().min(1, "Shipment ID is required"),
  idempotencyKey: z
    .string()
    .trim()
    .min(8, "Idempotency key is required")
    .max(128, "Idempotency key is too long"),
  bankAccountId: z.string().trim().min(1, "Select a bank account"),
  depositorName: z
    .string()
    .trim()
    .min(2, "Depositor name is required")
    .max(140, "Depositor name is too long"),
  bankReferenceNo: z
    .string()
    .trim()
    .min(3, "Bank voucher / reference number is required")
    .max(100, "Reference number is too long"),
  amountNpr: z.coerce
    .number()
    .positive("Deposit amount must be greater than 0")
    .max(100_000_000, "Deposit amount is too large"),
  depositDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid deposit date (YYYY-MM-DD)"),
  publicToken: z.string().trim().max(2048).optional().or(z.literal("")),
});

export const reviewBankTransferSchema = z
  .object({
    paymentId: z.string().trim().min(1, "Payment ID is required"),
    decision: z.enum(["APPROVE", "REJECT"]),
    reviewNote: z.string().trim().max(400, "Note is too long").optional().or(z.literal("")),
  })
  .superRefine((val, ctx) => {
    if (val.decision === "REJECT" && (!val.reviewNote || val.reviewNote.length < 3)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reviewNote"],
        message: "Provide a rejection reason (at least 3 characters)",
      });
    }
  });

export const recheckPaymentSchema = z.object({
  paymentId: z.string().trim().min(1, "Payment ID is required"),
  publicToken: z.string().trim().max(2048).optional().or(z.literal("")),
});
