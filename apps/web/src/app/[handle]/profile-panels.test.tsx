import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BetsPanel } from "@/components/markets/bets-panel";
import { UsagePanel } from "@/components/usage/usage-panel";
import type { BetRow } from "@/lib/market-queries";
import { dayRange, summarizeUsage, summarizeUsageHistory, type UsageRow } from "@/lib/usage";

const days = dayRange(new Date("2026-01-30T00:00:00Z"), 30);
const usage: UsageRow = {
  ...{ measurement: "legacy" as const },
  day: days[days.length - 1], provider: "agent", model: "model", trustLevel: "verified", costUsd: 2,
  inputTokens: 10, cachedInputTokens: 5, cacheWriteTokens: 0, outputTokens: 2, reasoningTokens: 1,
};
const bet: BetRow = {
  marketId: "private-position", question: "Private market question?", state: "won", net: 8,
  bought: 2, sold: 0, paid: 10, winnerLabel: "yes", status: "resolved", holdings: [],
  closesAt: new Date("2026-01-01"), resolvesAt: new Date("2026-01-02"),
};

function renderProfile(rows: UsageRow[], isOwner: boolean) {
  return renderToStaticMarkup(
    <>
      <UsagePanel summary={summarizeUsage(rows, days)} history={summarizeUsageHistory([])}
        isOwner={isOwner} windowDays={30} profilePath="/@builder" />
      <BetsPanel bets={[bet]} isOwner={isOwner} handle="builder" />
    </>,
  );
}

describe("profile panels", () => {
  it("only exposes excluded rows and individual market activity to the owner", () => {
    const excluded = { ...usage, model: "restricted-model", trustLevel: "quarantined" as const };
    const visitor = renderProfile([usage, excluded], false);
    const owner = renderProfile([usage, excluded], true);
    for (const value of ["restricted-model", "Private market question?", "/m/private-position"]) {
      expect(visitor).not.toContain(value);
      expect(owner).toContain(value);
    }
    expect(visitor).toContain("+8");
    expect(visitor).toContain("/@builder?days=90");
    expect(visitor).toContain("18 tokens");
  });

  it("keeps the profile inactive when only zeroed reports remain", () => {
    const visitor = renderProfile([{
      ...usage, provider: "empty-provider", trustLevel: "reported",
      inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, reasoningTokens: 0, costUsd: 0,
    }], false);
    expect(visitor).toContain("No usage counted yet.");
    expect(visitor).not.toContain("empty-provider");
    expect(visitor).not.toContain("Check device sync");
  });
});
