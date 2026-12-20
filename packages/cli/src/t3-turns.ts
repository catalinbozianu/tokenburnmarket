import { createHash } from "node:crypto";
import { statSync } from "node:fs";
import { join } from "node:path";
import type { RuntimeTurn } from "@tokenburnmarket/core";
import { antigravityThreadKey, type AntigravityIndex } from "./antigravity.js";
import { receiptKey } from "./receipts.js";
import { openTurnDatabase, readRows } from "./turn-database.js";
import { usageRoots } from "./usage-environment.js";

type Options = {
  home: string;
  env: NodeJS.ProcessEnv;
  since?: string;
  now: Date;
  warn?: (message: string) => void;
  antigravity?: AntigravityIndex;
};

type Interval = { thread: string; start: number; end: number; model: string };
type Entry = { key: string; turn: RuntimeTurn; agy?: Interval };

// T3's tokenUsage is context occupancy. Only turnTokenUsage describes work
// performed on this turn. A resumed thread can change native session, so use
// the original run attempt before falling back to the thread for child turns.
const TURNS = `
  SELECT p.started_at, p.completed_at,
         json_extract(p.payload_json, '$.nativeTurnRef.driver') AS driver,
         json_extract(p.payload_json, '$.nativeTurnRef.nativeId') AS turn,
         coalesce(
           json_extract(p.payload_json, '$.nativeThreadRef.nativeId'),
           CASE WHEN json_valid(a.payload_json) THEN json_extract(a.payload_json, '$.nativeThreadId') END,
           CASE WHEN json_valid(t.payload_json) THEN json_extract(t.payload_json, '$.nativeThreadRef.nativeId') END
         ) AS session,
         json_extract(p.payload_json, '$.model') AS model,
         p.payload_json -> '$.turnTokenUsage' AS usage
    FROM orchestration_v2_projection_provider_turns p
    LEFT JOIN orchestration_v2_projection_run_attempts a
      ON a.attempt_id = p.run_attempt_id AND a.thread_id = p.thread_id
     AND a.provider_thread_id = p.provider_thread_id
    LEFT JOIN orchestration_v2_projection_provider_threads t
      ON t.provider_thread_id = p.provider_thread_id
   WHERE p.status = 'completed' AND p.started_at >= ?
     AND CASE WHEN json_valid(p.payload_json)
              THEN coalesce(json_extract(p.payload_json, '$.promptDropped'), 0) = 0 END
`;

function timestamp(value: unknown): number {
  if (typeof value !== "string" || value < "2000-01-01" ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)) return NaN;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value.slice(0, 10) ? ms : NaN;
}

function count(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function nativeId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

function parseTurn(row: Record<string, unknown>, now: number): Entry | null {
  const { driver, session, turn, usage } = row;
  const provider = driver === "codex" ? "codex" : driver === "claudeAgent" ? "claude"
    : driver === "antigravity" ? "antigravity" : null;
  if (!provider || !nativeId(session) || !nativeId(turn) || turn.startsWith("turn:") ||
      typeof usage !== "string") return null;

  const start = timestamp(row.started_at);
  const end = timestamp(row.completed_at);
  if (!(start <= end && end <= now) || Math.floor(start / 86_400_000) !== Math.floor(end / 86_400_000)) return null;

  const u = JSON.parse(usage) as Record<string, unknown> | null;
  if (u?.usageStatus !== "complete" || u.usageScope !== "main_agent" ||
      (u.localCommand !== undefined && u.localCommand !== false) ||
      !Array.isArray(u.models) || u.models.length !== 1) return null;
  const model = u.models[0];
  if (typeof model !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_.:@-]{0,127}$/.test(model) ||
      (row.model != null && row.model !== model)) return null;

  // T3 input includes cache reads and writes. Never add otherUsage
  // (subagents and compactions) to this turn.
  const { inputTokens, cachedInputTokens, outputTokens } = u;
  // Codex omits the write counter on versions without cacheWriteInputTokens.
  // Never infer a positive write count or fill in a malformed field.
  const cacheCreationTokens = provider === "codex" && u.cacheCreationTokens === undefined ? 0 : u.cacheCreationTokens;
  // Claude's transcript includes reasoning in output and has no separate bucket.
  const reasoningTokens = provider === "claude" && u.reasoningTokens === undefined ? 0 : u.reasoningTokens;
  if (!count(inputTokens) || !count(cachedInputTokens) || !count(cacheCreationTokens) ||
      !count(outputTokens) || !count(reasoningTokens) || reasoningTokens > outputTokens) return null;
  const agy = provider === "antigravity";
  // agy write accounting has not been validated against a nonzero sample.
  if (agy && cacheCreationTokens !== 0) return null;
  const fresh = inputTokens - cachedInputTokens - cacheCreationTokens;
  const total = inputTokens + outputTokens;
  if (fresh < 0 || !count(total) || outputTokens === 0) return null;
  const reasoning = provider === "claude" ? 0 : reasoningTokens;
  return {
    key: receiptKey(new Date(start).toISOString().slice(0, 10), provider, model),
    agy: agy ? { thread: antigravityThreadKey(session), start, end, model } : undefined,
    turn: {
      hash: createHash("sha256").update(JSON.stringify(["t3-turn-v1", driver, session, turn])).digest("hex"),
      inputTokens: fresh,
      cachedInputTokens,
      cacheWriteTokens: cacheCreationTokens,
      outputTokens: outputTokens - reasoning,
      reasoningTokens: reasoning,
    },
  };
}

// agy identifies effort variants separately while ccusage bills the base
// model. Resolve only observed pairs, without stripping suffixes in general.
const AGY_VARIANTS = new Map([
  [1532, ["gemini-4-neon-high", "gemini-4-neon"]],
  [1535, ["gemini-4-neon-xhigh", "gemini-4-neon"]],
  [1427, ["gemini-4-carbon-high", "gemini-4-carbon"]],
]);
const COUNTERS = ["inputTokens", "cachedInputTokens", "cacheWriteTokens", "outputTokens", "reasoningTokens"] as const;

/** agy turn references are weak. Require exact agreement with every response
 * in a unique native session interval, then use provider response identities. */
function reconcileAntigravity(
  windows: Map<string, Array<Interval & { turn: RuntimeTurn }>>,
  index: AntigravityIndex,
  add: (key: string, turn: RuntimeTurn) => void,
): void {
  for (const [thread, intervals] of windows) {
    const steps = index.get(thread);
    if (!steps) continue;
    intervals.sort((a, b) => a.start - b.start);
    let cursor = 0;
    let lastEnd = -Infinity;
    for (const [i, interval] of intervals.entries()) {
      const { start, end, model, turn } = interval;
      const overlaps = start <= lastEnd || (intervals[i + 1]?.start ?? Infinity) <= end;
      lastEnd = Math.max(lastEnd, end);
      if (overlaps) continue;
      while (cursor < steps.length && steps[cursor]!.at < start) cursor++;
      const first = cursor;
      while (cursor < steps.length && steps[cursor]!.at <= end) cursor++;
      const responses = steps.slice(first, cursor);
      const billed = responses[0]?.model;
      if (!billed || !responses.every((step) => {
        const variant = AGY_VARIANTS.get(step.modelId);
        return step.model === billed && (model === billed || (variant?.[0] === model && variant[1] === billed));
      })) continue;
      if (!COUNTERS.every((key) => responses.reduce((sum, step) => sum + step.turn[key], 0) === turn[key])) continue;
      const key = receiptKey(new Date(start).toISOString().slice(0, 10), "antigravity", billed);
      for (const response of responses) add(key, response.turn);
    }
  }
}

function readProfile(path: string, options: Options): Entry[] {
  if (!statSync(path, { throwIfNoEntry: false })?.isFile()) return [];
  const db = openTurnDatabase(path);
  try {
    db.exec("PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=100");
    const entries: Entry[] = [];
    for (const row of readRows(db.prepare(TURNS), options.since ?? "")) {
      const entry = parseTurn(row, options.now.getTime());
      if (entry) entries.push(entry);
    }
    return entries;
  } finally {
    db.close();
  }
}

/** Local corroboration only. Neither native identifiers nor message content leave this reader. */
export function readT3Turns(options: Options): Map<string, RuntimeTurn[]> {
  const roots = usageRoots(options.env.T3CODE_HOME, options.home, [join(options.home, ".t3")]);
  const unique = new Map<string, Entry | null>();
  for (const root of roots) {
    for (const profile of ["userdata", "dev"]) {
      try {
        for (const entry of readProfile(join(root, profile, "statev2.sqlite"), options)) {
          const previous = unique.get(entry.turn.hash);
          if (previous === undefined) unique.set(entry.turn.hash, entry);
          // A conflicting copy disqualifies the identity in every bucket.
          else if (previous && JSON.stringify(previous) !== JSON.stringify(entry)) unique.set(entry.turn.hash, null);
        }
      } catch {
        options.warn?.("Could not read T3 Code turn history for a local profile. Skipping that profile.");
      }
    }
  }
  const result = new Map<string, RuntimeTurn[]>();
  const windows = new Map<string, Array<Interval & { turn: RuntimeTurn }>>();
  function add(key: string, turn: RuntimeTurn) {
    const turns = result.get(key);
    if (turns) turns.push(turn);
    else result.set(key, [turn]);
  }
  for (const entry of unique.values()) {
    if (!entry) continue;
    if (entry.agy) {
      const intervals = windows.get(entry.agy.thread) ?? [];
      intervals.push({ ...entry.agy, turn: entry.turn });
      windows.set(entry.agy.thread, intervals);
    } else add(entry.key, entry.turn);
  }
  if (options.antigravity) reconcileAntigravity(windows, options.antigravity, add);
  for (const turns of result.values()) turns.sort((a, b) => a.hash.localeCompare(b.hash));
  return result;
}
