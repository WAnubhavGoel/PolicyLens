import { z } from "zod";

export const liveHealthSchema = z.object({
  status: z.literal("ok"),
  service: z.literal("policylens"),
  requestId: z.string(),
  timestamp: z.string(),
});

export type LiveHealthResponse = {
  status: "ok";
  service: "policylens";
  requestId: string;
  timestamp: string;
};

export const readyErrorCodeSchema = z.enum([
  "DB_NOT_CONFIGURED",
  "DB_UNAVAILABLE",
  "PGVECTOR_MISSING",
]);

export const readyHealthSchema = z.union([
  z.object({
    status: z.literal("ready"),
    database: z.literal("ok"),
    pgvector: z.literal("ok"),
    requestId: z.string(),
    timestamp: z.string(),
  }),
  z.object({
    status: z.literal("not_ready"),
    database: z.enum(["not_configured", "unavailable", "ok"]),
    pgvector: z.enum(["unknown", "missing", "ok"]),
    code: readyErrorCodeSchema,
    message: z.string(),
    requestId: z.string(),
    timestamp: z.string(),
  }),
]);

export type ReadyHealthResponse = z.infer<typeof readyHealthSchema>;
