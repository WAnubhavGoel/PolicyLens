import { createHash } from "node:crypto";
import { GoogleGenAI } from "@google/genai";

export const EMBEDDING_DIMENSIONS = 768;

// Shared by both offline document ingestion and online query embedding so spaces stay identical.
export function embedTextOffline(text: string): number[] {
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

export function formatVectorForPg(vector: number[]): string {
  return `[${vector.join(",")}]`;
}

export async function embedQueryForIndex(
  text: string,
  provider: string,
  modelName: string,
): Promise<number[]> {
  if (provider === "gemini") {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is required to query a Gemini index.");
    }

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.embedContent({
      model: modelName,
      contents: text,
      config: {
        outputDimensionality: EMBEDDING_DIMENSIONS,
        taskType: "RETRIEVAL_QUERY",
      },
    });

    const values = response.embeddings?.[0]?.values ?? [];
    if (values.length !== EMBEDDING_DIMENSIONS) {
      throw new Error(
        `Gemini query embedding returned ${values.length} dims (expected ${EMBEDDING_DIMENSIONS}).`,
      );
    }
    return values;
  }

  return embedTextOffline(text);
}
