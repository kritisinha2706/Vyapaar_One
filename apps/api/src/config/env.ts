import { z } from "zod";

const BooleanStringSchema = z
  .enum(["true", "false"])
  .transform((value) => value === "true");

const RawEnvSchema = z.object({
  APP_ENV: z.enum(["development", "test", "production"]),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  AUTH_MODE: z.enum(["fixture", "verified"]),
  IMPORT_MODE: z
    .enum(["disabled", "fixture", "approved_reader"])
    .default("disabled"),
  POSTING_ENABLED: BooleanStringSchema.default("false"),
  STALE_AFTER_SECONDS: z.coerce
    .number()
    .int()
    .positive("STALE_AFTER_SECONDS must be a positive integer"),
  STORAGE_BUCKET: z.string().optional(),
  REDIS_URL: z.string().optional()
});

export type AppEnv = z.infer<typeof RawEnvSchema>;

/**
 * Validates environment variables and enforces safe mode combinations.
 * Never includes raw secret values in thrown error messages.
 */
export function loadEnv(source: Record<string, string | undefined>): AppEnv {
  const parsed = RawEnvSchema.safeParse(source);
  if (!parsed.success) {
    const issueSummary = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${issueSummary}`);
  }

  const env = parsed.data;
  const isLocalEnv = env.APP_ENV === "development" || env.APP_ENV === "test";

  if (env.AUTH_MODE === "fixture" && !isLocalEnv) {
    throw new Error(
      "Invalid environment configuration: AUTH_MODE=fixture is only permitted in development or test"
    );
  }

  if (env.IMPORT_MODE === "fixture" && !isLocalEnv) {
    throw new Error(
      "Invalid environment configuration: IMPORT_MODE=fixture is only permitted in development or test"
    );
  }

  return env;
}
