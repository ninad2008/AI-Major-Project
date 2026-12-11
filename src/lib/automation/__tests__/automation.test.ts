import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DocumentType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  buildMasterXlsxBuffer,
  MASTER_SPREADSHEET_HEADERS,
  parseMasterCsv,
  serializeMasterCsv,
} from "@/lib/automation/spreadsheet";
import {
  getOrCreateAutomationSettings,
  inferCategoryFromText,
  runAutomationForDocument,
} from "@/lib/automation/engine";
import {
  buildOutputsZipBuffer,
  listOutputFileTree,
  resolveSafeOutputPath,
} from "@/lib/automation/outputs-fs";
import { DOCUMENT_SUMMARISATION_PROMPT, INFORMATION_EXTRACTION_PROMPT } from "@/lib/prompts";
import type { MasterSpreadsheetRow } from "@/lib/automation/types";

describe("Master Spreadsheet (CSV + XLSX) & AI Course Inference", () => {
  it("serializes and parses CSV cleanly with commas/quotes and builds a valid OOXML XLSX workbook", async () => {
    const rows: MasterSpreadsheetRow[] = [
      {
        filename: "phys204-lecture7.pdf",
        type: "PDF",
        date: "2026-12-04",
        summary: 'Covers First Law, Carnot "ideal" engines, and entropy.',
        keyDates: "Oct 14: Lecture 7; Oct 28: Midterm",
        deadlines: "Problem Set 4 (Oct 21)",
        confidence: "96% (High)",
        verificationStatus: "3/4 verified",
      },
    ];

    const csv = serializeMasterCsv(rows);
    expect(csv.startsWith(MASTER_SPREADSHEET_HEADERS.join(","))).toBe(true);
    const parsed = parseMasterCsv(csv);
    expect(parsed).toEqual(rows);

    const xlsxBuf = await buildMasterXlsxBuffer(rows, "StudyLens Master");
    const zip = await JSZip.loadAsync(xlsxBuf);
    const sheetXml = await zip.file("xl/worksheets/sheet1.xml")?.async("text");
    expect(sheetXml).toBeTruthy();
    expect(sheetXml).toContain("phys204-lecture7.pdf");
    expect(sheetXml).toContain("Problem Set 4 (Oct 21)");
    expect(sheetXml).toContain("3/4 verified");
  });

  it("infers clean course codes and academic subjects from document text", () => {
    expect(inferCategoryFromText("PHYS 204 Lecture 7 Thermodynamics", "General")).toBe("PHYS-204");
    expect(inferCategoryFromText("CS 310 Distributed Systems Assignment", "General")).toBe(
      "CS-310"
    );
    expect(
      inferCategoryFromText("Introduction to Supply and Demand Microeconomics", "General")
    ).toBe("Economics");
    expect(inferCategoryFromText("Unrelated misc memo", "My-Inbox")).toBe("My-Inbox");
  });
});

describe("End-to-end Automation Engine (folder export, spreadsheet append, ZIP)", () => {
  const prevOutputsDir = process.env.OUTPUTS_STORAGE_DIR;
  let tempOutputsDir = "";
  let testDocId = "";
  const createdRunIds: string[] = [];

  beforeAll(async () => {
    tempOutputsDir = await fs.mkdtemp(path.join(os.tmpdir(), "studylens-auto-test-"));
    process.env.OUTPUTS_STORAGE_DIR = tempOutputsDir;
    await getOrCreateAutomationSettings();

    const doc = await prisma.document.create({
      data: {
        title: "PHYS 204 Lecture 7: Carnot Heat Engines",
        originalFilename: "phys204-carnot-notes.pdf",
        mimeType: "application/pdf",
        type: DocumentType.PDF,
        sizeBytes: 4096,
        storagePath: "uploads/test-auto-carnot.pdf",
        pageCount: 2,
        qualityRating: "READABLE",
        status: "READY",
        sourceUnits: {
          create: [
            {
              unitIndex: 1,
              unitLabel: "Page 1",
              textContent: "PHYS 204 Lecture 7 on Thermodynamics and Carnot Efficiency.",
            },
          ],
        },
        citations: {
          create: [
            {
              itemKey: "auto-test-1",
              pageNumber: 1,
              quote: "eta = 1 - Tc/Th",
              verificationStatus: "VERIFIED",
            },
            {
              itemKey: "auto-test-2",
              pageNumber: 2,
              quote: "Problem Set 4 due Oct 21",
              verificationStatus: "UNREVIEWED",
            },
          ],
        },
        processingJobs: {
          create: {
            status: "DONE",
            routePath: "text",
            steps: {
              create: [
                {
                  stepKey: "SUMMARISATION",
                  label: "Summarisation",
                  status: "SUCCEEDED",
                  outputJson: JSON.stringify(DOCUMENT_SUMMARISATION_PROMPT.mockOutput),
                },
                {
                  stepKey: "INFORMATION_EXTRACTION",
                  label: "Information Extraction",
                  status: "SUCCEEDED",
                  outputJson: JSON.stringify(INFORMATION_EXTRACTION_PROMPT.mockOutput),
                },
              ],
            },
          },
        },
      },
    });
    testDocId = doc.id;
  });

  afterAll(async () => {
    if (createdRunIds.length > 0) {
      await prisma.automationRun.deleteMany({ where: { id: { in: createdRunIds } } });
    }
    if (testDocId) {
      await prisma.document.deleteMany({ where: { id: testDocId } });
    }
    if (tempOutputsDir) {
      await fs.rm(tempOutputsDir, { recursive: true, force: true });
    }
    if (prevOutputsDir === undefined) {
      delete process.env.OUTPUTS_STORAGE_DIR;
    } else {
      process.env.OUTPUTS_STORAGE_DIR = prevOutputsDir;
    }
  });

  it("writes /outputs/{course}/{date}/{filename}/ files, appends XLSX+CSV, and builds a full ZIP", async () => {
    const run = await runAutomationForDocument(testDocId, {
      triggeredBy: "manual",
      force: true,
    });
    createdRunIds.push(run.id);

    expect(run.status).toBe("SUCCEEDED");
    expect(run.category).toBe("PHYS-204");
    expect(run.localFilesStatus).toBe("WRITTEN");
    expect(run.spreadsheetStatus).toBe("APPENDED");
    expect(run.outputDir).toMatch(/^PHYS-204\/\d{4}-\d{2}-\d{2}\/phys204-carnot-notes$/);
    expect(run.rowSummary?.verificationStatus).toBe("1/2 verified");

    // Verify all 3 document output files exist on disk
    const summaryMd = await fs.readFile(
      resolveSafeOutputPath(`${run.outputDir}/summary.md`),
      "utf8"
    );
    expect(summaryMd).toContain("PHYS 204 Lecture 7");
    expect(summaryMd).toContain("## Executive Summary");

    const keyPointsMd = await fs.readFile(
      resolveSafeOutputPath(`${run.outputDir}/key_points.md`),
      "utf8"
    );
    expect(keyPointsMd).toContain("# Key Points");

    const extractedRaw = await fs.readFile(
      resolveSafeOutputPath(`${run.outputDir}/extracted.json`),
      "utf8"
    );
    const extracted = JSON.parse(extractedRaw);
    expect(extracted.category).toBe("PHYS-204");
    expect(extracted.informationExtraction).toBeTruthy();

    // Verify master CSV & XLSX exist and contain appended row
    const csvText = await fs.readFile(resolveSafeOutputPath("master-index.csv"), "utf8");
    const csvRows = parseMasterCsv(csvText);
    expect(csvRows).toHaveLength(1);
    expect(csvRows[0].filename).toBe("phys204-carnot-notes.pdf");
    expect(csvRows[0].verificationStatus).toBe("1/2 verified");

    // Verify recursive file tree & full ZIP archive
    const tree = await listOutputFileTree();
    expect(tree.totalFiles).toBe(5); // summary.md, extracted.json, key_points.md, master-index.csv, master-index.xlsx
    expect(tree.hasMasterCsv).toBe(true);
    expect(tree.hasMasterXlsx).toBe(true);

    const { buffer: zipBuf, fileCount } = await buildOutputsZipBuffer();
    expect(fileCount).toBe(5);
    const archive = await JSZip.loadAsync(zipBuf);
    expect(archive.file("master-index.xlsx")).not.toBeNull();
    expect(archive.file(`${run.outputDir}/summary.md`)).not.toBeNull();
    expect(archive.file(`${run.outputDir}/extracted.json`)).not.toBeNull();
    expect(archive.file(`${run.outputDir}/key_points.md`)).not.toBeNull();
  });
});
