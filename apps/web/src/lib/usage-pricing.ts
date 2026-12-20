import type { SyncDay } from "@tokenburnmarket/core";
import snapshot from "./usage-rates.json";

// Bump the policy version for any alias, fallback or arithmetic change.
// The snapshot revision changes on each reviewed refresh of LiteLLM.
export const PRICE_VERSION = `litellm-${snapshot.revision.slice(0, 12)}-v1`;

type Usage = Pick<
  SyncDay,
  | "provider"
  | "model"
  | "inputTokens"
  | "cachedInputTokens"
  | "cacheWriteTokens"
  | "outputTokens"
  | "reasoningTokens"
>;

// USD per million tokens × 10^6 gives integer picodollars per token.
// The generation script checks the precision and records the source digest.
const rates = new Map(
  Object.entries(snapshot.usdPerMillion).map(([name, prices]) => [
    name,
    prices.map((price) => BigInt(Math.round(price * 1e6))),
  ]),
);

const aliases = new Map([
  ["claude-3-opus", "claude-3-opus-20240229"],
  ["claude-3-5-sonnet", "claude-3-5-sonnet-20241022"],
  ["claude-3-5-haiku", "claude-3-5-haiku-20241022"],
  ["claude-3-7-sonnet", "claude-3-7-sonnet-20250219"],
  ["claude-sonnet-4", "claude-sonnet-4-20250514"],
  ["claude-opus-4", "claude-opus-4-20250514"],
  ["claude-opus-4-1", "claude-opus-4-1-20250805"],
  ["gemini-3-pro", "gemini-3-pro-preview"],
  ["gemini-3.1-pro", "gemini-3.1-pro-preview"],
  ["gemini-3-flash", "gemini-3-flash-preview"],
]);

// Collectors can route models across vendors. Accept known decorations only,
// never a substring match, arbitrary path prefix or nearest model version.
function modelKey({ provider, model }: Usage): string {
  let key = model.toLowerCase();
  if (provider === "pi" || provider === "openclaw") {
    const prefix = `[${provider}] `;
    if (key.startsWith(prefix)) key = key.slice(prefix.length);
  }
  if (provider === "opencode" && key.startsWith("opencode/")) key = key.slice(9);
  key = key
    .replace(/^(?:(?:us|eu|apac|global)\.)?anthropic\.(claude-[\w.-]+?)(?:-v[12](?::0)?)?$/, "$1")
    .replace(/^(?:(?:us|eu|apac|global)\.)?openai\.(?=gpt-)/, "")
    .replace(/^anthropic\/(?=claude-)|^openai\/(?=gpt-|o[134])|^(?:gemini|google)\/(?=gemini-)|^x-?ai\/(?=grok-)/, "")
    .replace(/^(?:z-?ai\/(?=glm-)|deepseek\/(?=deepseek-)|moonshot(?:ai)?\/(?=kimi-)|meta\/(?=muse-))/, "")
    .replace(/^claude-(haiku|opus|sonnet|fable)-(\d)\.(\d)$/, "claude-$1-$2-$3")
    .replace(/^(claude-[\w.-]+)(?:\[1m\]|-fast)$/, "$1")
    .replace(/^(gemini-[\w.-]+)@default$/, "$1");

  // ccusage v20.1.4's Antigravity and Grok adapters report effort/build
  // variants without separate standard prices. Keep the known families narrow.
  key = key
    .replace(/^(gemini-3\.[5-8]-flash)-(?:extra-low|low|medium|high)$/, "$1")
    .replace(/^(gemini-4-hydrogen)-tiered-(?:high|xhigh)$/, "$1")
    .replace(/^(grok-4\.[567])-build(?:-fast)?$/, "$1");
  if (provider === "droid") {
    key = key.replace(/^(glm-|gpt-|kimi-k|minimax-m|gemini-)(\d)-(\d)(-|$)/, "$1$2.$3$4");
  }
  if (provider === "cursor") {
    key = key
      .replace(/^(claude-[\w.-]+?)-(?:thinking|1m|(?:xhigh|high|medium|low)-thinking)$/, "$1")
      .replace(/^(claude-[\w.-]+?)-(?:thinking-)?(?:xhigh|high|medium|low)$/, "$1")
      .replace(/^claude-4\.(\d)-(opus|sonnet|haiku)$/, "claude-$2-4-$1")
      .replace(/^claude-4-(opus|sonnet)$/, "claude-$1-4")
      .replace(/^((?:gpt|grok|gemini|muse)-[\w.-]+?)-(?:xhigh|high|medium|low)(?:-fast)?$/, "$1")
      .replace(/^(gpt-[\w.-]+)-fast$/, "$1");
  }
  return aliases.get(key) ?? key;
}

/**
 * Server-side standard USD equivalent for five disjoint counters, rounded
 * once to the database's six decimal places. Daily totals cannot establish
 * per-request context tiers, speed, discounts or one-hour cache writes.
 * A missing cache rate uses input and missing reasoning uses output. Unknown
 * models have no price. Never substitute the device's reported cost.
 */
export function priceUsage(row: Usage): number | null {
  const prices = rates.get(modelKey(row));
  if (!prices) return null;
  const counts = [
    row.inputTokens,
    row.cachedInputTokens,
    row.cacheWriteTokens,
    row.outputTokens,
    row.reasoningTokens,
  ];
  let pico = BigInt(0);
  for (const [i, count] of counts.entries()) {
    if (!Number.isSafeInteger(count) || count < 0) return null;
    pico += BigInt(count) * prices[i]!;
  }
  return Number((pico + BigInt(500_000)) / BigInt(1_000_000)) / 1e6;
}
