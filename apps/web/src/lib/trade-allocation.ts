import { lmsrSharesForCredits, lmsrQuote, roundCredits, type LmsrQuote } from "@tokenburnmarket/core";
import { MAX_TRADE_SHARES } from "./markets";

export const BALANCE_ALLOCATION_PRESETS = [10, 25, 50, 100] as const;

export function shareInputValue(shares: number): string {
  return shares.toFixed(4).replace(/\.?0+$/, "");
}

function clampPercent(percent: number): number {
  if (!Number.isFinite(percent)) return 0;
  return Math.min(100, Math.max(0, Math.round(percent)));
}

/** The spend cap represented by a percentage of the Builder's available Credits. */
export function allocationBudget(balance: number, percent: number): number {
  if (!Number.isFinite(balance) || balance <= 0) return 0;
  return roundCredits((balance * clampPercent(percent)) / 100);
}

export function sharesForBalanceAllocation({
  sharesOutstanding,
  b,
  outcomeIndex,
  balance,
  percent,
}: {
  sharesOutstanding: readonly number[];
  b: number;
  outcomeIndex: number;
  balance: number;
  percent: number;
}): number {
  if (outcomeIndex < 0 || outcomeIndex >= sharesOutstanding.length) return 0;
  const budget = allocationBudget(balance, percent);
  if (budget <= 0) return 0;
  return lmsrSharesForCredits(
    sharesOutstanding,
    b,
    outcomeIndex,
    "buy",
    budget,
    MAX_TRADE_SHARES,
  );
}

export type TicketMode = "budget" | "shares" | "sell";
type Preview = { quote: LmsrQuote; ceiling?: number; error?: never } | { error: string; quote?: never; ceiling?: never };

/** A budget buys whole share ticks. A share order is capped at its exact quoted cost. */
export function orderPreview({ book, b, index, mode, value, held }: {
  book: number[]; b: number; index: number; mode: TicketMode; value: string; held: number;
}): Preview {
  const amount = Number(value.trim());
  if (!Number.isFinite(amount) || amount <= 0) return { error: "Enter a positive amount." };
  if (roundCredits(amount) !== amount) return { error: "Use up to four decimal places." };
  if (index < 0 || index >= book.length || book.length < 2) return { error: "Choose an outcome." };
  const selling = mode === "sell";
  const shares = mode === "budget"
    ? sharesForBalanceAllocation({ sharesOutstanding: book, b, outcomeIndex: index, balance: amount, percent: 100 })
    : amount;
  if (shares < 0.0001) return { error: "The amount is too small to buy a share fraction." };
  if (shares > MAX_TRADE_SHARES) return { error: "Trade at most 100,000 shares at once." };
  if (selling && (shares > held || shares > book[index])) return { error: "You don’t hold that many shares." };
  const quote = lmsrQuote(book, b, index, selling ? "sell" : "buy", shares);
  if (!quote.credits) return { error: "This sale would return zero credits." };
  return { quote, ceiling: selling ? undefined : mode === "budget" ? amount : quote.credits };
}

const precise = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });
export function tradeAmount(amount: number) {
  return precise.format(amount);
}
