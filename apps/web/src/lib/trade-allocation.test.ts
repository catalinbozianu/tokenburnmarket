import { lmsrQuote } from "@tokenburnmarket/core";
import { describe, expect, it } from "vitest";
import {
  allocationBudget,
  orderPreview,
  tradeAmount,
  sharesForBalanceAllocation,
} from "./trade-allocation";

describe("trade balance allocation", () => {
  it("turns a percentage into a Credit budget without exceeding the balance", () => {
    expect(allocationBudget(1_000, 25)).toBe(250);
    expect(allocationBudget(123.4567, 100)).toBe(123.4567);
    expect(allocationBudget(100, 140)).toBe(100);
    expect(allocationBudget(100, -10)).toBe(0);
  });

  it("buys the largest share amount that fits the selected allocation", () => {
    const book = [40, 10, 0];
    const budget = allocationBudget(800, 25);
    const shares = sharesForBalanceAllocation({
      sharesOutstanding: book,
      b: 50,
      outcomeIndex: 0,
      balance: 800,
      percent: 25,
    });

    expect(shares).toBeGreaterThan(0);
    expect(lmsrQuote(book, 50, 0, "buy", shares).credits).toBeLessThanOrEqual(budget);
    expect(lmsrQuote(book, 50, 0, "buy", shares + 0.0001).credits).toBeGreaterThan(budget);
  });

  it("returns no shares when no balance or outcome is available", () => {
    const input = { sharesOutstanding: [0, 0], b: 50, outcomeIndex: 0, percent: 25 };

    expect(sharesForBalanceAllocation({ ...input, balance: 0 })).toBe(0);
    expect(sharesForBalanceAllocation({ ...input, balance: 100, outcomeIndex: -1 })).toBe(0);
  });
});

describe("order preview", () => {
  const base = { book: [0, 100, 25], b: 50, held: 20, index: 1 };

  it("uses the entered budget as the ceiling and the quoted cost for a share order", () => {
    const budget = orderPreview({ ...base, mode: "budget", value: "30.0032" });
    const exact = orderPreview({ ...base, mode: "shares", value: "4" });
    expect(budget.quote?.credits).toBeLessThanOrEqual(30.0032);
    expect(budget.ceiling).toBe(30.0032);
    expect(exact.ceiling).toBe(exact.quote?.credits);
    expect(tradeAmount(0.0001)).toBe("0.0001");
  });

  it("prevents rounding surprises, over-selling, and a zero return", () => {
    expect(orderPreview({ ...base, mode: "budget", value: "1.00001" }).error).toBeDefined();
    expect(orderPreview({ ...base, mode: "sell", value: "21" }).error).toBeDefined();
    expect(orderPreview({ ...base, mode: "sell", value: "0.0001" }).error).toBeDefined();
    expect(orderPreview({ ...base, mode: "sell", value: "20" }).quote?.shares).toBe(20);
    expect(orderPreview({ ...base, mode: "shares", value: "100000.1" }).error).toBeDefined();
  });
});
