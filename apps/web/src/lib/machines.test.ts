import { MAX_RECEIPTS_PER_DAY } from "@tokenburnmarket/core";
import { describe, expect, it } from "vitest";
import { checkedVerdict, machineVerdicts, supersedes, type MachineRow, type UsageFigures } from "./machines";

function figures(overrides: Partial<UsageFigures> = {}): UsageFigures {
  return {
    inputTokens: 1000,
    cachedInputTokens: 100_000,
    cacheWriteTokens: 10_000,
    outputTokens: 2000,
    reasoningTokens: 0,
    costUsd: 5,
    receiptCount: 10,
    ...overrides,
  };
}

describe("supersedes", () => {
  it("lets a reading with at least as many tokens replace the stored one", () => {
    expect(supersedes(figures(), figures())).toBe(true);
    expect(supersedes(figures({ outputTokens: 3000, receiptCount: 0 }), figures())).toBe(true);
  });

  it("lets a lower reading replace it when the machine still has every message", () => {
    expect(supersedes(figures({ cachedInputTokens: 80_000, costUsd: 4 }), figures())).toBe(true);
  });

  it("keeps the stored reading when the lower one has fewer receipts or none to compare", () => {
    expect(supersedes(figures({ cachedInputTokens: 80_000, receiptCount: 9 }), figures())).toBe(false);
    expect(
      supersedes(figures({ cachedInputTokens: 80_000, receiptCount: 10 }), figures({ receiptCount: 0 })),
    ).toBe(false);
  });

  it("does not read a stream cut at the per-day cap as evidence", () => {
    const capped = figures({ receiptCount: MAX_RECEIPTS_PER_DAY });
    expect(supersedes(figures({ cachedInputTokens: 80_000, receiptCount: MAX_RECEIPTS_PER_DAY }), capped)).toBe(false);
  });

  it("does not take a drop to under half as a correction", () => {
    expect(supersedes(figures({ cachedInputTokens: 40_000 }), figures())).toBe(false);
  });
});

describe("measurement across grouped devices", () => {
  const now = new Date("2026-12-20T12:00:00Z");
  const original: MachineRow = {
    ...figures(), provider: "claude", model: "claude-opus-5", day: "2026-12-19", measurement: "legacy",
    deviceId: "a", checkedAt: now, trustLevel: "verified", duplicateOfDeviceId: null, quarantineReasons: [],
  };

  it("keeps historical usage when a sibling reports a runtime subset in either order", () => {
    for (const offset of [-1000, 1000]) {
      const next: MachineRow = {
        ...original, deviceId: "b", measurement: "runtime", checkedAt: new Date(now.getTime() + offset),
        cachedInputTokens: 80000, costUsd: 4,
      };
      expect(machineVerdicts([next, original], new Set(["a", "b"]), now)).toEqual([
        expect.objectContaining({ deviceId: "b", duplicateOfDeviceId: "a" }),
      ]);
    }
  });

  it("keeps a measured subset verified when restored from a duplicate", () => {
    const subset = { ...original, outputTokens: 3 };
    expect(checkedVerdict(subset, now).trustLevel).toBe("reported");
    expect(checkedVerdict({ ...subset, measurement: "runtime" }, now).trustLevel).toBe("verified");
    expect(checkedVerdict({ ...subset, measurement: "provider" }, now).trustLevel).toBe("verified");
    expect(checkedVerdict({ ...subset, measurement: "runtime", inputTokens: -1 }, now).trustLevel).toBe("quarantined");
  });
});
