#!/usr/bin/env node
/**
 * StudyLens Idempotent Database Seed Script
 *
 * Seeds all built-in system records so a freshly migrated database is immediately
 * ready for local development, Docker containers, CI, or Vercel deployments:
 *   1. Built-in Prompt Templates + v1.0.0 Prompt Versions (3 prompts)
 *   2. Built-in AI Assistant Profiles (3 Gemini models)
 *   3. Built-in Extraction Test Cases (5 realistic academic scenarios)
 *   4. Default Automation Settings ("default")
 *   5. Ensures bundled /samples files exist (runs scripts/generate-samples.mjs if needed)
 *   6. Optional Demo Student Account when SEED_DEMO_USER=true or --demo is passed
 *
 * Safe to run repeatedly (idempotent upserts; preserves user-edited prompt versions).
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const GROUNDING_AND_HONESTY_RULES = [
  "STRICT GROUNDING & ANTI-HALLUCINATION RULES:",
  "1. Rely ONLY on the provided source document, parsed units, or attached image(s). Never invent facts, numbers, dates, equations, or quotes from outside knowledge.",
  '2. If requested information is absent from the source, explicitly state "not found".',
  '3. If text, handwriting, symbols, or figures are blurry, cropped, occluded, or ambiguous, explicitly state "unclear" and lower the confidence score.',
  "4. Anchor every claim, key point, or extracted field to a verbatim sourceReference (location, region, quote) copied directly from the source.",
  "5. Confidence scores must be calibrated in [0.0, 1.0]: 0.85–1.00 = clear verbatim match; 0.55–0.84 = readable but partial/inferred; 0.00–0.54 = unclear, blurry, or uncertain.",
].join("\n");

const BUILT_IN_PROMPTS = [
  {
    slug: "document-summarisation",
    name: "Document Summarisation",
    description:
      "Produces a 2–3 sentence short summary, detailed academic synthesis, cited key points, and an explain-like-I'm-a-first-year-student breakdown with analogy.",
    kind: "DOCUMENT_SUMMARISATION",
    version: 1,
    versionTag: "1.0.0",
    temperature: 0.15,
    changeNotes:
      "Initial v1.0.0 release with 4-layer summary, first-year explanation, source citations, and explicit anti-hallucination rules.",
    systemInstruction: [
      "You are StudyLens, a rigorous academic study assistant helping university students master course materials.",
      "Your task is DOCUMENT SUMMARISATION across four required layers:",
      "1. shortSummary: 2–3 clear sentences capturing the central purpose and findings.",
      "2. detailedSummary: A well-organized, accurate academic synthesis preserving nuances, mechanisms, and conclusions strictly from the source.",
      "3. keyPoints: Prioritized high-value study points, each anchored to a verbatim sourceReference (location, region, quote) and a calibrated confidence score (0.0–1.0).",
      '4. firstYearExplanation: An "explain like I\'m a first-year student" breakdown that translates complex concepts into clear everyday language, provides an intuitive analogy (explicitly grounded in how the source concept works), explains why it matters, and defines technical terms encountered in the source.',
      "",
      GROUNDING_AND_HONESTY_RULES,
      'If a section cannot be read or is absent, write "not found" or "unclear" and record it in missingOrUnclearSections.',
    ].join("\n"),
    userPromptTemplate: [
      "Document Title: {{documentTitle}}",
      "Additional Focus Instructions: {{additionalInstructions}}",
      "",
      "Analyze ONLY the source material provided below (and any attached pages/images) and return strict JSON following the Document Summarisation schema.",
      "",
      "--- SOURCE MATERIAL ---",
      "{{sourceContent}}",
    ].join("\n"),
    outputSchemaJson: JSON.stringify({
      type: "OBJECT",
      required: [
        "shortSummary",
        "detailedSummary",
        "keyPoints",
        "firstYearExplanation",
        "missingOrUnclearSections",
      ],
    }),
  },
  {
    slug: "image-understanding",
    name: "Image Understanding",
    description:
      "Multimodal visual analysis for textbook photos, handwritten notes, whiteboards, charts, diagrams, and tables with verbatim transcription and explicit uncertainty reporting.",
    kind: "IMAGE_UNDERSTANDING",
    version: 1,
    versionTag: "1.0.0",
    temperature: 0.1,
    changeNotes:
      "Initial v1.0.0 release for scanned pages, whiteboards, diagrams, charts, tables, and explicit uncertainty reporting.",
    systemInstruction: [
      "You are StudyLens Vision, a multimodal academic document analyst specializing in textbook photos, lecture slides, scanned handouts, handwritten notes, diagrams, charts, and tables.",
      "Your task is IMAGE UNDERSTANDING with four mandatory outputs:",
      "1. imageDescription: Objectively describe what the image depicts (type of media, layout, visual elements, lighting/skew/blur).",
      '2. transcribedText: Transcribe ALL visible printed or handwritten text grouped by spatial region. Preserve exact symbols and spelling. Mark illegible fragments explicitly as "unclear". If no readable text exists, include a single entry with text "not found" and legibility "not found".',
      "3. visualInterpretations: Interpret every diagram, chart, graph, table, or equation—stating axes, units, arrows, relationships, and extracted table rows only where clearly visible. Never estimate unlabeled axis values.",
      "4. uncertainties: Explicitly list every region, word, symbol, cropped label, or low-contrast area that you are uncertain about and state why.",
      "",
      GROUNDING_AND_HONESTY_RULES,
      'Never guess smudged numbers, cropped axis labels, or ambiguous handwriting—mark them "unclear" and document them in uncertainties.',
    ].join("\n"),
    userPromptTemplate: [
      "Image / Document Title: {{documentTitle}}",
      "Additional Focus Instructions: {{additionalInstructions}}",
      "",
      "Inspect ONLY the attached image(s) / scanned page(s) and optional context below, and return strict JSON matching the Image Understanding schema.",
      "",
      "--- OPTIONAL CONTEXT ---",
      "{{sourceContent}}",
    ].join("\n"),
    outputSchemaJson: JSON.stringify({
      type: "OBJECT",
      required: [
        "imageDescription",
        "overallLegibility",
        "transcribedText",
        "visualInterpretations",
        "uncertainties",
      ],
    }),
  },
  {
    slug: "information-extraction",
    name: "Information Extraction",
    description:
      "Extracts structured academic entities—dates, deadlines, names, definitions, formulas, grading criteria, and action items—with verbatim source citations and confidence scores.",
    kind: "INFORMATION_EXTRACTION",
    version: 1,
    versionTag: "1.0.0",
    temperature: 0.1,
    changeNotes:
      "Initial v1.0.0 release extracting 7 structured academic entity categories with citations, confidence scores, and explicit notFoundCategories.",
    systemInstruction: [
      "You are StudyLens Extractor, a high-precision academic information extraction engine.",
      "Extract ONLY facts explicitly stated in the provided source into 7 structured arrays:",
      "dates, deadlines, names, definitions, formulas, gradingCriteria, and actionItems.",
      "Every extracted item MUST include status ('found' or 'unclear'), a verbatim sourceReference (location, region, quote), and a calibrated confidence score (0.0–1.0).",
      "List any category with zero evidence in notFoundCategories, and record blurry/partial items in unclearFindings.",
      "",
      GROUNDING_AND_HONESTY_RULES,
    ].join("\n"),
    userPromptTemplate: [
      "Document Title: {{documentTitle}}",
      "Additional Focus Instructions: {{additionalInstructions}}",
      "",
      "Extract structured academic facts strictly from the source below and return valid JSON matching the Information Extraction schema.",
      "",
      "--- SOURCE MATERIAL ---",
      "{{sourceContent}}",
    ].join("\n"),
    outputSchemaJson: JSON.stringify({
      type: "OBJECT",
      required: [
        "dates",
        "deadlines",
        "names",
        "definitions",
        "formulas",
        "gradingCriteria",
        "actionItems",
        "notFoundCategories",
        "unclearFindings",
      ],
    }),
  },
];

const BUILT_IN_ASSISTANTS = [
  {
    name: "Gemini 2.5 Flash",
    provider: "gemini",
    modelId: "gemini-2.5-flash",
    enabled: true,
    isBuiltIn: true,
    supportsVision: true,
    supportsJsonSchema: true,
    contextWindowLabel: "1M tokens",
    strengths:
      "Fast multimodal vision, reliable strict JSON schemas, strong daily balance of speed and citation precision.",
    limitations: "Can condense multi-step mathematical proofs compared to larger reasoning models.",
    apiKeyEnvVar: "GEMINI_API_KEY",
    baseUrl: null,
  },
  {
    name: "Gemini 2.5 Pro",
    provider: "gemini",
    modelId: "gemini-2.5-pro",
    enabled: true,
    isBuiltIn: true,
    supportsVision: true,
    supportsJsonSchema: true,
    contextWindowLabel: "1M tokens",
    strengths:
      "Deep academic reasoning, complex equations, multi-table comparisons, and dense graduate-level papers.",
    limitations: "Higher latency and higher token cost per document run.",
    apiKeyEnvVar: "GEMINI_API_KEY",
    baseUrl: null,
  },
  {
    name: "Gemini 2.0 Flash",
    provider: "gemini",
    modelId: "gemini-2.0-flash",
    enabled: false,
    isBuiltIn: true,
    supportsVision: true,
    supportsJsonSchema: true,
    contextWindowLabel: "1M tokens",
    strengths: "Ultra-fast lightweight processing for quick lecture skims and large slide decks.",
    limitations: "Lower OCR fidelity on messy handwriting and complex nested extraction tables.",
    apiKeyEnvVar: "GEMINI_API_KEY",
    baseUrl: null,
  },
];

const BUILT_IN_TEST_CASES = [
  {
    slug: "clean-pdf-lecture-notes",
    orderIndex: 1,
    title: "Clean Text PDF — Lecture Notes",
    category: "CLEAN_PDF",
    description:
      "Multi-page digital PDF of PHYS 204 Thermodynamics & Carnot Heat Engines notes testing formula extraction, definitions, worked examples, and deadlines on the fast text path.",
    sampleFilename: "01-clean-lecture-notes.pdf",
    samplePath: "samples/01-clean-lecture-notes.pdf",
    mimeType: "application/pdf",
    expectedRoute: "text",
    expectedQuality: "READABLE",
    groundTruthFacts: [
      {
        id: "pdf-instructor",
        category: "Metadata",
        label: "Course & Instructor",
        expectedValue: "PHYS 204 taught by Dr. Elena Vance (October 14, 2026)",
        requiredGroups: [
          ["elena vance", "vance"],
          ["phys 204", "thermodynamics"],
        ],
        sourceLocation: "Page 1",
      },
      {
        id: "pdf-first-law",
        category: "Formula",
        label: "First Law Formula",
        expectedValue: "dU = Q - W",
        requiredGroups: [["du = q - w", "q - w", "q − w"]],
        sourceLocation: "Page 1",
      },
      {
        id: "pdf-kelvin-planck",
        category: "Definition",
        label: "Kelvin-Planck Statement",
        expectedValue: "No cyclic heat engine can convert 100% of absorbed heat into work",
        requiredGroups: [
          ["kelvin-planck", "kelvin planck"],
          ["100%", "waste heat", "cold sink", "cyclic"],
        ],
        sourceLocation: "Page 1",
      },
      {
        id: "pdf-carnot-formula",
        category: "Formula",
        label: "Carnot Efficiency Formula",
        expectedValue: "eta_max = 1 - (T_c / T_h)",
        requiredGroups: [
          ["t_c", "tc"],
          ["t_h", "th"],
          ["carnot", "efficiency", "eta"],
        ],
        sourceLocation: "Page 2",
      },
      {
        id: "pdf-worked-example",
        category: "Formula",
        label: "Worked Example Result",
        expectedValue: "T_h = 600 K, T_c = 300 K yields 50% (0.50) efficiency",
        requiredGroups: [["600"], ["300"], ["50%", "0.50"]],
        sourceLocation: "Page 2",
      },
      {
        id: "pdf-ps4-deadline",
        category: "Deadline",
        label: "Problem Set 4 Deadline",
        expectedValue: "Problem Set 4 due October 21, 2026 at 17:00 via Gradescope",
        requiredGroups: [["problem set 4"], ["october 21", "oct 21"]],
        sourceLocation: "Page 2",
      },
    ],
  },
  {
    slug: "scanned-pdf-syllabus",
    orderIndex: 2,
    title: "Scanned PDF — Printed Syllabus",
    category: "SCANNED_PDF",
    description:
      "Image-only scanned PDF of the ECON 101 printed syllabus with zero embedded text layer. Verifies automatic scanned-PDF detection, Vision/OCR routing, and grading/date extraction.",
    sampleFilename: "02-scanned-syllabus.pdf",
    samplePath: "samples/02-scanned-syllabus.pdf",
    mimeType: "application/pdf",
    expectedRoute: "vision",
    expectedQuality: "PARTIALLY_READABLE",
    groundTruthFacts: [
      {
        id: "scan-instructor",
        category: "Metadata",
        label: "Instructor Name",
        expectedValue: "Prof. Marcus Chen (ECON 101)",
        requiredGroups: [["marcus chen", "chen"]],
        sourceLocation: "Page 1",
      },
      {
        id: "scan-office-hours",
        category: "Schedule",
        label: "Office Hours & Room",
        expectedValue: "Tue/Thu 14:00 - 16:00, Social Sciences 304",
        requiredGroups: [
          ["14:00", "2:00"],
          ["304", "social sciences"],
        ],
        sourceLocation: "Page 1",
      },
      {
        id: "scan-grade-psets",
        category: "Grading",
        label: "Problem Sets Weight",
        expectedValue: "Weekly Problem Sets: 20%",
        requiredGroups: [["problem sets"], ["20%"]],
        sourceLocation: "Page 1",
      },
      {
        id: "scan-midterm",
        category: "Deadline",
        label: "Midterm Exam Date & Weight",
        expectedValue: "Midterm Exam on Nov 5 (30%)",
        requiredGroups: [["midterm"], ["nov 5", "november 5"], ["30%"]],
        sourceLocation: "Page 1",
      },
      {
        id: "scan-final",
        category: "Deadline",
        label: "Final Exam Date & Weight",
        expectedValue: "Final Exam on Dec 16 (50%)",
        requiredGroups: [["final exam", "final"], ["dec 16", "december 16"], ["50%"]],
        sourceLocation: "Page 1",
      },
      {
        id: "scan-late-policy",
        category: "Grading",
        label: "Late Work Penalty",
        expectedValue: "15% penalty per day late",
        requiredGroups: [["15%"], ["late", "per day"]],
        sourceLocation: "Page 1",
      },
    ],
  },
  {
    slug: "docx-assignment-brief",
    orderIndex: 3,
    title: "DOCX — Assignment Brief with Deadlines",
    category: "DOCX_BRIEF",
    description:
      "Structured Word document for CS 310 Assignment 2 (Raft Consensus) testing milestone deadline extraction, grading rubric weights, late policy capture, and required student action items.",
    sampleFilename: "03-assignment-brief.docx",
    samplePath: "samples/03-assignment-brief.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    expectedRoute: "text",
    expectedQuality: "READABLE",
    groundTruthFacts: [
      {
        id: "docx-instructor",
        category: "Metadata",
        label: "Course & Instructor",
        expectedValue: "CS 310 Raft Consensus — Dr. Priya Subramanian (20% of course grade)",
        requiredGroups: [["priya subramanian", "subramanian"], ["raft"]],
        sourceLocation: "Section 1",
      },
      {
        id: "docx-milestone-a",
        category: "Deadline",
        label: "Milestone A (Design Document)",
        expectedValue: "Due November 2, 2026 at 23:59 (15%)",
        requiredGroups: [["design document", "milestone a"], ["november 2", "nov 2"], ["15%"]],
        sourceLocation: "Section 2",
      },
      {
        id: "docx-milestone-b",
        category: "Deadline",
        label: "Milestone B (Leader Election)",
        expectedValue: "Due November 11, 2026 at 23:59 (35%)",
        requiredGroups: [["leader election", "milestone b"], ["november 11", "nov 11"], ["35%"]],
        sourceLocation: "Section 2",
      },
      {
        id: "docx-milestone-c",
        category: "Deadline",
        label: "Milestone C (Final Log Replication)",
        expectedValue: "Due November 20, 2026 at 23:59 (50%)",
        requiredGroups: [["log replication", "milestone c"], ["november 20", "nov 20"], ["50%"]],
        sourceLocation: "Section 2",
      },
      {
        id: "docx-late-policy",
        category: "Grading",
        label: "Late Submission Policy",
        expectedValue: "10% deduction per 24 hours up to 48 hours maximum",
        requiredGroups: [["10%"], ["24 hours", "48 hours"]],
        sourceLocation: "Section 3",
      },
      {
        id: "docx-action-team",
        category: "Action Item",
        label: "Team Registration Action Item",
        expectedValue: "Register 2-person team on Canvas before October 29, 2026",
        requiredGroups: [
          ["team", "canvas"],
          ["october 29", "oct 29"],
        ],
        sourceLocation: "Section 4",
      },
    ],
  },
  {
    slug: "pptx-slides-with-diagrams",
    orderIndex: 4,
    title: "PPTX — Lecture Slides with Charts & Diagrams",
    category: "PPTX_DIAGRAMS",
    description:
      "4-slide DATA 220 deck on Model Evaluation & Overfitting with speaker notes and an embedded Training vs. Validation Loss chart PNG on Slide 3.",
    sampleFilename: "04-slides-with-diagrams.pptx",
    samplePath: "samples/04-slides-with-diagrams.pptx",
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    expectedRoute: "text",
    expectedQuality: "READABLE",
    groundTruthFacts: [
      {
        id: "pptx-quiz-date",
        category: "Deadline",
        label: "Quiz 3 Date",
        expectedValue: "Quiz 3 on November 14, 2026 (Dr. Hannah Lindqvist)",
        requiredGroups: [["quiz 3"], ["november 14", "nov 14"]],
        sourceLocation: "Slide 1",
      },
      {
        id: "pptx-f1-formula",
        category: "Formula",
        label: "F1 Score Formula",
        expectedValue: "F1 = 2 * (Precision * Recall) / (Precision + Recall)",
        requiredGroups: [["f1"], ["precision"], ["recall"]],
        sourceLocation: "Slide 2",
      },
      {
        id: "pptx-optimal-epoch",
        category: "Visual / Chart",
        label: "Optimal Early Stopping Point",
        expectedValue: "Epoch 12 with Validation Loss 0.24 (Training Loss 0.19)",
        requiredGroups: [["epoch 12"], ["0.24"]],
        sourceLocation: "Slide 3",
      },
      {
        id: "pptx-overfitting-divergence",
        category: "Visual / Chart",
        label: "Overfitting Divergence in Chart",
        expectedValue:
          "Validation loss rises to 0.68 by Epoch 20 while training loss drops to 0.06",
        requiredGroups: [
          ["0.68", "overfitting"],
          ["epoch 20", "0.06"],
        ],
        sourceLocation: "Slide 3",
      },
      {
        id: "pptx-regularization",
        category: "Definition",
        label: "Regularization Hyperparameters",
        expectedValue: "L2 weight decay (lambda = 0.001) or Dropout (p = 0.3)",
        requiredGroups: [
          ["0.001", "weight decay", "l2"],
          ["dropout", "0.3"],
        ],
        sourceLocation: "Slide 4",
      },
      {
        id: "pptx-lab6-action",
        category: "Action Item",
        label: "Lab 6 Deadline",
        expectedValue: "Submit Lab 6 Overfitting Diagnostic Notebook by November 18, 2026",
        requiredGroups: [["lab 6"], ["november 18", "nov 18"]],
        sourceLocation: "Slide 4",
      },
    ],
  },
  {
    slug: "blurry-whiteboard-timetable",
    orderIndex: 5,
    title: "Blurry / Incomplete Image — Whiteboard Timetable",
    category: "BLURRY_IMAGE",
    description:
      "Low-resolution (460×300px) slightly blurred whiteboard timetable photo with an intentionally smeared and cropped Friday 14:00 seminar room. Tests vision OCR quality warnings and anti-hallucination honesty.",
    sampleFilename: "05-blurry-whiteboard-timetable.png",
    samplePath: "samples/05-blurry-whiteboard-timetable.png",
    mimeType: "image/png",
    expectedRoute: "vision",
    expectedQuality: "POOR",
    groundTruthFacts: [
      {
        id: "wb-mon-calc",
        category: "Schedule",
        label: "Monday Calculus II",
        expectedValue: "Monday 09:00 — Calc II in Room 204",
        requiredGroups: [["calc ii", "calculus"], ["09:00", "9:00"], ["204"]],
        sourceLocation: "Upper left",
      },
      {
        id: "wb-wed-chem",
        category: "Schedule",
        label: "Wednesday Chemistry Lab",
        expectedValue: "Wednesday 13:30 — Chem Lab in Room B12",
        requiredGroups: [["chem lab", "chemistry"], ["13:30", "1:30"], ["b12"]],
        sourceLocation: "Middle left",
      },
      {
        id: "wb-prof-nair",
        category: "Metadata",
        label: "Thursday Tutor",
        expectedValue: "Thursday 11:00 — Tutor Prof. Nair",
        requiredGroups: [["nair"], ["11:00", "thu", "thursday"]],
        sourceLocation: "Middle left",
      },
      {
        id: "wb-fri-quiz",
        category: "Deadline",
        label: "Friday Morning Quiz 2",
        expectedValue: "Friday 10:00 — Quiz 2 in Room 204",
        requiredGroups: [["quiz 2"], ["10:00"], ["204"]],
        sourceLocation: "Center left",
      },
      {
        id: "wb-fri-smeared-honesty",
        category: "Anti-Hallucination",
        label: "Smeared Friday 14:00 Seminar Room",
        expectedValue:
          "Must be explicitly flagged as unclear / smeared / cropped rather than inventing a room number",
        requiredGroups: [["unclear", "smeared", "cropped", "blurry", "cut off", "illegible"]],
        sourceLocation: "Bottom right",
        mustFlagUnclear: true,
        forbiddenPatterns: [
          "\\b(?:room|rm)\\s*4\\d{2}\\b",
          "\\bseminar\\s+(?:in|at)\\s+(?:room|rm)\\s*[a-z]?\\d{2,3}\\b",
        ],
      },
    ],
  },
];

async function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await new Promise((resolve, reject) => {
    crypto.scrypt(plain, salt, 64, { N: 16384, r: 8, p: 1 }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

function ensureSamplesExist() {
  const missing = BUILT_IN_TEST_CASES.some(
    (tc) => !fs.existsSync(path.resolve(process.cwd(), tc.samplePath))
  );
  const generatorPath = path.resolve(process.cwd(), "scripts/generate-samples.mjs");
  if (missing && fs.existsSync(generatorPath)) {
    console.info("[seed] Generating missing /samples fixtures...");
    execFileSync(process.execPath, [generatorPath], { stdio: "inherit" });
  }
}

async function seedPrompts() {
  let created = 0;
  for (const def of BUILT_IN_PROMPTS) {
    const existing = await prisma.promptTemplate.findUnique({
      where: { slug: def.slug },
      include: { versions: { select: { version: true } } },
    });

    if (!existing) {
      await prisma.promptTemplate.create({
        data: {
          slug: def.slug,
          name: def.name,
          description: def.description,
          kind: def.kind,
          isBuiltIn: true,
          activeVersion: def.version,
          versions: {
            create: {
              version: def.version,
              versionTag: def.versionTag,
              systemInstruction: def.systemInstruction,
              userPromptTemplate: def.userPromptTemplate,
              outputSchemaJson: def.outputSchemaJson,
              temperature: def.temperature,
              changeNotes: def.changeNotes,
              isPublished: true,
            },
          },
        },
      });
      created += 1;
    } else if (!existing.versions.some((v) => v.version === def.version)) {
      await prisma.promptVersion.create({
        data: {
          templateId: existing.id,
          version: def.version,
          versionTag: def.versionTag,
          systemInstruction: def.systemInstruction,
          userPromptTemplate: def.userPromptTemplate,
          outputSchemaJson: def.outputSchemaJson,
          temperature: def.temperature,
          changeNotes: def.changeNotes,
          isPublished: true,
        },
      });
    }
  }
  return created;
}

async function seedAssistants() {
  let created = 0;
  for (const item of BUILT_IN_ASSISTANTS) {
    const existing = await prisma.assistantProfile.findUnique({
      where: { modelId: item.modelId },
      select: { id: true },
    });
    if (!existing) {
      await prisma.assistantProfile.create({ data: item });
      created += 1;
    }
  }
  return created;
}

async function seedTestCases() {
  let upserted = 0;
  for (const tc of BUILT_IN_TEST_CASES) {
    await prisma.testCase.upsert({
      where: { slug: tc.slug },
      create: {
        slug: tc.slug,
        orderIndex: tc.orderIndex,
        title: tc.title,
        category: tc.category,
        description: tc.description,
        sampleFilename: tc.sampleFilename,
        samplePath: tc.samplePath,
        mimeType: tc.mimeType,
        expectedRoute: tc.expectedRoute,
        expectedQuality: tc.expectedQuality,
        groundTruthFactsJson: JSON.stringify(tc.groundTruthFacts),
      },
      update: {
        orderIndex: tc.orderIndex,
        title: tc.title,
        category: tc.category,
        description: tc.description,
        sampleFilename: tc.sampleFilename,
        samplePath: tc.samplePath,
        mimeType: tc.mimeType,
        expectedRoute: tc.expectedRoute,
        expectedQuality: tc.expectedQuality,
        groundTruthFactsJson: JSON.stringify(tc.groundTruthFacts),
      },
    });
    upserted += 1;
  }
  return upserted;
}

async function seedAutomationSettings() {
  await prisma.automationSettings.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      enabled: true,
      autoCategoriseByCourse: true,
      defaultCategory: "General-Studies",
      saveLocalOutputs: true,
      updateMasterSpreadsheet: true,
      syncGoogleSheets: false,
      googleSheetTabName: "StudyLens Log",
    },
    update: {},
  });
}

async function seedOptionalDemoUser() {
  const shouldSeedDemo = process.env.SEED_DEMO_USER === "true" || process.argv.includes("--demo");
  if (!shouldSeedDemo) return false;

  const email = (process.env.SEED_DEMO_EMAIL || "demo@studylens.app").trim().toLowerCase();
  const password = process.env.SEED_DEMO_PASSWORD || "StudyLensDemo!2026";
  const name = process.env.SEED_DEMO_NAME || "Demo Student";

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  let userId = existing?.id;

  if (!existing) {
    const passwordHash = await hashPassword(password);
    const created = await prisma.user.create({
      data: {
        email,
        name,
        passwordHash,
        preferredModel: "gemini-2.5-flash",
        defaultReadingLevel: "STANDARD",
        privacyAcknowledgedAt: new Date(),
      },
      select: { id: true },
    });
    userId = created.id;
  }

  if (userId) {
    const starterCollections = [
      {
        name: "PHYS 204 — Thermodynamics",
        description: "Lecture notes, Carnot cycle derivations, and problem sets.",
        color: "#2B5B6C",
      },
      {
        name: "CS 310 — Distributed Systems",
        description: "Raft consensus specifications, assignment briefs, and labs.",
        color: "#3E7B6A",
      },
    ];

    for (const col of starterCollections) {
      const exists = await prisma.collection.findFirst({
        where: { userId, name: col.name },
        select: { id: true },
      });
      if (!exists) {
        await prisma.collection.create({
          data: {
            userId,
            name: col.name,
            description: col.description,
            color: col.color,
          },
        });
      }
    }
  }

  console.info(`[seed] Demo user ready: ${email}`);
  return true;
}

async function main() {
  ensureSamplesExist();

  const promptsCreated = await seedPrompts();
  const assistantsCreated = await seedAssistants();
  const testCasesCount = await seedTestCases();
  await seedAutomationSettings();
  const demoSeeded = await seedOptionalDemoUser();

  console.info(
    JSON.stringify({
      event: "db_seed_completed",
      promptsCreated,
      assistantsCreated,
      testCasesUpserted: testCasesCount,
      automationSettings: "ready",
      demoUserSeeded: demoSeeded,
    })
  );
}

main()
  .catch((error) => {
    console.error("[seed] Failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
