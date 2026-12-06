import crypto from "node:crypto";
import type { FileVisibility } from "@prisma/client";
import type { AuthContext } from "@/server/auth/context";
import { prisma } from "@/server/db";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import {
  sanitizeFilename,
  validateUploadedBuffer,
  type AllowedMimeType,
} from "@/server/security/file-validate";
import { getStorageProvider } from "@/server/storage";

const EXT_MAP: Record<AllowedMimeType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export async function uploadStoredFile(params: {
  companyId: string;
  userId: string;
  buffer: Buffer;
  originalName: string;
  visibility?: FileVisibility;
  imagesOnly?: boolean;
}) {
  const mimeType = validateUploadedBuffer(params.buffer, {
    imagesOnly: params.imagesOnly,
  });
  const ext = EXT_MAP[mimeType];
  const storageKey = `${params.companyId}/${crypto.randomUUID()}.${ext}`;
  const cleanName = sanitizeFilename(params.originalName);

  const storage = getStorageProvider();
  await storage.save(storageKey, params.buffer);

  const file = await prisma.storedFile.create({
    data: {
      companyId: params.companyId,
      storageKey,
      originalName: cleanName,
      mimeType,
      size: params.buffer.length,
      visibility: params.visibility ?? "PRIVATE",
      uploadedById: params.userId,
    },
  });

  return {
    id: file.id,
    originalName: file.originalName,
    mimeType: file.mimeType,
    size: file.size,
  };
}

export async function getStoredFileForServe(
  fileId: string,
  ctx: AuthContext | null
) {
  const file = await prisma.storedFile.findUnique({
    where: { id: fileId },
  });
  if (!file) throw new NotFoundError("File not found");

  if (file.visibility === "PRIVATE") {
    if (!ctx || !ctx.companyId || ctx.companyId !== file.companyId) {
      throw new ForbiddenError("You do not have access to this file");
    }

    if (ctx.role === "CUSTOMER") {
      if (!ctx.customerId) throw new ForbiddenError("Access denied");
      const doc = await prisma.shipmentDocument.findFirst({
        where: {
          fileId: file.id,
          companyId: ctx.companyId,
          shipment: {
            OR: [
              { senderCustomerId: ctx.customerId },
              { receiverCustomerId: ctx.customerId },
            ],
          },
        },
      });
      if (!doc) {
        throw new ForbiddenError("Customers can only view files for their own shipments");
      }
    }
  }

  const storage = getStorageProvider();
  const buffer = await storage.read(file.storageKey);
  return {
    buffer,
    mimeType: file.mimeType,
    originalName: file.originalName,
  };
}
