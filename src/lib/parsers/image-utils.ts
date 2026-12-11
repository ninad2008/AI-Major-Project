import path from "node:path";

export interface ImageInspection {
  mimeType: string;
  width?: number;
  height?: number;
  exifOrientation?: number;
  rotationDegrees: number;
  isCorrupted?: boolean;
  corruptionReason?: string;
}

function exifOrientationToDegrees(orientation?: number): number {
  switch (orientation) {
    case 3:
    case 4:
      return 180;
    case 5:
    case 6:
      return 90;
    case 7:
    case 8:
      return 270;
    default:
      return 0;
  }
}

/**
 * Reads EXIF Orientation tag (0x0112) from a JPEG APP1 segment (little-endian II or big-endian MM).
 */
export function readJpegExifOrientation(buffer: Buffer): number | undefined {
  if (buffer.length < 14 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    return undefined;
  }

  let offset = 2;
  while (offset + 4 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < buffer.length && buffer[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= buffer.length) break;

    const marker = buffer[offset];
    offset += 1;

    if (
      marker === 0xd8 ||
      marker === 0xd9 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7)
    ) {
      continue;
    }
    if (offset + 2 > buffer.length) break;
    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2) break;

    // APP1 marker (0xE1) with "Exif\0\0" header
    if (marker === 0xe1 && offset + 14 < buffer.length) {
      const exifHeader = buffer.subarray(offset + 2, offset + 8).toString("ascii");
      if (exifHeader === "Exif\0\0") {
        const tiffStart = offset + 8;
        if (tiffStart + 8 > buffer.length) return undefined;
        const endian = buffer.subarray(tiffStart, tiffStart + 2).toString("ascii");
        const littleEndian = endian === "II";
        if (!littleEndian && endian !== "MM") return undefined;

        const readU16 = (pos: number) =>
          littleEndian ? buffer.readUInt16LE(pos) : buffer.readUInt16BE(pos);
        const readU32 = (pos: number) =>
          littleEndian ? buffer.readUInt32LE(pos) : buffer.readUInt32BE(pos);

        const ifdOffset = readU32(tiffStart + 4);
        const ifdStart = tiffStart + ifdOffset;
        if (ifdStart + 2 > buffer.length) return undefined;

        const entryCount = readU16(ifdStart);
        for (let i = 0; i < entryCount; i += 1) {
          const entryPos = ifdStart + 2 + i * 12;
          if (entryPos + 12 > buffer.length) break;
          const tag = readU16(entryPos);
          if (tag === 0x0112) {
            return readU16(entryPos + 8);
          }
        }
      }
    }

    offset += segmentLength;
  }

  return undefined;
}

export function guessImageMimeFromFilename(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  switch (ext) {
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".gif":
      return "image/gif";
    case ".bmp":
      return "image/bmp";
    case ".svg":
      return "image/svg+xml";
    default:
      return "application/octet-stream";
  }
}

function readPngDimensions(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.length < 24) return null;
  if (buffer[0] !== 0x89 || buffer[1] !== 0x50 || buffer[2] !== 0x4e || buffer[3] !== 0x47) {
    return null;
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width > 0 && height > 0) {
    return { width, height };
  }
  return null;
}

function readJpegDimensions(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    return null;
  }

  let offset = 2;
  while (offset + 4 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }

    // Skip padding 0xFF bytes
    while (offset < buffer.length && buffer[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= buffer.length) break;

    const marker = buffer[offset];
    offset += 1;

    // Standalone markers without length
    if (
      marker === 0xd8 ||
      marker === 0xd9 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7)
    ) {
      continue;
    }

    if (offset + 2 > buffer.length) break;
    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2) break;

    // SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);

    if (isSof && offset + 7 < buffer.length) {
      const height = buffer.readUInt16BE(offset + 3);
      const width = buffer.readUInt16BE(offset + 5);
      if (width > 0 && height > 0) {
        return { width, height };
      }
      return null;
    }

    offset += segmentLength;
  }

  return null;
}

function readWebpDimensions(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.length < 30) return null;
  if (
    buffer.subarray(0, 4).toString("ascii") !== "RIFF" ||
    buffer.subarray(8, 12).toString("ascii") !== "WEBP"
  ) {
    return null;
  }

  const chunkHeader = buffer.subarray(12, 16).toString("ascii");

  if (chunkHeader === "VP8X" && buffer.length >= 30) {
    const width = 1 + buffer.readUIntLE(24, 3);
    const height = 1 + buffer.readUIntLE(27, 3);
    return { width, height };
  }

  if (chunkHeader === "VP8 " && buffer.length >= 30) {
    const width = buffer.readUInt16LE(26) & 0x3fff;
    const height = buffer.readUInt16LE(28) & 0x3fff;
    return { width, height };
  }

  if (chunkHeader === "VP8L" && buffer.length >= 25) {
    const b0 = buffer[21];
    const b1 = buffer[22];
    const b2 = buffer[23];
    const b3 = buffer[24];
    const width = 1 + (((b1 & 0x3f) << 8) | b0);
    const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
    return { width, height };
  }

  return null;
}

function readGifDimensions(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.length < 10) return null;
  const header = buffer.subarray(0, 6).toString("ascii");
  if (header !== "GIF87a" && header !== "GIF89a") return null;
  return {
    width: buffer.readUInt16LE(6),
    height: buffer.readUInt16LE(8),
  };
}

export function inspectImageBuffer(buffer: Buffer, filename = ""): ImageInspection {
  const png = readPngDimensions(buffer);
  if (png) {
    // Check PNG trailer for truncation (IEND chunk)
    const hasIend = buffer.includes(Buffer.from("IEND", "ascii"));
    if (!hasIend) {
      return {
        mimeType: "image/png",
        ...png,
        rotationDegrees: 0,
        isCorrupted: true,
        corruptionReason: "PNG file is truncated (missing IEND footer)",
      };
    }
    return { mimeType: "image/png", ...png, rotationDegrees: 0 };
  }

  const jpeg = readJpegDimensions(buffer);
  if (jpeg) {
    const exifOrientation = readJpegExifOrientation(buffer);
    return {
      mimeType: "image/jpeg",
      ...jpeg,
      exifOrientation,
      rotationDegrees: exifOrientationToDegrees(exifOrientation),
    };
  }

  const webp = readWebpDimensions(buffer);
  if (webp) return { mimeType: "image/webp", ...webp, rotationDegrees: 0 };

  const gif = readGifDimensions(buffer);
  if (gif) return { mimeType: "image/gif", ...gif, rotationDegrees: 0 };

  return {
    mimeType: guessImageMimeFromFilename(filename),
    rotationDegrees: 0,
    isCorrupted: true,
    corruptionReason: "Unable to read valid image dimensions from file header",
  };
}

export function isSupportedRasterMime(mimeType: string): boolean {
  return ["image/png", "image/jpeg", "image/webp", "image/gif"].includes(mimeType);
}
