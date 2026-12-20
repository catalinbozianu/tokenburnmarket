import { lmsrPrices, roundCredits } from "@tokenburnmarket/core";
import type { OutcomePrice, TradeRow } from "./market-queries";

export interface PriceSample {
  at: string | null;
  prices: number[];
}

/**
 * A fill reprices every outcome. Walk newest to oldest in share ticks, then
 * return the starting book followed by each fill in chronological order.
 * Stop at any gap in the tape rather than inventing the missing trade.
 */
export function priceSamples(
  book: readonly Pick<OutcomePrice, "id" | "sharesOutstanding">[],
  b: number,
  newestFirst: readonly Pick<TradeRow, "createdAt" | "outcomeId" | "shares" | "side" | "priceAfter">[],
): PriceSample[] {
  if (book.length < 2) return [];
  const shares = book.map((item) => item.sharesOutstanding);
  const samples: PriceSample[] = [];
  let prices = lmsrPrices(shares, b);
  for (const trade of newestFirst) {
    const index = book.findIndex((item) => item.id === trade.outcomeId);
    // Stored price_after has six decimal places.
    if (index < 0 || Math.abs(prices[index] - trade.priceAfter) > 0.000001) break;
    const before = roundCredits(shares[index] + (trade.side === "buy" ? -trade.shares : trade.shares));
    if (before < 0) break;
    samples.push({ at: trade.createdAt, prices });
    shares[index] = before;
    prices = lmsrPrices(shares, b);
  }
  samples.push({ at: null, prices });
  return samples.reverse();
}
