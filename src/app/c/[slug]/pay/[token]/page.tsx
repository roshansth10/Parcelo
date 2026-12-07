import Link from "next/link";
import { AlertCircle, ArrowLeft, Search } from "lucide-react";
import { AppError } from "@/server/errors";
import { getPublicPaymentCheckoutContext } from "@/server/services/payments";
import { PaymentCheckoutPanel } from "@/components/payments/payment-checkout-panel";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Pay Shipment Charge",
};

export default async function PublicShipmentPayPage(props: {
  params: Promise<{ slug: string; token: string }>;
}) {
  const { slug, token } = await props.params;

  let options = null;
  let errorMessage: string | null = null;

  try {
    options = await getPublicPaymentCheckoutContext(slug, token);
  } catch (err) {
    if (err instanceof AppError) {
      errorMessage = err.message;
    } else {
      errorMessage = "Unable to open this payment link. Please contact the courier office.";
    }
  }

  if (!options || errorMessage) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <Card className="border-destructive/30 shadow-xs">
          <CardContent className="space-y-4 p-6">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 size-5 shrink-0 text-destructive" />
              <div className="space-y-1">
                <h1 className="text-base font-semibold text-foreground">
                  Payment Link Unavailable
                </h1>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {errorMessage}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button asChild size="sm" variant="outline">
                <Link href={`/c/${slug}`}>
                  <ArrowLeft className="mr-1.5 size-3.5" />
                  Portal Home
                </Link>
              </Button>
              <Button asChild size="sm">
                <Link href={`/c/${slug}/track`}>
                  <Search className="mr-1.5 size-3.5" />
                  Track a Parcel
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 py-8 sm:py-12">
      <PaymentCheckoutPanel
        initialOptions={options}
        shipmentId={options.shipmentId}
        publicToken={token}
      />
    </div>
  );
}
