import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readProviderReport } from "./provider-reports";

const options = { day: "2026-09-01", apiKeyId: "apikey_fixture", adminKey: "fixture-admin" };
const start = "2026-09-01T00:00:00Z";
const end = "2026-09-02T00:00:00Z";
const refreshed = "2026-09-03T08:30:00Z";
const expected = { inputTokens: 500, cachedInputTokens: 400, cacheWriteTokens: 100, outputTokens: 50 };
const failure = "Provider usage report is unavailable or incomplete.";

function openai(model = "gpt-5") {
  return {
    object: "page", has_more: false, next_page: null,
    data: [{
      object: "bucket", start_time: Date.parse(start) / 1000, end_time: Date.parse(end) / 1000,
      results: [{
        object: "organization.usage.completions.result",
        model, api_key_id: options.apiKeyId, num_model_requests: 3,
        input_tokens: 1000, input_uncached_tokens: 500, input_cached_tokens: 400,
        input_cache_write_tokens: 100, input_cache_write_30m_tokens: 60,
        input_cache_write_12h_tokens: 40, output_tokens: 50,
      }],
    }],
  };
}

function anthropic(model = "claude-sonnet-4") {
  return {
    has_more: false, next_page: null, data_refreshed_at: refreshed,
    data: [{
      starting_at: start, ending_at: end,
      group: { api_key_id: options.apiKeyId, model },
      usage: {
        requests: 2, total_tokens: 1050, uncached_input_tokens: 500, cache_read_input_tokens: 400,
        cache_creation: { ephemeral_5m_input_tokens: 60, ephemeral_1h_input_tokens: 40 },
        output_tokens: 50,
      },
    }],
  };
}

function responses(...pages: unknown[]) {
  return vi.fn<typeof fetch>(async () => {
    const page = pages.shift();
    if (page instanceof Error) throw page;
    if (page instanceof Response) return page;
    return Response.json(page);
  });
}

describe("readProviderReport", () => {
  beforeEach(() => {
    vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-09-04T14:00:00Z"));
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(["openai", "anthropic"] as const)("reads every %s page with one fixed key and UTC bucket", async (provider) => {
    const first = provider === "openai" ? openai("one") : anthropic("one");
    const last = provider === "openai" ? openai("two") : anthropic("two");
    const cursor = "opaque+/=&page=ignored";
    const fetch = responses({ ...first, has_more: true, next_page: cursor }, last);
    const result = await readProviderReport({ ...options, provider, fetch });
    expect(result).toEqual(new Map([["one", expected], ["two", expected]]));
    expect(fetch).toHaveBeenCalledTimes(2);
    for (const [index, [input, init]] of fetch.mock.calls.entries()) {
      const url = new URL(String(input));
      const params = url.searchParams;
      const headers = new Headers(init?.headers);
      expect(init).toMatchObject({ redirect: "error", cache: "no-store" });
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      expect(init?.signal).toBe(fetch.mock.calls[0][1]?.signal);
      expect(url.href).not.toContain(options.adminKey);
      expect(params.getAll("page")).toEqual(index ? [cursor] : []);
      expect(params.getAll("api_key_ids[]")).toEqual([options.apiKeyId]);
      expect(params.getAll("group_by[]")).toEqual(["api_key_id", "model"]);
      if (provider === "openai") {
        expect(url.origin + url.pathname).toBe("https://api.openai.com/v1/organization/usage/completions");
        expect(headers.get("authorization")).toBe("Bearer fixture-admin");
        expect(headers.has("x-api-key")).toBe(false);
        expect(params.get("bucket_width")).toBe("1d");
        expect(params.get("start_time")).toBe(String(Date.parse(start) / 1000));
        expect(params.get("end_time")).toBe(String(Date.parse(end) / 1000));
      } else {
        expect(url.origin + url.pathname).toBe("https://api.anthropic.com/v1/organizations/analytics/usage");
        expect(headers.get("x-api-key")).toBe("fixture-admin");
        expect(headers.has("authorization")).toBe(false);
        expect(headers.get("anthropic-version")).toBe("2026-10-21");
        expect(headers.get("anthropic-beta")).toBe("analytics-usage-cost-2026-08-24");
        expect(params.get("time_bucket_width")).toBe("1d");
        expect(params.get("starting_at")).toBe(new Date(start).toISOString());
        expect(params.get("ending_at")).toBe(new Date(end).toISOString());
      }
    }
  });

  it.each([
    { day: "2026-02-29" }, { day: "2026-09-01T00:00:00Z" },
    { day: "2026-09-04" }, { day: "2999-01-01" },
    { apiKeyId: "" }, { apiKeyId: "sk-secret" }, { apiKeyId: options.adminKey }, { adminKey: "" },
  ])("rejects invalid credentials or an invalid/open day before a request ($day)", async (changes) => {
    const fetch = responses();
    await expect(readProviderReport({ ...options, provider: "openai", fetch, ...changes })).rejects.toThrow(failure);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    { api_key_id: "other" }, { api_key_id: null }, { model: null }, { model: "" },
    { object: "organization.usage.embeddings.result" }, { num_model_requests: 0 },
    { input_cached_tokens: undefined }, { input_uncached_tokens: 999 },
    { input_cache_write_tokens: 90 }, { input_cached_tokens: 1100, input_uncached_tokens: undefined },
    { output_tokens: -1 }, { input_tokens: 3.5 }, { output_tokens: Number.MAX_SAFE_INTEGER },
  ])("rejects invalid OpenAI groups or arithmetic %o", async (changes) => {
    const page = openai();
    Object.assign(page.data[0].results[0], changes);
    await expect(readProviderReport({ ...options, provider: "openai", fetch: responses(page) })).rejects.toThrow(failure);
  });

  it("accepts OpenAI reports without optional cache-write details and skips zero quantities", async () => {
    const page = openai();
    const row = page.data[0].results[0];
    Object.assign(row, {
      input_cache_write_tokens: undefined, input_cache_write_30m_tokens: null,
      input_cache_write_12h_tokens: undefined, input_uncached_tokens: undefined,
    });
    page.data[0].results.push({ ...row, model: "zero", input_tokens: 0, input_cached_tokens: 0, output_tokens: 0 });
    const report = await readProviderReport({ ...options, provider: "openai", fetch: responses(page) });
    expect(report).toEqual(new Map([["gpt-5", { ...expected, inputTokens: 600, cacheWriteTokens: 0 }]]));
  });

  it.each([
    { ending_at: start }, { starting_at: refreshed },
    { group: { api_key_id: "other", model: "claude" } },
    { group: { api_key_id: options.apiKeyId, model: null } },
    { usage: { ...anthropic().data[0].usage, total_tokens: 1049 } },
    { usage: { ...anthropic().data[0].usage, cache_creation: {} } },
    { usage: undefined, cost: { amount: 1050 } },
  ])("rejects invalid Anthropic groups or arithmetic %o", async (changes) => {
    const page = anthropic();
    Object.assign(page.data[0], changes);
    await expect(readProviderReport({ ...options, provider: "anthropic", fetch: responses(page) })).rejects.toThrow(failure);
  });

  it("rejects stale, unknown and changing export watermarks", async () => {
    for (const data_refreshed_at of [start, null, "invalid", "2026-09-03T08:31:00Z", "2026-09-05T00:00:00Z"]) {
      const fetch = responses(
        { ...anthropic(), has_more: true, next_page: "second" },
        { ...anthropic("other"), data_refreshed_at },
      );
      await expect(readProviderReport({ ...options, provider: "anthropic", fetch })).rejects.toThrow(failure);
    }
  });

  it("allows a complete empty report but rejects an empty continuation", async () => {
    for (const provider of ["openai", "anthropic"] as const) {
      const page = provider === "openai" ? openai() : anthropic();
      const empty = "object" in page ? { ...page, data: [{ ...page.data[0], results: [] }] } : { ...page, data: [] };
      await expect(readProviderReport({ ...options, provider, fetch: responses(empty) })).resolves.toEqual(new Map());
      const fetch = responses({ ...page, has_more: true, next_page: "next" }, empty);
      await expect(readProviderReport({ ...options, provider, fetch })).rejects.toThrow(failure);
    }
  });

  it("discards a report when the shared deadline expires during the next page", async () => {
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    const fetch = responses();
    fetch.mockResolvedValueOnce(Response.json({ ...anthropic(), has_more: true, next_page: "next" }));
    fetch.mockImplementationOnce(async () => {
      controller.abort();
      return Response.json(anthropic("other"));
    });
    await expect(readProviderReport({ ...options, provider: "anthropic", fetch })).rejects.toThrow(failure);
    expect(timeout).toHaveBeenCalledExactlyOnceWith(10_000);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("never releases partial results after a bad window, duplicate group or broken continuation", async () => {
    const page = openai("other");
    const first = { ...openai(), has_more: true, next_page: "next" };
    for (const last of [
      openai(), { ...page, object: "wrong" }, { ...page, data: [] },
      { ...page, data: [{ ...page.data[0], end_time: 1 }] },
      { ...page, has_more: true }, { ...page, has_more: true, next_page: "next" },
      { ...page, next_page: "unused" }, { ...page, has_more: undefined },
    ]) {
      const fetch = responses(first, last);
      await expect(readProviderReport({ ...options, provider: "openai", fetch })).rejects.toThrow(failure);
      expect(fetch).toHaveBeenCalledTimes(2);
    }
  });

  it("caps pages even if every cursor and group is new", async () => {
    const fetch = responses(...Array.from({ length: 11 }, (_, i) => ({
      ...anthropic(String(i)), has_more: true, next_page: String(i),
    })));
    await expect(readProviderReport({ ...options, provider: "anthropic", fetch })).rejects.toThrow(failure);
    expect(fetch).toHaveBeenCalledTimes(10);
  });

  it("does not leak transport errors, response content or redirects", async () => {
    for (const unusable of [
      new Error(options.adminKey), new Response(options.adminKey, { status: 401 }),
      new Response(options.adminKey), Response.redirect("https://example.invalid"),
      Response.json(openai(), { status: 206 }),
    ]) {
      const fetch = responses(unusable);
      const error = await readProviderReport({ ...options, provider: "openai", fetch }).catch((e: Error) => e);
      expect(error).toEqual(new Error(failure));
      expect(error).not.toHaveProperty("cause");
    }
  });
});
