#!/usr/bin/env node
/**
 * Generates 5 realistic, valid academic sample files in /samples:
 *   1. 01-clean-lecture-notes.pdf         (Clean multi-page digital PDF)
 *   2. 02-scanned-syllabus.pdf            (Image-only scanned PDF -> triggers Vision/OCR)
 *   3. 03-assignment-brief.docx           (Valid OOXML DOCX assignment brief with deadlines)
 *   4. 04-slides-with-diagrams.pptx       (Valid OOXML PPTX with 4 slides, notes & embedded chart PNG)
 *   5. 05-blurry-whiteboard-timetable.png (Low-res blurry & cropped whiteboard photo -> triggers quality warning)
 */

import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import JSZip from "jszip";

const SAMPLES_DIR = path.resolve(process.cwd(), "samples");

/* -------------------------------------------------------------------------- */
/* Minimal 5x7 Bitmap Font + Pure-Node PNG Encoder                            */
/* -------------------------------------------------------------------------- */

const FONT_5X7 = {
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10111", "10001", "10001", "01110"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  0: ["01110", "10011", "10101", "10101", "11001", "10001", "01110"],
  1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  6: ["01110", "10000", "11110", "10001", "10001", "10001", "01110"],
  7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  9: ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  ":": ["00000", "00100", "00100", "00000", "00100", "00100", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "00100", "00100"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  ",": ["00000", "00000", "00000", "00000", "00100", "00100", "01000"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
};

function createCanvas(width, height, bg = [250, 249, 246]) {
  const data = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    data[i * 3] = bg[0];
    data[i * 3 + 1] = bg[1];
    data[i * 3 + 2] = bg[2];
  }
  return { width, height, data };
}

function setPixel(c, x, y, rgb) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || iy < 0 || ix >= c.width || iy >= c.height) return;
  const idx = (iy * c.width + ix) * 3;
  c.data[idx] = rgb[0];
  c.data[idx + 1] = rgb[1];
  c.data[idx + 2] = rgb[2];
}

function fillRect(c, x, y, w, h, rgb) {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      setPixel(c, x + dx, y + dy, rgb);
    }
  }
}

function drawLine(c, x0, y0, x1, y1, rgb, thickness = 1) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= steps; i++) {
    const x = x0 + ((x1 - x0) * i) / steps;
    const y = y0 + ((y1 - y0) * i) / steps;
    fillRect(c, Math.round(x), Math.round(y), thickness, thickness, rgb);
  }
}

function drawText(c, text, x, y, scale = 2, rgb = [25, 32, 36]) {
  const upper = text.toUpperCase();
  let cursorX = x;
  for (const ch of upper) {
    const glyph = FONT_5X7[ch] ?? FONT_5X7[" "];
    for (let row = 0; row < glyph.length; row++) {
      for (let col = 0; col < glyph[row].length; col++) {
        if (glyph[row][col] === "1") {
          fillRect(c, cursorX + col * scale, y + row * scale, scale, scale, rgb);
        }
      }
    }
    cursorX += 6 * scale;
  }
}

function boxBlurRegion(c, rx, ry, rw, rh, radius = 3) {
  const copy = new Uint8Array(c.data);
  const xEnd = Math.min(c.width - 1, rx + rw);
  const yEnd = Math.min(c.height - 1, ry + rh);
  for (let y = Math.max(0, ry); y < yEnd; y++) {
    for (let x = Math.max(0, rx); x < xEnd; x++) {
      let r = 0,
        g = 0,
        b = 0,
        count = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = Math.min(c.width - 1, Math.max(0, x + dx));
          const ny = Math.min(c.height - 1, Math.max(0, y + dy));
          const idx = (ny * c.width + nx) * 3;
          r += copy[idx];
          g += copy[idx + 1];
          b += copy[idx + 2];
          count++;
        }
      }
      const out = (y * c.width + x) * 3;
      c.data[out] = Math.round(r / count);
      c.data[out + 1] = Math.round(g / count);
      c.data[out + 2] = Math.round(b / count);
    }
  }
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePngRgb(canvas) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(canvas.width, 0);
  ihdr.writeUInt32BE(canvas.height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB color type
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = canvas.width * 3;
  const raw = Buffer.alloc((stride + 1) * canvas.height);
  for (let y = 0; y < canvas.height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    Buffer.from(canvas.data.buffer, y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const compressed = zlib.deflateSync(raw, { level: 6 });

  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/* -------------------------------------------------------------------------- */
/* Minimal Spec-Compliant PDF Builders (Digital Text PDF + Image-Only Scan)   */
/* -------------------------------------------------------------------------- */

function escapePdfText(str) {
  return str.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function assemblePdf(objects, infoObjId = null) {
  const parts = [Buffer.from("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n", "binary")];
  const offsets = [0];
  let currentOffset = parts[0].length;

  for (let i = 0; i < objects.length; i++) {
    offsets.push(currentOffset);
    const header = Buffer.from(`${i + 1} 0 obj\n`, "ascii");
    const body = Buffer.isBuffer(objects[i]) ? objects[i] : Buffer.from(objects[i], "binary");
    const footer = Buffer.from("\nendobj\n", "ascii");
    parts.push(header, body, footer);
    currentOffset += header.length + body.length + footer.length;
  }

  const xrefOffset = currentOffset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    xref += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  const infoRef = infoObjId ? ` /Info ${infoObjId} 0 R` : "";
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R${infoRef} >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  parts.push(Buffer.from(xref, "ascii"));
  return Buffer.concat(parts);
}

function buildCleanLectureNotesPdf() {
  const page1Lines = [
    {
      text: "PHYS 204 - Lecture 7: Thermodynamics & Carnot Heat Engines",
      size: 15,
      bold: true,
      y: 740,
    },
    {
      text: "Instructor: Dr. Elena Vance  |  Date: October 14, 2026  |  Hall: Rutherford 110",
      size: 10,
      bold: false,
      y: 718,
    },
    {
      text: "1. First Law of Thermodynamics (Conservation of Energy)",
      size: 12,
      bold: true,
      y: 684,
    },
    {
      text: "The internal energy change of a closed system equals heat added minus work done by the system:",
      size: 10.5,
      bold: false,
      y: 664,
    },
    {
      text: "Formula: dU = Q - W   (where Q is heat absorbed in Joules and W is mechanical work output)",
      size: 10.5,
      bold: true,
      y: 644,
    },
    {
      text: "For an isothermal ideal-gas expansion at constant temperature T, dU = 0 so Q = W.",
      size: 10.5,
      bold: false,
      y: 624,
    },
    { text: "2. Second Law & Kelvin-Planck Statement", size: 12, bold: true, y: 588 },
    {
      text: "Definition (Kelvin-Planck Statement): No cyclic heat engine can convert 100% of absorbed thermal",
      size: 10.5,
      bold: false,
      y: 568,
    },
    {
      text: "energy from a single reservoir into mechanical work without rejecting waste heat to a cold sink.",
      size: 10.5,
      bold: false,
      y: 552,
    },
    {
      text: "Definition (Entropy): A state function measuring energy dispersal, defined reversibly as dS = dQ_rev / T.",
      size: 10.5,
      bold: false,
      y: 530,
    },
    {
      text: "For any isolated spontaneous process, total entropy never decreases: dS_universe >= 0.",
      size: 10.5,
      bold: false,
      y: 512,
    },
  ];

  const page2Lines = [
    {
      text: "PHYS 204 - Lecture 7 (Continued): Carnot Cycle & Coursework",
      size: 14,
      bold: true,
      y: 740,
    },
    { text: "3. Reversible Carnot Engine Efficiency", size: 12, bold: true, y: 704 },
    {
      text: "A Carnot engine operates between a hot reservoir at absolute temperature T_h and a cold reservoir at T_c.",
      size: 10.5,
      bold: false,
      y: 684,
    },
    {
      text: "Maximum Theoretical Efficiency Formula: eta_max = 1 - (T_c / T_h)   (temperatures strictly in Kelvin).",
      size: 10.5,
      bold: true,
      y: 662,
    },
    {
      text: "Worked Example: If T_h = 600 K and T_c = 300 K, then eta_max = 1 - (300 / 600) = 0.50 (50% efficiency).",
      size: 10.5,
      bold: false,
      y: 640,
    },
    {
      text: "Important Exam Note: Real engines always achieve strictly lower efficiency due to friction and irreversible",
      size: 10.5,
      bold: false,
      y: 618,
    },
    { text: "heat transfer across finite temperature gradients.", size: 10.5, bold: false, y: 602 },
    { text: "4. Upcoming Action Items & Deadlines", size: 12, bold: true, y: 564 },
    {
      text: "- Problem Set 4 (Carnot cycles & entropy calculations) is due October 21, 2026 at 17:00 via Gradescope.",
      size: 10.5,
      bold: false,
      y: 544,
    },
    {
      text: "- Midterm Exam 1 covers Lectures 1-7 and counts for 25% of the course grade (Date: October 28, 2026).",
      size: 10.5,
      bold: false,
      y: 524,
    },
  ];

  const renderPageStream = (lines) => {
    const cmds = ["BT"];
    for (const line of lines) {
      cmds.push(`${line.bold ? "/F2" : "/F1"} ${line.size} Tf`);
      cmds.push(`1 0 0 1 54 ${line.y} Tm`);
      cmds.push(`(${escapePdfText(line.text)}) Tj`);
    }
    cmds.push("ET");
    return cmds.join("\n");
  };

  const s1 = renderPageStream(page1Lines);
  const s2 = renderPageStream(page2Lines);

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>", // 1
    "<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>", // 2
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 7 0 R >>", // 3
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 8 0 R >>", // 4
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", // 5
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>", // 6
    `<< /Length ${Buffer.byteLength(s1, "ascii")} >>\nstream\n${s1}\nendstream`, // 7
    `<< /Length ${Buffer.byteLength(s2, "ascii")} >>\nstream\n${s2}\nendstream`, // 8
    "<< /Title (PHYS 204 Lecture 7: Thermodynamics & Carnot Heat Engines) /Author (Dr. Elena Vance) >>", // 9
  ];

  return assemblePdf(objects, 9);
}

function buildScannedSyllabusPdf() {
  // Render an authentic slightly off-white scanned printed syllabus image (720 x 960 RGB)
  const w = 720;
  const h = 960;
  const canvas = createCanvas(w, h, [242, 240, 233]);

  // Subtle scan border shadow
  fillRect(canvas, 0, 0, w, 18, [215, 212, 204]);
  fillRect(canvas, 0, 0, 14, h, [215, 212, 204]);
  fillRect(canvas, 34, 42, w - 68, 4, [30, 58, 62]);

  const ink = [32, 36, 40];
  const muted = [75, 82, 88];
  const accent = [27, 94, 99];

  drawText(canvas, "ECON 101 - MICROECONOMICS SYLLABUS", 48, 66, 3, accent);
  drawText(canvas, "FALL SEMESTER 2026 - PRINTED HANDOUT", 48, 102, 2, muted);
  fillRect(canvas, 48, 128, w - 96, 2, [180, 176, 168]);

  drawText(canvas, "INSTRUCTOR: PROF. MARCUS CHEN", 48, 152, 2, ink);
  drawText(canvas, "OFFICE HOURS: TUE/THU 14:00 - 16:00", 48, 182, 2, ink);
  drawText(canvas, "ROOM: SOCIAL SCIENCES 304", 48, 212, 2, ink);
  drawText(canvas, "TEXTBOOK: MANKIW 9TH EDITION", 48, 242, 2, ink);

  drawText(canvas, "GRADING BREAKDOWN", 48, 300, 3, accent);
  fillRect(canvas, 48, 330, 340, 2, accent);
  drawText(canvas, "PROBLEM SETS (WEEKLY): 20%", 60, 352, 2, ink);
  drawText(canvas, "MIDTERM EXAM (NOV 5):  30%", 60, 386, 2, ink);
  drawText(canvas, "FINAL EXAM (DEC 16):   50%", 60, 420, 2, ink);

  drawText(canvas, "KEY POLICIES & DEADLINES", 48, 486, 3, accent);
  fillRect(canvas, 48, 516, 420, 2, accent);
  drawText(canvas, "- LATE WORK PENALTY: 15% PER DAY", 56, 540, 2, ink);
  drawText(canvas, "- ATTENDANCE REQUIRED FOR LABS", 56, 574, 2, ink);
  drawText(canvas, "- MIDTERM REVIEW SESSION: NOV 3", 56, 608, 2, ink);
  drawText(canvas, "- NO CALCULATORS WITH WIFI", 56, 642, 2, ink);

  // Mild scanner softness across the lower margin
  boxBlurRegion(canvas, 0, 0, w, h, 1);

  const compressedRgb = zlib.deflateSync(Buffer.from(canvas.data), { level: 6 });
  const imgHeader = Buffer.from(
    `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${compressedRgb.length} >>\nstream\n`,
    "ascii"
  );
  const imgObj = Buffer.concat([imgHeader, compressedRgb, Buffer.from("\nendstream", "ascii")]);

  const drawStream = "q\n612 0 0 792 0 0 cm\n/Im0 Do\nQ\n";

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>", // 1
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", // 2
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>", // 3
    imgObj, // 4
    `<< /Length ${Buffer.byteLength(drawStream, "ascii")} >>\nstream\n${drawStream}\nendstream`, // 5
    "<< /Title (ECON 101 Printed Syllabus Scan) /Producer (Campus Flatbed Scanner 300DPI) >>", // 6
  ];

  return assemblePdf(objects, 6);
}

/* -------------------------------------------------------------------------- */
/* 3. Valid OOXML DOCX Assignment Brief with Deadlines                        */
/* -------------------------------------------------------------------------- */

async function buildAssignmentBriefDocx() {
  const zip = new JSZip();

  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`
  );

  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`
  );

  zip.file(
    "docProps/core.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>CS 310 Assignment 2: Raft Consensus Implementation Brief</dc:title>
  <dc:creator>Dr. Priya Subramanian</dc:creator>
</cp:coreProperties>`
  );

  const paragraphs = [
    { style: "Heading1", text: "CS 310: Distributed Systems — Assignment 2 Brief" },
    {
      text: "Project Title: Fault-Tolerant Raft Consensus Node  |  Instructor: Dr. Priya Subramanian  |  Weight: 20% of Course Grade",
    },
    { style: "Heading2", text: "1. Objective & Scope" },
    {
      text: "Students must implement a 5-node Raft consensus cluster capable of leader election, heartbeat RPCs, and replicated state-machine log entries under simulated network partitions.",
    },
    { style: "Heading2", text: "2. Required Milestones & Deadlines" },
    {
      text: "Milestone A — Architecture Design Document (15% of assignment): Due November 2, 2026 at 23:59 via Canvas. Must include state transition diagrams and RPC payload schemas.",
    },
    {
      text: "Milestone B — Leader Election & Split-Vote Recovery (35% of assignment): Due November 11, 2026 at 23:59. Must pass all 12 automated partition tests.",
    },
    {
      text: "Milestone C — Final Log Replication & Evaluation Report (50% of assignment): Due November 20, 2026 at 23:59. Include throughput benchmarks and a 2-page failure analysis.",
    },
    { style: "Heading2", text: "3. Grading Criteria & Late Submission Policy" },
    {
      text: "Correctness & Automated Test Suite: 60%  |  Architecture Design & Code Quality: 25%  |  Failure Analysis Report: 15%.",
    },
    {
      text: "Late Policy: Submissions lose 10% per 24 hours past the deadline, up to a maximum of 48 hours late. Submissions beyond 48 hours receive zero credit unless an official extension is approved.",
    },
    { style: "Heading2", text: "4. Required Student Action Items" },
    { text: "1. Register your 2-person team on Canvas before October 29, 2026." },
    {
      text: "2. Run the deterministic chaos test harness (make test-chaos) before tagging release v1.0 in Git.",
    },
  ];

  const bodyXml = paragraphs
    .map((p) => {
      const pPr = p.style ? `<w:pPr><w:pStyle w:val="${p.style}"/></w:pPr>` : "";
      const escaped = p.text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      return `<w:p>${pPr}<w:r><w:t xml:space="preserve">${escaped}</w:t></w:r></w:p>`;
    })
    .join("\n");

  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyXml}
    <w:sectPr/>
  </w:body>
</w:document>`
  );

  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

/* -------------------------------------------------------------------------- */
/* 4. Valid OOXML PPTX Slides with Embedded Chart PNG & Speaker Notes         */
/* -------------------------------------------------------------------------- */

function buildTrainingLossChartPng() {
  const w = 800;
  const h = 460;
  const c = createCanvas(w, h, [252, 252, 250]);

  const teal = [27, 94, 99];
  const coral = [194, 65, 58];
  const ink = [30, 36, 40];
  const grid = [225, 228, 230];

  drawText(c, "TRAINING VS VALIDATION LOSS BY EPOCH", 90, 26, 3, ink);
  drawText(c, "OPTIMAL EARLY STOPPING: EPOCH 12 (VAL LOSS 0.24)", 100, 62, 2, teal);

  // Axes
  const ox = 95;
  const oy = 375;
  const chartW = 630;
  const chartH = 250;

  for (let i = 1; i <= 4; i++) {
    const gy = oy - Math.round((chartH * i) / 4);
    drawLine(c, ox, gy, ox + chartW, gy, grid, 1);
  }
  drawLine(c, ox, oy - chartH, ox, oy, ink, 2);
  drawLine(c, ox, oy, ox + chartW, oy, ink, 2);

  // Y-axis labels
  drawText(c, "1.0", 42, oy - chartH - 6, 2, ink);
  drawText(c, "0.5", 42, oy - Math.round(chartH / 2) - 6, 2, ink);
  drawText(c, "0.0", 42, oy - 6, 2, ink);

  // X-axis labels (Epochs 1..20)
  drawText(c, "EP 1", ox - 10, oy + 14, 2, ink);
  drawText(c, "EP 12", ox + Math.round(chartW * 0.57) - 24, oy + 14, 2, teal);
  drawText(c, "EP 20", ox + chartW - 44, oy + 14, 2, coral);

  // Curves
  const trainPts = [
    [0.0, 0.92],
    [0.2, 0.56],
    [0.4, 0.31],
    [0.57, 0.19],
    [0.75, 0.11],
    [1.0, 0.06],
  ];
  const valPts = [
    [0.0, 0.95],
    [0.2, 0.61],
    [0.4, 0.36],
    [0.57, 0.24],
    [0.75, 0.42],
    [1.0, 0.68],
  ];

  const toXY = ([fx, fy]) => [ox + Math.round(fx * chartW), oy - Math.round(fy * chartH)];

  for (let i = 0; i < trainPts.length - 1; i++) {
    const [x0, y0] = toXY(trainPts[i]);
    const [x1, y1] = toXY(trainPts[i + 1]);
    drawLine(c, x0, y0, x1, y1, teal, 3);
  }
  for (let i = 0; i < valPts.length - 1; i++) {
    const [x0, y0] = toXY(valPts[i]);
    const [x1, y1] = toXY(valPts[i + 1]);
    drawLine(c, x0, y0, x1, y1, coral, 3);
  }

  // Optimal marker at Epoch 12
  const [optX, optY] = toXY([0.57, 0.24]);
  drawLine(c, optX, oy - chartH, optX, oy, [180, 208, 210], 2);
  fillRect(c, optX - 5, optY - 5, 11, 11, coral);

  // Legend
  fillRect(c, 120, 418, 24, 6, teal);
  drawText(c, "TRAIN LOSS", 154, 412, 2, ink);
  fillRect(c, 360, 418, 24, 6, coral);
  drawText(c, "VAL LOSS (OVERFITS > EP 12)", 394, 412, 2, coral);

  return encodePngRgb(c);
}

async function buildSlidesWithDiagramsPptx() {
  const zip = new JSZip();
  const chartPng = buildTrainingLossChartPng();

  const slides = [
    {
      title: "DATA 220: Model Evaluation & Overfitting",
      bullets: [
        "Week 8 Lecture — Dr. Hannah Lindqvist",
        "Topics: Bias-Variance Tradeoff, Precision/Recall/F1, Early Stopping",
        "Quiz 3 scheduled for November 14, 2026 (covers Slides 1-4)",
      ],
      notes:
        "Welcome students. Remind them Quiz 3 on November 14 tests F1 calculations and reading loss curves.",
    },
    {
      title: "Classification Metrics: Precision, Recall & F1 Score",
      bullets: [
        "Precision = TP / (TP + FP) — proportion of predicted positives that are correct",
        "Recall = TP / (TP + FN) — proportion of actual positives successfully captured",
        "F1 Score Formula: F1 = 2 * (Precision * Recall) / (Precision + Recall)",
        "Use F1 Score rather than Accuracy on imbalanced medical or fraud datasets",
      ],
      notes: "Highlight why 99% accuracy can still mean 0% recall on rare positive classes.",
    },
    {
      title: "Diagnosing Overfitting from Loss Curves (Chart)",
      bullets: [
        "Attached Diagram: Training vs. Validation Loss across Epochs 1-20",
        "Optimal Early Stopping point occurs at Epoch 12 (Validation Loss = 0.24, Training Loss = 0.19)",
        "After Epoch 12, validation loss rises to 0.68 by Epoch 20 while training loss drops to 0.06 — clear overfitting",
      ],
      notes: "Point directly to the inflection point at Epoch 12 in the embedded chart diagram.",
      hasChart: true,
    },
    {
      title: "Regularization Checklist & Lab Action Items",
      bullets: [
        "Apply L2 weight decay (lambda = 0.001) or Dropout (p = 0.3) when validation loss diverges",
        "Always keep a locked test split untouched until final model selection",
        "Action Item: Submit Lab 6 Overfitting Diagnostic Notebook by November 18, 2026",
      ],
      notes: "Final wrap-up: Lab 6 due November 18.",
    },
  ];

  const escapeXml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`
  );

  zip.file(
    "docProps/core.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>DATA 220 Week 8: Model Evaluation &amp; Overfitting</dc:title>
  <dc:creator>Dr. Hannah Lindqvist</dc:creator>
</cp:coreProperties>`
  );

  zip.file("ppt/media/chart1.png", chartPng);

  slides.forEach((slide, idx) => {
    const n = idx + 1;
    const paras = [slide.title, ...slide.bullets]
      .map((line) => `<a:p><a:r><a:t>${escapeXml(line)}</a:t></a:r></a:p>`)
      .join("");

    zip.file(
      `ppt/slides/slide${n}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:sp><p:txBody>${paras}</p:txBody></p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`
    );

    zip.file(
      `ppt/notesSlides/notesSlide${n}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>${escapeXml(slide.notes)}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld>
</p:notes>`
    );

    const rels = [
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${n}.xml"/>`,
    ];
    if (slide.hasChart) {
      rels.push(
        `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/chart1.png"/>`
      );
    }

    zip.file(
      `ppt/slides/_rels/slide${n}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${rels.join("\n  ")}
</Relationships>`
    );
  });

  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

/* -------------------------------------------------------------------------- */
/* 5. Blurry & Partially Cropped Whiteboard Timetable PNG (< 600px min-side)  */
/* -------------------------------------------------------------------------- */

function buildBlurryWhiteboardTimetablePng() {
  // 460 x 300 px -> triggers LOW scanQuality & BLURRY_OR_ROTATED_IMAGE warning
  const w = 460;
  const h = 300;
  const c = createCanvas(w, h, [232, 236, 234]);

  // Whiteboard aluminum frame top/left
  fillRect(c, 0, 0, w, 12, [152, 158, 162]);
  fillRect(c, 0, 0, 10, h, [152, 158, 162]);

  const blueMarker = [28, 72, 128];
  const blackMarker = [35, 42, 48];
  const redMarker = [175, 48, 46];

  drawText(c, "WEEK 9 LAB TIMETABLE", 24, 24, 2, blueMarker);
  drawLine(c, 22, 46, 360, 46, [120, 132, 140], 2);

  drawText(c, "MON 09:00 CALC II   RM 204", 24, 64, 2, blackMarker);
  drawText(c, "WED 13:30 CHEM LAB  RM B12", 24, 102, 2, blackMarker);
  drawText(c, "THU 11:00 TUTOR: PROF NAIR", 24, 140, 2, blueMarker);
  drawText(c, "FRI 10:00 QUIZ 2    RM 204", 24, 178, 2, redMarker);

  // Intentionally smeared + partially cropped bottom-right entry
  drawText(c, "FRI 14:00 SEMINAR   RM ???", 24, 224, 2, [110, 114, 118]);
  drawText(c, "ROOM CHANGE POSTED LATE...", 24, 256, 2, [125, 128, 130]);

  // Heavy glare + motion blur smudge over bottom-right & cropped edge
  fillRect(c, 210, 212, 250, 88, [224, 228, 226]);
  drawText(c, "RM 4?? CUT", 220, 228, 2, [188, 192, 194]);
  boxBlurRegion(c, 190, 206, 270, 94, 5);
  // Subtle overall hand-held camera blur
  boxBlurRegion(c, 0, 0, w, h, 1);

  return encodePngRgb(c);
}

async function main() {
  await fs.mkdir(SAMPLES_DIR, { recursive: true });

  const files = [
    ["01-clean-lecture-notes.pdf", buildCleanLectureNotesPdf()],
    ["02-scanned-syllabus.pdf", buildScannedSyllabusPdf()],
    ["03-assignment-brief.docx", await buildAssignmentBriefDocx()],
    ["04-slides-with-diagrams.pptx", await buildSlidesWithDiagramsPptx()],
    ["05-blurry-whiteboard-timetable.png", buildBlurryWhiteboardTimetablePng()],
  ];

  for (const [name, buf] of files) {
    const outPath = path.join(SAMPLES_DIR, name);
    await fs.writeFile(outPath, buf);
    console.log(`Generated ${outPath} (${buf.length} bytes)`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
