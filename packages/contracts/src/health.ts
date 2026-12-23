import { z } from "zod";

export const HealthLiveResponseSchema = z
  .object({
    status: z.literal("ok"),
    service: z.string().min(1),
    timestamp: z.string().datetime(),
    requestId: z.string().min(1)
  })
  .strict();

export type HealthLiveResponse = z.infer<typeof HealthLiveResponseSchema>;

export const HealthReadyResponseSchema = z
  .object({
    status: z.enum(["ready", "unavailable"]),
    database: z.enum(["connected", "disconnected"]),
    timestamp: z.string().datetime(),
    requestId: z.string().min(1)
  })
  .strict();

export type HealthReadyResponse = z.infer<typeof HealthReadyResponseSchema>;

export const FailureResponseSchema = z
  .object({
    code: z.string().min(1),
    message: z.string().min(1),
    requestId: z.string().min(1)
  })
  .strict();

export type FailureResponse = z.infer<typeof FailureResponseSchema>;
