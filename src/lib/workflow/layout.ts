import type { WorkflowStageId } from "@/lib/workflow/types";

export const WORKFLOW_NODE_WIDTH = 228;
export const WORKFLOW_NODE_HEIGHT = 128;

export const DEFAULT_NODE_POSITIONS: Record<WorkflowStageId, { x: number; y: number }> = {
  upload: { x: 0, y: 168 },
  parse: { x: 276, y: 168 },
  route: { x: 552, y: 168 },
  summarise: { x: 856, y: 0 },
  image_understand: { x: 856, y: 168 },
  extract: { x: 856, y: 336 },
  validate: { x: 1160, y: 168 },
  verify: { x: 1436, y: 168 },
  save: { x: 1712, y: 168 },
};

export interface WorkflowEdgeSpec {
  id: string;
  source: WorkflowStageId;
  target: WorkflowStageId;
  label?: string;
}

export const WORKFLOW_EDGES: WorkflowEdgeSpec[] = [
  { id: "e-upload-parse", source: "upload", target: "parse" },
  { id: "e-parse-route", source: "parse", target: "route" },
  { id: "e-route-summarise", source: "route", target: "summarise", label: "Text / Vision" },
  { id: "e-route-image", source: "route", target: "image_understand", label: "Vision OCR" },
  { id: "e-route-extract", source: "route", target: "extract", label: "Structured" },
  { id: "e-summarise-validate", source: "summarise", target: "validate" },
  { id: "e-image-validate", source: "image_understand", target: "validate" },
  { id: "e-extract-validate", source: "extract", target: "validate" },
  { id: "e-validate-verify", source: "validate", target: "verify" },
  { id: "e-verify-save", source: "verify", target: "save" },
];
