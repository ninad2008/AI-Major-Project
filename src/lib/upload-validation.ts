export type DocumentFormat = "PDF" | "DOCX" | "PPTX" | "IMAGE";

export const MAX_UPLOAD_SIZE_MB = 20;
export const MAX_UPLOAD_SIZE_BYTES = MAX_UPLOAD_SIZE_MB * 1024 * 1024;

export interface SupportedFileSpec {
  format: DocumentFormat;
  extension: string;
  mimeTypes: string[];
  label: string;
}

export const SUPPORTED_FILE_SPECS: SupportedFileSpec[] = [
  {
    format: "PDF",
    extension: ".pdf",
    mimeTypes: ["application/pdf"],
    label: "PDF",
  },
  {
    format: "DOCX",
    extension: ".docx",
    mimeTypes: [
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/octet-stream",
    ],
    label: "DOCX",
  },
  {
    format: "PPTX",
    extension: ".pptx",
    mimeTypes: [
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "application/octet-stream",
    ],
    label: "PPTX",
  },
  {
    format: "IMAGE",
    extension: ".png",
    mimeTypes: ["image/png"],
    label: "PNG",
  },
  {
    format: "IMAGE",
    extension: ".jpg",
    mimeTypes: ["image/jpeg", "image/jpg"],
    label: "JPG",
  },
  {
    format: "IMAGE",
    extension: ".jpeg",
    mimeTypes: ["image/jpeg", "image/jpg"],
    label: "JPG",
  },
  {
    format: "IMAGE",
    extension: ".webp",
    mimeTypes: ["image/webp"],
    label: "WEBP",
  },
];

export const FILE_INPUT_ACCEPT = [
  ".pdf",
  ".docx",
  ".pptx",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "image/png",
  "image/jpeg",
  "image/webp",
].join(",");

export type FileValidationResult =
  | {
      ok: true;
      format: DocumentFormat;
      extension: string;
      normalizedMime: string;
    }
  | {
      ok: false;
      error: string;
    };

export function getFileExtension(filename: string): string {
  const trimmed = filename.trim();
  const lastDot = trimmed.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === trimmed.length - 1) {
    return "";
  }
  return trimmed.slice(lastDot).toLowerCase();
}

export function normalizeMimeForExtension(extension: string, fallbackMime?: string): string {
  switch (extension) {
    case ".pdf":
      return "application/pdf";
    case ".docx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    case ".pptx":
      return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    default:
      return fallbackMime || "application/octet-stream";
  }
}

export function validateFileMetadata(
  file: { name: string; size: number; type?: string },
  maxSizeBytes = MAX_UPLOAD_SIZE_BYTES
): FileValidationResult {
  if (!file.name || file.name.trim().length === 0) {
    return { ok: false, error: "File name is missing." };
  }

  if (file.size <= 0) {
    return { ok: false, error: `"${file.name}" is empty (0 bytes).` };
  }

  if (file.size > maxSizeBytes) {
    const limitMb = Math.round((maxSizeBytes / (1024 * 1024)) * 10) / 10;
    return {
      ok: false,
      error: `"${file.name}" exceeds the ${limitMb} MB limit (${formatFileSize(file.size)}).`,
    };
  }

  const extension = getFileExtension(file.name);
  const spec = SUPPORTED_FILE_SPECS.find((item) => item.extension === extension);

  if (!spec) {
    return {
      ok: false,
      error: `"${file.name}" has an unsupported format. Supported types: PDF, DOCX, PPTX, PNG, JPG, WEBP.`,
    };
  }

  const declaredMime = (file.type || "").toLowerCase().trim();
  if (
    declaredMime &&
    declaredMime !== "application/octet-stream" &&
    !spec.mimeTypes.includes(declaredMime)
  ) {
    return {
      ok: false,
      error: `"${file.name}" MIME type (${declaredMime}) does not match ${spec.label}.`,
    };
  }

  return {
    ok: true,
    format: spec.format,
    extension: spec.extension,
    normalizedMime: normalizeMimeForExtension(spec.extension, declaredMime),
  };
}

export function verifyMagicBytes(
  buffer: Uint8Array,
  expectedFormat: DocumentFormat,
  extension: string
): { ok: true } | { ok: false; error: string } {
  if (buffer.length < 4) {
    return { ok: false, error: "File is too small to be a valid document or image." };
  }

  const startsWith = (bytes: number[]) =>
    bytes.every((byte, idx) => buffer.length > idx && buffer[idx] === byte);

  if (expectedFormat === "PDF") {
    // Allow optional leading whitespace / BOM before %PDF-
    const head = Buffer.from(buffer.subarray(0, 1024)).toString("latin1");
    if (!head.includes("%PDF-")) {
      return { ok: false, error: "File does not have a valid PDF signature (%PDF-)." };
    }
    return { ok: true };
  }

  if (expectedFormat === "DOCX" || expectedFormat === "PPTX") {
    // OOXML files are ZIP archives starting with PK\x03\x04
    if (!startsWith([0x50, 0x4b, 0x03, 0x04])) {
      return {
        ok: false,
        error: `File is not a valid ${expectedFormat} archive (missing ZIP header).`,
      };
    }
    return { ok: true };
  }

  // Image formats
  if (extension === ".png") {
    if (!startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
      return { ok: false, error: "File does not have a valid PNG signature." };
    }
    return { ok: true };
  }

  if (extension === ".jpg" || extension === ".jpeg") {
    if (!startsWith([0xff, 0xd8, 0xff])) {
      return { ok: false, error: "File does not have a valid JPEG signature." };
    }
    return { ok: true };
  }

  if (extension === ".webp") {
    const riff = Buffer.from(buffer.subarray(0, 4)).toString("ascii");
    const webp = Buffer.from(buffer.subarray(8, 12)).toString("ascii");
    if (riff !== "RIFF" || webp !== "WEBP") {
      return { ok: false, error: "File does not have a valid WEBP signature." };
    }
    return { ok: true };
  }

  return { ok: false, error: "Unsupported image signature." };
}

export function deriveDefaultTitle(filename: string): string {
  const ext = getFileExtension(filename);
  const stem = ext ? filename.slice(0, -ext.length) : filename;
  const cleaned = stem.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return cleaned || "Untitled Document";
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}
