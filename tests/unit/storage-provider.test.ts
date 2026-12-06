import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError } from "@/server/errors";

const blobStore = new Map<string, Buffer>();

vi.mock("@vercel/blob", () => {
  class MockBlobNotFoundError extends Error {
    constructor() {
      super("Blob not found");
      this.name = "BlobNotFoundError";
    }
  }

  return {
    BlobNotFoundError: MockBlobNotFoundError,
    put: vi.fn(async (pathname: string, body: Buffer) => {
      blobStore.set(pathname, Buffer.from(body));
      return {
        url: `https://mock-blob.vercel-storage.com/${pathname}`,
        downloadUrl: `https://mock-blob.vercel-storage.com/${pathname}?download=1`,
        pathname,
        contentType: "application/octet-stream",
        contentDisposition: "inline",
      };
    }),
    get: vi.fn(async (pathname: string) => {
      const buf = blobStore.get(pathname);
      if (!buf) return null;
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(buf));
          controller.close();
        },
      });
      return {
        statusCode: 200 as const,
        stream,
        headers: new Headers(),
        blob: {
          url: `https://mock-blob.vercel-storage.com/${pathname}`,
          downloadUrl: `https://mock-blob.vercel-storage.com/${pathname}?download=1`,
          pathname,
          contentDisposition: "inline",
          cacheControl: "private",
          uploadedAt: new Date(),
          etag: "etag-1",
          contentType: "image/png",
          size: buf.length,
        },
      };
    }),
    head: vi.fn(async (pathname: string) => {
      const buf = blobStore.get(pathname);
      if (!buf) {
        throw new MockBlobNotFoundError();
      }
      return {
        size: buf.length,
        uploadedAt: new Date(),
        pathname,
        contentType: "image/png",
        contentDisposition: "inline",
        url: `https://mock-blob.vercel-storage.com/${pathname}`,
        downloadUrl: `https://mock-blob.vercel-storage.com/${pathname}?download=1`,
        cacheControl: "private",
        etag: "etag-1",
      };
    }),
    del: vi.fn(async (pathname: string) => {
      blobStore.delete(pathname);
    }),
  };
});

import {
  getStorageProvider,
  resolveStorageProviderKind,
} from "@/server/storage";
import { LocalStorageProvider } from "@/server/storage/local";
import { VercelBlobStorageProvider } from "@/server/storage/vercel-blob";

describe("Storage provider selection & VercelBlobStorageProvider", () => {
  beforeEach(() => {
    blobStore.clear();
  });

  it("defaults to local in development/test and vercel-blob in production", () => {
    expect(
      resolveStorageProviderKind({ NODE_ENV: "development" } as NodeJS.ProcessEnv)
    ).toBe("local");
    expect(
      resolveStorageProviderKind({ NODE_ENV: "test" } as NodeJS.ProcessEnv)
    ).toBe("local");
    expect(
      resolveStorageProviderKind({ NODE_ENV: "production" } as NodeJS.ProcessEnv)
    ).toBe("vercel-blob");
  });

  it("honors explicit STORAGE_PROVIDER overrides and rejects invalid values", () => {
    expect(
      resolveStorageProviderKind({
        NODE_ENV: "production",
        STORAGE_PROVIDER: "local",
      } as NodeJS.ProcessEnv)
    ).toBe("local");
    expect(
      resolveStorageProviderKind({
        NODE_ENV: "development",
        STORAGE_PROVIDER: "vercel-blob",
      } as NodeJS.ProcessEnv)
    ).toBe("vercel-blob");
    expect(
      getStorageProvider({
        NODE_ENV: "development",
        STORAGE_PROVIDER: "local",
      } as NodeJS.ProcessEnv)
    ).toBeInstanceOf(LocalStorageProvider);
    expect(
      getStorageProvider({
        NODE_ENV: "production",
      } as NodeJS.ProcessEnv)
    ).toBeInstanceOf(VercelBlobStorageProvider);

    expect(() =>
      resolveStorageProviderKind({
        NODE_ENV: "production",
        STORAGE_PROVIDER: "unknown-provider",
      } as NodeJS.ProcessEnv)
    ).toThrow(/Unsupported STORAGE_PROVIDER/);
  });

  it("saves, reads, checks existence, deletes, and blocks unsafe keys on VercelBlobStorageProvider", async () => {
    const provider = new VercelBlobStorageProvider();
    const key = "company_123/test-doc.png";
    const content = Buffer.from("parcelo-blob-content", "utf8");

    expect(await provider.exists(key)).toBe(false);
    await provider.save(key, content);
    expect(await provider.exists(key)).toBe(true);

    const fetched = await provider.read(key);
    expect(fetched.toString("utf8")).toBe("parcelo-blob-content");

    await provider.delete(key);
    expect(await provider.exists(key)).toBe(false);
    await expect(provider.read(key)).rejects.toBeInstanceOf(NotFoundError);

    await expect(provider.save("../escape.png", content)).rejects.toThrow(
      /Invalid storage key/
    );
  });
});
