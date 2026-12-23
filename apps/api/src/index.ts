import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { disconnectPrisma } from "./db/prisma.js";

function main(): void {
  const env = loadEnv(process.env);
  const app = createApp();

  const server = app.listen(env.PORT, () => {
    console.log(
      `vyapaar-api listening on port ${String(env.PORT)} (env=${env.APP_ENV}, auth=${env.AUTH_MODE}, import=${env.IMPORT_MODE})`
    );
  });

  const shutdown = (signal: string): void => {
    console.log(`Received ${signal}, shutting down...`);
    server.close(() => {
      void disconnectPrisma().finally(() => {
        process.exit(0);
      });
    });
  };

  process.on("SIGINT", () => {
    shutdown("SIGINT");
  });
  process.on("SIGTERM", () => {
    shutdown("SIGTERM");
  });
}

main();
