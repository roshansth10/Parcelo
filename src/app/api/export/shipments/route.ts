import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import type { PaymentStatus, ShipmentScope, ShipmentStatus } from "@prisma/client";
import { requireTenantAuth } from "@/server/auth/context";
import { AppError } from "@/server/errors";
import { escapeCsvCell } from "@/lib/format";
import { formatDateInTz } from "@/lib/dates";
import { getShipmentExportRows } from "@/server/services/shipments";

export async function GET(request: Request) {
  try {
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    const url = new URL(request.url);
    const sp = url.searchParams;

    const format = sp.get("format") === "xlsx" ? "xlsx" : "csv";
    const statusParam = sp.get("status");
    const statuses = statusParam
      ? (statusParam.split(",").filter(Boolean) as ShipmentStatus[])
      : undefined;

    const rows = await getShipmentExportRows(ctx, {
      q: sp.get("q") || undefined,
      statuses,
      dateFrom: sp.get("dateFrom") || undefined,
      dateTo: sp.get("dateTo") || undefined,
      destination: sp.get("destination") || undefined,
      scope: (sp.get("scope") as ShipmentScope) || undefined,
      branchId: sp.get("branchId") || undefined,
      paymentStatus: (sp.get("paymentStatus") as PaymentStatus) || undefined,
      sort: sp.get("sort") || undefined,
      dir: sp.get("dir") === "asc" ? "asc" : "desc",
    });

    const headers = [
      "Tracking Number",
      "Booking Date",
      "Scope",
      "Type",
      "Service",
      "Sender",
      "Sender Phone",
      "Receiver",
      "Receiver Phone",
      "Origin City",
      "Destination City",
      "Destination Country",
      "Weight (kg)",
      "Currency",
      "Total Amount",
      "Amount Paid",
      "Payment Status",
      "Status",
      "Origin Branch",
      "Current Branch",
    ];

    const dataRows = rows.map((r) => [
      r.trackingNumber,
      formatDateInTz(r.createdAt, ctx.settings.timezone, ctx.settings.dateFormat),
      r.scope,
      r.contentType,
      r.serviceTypeName,
      r.senderName,
      r.senderPhone,
      r.receiverName,
      r.receiverPhone,
      r.originCity,
      r.destinationCity,
      r.destinationCountry,
      r.weight,
      r.currency,
      r.totalAmount,
      r.amountPaid,
      r.paymentStatus,
      r.statusLabel,
      r.originBranchName,
      r.currentBranchName ?? "",
    ]);

    if (format === "xlsx") {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet("Shipments");
      sheet.addRow(headers);
      sheet.getRow(1).font = { bold: true };
      for (const row of dataRows) {
        sheet.addRow(row);
      }
      const buffer = await workbook.xlsx.writeBuffer();
      return new NextResponse(new Uint8Array(buffer as ArrayBuffer), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="shipments-export.xlsx"`,
        },
      });
    }

    const csvLines = [
      headers.map(escapeCsvCell).join(","),
      ...dataRows.map((row) => row.map(escapeCsvCell).join(",")),
    ];
    const csvContent = "\uFEFF" + csvLines.join("\r\n");

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="shipments-export.csv"`,
      },
    });
  } catch (err) {
    if (err instanceof AppError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    console.error("[Export Error]", err);
    return NextResponse.json(
      { error: "Export failed" },
      { status: 500 }
    );
  }
}
