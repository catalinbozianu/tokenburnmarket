import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { antigravityThreadKey, type AntigravityIndex } from "./antigravity.js";
import { receiptKey } from "./receipts.js";
import { readT3Turns } from "./t3-turns.js";

const now = new Date("2026-12-19T13:00:00.000Z");
const key = receiptKey("2026-12-19", "codex", "gpt-5");
let home: string;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "t3-turn-test-"));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

function database(profile = "userdata", root = ".t3") {
  const path = join(home, root, profile, "statev2.sqlite");
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE orchestration_v2_projection_provider_turns (
      thread_id, provider_thread_id, run_attempt_id, status, started_at, completed_at, payload_json
    );
    CREATE TABLE orchestration_v2_projection_provider_threads (provider_thread_id, payload_json);
    CREATE TABLE orchestration_v2_projection_run_attempts (attempt_id, thread_id, provider_thread_id, payload_json);
    INSERT INTO orchestration_v2_projection_provider_threads VALUES
      ('provider', '{"nativeThreadRef":{"nativeId":"secret-current-session"}}');
    INSERT INTO orchestration_v2_projection_run_attempts VALUES
      ('attempt', 'thread', 'provider', '{"nativeThreadId":"secret-original-session"}');
  `);
  return { db, path };
}

type Fixture = {
  turn?: string; model?: string; driver?: string; status?: string; start?: string; end?: string;
  child?: boolean; usage?: Record<string, unknown>; payload?: Record<string, unknown>; raw?: string;
};

function insert(db: DatabaseSync, row: Fixture = {}) {
  const model = row.model ?? "gpt-5";
  const payload = {
    nativeTurnRef: { driver: row.driver ?? "codex", nativeId: row.turn ?? "secret-turn" },
    model,
    turnTokenUsage: {
      usageScope: "main_agent", usageStatus: "complete", models: [model],
      inputTokens: 100, cachedInputTokens: 65, cacheCreationTokens: 10,
      outputTokens: 40, reasoningTokens: 12, hasSubagents: true,
      otherUsage: { inputTokens: 5_000, outputTokens: 9_000 }, ...row.usage,
    },
    tokenUsage: { inputTokens: 999_999, outputTokens: 888_888 },
    prompt: "secret-prompt", ...row.payload,
  };
  db.prepare("INSERT INTO orchestration_v2_projection_provider_turns VALUES ('thread', 'provider', ?, ?, ?, ?, ?)")
    .run(row.child ? null : "attempt", row.status ?? "completed", row.start ?? "2026-12-19T11:00:00.000Z",
      row.end ?? "2026-12-19T11:30:00.000Z", row.raw ?? JSON.stringify(payload));
}

function read(env: NodeJS.ProcessEnv = {}, warn?: (message: string) => void) {
  return readT3Turns({ home, env, now, since: "2026-12-19", warn });
}

const hash = (driver: string, session: string, turn: string) =>
  createHash("sha256").update(JSON.stringify(["t3-turn-v1", driver, session, turn])).digest("hex");

describe("readT3Turns", () => {
  it("uses only the main turn's counters and hashes its original native identity", () => {
    const { db } = database();
    insert(db);
    insert(db, { driver: "claudeAgent", model: "claude-sonnet-4", child: true });
    insert(db, { driver: "antigravity", model: "gemini-3-pro", usage: { cacheCreationTokens: 0 },
      payload: { nativeThreadRef: { nativeId: "secret-direct-session" } } });
    db.close();
    const turns = read();
    const counts = { inputTokens: 25, cachedInputTokens: 65, cacheWriteTokens: 10, outputTokens: 28, reasoningTokens: 12 };
    expect(turns.size).toBe(2);
    expect(turns.get(key)).toEqual([
      { ...counts, hash: hash("codex", "secret-original-session", "secret-turn") },
    ]);
    // An agy turn's weak native identity cannot stand in for response evidence.
    expect(turns.has("2026-12-19 antigravity gemini-3-pro")).toBe(false);
    expect(turns.get("2026-12-19 claude claude-sonnet-4")).toEqual([
      { ...counts, outputTokens: 40, reasoningTokens: 0, hash: hash("claudeAgent", "secret-current-session", "secret-turn") },
    ]);
    expect(JSON.stringify([...turns])).not.toContain("secret");
  });

  it("keeps an eligible neighbor but skips missing, partial, local and inconsistent records", () => {
    const { db } = database();
    const invalid: Fixture[] = [
      { raw: "{bad json" }, { driver: "unknown" }, { turn: " " }, { turn: "turn:local" }, { turn: " trailing " },
      { payload: { nativeThreadRef: { nativeId: " " } } },
      { status: "running" }, { status: "failed" }, { payload: { promptDropped: true } },
      { payload: { turnTokenUsage: undefined } }, { payload: { nativeTurnRef: null } },
      { usage: { localCommand: true } }, { usage: { usageScope: "all" } }, { usage: { usageStatus: "partial" } },
      { model: "/secret/path" }, { usage: { models: [] } }, { usage: { models: undefined } },
      { usage: { models: ["gpt-5", "other"] } }, { usage: { models: ["other"] } },
      { usage: { inputTokens: "100" } }, { usage: { cachedInputTokens: undefined } },
      { usage: { reasoningTokens: undefined } }, { driver: "antigravity", usage: { reasoningTokens: undefined } },
      { usage: { cacheCreationTokens: -1 } }, { usage: { outputTokens: 0.1 } },
      { usage: { outputTokens: 0, reasoningTokens: 0 } }, { usage: { cacheCreationTokens: null } },
      { driver: "claudeAgent", usage: { cacheCreationTokens: undefined } },
      { usage: { inputTokens: Number.MAX_SAFE_INTEGER } }, { usage: { reasoningTokens: 41 } },
      { usage: { cacheCreationTokens: 36 } }, { usage: { reasoningTokens: null } },
      { usage: { inputTokens: 0, cachedInputTokens: 0, cacheCreationTokens: 0, outputTokens: 0, reasoningTokens: 0 } },
    ];
    invalid.forEach((row, i) => insert(db, { turn: String(i), ...row }));
    insert(db);
    db.close();
    const warn = vi.fn();
    const turns = read({}, warn);
    expect(warn).not.toHaveBeenCalled();
    expect([...turns.keys()]).toEqual([key]);
    expect(turns.get(key)?.map((turn) => turn.hash)).toEqual([hash("codex", "secret-original-session", "secret-turn")]);
  });

  it("finishes a multi-page history while SQLite is streaming thousands of rows", () => {
    const { db } = database();
    db.exec("BEGIN");
    for (let i = 0; i < 2500; i++) insert(db, { turn: `native-${i}` });
    db.exec("COMMIT");
    db.close();
    const warn = vi.fn();
    expect(read({}, warn).get(key)).toHaveLength(2500);
    expect(warn).not.toHaveBeenCalled();
  });

  it("counts omitted Codex cache writes as zero without dropping fresh input", () => {
    const { db } = database();
    insert(db, { usage: { cacheCreationTokens: undefined } });
    db.close();
    expect(read().get(key)?.[0]).toMatchObject({
      inputTokens: 35, cachedInputTokens: 65, cacheWriteTokens: 0, outputTokens: 28, reasoningTokens: 12,
    });
  });

  it("allows absent Claude thinking counts because its full output stays in the same bucket", () => {
    const { db } = database();
    insert(db, { driver: "claudeAgent", model: "claude-sonnet-4", usage: { reasoningTokens: undefined } });
    db.close();
    expect(read().get("2026-12-19 claude claude-sonnet-4")?.[0]).toMatchObject({
      outputTokens: 40, reasoningTokens: 0,
    });
  });

  it("accepts inclusive since and now, skipping reversed, future, invalid and cross-midnight intervals", () => {
    const { db } = database();
    [
      { start: "2026-12-18T10:00:00Z", end: "2026-12-18T11:00:00Z" },
      { start: "2026-12-18T23:59:59Z", end: "2026-12-19T00:00:00Z" },
      { end: "2026-12-19T10:00:00Z" }, { end: "2026-12-19T13:00:00.001Z" },
      { start: "1999-12-19T10:00:00Z", end: "1999-12-19T11:00:00Z" },
      { start: "2026-02-31T10:00:00Z", end: "2026-02-31T11:00:00Z" },
      { start: "broken" }, { end: "not-a-date" },
      { start: "2026-12-19T00:00:00Z", end: now.toISOString() },
    ].forEach((row, i) => insert(db, { ...row, turn: String(i) }));
    db.close();
    const turns = readT3Turns({ home, env: {}, now });
    expect([...turns.values()].flat()).toHaveLength(2);
    expect(turns.get(key)).toHaveLength(1);
    expect([...read().keys()]).toEqual([key]);
  });

  it("deduplicates across profiles and discards every copy of conflicting counters or models", () => {
    for (const profile of ["userdata", "dev"]) {
      const { db } = database(profile, "custom root");
      insert(db);
      insert(db, { turn: "other", usage: { inputTokens: profile === "dev" ? 101 : 100 } });
      insert(db, { turn: "changed", model: profile === "dev" ? "gpt-4" : "gpt-5" });
      db.close();
    }
    expect(read().size).toBe(0);
    const turns = read({ T3CODE_HOME: "~/custom root" });
    expect([...turns.keys()]).toEqual([key]);
    expect(turns.get(key)).toHaveLength(1);
  });

  it("reads a live WAL, then leaves a closed WAL database and directory unchanged", () => {
    const { db, path } = database();
    db.exec("PRAGMA journal_mode=WAL");
    try {
      insert(db);
      expect(read().get(key)).toHaveLength(1);
    } finally {
      db.close();
    }
    const bytes = readFileSync(path);
    const files = readdirSync(dirname(path));
    expect(read().get(key)).toHaveLength(1);
    expect(readdirSync(dirname(path))).toEqual(files);
    expect(readFileSync(path)).toEqual(bytes);
  });

  it("leaves missing profiles absent and skips corrupt or older databases with a generic warning", () => {
    const warn = vi.fn();
    expect(read({}, warn).size).toBe(0);
    expect(readdirSync(home)).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
    const { db, path } = database();
    db.exec("DROP TABLE orchestration_v2_projection_provider_turns");
    db.close();
    const sibling = database("dev");
    insert(sibling.db);
    sibling.db.close();
    expect(read({}, warn).get(key)).toHaveLength(1);
    writeFileSync(path, "secret-invalid-db");
    expect(read({}, warn).get(key)).toHaveLength(1);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(home);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("secret");
  });
});

describe("Antigravity response reconciliation", () => {
  const session = antigravityThreadKey("secret-original-session");
  const start = "2026-12-19T11:00:00.123Z";
  const end = "2026-12-19T11:10:00.456Z";
  const model = "gemini-4-neon-high";
  const billed = "gemini-4-neon";
  const row: Fixture = { driver: "antigravity", start, end, model, usage: { cacheCreationTokens: 0 } };
  const timestamp = Date.parse(start);
  const counts = { inputTokens: 35, cachedInputTokens: 65, cacheWriteTokens: 0, outputTokens: 28, reasoningTokens: 12 };
  const step = {
    at: timestamp, model: billed, modelId: 1532, turn: { hash: "a".repeat(64), ...counts },
  };
  function reconcile(index: AntigravityIndex) {
    return readT3Turns({ home, env: {}, now, antigravity: index });
  }

  it.each([
    [1532, model, billed],
    [1535, "gemini-4-neon-xhigh", billed],
    [1427, "gemini-4-carbon-high", "gemini-4-carbon"],
  ] as const)("attributes variant %i to the billed model, retaining exact response identities", (modelId, native, priced) => {
    const { db } = database();
    insert(db, { ...row, model: native, usage: {
      inputTokens: 200, cachedInputTokens: 130, cacheCreationTokens: 0, outputTokens: 80, reasoningTokens: 24,
    } });
    insert(db, { ...row, model: native, turn: "failed", status: "failed", usage: { usageStatus: "partial" },
      start: "2026-12-19T11:11:00Z", end: "2026-12-19T11:15:00Z" });
    db.close();
    const first = { ...step, modelId, model: priced };
    const second = { ...first, at: Date.parse(end), turn: { ...counts, hash: "b".repeat(64) } };
    const failed = { ...first, at: Date.parse("2026-12-19T11:12:00Z"), turn: { ...counts, hash: "c".repeat(64) } };
    const result = reconcile(new Map([[session, [first, second, failed]]]));
    expect([...result]).toEqual([[`2026-12-19 antigravity ${priced}`, [first.turn, second.turn]]]);
  });

  it("leaves nonzero agy cache writes uncorroborated even when both sets of counts agree", () => {
    const { db } = database();
    insert(db, { ...row, usage: { cacheCreationTokens: 10 } });
    db.close();
    const response = { ...step, turn: { ...step.turn, inputTokens: 25, cacheWriteTokens: 10 } };
    expect(reconcile(new Map([[session, [response]]])).size).toBe(0);
  });

  it("keeps an exact interval when another interval is missing a response or has overlapping windows", () => {
    const { db } = database();
    insert(db, row);
    insert(db, { ...row, turn: "overlap" });
    insert(db, { ...row, turn: "incomplete", start: "2026-12-19T11:11:00Z", end: "2026-12-19T11:12:00Z" });
    insert(db, { ...row, turn: "matched", start: "2026-12-19T11:13:00Z", end: "2026-12-19T11:14:00Z" });
    db.close();
    const matched = { ...step, at: Date.parse("2026-12-19T11:13:30Z"), turn: { ...counts, hash: "b".repeat(64) } };
    expect([...reconcile(new Map([[session, [step, matched]]])).values()]).toEqual([[matched.turn]]);
  });

  it("requires the same thread, exact timestamps, a known alias and all five matching counters", () => {
    const { db } = database();
    insert(db, row);
    db.close();
    expect(reconcile(new Map([["different", [step]]])).size).toBe(0);
    const wrong = [
      { ...step, at: timestamp - 1 }, { ...step, at: Date.parse(end) + 1 },
      { ...step, modelId: 1535 }, { ...step, model: "gemini-4-carbon" },
      ...Object.keys(counts).map((field) => ({ ...step, turn: { ...step.turn, [field]: 99 } })),
    ];
    for (const response of wrong) expect(reconcile(new Map([[session, [response]]])).size).toBe(0);
  });
});
