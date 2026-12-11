import {
  DEFAULT_NODE_POSITIONS,
  WORKFLOW_EDGES,
  WORKFLOW_NODE_HEIGHT,
  WORKFLOW_NODE_WIDTH,
} from "@/lib/workflow/layout";
import type { WorkflowSnapshotDTO, WorkflowStageId } from "@/lib/workflow/types";

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function categoryAccent(
  category: string,
  isDark: boolean
): { bg: string; stroke: string; text: string } {
  switch (category) {
    case "intake":
      return isDark
        ? { bg: "#1B2A2C", stroke: "#52AFB5", text: "#7CD2D7" }
        : { bg: "#EDF5F5", stroke: "#1B5E63", text: "#1B5E63" };
    case "routing":
      return isDark
        ? { bg: "#2B2518", stroke: "#E0A54B", text: "#F2C374" }
        : { bg: "#FEF6E7", stroke: "#B4690E", text: "#924E06" };
    case "ai":
      return isDark
        ? { bg: "#1E2236", stroke: "#818CF8", text: "#A5B4FC" }
        : { bg: "#EEF2FF", stroke: "#4F46E5", text: "#3730A3" };
    case "quality":
      return isDark
        ? { bg: "#182A22", stroke: "#34D399", text: "#6EE7B7" }
        : { bg: "#ECFDF5", stroke: "#059669", text: "#047857" };
    case "export":
    default:
      return isDark
        ? { bg: "#22242A", stroke: "#52AFB5", text: "#52AFB5" }
        : { bg: "#F3F6F7", stroke: "#1B5E63", text: "#1B5E63" };
  }
}

export function buildWorkflowSvgString(
  snapshot: WorkflowSnapshotDTO,
  customPositions?: Partial<Record<WorkflowStageId, { x: number; y: number }>>,
  options: { isDark?: boolean } = {}
): string {
  const isDark = Boolean(options.isDark);
  const posMap = new Map<WorkflowStageId, { x: number; y: number }>();

  for (const stage of snapshot.stages) {
    const pos = customPositions?.[stage.id] ?? DEFAULT_NODE_POSITIONS[stage.id];
    posMap.set(stage.id, pos);
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const pos of posMap.values()) {
    minX = Math.min(minX, pos.x);
    minY = Math.min(minY, pos.y);
    maxX = Math.max(maxX, pos.x + WORKFLOW_NODE_WIDTH);
    maxY = Math.max(maxY, pos.y + WORKFLOW_NODE_HEIGHT);
  }

  const padX = 56;
  const headerH = 88;
  const padBottom = 48;
  const width = Math.max(960, Math.round(maxX - minX + padX * 2));
  const height = Math.max(520, Math.round(maxY - minY + headerH + padBottom));
  const offsetX = padX - minX;
  const offsetY = headerH - minY;

  const canvasBg = isDark ? "#111415" : "#FAF9F6";
  const cardBg = isDark ? "#171B1D" : "#FFFFFF";
  const cardBorder = isDark ? "#2A3134" : "#E2E4E6";
  const ink = isDark ? "#F3F5F6" : "#181C1E";
  const muted = isDark ? "#9CA6AA" : "#606B70";
  const edgeStroke = isDark ? "#4B585E" : "#94A3A8";
  const primary = isDark ? "#52AFB5" : "#1B5E63";

  const edgesSvg = WORKFLOW_EDGES.map((edge) => {
    const s = posMap.get(edge.source);
    const t = posMap.get(edge.target);
    if (!s || !t) return "";
    const x1 = s.x + offsetX + WORKFLOW_NODE_WIDTH;
    const y1 = s.y + offsetY + WORKFLOW_NODE_HEIGHT / 2;
    const x2 = t.x + offsetX;
    const y2 = t.y + offsetY + WORKFLOW_NODE_HEIGHT / 2;
    const dx = Math.max(40, Math.abs(x2 - x1) * 0.5);
    const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
    const labelX = (x1 + x2) / 2;
    const labelY = (y1 + y2) / 2 - 8;

    return `<g>
      <path d="${d}" fill="none" stroke="${edgeStroke}" stroke-width="2" marker-end="url(#arrow)" />
      ${
        edge.label
          ? `<rect x="${labelX - 38}" y="${labelY - 11}" width="76" height="16" rx="4" fill="${canvasBg}" stroke="${cardBorder}" stroke-width="1"/>
             <text x="${labelX}" y="${labelY}" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="9.5" fill="${muted}">${escapeXml(edge.label)}</text>`
          : ""
      }
    </g>`;
  }).join("\n");

  const nodesSvg = snapshot.stages
    .map((stage) => {
      const pos = posMap.get(stage.id);
      if (!pos) return "";
      const x = pos.x + offsetX;
      const y = pos.y + offsetY;
      const accent = categoryAccent(stage.category, isDark);
      const failColor =
        stage.failureRatePct >= 15 ? "#DC2626" : stage.failureRatePct > 0 ? "#D97706" : "#059669";
      const avgLabel = stage.avgLatencyMs !== null ? `${stage.avgLatencyMs}ms` : "—";

      return `<g transform="translate(${x}, ${y})">
        <rect width="${WORKFLOW_NODE_WIDTH}" height="${WORKFLOW_NODE_HEIGHT}" rx="12" fill="${cardBg}" stroke="${cardBorder}" stroke-width="1.5" />
        <rect x="0" y="0" width="${WORKFLOW_NODE_WIDTH}" height="6" rx="3" fill="${accent.stroke}" />
        <rect x="12" y="16" width="52" height="18" rx="9" fill="${accent.bg}" />
        <text x="38" y="28.5" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="9.5" font-weight="600" fill="${accent.text}">STEP ${stage.order}</text>
        <text x="12" y="54" font-family="Inter, system-ui, -apple-system, sans-serif" font-size="13.5" font-weight="700" fill="${ink}">${escapeXml(stage.shortLabel)}</text>
        <text x="12" y="72" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="10.5" fill="${muted}">${escapeXml(stage.highlightMetric)}</text>
        <line x1="12" y1="84" x2="${WORKFLOW_NODE_WIDTH - 12}" y2="84" stroke="${cardBorder}" stroke-width="1" />
        <text x="12" y="101" font-family="Inter, system-ui, sans-serif" font-size="9.5" fill="${muted}">Processed</text>
        <text x="12" y="116" font-family="ui-monospace, Menlo, monospace" font-size="11.5" font-weight="700" fill="${ink}">${stage.processedCount}</text>
        <text x="86" y="101" font-family="Inter, system-ui, sans-serif" font-size="9.5" fill="${muted}">Avg Time</text>
        <text x="86" y="116" font-family="ui-monospace, Menlo, monospace" font-size="11.5" font-weight="700" fill="${ink}">${escapeXml(avgLabel)}</text>
        <text x="160" y="101" font-family="Inter, system-ui, sans-serif" font-size="9.5" fill="${muted}">Fail Rate</text>
        <text x="160" y="116" font-family="ui-monospace, Menlo, monospace" font-size="11.5" font-weight="700" fill="${failColor}">${stage.failureRatePct}%</text>
      </g>`;
    })
    .join("\n");

  const timestamp = new Date(snapshot.generatedAt).toLocaleString();

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="${edgeStroke}" />
    </marker>
  </defs>
  <rect width="${width}" height="${height}" fill="${canvasBg}" />
  <text x="${padX}" y="36" font-family="Georgia, 'Times New Roman', serif" font-size="20" font-weight="700" fill="${ink}">StudyLens — Live Document Processing Pipeline</text>
  <text x="${padX}" y="58" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" fill="${muted}">Docs: ${snapshot.totalDocuments}  |  Text Route: ${snapshot.textRoutedCount}  |  Vision OCR: ${snapshot.visionRoutedCount}  |  Success Rate: ${snapshot.overallSuccessRatePct}%  |  Snapshot: ${escapeXml(timestamp)}</text>
  <line x1="${padX}" y1="70" x2="${width - padX}" y2="70" stroke="${primary}" stroke-opacity="0.3" stroke-width="1.5" />
  ${edgesSvg}
  ${nodesSvg}
</svg>`;
}

export function downloadSvgFile(svgString: string, filename = "studylens-workflow.svg"): void {
  const blob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function downloadPngFromSvg(
  svgString: string,
  filename = "studylens-workflow.png",
  scale = 2
): Promise<void> {
  const blob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Failed to rasterize workflow SVG."));
      image.src = url;
    });

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable.");
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("PNG encoding failed."))),
        "image/png"
      );
    });

    const pngUrl = URL.createObjectURL(pngBlob);
    const a = document.createElement("a");
    a.href = pngUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(pngUrl);
  } finally {
    URL.revokeObjectURL(url);
  }
}
