import type { SyncDay } from "@tokenburnmarket/core";
import { z } from "zod";
import { readProviderReport, type ProviderTotals } from "./provider-reports";

const bindings = z.array(z.object({
  builderId: z.uuid(),
  deviceId: z.uuid(),
  provider: z.enum(["openai", "anthropic"]),
  apiKeyId: z.string().regex(/^[A-Za-z0-9_-]{1,256}$/),
  fromDay: z.iso.date(),
}).strict());

export type Identity = { builderId: string; id: string };
export type ProviderMatch = "confirmed" | "unavailable" | "mismatch" | "unbound";

/**
 * Bind a dedicated organization key to one device. The device never supplies
 * a URL, a provider credential, a key id, or a decision about its own trust.
 * A fresh cache per upload shares one closed-day report across all models.
 */
export function providerMatcher(
  device: Identity,
  now: Date,
  env: Readonly<Record<string, string | undefined>> = process.env,
  read: typeof readProviderReport = readProviderReport,
): (row: SyncDay) => Promise<ProviderMatch> {
  const configured = env.TBM_PROVIDER_BINDINGS;
  if (!configured) return async () => "unbound";

  let all: z.infer<typeof bindings>;
  try {
    all = bindings.parse(JSON.parse(configured));
  } catch {
    // No validated binding exists. A global configuration problem must
    // not tell every unbound device that its provider report is delayed.
    return async () => "unbound";
  }
  const today = now.toISOString().slice(0, 10);
  const reports = new Map<string, Promise<Map<string, ProviderTotals> | null>>();
  return async (row) => {
    const provider = row.provider === "codex" ? "openai" : row.provider === "claude" ? "anthropic" : null;
    const matches = all.filter((b) => b.provider === provider && b.deviceId === device.id);
    if (!matches.length || row.day >= today) return "unbound";
    const [binding] = matches;
    if (matches.length !== 1 || binding!.builderId !== device.builderId ||
        all.some((b) => b !== binding && b.provider === provider && b.apiKeyId === binding!.apiKeyId)) {
      return "unavailable";
    }
    const { apiKeyId, fromDay } = binding!;
    if (row.day < fromDay) return "unbound";
    const adminKey = provider === "openai" ? env.TBM_OPENAI_ADMIN_KEY : env.TBM_ANTHROPIC_ADMIN_KEY;
    if (!provider || !adminKey) return "unavailable";
    const key = provider + ":" + row.day;
    let report = reports.get(key);
    if (!report) {
      report = read({ provider, apiKeyId, adminKey, day: row.day }).catch(() => null);
      reports.set(key, report);
    }
    const totals = await report;
    if (!totals) return "unavailable";
    const t = totals.get(row.model);
    return t && t.inputTokens === row.inputTokens && t.cachedInputTokens === row.cachedInputTokens &&
      t.cacheWriteTokens === row.cacheWriteTokens && t.outputTokens === row.outputTokens + row.reasoningTokens
      ? "confirmed" : "mismatch";
  };
}
