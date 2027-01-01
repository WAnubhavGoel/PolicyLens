import { readFileSync } from "node:fs";
import path from "node:path";

export type ExtractedPage = {
  pageNumber: number;
  printedLabel: string | null;
  rawText: string;
  extractionStatus: "OK" | "BLANK" | "QUARANTINED";
  qualityNote: string | null;
};

function assessPageQuality(rawText: string): {
  status: "OK" | "BLANK" | "QUARANTINED";
  note: string | null;
} {
  const trimmed = rawText.trim();

  if (trimmed.length === 0) {
    return {
      status: "BLANK",
      note: "No extractable text on page (possible scan or empty page).",
    };
  }

  const replacementCount = (trimmed.match(/\uFFFD/g) ?? []).length;
  if (replacementCount > 3) {
    return {
      status: "QUARANTINED",
      note: `Detected ${replacementCount} unreadable replacement characters.`,
    };
  }

  const nonSpaceChars = trimmed.replace(/\s+/g, "").length;
  if (nonSpaceChars < 20) {
    return {
      status: "QUARANTINED",
      note: "Suspiciously little text extracted; verify page manually.",
    };
  }

  return { status: "OK", note: null };
}

function extractFixtureTextPages(filePath: string): ExtractedPage[] {
  const content = readFileSync(filePath, "utf8");
  const markerRegex = /^===\s*PAGE\s+(\d+)\s*===$/gm;
  const matches = Array.from(content.matchAll(markerRegex));

  if (matches.length === 0) {
    const quality = assessPageQuality(content);
    return [
      {
        pageNumber: 1,
        printedLabel: "1",
        rawText: content.trim(),
        extractionStatus: quality.status,
        qualityNote: quality.note,
      },
    ];
  }

  const pages: ExtractedPage[] = [];

  for (let index = 0; index < matches.length; index += 1) {
    const match = matches[index];
    const pageNumber = Number(match[1]);
    const startOffset = (match.index ?? 0) + match[0].length;
    const endOffset =
      index + 1 < matches.length
        ? (matches[index + 1].index ?? content.length)
        : content.length;

    const rawText = content.slice(startOffset, endOffset).trim();
    const quality = assessPageQuality(rawText);

    pages.push({
      pageNumber,
      printedLabel: String(pageNumber),
      rawText,
      extractionStatus: quality.status,
      qualityNote: quality.note,
    });
  }

  return pages;
}

async function extractPdfPages(filePath: string): Promise<ExtractedPage[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const bytes = new Uint8Array(readFileSync(filePath));
  const loadingTask = pdfjs.getDocument({ data: bytes, verbosity: 0 });
  const pdf = await loadingTask.promise;

  const pages: ExtractedPage[] = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const textContent = await page.getTextContent();

    const lines: string[] = [];
    for (const item of textContent.items) {
      if ("str" in item && typeof item.str === "string") {
        lines.push(item.str);
      }
    }

    // PostgreSQL rejects NUL bytes inside UTF-8 text columns.
    const rawText = lines
      .join(" ")
      .replaceAll("\u0000", "")
      .replace(/\s+/g, " ")
      .trim();
    const quality = assessPageQuality(rawText);

    pages.push({
      pageNumber,
      printedLabel: String(pageNumber),
      rawText,
      extractionStatus: quality.status,
      qualityNote: quality.note,
    });
  }

  await loadingTask.destroy();
  return pages;
}

export async function extractPagesFromFile(
  filePath: string,
): Promise<ExtractedPage[]> {
  const ext = path.extname(filePath).toLowerCase();

  if (ext === ".pdf") {
    return extractPdfPages(filePath);
  }

  if (ext === ".txt" || ext === ".md") {
    return extractFixtureTextPages(filePath);
  }

  throw new Error(`Unsupported document extension: ${ext}`);
}
