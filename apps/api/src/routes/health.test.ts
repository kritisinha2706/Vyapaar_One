import request from "supertest";
import { describe, expect, it } from "vitest";
import {
  HealthLiveResponseSchema,
  HealthReadyResponseSchema
} from "@vyapaar/contracts";
import { createApp } from "../app.js";

describe("GET /health/live", () => {
  it("returns 200 with valid HealthLiveResponse", async () => {
    const app = createApp({ isDatabaseReady: () => Promise.resolve(true) });
    const response = await request(app).get("/health/live");

    expect(response.status).toBe(200);
    const parsed = HealthLiveResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.status).toBe("ok");
      expect(parsed.data.service).toBe("vyapaar-api");
    }
  });
});

describe("GET /health/ready", () => {
  it("returns 200 when database is connected", async () => {
    const app = createApp({ isDatabaseReady: () => Promise.resolve(true) });
    const response = await request(app).get("/health/ready");

    expect(response.status).toBe(200);
    const parsed = HealthReadyResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.status).toBe("ready");
      expect(parsed.data.database).toBe("connected");
    }
  });

  it("returns 503 when database is unavailable", async () => {
    const app = createApp({ isDatabaseReady: () => Promise.resolve(false) });
    const response = await request(app).get("/health/ready");

    expect(response.status).toBe(503);
    const parsed = HealthReadyResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.status).toBe("unavailable");
      expect(parsed.data.database).toBe("disconnected");
    }
  });
});
