// Run `node apps/web/scripts/refresh-usage-pricing.mjs [downloaded-json]`.
// Update both pins deliberately, regenerate, then review the rate diff. Never
// fetch prices during a sync or a build. A given release must replay identically.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

const revision = "4245250aea426c9f27b39a3f75bb611a036eeb1d";
const sha256 = "5c57274b8b388e6c5e94a22fd1b608b52363c5faebf915a6a7c05f09ce057d56";
const source = `https://raw.githubusercontent.com/BerriAI/litellm/${revision}/model_prices_and_context_window.json`;

async function download() {
  const response = await fetch(source, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`LiteLLM download failed (${response.status})`);
  return Buffer.from(await response.arrayBuffer());
}

const bytes = process.argv[2] ? await readFile(process.argv[2]) : await download();
if (createHash("sha256").update(bytes).digest("hex") !== sha256) {
  throw new Error("Unexpected LiteLLM snapshot digest");
}
const entries = JSON.parse(bytes.toString("utf8"));

// Only makers' own text models, with an explicit historical list below.
// A reseller, regional route or priority SKU must not set the base price.
const families = new Map([
  ["anthropic", /^claude-/],
  ["openai", /^(?:gpt-(?:[3-6]|daybreak-)|o[134](?:-|$))/],
  ["gemini", /^gemini\/gemini-(?:[234]\.|[34]-|helium$|(?:flash|flash-lite|pro)-latest$)/],
  ["xai", /^xai\/grok-/],
  ["meta", /^meta\/muse-/],
  ["zai", /^zai\/glm-/],
  ["moonshot", /^moonshot\/kimi-/],
  ["deepseek", /^deepseek\/deepseek-/],
  ["minimax", /^minimax\/minimax-/i],
  ["mistral", /^mistral\/(?:devstral|codestral)-/],
  ["xiaomi_mimo", /^xiaomi_mimo\/mimo-/],
  ["qwen_ai_platform", /^qwen_ai_platform\/qwen/],
  ["tencent", /^tencent\/hy[34]/],
]);

const rates = new Map();
function add(name, entry) {
  const input = entry.input_cost_per_token;
  const output = entry.output_cost_per_token;
  const prices = [
    input,
    entry.cache_read_input_token_cost ?? input,
    entry.cache_creation_input_token_cost ?? input,
    output,
    entry.output_cost_per_reasoning_token ?? output,
  ].map((price) => {
    const pico = Math.round(price * 1e12);
    if (!Number.isFinite(price) || price < 0 || !Number.isSafeInteger(pico) ||
        Math.abs(price * 1e12 - pico) > 1e-6) {
      throw new Error(`Invalid or imprecise price for ${name}`);
    }
    return pico / 1e6;
  });
  if (rates.has(name)) throw new Error(`Duplicate model ${name}`);
  rates.set(name, prices);
}

for (const [key, entry] of Object.entries(entries)) {
  if (!families.get(entry.litellm_provider)?.test(key)) continue;
  if (!["chat", "responses"].includes(entry.mode) || /audio|image|tts|omni|robotics/.test(key)) continue;
  if (entry.input_cost_per_token == null || entry.output_cost_per_token == null) continue;
  add(key.split("/").at(-1).toLowerCase(), entry);
}

// These older releases have no direct API rate row in this snapshot.
for (const key of [
  "anthropic.claude-3-opus-20240229-v1:0",
  "anthropic.claude-3-5-sonnet-20240620-v1:0",
  "anthropic.claude-3-5-sonnet-20241022-v2:0",
  "anthropic.claude-3-5-haiku-20241022-v1:0",
  "anthropic.claude-3-7-sonnet-20250219-v1:0",
  "anthropic.claude-sonnet-4-20250514-v1:0",
  "anthropic.claude-opus-4-20250514-v1:0",
  "anthropic.claude-opus-4-1-20250805-v1:0",
  "vertex_ai/gemini-3-pro-preview",
]) {
  add(key.replace(/^(anthropic\.|vertex_ai\/)/, "").replace(/-v[12]:0$/, ""), entries[key]);
}

// Only alias declarations from a maker namespace whose target we priced.
for (const [key, { alias_of: target }] of Object.entries(entries)) {
  if (!target || !/^(?:claude-|gpt-|gemini\/gemini-|xai\/grok-|zai\/glm-|moonshot\/kimi-|deepseek\/deepseek-)/.test(key)) continue;
  const name = key.split("/").at(-1);
  const targetName = target.split("/").at(-1);
  if (!rates.has(targetName)) throw new Error(`Missing alias target ${target}`);
  if (rates.has(name)) throw new Error(`Duplicate alias ${name}`);
  rates.set(name, rates.get(targetName));
}

const lines = [...rates.keys()].sort().map((key) =>
  `    ${JSON.stringify(key)}: [${rates.get(key).join(", ")}]`,
);
const output = `{
  "source": "${source}",
  "sha256": "${sha256}",
  "revision": "${revision}",
  "usdPerMillion": {
${lines.join(",\n")}
  }
}
`;
await writeFile(new URL("../src/lib/usage-rates.json", import.meta.url), output);
console.log(`Generated ${rates.size} model rates from LiteLLM ${revision}`);
