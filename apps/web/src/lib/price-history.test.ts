import { lmsrPrices, lmsrQuote } from "@tokenburnmarket/core";
import { describe, expect, it } from "vitest";
import { priceSamples } from "./price-history";

const book = (shares: number[]) => shares.map((sharesOutstanding, i) => ({ id: String(i), sharesOutstanding }));
const b = 50;
const opening = [0, 0, 0];
const first = lmsrQuote(opening, b, 0, "buy", 5.0001);
const second = lmsrQuote(first.sharesAfter, b, 2, "buy", 3);
const third = lmsrQuote(second.sharesAfter, b, 0, "sell", 2);
const trades = [third, second, first].map((quote, i) => ({
  createdAt: String(3 - i), outcomeId: String(quote.outcome), side: quote.side, shares: quote.shares,
  priceAfter: Number(quote.priceAfter.toFixed(6)),
}));

describe("market price history", () => {
  it("reprices even the untraded outcome at every buy or sale", () => {
    const samples = priceSamples(book(third.sharesAfter), b, trades);
    expect(samples.map((point) => point.at)).toEqual([null, "1", "2", "3"]);
    expect(samples.map((point) => point.prices)).toEqual(
      [opening, first.sharesAfter, second.sharesAfter, third.sharesAfter].map((shares) => lmsrPrices(shares, b)),
    );
  });

  it("recovers the initial price for a partial window without assuming a flat book", () => {
    const samples = priceSamples(book(third.sharesAfter), b, trades.slice(0, 2));
    expect(samples[0].prices).toEqual(lmsrPrices(first.sharesAfter, b));
    expect(priceSamples(book(opening), b, [])).toHaveLength(1);
  });

  it("does not draw a line through missing history", () => {
    expect(priceSamples(book(third.sharesAfter), b, [trades[0], trades[2]])).toHaveLength(2);
    expect(priceSamples(book(opening), b, trades)).toHaveLength(1);
  });
});
