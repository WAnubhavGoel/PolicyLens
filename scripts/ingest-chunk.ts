import type { ExtractedPage } from "./ingest-extract.ts";

export const CHUNKER_VERSION = "clause-350-50-v1";
const TARGET_TOKENS = 350;
const OVERLAP_TOKENS = 50;

export type ChunkDraft = {
  pageNumber: number;
  continuedToPage: number | null;
  ordinal: number;
  sectionPath: string | null;
  clauseId: string | null;
  text: string;
  tokenEstimate: number;
};

export function estimateTokens(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.ceil(words * 1.3);
}

function splitLongText(text: string): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const wordsPerChunk = Math.floor(TARGET_TOKENS / 1.3);
  const overlapWords = Math.floor(OVERLAP_TOKENS / 1.3);

  if (words.length <= wordsPerChunk) {
    return [text.trim()];
  }

  const slices: string[] = [];
  let start = 0;

  while (start < words.length) {
    const end = Math.min(start + wordsPerChunk, words.length);
    slices.push(words.slice(start, end).join(" "));

    if (end >= words.length) {
      break;
    }

    start = Math.max(0, end - overlapWords);
  }

  return slices;
}

function detectSectionAndClause(line: string): {
  isHeading: boolean;
  sectionTitle: string | null;
  clauseId: string | null;
} {
  const trimmed = line.trim();
  const sectionMatch = trimmed.match(/^Section\s+(\d+(?:\.\d+)*)\.\s*(.+)$/i);
  if (sectionMatch) {
    return {
      isHeading: true,
      sectionTitle: `Section ${sectionMatch[1]}. ${sectionMatch[2]}`,
      clauseId: sectionMatch[1],
    };
  }

  const clauseMatch = trimmed.match(/^(\d+(?:\.\d+)+)\s+(.+)$/);
  if (clauseMatch) {
    return {
      isHeading: false,
      sectionTitle: null,
      clauseId: clauseMatch[1],
    };
  }

  return {
    isHeading: false,
    sectionTitle: null,
    clauseId: null,
  };
}

export function chunkPages(pages: ExtractedPage[]): ChunkDraft[] {
  const chunks: ChunkDraft[] = [];

  for (let pageIdx = 0; pageIdx < pages.length; pageIdx += 1) {
    const page = pages[pageIdx];
    if (page.extractionStatus !== "OK") {
      continue;
    }

    const lines = page.rawText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    let currentSection: string | null = null;
    let currentClauseId: string | null = null;
    let currentBuffer: string[] = [];
    let ordinal = 0;

    function flushBuffer() {
      const joined = currentBuffer.join("\n").trim();
      currentBuffer = [];
      if (!joined) {
        return;
      }

      const slices = splitLongText(joined);
      for (const slice of slices) {
        const headerPrefix = currentSection ? `${currentSection}\n` : "";
        const text = slice.startsWith(currentSection ?? "___NONE___")
          ? slice
          : `${headerPrefix}${slice}`;

        chunks.push({
          pageNumber: page.pageNumber,
          continuedToPage: null,
          ordinal,
          sectionPath: currentSection,
          clauseId: currentClauseId,
          text,
          tokenEstimate: estimateTokens(text),
        });
        ordinal += 1;
      }
    }

    for (const line of lines) {
      const meta = detectSectionAndClause(line);

      if (meta.isHeading) {
        flushBuffer();
        currentSection = meta.sectionTitle;
        currentClauseId = meta.clauseId;
        continue;
      }

      if (meta.clauseId && currentBuffer.length > 0) {
        flushBuffer();
      }

      if (meta.clauseId) {
        currentClauseId = meta.clauseId;
      }

      currentBuffer.push(line);

      if (estimateTokens(currentBuffer.join("\n")) >= TARGET_TOKENS) {
        flushBuffer();
      }
    }

    flushBuffer();

    // Link the last chunk to the next OK page if it looks like an unfinished sentence.
    const nextPage = pages[pageIdx + 1];
    if (
      ordinal > 0 &&
      nextPage &&
      nextPage.extractionStatus === "OK" &&
      chunks.length > 0
    ) {
      const lastChunk = chunks[chunks.length - 1];
      if (!/[.!?:]$/.test(lastChunk.text.trim())) {
        lastChunk.continuedToPage = nextPage.pageNumber;
      }
    }
  }

  return chunks;
}
