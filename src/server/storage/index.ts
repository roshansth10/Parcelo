import { LocalStorageProvider } from "./local";
import { VercelBlobStorageProvider } from "./vercel-blob";
import type { StorageProvider } from "./types";

export type StorageProviderKind = "local" | "vercel-blob";

export function resolveStorageProviderKind(
  env: NodeJS.ProcessEnv = process.env
): StorageProviderKind {
  const configured = env.STORAGE_PROVIDER?.trim().toLowerCase();

  if (configured === "local") {
    return "local";
  }
  if (configured === "vercel-blob" || configured === "blob") {
    return "vercel-blob";
  }
  if (configured) {
    throw new Error(
      `Unsupported STORAGE_PROVIDER "${env.STORAGE_PROVIDER}". Expected "local" or "vercel-blob".`
    );
  }

  return env.NODE_ENV === "production" ? "vercel-blob" : "local";
}

const localInstance = new LocalStorageProvider();
const vercelBlobInstance = new VercelBlobStorageProvider();

export function getStorageProvider(
  env: NodeJS.ProcessEnv = process.env
): StorageProvider {
  const kind = resolveStorageProviderKind(env);
  return kind === "vercel-blob" ? vercelBlobInstance : localInstance;
}
