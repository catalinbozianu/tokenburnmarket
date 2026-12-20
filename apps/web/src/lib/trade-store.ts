/*
  A fill locks the Market to serialize pricing, then the Builder to serialize
  spending across Markets. A Community buy also locks membership until commit.
  Quotes read without locks and every fill re-prices against the locked book.
*/
import { lmsrSharesForCredits, roundCredits, type TradeSide } from "@tokenburnmarket/core";
import { and, eq, sql } from "drizzle-orm";
import { db, dbTx } from "@/db";
import {
  builders,
  creditLedger,
  markets,
  memberships,
  outcomes,
  positions,
  trades,
} from "@/db/schema";
import { balanceFromLedger, lockBuilderBalances } from "./builder-balances";
import { MAX_TRADE_SHARES } from "./markets";
import {
  participantLimit,
  planTrade,
  type TradeBook,
  type TradePlan,
  type TradeRejection,
  type TradeRequest,
  type TraderState,
} from "./trade";

export interface TradeReceipt {
  ok: true;
  tradeId: string;
  plan: TradePlan;
  /** The Builder's Credit balance once the trade is written. */
  balanceAfter: number;
}

const missingMarket: TradeRejection = {
  ok: false,
  code: "unknown_market",
  message: "That market does not exist.",
};

const notAMember: TradeRejection = {
  ok: false,
  code: "not_a_member",
  message: "Only members of this community can buy shares. Ask a member for the invite link.",
};

const unknownOutcome: TradeRejection = {
  ok: false,
  code: "unknown_outcome",
  message: "That outcome is not in this market.",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type TradeTransaction = Parameters<Parameters<typeof dbTx.transaction>[0]>[0];

/**
 * Quotes and fills read the same inputs. A fill passes its transaction so the
 * book, available balance and right to buy stay stable through the write.
 */
async function tradeInputs(
  builderId: string,
  marketId: string,
  { outcomeId, side }: Pick<TradeRequest, "outcomeId" | "side">,
  tx?: TradeTransaction,
): Promise<{ ok: true; book: TradeBook; trader: TraderState } | TradeRejection> {
  if (!UUID.test(marketId)) return missingMarket;
  if (!UUID.test(outcomeId)) return unknownOutcome;

  const reader: Pick<typeof db, "select"> = tx ?? db;
  const marketQuery = reader
    .select({
      status: markets.status,
      opensAt: markets.opensAt,
      closesAt: markets.closesAt,
      b: markets.b,
      scope: markets.scope,
      communityId: markets.communityId,
      params: sql`case when ${markets.type} <> 'model_race' then ${markets.params} end`,
    })
    .from(markets)
    .where(eq(markets.id, marketId));
  const [market] = await (tx ? marketQuery.for("update") : marketQuery);
  if (!market) return missingMarket;

  if (tx) {
    const [builder] = await lockBuilderBalances(tx, [builderId]);
    if (!builder) return missingMarket;
  }

  // Removal must wait for an in-flight buy. Former members can still sell
  // what they hold (ADR 0008).
  if (side === "buy" && market.scope === "community") {
    if (!market.communityId) return notAMember;
    const membership = reader
      .select({ builderId: memberships.builderId })
      .from(memberships)
      .where(
        and(eq(memberships.communityId, market.communityId), eq(memberships.builderId, builderId)),
      );
    const [member] = await (tx ? membership.for("key share") : membership);
    if (!member) return notAMember;
  }

  const limit = side === "buy" ? participantLimit(market.params, builderId) : null;
  if (limit === "threshold") {
    return {
      ok: false,
      code: "own_threshold",
      message: "You can’t buy shares in a threshold about your own usage.",
    };
  }

  const rows = await reader
    .select({ id: outcomes.id, sharesOutstanding: outcomes.sharesOutstanding })
    .from(outcomes)
    .where(eq(outcomes.marketId, marketId))
    .orderBy(outcomes.sort);
  if (rows.length < 2 || !rows.some((row) => row.id === outcomeId)) return unknownOutcome;

  if (limit && rows[limit.onlyOutcome]?.id !== outcomeId) {
    return { ok: false, code: "against_self", message: "Racers can only back their own outcome." };
  }

  const [state] = await reader
    .select({ balance: balanceFromLedger, shares: positions.shares, costBasis: positions.costBasis })
    .from(builders)
    .leftJoin(
      positions,
      and(
        eq(positions.builderId, builders.id),
        eq(positions.marketId, marketId),
        eq(positions.outcomeId, outcomeId),
      ),
    )
    .where(eq(builders.id, builderId));
  if (!state) return missingMarket;
  return {
    ok: true,
    book: {
      status: market.status,
      opensAt: market.opensAt,
      closesAt: market.closesAt,
      b: market.b,
      outcomeIds: rows.map((row) => row.id),
      sharesOutstanding: rows.map((row) => row.sharesOutstanding),
    },
    trader: {
      balance: state.balance,
      positionShares: state.shares ?? 0,
      positionCostBasis: state.costBasis ?? 0,
    },
  };
}

/** Re-price under lock and apply the entire fill or none of it. */
export async function executeTrade(
  builderId: string,
  marketId: string,
  request: TradeRequest,
): Promise<TradeReceipt | TradeRejection> {
  return dbTx.transaction(async (tx) => {
    const inputs = await tradeInputs(builderId, marketId, request, tx);
    if (!inputs.ok) return inputs;

    // An order can arrive before close and wait in the queue until afterwards.
    const now = new Date();
    const plan = planTrade(inputs.book, inputs.trader, request, now);
    if (!plan.ok) return plan;

    // A trade and its ledger entry share one id for reconciliation.
    const tradeId = crypto.randomUUID();

    await tx
      .update(outcomes)
      .set({ sharesOutstanding: plan.outcomeSharesAfter })
      .where(eq(outcomes.id, request.outcomeId));

    await tx
      .insert(positions)
      .values({
        marketId,
        outcomeId: request.outcomeId,
        builderId,
        shares: plan.positionSharesAfter,
        costBasis: plan.positionCostBasisAfter,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [positions.marketId, positions.outcomeId, positions.builderId],
        set: {
          shares: plan.positionSharesAfter,
          costBasis: plan.positionCostBasisAfter,
          updatedAt: now,
        },
      });

    await tx.insert(trades).values({
      id: tradeId,
      marketId,
      outcomeId: request.outcomeId,
      builderId,
      side: request.side,
      shares: plan.quote.shares,
      credits: plan.quote.credits,
      priceAfter: plan.quote.priceAfter,
      createdAt: now,
    });

    await tx.insert(creditLedger).values({
      builderId,
      delta: plan.delta,
      reason: request.side,
      refId: tradeId,
      createdAt: now,
    });

    const [updated] = await tx
      .update(builders)
      .set({ creditBalance: balanceFromLedger })
      .where(eq(builders.id, builderId))
      .returning({ balance: builders.creditBalance });

    return { ok: true, tradeId, plan, balanceAfter: updated?.balance ?? 0 };
  });
}

/**
 * What a trader wants, before it is known how many shares that is. A budget in
 * Credits is what an agent naturally asks for ("bet 50 on yes"), and it becomes
 * a share count against the live book.
 */
export interface TradeIntent {
  outcomeId: string;
  side: TradeSide;
  /** Shares to trade. Ignored when `credits` is set. */
  shares?: number;
  /** Credits to spend on a buy, or to raise on a sell. */
  credits?: number;
}

export interface TradeQuote {
  ok: true;
  /** The share count the intent resolves to, which is what an execution must be given. */
  shares: number;
  plan: TradePlan;
  balance: number;
  balanceAfter: number;
  /** What the trader already holds in this Outcome. */
  positionShares: number;
}

/**
 * Price an intent without touching anything. Same rules as `executeTrade`, run
 * through the same `planTrade`, but read outside a transaction and with no row
 * locks: a quote is an offer, and the writer re-prices it under the lock anyway.
 *
 * This is what a caller shows before asking someone to confirm. It is never a
 * promise, and the price it reports can move before the trade lands.
 */
export async function quoteTrade(
  builderId: string,
  marketId: string,
  intent: TradeIntent,
): Promise<TradeQuote | TradeRejection> {
  const inputs = await tradeInputs(builderId, marketId, intent);
  if (!inputs.ok) return inputs;
  const { book, trader } = inputs;
  const outcomeIndex = book.outcomeIds.indexOf(intent.outcomeId);

  /*
    A budget becomes a share count here, against the book as it stands. It is the
    inverse of the same pricing function `planTrade` then charges, so the quote
    that comes back spends at most what was asked for.
  */
  const shares =
    intent.credits !== undefined
      ? lmsrSharesForCredits(
          book.sharesOutstanding,
          book.b,
          outcomeIndex,
          intent.side,
          intent.credits,
          intent.side === "sell" ? Math.min(trader.positionShares, MAX_TRADE_SHARES) : MAX_TRADE_SHARES,
        )
      : (intent.shares ?? 0);

  if (shares <= 0) {
    return {
      ok: false,
      code: intent.side === "sell" ? "insufficient_shares" : "insufficient_balance",
      message: "That is not enough to trade.",
    };
  }

  const plan = planTrade(book, trader, {
    outcomeId: intent.outcomeId,
    side: intent.side,
    shares,
    maxCredits: intent.credits,
    previewAveragePrice: 0,
    acceptSlippage: false,
  });
  if (!plan.ok) return plan;

  return {
    ok: true,
    shares: plan.quote.shares,
    plan,
    balance: trader.balance,
    balanceAfter: roundCredits(trader.balance + plan.delta),
    positionShares: trader.positionShares,
  };
}
