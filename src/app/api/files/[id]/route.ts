import { NextResponse } from "next/server";
import { getSession } from "@/server/auth/context";
import { AppError } from "@/server/errors";
import { getStoredFileForServe } from "@/server/services/files";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await getSession();
    const file = await getStoredFileForServe(id, ctx);

    return new NextResponse(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        "Content-Type": file.mimeType,
        "Content-Disposition": `inline; filename="${encodeURIComponent(file.originalName)}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (err) {
    if (err instanceof AppError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    console.error("[File Serve Error]", err);
    return NextResponse.json(
      { error: "Unable to serve file" },
      { status: 500 }
    );
  }
}
