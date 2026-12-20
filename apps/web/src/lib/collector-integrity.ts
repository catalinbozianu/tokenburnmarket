import type { SyncDay } from "@tokenburnmarket/core";
import type { UsageReason } from "@/db/schema";

// Keep in sync with readReceiptStreams and readMachineUsage in the CLI.
// Other ccusage agents can still report totals without claiming evidence.
const RECEIPT_SOURCES = new Set(["claude", "codex", "grok", "pi", "opencode", "cursor", "antigravity"]);

// A generated stream allocated cache reads and reasoning (or cache writes)
// by fixed percentages, then rounded every cost to cents. Require independent
// splits on large samples. A round price or a heavy day alone means nothing.
function templatedTotals(row: SyncDay): boolean {
  // Cursor, for example, supplies actual cents. Only check the affected ccusage sources.
  if (!["claude", "codex", "gemini"].includes(row.provider)) return false;
  if (row.costUsd <= 0 || Math.round(row.costUsd * 100) / 100 !== row.costUsd) return false;
  const input = row.inputTokens + row.cachedInputTokens + row.cacheWriteTokens;
  const output = row.outputTokens + row.reasoningTokens;
  if (input < 10_000 || output < 10_000) return false;

  function nearStep(part: number, total: number, step: number, tolerance: number) {
    const share = (100 * part) / total;
    const target = Math.round(share / step) * step;
    return target > 0 && target < 100 && Math.abs(share - target) <= tolerance;
  }
  return nearStep(row.cachedInputTokens, input, 0.5, 0.015) && (
    nearStep(row.reasoningTokens, output, 5, 0.015) ||
    (row.reasoningTokens === 0 && nearStep(row.cacheWriteTokens, input, 1, 0.04))
  );
}

// Single matches can be genuine. Require corroboration from another model
// or day on this signed page. Only the matching rows are refused.
export function templatedRows(days: SyncDay[]): Set<SyncDay> {
  const matches = days.filter(templatedTotals);
  const keys = new Set(matches.map((row) => JSON.stringify([row.day, row.provider, row.model])));
  return new Set(keys.size >= 2 ? matches : []);
}

export function collectorMismatch(row: SyncDay, templated: Set<SyncDay>): UsageReason | null {
  if (row.receipts.length && !RECEIPT_SOURCES.has(row.provider)) {
    return { code: "unsupported_receipts", message: "This agent has no receipt reader in the collector." };
  }
  if (row.provider === "claude" && row.reasoningTokens > 0) {
    return { code: "unsupported_reasoning", message: "Claude Code includes reasoning in output tokens." };
  }
  if (new Set(row.receipts).size !== row.receipts.length) {
    return { code: "repeated_receipt", message: "A message identifier occurs twice in the same stream." };
  }
  if (templated.has(row)) {
    return { code: "templated_totals", message: "These totals match a synthetic allocation pattern. Check the original logs and sync again." };
  }
  return null;
}
