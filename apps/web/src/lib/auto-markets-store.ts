/*
  Market and book writes shared by the creation form and the automatic job.

  The book and its outcomes commit together. The unique key guards individual
  questions. A transaction lock also guards identical Top Burner fields.
*/
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db, dbTx } from "@/db";
import { builders, markets, outcomes } from "@/db/schema";
import { parseAdminHandles } from "./admin";
import type { AutoCommunity, AutoMarketStore } from "./auto-markets";
import { builderCount, communitiesForMarkets, countryMarketRoster, medianBalance, modelsInPlay } from "./market-queries";
import type { MarketPlan } from "./market-templates";

export function drizzleAutoMarketStore(now: Date = new Date()): AutoMarketStore {
  return {
    async communities(): Promise<AutoCommunity[]> {
      return communitiesForMarkets({ now });
    },

    async topModels(limit): Promise<string[]> {
      return modelsInPlay(limit, null, now);
    },

    builderCount,

    medianBalance,

    async adminBuilderId(): Promise<string | null> {
      const handles = [...parseAdminHandles(process.env.ADMIN_HANDLES)];
      if (handles.length === 0) return null;
      const [row] = await db
        .select({ id: builders.id })
        .from(builders)
        .where(inArray(sql`lower(${builders.handle})`, handles))
        .orderBy(asc(builders.createdAt))
        .limit(1);
      return row?.id ?? null;
    },

    async create(plan, createdBy) {
      return (await insertMarket(plan, createdBy)).created;
    },
  };
}

type OpenResult = { created: true; id: string } | { created: false; id: string | null; refreshRequired?: boolean };

/** A conflict must not reveal a market link or an ID outside the requested scope. */
async function existingMarket(reader: Pick<typeof db, "select">, plan: MarketPlan): Promise<OpenResult | null> {
  const [row] = await reader
    .select({ id: markets.id, scope: markets.scope, communityId: markets.communityId, country: markets.country })
    .from(markets)
    .where(eq(markets.autoKey, plan.autoKey))
    .limit(1);
  if (!row) return null;
  const sameScope = row.scope === plan.scope && row.communityId === plan.communityId && row.country === plan.country;
  return { created: false, id: sameScope ? row.id : null };
}

export async function insertMarket(plan: MarketPlan, createdBy: string): Promise<OpenResult> {
  // Most cron runs encounter an existing weekly book. Skip opening a socket for these.
  const existing = await existingMarket(db, plan);
  if (existing) return existing;

  return dbTx.transaction(async (tx) => {
    const { outcomes: book, ...market } = plan;
    const { params } = plan;
    if (params.template === "model_race" && params.scope.kind === "country") {
      // Check the private snapshot again inside the opening transaction. A
      // delayed request cannot commit an obsolete country assignment.
      const current = await countryMarketRoster(params.scope.country, tx);
      const roster = params.roster;
      if (!roster || roster.length !== current.length || roster.some((id, i) => id !== current[i])) {
        return { created: false, id: null, refreshRequired: true };
      }
    }
    if (params.template === "top_burner" && params.roster) {
      // The weekly community key survives joins and removals. A second check
      // prevents cloning the exact same roster in another community. Lock the
      // unordered IDs first, then read a fresh snapshot after any wait.
      const roster = JSON.stringify([...params.roster].sort());
      const key = `top_burner:${params.period.start}:${roster}`;
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
      const [match] = await tx.select({ id: markets.id, communityId: markets.communityId })
        .from(markets)
        .where(and(
          eq(markets.type, "top_burner"),
          eq(markets.closesAt, plan.closesAt),
          sql`${markets.params}->>'rulesVersion' = '2'`,
          sql`${markets.params}->'period'->>'start' = ${params.period.start}`,
          sql`${markets.params}->'roster' @> ${roster}::jsonb`,
          sql`${markets.params}->'roster' <@ ${roster}::jsonb`,
        )).limit(1);
      if (match) return { created: false, id: match.communityId === plan.communityId ? match.id : null };
    }

    const [opened] = await tx.insert(markets).values({ ...market, createdBy })
      .onConflictDoNothing({ target: markets.autoKey }).returning({ id: markets.id });
    if (!opened) {
      // Under READ COMMITTED this statement sees the winner of a concurrent insert.
      const winner = await existingMarket(tx, plan);
      if (winner) return winner;
      throw new Error("The conflicting market disappeared before it could be read.");
    }
    await tx.insert(outcomes).values(book.map((outcome) => ({ ...outcome, marketId: opened.id })));
    return { created: true, id: opened.id };
  });
}
