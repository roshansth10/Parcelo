import QRCode from "qrcode";
import { requireTenantAuth } from "@/server/auth/context";
import { getShipmentById } from "@/server/services/shipments";
import { formatDateInTz } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { PrintToolbar } from "@/components/print/print-toolbar";

export const metadata = {
  title: "Shipment Receipt",
};

export default async function PrintShipmentReceiptPage(props: {
  params: Promise<{ id: string }>;
}) {
  const ctx = await requireTenantAuth();
  const { id } = await props.params;
  const shipment = await getShipmentById(ctx, id);

  const appUrl = process.env.APP_URL || "http://localhost:3000";
  const trackUrl = `${appUrl}/c/${ctx.company.slug}/track?n=${encodeURIComponent(
    shipment.trackingNumber
  )}`;
  const qrDataUrl = await QRCode.toDataURL(trackUrl, {
    margin: 1,
    width: 120,
  });

  const balance = Math.max(0, shipment.totalAmount - shipment.amountPaid);

  return (
    <div>
      <PrintToolbar title={`Booking Receipt — ${shipment.trackingNumber}`} />
      <div className="mx-auto max-w-3xl p-8 text-[13px] text-slate-900">
        {/* Header */}
        <div
          className="flex items-start justify-between border-b-2 pb-5"
          style={{ borderColor: ctx.settings.brandPrimary }}
        >
          <div className="flex items-center gap-3">
            {ctx.settings.logoFileId ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`/api/files/${ctx.settings.logoFileId}`}
                alt={ctx.company.name}
                className="h-12 w-auto object-contain"
              />
            ) : null}
            <div>
              <h1 className="text-xl font-bold tracking-tight">
                {ctx.company.name}
              </h1>
              {ctx.company.addressLine ? (
                <p className="text-xs text-slate-600">
                  {ctx.company.addressLine}
                  {ctx.company.city ? `, ${ctx.company.city}` : ""}
                </p>
              ) : null}
              <p className="text-xs text-slate-600">
                {[ctx.company.phone, ctx.company.email, ctx.company.taxId]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          </div>

          <div className="text-right">
            <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
              Shipment Receipt
            </p>
            <p className="mt-0.5 font-mono text-lg font-bold">
              {shipment.trackingNumber}
            </p>
            <p className="text-xs text-slate-600">
              Booked:{" "}
              {formatDateInTz(
                shipment.createdAt,
                ctx.settings.timezone,
                ctx.settings.dateFormat
              )}
            </p>
          </div>
        </div>

        {/* Sender & Receiver */}
        <div className="mt-6 grid grid-cols-2 gap-6">
          <div className="rounded border border-slate-200 p-3.5">
            <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Sender
            </p>
            <p className="mt-1 font-semibold">{shipment.senderName}</p>
            <p className="font-mono text-xs">{shipment.senderPhone}</p>
            <p className="mt-1 text-xs text-slate-600">
              {shipment.senderAddress}, {shipment.senderCity},{" "}
              {shipment.senderCountry}
            </p>
          </div>

          <div className="rounded border border-slate-200 p-3.5">
            <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              Receiver
            </p>
            <p className="mt-1 font-semibold">{shipment.receiverName}</p>
            <p className="font-mono text-xs">{shipment.receiverPhone}</p>
            <p className="mt-1 text-xs text-slate-600">
              {shipment.receiverAddress}, {shipment.receiverCity}
              {shipment.receiverPostalCode
                ? ` ${shipment.receiverPostalCode}`
                : ""}
              , {shipment.receiverCountry}
            </p>
          </div>
        </div>

        {/* Shipment Summary */}
        <div className="mt-5 grid grid-cols-4 gap-3 rounded border border-slate-200 bg-slate-50 p-3.5 text-xs">
          <div>
            <p className="text-slate-500">Service</p>
            <p className="font-semibold">{shipment.serviceTypeName}</p>
          </div>
          <div>
            <p className="text-slate-500">Route</p>
            <p className="font-semibold">
              {shipment.originCity} → {shipment.destinationCity}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Weight / Pieces</p>
            <p className="font-mono font-semibold">
              {shipment.weight} {ctx.settings.weightUnit} / {shipment.pieces} pc
            </p>
          </div>
          <div>
            <p className="text-slate-500">Est. Delivery</p>
            <p className="font-semibold">
              {formatDateInTz(
                shipment.estimatedDeliveryDate,
                ctx.settings.timezone,
                ctx.settings.dateFormat
              )}
            </p>
          </div>
        </div>

        {/* Charges Table + QR */}
        <div className="mt-6 grid grid-cols-3 gap-6">
          <div className="col-span-1 flex flex-col items-center justify-center rounded border border-slate-200 p-3 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrDataUrl} alt="Track QR" className="size-28" />
            <p className="mt-1.5 text-[11px] font-medium text-slate-600">
              Scan to track shipment online
            </p>
          </div>

          <div className="col-span-2 space-y-1.5 rounded border border-slate-200 p-4">
            {shipment.charges.map((ch) => (
              <div key={ch.id} className="flex justify-between text-xs">
                <span className="text-slate-600">{ch.label}</span>
                <span className="font-mono">
                  {formatMoney(ch.amount, shipment.currency)}
                </span>
              </div>
            ))}
            {shipment.discount > 0 ? (
              <div className="flex justify-between text-xs text-emerald-700">
                <span>Discount</span>
                <span className="font-mono">
                  -{formatMoney(shipment.discount, shipment.currency)}
                </span>
              </div>
            ) : null}
            <div className="flex justify-between text-xs">
              <span className="text-slate-600">Tax</span>
              <span className="font-mono">
                {formatMoney(shipment.taxAmount, shipment.currency)}
              </span>
            </div>
            <div className="flex justify-between border-t border-slate-300 pt-2 text-sm font-bold">
              <span>Total Amount</span>
              <span className="font-mono">
                {formatMoney(shipment.totalAmount, shipment.currency)}
              </span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-slate-600">
                Amount Paid ({shipment.paymentStatus})
              </span>
              <span className="font-mono">
                {formatMoney(shipment.amountPaid, shipment.currency)}
              </span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-1.5 text-xs font-semibold">
              <span>Balance Due</span>
              <span className="font-mono">
                {formatMoney(balance, shipment.currency)}
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-8 border-t border-slate-200 pt-4 text-center text-xs text-slate-500">
          {ctx.settings.receiptFooter ??
            `Thank you for choosing ${ctx.company.name}.`}
        </div>
      </div>
    </div>
  );
}
