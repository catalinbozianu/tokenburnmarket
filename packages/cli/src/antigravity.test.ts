import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { checkPlausibility, generateDeviceKeyPair, usageDayInputFromSyncDay, verifySyncBody } from "@tokenburnmarket/core";
import { antigravityThreadKey, supplementAntigravity } from "./antigravity.js";
import { buildSyncDays } from "./collect.js";
import { writeConfig } from "./config.js";
import { readMachineUsage } from "./machine-usage.js";
import { sync } from "./sync.js";

const homes: string[] = [];
function newHome() {
  const home = mkdtempSync(join(tmpdir(), "tbm-agy-"));
  homes.push(home);
  return home;
}
afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

const now = new Date("2026-12-19T15:00:00Z");
const day = "2026-12-19";
const timestamp = Date.parse(day) / 1000;
const provider = "antigravity";
const response = "private-response-id";
const secret = "private-step-payload";
const hash = (id: string) => createHash("sha256").update(`antigravity:${id}`).digest("hex");

// Small synthetic Protocol Buffers in agy 1.6's two SQLite metadata columns.
function integer(value: number): Buffer {
  const bytes: number[] = [];
  while (value >= 128) {
    bytes.push((value % 128) + 128);
    value = Math.floor(value / 128);
  }
  return Buffer.from([...bytes, value]);
}

function message(fields: Record<number, number | string | Buffer>): Buffer {
  return Buffer.concat(Object.entries(fields).flatMap(([key, value]) => {
    const tag = Number(key) * 8;
    if (typeof value === "number") return [integer(tag), integer(value)];
    const data = Buffer.from(value);
    return [integer(tag + 2), integer(data.length), data];
  }));
}

const first = { id: 1532, name: "gemini-4-neon", response, reasoning: 37, timestamp };
const second = { id: 1427, name: "gemini-4-carbon", response: "second-response", reasoning: 18, timestamp };
function fixture(root: string, events: (typeof first & { stepOnly?: boolean })[] = [first]) {
  const dir = join(root, "conversations");
  mkdirSync(dir, { recursive: true });
  const path = join(dir, "conversation.db");
  const db = new DatabaseSync(path);
  try {
    db.exec("CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB); CREATE TABLE steps (idx INTEGER PRIMARY KEY, metadata BLOB, step_payload BLOB)");
    for (const row of events) {
      const usage = message({ 1: row.id, 2: 100, 3: 20 + row.reasoning, 4: 5, 5: 10, 9: row.reasoning, 10: 20, 11: row.response });
      if (!row.stepOnly) {
        const generation = message({ 1: message({ 3: row.id, 4: usage, 19: row.name }), 26: secret });
        db.prepare("INSERT INTO gen_metadata (data) VALUES (?)").run(generation);
      }
      const step = message({ 1: message({ 1: timestamp - 1 }), 8: message({ 1: row.timestamp }), 9: usage, 28: message({ 2: usage }) });
      db.prepare("INSERT INTO steps (metadata, step_payload) VALUES (?, ?)").run(step, Buffer.from(secret));
    }
  } finally {
    db.close();
  }
  return path;
}

function breakdown(model = first, multiple = 1) {
  return { modelName: model.name, inputTokens: 100 * multiple, cacheReadTokens: 10 * multiple,
    cacheCreationTokens: 5 * multiple, outputTokens: 20 * multiple, cost: 0.02 * multiple };
}

async function collect(home: string, env: NodeJS.ProcessEnv, models = [breakdown()], totalTokens = 172) {
  const warnings: string[] = [];
  const usage = await readMachineUsage({
    home, env, warn: (line) => warnings.push(line),
    exec: async (args) => JSON.stringify({ daily: args[0] === "codex" ? [] : [
      { period: day, agents: [{ agent: provider, modelBreakdowns: models, totalTokens }] },
    ] }),
    readCursor: async () => ({ aggregates: [], receipts: new Map() }),
  });
  return { ...usage, days: buildSyncDays(usage.aggregates, usage.receipts, { now }), warnings };
}

describe("Antigravity usage", () => {
  it("indexes a live WAL response once at millisecond precision without exposing native IDs", async () => {
    const home = newHome();
    const root = join(home, "isolated");
    const db = new DatabaseSync(fixture(root));
    try {
      db.exec("PRAGMA journal_mode=WAL");
      const usage = message({ 1: first.id, 2: 100, 3: 57, 4: 5, 5: 10, 9: 37, 10: 20, 11: response });
      const stamp = message({ 1: timestamp + 37, 2: 321_000_000 });
      const data = message({ 8: stamp, 9: usage });
      db.prepare("UPDATE steps SET metadata = ?").run(data);
      db.prepare("INSERT INTO steps (metadata) VALUES (?)").run(data);
      const row = { day, provider, model: first.name, inputTokens: 100, cachedInputTokens: 10, cacheWriteTokens: 5,
        outputTokens: 20, reasoningTokens: 0, agentTotalTokens: 172, costUsd: 0.02 };
      const opts = { home, env: { ANTIGRAVITY_DATA_DIR: root } };
      const receipts = new Map<string, Set<string>>();
      const index = await supplementAntigravity([{ ...row }], receipts, opts);
      const runtimeHash = createHash("sha256").update("t3-agy-v1:" + hash(response)).digest("hex");
      expect([...receipts.values()]).toEqual([new Set([hash(response)])]);
      expect([...index]).toEqual([[antigravityThreadKey("conversation"), [{
        at: (timestamp + 37) * 1000 + 321, model: first.name, modelId: first.id,
        turn: { hash: runtimeHash, inputTokens: 100, cachedInputTokens: 10, cacheWriteTokens: 5, outputTokens: 20, reasoningTokens: 37 },
      }]]]);
      expect((await supplementAntigravity([{ ...row, inputTokens: 111 }], receipts, opts)).size).toBe(0);
    } finally {
      db.close();
    }
  });

  it("finds custom and default T3 profiles, restores multi-model reasoning and signs only daily figures and hashes", async () => {
    const home = newHome();
    const env = { T3CODE_HOME: "~/custom t3" };
    const custom = join(home, "custom t3/dev/providers/antigravity/one/antigravity-acp");
    const standard = join(home, ".t3/userdata/providers/antigravity/two/antigravity-acp");
    const original = fixture(custom, [first, { ...first, response: "older", timestamp: timestamp - 1 }]);
    fixture(standard, [second]);
    copyFileSync(original, join(standard, "conversations/mirror.db"));
    if (process.platform !== "win32") {
      const link = join(home, ".gemini/antigravity-cli");
      mkdirSync(join(home, ".gemini"));
      symlinkSync(custom, link, "dir");
    }
    const result = await collect(home, env, [breakdown(), breakdown(second)], 325);
    expect(result.warnings).toEqual([]);
    const base = { day, provider, inputTokens: 100, cachedInputTokens: 10, cacheWriteTokens: 5, outputTokens: 20, costUsd: 0.02 };
    expect(result.days).toEqual([
      { ...base, model: second.name, reasoningTokens: 18, receipts: [hash(second.response)] },
      { ...base, model: first.name, reasoningTokens: 37, receipts: [hash(first.response)] },
    ]);

    const keys = await generateDeviceKeyPair();
    const configPath = join(home, "config.json");
    writeConfig({ ...keys, deviceId: "11111111-1111-4111-8111-111111111111", deviceName: "test",
      deviceToken: "test", connectedAt: now.toISOString(), handle: "ada", serverUrl: "https://example.test" }, configPath);
    let uploads = 0;
    const status = await sync({
      home, env, configPath, now: () => now, log: () => {}, collectUsage: async () => result,
      fetch: async (_input, init) => {
        uploads++;
        const body = String(init!.body);
        for (const privateValue of [home, secret, response, "second-response", "agentTotalTokens"]) {
          expect(body).not.toContain(privateValue);
        }
        const signed = await verifySyncBody(keys.publicKey, JSON.parse(body));
        if (!signed.ok) throw new Error(signed.error);
        expect(signed.payload.days).toEqual(result.days);
        const days = signed.payload.days.map((row) => ({
          ...row, ...checkPlausibility(usageDayInputFromSyncDay(row), { now }),
        }));
        expect(days.map((row) => row.trustLevel)).toEqual(["verified", "verified"]);
        return Response.json({ days, nextWatermark: day });
      },
    });
    expect(status).toBe(0);
    expect(uploads).toBe(1);
  });

  it("honours explicit directories and an unambiguous step-only model without counting other profiles", async () => {
    const home = newHome();
    fixture(join(home, ".gemini/antigravity-cli"), [second]);
    fixture(join(home, "isolated"), [first, { ...first, response: "continuation", stepOnly: true }]);
    const result = await collect(home, { ANTIGRAVITY_DATA_DIR: "~/isolated,~/isolated/conversations" }, [breakdown(first, 2)], 344);
    expect(result.warnings).toEqual([]);
    expect(result.days[0]).toMatchObject({ reasoningTokens: 74, receipts: [hash(response), hash("continuation")].sort() });
  });

  it.each(["no ID", "blank ID", "changed counters", "changed total", "truncated database", "truncated metadata", "missing profile"])(
    "keeps ccusage prices and avoids replacing stored receipts with partial evidence on %s",
    async (problem) => {
      const home = newHome();
      const root = join(home, ".gemini/antigravity-cli");
      if (problem !== "missing profile") {
        const id = problem === "no ID" ? "" : problem === "blank ID" ? " " : response;
        const dbPath = fixture(root, [{ ...first, response: id }]);
        if (problem === "truncated database") writeFileSync(dbPath, "truncated");
        if (problem === "truncated metadata") {
          const db = new DatabaseSync(dbPath);
          try {
            db.prepare("UPDATE steps SET metadata = ?").run(Buffer.from([0x4a, 0x7f, 0x03]));
          } finally {
            db.close();
          }
        }
      }
      const models = [{ ...breakdown(), inputTokens: problem === "changed counters" ? 101 : 100 }];
      const result = await collect(home, {}, models, problem === "changed total" ? 173 : 172);
      expect(result.warnings).toHaveLength(1);
      expect(result.warnings[0]).not.toContain(home);
      expect(result.days[0]).toMatchObject({ provider, costUsd: 0.02, receipts: [], onlyIfMissing: true });
      expect(result.days[0]!.outputTokens + result.days[0]!.reasoningTokens).toBe(
        problem === "changed counters" ? 56 : problem === "changed total" ? 58 : 57,
      );
    },
  );

  it("never allocates an ambiguous daily residual across model rows", async () => {
    const home = newHome();
    fixture(join(home, ".gemini/antigravity-cli"));
    const result = await collect(home, {}, [breakdown(), breakdown(second)], 325);
    expect(result.days.map((row) => row.reasoningTokens)).toEqual([0, 0]);
    expect(result.days.every((row) => row.onlyIfMissing && row.receipts.length === 0)).toBe(true);
    expect(result.warnings[0]).toContain("reasoning");
  });
});
