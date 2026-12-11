import type { GroundTruthFact, TestCaseCategory } from "@/lib/test-cases/types";

export interface SeededTestCaseDefinition {
  slug: string;
  orderIndex: number;
  title: string;
  category: TestCaseCategory;
  description: string;
  sampleFilename: string;
  samplePath: string;
  mimeType: string;
  expectedRoute: "text" | "vision";
  expectedQuality: "READABLE" | "PARTIALLY_READABLE" | "POOR";
  groundTruthFacts: GroundTruthFact[];
}

export const BUILT_IN_TEST_CASES: SeededTestCaseDefinition[] = [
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
