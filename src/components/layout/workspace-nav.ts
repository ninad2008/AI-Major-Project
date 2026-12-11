import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  FilePlus2,
  Library,
  FlaskConical,
  ClipboardCheck,
  GitBranch,
  Zap,
  Settings,
} from "lucide-react";

export interface WorkspaceNavItem {
  href: string;
  label: string;
  shortLabel: string;
  description: string;
  icon: LucideIcon;
  group: "study" | "studio" | "workspace";
}

export const WORKSPACE_NAV_ITEMS: WorkspaceNavItem[] = [
  {
    href: "/dashboard",
    label: "Dashboard",
    shortLabel: "Dashboard",
    description: "Overview of your readings, verification progress, and recent activity",
    icon: LayoutDashboard,
    group: "study",
  },
  {
    href: "/documents/new",
    label: "New Document",
    shortLabel: "Upload",
    description: "Upload PDFs, Word docs, slides, or scanned images for extraction",
    icon: FilePlus2,
    group: "study",
  },
  {
    href: "/library",
    label: "Library",
    shortLabel: "Library",
    description: "Browse, search, and organize course documents and collections",
    icon: Library,
    group: "study",
  },
  {
    href: "/prompt-lab",
    label: "Prompt Lab",
    shortLabel: "Prompts",
    description: "Craft and compare extraction prompts and explanation depth templates",
    icon: FlaskConical,
    group: "studio",
  },
  {
    href: "/test-cases",
    label: "Test Cases",
    shortLabel: "Tests",
    description: "Benchmark citation accuracy and OCR legibility on academic samples",
    icon: ClipboardCheck,
    group: "studio",
  },
  {
    href: "/workflow",
    label: "Workflow",
    shortLabel: "Workflow",
    description: "Design multi-step study pipelines from ingestion to verified export",
    icon: GitBranch,
    group: "studio",
  },
  {
    href: "/automation",
    label: "Automation",
    shortLabel: "Automate",
    description: "Configure rules for auto-tagging courses, scans, and scheduled exports",
    icon: Zap,
    group: "studio",
  },
  {
    href: "/settings",
    label: "Settings",
    shortLabel: "Settings",
    description: "Manage Gemini model defaults, storage limits, and workspace preferences",
    icon: Settings,
    group: "workspace",
  },
];

export const WORKSPACE_NAV_GROUPS: {
  id: WorkspaceNavItem["group"];
  label: string;
}[] = [
  { id: "study", label: "Study" },
  { id: "studio", label: "AI Studio & Pipelines" },
  { id: "workspace", label: "Workspace" },
];

export function findNavItem(pathname: string): WorkspaceNavItem | undefined {
  return WORKSPACE_NAV_ITEMS.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`)
  );
}
