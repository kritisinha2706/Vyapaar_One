import { describe, expect, it } from "vitest";
import { loadEnv } from "./env.js";

const validBase = {
  APP_ENV: "test",
  PORT: "3000",
  DATABASE_URL: "postgresql://user:super_secret_password@localhost:5432/db",
  AUTH_MODE: "fixture",
  IMPORT_MODE: "disabled",
  POSTING_ENABLED: "false",
  STALE_AFTER_SECONDS: "900"
};

describe("loadEnv", () => {
  it("accepts a valid test configuration", () => {
    const env = loadEnv(validBase);
    expect(env.APP_ENV).toBe("test");
    expect(env.PORT).toBe(3000);
    expect(env.POSTING_ENABLED).toBe(false);
    expect(env.STALE_AFTER_SECONDS).toBe(900);
  });

  it("rejects AUTH_MODE=fixture in production", () => {
    expect(() =>
      loadEnv({
        ...validBase,
        APP_ENV: "production",
        AUTH_MODE: "fixture"
      })
    ).toThrow(/AUTH_MODE=fixture/);
  });

  it("rejects IMPORT_MODE=fixture in production", () => {
    expect(() =>
      loadEnv({
        ...validBase,
        APP_ENV: "production",
        AUTH_MODE: "verified",
        IMPORT_MODE: "fixture"
      })
    ).toThrow(/IMPORT_MODE=fixture/);
  });

  it("rejects unknown AUTH_MODE without leaking secrets", () => {
    let caughtMessage = "";
    try {
      loadEnv({
        ...validBase,
        AUTH_MODE: "magic"
      });
    } catch (error) {
      caughtMessage = error instanceof Error ? error.message : "";
    }
    expect(caughtMessage).toContain("AUTH_MODE");
    expect(caughtMessage).not.toContain("super_secret_password");
  });

  it("rejects missing DATABASE_URL without leaking values", () => {
    expect(() =>
      loadEnv({
        ...validBase,
        DATABASE_URL: ""
      })
    ).toThrow(/DATABASE_URL/);
  });

  it("rejects non-positive STALE_AFTER_SECONDS", () => {
    expect(() =>
      loadEnv({
        ...validBase,
        STALE_AFTER_SECONDS: "0"
      })
    ).toThrow(/STALE_AFTER_SECONDS/);
  });
});
