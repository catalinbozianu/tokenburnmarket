import { strict as assert } from "node:assert";
import { z } from "zod";

export type ProviderTotals = {
  inputTokens: number;
  cachedInputTokens: number;
  cacheWriteTokens: number;
  /** Includes any reasoning tokens. */
  outputTokens: number;
};

type ReportOptions = {
  provider: "openai" | "anthropic";
  apiKeyId: string;
  adminKey: string;
  day: string;
  fetch?: typeof fetch;
};

const count = z.int().nonnegative();
const timestamp = z.iso.datetime({ offset: true }).transform(Date.parse);
const model = z.string().min(1).max(512).regex(/^\S+$/);
const pagination = {
  has_more: z.boolean(),
  next_page: z.string().min(1).max(4096).regex(/^\S+$/).nullish(),
};

// https://developers.openai.com/api/reference/resources/admin/subresources/organization/subresources/usage/methods/completions
const completions = z.object({
  ...pagination,
  object: z.literal("page"),
  data: z.array(z.object({
    object: z.literal("bucket"),
    start_time: count,
    end_time: count,
    results: z.array(z.object({
      object: z.literal("organization.usage.completions.result"),
      api_key_id: z.string(),
      model,
      num_model_requests: count,
      input_tokens: count,
      input_cached_tokens: count,
      input_cache_write_tokens: count.optional(),
      input_cache_write_30m_tokens: count.nullish(),
      input_cache_write_12h_tokens: count.optional(),
      input_uncached_tokens: count.optional(),
      output_tokens: count,
    })),
  })).length(1),
});

// https://platform.claude.com/docs/en/manage-claude/usage-cost-analytics-api
// https://platform.claude.com/docs/en/api/beta/organization/analytics/usage/list
const analytics = z.object({
  ...pagination,
  data_refreshed_at: timestamp,
  data: z.array(z.object({
    starting_at: timestamp,
    ending_at: timestamp,
    group: z.object({ api_key_id: z.string(), model: model.nullable() }),
    usage: z.object({
      requests: count,
      uncached_input_tokens: count,
      cache_read_input_tokens: count,
      cache_creation: z.object({
        ephemeral_5m_input_tokens: count,
        ephemeral_1h_input_tokens: count,
      }),
      output_tokens: count,
      total_tokens: count,
    }),
  })).max(1000),
});

function requestFor({ provider, apiKeyId, adminKey }: ReportOptions, start: number, end: number) {
  const headers = new Headers({ Accept: "application/json" });
  let url: URL;
  if (provider === "openai") {
    url = new URL("https://api.openai.com/v1/organization/usage/completions");
    headers.set("Authorization", `Bearer ${adminKey}`);
    url.searchParams.set("start_time", String(start / 1000));
    url.searchParams.set("end_time", String(end / 1000));
    url.searchParams.set("bucket_width", "1d");
    url.searchParams.set("limit", "1");
  } else {
    assert(provider === "anthropic");
    url = new URL("https://api.anthropic.com/v1/organizations/analytics/usage");
    headers.set("x-api-key", adminKey);
    headers.set("anthropic-version", "2026-10-21");
    headers.set("anthropic-beta", "analytics-usage-cost-2026-08-24");
    url.searchParams.set("starting_at", new Date(start).toISOString());
    url.searchParams.set("ending_at", new Date(end).toISOString());
    url.searchParams.set("time_bucket_width", "1d");
    url.searchParams.set("limit", "1000");
  }
  url.searchParams.set("api_key_ids[]", apiKeyId);
  url.searchParams.append("group_by[]", "api_key_id");
  url.searchParams.append("group_by[]", "model");
  return { url, headers };
}

/**
 * Server-only. The caller must independently bind the dedicated key ID to a
 * single builder. An empty map or an error cannot confirm any local usage.
 * Provider reports may be revised, even after the UTC day has closed.
 */
export async function readProviderReport(options: ReportOptions): Promise<Map<string, ProviderTotals>> {
  try {
    assert(typeof window === "undefined");
    const { day, apiKeyId, adminKey, provider } = options;
    assert(z.iso.date().safeParse(day).success);
    const start = Date.parse(`${day}T00:00:00Z`);
    const end = start + 86_400_000;
    assert(end <= Date.now());
    assert(typeof apiKeyId === "string" && /^[A-Za-z0-9_-]{1,256}$/.test(apiKeyId));
    assert(typeof adminKey === "string" && /^[!-~]+$/.test(adminKey));
    assert(!apiKeyId.startsWith("sk-") && apiKeyId !== adminKey);

    const { url, headers } = requestFor(options, start, end);
    const signal = AbortSignal.timeout(10_000);
    const totals = new Map<string, ProviderTotals>();
    const cursors = new Set<string>();
    let refreshedAt: number | undefined;
    function record(name: string | null, requests: number, tokens: ProviderTotals, total: number) {
      const sum = tokens.inputTokens + tokens.cachedInputTokens + tokens.cacheWriteTokens + tokens.outputTokens;
      assert(tokens.inputTokens >= 0 && Number.isSafeInteger(sum) && sum === total);
      if (sum === 0) return;
      // The requested dimensions identify exactly one row per model.
      assert(name && requests > 0 && !totals.has(name));
      totals.set(name, tokens);
    }

    for (let page = 0; page < 10; page++) {
      const response = await (options.fetch ?? fetch)(url.href, {
        headers, signal, redirect: "error", cache: "no-store",
      });
      assert(response.status === 200 && !response.redirected);
      const body: unknown = await response.json();
      signal.throwIfAborted();
      const report = provider === "openai" ? completions.parse(body) : analytics.parse(body);
      if ("object" in report) {
        const [bucket] = report.data;
        assert(bucket.start_time === start / 1000 && bucket.end_time === end / 1000);
        assert(bucket.results.length > 0 || (page === 0 && !report.has_more));
        for (const row of bucket.results) {
          assert(row.api_key_id === apiKeyId);
          // OpenAI's input total includes cache reads and writes. Older reports
          // can omit retention details, so check every supplied breakdown.
          const writes = row.input_cache_write_tokens ?? 0;
          const short = row.input_cache_write_30m_tokens;
          const long = row.input_cache_write_12h_tokens;
          assert((short ?? 0) + (long ?? 0) <= writes);
          if (short != null && long != null) assert(short + long === writes);
          const input = row.input_tokens - row.input_cached_tokens - writes;
          assert(row.input_uncached_tokens === undefined || row.input_uncached_tokens === input);
          record(row.model, row.num_model_requests, {
            inputTokens: input,
            cachedInputTokens: row.input_cached_tokens,
            cacheWriteTokens: writes,
            outputTokens: row.output_tokens,
          }, row.input_tokens + row.output_tokens);
        }
      } else {
        assert(report.data.length > 0 || (page === 0 && !report.has_more));
        assert(report.data_refreshed_at >= end && report.data_refreshed_at <= Date.now());
        assert(refreshedAt === undefined || refreshedAt === report.data_refreshed_at);
        refreshedAt = report.data_refreshed_at;
        for (const { group, usage, starting_at, ending_at } of report.data) {
          assert(starting_at === start && ending_at === end && group.api_key_id === apiKeyId);
          const writes = usage.cache_creation;
          record(group.model, usage.requests, {
            inputTokens: usage.uncached_input_tokens,
            cachedInputTokens: usage.cache_read_input_tokens,
            cacheWriteTokens: writes.ephemeral_5m_input_tokens + writes.ephemeral_1h_input_tokens,
            outputTokens: usage.output_tokens,
          }, usage.total_tokens);
        }
      }
      const cursor = report.next_page;
      if (!report.has_more) {
        assert(cursor == null);
        return totals;
      }
      assert(cursor && !cursors.has(cursor));
      cursors.add(cursor);
      url.searchParams.set("page", cursor);
    }
    throw new Error("Too many pages");
  } catch {
    // Network exceptions and provider error bodies can contain credentials.
    throw new Error("Provider usage report is unavailable or incomplete.");
  }
}
