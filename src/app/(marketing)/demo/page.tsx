import type { Metadata } from "next";
import { InteractiveSampleDemo } from "@/components/marketing/interactive-sample-demo";

export const metadata: Metadata = {
  title: "Try Sample Document",
  description:
    "Explore StudyLens interactively on a real multi-page thermodynamics lecture PDF with source-highlighted citations and adaptive reading levels.",
};

export default function DemoPage() {
  return <InteractiveSampleDemo />;
}
