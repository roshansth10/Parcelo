import type {
  BankTransferProofStatus,
  GatewayPaymentMethod,
  GatewayPaymentStatus,
} from "@prisma/client";
import { redirect } from "next/navigation";
import { requireTenantAuth } from "@/server/auth/context";
import {
  listBankVerificationQueue,
  listGatewayPaymentsForAdmin,
} from "@/server/services/payments";
import { PageHeader } from "@/components/app/page-header";
import { PaymentsQueueClient } from "./payments-queue-client";

export const metadata = {
  title: "Payments & Gateway Transactions",
};

const VALID_GATEWAY_STATUSES = new Set<GatewayPaymentStatus>([
  "PENDING",
  "AWAITING_VERIFICATION",
  "PAID",
  "FAILED",
  "CANCELLED",
  "EXPIRED",
  "REFUNDED",
  "REVIEW",
]);

export default async function PaymentsVerificationPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await requireTenantAuth();
  if (
    !ctx.permissions.has("payment.verify") &&
    !ctx.permissions.has("finance.view")
  ) {
    redirect("/dashboard");
  }

  const sp = await props.searchParams;
  const activeTab =
    sp.tab === "bank-queue" || sp.queueStatus ? "bank-queue" : "transactions";

  const rawStatus =
    typeof sp.status === "string" ? sp.status : "SUBMITTED";
  const bankFilterStatus: BankTransferProofStatus | "ALL" =
    rawStatus === "SUBMITTED" ||
    rawStatus === "APPROVED" ||
    rawStatus === "REJECTED"
      ? rawStatus
      : "ALL";

  const rawTxStatus = typeof sp.txStatus === "string" ? sp.txStatus : "ALL";
  const txFilterStatus: GatewayPaymentStatus | "ALL" =
    VALID_GATEWAY_STATUSES.has(rawTxStatus as GatewayPaymentStatus)
      ? (rawTxStatus as GatewayPaymentStatus)
      : "ALL";

  const rawMethod = typeof sp.method === "string" ? sp.method : "ALL";
  const filterMethod: GatewayPaymentMethod | "ALL" =
    rawMethod === "KHALTI" || rawMethod === "BANK_TRANSFER"
      ? rawMethod
      : "ALL";

  const q = typeof sp.q === "string" ? sp.q : "";
  const dateFrom = typeof sp.dateFrom === "string" ? sp.dateFrom : "";
  const dateTo = typeof sp.dateTo === "string" ? sp.dateTo : "";

  const [transactions, bankQueueItems] = await Promise.all([
    listGatewayPaymentsForAdmin(ctx, {
      status: txFilterStatus,
      method: filterMethod,
      q,
      dateFrom,
      dateTo,
    }),
    listBankVerificationQueue(ctx, bankFilterStatus),
  ]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Payments & Verification"
        description="Monitor Khalti ePayment transactions, re-check pending lookups, and verify Nabil / Global IME Bank deposit slips."
      />
      <PaymentsQueueClient
        activeTab={activeTab}
        transactions={transactions}
        selectedTxStatus={txFilterStatus}
        selectedMethod={filterMethod}
        searchQuery={q}
        dateFrom={dateFrom}
        dateTo={dateTo}
        items={bankQueueItems}
        selectedStatus={bankFilterStatus}
        canVerify={ctx.permissions.has("payment.verify")}
        timezone={ctx.settings.timezone}
        dateFormat={ctx.settings.dateFormat}
      />
    </div>
  );
}
