import { MAX_UPLOAD_BYTES } from "@/lib/constants";
import { ValidationError } from "@/server/errors";

export type AllowedMimeType =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "application/pdf";

export function detectMimeTypeByMagicBytes(buf: Buffer): AllowedMimeType | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }

  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  // PDF: %PDF-
  if (buf.subarray(0, 5).toString("ascii") === "%PDF-") {
    return "application/pdf";
  }

  return null;
}

export function validateUploadedBuffer(
  buf: Buffer,
  options?: { imagesOnly?: boolean }
): AllowedMimeType {
  if (buf.length === 0) {
    throw new ValidationError("Uploaded file is empty");
  }
  if (buf.length > MAX_UPLOAD_BYTES) {
    throw new ValidationError("File exceeds maximum allowed size of 10 MB");
  }

  const detected = detectMimeTypeByMagicBytes(buf);
  if (!detected) {
    throw new ValidationError(
      "Unsupported file format. Only JPEG, PNG, WEBP, and PDF files are allowed."
    );
  }
  if (options?.imagesOnly && detected === "application/pdf") {
    throw new ValidationError("Only JPEG, PNG, or WEBP images are allowed here.");
  }
  return detected;
}

export function sanitizeFilename(name: string): string {
  const base = name.replace(/[/\\]/g, "").trim();
  return (base || "file").slice(0, 120);
}
