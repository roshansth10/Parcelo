import { requirePermission } from "@/server/auth/context";
import { getManifestById } from "@/server/services/dispatch";
import { formatDateTimeInTz } from "@/lib/dates";
import { PrintToolbar } from "@/components/print/print-toolbar";

export const metadata = {
  title: "Dispatch Manifest",
};

export default async function PrintManifestPage(props: {
  params: Promise<{ id: string }>;
}) {
  const ctx = await requirePermission("dispatch.view");
  const { id } = await props.params;
  const manifest = await getManifestById(ctx, id);

  const totalWeight = manifest.items.reduce((s, i) => s + i.weight, 0);
  const totalPieces = manifest.items.reduce((s, i) => s + i.pieces, 0);

  return (
    <div>
      <PrintToolbar title={`Dispatch Manifest — ${manifest.manifestNumber}`} />
      <div className="mx-auto max-w-4xl p-8 text-[12px] text-slate-900">
        <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
          <div>
            <h1 className="text-xl font-bold">{ctx.company.name}</h1>
            <p className="text-xs text-slate-600">
              {manifest.type === "BRANCH_TRANSFER"
                ? "Inter-Branch Transfer Manifest"
                : "Courier Partner Handover Manifest"}
            </p>
          </div>
          <div className="text-right">
            <p className="font-mono text-lg font-bold">
              {manifest.manifestNumber}
            </p>
            <p className="text-xs text-slate-600">Status: {manifest.status}</p>
            <p className="text-xs text-slate-600">
              Created:{" "}
              {formatDateTimeInTz(
                manifest.createdAt,
                ctx.settings.timezone,
                ctx.settings.dateFormat
              )}
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-4 rounded border border-slate-300 bg-slate-50 p-3">
          <div>
            <p className="text-[10px] font-bold text-slate-500 uppercase">
              Origin Branch
            </p>
            <p className="font-semibold">
              {manifest.originBranchName} ({manifest.originBranchCity})
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-500 uppercase">
              {manifest.type === "BRANCH_TRANSFER"
                ? "Destination Branch"
                : "Courier Partner"}
            </p>
            <p className="font-semibold">
              {manifest.destinationBranchName ??
                manifest.courierPartnerName ??
                "—"}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-500 uppercase">
              Vehicle / Driver
            </p>
            <p className="font-semibold">
              {[manifest.vehicleNumber, manifest.driverName, manifest.driverPhone]
                .filter(Boolean)
                .join(" · ") || "—"}
            </p>
          </div>
        </div>

        <table className="mt-5 w-full border-collapse border border-slate-300 text-left">
          <thead>
            <tr className="bg-slate-100">
              <th className="border border-slate-300 px-2.5 py-1.5">#</th>
              <th className="border border-slate-300 px-2.5 py-1.5">
                Tracking #
              </th>
              <th className="border border-slate-300 px-2.5 py-1.5">
                Receiver
              </th>
              <th className="border border-slate-300 px-2.5 py-1.5">
                Destination
              </th>
              <th className="border border-slate-300 px-2.5 py-1.5 text-right">
                Pcs
              </th>
              <th className="border border-slate-300 px-2.5 py-1.5 text-right">
                Weight
              </th>
              <th className="border border-slate-300 px-2.5 py-1.5">
                AWB / Check
              </th>
            </tr>
          </thead>
          <tbody>
            {manifest.items.map((item, idx) => (
              <tr key={item.id}>
                <td className="border border-slate-300 px-2.5 py-1.5 font-mono">
                  {idx + 1}
                </td>
                <td className="border border-slate-300 px-2.5 py-1.5 font-mono font-semibold">
                  {item.trackingNumber}
                </td>
                <td className="border border-slate-300 px-2.5 py-1.5">
                  {item.receiverName}
                </td>
                <td className="border border-slate-300 px-2.5 py-1.5">
                  {item.destinationCity}, {item.destinationCountry}
                </td>
                <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono">
                  {item.pieces}
                </td>
                <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono">
                  {item.weight} {ctx.settings.weightUnit}
                </td>
                <td className="border border-slate-300 px-2.5 py-1.5 font-mono">
                  {item.awbNumber ?? "☐"}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-slate-50 font-bold">
              <td
                colSpan={4}
                className="border border-slate-300 px-2.5 py-1.5 text-right"
              >
                Totals ({manifest.items.length} shipments)
              </td>
              <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono">
                {totalPieces}
              </td>
              <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono">
                {totalWeight.toFixed(2)} {ctx.settings.weightUnit}
              </td>
              <td className="border border-slate-300 px-2.5 py-1.5" />
            </tr>
          </tfoot>
        </table>

        <div className="mt-12 grid grid-cols-2 gap-12 pt-8">
          <div className="border-t border-slate-400 pt-2">
            <p className="font-semibold">Dispatched / Handed Over By</p>
            <p className="mt-1 text-xs text-slate-500">
              Name, Signature & Timestamp
            </p>
          </div>
          <div className="border-t border-slate-400 pt-2">
            <p className="font-semibold">Received By (Driver / Hub / Partner)</p>
            <p className="mt-1 text-xs text-slate-500">
              Name, Signature & Timestamp
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
