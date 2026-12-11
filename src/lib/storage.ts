import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { getServerEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";

function getStorageRoot(): string {
  const { UPLOAD_STORAGE_DIR } = getServerEnv();
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), UPLOAD_STORAGE_DIR);
}

function sanitizeSegment(input: string): string {
  return input.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "") || "file";
}

export function resolveSafeStoragePath(relativePath: string): string {
  const root = getStorageRoot();
  const normalized = path.normalize(relativePath).replace(/^(\.\.(\/|\\|$))+/, "");
  const fullPath = path.resolve(/*turbopackIgnore: true*/ root, normalized);
  if (!fullPath.startsWith(root + path.sep) && fullPath !== root) {
    throw new AppError("INVALID_STORAGE_PATH", "Invalid storage path.", 400);
  }
  return fullPath;
}

export async function saveOriginalFile(
  documentId: string,
  extension: string,
  buffer: Buffer
): Promise<string> {
  const safeDocId = sanitizeSegment(documentId);
  const safeExt = extension.startsWith(".")
    ? extension.toLowerCase()
    : `.${extension.toLowerCase()}`;
  const relativePath = path.join(safeDocId, `original${safeExt}`);
  const fullPath = resolveSafeStoragePath(relativePath);

  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, buffer);
  return relativePath;
}

export async function saveEmbeddedAssetFile(
  documentId: string,
  index: number,
  filename: string,
  buffer: Buffer
): Promise<string> {
  const safeDocId = sanitizeSegment(documentId);
  const safeName = sanitizeSegment(path.basename(filename));
  const relativePath = path.join(
    safeDocId,
    "assets",
    `${String(index).padStart(3, "0")}-${safeName}`
  );
  const fullPath = resolveSafeStoragePath(relativePath);

  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, buffer);
  return relativePath;
}

export async function readStoredFile(relativePath: string): Promise<Buffer> {
  const fullPath = resolveSafeStoragePath(relativePath);
  return fs.readFile(fullPath);
}

export async function deleteDocumentStorage(documentId: string): Promise<void> {
  const safeDocId = sanitizeSegment(documentId);
  const docDir = resolveSafeStoragePath(safeDocId);
  await fs.rm(docDir, { recursive: true, force: true });
}
