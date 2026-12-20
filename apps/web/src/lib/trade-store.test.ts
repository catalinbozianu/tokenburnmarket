/*
  Supply a migrated test DATABASE_URL to exercise PostgreSQL's row locks.
  Everything the suite creates is deleted afterwards.
*/
import { lmsrQuote } from "@tokenburnmarket/core";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hasDatabase = Boolean(process.env.DATABASE_URL);
const B = 50;
const STARTING_CREDITS = 1000;

describe.skipIf(!hasDatabase)("executeTrade against the dev database", async () => {
  const { db, dbTx } = await import("@/db");
  const { builders, creditLedger, markets, outcomes, positions, trades } = await import(
    "@/db/schema"
  );
  const { executeTrade } = await import("./trade-store");

  const marketId = crypto.randomUUID();
  const builderId = crypto.randomUUID();
  const outcomeIds = [crypto.randomUUID(), crypto.randomUUID()];
  const secondMarketId = crypto.randomUUID();
  const secondOutcomeId = crypto.randomUUID();

  async function deviceTrader(canTrade = true) {
    const { POST } = await import("@/app/api/me/trade/route");
    const { devices } = await import("@/db/schema");
    const { issueDeviceToken } = await import("./device-auth");
    vi.stubEnv("AUTH_SECRET", crypto.randomUUID());
    const id = crypto.randomUUID();
    await db.insert(devices).values({ id, builderId, name: "test", publicKey: id, canTrade });
    const token = await issueDeviceToken(id);
    return (intent: Record<string, unknown>) =>
      POST(new Request("https://example.test/api/me/trade", {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
        body: JSON.stringify({ marketId, outcomeId: outcomeIds[0], ...intent }),
      }));
  }

  // Follow the lock chain: a second order can wait on the first, which is
  // itself waiting on the test transaction. Only then release the lock.
  async function waitForOrders(
    tx: Parameters<Parameters<typeof dbTx.transaction>[0]>[0],
    count: number,
  ) {
    await expect.poll(async () => {
      const { rows } = await tx.execute<{ queued: number }>(sql`
        with recursive queue(pid) as (
          select pg_backend_pid()
          union
          select l.pid from pg_locks l
          join queue q on q.pid = any(pg_blocking_pids(l.pid))
          where not l.granted
        )
        select (count(*) - 1)::int as queued from queue
      `);
      return rows[0].queued;
    }, { timeout: 5_000 }).toBe(count);
  }

  beforeEach(async () => {
    const handle = `trade-test-${marketId.slice(0, 8)}`;
    await db.insert(builders).values({ id: builderId, githubId: `test:${builderId}`, handle });
    await db
      .insert(creditLedger)
      .values({ builderId, delta: STARTING_CREDITS, reason: "signup", refId: `test:${builderId}` });
    await db.insert(markets).values(
      [marketId, secondMarketId].map((id) => ({
        id,
        scope: "global" as const,
        type: "top_burner" as const,
        question: "Can two markets spend the same credits?",
        b: B,
        closesAt: new Date(Date.now() + 3_600_000),
        resolvesAt: new Date(Date.now() + 7_200_000),
        createdBy: builderId,
      })),
    );
    await db.insert(outcomes).values([
      ...outcomeIds.map((id, sort) => ({ id, marketId, label: `outcome ${sort}`, sort })),
      { id: secondOutcomeId, marketId: secondMarketId, label: "yes", sort: 0 },
      { marketId: secondMarketId, label: "no", sort: 1 },
    ]);
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    // Markets, trades, positions, devices and ledger entries cascade.
    await db.delete(builders).where(eq(builders.id, builderId));
  });

  it("serializes two concurrent trades and prices the second against the first", async () => {
    const buy = (shares: number) =>
      executeTrade(builderId, marketId, {
        outcomeId: outcomeIds[0],
        side: "buy",
        shares,
        // No preview, so neither trade is refused for slippage: the point is the lock.
        previewAveragePrice: 0,
        acceptSlippage: true,
      });

    const [first, second] = await Promise.all([buy(30), buy(20)]);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (!first.ok || !second.ok) return;

    const [outcome] = await db
      .select({ shares: outcomes.sharesOutstanding })
      .from(outcomes)
      .where(eq(outcomes.id, outcomeIds[0]));
    expect(outcome.shares).toBe(50);

    /*
      Whichever ran second must have started from the other's book. Priced
      against an empty book both would have paid the opening price, and the two
      costs would add up to less than they do here.
    */
    const paid = first.plan.quote.credits + second.plan.quote.credits;
    const sequential =
      lmsrQuote([0, 0], B, 0, "buy", 30).credits +
      lmsrQuote([30, 0], B, 0, "buy", 20).credits;
    const parallel = 2 * lmsrQuote([0, 0], B, 0, "buy", 25).credits;
    expect(paid).toBeCloseTo(sequential, 3);
    expect(paid).toBeGreaterThan(parallel);

    // One ledger row per trade, and the cached balance equals their sum.
    const [{ balance, rows }] = await db
      .select({
        balance: sql<number>`sum(${creditLedger.delta})::float8`,
        rows: sql<number>`count(*)::int`,
      })
      .from(creditLedger)
      .where(eq(creditLedger.builderId, builderId));
    expect(rows).toBe(3);
    expect(balance).toBeCloseTo(STARTING_CREDITS - paid, 4);

    const [cached] = await db
      .select({ creditBalance: builders.creditBalance })
      .from(builders)
      .where(eq(builders.id, builderId));
    expect(cached.creditBalance).toBeCloseTo(balance, 4);

    const [position] = await db
      .select({ shares: positions.shares, costBasis: positions.costBasis })
      .from(positions)
      .where(eq(positions.builderId, builderId));
    expect(position.shares).toBe(50);
    expect(position.costBasis).toBeCloseTo(paid, 3);

    const tape = await db.select().from(trades).where(eq(trades.marketId, marketId));
    expect(tape).toHaveLength(2);
  }, 30_000);

  it("spends one balance across simultaneous buys in two different markets", async () => {
    // Either buy fits inside the starting balance. Both together overdraw it.
    const huge = (id: string, outcomeId: string) =>
      executeTrade(builderId, id, {
        outcomeId,
        side: "buy",
        shares: STARTING_CREDITS * 0.7,
        previewAveragePrice: 0,
        acceptSlippage: true,
      });

    const { orders } = await dbTx.transaction(async (tx) => {
      await tx.select().from(builders).where(eq(builders.id, builderId)).for("update");
      const orders = Promise.all([huge(marketId, outcomeIds[1]), huge(secondMarketId, secondOutcomeId)]);
      await waitForOrders(tx, 2);
      return { orders };
    });
    const results = await orders;
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok)).toMatchObject([
      { code: "insufficient_balance" },
    ]);

    const [after] = await db
      .select({ balance: sql<number>`sum(${creditLedger.delta})::float8` })
      .from(creditLedger)
      .where(eq(creditLedger.builderId, builderId));
    expect(after.balance).toBeGreaterThanOrEqual(0);
    expect(after.balance).toBeLessThan(STARTING_CREDITS);
  }, 15_000);

  it("locks shared wallets in builder order regardless of the incoming payout order", async () => {
    const { lockBuilderBalances } = await import("./builder-balances");
    const peer = crypto.randomUUID();
    const ids = [builderId, peer].sort();
    await dbTx.transaction(async (tx) => {
      await tx.insert(builders).values({
        id: peer, githubId: `test:${peer}`, handle: `peer-${peer.slice(0, 8)}`,
      });
      const locked = await lockBuilderBalances(tx, [ids[1], ids[0], ids[1]]);
      expect(locked.map((row) => row.id)).toEqual(ids);
      await tx.delete(builders).where(eq(builders.id, peer));
    });
  });

  it("refreshes the mint balance from the ledger committed while it waited on a wallet", async () => {
    const { drizzleMintStore } = await import("./mint-store");
    const { refresh } = await dbTx.transaction(async (tx) => {
      await tx.select().from(builders).where(eq(builders.id, builderId)).for("update");
      const refresh = drizzleMintStore.refreshBalances([builderId]);
      await waitForOrders(tx, 1);
      await tx.insert(creditLedger).values({ builderId, delta: -3.25, reason: "buy", refId: crypto.randomUUID() });
      return { refresh };
    });
    await refresh;
    const [cached] = await db
      .select({ balance: builders.creditBalance })
      .from(builders)
      .where(eq(builders.id, builderId));
    expect(cached.balance).toBe(STARTING_CREDITS - 3.25);
  }, 15_000);

  it("refuses a trade that reached the lock before close but got it after close", async () => {
    const { order } = await dbTx.transaction(async (tx) => {
      await tx.select().from(markets).where(eq(markets.id, secondMarketId)).for("update");
      const order = executeTrade(builderId, secondMarketId, {
        outcomeId: secondOutcomeId,
        side: "buy",
        shares: 1,
        previewAveragePrice: 0,
        acceptSlippage: false,
      });
      await waitForOrders(tx, 1);
      await tx.update(markets).set({ closesAt: new Date() }).where(eq(markets.id, secondMarketId));
      return { order };
    });
    expect(await order).toMatchObject({ ok: false, code: "market_closed" });
  }, 15_000);

  it("preserves the device's buy budget across a small move between quote and fill", async () => {
    const post = await deviceTrader();
    const outcomeId = outcomeIds[0];
    const { order } = await dbTx.transaction(async (tx) => {
      await tx.select().from(markets).where(eq(markets.id, marketId)).for("update");
      const order = post({ side: "buy", credits: "5", confirm: true });
      await waitForOrders(tx, 1);
      // The book moves less than the usual 1% slippage allowance.
      await tx.update(outcomes).set({ sharesOutstanding: 0.1 }).where(eq(outcomes.id, outcomeId));
      return { order };
    });
    const response = await order;
    expect(response.status).toBe(409);
    const refusal = await response.json();
    expect(refusal.error).toBe("price_moved");
    expect(refusal.offered.credits).toBeGreaterThan(5);
    expect(refusal.offered.credits).toBeLessThan(5.05);
    expect(await db.select().from(trades).where(eq(trades.marketId, marketId))).toHaveLength(0);
  }, 15_000);

  it("rejects confirmations outside the device's original buy or sell quote", async () => {
    const post = await deviceTrader();
    const buy = { side: "buy", shares: 10 };
    const preview = await (await post(buy)).json();
    expect(preview.placed).toBe(false);
    expect(await (await post({ ...buy, previewAveragePrice: 0.3, confirm: true })).json())
      .toMatchObject({ error: "price_moved" });
    const accepted = await post({
      ...buy, previewAveragePrice: String(preview.quote.averagePrice), confirm: true,
    });
    expect(await accepted.json()).toMatchObject({ placed: true });
    const sale = await post({ side: "sell", shares: 10, previewAveragePrice: 0.9, confirm: true });
    expect(await sale.json()).toMatchObject({ error: "price_moved" });
    expect(await db.select().from(trades).where(eq(trades.marketId, marketId))).toHaveLength(1);
  });

  it("keeps the fresh slippage check even when a device allows a higher buy price", async () => {
    const post = await deviceTrader();
    const { order } = await dbTx.transaction(async (tx) => {
      await tx.select().from(markets).where(eq(markets.id, marketId)).for("update");
      const order = post({ side: "buy", shares: 10, previewAveragePrice: 1, confirm: true });
      await waitForOrders(tx, 1);
      await tx.update(outcomes).set({ sharesOutstanding: 25 }).where(eq(outcomes.id, outcomeIds[0]));
      return { order };
    });
    expect(await (await order).json()).toMatchObject({ error: "price_moved" });
    expect(await db.select().from(trades).where(eq(trades.marketId, marketId))).toHaveLength(0);
  }, 15_000);

  it("rejects invalid confirmation prices and keeps trading permission mandatory", async () => {
    const post = await deviceTrader();
    const intent = { side: "buy", shares: 1, confirm: true };
    for (const previewAveragePrice of [0, -1, 1.1, null, true, "NaN", "Infinity"]) {
      expect((await post({ ...intent, previewAveragePrice })).status).toBe(400);
    }
    const readOnly = await deviceTrader(false);
    const blocked = await readOnly({ ...intent, previewAveragePrice: 0.5 });
    expect(blocked.status).toBe(403);
    expect(await blocked.json()).toMatchObject({ error: "trading_off" });
    expect(await db.select().from(trades).where(eq(trades.marketId, marketId))).toHaveLength(0);
  });

  it("prevents buying either side of one's own v2 threshold while preserving old terms and sales", async () => {
    const { communities, memberships } = await import("@/db/schema");
    const { quoteTrade } = await import("./trade-store");
    const communityId = crypto.randomUUID();
    const name = `target-${communityId.slice(0, 8)}`;
    await db.insert(communities).values({
      id: communityId, name, slug: name, ownerId: builderId, inviteCode: crypto.randomUUID(),
    });
    await db.insert(memberships).values({ communityId, builderId, role: "owner" });
    const params = {
      template: "threshold",
      period: { start: "2030-01-07", end: "2030-01-13" },
      scope: { kind: "community", communityId, communityName: name },
      threshold: { builderId, handle: "subject", costUsd: 50 },
    };
    await db.update(markets).set({ scope: "community", communityId, type: "threshold", params })
      .where(eq(markets.id, marketId));
    const buy = {
      side: "buy" as const, shares: 5, outcomeId: outcomeIds[0],
      previewAveragePrice: 0, acceptSlippage: false,
    };
    expect((await executeTrade(builderId, marketId, buy)).ok).toBe(true);

    await db.update(markets).set({ params: { ...params, rulesVersion: 2 } }).where(eq(markets.id, marketId));
    for (const outcomeId of outcomeIds) {
      const order = { ...buy, outcomeId };
      expect(await quoteTrade(builderId, marketId, order)).toMatchObject({ code: "own_threshold" });
      expect(await executeTrade(builderId, marketId, order)).toMatchObject({ code: "own_threshold" });
    }
    const post = await deviceTrader();
    const refusal = await post({ side: "buy", credits: 5, confirm: true });
    expect(refusal.status).toBe(409);
    expect(await refusal.json()).toMatchObject({ error: "own_threshold" });
    expect((await executeTrade(builderId, marketId, { ...buy, side: "sell" })).ok).toBe(true);
    expect(await db.select().from(trades).where(eq(trades.marketId, marketId))).toHaveLength(2);
  });

  it("rejects quotes and fills against a racer’s own side but allows backing it and selling", async () => {
    const { quoteTrade } = await import("./trade-store");
    const params = {
      template: "head_to_head", rulesVersion: 2,
      period: { start: "2030-01-07", end: "2030-01-13" },
      scope: { kind: "community", communityId: crypto.randomUUID(), communityName: "Test" },
      pair: [{ builderId: crypto.randomUUID(), handle: "rival" }, { builderId, handle: "racer" }],
    };
    await db.update(markets).set({ type: "head_to_head", params }).where(eq(markets.id, marketId));
    const order = { side: "buy" as const, shares: 5, outcomeId: outcomeIds[0], previewAveragePrice: 0, acceptSlippage: false };
    expect(await quoteTrade(builderId, marketId, order)).toMatchObject({ code: "against_self" });
    expect(await executeTrade(builderId, marketId, order)).toMatchObject({ code: "against_self" });
    const own = { ...order, outcomeId: outcomeIds[1] };
    expect((await executeTrade(builderId, marketId, own)).ok).toBe(true);
    expect((await executeTrade(builderId, marketId, { ...own, side: "sell" })).ok).toBe(true);
  });

  it("quotes a budget in shares, and writes nothing", async () => {
    const { quoteTrade } = await import("./trade-store");
    const before = await db.select().from(trades).where(eq(trades.marketId, marketId));

    const budget = 5;
    const quote = await quoteTrade(builderId, marketId, {
      outcomeId: outcomeIds[0],
      side: "buy",
      credits: budget,
    });

    expect(quote.ok).toBe(true);
    if (!quote.ok) return;
    // The whole point of a budget: it is a ceiling, and it is nearly met.
    expect(quote.plan.quote.credits).toBeLessThanOrEqual(budget);
    expect(quote.plan.quote.credits).toBeGreaterThan(budget * 0.99);
    expect(quote.shares).toBeGreaterThan(0);
    expect(quote.balanceAfter).toBeCloseTo(quote.balance - quote.plan.quote.credits, 4);

    const after = await db.select().from(trades).where(eq(trades.marketId, marketId));
    expect(after).toHaveLength(before.length);
  });

  it("refuses to quote a sell of shares nobody holds", async () => {
    const { quoteTrade } = await import("./trade-store");
    const quote = await quoteTrade(builderId, marketId, {
      outcomeId: outcomeIds[0],
      side: "sell",
      shares: 100_000,
    });
    expect(quote.ok).toBe(false);
    if (quote.ok) return;
    expect(quote.code).toBe("insufficient_shares");
  });

  it("lets only members buy into a community market", async () => {
    const { communities, memberships } = await import("@/db/schema");
    const { quoteTrade } = await import("./trade-store");
    const ownerId = crypto.randomUUID();
    const communityId = crypto.randomUUID();
    const communityMarketId = crypto.randomUUID();
    const outcomeId = crypto.randomUUID();
    const tag = communityMarketId.slice(0, 8);
    // The owner cascades to the Community and its Market, so one delete cleans up.
    await db.insert(builders).values({ id: ownerId, githubId: `test:${ownerId}`, handle: `trade-owner-${tag}` });
    try {
      await db.insert(communities).values({
        id: communityId,
        slug: `trade-test-${tag}`,
        name: "Trade test",
        ownerId,
        inviteCode: `trade-test-${tag}`,
      });
      await db.insert(markets).values({
        id: communityMarketId,
        scope: "community",
        communityId,
        type: "top_burner",
        question: "Who trades a members-only market?",
        b: B,
        closesAt: new Date(Date.now() + 3_600_000),
        resolvesAt: new Date(Date.now() + 7_200_000),
        createdBy: ownerId,
      });
      await db.insert(outcomes).values([
        { id: outcomeId, marketId: communityMarketId, label: "yes", sort: 0 },
        { marketId: communityMarketId, label: "no", sort: 1 },
      ]);

      const request = {
        outcomeId,
        side: "buy" as const,
        shares: 1,
        previewAveragePrice: 0,
        acceptSlippage: true,
      };
      const outsider = await executeTrade(builderId, communityMarketId, request);
      expect(outsider).toMatchObject({ ok: false, code: "not_a_member" });
      const outsiderQuote = await quoteTrade(builderId, communityMarketId, {
        outcomeId,
        side: "buy",
        credits: 5,
      });
      expect(outsiderQuote).toMatchObject({ ok: false, code: "not_a_member" });

      await db.insert(memberships).values({ communityId, builderId, role: "member" });
      const member = await executeTrade(builderId, communityMarketId, request);
      expect(member.ok).toBe(true);

      // Removal while another buy waits on the wallet must stop that buy.
      const { order } = await dbTx.transaction(async (tx) => {
        await tx.select().from(builders).where(eq(builders.id, builderId)).for("update");
        const order = executeTrade(builderId, communityMarketId, request);
        await waitForOrders(tx, 1);
        await tx.delete(memberships).where(eq(memberships.builderId, builderId));
        return { order };
      });
      expect(await order).toMatchObject({ ok: false, code: "not_a_member" });

      // Former members still own the shares they bought before removal.
      const sell = await executeTrade(builderId, communityMarketId, { ...request, side: "sell" });
      expect(sell.ok).toBe(true);
    } finally {
      await db.delete(builders).where(eq(builders.id, ownerId));
    }
  }, 15_000);
});
