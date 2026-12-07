import type { BankTransferProofStatus } from "@prisma/client";
import { redirect } from "next/navigation";
import { requireTenantAuth } from "@/server/auth/context";
import { listBankVerificationQueue } from "@/server/services/payments";
import { PageHeader } from "@/components/app/page-header";
import { PaymentsQueueClient } from "./payments-queue-client";

export const metadata = {
  title: "Payment Verification Queue",
};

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
  const rawStatus = typeof sp.status === "string" ? sp.status : "SUBMITTED";
  const filterStatus: BankTransferProofStatus | "ALL" =
    rawStatus === "SUBMITTED" ||
    rawStatus === "APPROVED" ||
    rawStatus === "REJECTED"
      ? rawStatus
      : "ALL";

  const items = await listBankVerificationQueue(ctx, filterStatus);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Payment Verification Queue"
        description="Verify Nabil Bank and Global IME Bank transfer slips submitted by customers and booking staff."
      />
      <PaymentsQueueClient
        items={items}
        selectedStatus={filterStatus}
        canVerify={ctx.permissions.has("payment.verify")}
        timezone={ctx.settings.timezone}
        dateFormat={ctx.settings.dateFormat}
      />
    </div>
  );
}
