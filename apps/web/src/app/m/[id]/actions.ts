"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { normalizeShareAmount } from "@/lib/markets";
import { executeTrade } from "@/lib/trade-store";

/*
  The one write on the Market page. It re-prices the trade server side against
  the locked book, so the preview the browser drew is only ever an offer: if the
  book moved against the trader by more than the tolerance, the trade is refused
  and the book is refreshed for a new preview.
*/

export type TradeState = {
  status: "idle" | "filled" | "error" | "price_moved";
  message?: string;
  filled?: {
    side: "buy" | "sell";
    shares: number;
    credits: number;
    averagePrice: number;
  };
};

const signedOut: TradeState = { status: "error", message: "Sign in again to trade." };

export async function placeTrade(_previous: TradeState, formData: FormData): Promise<TradeState> {
  const session = await auth();
  if (!session?.user?.id) return signedOut;
  if (formData.get("viewerId") !== session.user.id) {
    return { status: "error", message: "Your account changed. Reload this market and review the trade." };
  }

  const marketId = formData.get("marketId")?.toString() ?? "";
  const outcomeId = formData.get("outcomeId")?.toString() ?? "";
  const side = formData.get("side");
  if (side !== "buy" && side !== "sell") return { status: "error", message: "Choose buy or sell." };
  const shares = normalizeShareAmount(formData.get("shares")?.toString());
  if (!shares.ok) return { status: "error", message: shares.error };

  const previewAveragePrice = Number(formData.get("previewAveragePrice"));
  const maxCredits = Number(formData.get("maxCredits"));
  if (!(previewAveragePrice > 0 && previewAveragePrice <= 1) ||
      (side === "buy" && (!Number.isFinite(maxCredits) || maxCredits <= 0))) {
    return { status: "error", message: "Check the amount and review a fresh quote." };
  }

  const result = await executeTrade(session.user.id, marketId, {
    outcomeId,
    side,
    shares: shares.value,
    previewAveragePrice,
    ...(side === "buy" ? { maxCredits } : {}),
    acceptSlippage: false,
  });

  if (!result.ok) {
    if (["price_moved", "market_closed", "insufficient_balance", "insufficient_shares", "not_a_member"].includes(result.code)) {
      revalidatePath(`/m/${marketId}`);
    }
    return { status: result.code === "price_moved" ? "price_moved" : "error", message: result.message };
  }

  revalidatePath(`/m/${marketId}`);
  revalidatePath("/markets");
  revalidatePath("/");
  return {
    status: "filled",
    filled: {
      side,
      shares: result.plan.quote.shares,
      credits: result.plan.quote.credits,
      averagePrice: result.plan.quote.averagePrice,
    },
  };
}
