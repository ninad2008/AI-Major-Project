import zlib from "node:zlib";
import JSZip from "jszip";

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

export function createSyntheticPng(width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit
  ihdr[9] = 2; // RGB

  // Minimal 1-row valid compressed block (dimensions live in IHDR)
  const raw = Buffer.alloc(height * (1 + width * 3));
  const idat = zlib.deflateSync(raw);

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

export function createSyntheticJpeg(width: number, height: number): Buffer {
  const soi = Buffer.from([0xff, 0xd8]);
  // SOF0 marker (0xFFC0), length 11, precision 8, height, width, 1 component
  const sof0 = Buffer.alloc(13);
  sof0[0] = 0xff;
  sof0[1] = 0xc0;
  sof0.writeUInt16BE(11, 2);
  sof0[4] = 8;
  sof0.writeUInt16BE(height, 5);
  sof0.writeUInt16BE(width, 7);
  sof0[9] = 1;
  sof0[10] = 1;
  sof0[11] = 0x11;
  sof0[12] = 0;
  const eoi = Buffer.from([0xff, 0xd9]);
  return Buffer.concat([soi, sof0, eoi]);
}

export function createSyntheticWebp(width: number, height: number): Buffer {
  const buf = Buffer.alloc(30);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(22, 4);
  buf.write("WEBP", 8, "ascii");
  buf.write("VP8X", 12, "ascii");
  buf.writeUInt32LE(10, 16);
  buf.writeUIntLE(width - 1, 24, 3);
  buf.writeUIntLE(height - 1, 27, 3);
  return buf;
}

function escapePdfString(input: string): string {
  return input.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

export function createSyntheticPdf(
  pageStreams: string[],
  info?: { title?: string; author?: string; subject?: string }
): Buffer {
  const objects: string[] = [];
  const addObj = (body: string): number => {
    objects.push(body);
    return objects.length;
  };

  // Reserve 1 = Catalog, 2 = Pages, 3 = Font
  addObj(""); // 1
  addObj(""); // 2
  addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"); // 3

  const pageIds: number[] = [];
  for (const streamBody of pageStreams) {
    const streamBytes = Buffer.from(streamBody, "latin1");
    const contentId = addObj(
      `<< /Length ${streamBytes.length} >>\nstream\n${streamBody}\nendstream`
    );
    const pageId = addObj(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  let infoId: number | null = null;
  if (info) {
    const entries: string[] = [];
    if (info.title) entries.push(`/Title (${escapePdfString(info.title)})`);
    if (info.author) entries.push(`/Author (${escapePdfString(info.author)})`);
    if (info.subject) entries.push(`/Subject (${escapePdfString(info.subject)})`);
    infoId = addObj(`<< ${entries.join(" ")} >>`);
  }

  objects[0] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];

  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }

  const xrefOffset = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }

  const infoRef = infoId ? ` /Info ${infoId} 0 R` : "";
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R${infoRef} >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, "latin1");
}

export function createTextPdf(
  pages: string[][],
  info?: { title?: string; author?: string; subject?: string }
): Buffer {
  const streams = pages.map((lines) => {
    const ops = ["BT", "/F1 12 Tf"];
    let y = 740;
    for (const line of lines) {
      ops.push(`1 0 0 1 50 ${y} Tm (${escapePdfString(line)}) Tj`);
      y -= 18;
    }
    ops.push("ET");
    return ops.join("\n");
  });

  return createSyntheticPdf(streams, info);
}

export function createScannedImagePdf(pageCount: number): Buffer {
  // Inline 2x2 RGB image operator with zero text operators
  const inlineImageStream = [
    "q",
    "200 0 0 200 100 400 cm",
    "BI /W 2 /H 2 /CS /RGB /BPC 8 ID",
    "\xff\x00\x00\x00\xff\x00\x00\x00\xff\xff\xff\x00",
    "EI",
    "Q",
  ].join("\n");

  return createSyntheticPdf(
    Array.from({ length: pageCount }, () => inlineImageStream),
    { title: "Scanned Lecture Notes" }
  );
}

export async function createSampleDocx(options: {
  title?: string;
  author?: string;
  heading: string;
  paragraphs: string[];
  includeImage?: boolean;
}): Promise<Buffer> {
  const zip = new JSZip();

  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`
  );

  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`
  );

  const paragraphXml = options.paragraphs
    .map(
      (text) =>
        `<w:p><w:r><w:t>${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</w:t></w:r></w:p>`
    )
    .join("");

  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
      <w:r><w:t>${options.heading}</w:t></w:r>
    </w:p>
    ${paragraphXml}
  </w:body>
</w:document>`
  );

  zip.file(
    "docProps/core.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>${options.title ?? "Biochemistry Syllabus"}</dc:title>
  <dc:creator>${options.author ?? "Prof. Elena Vasquez"}</dc:creator>
  <dc:subject>BIO 204</dc:subject>
</cp:coreProperties>`
  );

  zip.file(
    "docProps/app.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
  <Application>Microsoft Word</Application>
  <Pages>2</Pages>
</Properties>`
  );

  if (options.includeImage) {
    zip.file("word/media/diagram1.png", createSyntheticPng(320, 180));
  }

  return zip.generateAsync({ type: "nodebuffer" });
}

export async function createSamplePptx(options: {
  title?: string;
  author?: string;
  slides: { slideNumber: number; lines: string[]; notes?: string; imageName?: string }[];
}): Promise<Buffer> {
  const zip = new JSZip();

  zip.file(
    "docProps/core.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>${options.title ?? "Macroeconomics Lecture 03"}</dc:title>
  <dc:creator>${options.author ?? "Dr. Marcus Chen"}</dc:creator>
</cp:coreProperties>`
  );

  for (const slide of options.slides) {
    const paragraphsXml = slide.lines
      .map((line) => `<a:p><a:r><a:t>${line}</a:t></a:r></a:p>`)
      .join("");

    zip.file(
      `ppt/slides/slide${slide.slideNumber}.xml`,
      `<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:txBody>${paragraphsXml}</p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`
    );

    const rels: string[] = [];

    if (slide.notes) {
      zip.file(
        `ppt/notesSlides/notesSlide${slide.slideNumber}.xml`,
        `<?xml version="1.0" encoding="UTF-8"?>
<p:notes xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>${slide.notes}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld>
</p:notes>`
      );
      rels.push(
        `<Relationship Id="rIdNotes" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${slide.slideNumber}.xml"/>`
      );
    }

    if (slide.imageName) {
      zip.file(`ppt/media/${slide.imageName}`, createSyntheticPng(400, 240));
      rels.push(
        `<Relationship Id="rIdImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${slide.imageName}"/>`
      );
    }

    if (rels.length > 0) {
      zip.file(
        `ppt/slides/_rels/slide${slide.slideNumber}.xml.rels`,
        `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${rels.join("\n")}
</Relationships>`
      );
    }
  }

  return zip.generateAsync({ type: "nodebuffer" });
}
