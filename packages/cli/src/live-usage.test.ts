import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request, type Server } from "node:http";
import { Server as NetServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fullerTurns, listenForLiveUsage, liveFingerprints, liveUsageStatus, readLiveTurns, saveFingerprints,
  type LiveListener, type TranscriptCall,
} from "./live-usage.js";
import { readClaudeStreams, readCodexStreams, receiptKey } from "./receipts.js";

const day = "2026-12-21";
const now = new Date(`${day}T12:00:00.000Z`);
let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "live-usage-test-")); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

type Value = string | number;
type Event = Record<string, Value>;
function logs(...records: Event[]) {
  return { resourceLogs: [{ scopeLogs: [{ logRecords: records.map((record) => ({
    attributes: Object.entries(record).map(([key, value]) =>
      ({ key, value: typeof value === "number" ? { intValue: value } : { stringValue: value } })),
  })) }] }] };
}
const record = (...events: Event[]) => saveFingerprints(dir, liveFingerprints(logs(...events)), now);

const claudeEvent = {
  "event.name": "api_request", "event.timestamp": `${day}T10:00:00.020Z`,
  request_id: "req_secret", "user.email": "secret@example.com", model: "claude-haiku-5-5",
  input_tokens: 2, cache_read_tokens: 100, cache_creation_tokens: 30, output_tokens: 7,
};
// Codex sends its counters as strings.
const codexEvent = {
  "event.name": "codex.sse_event", "event.kind": "response.completed", "event.timestamp": `${day}T10:00:00.000Z`,
  "conversation.id": "thread-secret", model: "gpt-6.2-astra",
  input_token_count: "100", cached_token_count: "60", cache_write_token_count: "10",
  output_token_count: "9", reasoning_token_count: "4",
};

type ClaudeLine = { usage?: Record<string, unknown>; requestId?: string | null; model?: string; at?: string };
function claudeTurns(line: ClaudeLine = {}) {
  const root = join(dir, "claude");
  mkdirSync(join(root, "projects/p"), { recursive: true });
  const text = JSON.stringify({
    type: "assistant", requestId: line.requestId === undefined ? "req_secret" : line.requestId,
    timestamp: line.at ?? `${day}T10:00:00.000Z`, message: {
      id: "msg_1", model: line.model ?? "claude-haiku-5-5",
      usage: { input_tokens: 2, cache_read_input_tokens: 100, cache_creation_input_tokens: 30, output_tokens: 7, ...line.usage },
    },
  });
  // A resumed session repeats the message.
  writeFileSync(join(root, "projects/p/a.jsonl"), `${text}\n${text}\n`);
  const calls: TranscriptCall[] = [];
  readClaudeStreams([root], undefined, (call) => calls.push(call));
  return readLiveTurns(dir, calls, now);
}

type CodexLine = { id: string; at?: string; file?: string; output?: number };
function codexTurns(...lines: CodexLine[]) {
  const root = join(dir, "codex");
  mkdirSync(join(root, "sessions"), { recursive: true });
  for (const file of new Set(lines.map((line) => line.file ?? "a"))) {
    writeFileSync(join(root, `sessions/${file}.jsonl`), [
      { timestamp: `${day}T09:00:00.000Z`, type: "session_meta", payload: { id: file } },
      ...lines.filter((line) => (line.file ?? "a") === file).map((line) => ({
        timestamp: line.at ?? `${day}T10:00:00.000Z`, type: "token_usage_record", payload: {
          thread_id: "thread-secret", response_id: line.id, model: "gpt-6.2-astra",
          usage: { input_tokens: 100, cached_input_tokens: 60, cache_write_input_tokens: 10,
            output_tokens: line.output ?? 9, reasoning_output_tokens: line.output === 0 ? 0 : 4 },
        },
      })),
    ].map((line) => JSON.stringify(line)).join("\n"));
  }
  const calls: TranscriptCall[] = [];
  readCodexStreams([root], undefined, { onCall: (call) => calls.push(call) });
  return readLiveTurns(dir, calls, now).get(receiptKey(day, "codex", "gpt-6.2-astra")) ?? [];
}

describe("live usage", () => {
  it("scores a Claude Code response seen live and in the transcript, once", () => {
    record(claudeEvent);
    expect(claudeTurns().get(receiptKey(day, "claude", "claude-haiku-5-5"))).toEqual([{
      hash: expect.stringMatching(/^[0-9a-f]{64}$/),
      inputTokens: 2, cachedInputTokens: 100, cacheWriteTokens: 30, outputTokens: 7, reasoningTokens: 0,
    }]);
  });

  it("scores a Codex response with cache and reasoning split out", () => {
    record(codexEvent);
    expect(codexTurns({ id: "resp_1" })).toEqual([{
      hash: expect.stringMatching(/^[0-9a-f]{64}$/),
      inputTokens: 30, cachedInputTokens: 60, cacheWriteTokens: 10, outputTokens: 5, reasoningTokens: 4,
    }]);
  });

  it("lets one Codex report vouch for one response, however many copies the transcript has", () => {
    record(codexEvent);
    expect(codexTurns({ id: "resp_1" }, { id: "resp_forged" }, { id: "resp_2" })).toHaveLength(1);
  });

  it("counts two real Codex responses with identical counters twice", () => {
    record(codexEvent, { ...codexEvent, "event.timestamp": `${day}T10:00:05.000Z` });
    expect(codexTurns({ id: "resp_1" }, { id: "resp_2", at: `${day}T10:00:05.000Z` })).toHaveLength(2);
  });

  it("counts a report the exporter sent twice once", () => {
    record(codexEvent);
    record(codexEvent);
    expect(codexTurns({ id: "resp_1" }, { id: "resp_2" })).toHaveLength(1);
  });

  it("counts a response copied into a forked Codex rollout once and leaves other reports alone", () => {
    record(codexEvent, { ...codexEvent, "event.timestamp": `${day}T10:00:05.000Z` });
    expect(codexTurns({ id: "resp_1" }, { id: "resp_1", file: "fork" },
      { id: "resp_2", file: "fork", at: `${day}T10:00:05.000Z` })).toHaveLength(2);
  });

  it("leaves a response written after the sync began for the next one", () => {
    // ccusage totals are read before the transcripts, so they cannot include it yet.
    const at = `${day}T12:00:00.500Z`;
    record({ ...claudeEvent, "event.timestamp": at });
    expect(claudeTurns({ at }).size).toBe(0);
    expect(codexTurns({ id: "resp_1", at })).toEqual([]);
  });

  it("ignores transcript usage that was never reported live or was changed since", () => {
    expect(claudeTurns().size).toBe(0);
    record(claudeEvent);
    expect(claudeTurns({ usage: { output_tokens: 7_000 } }).size).toBe(0);
    expect(claudeTurns({ requestId: null }).size).toBe(0);
    expect(claudeTurns({ requestId: "req_other" }).size).toBe(0);
  });

  it("does not let the transcript name a dearer model", () => {
    record(claudeEvent);
    expect(claudeTurns({ model: "claude-opus-5-5" }).size).toBe(0);
  });

  it("does not let the transcript move a response to another day", () => {
    record(claudeEvent);
    expect(claudeTurns({ at: "2026-12-20T10:00:00.000Z" }).size).toBe(0);
    expect(claudeTurns({ at: `${day}T10:01:01.000Z` }).size).toBe(0);
  });

  it("matches across midnight and files the response under the transcript's day", () => {
    record({ ...claudeEvent, "event.timestamp": `${day}T00:00:00.010Z` });
    expect([...claudeTurns({ at: "2026-12-20T23:59:59.990Z" }).keys()]).toEqual([receiptKey("2026-12-20", "claude", "claude-haiku-5-5")]);
  });

  it("skips other events, empty responses and malformed fields", () => {
    const { request_id: _id, ...noRequest } = claudeEvent;
    const { model: _model, ...noModel } = claudeEvent;
    expect(liveFingerprints(logs(
      noRequest,
      noModel,
      { ...claudeEvent, "event.name": "user_prompt" },
      { ...claudeEvent, "event.timestamp": "soon" },
      { ...claudeEvent, output_tokens: 0 },
      { ...claudeEvent, input_tokens: -1 },
      { ...claudeEvent, input_tokens: "many" },
      { ...codexEvent, "event.kind": "response.created" },
      { ...codexEvent, output_token_count: "0", reasoning_token_count: "0" },
      { ...codexEvent, cached_token_count: "101" },
    ))).toEqual([]);
    for (const body of [null, 1, [], {}, { resourceLogs: [null] }]) expect(liveFingerprints(body)).toEqual([]);
    expect(codexTurns({ id: "resp_empty", output: 0 })).toEqual([]);
  });

  it("drops recorded days once their receipts expire and never reads them", () => {
    saveFingerprints(dir, liveFingerprints(logs(claudeEvent)), new Date("2026-12-01T12:00:00.000Z"));
    expect(claudeTurns().size).toBe(0);
    record(codexEvent);
    expect(readdirSync(join(dir, "live-usage"))).toEqual([day]);
  });

  it("stops writing when a day is full", () => {
    expect(saveFingerprints(dir, ["a 1"], now, 6)).toBe(true);
    expect(saveFingerprints(dir, ["b 2"], now, 6)).toBe(false);
    expect(readFileSync(join(dir, "live-usage", day), "utf8")).toBe("a 1\n");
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
  let holder: Server;
  let port: number;
  let live: LiveListener | undefined;
  beforeEach(async () => {
    // Holds the port first, so every test also covers a listener that has to retry.
    holder = createServer((_request, response) => void response.end("{}")).listen(0, "127.0.0.1");
    await new Promise((resolve) => holder.once("listening", resolve));
    port = (holder.address() as AddressInfo).port;
  });
  afterEach(() => {
    live?.close();
    live = undefined;
    holder.close();
    holder.closeAllConnections();
  });

  async function start(log: (line: string) => void = () => {}) {
    live = listenForLiveUsage(dir, log, { port, retryMs: 5 });
    await vi.waitFor(async () => expect(await liveUsageStatus(dir, now, port)).toContain("another program is using port"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    holder.close();
    holder.closeAllConnections();
    await vi.waitFor(async () => expect(await liveUsageStatus(dir, now, port)).toMatch(/^listening/));
  }

  function send(body: string, headers: Record<string, string> = {}, method = "POST") {
    return new Promise<number | undefined>((resolve, reject) => {
      request({ host: "127.0.0.1", port, path: "/v1/logs", method, headers: { "content-type": "application/json", ...headers } },
        (response) => { response.resume().on("end", () => resolve(response.statusCode)); }).on("error", reject).end(body);
    });
  }

  it("takes over a busy port once it is free, and says so once", async () => {
    const lines: string[] = [];
    await start((line) => lines.push(line));
    expect(lines).toEqual([expect.stringContaining("Live usage is off, still trying"), "Live usage is on."]);
  });

  it("keeps listening when a single connection fails", async () => {
    const listen = vi.spyOn(NetServer.prototype, "listen");
    const lines: string[] = [];
    try {
      await start((line) => lines.push(line));
      const server = listen.mock.contexts.at(-1) as NetServer;
      const attempts = listen.mock.calls.length;
      server.emit("error", Object.assign(new Error("accept EMFILE"), { code: "EMFILE" }));
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(listen).toHaveBeenCalledTimes(attempts);
      expect(lines.at(-1)).toBe("Live usage missed a connection: EMFILE");
      expect(await send(JSON.stringify(logs(claudeEvent)))).toBe(200);
    } finally {
      listen.mockRestore();
    }
  });

  it("keeps a hash and a time only, and reports the last one", async () => {
    await start();
    expect(await liveUsageStatus(dir, now, port)).toBe("listening, last response never");
    expect(await send(JSON.stringify(logs(claudeEvent, codexEvent)))).toBe(200);
    const [name] = readdirSync(join(dir, "live-usage"));
    expect(readFileSync(join(dir, "live-usage", name!), "utf8")).toMatch(/^([0-9a-f]{64} \d{13}\n){2}$/);
    expect(await liveUsageStatus(dir, now, port)).toBe(`listening, last response ${day}T10:00:00.020Z`);
    live?.close();
    expect(await liveUsageStatus(dir, now, port)).toContain("off, the daemon is not listening");
  });

  it("leaves no trace of the account or the work on disk or in the log", async () => {
    const lines: string[] = [];
    await start((line) => lines.push(line));
    const secrets = {
      "user.email": "secret-email@example.com", "user.id": "secret-user", "user.account_id": "secret-account",
      "user.account_uuid": "secret-uuid", "organization.id": "secret-org", "session.id": "secret-session",
      prompt: "secret-prompt", output: "secret-output", arguments: "secret-command",
    };
    const body = JSON.stringify({ ...logs(
      { ...claudeEvent, ...secrets }, { ...codexEvent, ...secrets },
      { ...secrets, "event.name": "codex.tool_result" }, { ...secrets, "event.name": "secret-event" },
    ), extra: "secret-extra" });
    expect(await send(body)).toBe(200);
    // Every way to fail, too: broken JSON, a refused sender and a disk that cannot be written.
    expect(await send(body.slice(0, -1))).toBe(400);
    expect(await send(body, { host: "secret-host" })).toBe(403);
    const stored = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
      .map((entry) => entry.name + readFileSync(join(entry.parentPath, entry.name), "utf8")).join("\n");
    rmSync(join(dir, "live-usage"), { recursive: true });
    writeFileSync(join(dir, "live-usage"), "");
    expect(await send(body)).toBe(503);

    expect(stored).toMatch(/^\d{4}-\d\d-\d\d([0-9a-f]{64} \d{13}\n){2}$/);
    expect(lines.at(-1)).toMatch(/^Could not record live usage: E[A-Z]+$/);
    expect(stored + lines.join("\n")).not.toMatch(/secret/i);
  });

  it("refuses what a web page could send", async () => {
    await start();
    const body = JSON.stringify(logs(claudeEvent));
    expect(await send(body, { "content-type": "text/plain" })).toBe(415);
    expect(await send(body, { host: `evil.example:${port}` })).toBe(403);
    expect(await send(body, { host: "127.0.0.1:1" })).toBe(403);
    expect(await send("", {}, "OPTIONS")).toBe(404);
    expect(await send("{")).toBe(400);
    expect(readdirSync(dir)).toEqual([]);
    expect(await send(body, { host: `localhost:${port}` })).toBe(200);
  });
});
