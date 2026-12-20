/*
  POST /api/me/trade: quote a trade, or place it.

  Two shapes on purpose. Without `confirm: true` this prices the trade and
  writes nothing, which is what an agent should show a person before spending
  their Credits. With `confirm: true` it runs the same trade through the same
  transactional writer the site uses, so there is one place where Credits move.

  A quote is an offer, never a promise: the writer re-prices under the Market
  lock, and the price can move between the two calls.
*/
import { deviceCaller } from "@/lib/me-api";
import { normalizeShareAmount } from "@/lib/markets";
import { executeTrade, quoteTrade, type TradeIntent } from "@/lib/trade-store";

export const dynamic = "force-dynamic";

interface TradeBody {
  marketId?: unknown;
  outcomeId?: unknown;
  side?: unknown;
  credits?: unknown;
  shares?: unknown;
  confirm?: unknown;
  /** Send the original quote's averagePrice to guard the time spent deciding. */
  previewAveragePrice?: unknown;
}

const bad = (error: string) => Response.json({ error }, { status: 400 });

/** A positive finite amount, or null. Strings are accepted because agents send them. */
function amount(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export async function POST(request: Request) {
  const guard = await deviceCaller(request);
  if (!guard.ok) return guard.response;
  const { caller } = guard;

  let body: TradeBody;
  try {
    body = (await request.json()) as TradeBody;
  } catch {
    return bad("expected a JSON body");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return bad("expected a JSON object");

  const marketId = typeof body.marketId === "string" ? body.marketId.trim() : "";
  const outcomeId = typeof body.outcomeId === "string" ? body.outcomeId.trim() : "";
  if (!marketId || !outcomeId) return bad("marketId and outcomeId are required");

  const side = body.side === "sell" ? "sell" : body.side === "buy" ? "buy" : null;
  if (!side) return bad("side is buy or sell");

  const credits = amount(body.credits);
  const shares = amount(body.shares);
  if (body.credits != null && credits === null) return bad("credits must be a positive number");
  if (credits === null && shares === null) return bad("give credits or shares");

  const intent: TradeIntent = { outcomeId, side };
  if (credits !== null) {
    intent.credits = credits;
  } else {
    const normalized = normalizeShareAmount(shares);
    if (!normalized.ok) return bad(normalized.error);
    intent.shares = normalized.value;
  }

  const quote = await quoteTrade(caller.builderId, marketId, intent);
  if (!quote.ok) {
    return Response.json({ error: quote.code, message: quote.message }, { status: 409 });
  }

  const priced = {
    marketId,
    outcomeId,
    side,
    shares: quote.plan.quote.shares,
    credits: quote.plan.quote.credits,
    averagePrice: quote.plan.quote.averagePrice,
    priceBefore: quote.plan.quote.priceBefore,
    priceAfter: quote.plan.quote.priceAfter,
    balance: quote.balance,
    balanceAfter: quote.balanceAfter,
  };

  // The default is to spend nothing. Only an explicit `true` places the trade.
  if (body.confirm !== true) {
    return Response.json({ placed: false, quote: priced });
  }

  // A quote is harmless. Spending needs a Device the Builder let trade, because
  // a connect code can be approved for a machine they do not own (ADR 0007).
  if (!caller.canTrade) {
    return Response.json(
      {
        error: "trading_off",
        message: "This device cannot place bets. Turn on trading for it in Settings on the site.",
      },
      { status: 403 },
    );
  }

  const currentPrice = quote.plan.quote.averagePrice;
  const preview =
    body.previewAveragePrice === undefined ? currentPrice : amount(body.previewAveragePrice);
  if (preview === null || preview > 1) {
    return bad("previewAveragePrice must be greater than 0 and at most 1");
  }
  // Protect both the original quote and the fresh quote made during this
  // request. A more generous client price cannot weaken the existing guard.
  const previewAveragePrice =
    side === "buy" ? Math.min(preview, currentPrice) : Math.max(preview, currentPrice);
  const result = await executeTrade(caller.builderId, marketId, {
    outcomeId,
    side,
    shares: quote.shares,
    maxCredits: intent.credits,
    previewAveragePrice,
    acceptSlippage: false,
  });

  if (!result.ok) {
    return Response.json(
      {
        error: result.code,
        message: result.message,
        offered: result.quote
          ? { averagePrice: result.quote.averagePrice, credits: result.quote.credits }
          : undefined,
      },
      { status: 409 },
    );
  }

  return Response.json({
    placed: true,
    tradeId: result.tradeId,
    filled: {
      marketId,
      outcomeId,
      side,
      shares: result.plan.quote.shares,
      credits: result.plan.quote.credits,
      averagePrice: result.plan.quote.averagePrice,
      priceAfter: result.plan.quote.priceAfter,
    },
    balanceAfter: result.balanceAfter,
  });
}
