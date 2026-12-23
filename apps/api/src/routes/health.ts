import { Router, type Request, type Response } from "express";
import type {
  HealthLiveResponse,
  HealthReadyResponse
} from "@vyapaar/contracts";
import type { DatabaseReadinessCheck } from "../db/prisma.js";

export function createHealthRouter(
  isDatabaseReady: DatabaseReadinessCheck
): Router {
  const router = Router();

  router.get("/live", (req: Request, res: Response) => {
    const payload: HealthLiveResponse = {
      status: "ok",
      service: "vyapaar-api",
      timestamp: new Date().toISOString(),
      requestId: req.requestId
    };
    res.status(200).json(payload);
  });

  router.get("/ready", async (req: Request, res: Response) => {
    const dbReady = await isDatabaseReady();
    if (!dbReady) {
      const payload: HealthReadyResponse = {
        status: "unavailable",
        database: "disconnected",
        timestamp: new Date().toISOString(),
        requestId: req.requestId
      };
      res.status(503).json(payload);
      return;
    }

    const payload: HealthReadyResponse = {
      status: "ready",
      database: "connected",
      timestamp: new Date().toISOString(),
      requestId: req.requestId
    };
    res.status(200).json(payload);
  });

  return router;
}
