import { describe, expect, it } from "vitest";
import {
  computeAvailableStock,
  formatInr,
  formatQuantity,
  parseDecimal,
  sumDecimals
} from "./decimal.js";

describe("decimal arithmetic", () => {
  it("avoids IEEE-754 floating-point drift on INR sums", () => {
    const total = sumDecimals(["0.10", "0.20"]);
    expect(formatInr(total)).toBe("0.30");
  });

  it("computes the exact Rules.md worked inventory invariant", () => {
    expect(
      computeAvailableStock({
        physical: "1000",
        damaged: "100",
        reserved: "500"
      })
    ).toBe("400");

    expect(
      computeAvailableStock({
        physical: "700",
        damaged: "100",
        reserved: "200"
      })
    ).toBe("400");
  });

  it("preserves exact 6-decimal quantity precision", () => {
    expect(formatQuantity(parseDecimal("12.345678"))).toBe("12.345678");
  });

  it("rejects malformed decimal strings", () => {
    expect(() => parseDecimal("12.34.56")).toThrow();
    expect(() => parseDecimal("NaN")).toThrow();
    expect(() => parseDecimal("")).toThrow();
  });
});
