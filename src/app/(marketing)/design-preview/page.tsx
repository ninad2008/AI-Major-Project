import type { Metadata } from "next";
import { PreviewShowcase } from "@/components/design-preview/preview-showcase";

export const metadata: Metadata = {
  title: "Design System Preview",
  description:
    "Interactive showcase of StudyLens typography, color tokens, light/dark modes, and WCAG AA reusable UI components.",
};

export default function DesignPreviewPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <PreviewShowcase />
    </div>
  );
}
