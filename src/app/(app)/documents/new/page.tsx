import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { getServerEnv } from "@/lib/env";
import { requirePageUser } from "@/lib/auth-session";
import { NewDocumentUploader } from "@/components/upload/new-document-uploader";
import { DemoUploadBanner } from "@/components/upload/demo-preloaded-samples-card";

export const metadata: Metadata = {
  title: "New Document",
  description:
    "Upload PDFs, Word documents, presentation slides, and scanned images for structured parsing and multimodal verification.",
};

export const dynamic = "force-dynamic";

export default async function NewDocumentPage() {
  const user = await requirePageUser("/documents/new");
  const [collections, env] = await Promise.all([
    prisma.collection.findMany({
      where: { userId: user.id },
      orderBy: { name: "asc" },
      include: { _count: { select: { documents: true } } },
    }),
    Promise.resolve(getServerEnv()),
  ]);

  return (
    <>
      <DemoUploadBanner />
      <NewDocumentUploader
        initialCollections={collections}
        maxUploadSizeMb={env.MAX_UPLOAD_SIZE_MB}
      />
    </>
  );
}
