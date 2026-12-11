import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import { getServerEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import type { OutputFileNode } from "@/lib/automation/types";

export function getOutputsRoot(): string {
  const { OUTPUTS_STORAGE_DIR } = getServerEnv();
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), OUTPUTS_STORAGE_DIR);
}

export function sanitizeFolderSegment(raw: string, fallback = "General-Studies"): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "")
    .slice(0, 64);
  return cleaned || fallback;
}

export function resolveSafeOutputPath(relativePath: string): string {
  const root = getOutputsRoot();
  const normalized = path
    .normalize(relativePath.replace(/\\/g, "/"))
    .replace(/^(\.\.(\/|\\|$))+/, "")
    .replace(/^\/+/, "");
  const fullPath = path.resolve(/*turbopackIgnore: true*/ root, normalized);
  if (!fullPath.startsWith(root + path.sep) && fullPath !== root) {
    throw new AppError("INVALID_OUTPUT_PATH", "Invalid output file path.", 400);
  }
  return fullPath;
}

async function readDirRecursive(dirPath: string, root: string): Promise<OutputFileNode[]> {
  let entries;
  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true });
  } catch {
    return [];
  }

  const nodes: OutputFileNode[] = [];

  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dirPath, entry.name);
    const rel = path.relative(root, full).split(path.sep).join("/");

    if (entry.isDirectory()) {
      const children = await readDirRecursive(full, root);
      const stat = await fs.stat(full).catch(() => null);
      nodes.push({
        name: entry.name,
        relativePath: rel,
        kind: "directory",
        updatedAt: stat?.mtime.toISOString(),
        children,
      });
    } else if (entry.isFile()) {
      const stat = await fs.stat(full).catch(() => null);
      nodes.push({
        name: entry.name,
        relativePath: rel,
        kind: "file",
        sizeBytes: stat?.size ?? 0,
        updatedAt: stat?.mtime.toISOString(),
        extension: path.extname(entry.name).toLowerCase(),
      });
    }
  }

  // Sort: top-level master spreadsheets first, then directories, then files alphabetically
  nodes.sort((a, b) => {
    const aIsMaster = a.kind === "file" && a.name.startsWith("master-index.");
    const bIsMaster = b.kind === "file" && b.name.startsWith("master-index.");
    if (aIsMaster !== bIsMaster) return aIsMaster ? -1 : 1;
    if (a.kind !== b.kind) return a.kind === "directory" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return nodes;
}

export async function listOutputFileTree(): Promise<{
  nodes: OutputFileNode[];
  totalFiles: number;
  totalBytes: number;
  hasMasterCsv: boolean;
  hasMasterXlsx: boolean;
}> {
  const root = getOutputsRoot();
  const nodes = await readDirRecursive(root, root);

  let totalFiles = 0;
  let totalBytes = 0;

  const walk = (list: OutputFileNode[]) => {
    for (const node of list) {
      if (node.kind === "file") {
        totalFiles += 1;
        totalBytes += node.sizeBytes ?? 0;
      } else if (node.children) {
        walk(node.children);
      }
    }
  };
  walk(nodes);

  const hasMasterCsv = nodes.some(
    (n) => n.kind === "file" && n.relativePath === "master-index.csv"
  );
  const hasMasterXlsx = nodes.some(
    (n) => n.kind === "file" && n.relativePath === "master-index.xlsx"
  );

  return { nodes, totalFiles, totalBytes, hasMasterCsv, hasMasterXlsx };
}

async function addDirectoryToZip(zip: JSZip, dirPath: string, zipBase: string): Promise<number> {
  let count = 0;
  let entries;
  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true });
  } catch {
    return 0;
  }

  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dirPath, entry.name);
    const zipPath = zipBase ? `${zipBase}/${entry.name}` : entry.name;

    if (entry.isDirectory()) {
      count += await addDirectoryToZip(zip, full, zipPath);
    } else if (entry.isFile()) {
      const content = await fs.readFile(full);
      zip.file(zipPath, content);
      count += 1;
    }
  }

  return count;
}

export async function buildOutputsZipBuffer(relativeDir?: string): Promise<{
  buffer: Buffer;
  fileCount: number;
  downloadName: string;
}> {
  const targetDir = relativeDir ? resolveSafeOutputPath(relativeDir) : getOutputsRoot();
  const zip = new JSZip();
  const fileCount = await addDirectoryToZip(zip, targetDir, "");

  if (fileCount === 0) {
    throw new AppError(
      "NO_OUTPUT_FILES",
      "No generated output files exist yet. Process a document or run automation first.",
      404
    );
  }

  const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  const slug = relativeDir ? sanitizeFolderSegment(relativeDir, "outputs") : "studylens-outputs";
  return {
    buffer,
    fileCount,
    downloadName: `${slug}.zip`,
  };
}
