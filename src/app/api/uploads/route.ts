import { NextResponse } from "next/server";
import type { FileVisibility } from "@prisma/client";
import { requireTenantAuth } from "@/server/auth/context";
import { AppError } from "@/server/errors";
import { assertSameOrigin } from "@/server/security/origin";
import { checkRateLimit } from "@/server/security/rate-limit";
import { uploadStoredFile } from "@/server/services/files";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const ctx = await requireTenantAuth({ redirectOnFail: false });
    checkRateLimit(`upload:${ctx.userId}`, 30, 60 * 1000);

    const formData = await request.formData();
    const file = formData.get("file");
    const visibilityRaw = formData.get("visibility");
    const imagesOnlyRaw = formData.get("imagesOnly");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "No file provided" },
        { status: 400 }
      );
    }

    const visibility: FileVisibility =
      visibilityRaw === "PUBLIC" ? "PUBLIC" : "PRIVATE";
    if (visibility === "PUBLIC" && !ctx.permissions.has("settings.manage")) {
      return NextResponse.json(
        { error: "Only settings managers can upload public branding assets" },
        { status: 403 }
      );
    }

    const imagesOnly = imagesOnlyRaw === "true" || visibility === "PUBLIC";
    const arrayBuf = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);

    const saved = await uploadStoredFile({
      companyId: ctx.companyId,
      userId: ctx.userId,
      buffer,
      originalName: file.name,
      visibility,
      imagesOnly,
    });

    return NextResponse.json(saved, { status: 201 });
  } catch (err) {
    if (err instanceof AppError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    console.error("[Upload Error]", err);
    return NextResponse.json(
      { error: "Failed to upload file" },
      { status: 500 }
    );
  }
}
