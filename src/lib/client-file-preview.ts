import type { DocumentFormat } from "@/lib/upload-validation";

export type ClientFilePreview =
  | {
      kind: "image";
      objectUrl: string;
      width?: number;
      height?: number;
    }
  | {
      kind: "pdf";
      pageCount: number;
      thumbnails: { pageNumber: number; dataUrl: string }[];
    }
  | {
      kind: "pptx";
      slideCount: number;
      embeddedMediaCount: number;
    }
  | {
      kind: "docx";
      estimatedPages?: number;
      embeddedMediaCount: number;
    };

async function previewImageFile(file: File): Promise<ClientFilePreview> {
  const objectUrl = URL.createObjectURL(file);

  const dims = await new Promise<{ width?: number; height?: number }>((resolve) => {
    const img = new window.Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({});
    img.src = objectUrl;
  });

  return {
    kind: "image",
    objectUrl,
    ...dims,
  };
}

async function previewPdfFile(file: File): Promise<ClientFilePreview> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(arrayBuffer),
  });

  const pdf = await loadingTask.promise;
  try {
    const pageCount = pdf.numPages;
    const pagesToRender = Math.min(pageCount, 3);
    const thumbnails: { pageNumber: number; dataUrl: string }[] = [];

    for (let pageNumber = 1; pageNumber <= pagesToRender; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const targetWidth = 144;
      const scale = Math.min(targetWidth / Math.max(baseViewport.width, 1), 1.5);
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));

      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
        thumbnails.push({
          pageNumber,
          dataUrl: canvas.toDataURL("image/jpeg", 0.78),
        });
      }

      page.cleanup();
    }

    return {
      kind: "pdf",
      pageCount,
      thumbnails,
    };
  } finally {
    await loadingTask.destroy();
  }
}

async function previewPptxFile(file: File): Promise<ClientFilePreview> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(file);

  const slideCount = Object.values(zip.files).filter(
    (entry) => !entry.dir && /^ppt\/slides\/slide\d+\.xml$/i.test(entry.name)
  ).length;

  const embeddedMediaCount = Object.values(zip.files).filter(
    (entry) => !entry.dir && entry.name.startsWith("ppt/media/")
  ).length;

  return {
    kind: "pptx",
    slideCount,
    embeddedMediaCount,
  };
}

async function previewDocxFile(file: File): Promise<ClientFilePreview> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(file);

  const embeddedMediaCount = Object.values(zip.files).filter(
    (entry) => !entry.dir && entry.name.startsWith("word/media/")
  ).length;

  let estimatedPages: number | undefined;
  const appXml = await zip.file("docProps/app.xml")?.async("string");
  if (appXml) {
    const match = appXml.match(/<Pages>(\d+)<\/Pages>/i);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > 0) {
        estimatedPages = parsed;
      }
    }
  }

  return {
    kind: "docx",
    estimatedPages,
    embeddedMediaCount,
  };
}

export async function generateClientFilePreview(
  file: File,
  format: DocumentFormat
): Promise<ClientFilePreview | null> {
  try {
    switch (format) {
      case "IMAGE":
        return await previewImageFile(file);
      case "PDF":
        return await previewPdfFile(file);
      case "PPTX":
        return await previewPptxFile(file);
      case "DOCX":
        return await previewDocxFile(file);
      default:
        return null;
    }
  } catch {
    return null;
  }
}
