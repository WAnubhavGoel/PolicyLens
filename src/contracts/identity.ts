import { z } from "zod";

export const transferActionSchema = z.object({
  offerId: z.string().min(1),
  action: z.enum(["accept", "dismiss"]),
});

export const deleteMyDataSchema = z.object({
  confirm: z.literal("DELETE"),
});
