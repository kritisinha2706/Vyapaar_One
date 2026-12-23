import { PrismaClient } from "@prisma/client";
import { loadEnv } from "../src/config/env.js";

/**
 * S01 seed entry point.
 * Verifies environment and database connectivity; domain seeds belong to S02+.
 */
async function main(): Promise<void> {
  const env = loadEnv(process.env);
  if (env.APP_ENV === "production") {
    throw new Error("Refusing to run development seed in production");
  }

  const prisma = new PrismaClient();
  try {
    await prisma.$queryRaw`SELECT 1`;
    console.log(`Seed baseline verified for APP_ENV=${env.APP_ENV}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown seed error";
  console.error(`Seed failed: ${message}`);
  process.exit(1);
});
