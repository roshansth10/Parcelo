import { BlobNotFoundError, del, get, head, put } from "@vercel/blob";
import { NotFoundError } from "@/server/errors";
import type { StorageProvider } from "./types";

function assertSafeBlobKey(key: string): string {
  const trimmed = key.trim();
  if (
    !trimmed ||
    trimmed.includes("..") ||
    trimmed.startsWith("/") ||
    trimmed.includes("\\")
  ) {
    throw new Error("Invalid storage key");
  }
  return trimmed;
}

export class VercelBlobStorageProvider implements StorageProvider {
  private getAccess(): "private" | "public" {
    return process.env.BLOB_ACCESS?.trim().toLowerCase() === "public"
      ? "public"
      : "private";
  }

  private getToken(): string | undefined {
    const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
    return token ? token : undefined;
  }

  async save(key: string, buffer: Buffer): Promise<void> {
    const safeKey = assertSafeBlobKey(key);
    await put(safeKey, buffer, {
      access: this.getAccess(),
      addRandomSuffix: false,
      allowOverwrite: true,
      token: this.getToken(),
    });
  }

  async read(key: string): Promise<Buffer> {
    const safeKey = assertSafeBlobKey(key);
    const result = await get(safeKey, {
      access: this.getAccess(),
      token: this.getToken(),
    });

    if (!result || result.statusCode !== 200 || !result.stream) {
      throw new NotFoundError("Stored file not found in blob storage");
    }

    const arrayBuffer = await new Response(result.stream).arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  async delete(key: string): Promise<void> {
    const safeKey = assertSafeBlobKey(key);
    await del(safeKey, {
      token: this.getToken(),
    });
  }

  async exists(key: string): Promise<boolean> {
    const safeKey = assertSafeBlobKey(key);
    try {
      await head(safeKey, {
        token: this.getToken(),
      });
      return true;
    } catch (err) {
      if (err instanceof BlobNotFoundError) {
        return false;
      }
      throw err;
    }
  }
}
