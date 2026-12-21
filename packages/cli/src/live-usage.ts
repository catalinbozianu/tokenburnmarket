/*
  Live usage from Claude Code and Codex, for people who run them outside T3 Code.

  Both agents can report every API response over OpenTelemetry while they work.
  The daemon listens on loopback and keeps one hash per response: the native id
  and the exact counters. A sync then looks for each hash among the calls in the
  local transcripts. Only calls seen in both places become runtime records, so
  editing a transcript later cannot add usage (ADR 0009).

  Telemetry also carries account details. Nothing but the hash is kept.
*/
import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { receiptCutoffDay, type RuntimeTurn } from "@tokenburnmarket/core";
import { receiptKey } from "./receipts.js";

export const LIVE_USAGE_PORT = 47318;
const MAX_BODY_BYTES = 16 * 1024 * 1024;

type Counters = Omit<RuntimeTurn, "hash">;

/** One API response in a local transcript. The ids stay on this machine. */
export interface TranscriptCall {
  provider: "claude" | "codex";
  day: string;
  /** The model its Usage row is filed under. */
  model: string;
  /** What the live event names: Claude's request id, Codex's thread id. */
  source: string;
  /** Unique per response: Claude's request id, Codex's response id. */
  id: string;
  counters: Counters;
}

const sha256 = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

function fingerprint(provider: string, source: string, c: Counters): string {
  return sha256(["live-usage-v1", provider, source,
    c.inputTokens, c.cachedInputTokens, c.cacheWriteTokens, c.outputTokens, c.reasoningTokens]);
}

/** Missing counters are zero. Anything else that is not a whole count spoils the call. */
export function liveCounters(input: unknown, cached: unknown, written: unknown, output: unknown, reasoning: unknown = 0): Counters | null {
  const [i, r, w, o, t] = [input, cached, written, output, reasoning].map((value) => {
    const count = value === undefined ? 0 : typeof value === "string" && value ? Number(value) : value;
    return typeof count === "number" && Number.isSafeInteger(count) && count >= 0 ? count : NaN;
  }) as [number, number, number, number, number];
  if (![i, r, w, o, t].every(Number.isSafeInteger) || o === 0) return null;
  return { inputTokens: i, cachedInputTokens: r, cacheWriteTokens: w, outputTokens: o, reasoningTokens: t };
}

/** Codex counts cache inside input and reasoning inside output. Rows keep them apart. */
export function codexCounters(input: unknown, cached: unknown, written: unknown, output: unknown, reasoning: unknown): Counters | null {
  const c = liveCounters(input, cached, written, output, reasoning);
  if (!c) return null;
  const inputTokens = c.inputTokens - c.cachedInputTokens - c.cacheWriteTokens;
  const outputTokens = c.outputTokens - c.reasoningTokens;
  return inputTokens < 0 || outputTokens < 0 ? null : { ...c, inputTokens, outputTokens };
}

function list(value: unknown, key: string): Record<string, unknown>[] {
  const items = (value as Record<string, unknown> | null)?.[key];
  return Array.isArray(items) ? items.filter((item) => typeof item === "object" && item !== null) : [];
}

/** Fingerprints of the completed responses in one OTLP/JSON logs request. */
export function liveFingerprints(body: unknown): string[] {
  const found: string[] = [];
  for (const record of list(body, "resourceLogs").flatMap((r) => list(r, "scopeLogs")).flatMap((s) => list(s, "logRecords"))) {
    const a = Object.fromEntries(list(record, "attributes").map(({ key, value }) =>
      [String(key), Object.values((value ?? {}) as Record<string, unknown>)[0]]));
    if (a["event.name"] === "api_request" && typeof a.request_id === "string" && a.request_id) {
      const c = liveCounters(a.input_tokens, a.cache_read_tokens, a.cache_creation_tokens, a.output_tokens);
      if (c) found.push(fingerprint("claude", a.request_id, c));
    } else if (a["event.name"] === "codex.sse_event" && a["event.kind"] === "response.completed" &&
        typeof a["conversation.id"] === "string" && a["conversation.id"]) {
      const c = codexCounters(a.input_token_count, a.cached_token_count, a.cache_write_token_count,
        a.output_token_count, a.reasoning_token_count);
      if (c) found.push(fingerprint("codex", a["conversation.id"], c));
    }
  }
  return found;
}

const liveDir = (configDir: string) => join(configDir, "live-usage");

/** One file per UTC day of arrival, dropped once its receipts have expired. */
export function saveFingerprints(configDir: string, hashes: readonly string[], now = new Date()): void {
  if (!hashes.length) return;
  const dir = liveDir(configDir);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const name of readdirSync(dir)) {
    if (/^\d{4}-\d\d-\d\d$/.test(name) && name < receiptCutoffDay(now)) rmSync(join(dir, name), { force: true });
  }
  appendFileSync(join(dir, now.toISOString().slice(0, 10)), `${hashes.join("\n")}\n`, { mode: 0o600 });
}

function readFingerprints(configDir: string): Set<string> {
  const dir = liveDir(configDir);
  try {
    return new Set(readdirSync(dir).flatMap((name) => readFileSync(join(dir, name), "utf8").split("\n")));
  } catch {
    return new Set(); // Nothing recorded yet.
  }
}

/** Transcript calls that were also reported live, as runtime records per Usage row. */
export function readLiveTurns(configDir: string, calls: readonly TranscriptCall[]): Map<string, RuntimeTurn[]> {
  const seen = readFingerprints(configDir);
  const rows = new Map<string, Map<string, RuntimeTurn>>();
  const claimed = new Set<string>();
  for (const call of calls) {
    if (!seen.has(fingerprint(call.provider, call.source, call.counters))) continue;
    // Resumed and forked sessions repeat calls across files.
    const hash = sha256(["live-turn-v1", call.provider, call.id]);
    if (claimed.has(hash)) continue;
    claimed.add(hash);
    const key = receiptKey(call.day, call.provider, call.model);
    if (!rows.has(key)) rows.set(key, new Map());
    rows.get(key)!.set(hash, { hash, ...call.counters });
  }
  return new Map([...rows].map(([key, turns]) =>
    [key, [...turns.values()].sort((a, b) => a.hash.localeCompare(b.hash))]));
}

const total = (turns: readonly RuntimeTurn[]) => turns.reduce((sum, t) =>
  sum + t.inputTokens + t.cachedInputTokens + t.cacheWriteTokens + t.outputTokens + t.reasoningTokens, 0);

/** T3 Code runs the same agents, so its turns can be the same work. Use the fuller source, never both. */
export function fullerTurns(a: RuntimeTurn[] | undefined, b: RuntimeTurn[] | undefined): RuntimeTurn[] | undefined {
  return total(b ?? []) > total(a ?? []) ? b : a;
}

/**
 * Listen for OTLP/JSON logs on loopback. Requiring a JSON content type keeps web
 * pages out: a browser has to ask first, and this server never says yes.
 */
export function listenForLiveUsage(
  configDir: string,
  log: (line: string) => void,
  port = LIVE_USAGE_PORT,
): Server {
  const server = createServer((request, response) => {
    const reply = (status: number) => response.writeHead(status, { "content-type": "application/json" }).end("{}");
    if (request.method !== "POST" || request.url !== "/v1/logs") return void reply(404);
    if (!request.headers["content-type"]?.startsWith("application/json")) return void reply(415);
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size <= MAX_BODY_BYTES) chunks.push(chunk);
    });
    request.on("end", () => {
      if (size > MAX_BODY_BYTES) return reply(413);
      let body: unknown;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        return reply(400);
      }
      try {
        saveFingerprints(configDir, liveFingerprints(body));
        reply(200);
      } catch (error) {
        log(`Could not record live usage: ${error instanceof Error ? error.message : String(error)}`);
        reply(503);
      }
    });
  });
  server.on("error", (error) => log(`Live usage is off: ${error.message}`));
  server.listen(port, "127.0.0.1");
  return server;
}
