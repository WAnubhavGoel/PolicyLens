import { z } from "zod";

export const retrievalModeSchema = z.enum(["rrf", "fts", "vector"]);
export type RetrievalMode = z.infer<typeof retrievalModeSchema>;

export const createConversationSchema = z
  .object({
    matchId: z.string().min(1).optional(),
    existingVariantId: z.string().min(1).optional(),
  })
  .refine(
    (data) => Boolean(data.matchId) !== Boolean(data.existingVariantId),
    "Provide exactly one of matchId or existingVariantId.",
  );

export const sendMessageSchema = z.object({
  clientMessageId: z.string().min(4).max(100),
  text: z.string().trim().min(2).max(1000),
  selectedVariantIds: z.array(z.string().min(1)).max(3).optional(),
  retrievalMode: retrievalModeSchema.default("rrf"),
});

export type ChatCitationDto = {
  id: string;
  chunkId: string;
  variantId: string;
  documentId: string;
  pdfPage: number;
  section: string | null;
  quote: string;
  claimText: string;
};

export type ChatMessageDto = {
  id: string;
  clientMessageId: string;
  role: "USER" | "ASSISTANT";
  text: string;
  action: string | null;
  createdAt: string;
  citations: ChatCitationDto[];
};

export type ChatHistoryItem = {
  id: string;
  role: "USER" | "ASSISTANT";
  text: string;
  specialists: string[];
  action: string | null;
  citations: ChatCitationDto[];
};

export type GroundedAnswerResult = {
  action:
    "ANSWER" | "ABSTAIN" | "EDIT_QUESTIONNAIRE" | "CLARIFY" | "UNSUPPORTED";
  text: string;
  claims: Array<{
    claimText: string;
    chunkId: string;
    variantId: string;
    documentId: string;
    pdfPage: number;
    section: string | null;
    quote: string;
  }>;
  provider: "fake" | "gemini";
  modelName: string;
  errorCode: string | null;
};
