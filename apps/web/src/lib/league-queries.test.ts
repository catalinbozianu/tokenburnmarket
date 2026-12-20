import { randomBytes } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Only run with an explicitly configured test database. All inserted data belongs to these accounts.
describe.skipIf(!process.env.DATABASE_URL)("community league SQL", async () => {
  const { db } = await import("@/db");
  const { builders, builderDays, communities, devices, memberships, usageDays } = await import("@/db/schema");
  const { boardEntries, board: loadBoard } = await import("./leaderboard-queries");
  const { membersOf, membershipsFor } = await import("./community-queries");
  const { leagueContributions } = await import("./league-queries");
  const { builderUsageHistory } = await import("./usage-queries");
  const ids = Array.from({ length: 3 }, () => crypto.randomUUID());
  const [ada, ben, lee] = ids;
  const [red, blue, hidden] = ids.map(() => crypto.randomUUID());
  const [one, two, three, copy] = Array.from({ length: 4 }, () => crypto.randomUUID());
  const handle = (id: string) => "league-" + id.slice(0, 8);
  const fingerprint = () => randomBytes(32).toString("hex");
  const day = "2021-12-03";

  beforeAll(async () => {
    await db.insert(builders).values(ids.map((id) => ({ id, handle: handle(id), githubId: id })));
    await db.insert(communities).values([red, blue, hidden].map((id, i) => ({
      id, ownerId: ids[i], slug: handle(id), name: handle(id), inviteCode: id,
      visibility: id === hidden ? "unlisted" as const : "public" as const,
    })));
    const member = (communityId: string, builderId: string, time: string) =>
      ({ communityId, builderId, joinedAt: new Date(time + "Z") });
    await db.insert(memberships).values([
      member(hidden, ada, "2021-11-30T00:00:00"),
      member(red, ada, "2021-12-02T18:00:00"),
      member(blue, ada, "2021-12-02T19:00:00"),
      member(blue, ben, "2021-12-01T01:00:00"),
      member(hidden, lee, "2021-12-01T01:00:00"),
      member(red, lee, "2021-12-03T00:00:00"),
    ]);
    await db.insert(devices).values([one, two, three, copy].map((id, index) => ({
      id, builderId: ids[index] ?? ada, name: "test", publicKey: id,
      createdAt: new Date(Date.UTC(2021, 10, index + 1)),
    })));
    await db.insert(builderDays).values([
      { day, builderId: ada, totalTokens: 140, trustLevelMin: "reported" },
      { day, builderId: ben, totalTokens: 900, trustLevelMin: "verified" },
      { day, builderId: lee, totalTokens: 0, trustLevelMin: "reported" },
      { day: "2021-12-02", builderId: ada, totalTokens: 800, trustLevelMin: "verified" },
    ]);
    const row = {
      measurement: "legacy" as const,
      builderId: ada, deviceId: one, model: "model", provider: "test", day,
      outputTokens: 40, trustLevel: "verified" as const, receiptCount: 1, receiptFingerprint: fingerprint(),
    };
    await db.insert(usageDays).values([
      row,
      { ...row, builderId: ben, deviceId: two, outputTokens: 900 },
      { ...row, builderId: lee, deviceId: three, receiptFingerprint: fingerprint() },
      { ...row, day: "2021-12-02", outputTokens: 800, receiptFingerprint: fingerprint() },
      { ...row, model: "reported", trustLevel: "reported", receiptFingerprint: fingerprint() },
      { ...row, model: "empty", receiptCount: 0, receiptFingerprint: null },
      { ...row, deviceId: copy, duplicateOfDeviceId: one, receiptFingerprint: fingerprint() },
      { ...row, model: "confirmed", trustLevel: "quarantined", receiptFingerprint: fingerprint(),
        quarantineReasons: [{ code: "confirmed_synthetic", message: "Invalid" }] },
    ]);
  });
  afterAll(async () => { await db.delete(builders).where(inArray(builders.id, ids)); });

  it("finds the same scoring team for the viewer without listing memberships for guests", async () => {
    const mine = await membershipsFor(ada);
    expect(mine.map((membership) => membership.slug)).toEqual([hidden, red, blue].map(handle));
    expect(mine.find((membership) => membership.visibility === "public")?.slug).toBe(handle(red));
    expect(await membershipsFor(undefined)).toEqual([]);
  });

  it("counts a receipt set once, for the first public team, after the join day", async () => {
    const rows = await leagueContributions("2021-12-02", day);
    expect(rows.filter((row) => [red, blue, hidden].map(handle).includes(row.slug))).toEqual([
      { day, handle: handle(ada), slug: handle(red), avatarUrl: null, tokens: 40 },
    ]);
  });

  it.runIf("measurement" in usageDays)("allows a checked provider report with no local receipts", async () => {
    const reportDay = "2022-01-03";
    await db.insert(builderDays).values({
      builderId: ben, day: reportDay, totalTokens: 63, trustLevelMin: "verified",
    });
    const report = {
      builderId: ben, deviceId: two, day: reportDay, model: "model", provider: "test",
      measurement: "provider" as const, priceVersion: "test", trustLevel: "verified" as const,
      inputTokens: 40, outputTokens: 20, reasoningTokens: 3, receiptCount: 0, receiptFingerprint: null,
    };
    await db.insert(usageDays).values(report);
    const rows = await leagueContributions(reportDay, reportDay);
    expect(rows.filter((row) => row.slug === handle(blue))).toEqual([
      { day: reportDay, handle: handle(ben), slug: handle(blue), avatarUrl: null, tokens: 63 },
    ]);
  });

  it("shows the full regional total even when the preview displays a single row", async () => {
    const result = await loadBoard({
      scope: { kind: "community", communityId: blue }, period: "week", metric: "tokens",
      limit: 1, comparePrevious: false,
    }, new Date(day + "T12:00:00Z"));
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].value).toBe(940);
    expect(result.total).toBe(1_840);
  });

  it("treats a zeroed day as inactive across the board, roster, and profile", async () => {
    const board = await boardEntries({ kind: "community", communityId: red }, { start: day, end: day }, "tokens", 10);
    expect(board.map((entry) => entry.handle)).toEqual([handle(ada)]);
    const members = await membersOf(red);
    expect(members.find((member) => member.id === lee)?.latestTrust).toBeNull();
    expect(members.find((member) => member.id === ada)?.latestTrust).toBe("reported");
    expect(await builderUsageHistory(lee)).toMatchObject({ activeDays: 0 });
  });
});
