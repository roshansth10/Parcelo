import Link from "next/link";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { getSession } from "@/server/auth/context";
import { getPaymentResultByTransactionUuid } from "@/server/services/payments";
import { buildBrandCssVariables } from "@/lib/brand-style";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PaymentResultClient } from "./payment-result-client";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Payment Status & Receipt",
};

const SPECIAL_MESSAGES: Record<string, { title: string; body: string }> = {
  invalid: {
    title: "Invalid Payment Callback",
    body: "The payment callback did not include a valid transaction identifier.",
  },
  "not-found": {
    title: "Payment Session Not Found",
    body: "We could not locate a matching payment record for this reference.",
  },
  error: {
    title: "Payment Verification Temporarily Unavailable",
    body: "We received your return from the payment gateway, but could not verify the status immediately. Please reopen your payment link or contact support.",
  },
};

export default async function PaymentResultPage(props: {
  params: Promise<{ transactionUuid: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { transactionUuid } = await props.params;
  const sp = await props.searchParams;
  const publicToken = typeof sp.token === "string" ? sp.token : undefined;

  if (SPECIAL_MESSAGES[transactionUuid]) {
    const info = SPECIAL_MESSAGES[transactionUuid];
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-lg items-center px-4 py-12">
        <Card className="w-full shadow-xs">
          <CardContent className="space-y-4 p-6">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 size-5 shrink-0 text-amber-600" />
              <div className="space-y-1">
                <h1 className="text-base font-semibold">{info.title}</h1>
                <p className="text-xs text-muted-foreground">{info.body}</p>
              </div>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href="/">
                <ArrowLeft className="mr-1.5 size-3.5" />
                Back to Home
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  let data = null;
  try {
    data = await getPaymentResultByTransactionUuid(transactionUuid);
  } catch {
    data = null;
  }

  if (!data) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-lg items-center px-4 py-12">
        <Card className="w-full shadow-xs">
          <CardContent className="space-y-4 p-6">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 size-5 shrink-0 text-destructive" />
              <div className="space-y-1">
                <h1 className="text-base font-semibold">
                  Payment Record Not Found
                </h1>
                <p className="text-xs text-muted-foreground">
                  Check your payment link or tracking number and try again.
                </p>
              </div>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href="/">
                <ArrowLeft className="mr-1.5 size-3.5" />
                Return Home
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const session = await getSession();
  const isTenantStaff =
    session !== null &&
    session.companyId === undefined
      ? false
      : Boolean(session?.company?.slug === data.companySlug && session.role !== "CUSTOMER");

  const brandCss = buildBrandCssVariables(
    data.brandPrimary,
    data.brandSecondary
  );

  return (
    <div className="min-h-screen bg-background py-8 sm:py-12">
      <style dangerouslySetInnerHTML={{ __html: brandCss }} />
      <PaymentResultClient
        data={data}
        publicToken={publicToken}
        isTenantStaff={isTenantStaff}
      />
    </div>
  );
}
