/** Only this suite's temporary builders/communities can own its markets. Never run the site-wide job. */
import { nextUtcWeek, type MarketTemplateParams } from "@tokenburnmarket/core";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { builders, communities, markets, outcomes } from "@/db/schema";
import { drizzleAutoMarketStore, insertMarket } from "./auto-markets-store";
import { countryMarketRoster } from "./market-queries";
import { planTemplateMarket } from "./market-templates";

describe.skipIf(!process.env.DATABASE_URL)("market uniqueness in Postgres", () => {
  const members = Array.from({ length: 3 }, () => {
    const builderId = crypto.randomUUID();
    return { builderId, handle: `market-${builderId.slice(0, 12)}` };
  });
  const [a, b, c] = members;
  const teams = Array.from({ length: 2 }, () => {
    const communityId = crypto.randomUUID();
    return { kind: "community" as const, communityId, communityName: `market-${communityId.slice(0, 12)}` };
  });
  const now = new Date("2026-03-10T12:00Z");
  const period = nextUtcWeek(now);

  beforeAll(async () => {
    await db.insert(builders).values(members.map(({ builderId: id, handle }) => ({
      id, githubId: `test:${id}`, handle, country: "XQ",
    })));
    await db.insert(communities).values(teams.map(({ communityId: id, communityName: name }) => ({
      id, name, slug: name, inviteCode: crypto.randomUUID(), ownerId: a.builderId, visibility: "unlisted" as const,
    })));
  });
  afterAll(async () => {
    await db.delete(builders).where(inArray(builders.id, members.map(({ builderId }) => builderId)));
  });

  function plan(params: MarketTemplateParams, runners = members) {
    const result = planTemplateMarket({ params, members: runners, audience: runners.length }, now);
    if (!result.ok) throw new Error(result.error);
    return result.value;
  }

  it("serializes equal Top Burner rosters across teams and keeps the host's weekly key after a join", async () => {
    const entries = teams.map((scope, index) =>
      plan({ template: "top_burner", period, scope }, index ? [a, b] : [b, a]));
    const results = await Promise.all(entries.map((entry) => insertMarket(entry, a.builderId)));
    const host = results.findIndex((entry) => entry.created);
    expect(host).toBeGreaterThanOrEqual(0);
    const other = 1 - host;
    expect(results[other]).toEqual({ created: false, id: null });
    const id = results[host].id;
    if (!id) throw new Error("expected a host market");
    expect(await db.select().from(outcomes).where(eq(outcomes.marketId, id))).toHaveLength(2);
    const changed = (team: number) => plan({ template: "top_burner", period, scope: teams[team] }, [a, b, c]);
    expect(await insertMarket(changed(host), a.builderId)).toEqual({ created: false, id });
    expect(await insertMarket(changed(other), b.builderId)).toMatchObject({ created: true });
    expect(await drizzleAutoMarketStore(now).create(entries[host], a.builderId)).toBe(false);
  });

  it.each(["head_to_head", "threshold"] as const)("limits %s across teams without giving away another team's ID", async (template) => {
    const entries = teams.map((scope, index) => plan(template === "head_to_head"
      ? { template, period, scope, pair: index ? [a, b] : [b, a] }
      : { template, period, scope, threshold: { ...a, costUsd: index ? 100 : 75 } }));
    const results = await Promise.all(entries.map((entry) => insertMarket(entry, a.builderId)));
    const host = results.findIndex((result) => result.created);
    expect(host).toBeGreaterThanOrEqual(0);
    expect(results[1 - host]).toEqual({ created: false, id: null });
    expect(await insertMarket(entries[host], b.builderId)).toEqual({ created: false, id: results[host].id });
    expect(await insertMarket(entries[1 - host], a.builderId)).toEqual({ created: false, id: null });
  });

  it("stores the same frozen country roster through the automatic writer", async () => {
    const roster = await countryMarketRoster("XQ");
    expect(roster).toEqual(expect.arrayContaining(members.map(({ builderId }) => builderId)));
    const race = plan({
      template: "model_race", period, roster, models: ["alpha", "beta"],
      scope: { kind: "country", country: "XQ", countryName: "Test" },
    });
    await db.update(builders).set({ country: "XZ" }).where(eq(builders.id, a.builderId));
    expect(await insertMarket(race, a.builderId)).toEqual({ created: false, id: null, refreshRequired: true });
    await db.update(builders).set({ country: "XQ" }).where(eq(builders.id, a.builderId));
    expect(await drizzleAutoMarketStore(now).create(race, a.builderId)).toBe(true);
    await db.update(builders).set({ country: "XZ" }).where(eq(builders.id, a.builderId));
    expect(await countryMarketRoster("XQ")).not.toContain(a.builderId);
    const [stored] = await db.select({ params: markets.params }).from(markets).where(eq(markets.autoKey, race.autoKey));
    expect(stored.params.roster).toEqual(roster);
  });
});
