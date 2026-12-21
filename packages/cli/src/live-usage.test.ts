import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fullerTurns, listenForLiveUsage, liveFingerprints, readLiveTurns, saveFingerprints, type TranscriptCall } from "./live-usage.js";
import { readClaudeStreams, readCodexStreams, receiptKey } from "./receipts.js";

const day = "2026-12-21";
let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "live-usage-test-")); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

type Value = string | number;
function logs(...records: Record<string, Value>[]) {
  return { resourceLogs: [{ scopeLogs: [{ logRecords: records.map((record) => ({
    attributes: Object.entries(record).map(([key, value]) =>
      ({ key, value: typeof value === "number" ? { intValue: value } : { stringValue: value } })),
  })) }] }] };
}

const claudeEvent = {
  "event.name": "api_request", request_id: "req_secret", "user.email": "secret@example.com", model: "claude-opus-5-5",
  input_tokens: 2, cache_read_tokens: 100, cache_creation_tokens: 30, output_tokens: 7,
};
// Codex sends its counters as strings.
const codexEvent = {
  "event.name": "codex.sse_event", "event.kind": "response.completed", "conversation.id": "thread-secret",
  input_token_count: "100", cached_token_count: "60", cache_write_token_count: "10",
  output_token_count: "9", reasoning_token_count: "4",
};

function claudeCalls(usage: Record<string, unknown> = {}, requestId: string | null = "req_secret") {
  const root = join(dir, "claude");
  mkdirSync(join(root, "projects/p"), { recursive: true });
  const line = JSON.stringify({ type: "assistant", requestId, timestamp: `${day}T10:00:00.000Z`, message: {
    id: "msg_1", model: "claude-opus-5-5",
    usage: { input_tokens: 2, cache_read_input_tokens: 100, cache_creation_input_tokens: 30, output_tokens: 7, ...usage },
  } });
  // A resumed session repeats the message.
  writeFileSync(join(root, "projects/p/a.jsonl"), `${line}\n${line}\n`);
  const calls: TranscriptCall[] = [];
  readClaudeStreams([root], day, (call) => calls.push(call));
  return calls;
}

function codexCalls() {
  const root = join(dir, "codex");
  mkdirSync(join(root, "sessions"), { recursive: true });
  const at = `${day}T10:00:00.000Z`;
  writeFileSync(join(root, "sessions/rollout.jsonl"), [
    { timestamp: at, type: "session_meta", payload: { id: "thread-secret" } },
    { timestamp: at, type: "token_usage_record", payload: {
      thread_id: "thread-secret", response_id: "resp_1", model: "gpt-6.2-astra",
      usage: { input_tokens: 100, cached_input_tokens: 60, cache_write_input_tokens: 10, output_tokens: 9, reasoning_output_tokens: 4 },
    } },
  ].map((line) => JSON.stringify(line)).join("\n"));
  const calls: TranscriptCall[] = [];
  readCodexStreams([root], day, { onCall: (call) => calls.push(call) });
  return calls;
}

describe("live usage", () => {
  it("scores a Claude Code response seen live and in the transcript, once", () => {
    saveFingerprints(dir, liveFingerprints(logs(claudeEvent)));
    expect(readLiveTurns(dir, claudeCalls()).get(receiptKey(day, "claude", "claude-opus-5-5"))).toEqual([{
      hash: expect.stringMatching(/^[0-9a-f]{64}$/),
      inputTokens: 2, cachedInputTokens: 100, cacheWriteTokens: 30, outputTokens: 7, reasoningTokens: 0,
    }]);
  });

  it("scores a Codex response with cache and reasoning split out", () => {
    saveFingerprints(dir, liveFingerprints(logs(codexEvent)));
    expect(readLiveTurns(dir, codexCalls()).get(receiptKey(day, "codex", "gpt-6.2-astra"))).toEqual([{
      hash: expect.stringMatching(/^[0-9a-f]{64}$/),
      inputTokens: 30, cachedInputTokens: 60, cacheWriteTokens: 10, outputTokens: 5, reasoningTokens: 4,
    }]);
  });

  it("ignores transcript usage that was never reported live or was changed since", () => {
    expect(readLiveTurns(dir, claudeCalls()).size).toBe(0);
    saveFingerprints(dir, liveFingerprints(logs(claudeEvent)));
    expect(readLiveTurns(dir, claudeCalls({ output_tokens: 7_000 })).size).toBe(0);
    expect(readLiveTurns(dir, claudeCalls({}, null)).size).toBe(0);
  });

  it("skips other events, empty responses and malformed counters", () => {
    expect(liveFingerprints(logs(
      { ...claudeEvent, "event.name": "user_prompt" },
      { ...claudeEvent, output_tokens: 0 },
      { ...claudeEvent, input_tokens: -1 },
      { ...claudeEvent, input_tokens: "many" },
      { ...codexEvent, "event.kind": "response.created" },
      { ...codexEvent, cached_token_count: "101" },
    ))).toEqual([]);
    for (const body of [null, 1, [], {}, { resourceLogs: [null] }]) expect(liveFingerprints(body)).toEqual([]);
  });

  it("drops recorded days once their receipts expire", () => {
    saveFingerprints(dir, ["a"], new Date("2026-12-01T12:00:00.000Z"));
    saveFingerprints(dir, ["b"], new Date("2026-12-21T12:00:00.000Z"));
    expect(readdirSync(join(dir, "live-usage"))).toEqual(["2026-12-21"]);
  });

  it("uses the fuller of two sources without adding them", () => {
    const turn = { hash: "a", inputTokens: 1, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 1, reasoningTokens: 0 };
    const more = [{ ...turn, hash: "b", outputTokens: 5 }];
    expect(fullerTurns([turn], more)).toBe(more);
    expect(fullerTurns(more, [turn])).toBe(more);
    expect(fullerTurns(undefined, undefined)).toBeUndefined();
  });
});

describe("the listener", () => {
  let server: Server;
  let url: string;
  beforeEach(async () => {
    server = listenForLiveUsage(dir, () => {}, 0);
    await new Promise((resolve) => server.once("listening", resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/logs`;
  });
  afterEach(() => {
    server.close();
    server.closeAllConnections();
  });

  const post = (body: string, type = "application/json") =>
    fetch(url, { method: "POST", headers: { "content-type": type }, body });

  it("keeps hashes only", async () => {
    expect((await post(JSON.stringify(logs(claudeEvent, codexEvent)))).status).toBe(200);
    const [name] = readdirSync(join(dir, "live-usage"));
    expect(readFileSync(join(dir, "live-usage", name!), "utf8")).toMatch(/^[0-9a-f]{64}\n[0-9a-f]{64}\n$/);
  });

  it("refuses what a web page could send without asking", async () => {
    expect((await post(JSON.stringify(logs(claudeEvent)), "text/plain")).status).toBe(415);
    expect((await fetch(url, { method: "OPTIONS" })).status).toBe(404);
    expect((await post("{")).status).toBe(400);
    expect(readdirSync(dir)).toEqual([]);
  });
});
