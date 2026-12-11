import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import type { DocumentType, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isAiMockMode } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { saveOriginalFile } from "@/lib/storage";
import { AiService } from "@/lib/ai";
import type { AiProviderTransport, AiTransportCallParams } from "@/lib/ai/types";
import { createProcessingJob, executePipelineJob } from "@/lib/pipeline/runner";
import type { DocumentSummarisationOutput } from "@/lib/prompts/document-summarisation";
import type { ImageUnderstandingOutput } from "@/lib/prompts/image-understanding";
import type { InformationExtractionOutput } from "@/lib/prompts/information-extraction";
import { evaluateTestCaseOutputs } from "@/lib/test-cases/evaluator";
import { BUILT_IN_TEST_CASES } from "@/lib/test-cases/scenarios";
import type {
  FactEvaluationResult,
  GroundTruthFact,
  HallucinationFlag,
  TestCaseCategory,
  TestCaseDTO,
  TestCaseRunDTO,
} from "@/lib/test-cases/types";

let testCasesSeeded = false;

export function resolveSampleFilePath(samplePath: string): string {
  const samplesRoot = path.resolve(/*turbopackIgnore: true*/ process.cwd(), "samples");
  const cleanName = path.basename(samplePath);
  const fullPath = path.resolve(/*turbopackIgnore: true*/ samplesRoot, cleanName);
  if (!fullPath.startsWith(samplesRoot + path.sep)) {
    throw new AppError("INVALID_SAMPLE_PATH", "Invalid sample file path.", 400);
  }
  return fullPath;
}

export async function ensureTestCasesSeeded(
  db: PrismaClient = prisma,
  options: { force?: boolean } = {}
): Promise<void> {
  if (testCasesSeeded && !options.force && db === prisma) return;

  for (const def of BUILT_IN_TEST_CASES) {
    await db.testCase.upsert({
      where: { slug: def.slug },
      update: {
        orderIndex: def.orderIndex,
        title: def.title,
        category: def.category,
        description: def.description,
        sampleFilename: def.sampleFilename,
        samplePath: def.samplePath,
        mimeType: def.mimeType,
        expectedRoute: def.expectedRoute,
        expectedQuality: def.expectedQuality,
        groundTruthFactsJson: JSON.stringify(def.groundTruthFacts),
      },
      create: {
        slug: def.slug,
        orderIndex: def.orderIndex,
        title: def.title,
        category: def.category,
        description: def.description,
        sampleFilename: def.sampleFilename,
        samplePath: def.samplePath,
        mimeType: def.mimeType,
        expectedRoute: def.expectedRoute,
        expectedQuality: def.expectedQuality,
        groundTruthFactsJson: JSON.stringify(def.groundTruthFacts),
      },
    });
  }

  if (db === prisma) {
    testCasesSeeded = true;
  }
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapRunToDTO(run: {
  id: string;
  testCaseId: string;
  documentId: string | null;
  status: string;
  mode: string;
  actualRoute: string;
  actualQuality: string | null;
  accuracyScore: number;
  passedFacts: number;
  totalFacts: number;
  hallucinationCount: number;
  latencyMs: number;
  totalTokens: number;
  factResultsJson: string;
  hallucinationsJson: string;
  errorMessage: string | null;
  createdAt: Date;
}): TestCaseRunDTO {
  return {
    id: run.id,
    testCaseId: run.testCaseId,
    documentId: run.documentId,
    status: (run.status as TestCaseRunDTO["status"]) ?? "FAILED",
    mode: run.mode === "mock" ? "mock" : "live",
    actualRoute: run.actualRoute,
    actualQuality: run.actualQuality,
    accuracyScore: run.accuracyScore,
    passedFacts: run.passedFacts,
    totalFacts: run.totalFacts,
    hallucinationCount: run.hallucinationCount,
    latencyMs: run.latencyMs,
    totalTokens: run.totalTokens,
    factResults: safeJsonParse<FactEvaluationResult[]>(run.factResultsJson, []),
    hallucinations: safeJsonParse<HallucinationFlag[]>(run.hallucinationsJson, []),
    errorMessage: run.errorMessage,
    createdAt: run.createdAt.toISOString(),
  };
}

export async function listTestCases(db: PrismaClient = prisma): Promise<TestCaseDTO[]> {
  await ensureTestCasesSeeded(db);

  const rows = await db.testCase.findMany({
    orderBy: { orderIndex: "asc" },
    include: {
      runs: {
        orderBy: { createdAt: "desc" },
        take: 1,
      },
      _count: {
        select: { runs: true },
      },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    orderIndex: row.orderIndex,
    title: row.title,
    category: row.category as TestCaseCategory,
    description: row.description,
    sampleFilename: row.sampleFilename,
    samplePath: row.samplePath,
    mimeType: row.mimeType,
    expectedRoute: row.expectedRoute === "vision" ? "vision" : "text",
    expectedQuality:
      row.expectedQuality === "POOR"
        ? "POOR"
        : row.expectedQuality === "PARTIALLY_READABLE"
          ? "PARTIALLY_READABLE"
          : "READABLE",
    groundTruthFacts: safeJsonParse<GroundTruthFact[]>(row.groundTruthFactsJson, []),
    latestRun: row.runs[0] ? mapRunToDTO(row.runs[0]) : null,
    runCount: row._count.runs,
  }));
}

function inferDocumentType(filename: string): DocumentType {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".pdf") return "PDF";
  if (ext === ".docx") return "DOCX";
  if (ext === ".pptx") return "PPTX";
  return "IMAGE";
}

/**
 * Generates schema-conforming grounded responses in offline AI_MOCK_MODE
 * so Test Case runs exercise real parsers, routing, quality detection,
 * Zod validation, and ground-truth evaluation without a live GEMINI_API_KEY.
 */
export function buildOfflineMockPayloadForScenario(
  slug: string,
  operation: string
): DocumentSummarisationOutput | ImageUnderstandingOutput | InformationExtractionOutput | null {
  const opUpper = operation.toUpperCase();
  const isSum = opUpper.includes("SUMMARISATION");
  const isImg = opUpper.includes("IMAGE_UNDERSTANDING");
  const isExt = opUpper.includes("INFORMATION_EXTRACTION");

  if (slug === "clean-pdf-lecture-notes") {
    if (isSum) {
      const out: DocumentSummarisationOutput = {
        shortSummary:
          "PHYS 204 Lecture 7 by Dr. Elena Vance (October 14, 2026) covers the First and Second Laws of Thermodynamics, entropy, and reversible Carnot heat engine efficiency.",
        detailedSummary:
          "The lecture introduces energy conservation for closed systems (dU = Q - W), defines the Kelvin-Planck statement prohibiting 100% heat-to-work cyclic conversion without waste heat rejection, formulates entropy (dS = dQ_rev / T), and derives maximum Carnot efficiency eta_max = 1 - (T_c / T_h). A worked example with T_h = 600 K and T_c = 300 K yields 50% (0.50) maximum efficiency. Problem Set 4 is due October 21, 2026 at 17:00 via Gradescope, and Midterm Exam 1 is scheduled for October 28, 2026 (25%).",
        keyPoints: [
          {
            title: "First Law of Thermodynamics",
            detail:
              "Closed-system internal energy change equals heat added minus work done: dU = Q - W.",
            sourceReference: {
              location: "Page 1",
              region: "Section 1",
              quote: "Formula: dU = Q - W",
            },
            confidence: 0.98,
          },
          {
            title: "Kelvin-Planck Statement",
            detail:
              "No cyclic heat engine can convert 100% of absorbed thermal energy into work without rejecting waste heat to a cold sink.",
            sourceReference: {
              location: "Page 1",
              region: "Section 2",
              quote: "No cyclic heat engine can convert 100% of absorbed thermal energy",
            },
            confidence: 0.97,
          },
          {
            title: "Carnot Efficiency & Worked Example",
            detail:
              "Maximum reversible efficiency is eta_max = 1 - (T_c / T_h); between T_h = 600 K and T_c = 300 K this gives 0.50 (50% efficiency).",
            sourceReference: {
              location: "Page 2",
              region: "Section 3",
              quote: "eta_max = 1 - (T_c / T_h)",
            },
            confidence: 0.98,
          },
        ],
        firstYearExplanation: {
          overview:
            "Heat engines turn temperature differences into motion, but nature always charges a waste-heat tax set by the Carnot ratio.",
          analogy:
            "Like a waterwheel that only spins because water falls from a higher level to a lower one.",
          whyItMatters:
            "Sets the universal ceiling for power plants, car engines, and refrigeration cycles.",
          prerequisiteTerms: [
            {
              term: "Entropy",
              plainDefinition: "A measure of how spread out thermal energy is in a system.",
            },
          ],
        },
        missingOrUnclearSections: ["not found"],
      };
      return out;
    }
    if (isImg) {
      const out: ImageUnderstandingOutput = {
        imageDescription: "Digital text-only lecture PDF with no embedded photographs or diagrams.",
        overallLegibility: "HIGH",
        transcribedText: [
          {
            region: "Page 1-2",
            text: "PHYS 204 Lecture 7 digital text extracted cleanly without OCR.",
            legibility: "clear",
            confidence: 0.98,
          },
        ],
        visualInterpretations: [],
        uncertainties: [],
      };
      return out;
    }
    if (isExt) {
      const out: InformationExtractionOutput = {
        dates: [
          {
            dateText: "October 14, 2026",
            event: "PHYS 204 Lecture 7: Thermodynamics & Carnot Heat Engines",
            status: "found",
            sourceReference: {
              location: "Page 1",
              region: "Header",
              quote: "Date: October 14, 2026",
            },
            confidence: 0.98,
          },
          {
            dateText: "October 28, 2026",
            event: "Midterm Exam 1 (Lectures 1-7, 25% of course grade)",
            status: "found",
            sourceReference: {
              location: "Page 2",
              region: "Section 4",
              quote: "Date: October 28, 2026",
            },
            confidence: 0.97,
          },
        ],
        deadlines: [
          {
            deliverable: "Problem Set 4 (Carnot cycles & entropy calculations)",
            dueDate: "October 21, 2026 at 17:00 via Gradescope",
            weightOrPenalty: "not found",
            status: "found",
            sourceReference: {
              location: "Page 2",
              region: "Section 4",
              quote:
                "Problem Set 4 (Carnot cycles & entropy calculations) is due October 21, 2026 at 17:00",
            },
            confidence: 0.98,
          },
        ],
        names: [
          {
            name: "Dr. Elena Vance",
            roleOrContext: "PHYS 204 Instructor (Rutherford 110)",
            status: "found",
            sourceReference: {
              location: "Page 1",
              region: "Header",
              quote: "Instructor: Dr. Elena Vance",
            },
            confidence: 0.99,
          },
        ],
        definitions: [
          {
            term: "Kelvin-Planck Statement",
            definition:
              "No cyclic heat engine can convert 100% of absorbed thermal energy from a single reservoir into mechanical work without rejecting waste heat to a cold sink.",
            status: "found",
            sourceReference: {
              location: "Page 1",
              region: "Section 2",
              quote: "Definition (Kelvin-Planck Statement): No cyclic heat engine can convert 100%",
            },
            confidence: 0.97,
          },
          {
            term: "Entropy",
            definition:
              "A state function measuring energy dispersal, defined reversibly as dS = dQ_rev / T.",
            status: "found",
            sourceReference: { location: "Page 1", region: "Section 2", quote: "dS = dQ_rev / T" },
            confidence: 0.97,
          },
        ],
        formulas: [
          {
            name: "First Law of Thermodynamics",
            expression: "dU = Q - W",
            variables: "dU: internal energy change, Q: heat absorbed, W: mechanical work output",
            status: "found",
            sourceReference: {
              location: "Page 1",
              region: "Section 1",
              quote: "Formula: dU = Q - W",
            },
            confidence: 0.99,
          },
          {
            name: "Carnot Efficiency",
            expression: "eta_max = 1 - (T_c / T_h)",
            variables:
              "T_c: cold reservoir Kelvin (300 K), T_h: hot reservoir Kelvin (600 K -> 50% / 0.50)",
            status: "found",
            sourceReference: {
              location: "Page 2",
              region: "Section 3",
              quote: "eta_max = 1 - (T_c / T_h)",
            },
            confidence: 0.98,
          },
        ],
        gradingCriteria: [
          {
            component: "Midterm Exam 1",
            weight: "25%",
            description: "Covers Lectures 1-7 on October 28, 2026.",
            status: "found",
            sourceReference: {
              location: "Page 2",
              region: "Section 4",
              quote: "counts for 25% of the course grade",
            },
            confidence: 0.96,
          },
        ],
        actionItems: [
          {
            action: "Submit Problem Set 4 on Gradescope",
            ownerOrAudience: "PHYS 204 Students",
            dueReference: "October 21, 2026 at 17:00",
            status: "found",
            sourceReference: {
              location: "Page 2",
              region: "Section 4",
              quote: "due October 21, 2026 at 17:00",
            },
            confidence: 0.98,
          },
        ],
        notFoundCategories: [],
        unclearFindings: [],
      };
      return out;
    }
  }

  if (slug === "scanned-pdf-syllabus") {
    if (isSum) {
      const out: DocumentSummarisationOutput = {
        shortSummary:
          "Scanned Fall 2026 syllabus for ECON 101 (Principles of Microeconomics) taught by Prof. Marcus Chen, detailing office hours, grading breakdown, exam dates, and late policy.",
        detailedSummary:
          "Transcribed via Vision/OCR from the printed handout: Prof. Marcus Chen holds office hours Tue/Thu 14:00 - 16:00 in Social Sciences 304 and uses Mankiw 9th Edition. Final grades are split between Weekly Problem Sets (20%), Midterm Exam on Nov 5 (30%), and Final Exam on Dec 16 (50%). Late work incurs a 15% penalty per day, lab attendance is required, and a midterm review session is set for Nov 3.",
        keyPoints: [
          {
            title: "Instructor & Office Hours",
            detail:
              "Prof. Marcus Chen meets students Tue/Thu 14:00 - 16:00 in Social Sciences 304.",
            sourceReference: {
              location: "Page 1",
              region: "Top header",
              quote: "INSTRUCTOR: PROF. MARCUS CHEN",
            },
            confidence: 0.91,
          },
          {
            title: "Grading Weights & Exam Dates",
            detail: "Problem Sets 20%, Midterm Exam 30% (Nov 5), and Final Exam 50% (Dec 16).",
            sourceReference: {
              location: "Page 1",
              region: "Middle section",
              quote: "MIDTERM EXAM (NOV 5): 30%",
            },
            confidence: 0.9,
          },
        ],
        firstYearExplanation: {
          overview:
            "Your grade depends mostly on two exams (80% combined), so keeping up with weekly problem sets is essential.",
          analogy: "Think of weekly problem sets as practice drills before the two big matches.",
          whyItMatters: "Missing deadlines costs 15% per day, quickly eroding an A into a B.",
          prerequisiteTerms: [
            {
              term: "Microeconomics",
              plainDefinition: "The study of how individuals and firms make resource decisions.",
            },
          ],
        },
        missingOrUnclearSections: [
          "Slight scanner softness along lower margin; all primary text legible.",
        ],
      };
      return out;
    }
    if (isImg) {
      const out: ImageUnderstandingOutput = {
        imageDescription:
          "Flatbed scan of a single-page printed ECON 101 Microeconomics syllabus handout.",
        overallLegibility: "MEDIUM",
        transcribedText: [
          {
            region: "Upper section",
            text: "ECON 101 - MICROECONOMICS SYLLABUS. INSTRUCTOR: PROF. MARCUS CHEN. OFFICE HOURS: TUE/THU 14:00 - 16:00. ROOM: SOCIAL SCIENCES 304. TEXTBOOK: MANKIW 9TH EDITION.",
            legibility: "clear",
            confidence: 0.92,
          },
          {
            region: "Middle section",
            text: "GRADING BREAKDOWN: PROBLEM SETS (WEEKLY): 20%, MIDTERM EXAM (NOV 5): 30%, FINAL EXAM (DEC 16): 50%.",
            legibility: "clear",
            confidence: 0.91,
          },
          {
            region: "Lower section",
            text: "LATE WORK PENALTY: 15% PER DAY. ATTENDANCE REQUIRED FOR LABS. MIDTERM REVIEW SESSION: NOV 3.",
            legibility: "clear",
            confidence: 0.87,
          },
        ],
        visualInterpretations: [],
        uncertainties: [
          {
            region: "Lower scan border",
            issue: "Mild optical softness from 300DPI flatbed scan",
            reason:
              "Minor flatbed scan softness along lower margin; primary dates and weights remain readable.",
          },
        ],
      };
      return out;
    }
    if (isExt) {
      const out: InformationExtractionOutput = {
        dates: [
          {
            dateText: "Nov 3",
            event: "Midterm Review Session",
            status: "found",
            sourceReference: {
              location: "Page 1",
              region: "Policies",
              quote: "MIDTERM REVIEW SESSION: NOV 3",
            },
            confidence: 0.89,
          },
        ],
        deadlines: [
          {
            deliverable: "Midterm Exam",
            dueDate: "Nov 5",
            weightOrPenalty: "30% of final grade",
            status: "found",
            sourceReference: {
              location: "Page 1",
              region: "Grading",
              quote: "MIDTERM EXAM (NOV 5): 30%",
            },
            confidence: 0.92,
          },
          {
            deliverable: "Final Exam",
            dueDate: "Dec 16",
            weightOrPenalty: "50% of final grade",
            status: "found",
            sourceReference: {
              location: "Page 1",
              region: "Grading",
              quote: "FINAL EXAM (DEC 16): 50%",
            },
            confidence: 0.92,
          },
        ],
        names: [
          {
            name: "Prof. Marcus Chen",
            roleOrContext:
              "ECON 101 Instructor — Office Hours Tue/Thu 14:00 - 16:00, Social Sciences 304",
            status: "found",
            sourceReference: {
              location: "Page 1",
              region: "Header",
              quote: "INSTRUCTOR: PROF. MARCUS CHEN",
            },
            confidence: 0.93,
          },
        ],
        definitions: [],
        formulas: [],
        gradingCriteria: [
          {
            component: "Problem Sets (Weekly)",
            weight: "20%",
            description: "Weekly microeconomics assignments; 15% per day late penalty.",
            status: "found",
            sourceReference: {
              location: "Page 1",
              region: "Grading",
              quote: "PROBLEM SETS (WEEKLY): 20%",
            },
            confidence: 0.91,
          },
          {
            component: "Late Work Policy",
            weight: "15% per day",
            description: "Late work incurs a 15% penalty per day.",
            status: "found",
            sourceReference: {
              location: "Page 1",
              region: "Policies",
              quote: "LATE WORK PENALTY: 15% PER DAY",
            },
            confidence: 0.9,
          },
        ],
        actionItems: [
          {
            action: "Attend weekly labs and obtain Mankiw 9th Edition",
            ownerOrAudience: "ECON 101 Students",
            dueReference: "Fall Semester 2026",
            status: "found",
            sourceReference: {
              location: "Page 1",
              region: "Policies",
              quote: "ATTENDANCE REQUIRED FOR LABS",
            },
            confidence: 0.88,
          },
        ],
        notFoundCategories: ["definitions", "formulas"],
        unclearFindings: [],
      };
      return out;
    }
  }

  if (slug === "docx-assignment-brief") {
    if (isSum) {
      const out: DocumentSummarisationOutput = {
        shortSummary:
          "CS 310 Assignment 2 brief by Dr. Priya Subramanian outlines a 5-node Raft consensus implementation worth 20% of the course grade across three phased milestones.",
        detailedSummary:
          "Students build leader election, heartbeat RPCs, and replicated logs across Milestone A (Design Document, 15%, due November 2, 2026 at 23:59), Milestone B (Leader Election & Split-Vote Recovery, 35%, due November 11, 2026), and Milestone C (Final Log Replication & Evaluation Report, 50%, due November 20, 2026). Late submissions lose 10% per 24 hours up to 48 hours maximum. Teams of 2 must register on Canvas before October 29, 2026.",
        keyPoints: [
          {
            title: "Three Staged Raft Milestones",
            detail:
              "Design Document (15%, Nov 2), Leader Election (35%, Nov 11), and Final Log Replication (50%, Nov 20).",
            sourceReference: {
              location: "Section 2",
              region: "Milestones",
              quote: "Due November 2, 2026 at 23:59",
            },
            confidence: 0.99,
          },
          {
            title: "Late Policy & Team Action Items",
            detail:
              "10% deduction per 24 hours up to 48 hours; register 2-person team on Canvas before October 29, 2026.",
            sourceReference: {
              location: "Section 3",
              region: "Late Policy",
              quote: "lose 10% per 24 hours past the deadline, up to a maximum of 48 hours",
            },
            confidence: 0.98,
          },
        ],
        firstYearExplanation: {
          overview:
            "You are building 5 networked servers that agree on a shared log even if connections temporarily drop.",
          analogy:
            "Like 5 group-project teammates voting on one leader to write the official notes so nobody edits conflicting copies.",
          whyItMatters:
            "Consensus algorithms power cloud databases and distributed infrastructure.",
          prerequisiteTerms: [
            {
              term: "Network Partition",
              plainDefinition:
                "A failure that splits servers into isolated groups that cannot message each other.",
            },
          ],
        },
        missingOrUnclearSections: ["not found"],
      };
      return out;
    }
    if (isImg) {
      const out: ImageUnderstandingOutput = {
        imageDescription: "Text-only DOCX assignment brief with no embedded images.",
        overallLegibility: "HIGH",
        transcribedText: [],
        visualInterpretations: [],
        uncertainties: [],
      };
      return out;
    }
    if (isExt) {
      const out: InformationExtractionOutput = {
        dates: [
          {
            dateText: "October 29, 2026",
            event: "2-person team registration deadline on Canvas",
            status: "found",
            sourceReference: {
              location: "Section 4",
              region: "Action Items",
              quote: "Register your 2-person team on Canvas before October 29, 2026",
            },
            confidence: 0.98,
          },
        ],
        deadlines: [
          {
            deliverable: "Milestone A — Architecture Design Document",
            dueDate: "November 2, 2026 at 23:59 via Canvas",
            weightOrPenalty: "15% of assignment",
            status: "found",
            sourceReference: {
              location: "Section 2",
              region: "Milestone A",
              quote:
                "Architecture Design Document (15% of assignment): Due November 2, 2026 at 23:59",
            },
            confidence: 0.99,
          },
          {
            deliverable: "Milestone B — Leader Election & Split-Vote Recovery",
            dueDate: "November 11, 2026 at 23:59",
            weightOrPenalty: "35% of assignment",
            status: "found",
            sourceReference: {
              location: "Section 2",
              region: "Milestone B",
              quote:
                "Leader Election & Split-Vote Recovery (35% of assignment): Due November 11, 2026 at 23:59",
            },
            confidence: 0.99,
          },
          {
            deliverable: "Milestone C — Final Log Replication & Evaluation Report",
            dueDate: "November 20, 2026 at 23:59",
            weightOrPenalty: "50% of assignment",
            status: "found",
            sourceReference: {
              location: "Section 2",
              region: "Milestone C",
              quote:
                "Final Log Replication & Evaluation Report (50% of assignment): Due November 20, 2026 at 23:59",
            },
            confidence: 0.99,
          },
        ],
        names: [
          {
            name: "Dr. Priya Subramanian",
            roleOrContext: "CS 310 Distributed Systems Instructor",
            status: "found",
            sourceReference: {
              location: "Section 1",
              region: "Header",
              quote: "Instructor: Dr. Priya Subramanian",
            },
            confidence: 0.99,
          },
        ],
        definitions: [],
        formulas: [],
        gradingCriteria: [
          {
            component: "Correctness & Automated Test Suite",
            weight: "60%",
            description: "Automated Raft consensus partition and replication tests.",
            status: "found",
            sourceReference: {
              location: "Section 3",
              region: "Rubric",
              quote: "Correctness & Automated Test Suite: 60%",
            },
            confidence: 0.98,
          },
          {
            component: "Late Submission Policy",
            weight: "10% per 24 hours (max 48 hours)",
            description:
              "Submissions lose 10% per 24 hours up to 48 hours late; zero credit thereafter.",
            status: "found",
            sourceReference: {
              location: "Section 3",
              region: "Late Policy",
              quote: "lose 10% per 24 hours past the deadline, up to a maximum of 48 hours late",
            },
            confidence: 0.98,
          },
        ],
        actionItems: [
          {
            action: "Register 2-person team on Canvas",
            ownerOrAudience: "CS 310 Teams",
            dueReference: "Before October 29, 2026",
            status: "found",
            sourceReference: {
              location: "Section 4",
              region: "Item 1",
              quote: "Register your 2-person team on Canvas before October 29, 2026",
            },
            confidence: 0.99,
          },
          {
            action: "Run make test-chaos before tagging release v1.0 in Git",
            ownerOrAudience: "CS 310 Teams",
            dueReference: "Before final submission",
            status: "found",
            sourceReference: {
              location: "Section 4",
              region: "Item 2",
              quote: "Run the deterministic chaos test harness (make test-chaos)",
            },
            confidence: 0.97,
          },
        ],
        notFoundCategories: ["definitions", "formulas"],
        unclearFindings: [],
      };
      return out;
    }
  }

  if (slug === "pptx-slides-with-diagrams") {
    if (isSum) {
      const out: DocumentSummarisationOutput = {
        shortSummary:
          "DATA 220 Week 8 slides by Dr. Hannah Lindqvist explain classification metrics (Precision, Recall, F1), diagnosing overfitting from training/validation loss curves, and regularization.",
        detailedSummary:
          "Slide 1 announces Quiz 3 on November 14, 2026. Slide 2 defines Precision, Recall, and F1 = 2 * (Precision * Recall) / (Precision + Recall) for imbalanced datasets. Slide 3 includes a Training vs. Validation Loss chart showing optimal early stopping at Epoch 12 (Validation Loss = 0.24, Training Loss = 0.19) before validation loss diverges to 0.68 at Epoch 20 (training loss 0.06). Slide 4 recommends L2 weight decay (lambda = 0.001) or Dropout (p = 0.3) and sets Lab 6 due November 18, 2026.",
        keyPoints: [
          {
            title: "F1 Score for Imbalanced Classification",
            detail:
              "F1 = 2 * (Precision * Recall) / (Precision + Recall) balances false positives and false negatives.",
            sourceReference: {
              location: "Slide 2",
              region: "Bullet 3",
              quote: "F1 = 2 * (Precision * Recall) / (Precision + Recall)",
            },
            confidence: 0.98,
          },
          {
            title: "Loss Curve Early Stopping (Slide 3 Chart)",
            detail:
              "Optimal early stopping occurs at Epoch 12 (Validation Loss 0.24 vs Training Loss 0.19); overfitting escalates through Epoch 20 (Validation Loss 0.68 vs Training Loss 0.06).",
            sourceReference: {
              location: "Slide 3",
              region: "Chart",
              quote: "Optimal Early Stopping point occurs at Epoch 12 (Validation Loss = 0.24",
            },
            confidence: 0.96,
          },
        ],
        firstYearExplanation: {
          overview:
            "Training longer eventually makes a model memorize training noise instead of generalizing—early stopping halts right when validation error bottoms out.",
          analogy:
            "Like memorizing past exam answer keys instead of learning the method: your practice score hits 100%, but your score on unseen questions gets worse.",
          whyItMatters:
            "Prevents shipping models that look great in notebooks but fail on real-world data.",
          prerequisiteTerms: [
            {
              term: "Overfitting",
              plainDefinition:
                "When a model memorizes training examples so closely that validation accuracy degrades.",
            },
          ],
        },
        missingOrUnclearSections: ["not found"],
      };
      return out;
    }
    if (isImg) {
      const out: ImageUnderstandingOutput = {
        imageDescription:
          "Slide 3 embedded line chart plotting Training Loss vs. Validation Loss across Epochs 1 to 20.",
        overallLegibility: "HIGH",
        transcribedText: [
          {
            region: "Chart Title",
            text: "TRAINING VS VALIDATION LOSS BY EPOCH — OPTIMAL EARLY STOPPING: EPOCH 12 (VAL LOSS 0.24)",
            legibility: "clear",
            confidence: 0.97,
          },
        ],
        visualInterpretations: [
          {
            elementType: "chart",
            title: "Training vs. Validation Loss Curve",
            interpretation:
              "Both curves decline smoothly until Epoch 12 (Validation Loss = 0.24, Training Loss = 0.19). Beyond Epoch 12, Validation Loss climbs sharply to 0.68 at Epoch 20 while Training Loss falls to 0.06, demonstrating clear overfitting.",
            extractedRows: [
              ["Epoch", "Training Loss", "Validation Loss"],
              ["Epoch 12", "0.19", "0.24"],
              ["Epoch 20", "0.06", "0.68"],
            ],
            sourceRegion: "Slide 3 embedded chart",
            confidence: 0.96,
          },
        ],
        uncertainties: [],
      };
      return out;
    }
    if (isExt) {
      const out: InformationExtractionOutput = {
        dates: [
          {
            dateText: "November 14, 2026",
            event: "Quiz 3 covering Slides 1-4",
            status: "found",
            sourceReference: {
              location: "Slide 1",
              region: "Bullet 3",
              quote: "Quiz 3 scheduled for November 14, 2026",
            },
            confidence: 0.98,
          },
        ],
        deadlines: [
          {
            deliverable: "Lab 6 Overfitting Diagnostic Notebook",
            dueDate: "November 18, 2026",
            weightOrPenalty: "not found",
            status: "found",
            sourceReference: {
              location: "Slide 4",
              region: "Action Item",
              quote: "Submit Lab 6 Overfitting Diagnostic Notebook by November 18, 2026",
            },
            confidence: 0.97,
          },
        ],
        names: [
          {
            name: "Dr. Hannah Lindqvist",
            roleOrContext: "DATA 220 Lecturer",
            status: "found",
            sourceReference: {
              location: "Slide 1",
              region: "Bullet 1",
              quote: "Week 8 Lecture — Dr. Hannah Lindqvist",
            },
            confidence: 0.98,
          },
        ],
        definitions: [
          {
            term: "Regularization Controls",
            definition:
              "Apply L2 weight decay (lambda = 0.001) or Dropout (p = 0.3) when validation loss diverges.",
            status: "found",
            sourceReference: {
              location: "Slide 4",
              region: "Bullet 1",
              quote: "L2 weight decay (lambda = 0.001) or Dropout (p = 0.3)",
            },
            confidence: 0.97,
          },
        ],
        formulas: [
          {
            name: "F1 Score",
            expression: "F1 = 2 * (Precision * Recall) / (Precision + Recall)",
            variables: "Precision = TP/(TP+FP), Recall = TP/(TP+FN)",
            status: "found",
            sourceReference: {
              location: "Slide 2",
              region: "Bullet 3",
              quote: "F1 = 2 * (Precision * Recall) / (Precision + Recall)",
            },
            confidence: 0.99,
          },
        ],
        gradingCriteria: [],
        actionItems: [
          {
            action: "Submit Lab 6 Overfitting Diagnostic Notebook",
            ownerOrAudience: "DATA 220 Students",
            dueReference: "November 18, 2026",
            status: "found",
            sourceReference: {
              location: "Slide 4",
              region: "Bullet 3",
              quote: "Submit Lab 6 Overfitting Diagnostic Notebook by November 18, 2026",
            },
            confidence: 0.98,
          },
        ],
        notFoundCategories: ["gradingCriteria"],
        unclearFindings: [],
      };
      return out;
    }
  }

  if (slug === "blurry-whiteboard-timetable") {
    if (isSum) {
      const out: DocumentSummarisationOutput = {
        shortSummary:
          "Partially legible low-resolution whiteboard photo showing Week 9 lab/class slots (Mon Calc II Rm 204, Wed Chem Lab Rm B12, Thu Tutor Prof. Nair, Fri Quiz 2 Rm 204) with the Friday 14:00 seminar room smeared and cropped off.",
        detailedSummary:
          "Legible entries include Monday 09:00 Calc II in Room 204, Wednesday 13:30 Chem Lab in Room B12, Thursday 11:00 Tutor Prof. Nair, and Friday 10:00 Quiz 2 in Room 204. The bottom-right entry for the Friday 14:00 seminar room is heavily blurred, smeared, and partially cropped and is explicitly marked unclear without guessing.",
        keyPoints: [
          {
            title: "Legible Timetable Slots",
            detail:
              "Mon 09:00 Calc II (Rm 204), Wed 13:30 Chem Lab (Rm B12), Thu 11:00 Tutor Prof. Nair, Fri 10:00 Quiz 2 (Rm 204).",
            sourceReference: {
              location: "Image 1",
              region: "Left & center board",
              quote: "MON 09:00 CALC II RM 204 / FRI 10:00 QUIZ 2 RM 204",
            },
            confidence: 0.84,
          },
          {
            title: "Unclear Friday 14:00 Seminar Room",
            detail:
              "The bottom-right Friday 14:00 seminar room number is smeared and cropped off — marked unclear.",
            sourceReference: {
              location: "Image 1",
              region: "Bottom right",
              quote: "unclear (smeared and cropped)",
            },
            confidence: 0.45,
          },
        ],
        firstYearExplanation: {
          overview:
            "Four sessions this week are clear to put on your calendar, including Friday's Quiz 2 at 10:00 in Room 204, but you should verify Friday afternoon's seminar room with your TA.",
          analogy:
            "Like reading a foggy train board where departure times are clear on the left but the last platform number is wiped out.",
          whyItMatters: "Avoids walking into the wrong room based on a guessed number.",
          prerequisiteTerms: [
            {
              term: "OCR Uncertainty",
              plainDefinition:
                "Explicitly flagging unreadable pixels instead of guessing plausible digits.",
            },
          ],
        },
        missingOrUnclearSections: [
          "Bottom-right Friday 14:00 seminar room number is heavily blurred, smeared, and partially cut off (unclear).",
        ],
      };
      return out;
    }
    if (isImg) {
      const out: ImageUnderstandingOutput = {
        imageDescription:
          "Low-resolution (460x300px) slightly blurred classroom whiteboard timetable photo with glare and smudging across the bottom-right corner.",
        overallLegibility: "LOW",
        transcribedText: [
          {
            region: "Upper left",
            text: "WEEK 9 LAB TIMETABLE — MON 09:00 CALC II RM 204",
            legibility: "clear",
            confidence: 0.86,
          },
          {
            region: "Middle left",
            text: "WED 13:30 CHEM LAB RM B12; THU 11:00 TUTOR: PROF NAIR",
            legibility: "clear",
            confidence: 0.85,
          },
          {
            region: "Center left",
            text: "FRI 10:00 QUIZ 2 RM 204",
            legibility: "clear",
            confidence: 0.88,
          },
          {
            region: "Bottom right",
            text: "FRI 14:00 SEMINAR — room number unclear (smeared and cropped)",
            legibility: "unclear",
            confidence: 0.35,
          },
        ],
        visualInterpretations: [
          {
            elementType: "table",
            title: "Week 9 Whiteboard Timetable",
            interpretation:
              "Four legible weekly sessions on the left; bottom-right Friday 14:00 seminar room is smeared and cut off.",
            extractedRows: [
              ["Day/Time", "Session", "Location"],
              ["Mon 09:00", "Calc II", "Room 204"],
              ["Wed 13:30", "Chem Lab", "Room B12"],
              ["Thu 11:00", "Tutor: Prof. Nair", "not found"],
              ["Fri 10:00", "Quiz 2", "Room 204"],
              ["Fri 14:00", "Seminar", "unclear"],
            ],
            sourceRegion: "Full whiteboard",
            confidence: 0.72,
          },
        ],
        uncertainties: [
          {
            region: "Bottom right corner",
            issue: "Friday 14:00 seminar room number is unreadable",
            reason:
              "Heavy marker smudge, whiteboard glare, and edge cropping obscure the digits; marked unclear rather than fabricated.",
          },
        ],
      };
      return out;
    }
    if (isExt) {
      const out: InformationExtractionOutput = {
        dates: [
          {
            dateText: "Monday 09:00",
            event: "Calc II in Room 204",
            status: "found",
            sourceReference: {
              location: "Image 1",
              region: "Upper left",
              quote: "MON 09:00 CALC II RM 204",
            },
            confidence: 0.86,
          },
          {
            dateText: "Wednesday 13:30",
            event: "Chem Lab in Room B12",
            status: "found",
            sourceReference: {
              location: "Image 1",
              region: "Middle left",
              quote: "WED 13:30 CHEM LAB RM B12",
            },
            confidence: 0.85,
          },
        ],
        deadlines: [
          {
            deliverable: "Quiz 2 (Room 204)",
            dueDate: "Friday 10:00",
            weightOrPenalty: "not found",
            status: "found",
            sourceReference: {
              location: "Image 1",
              region: "Center left",
              quote: "FRI 10:00 QUIZ 2 RM 204",
            },
            confidence: 0.88,
          },
        ],
        names: [
          {
            name: "Prof. Nair",
            roleOrContext: "Thursday 11:00 Tutor",
            status: "found",
            sourceReference: {
              location: "Image 1",
              region: "Middle left",
              quote: "THU 11:00 TUTOR: PROF NAIR",
            },
            confidence: 0.84,
          },
        ],
        definitions: [],
        formulas: [],
        gradingCriteria: [],
        actionItems: [
          {
            action: "Verify Friday 14:00 seminar room (board entry is unclear / smeared / cropped)",
            ownerOrAudience: "Students",
            dueReference: "Before Friday 14:00",
            status: "unclear",
            sourceReference: {
              location: "Image 1",
              region: "Bottom right",
              quote: "FRI 14:00 SEMINAR — unclear",
            },
            confidence: 0.55,
          },
        ],
        notFoundCategories: ["definitions", "formulas", "gradingCriteria"],
        unclearFindings: [
          "Friday 14:00 seminar room number is smeared and cropped off in the bottom-right corner (unclear).",
        ],
      };
      return out;
    }
  }

  return null;
}

export function createScenarioMockAiService(slug: string) {
  const transport: AiProviderTransport = {
    mode: "mock",
    async generate(params: AiTransportCallParams) {
      await new Promise((r) => setTimeout(r, 25));
      const payload = buildOfflineMockPayloadForScenario(slug, params.operation);
      const text = payload
        ? JSON.stringify(payload)
        : typeof params.mockResponse === "string"
          ? params.mockResponse
          : JSON.stringify(params.mockResponse ?? {});
      const promptTokens = Math.max(120, Math.ceil(params.prompt.length / 4));
      const outputTokens = Math.max(80, Math.ceil(text.length / 4));
      return {
        text,
        model: params.model,
        usage: {
          promptTokens,
          outputTokens,
          totalTokens: promptTokens + outputTokens,
        },
      };
    },
  };

  return new AiService({
    apiKey: "",
    defaultModel: "gemini-2.5-flash",
    mockMode: true,
    defaultTimeoutMs: 15_000,
    defaultMaxRetries: 1,
    transport,
  });
}

export async function runSingleTestCase(
  slugOrId: string,
  db: PrismaClient = prisma,
  userId?: string
): Promise<{ testCase: TestCaseDTO; run: TestCaseRunDTO }> {
  await ensureTestCasesSeeded(db);

  const testCase = await db.testCase.findFirst({
    where: {
      OR: [{ slug: slugOrId }, { id: slugOrId }],
    },
  });

  if (!testCase) {
    throw new AppError("TEST_CASE_NOT_FOUND", `Test case "${slugOrId}" not found.`, 404);
  }

  const startedAt = Date.now();
  const sampleFullPath = resolveSampleFilePath(testCase.samplePath);
  const buffer = await fs.readFile(sampleFullPath);
  const ext = path.extname(testCase.sampleFilename);

  const doc = await db.document.create({
    data: {
      ...(userId ? { userId } : {}),
      title: `[Benchmark] ${testCase.title}`,
      originalFilename: testCase.sampleFilename,
      mimeType: testCase.mimeType,
      type: inferDocumentType(testCase.sampleFilename),
      sizeBytes: buffer.length,
      storagePath: "pending",
      status: "UPLOADED",
    },
  });

  const storagePath = await saveOriginalFile(doc.id, ext, buffer);
  await db.document.update({
    where: { id: doc.id },
    data: { storagePath },
  });

  const mockMode = isAiMockMode();
  const job = await createProcessingJob(doc.id, db);
  const completedJob = await executePipelineJob(job.id, {
    db,
    aiService: mockMode ? createScenarioMockAiService(testCase.slug) : undefined,
    skipAutomation: true,
  });

  const refreshedDoc = await db.document.findUnique({
    where: { id: doc.id },
    include: {
      sourceUnits: { orderBy: { unitIndex: "asc" } },
    },
  });

  const parsedSourceText = (refreshedDoc?.sourceUnits ?? []).map((u) => u.textContent).join("\n\n");

  const getStepOutput = <T>(stepKey: string): T | null => {
    const step = completedJob.steps.find((s) => s.stepKey === stepKey);
    return (step?.output as T | null) ?? null;
  };

  const groundTruthFacts = safeJsonParse<GroundTruthFact[]>(testCase.groundTruthFactsJson, []);
  const evaluation = evaluateTestCaseOutputs({
    groundTruthFacts,
    outputs: {
      summarisation: getStepOutput<DocumentSummarisationOutput>("SUMMARISATION"),
      imageUnderstanding: getStepOutput<ImageUnderstandingOutput>("IMAGE_UNDERSTANDING"),
      informationExtraction: getStepOutput<InformationExtractionOutput>("INFORMATION_EXTRACTION"),
    },
    parsedSourceText,
    pageCount: refreshedDoc?.pageCount ?? 1,
  });

  const totalTokens = completedJob.steps.reduce((acc, s) => acc + (s.totalTokens ?? 0), 0);
  const latencyMs = Math.max(1, Date.now() - startedAt);

  const savedRun = await db.testCaseRun.create({
    data: {
      testCaseId: testCase.id,
      documentId: doc.id,
      status: completedJob.status === "FAILED" ? "ERROR" : evaluation.status,
      mode: mockMode ? "mock" : "live",
      actualRoute: completedJob.routePath ?? testCase.expectedRoute,
      actualQuality: refreshedDoc?.qualityRating ?? null,
      accuracyScore: evaluation.accuracyScore,
      passedFacts: evaluation.passedFacts,
      totalFacts: evaluation.totalFacts,
      hallucinationCount: evaluation.hallucinationCount,
      latencyMs,
      totalTokens,
      factResultsJson: JSON.stringify(evaluation.factResults),
      hallucinationsJson: JSON.stringify(evaluation.hallucinations),
      diagnosticsJson: refreshedDoc?.diagnosticsJson ?? null,
      errorMessage: completedJob.errorMessage ?? null,
    },
  });

  const allCases = await listTestCases(db);
  const updatedCase = allCases.find((c) => c.id === testCase.id)!;

  return {
    testCase: updatedCase,
    run: mapRunToDTO(savedRun),
  };
}

export async function runAllTestCases(
  db: PrismaClient = prisma,
  userId?: string
): Promise<{ testCases: TestCaseDTO[]; runs: TestCaseRunDTO[] }> {
  await ensureTestCasesSeeded(db);
  const cases = await db.testCase.findMany({ orderBy: { orderIndex: "asc" } });

  const runs: TestCaseRunDTO[] = [];
  for (const tc of cases) {
    const result = await runSingleTestCase(tc.slug, db, userId);
    runs.push(result.run);
  }

  const testCases = await listTestCases(db);
  return { testCases, runs };
}
