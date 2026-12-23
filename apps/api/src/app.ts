import { randomUUID } from "node:crypto";
import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response
} from "express";
import type { FailureResponse } from "@vyapaar/contracts";
import {
  checkDatabaseReady,
  type DatabaseReadinessCheck
} from "./db/prisma.js";
import { createHealthRouter } from "./routes/health.js";

declare module "express-serve-static-core" {
  interface Request {
    requestId: string;
  }
}

export interface CreateAppOptions {
  isDatabaseReady?: DatabaseReadinessCheck;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();
  const isDatabaseReady = options.isDatabaseReady ?? checkDatabaseReady;

  app.disable("x-powered-by");
  app.use(express.json());

  app.use((req: Request, res: Response, next: NextFunction) => {
    const incomingId = req.header("x-request-id");
    const requestId =
      incomingId && incomingId.trim().length > 0 ? incomingId : randomUUID();
    req.requestId = requestId;
    res.setHeader("x-request-id", requestId);
    next();
  });

  app.use("/health", createHealthRouter(isDatabaseReady));

  app.use((req: Request, res: Response) => {
    const payload: FailureResponse = {
      code: "NOT_FOUND",
      message: "Route not found",
      requestId: req.requestId
    };
    res.status(404).json(payload);
  });

  app.use(
    (err: unknown, req: Request, res: Response, _next: NextFunction) => {
      const message =
        err instanceof SyntaxError
          ? "Invalid JSON payload"
          : "Internal server error";
      const status = err instanceof SyntaxError ? 400 : 500;
      const code = err instanceof SyntaxError ? "INVALID_JSON" : "INTERNAL_ERROR";

      const payload: FailureResponse = {
        code,
        message,
        requestId: req.requestId
      };
      res.status(status).json(payload);
    }
  );

  return app;
}
