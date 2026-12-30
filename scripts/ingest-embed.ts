import { createHash } from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import { CHUNKER_VERSION } from "./ingest-chunk.ts";

export const EMBEDDING_DIMENSIONS = 768;

export type EmbeddingProviderName = "fake" | "gemini";

export type EmbeddingAdapter = {
  indexVersion: string;
  provider: EmbeddingProviderName;
  modelName: string;
  dimensions: number;
  chunkerVersion: string;
  documentFormat: string;
  queryFormat: string;
  embedDocuments: (texts: string[]) => Promise<number[][]>;
};

export function validateVector(vector: number[], label: string): void {
  if (vector.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(
      `${label}: expected ${EMBEDDING_DIMENSIONS} dims, received ${vector.length}.`,
    );
  }

  for (let i = 0; i < vector.length; i += 1) {
    if (!Number.isFinite(vector[i])) {
      throw new Error(`${label}: non-finite value at index ${i}.`);
    }
  }
}

export function formatVectorForPg(vector: number[]): string {
  return `[${vector.join(",")}]`;
}

// Deterministic offline embedding using hashed term frequencies so related words stay closer.
function embedTextOffline(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  const tokens = text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 2);

  if (tokens.length === 0) {
    vector[0] = 1;
    return vector;
  }

  for (const token of tokens) {
    const digest = createHash("sha256").update(token).digest();
    const bucketA = digest.readUInt16BE(0) % EMBEDDING_DIMENSIONS;
    const bucketB = digest.readUInt16BE(2) % EMBEDDING_DIMENSIONS;
    const signA = digest[4] % 2 === 0 ? 1 : -1;
    const signB = digest[5] % 2 === 0 ? 1 : -1;

    vector[bucketA] += signA;
    vector[bucketB] += signB * 0.5;
  }

  let sumSquares = 0;
  for (let i = 0; i < vector.length; i += 1) {
    sumSquares += vector[i] * vector[i];
  }

  const norm = Math.sqrt(sumSquares) || 1;
  for (let i = 0; i < vector.length; i += 1) {
    vector[i] = Number((vector[i] / norm).toFixed(6));
  }

  return vector;
}

function createFakeEmbeddingAdapter(): EmbeddingAdapter {
  return {
    indexVersion: "offline-hash-768-v1",
    provider: "fake",
    modelName: "offline-hash-768",
    dimensions: EMBEDDING_DIMENSIONS,
    chunkerVersion: CHUNKER_VERSION,
    documentFormat: "plain-section-v1",
    queryFormat: "plain-query-v1",
    embedDocuments: async (texts: string[]) => {
      const vectors = texts.map((text, idx) => {
        const vector = embedTextOffline(text);
        validateVector(vector, `fake[${idx}]`);
        return vector;
      });
      return vectors;
    },
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createGeminiEmbeddingAdapter(): EmbeddingAdapter {
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is required when using --provider gemini. Use --provider fake for offline runs.",
    );
  }

  const modelName =
    process.env.GEMINI_EMBEDDING_MODEL?.trim() || "gemini-embedding-2";
  const ai = new GoogleGenAI({ apiKey });

  return {
    indexVersion: `${modelName}-768-v1`,
    provider: "gemini",
    modelName,
    dimensions: EMBEDDING_DIMENSIONS,
    chunkerVersion: CHUNKER_VERSION,
    documentFormat: "plain-section-v1",
    queryFormat: "plain-query-v1",
    embedDocuments: async (texts: string[]) => {
      const results: number[][] = [];

      for (let i = 0; i < texts.length; i += 1) {
        let lastError: unknown;

        for (let attempt = 1; attempt <= 3; attempt += 1) {
          try {
            const response = await ai.models.embedContent({
              model: modelName,
              contents: texts[i],
              config: {
                outputDimensionality: EMBEDDING_DIMENSIONS,
                taskType: "RETRIEVAL_DOCUMENT",
              },
            });

            const values = response.embeddings?.[0]?.values ?? [];
            validateVector(values, `gemini[${i}]`);
            results.push(values);
            lastError = undefined;
            break;
          } catch (error) {
            lastError = error;
            if (attempt < 3) {
              const delayMs = Math.min(4000, 500 * 2 ** (attempt - 1));
              await sleep(delayMs);
            }
          }
        }

        if (lastError !== undefined) {
          throw lastError;
        }
      }

      return results;
    },
  };
}

export function createEmbeddingAdapter(
  provider: EmbeddingProviderName,
): EmbeddingAdapter {
  if (provider === "gemini") {
    return createGeminiEmbeddingAdapter();
  }

  return createFakeEmbeddingAdapter();
}
