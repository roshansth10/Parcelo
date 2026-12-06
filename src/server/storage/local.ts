import fs from "node:fs/promises";
import path from "node:path";
import type { StorageProvider } from "./types";

function getBaseDir(): string {
  const dir = process.env.STORAGE_DIR || "./storage/uploads";
  return path.resolve(process.cwd(), dir);
}

export class LocalStorageProvider implements StorageProvider {
  private resolveSafePath(key: string): string {
    if (!key || key.includes("..") || path.isAbsolute(key)) {
      throw new Error("Invalid storage key");
    }
    const base = getBaseDir();
    const resolved = path.resolve(base, key);
    if (!resolved.startsWith(base + path.sep) && resolved !== base) {
      throw new Error("Storage path traversal denied");
    }
    return resolved;
  }

  async save(key: string, buffer: Buffer): Promise<void> {
    const filePath = this.resolveSafePath(key);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, buffer);
  }

  async read(key: string): Promise<Buffer> {
    const filePath = this.resolveSafePath(key);
    return fs.readFile(filePath);
  }

  async delete(key: string): Promise<void> {
    const filePath = this.resolveSafePath(key);
    await fs.rm(filePath, { force: true });
  }

  async exists(key: string): Promise<boolean> {
    const filePath = this.resolveSafePath(key);
    try {
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  }
}

export const storageProvider: StorageProvider = new LocalStorageProvider();
