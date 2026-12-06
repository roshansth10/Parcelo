import QRCode from "qrcode";
import { requirePermission } from "@/server/auth/context";
import { getShipmentById } from "@/server/services/shipments";
import { PrintToolbar } from "@/components/print/print-toolbar";
import { BarcodeSvg } from "@/components/print/barcode-svg";

export const metadata = {
  title: "4x6 Shipping Label",
};

export default async function PrintShipmentLabelPage(props: {
  params: Promise<{ id: string }>;
}) {
  const ctx = await requirePermission("shipment.view");
  const { id } = await props.params;
  const shipment = await getShipmentById(ctx, id);

  const appUrl = process.env.APP_URL || "http://localhost:3000";
  const trackUrl = `${appUrl}/c/${ctx.company.slug}/track?n=${encodeURIComponent(
    shipment.trackingNumber
  )}`;
  const qrDataUrl = await QRCode.toDataURL(trackUrl, {
    margin: 1,
    width: 96,
  });

  return (
    <div>
      <PrintToolbar title={`4×6 Label — ${shipment.trackingNumber}`} />
      <div className="mx-auto my-6 w-[384px] border-2 border-slate-900 bg-white p-4 text-slate-900 print:my-0">
        {/* Top carrier & service */}
        <div className="flex items-center justify-between border-b-2 border-slate-900 pb-2">
          <div>
            <p className="text-sm font-black uppercase">{ctx.company.name}</p>
            <p className="text-[11px] font-semibold">
              {shipment.serviceTypeName} · {shipment.scope}
            </p>
          </div>
          <div className="rounded border-2 border-slate-900 px-2 py-0.5 font-mono text-sm font-black">
            {shipment.originBranchCode} → {shipment.destinationCountry}
          </div>
        </div>

        {/* Barcode */}
        <div className="flex justify-center border-b-2 border-slate-900 py-2">
          <BarcodeSvg value={shipment.trackingNumber} height={52} />
        </div>

        {/* Ship To */}
        <div className="border-b-2 border-slate-900 py-3">
          <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
            Deliver To
          </p>
          <p className="mt-0.5 text-base font-bold leading-snug">
            {shipment.receiverName}
          </p>
          <p className="font-mono text-xs font-semibold">
            {shipment.receiverPhone}
          </p>
          <p className="mt-1 text-xs leading-snug">
            {shipment.receiverAddress}
          </p>
          <p className="text-sm font-black uppercase">
            {shipment.receiverCity}
            {shipment.receiverPostalCode
              ? ` ${shipment.receiverPostalCode}`
              : ""}
            , {shipment.receiverCountry}
          </p>
        </div>

        {/* From + Package meta + QR */}
        <div className="grid grid-cols-3 items-center gap-2 pt-2.5 text-[11px]">
          <div className="col-span-2 space-y-1">
            <p className="text-[10px] font-bold text-slate-500 uppercase">
              From: {shipment.senderName}
            </p>
            <p className="text-slate-700">
              {shipment.senderCity}, {shipment.senderCountry} (
              {shipment.senderPhone})
            </p>
            <p className="pt-1 font-mono font-bold">
              WT: {shipment.weight} {ctx.settings.weightUnit} · PCS:{" "}
              {shipment.pieces} · {shipment.paymentStatus}
            </p>
          </div>
          <div className="flex justify-end">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrDataUrl} alt="QR" className="size-20" />
          </div>
        </div>
      </div>
    </div>
  );
}
