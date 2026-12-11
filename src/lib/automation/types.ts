export interface AutomationSettingsDTO {
  id: string;
  enabled: boolean;
  autoCategoriseByCourse: boolean;
  defaultCategory: string;
  saveLocalOutputs: boolean;
  updateMasterSpreadsheet: boolean;
  syncGoogleSheets: boolean;
  googleSheetTabName: string;
  updatedAt: string;
}

export interface MasterSpreadsheetRow {
  filename: string;
  type: string;
  date: string;
  summary: string;
  keyDates: string;
  deadlines: string;
  confidence: string;
  verificationStatus: string;
}

export interface AutomationRunDTO {
  id: string;
  documentId: string | null;
  documentTitle: string;
  filename: string;
  documentType: string;
  category: string;
  outputDir: string | null;
  status: "SUCCEEDED" | "PARTIAL" | "FAILED" | "SKIPPED";
  localFilesStatus: string;
  spreadsheetStatus: string;
  googleSheetsStatus: string;
  filesWritten: string[];
  rowSummary: MasterSpreadsheetRow | null;
  triggeredBy: "pipeline" | "manual";
  durationMs: number;
  errorMessage: string | null;
  createdAt: string;
}

export interface OutputFileNode {
  name: string;
  relativePath: string;
  kind: "directory" | "file";
  sizeBytes?: number;
  updatedAt?: string;
  extension?: string;
  children?: OutputFileNode[];
}
