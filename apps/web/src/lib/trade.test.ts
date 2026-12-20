import { lmsrQuote, roundCredits } from "@tokenburnmarket/core";
import { describe, expect, it } from "vitest";
import { participantLimit, planTrade, type TradeBook, type TradeRequest, type TraderState } from "./trade";

const NOW = new Date("2026-08-17T12:00:00Z");

it("identifies the subject of a new threshold by immutable builder id", () => {
  const builderId = crypto.randomUUID();
  const legacy = {
    template: "threshold",
    scope: { kind: "community", communityName: "Test", communityId: crypto.randomUUID() },
    period: { start: "2026-08-17", end: "2026-08-23" },
    threshold: { builderId, handle: "former-name", costUsd: 50 },
  };
  const current = { ...legacy, rulesVersion: 2 };
  expect(participantLimit(current, builderId)).toBe("threshold");
  expect(participantLimit(current, crypto.randomUUID())).toBeNull();
  expect(participantLimit(legacy, builderId)).toBeNull();
  expect(participantLimit({}, builderId)).toBeNull();
});

it("limits racers to their own side, including the pooled outcome, only under the new terms", () => {
  const roster = Array.from({ length: 10 }, () => crypto.randomUUID());
  const race = {
    template: "top_burner", rulesVersion: 2, roster,
    scope: { kind: "community", communityName: "Test", communityId: crypto.randomUUID() },
    period: { start: "2026-08-17", end: "2026-08-23" },
  };
  expect(participantLimit(race, roster[1])).toEqual({ onlyOutcome: 1 });
  expect(participantLimit(race, roster[9])).toEqual({ onlyOutcome: 7 });
  expect(participantLimit(race, crypto.randomUUID())).toBeNull();
  const pair = {
    template: "head_to_head", scope: race.scope, period: race.period,
    pair: [{ builderId: roster[1], handle: "one" }, { builderId: roster[0], handle: "two" }],
  };
  expect(participantLimit(pair, roster[0])).toBeNull();
  expect(participantLimit({ ...pair, rulesVersion: 2 }, roster[0])).toEqual({ onlyOutcome: 1 });
});

function book(sharesOutstanding: number[] = [0, 0], overrides: Partial<TradeBook> = {}): TradeBook {
  return {
    status: "open",
    opensAt: new Date("2026-08-17T00:00:00Z"),
    closesAt: new Date("2026-08-24T00:00:00Z"),
    b: 50,
    outcomeIds: sharesOutstanding.map((_, index) => `o${index}`),
    sharesOutstanding,
    ...overrides,
  };
}

function trader(overrides: Partial<TraderState> = {}): TraderState {
  return { balance: 1000, positionShares: 0, positionCostBasis: 0, ...overrides };
}

function request(overrides: Partial<TradeRequest> = {}): TradeRequest {
  return {
    outcomeId: "o0",
    side: "buy",
    shares: 10,
    previewAveragePrice: 0,
    acceptSlippage: false,
    ...overrides,
  };
}

describe("planTrade pricing", () => {
  it("returns AMM proceeds on a sell and moves the price down", () => {
    const market = book([40, 0]);
    const plan = planTrade(
      market,
      trader({ positionShares: 40, positionCostBasis: 24 }),
      request({ side: "sell", shares: 40 }),
      NOW,
    );
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.quote.credits).toBe(lmsrQuote([40, 0], 50, 0, "sell", 40).credits);
    expect(plan.delta).toBeGreaterThan(0);
    expect(plan.quote.priceAfter).toBeLessThan(plan.quote.priceBefore);
    expect(plan.outcomeSharesAfter).toBe(0);
  });

  it("takes cost basis out in proportion to the shares sold", () => {
    const plan = planTrade(
      book([40, 0]),
      trader({ positionShares: 40, positionCostBasis: 24 }),
      request({ side: "sell", shares: 10 }),
      NOW,
    );
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.positionSharesAfter).toBe(30);
    expect(plan.positionCostBasisAfter).toBe(18);
  });

  it("zeroes cost basis when the position is sold out", () => {
    const plan = planTrade(
      book([7.3333, 0]),
      trader({ positionShares: 7.3333, positionCostBasis: 4.1111 }),
      request({ side: "sell", shares: 7.3333 }),
      NOW,
    );
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.positionSharesAfter).toBe(0);
    expect(plan.positionCostBasisAfter).toBe(0);
  });
});

describe("planTrade refusals", () => {
  it("only takes trades in the half-open trading window", () => {
    const market = book();
    const before = new Date(market.opensAt.getTime() - 1);
    expect(planTrade(market, trader(), request(), before)).toMatchObject({ code: "market_closed" });
    expect(planTrade(market, trader(), request(), market.opensAt).ok).toBe(true);
    expect(planTrade(market, trader(), request(), market.closesAt)).toMatchObject({
      code: "market_closed",
    });
  });

  it("checks share amounts even when the caller skipped form validation", () => {
    for (const shares of [-1, 0, 0.00001, NaN, Infinity, 100_001]) {
      expect(planTrade(book(), trader(), request({ shares }), NOW)).toMatchObject({
        code: "invalid_amount",
      });
    }
  });

  it("won't deduct more shares than it priced when holdings disagree with the book", () => {
    const plan = planTrade(
      book([3, 0]),
      trader({ positionShares: 5 }),
      request({ side: "sell", shares: 4 }),
      NOW,
    );
    expect(plan).toMatchObject({ code: "insufficient_shares" });
  });

  it("keeps shares in the account if their sale would round down to nothing", () => {
    const plan = planTrade(
      book([3, 100_000]),
      trader({ positionShares: 3 }),
      request({ side: "sell", shares: 3 }),
      NOW,
    );
    expect(plan).toMatchObject({ code: "invalid_amount" });
  });

  it("keeps a buy within its budget even if the price move is small or accepted", () => {
    const cost = lmsrQuote([0, 0], 50, 0, "buy", 10).credits;
    for (const acceptSlippage of [false, true]) {
      const limits = { maxCredits: cost - 0.0001, previewAveragePrice: cost / 10, acceptSlippage };
      expect(planTrade(book(), trader(), request(limits), NOW)).toMatchObject({
        code: "price_moved",
        quote: { credits: cost },
      });
    }
    expect(planTrade(book(), trader(), request({ maxCredits: cost }), NOW).ok).toBe(true);
    expect(planTrade(book(), trader(), request({ maxCredits: NaN }), NOW)).toMatchObject({
      code: "invalid_amount",
    });
  });

  it("refuses a market that is not open", () => {
    for (const status of ["closed", "resolved", "voided"] as const) {
      expect(planTrade(book([0, 0], { status }), trader(), request(), NOW)).toMatchObject({
        ok: false,
        code: "market_closed",
      });
    }
  });

  it("refuses a market that is open but past its close", () => {
    const past = book([0, 0], { closesAt: new Date("2026-08-17T11:59:00Z") });
    expect(planTrade(past, trader(), request(), NOW)).toMatchObject({ code: "market_closed" });
  });

  it("refuses an outcome that is not in the book", () => {
    expect(planTrade(book(), trader(), request({ outcomeId: "nope" }), NOW)).toMatchObject({
      code: "unknown_outcome",
    });
  });

  it("refuses a sell of shares that are not held", () => {
    expect(
      planTrade(book([40, 0]), trader({ positionShares: 5 }), request({ side: "sell", shares: 6 }), NOW),
    ).toMatchObject({ code: "insufficient_shares" });
  });

  it("refuses a buy whose price moved against the trader by more than the tolerance", () => {
    // Previewed against an empty book at 50 cents, executed against one already bought up.
    const rejected = planTrade(
      book([200, 0]),
      trader(),
      request({ shares: 10, previewAveragePrice: 0.5 }),
      NOW,
    );
    expect(rejected).toMatchObject({ code: "price_moved" });
    // The refusal carries the new quote, so the form can offer it.
    if (!rejected.ok) expect(rejected.quote?.averagePrice).toBeGreaterThan(0.5);
  });

  it("lets the trade through once the trader accepts the move", () => {
    const accepted = planTrade(
      book([200, 0]),
      trader(),
      request({ shares: 10, previewAveragePrice: 0.5, acceptSlippage: true }),
      NOW,
    );
    expect(accepted.ok).toBe(true);
  });

  it("does not refuse a move that went in the trader's favour", () => {
    const plan = planTrade(book(), trader(), request({ shares: 10, previewAveragePrice: 0.9 }), NOW);
    expect(plan.ok).toBe(true);
  });

  it("skips the check when nothing was previewed", () => {
    const plan = planTrade(book([200, 0]), trader(), request({ previewAveragePrice: 0 }), NOW);
    expect(plan.ok).toBe(true);
  });
});

/*
  The invariant the ledger has to keep: a balance is the sum of its deltas, a
  position is the sum of its fills, and the shares outstanding the book reports
  are the ones the AMM was priced against. Applying a sequence of plans to an
  in-memory copy of all three is the same arithmetic the store does, without a
  database in the way.
*/
describe("ledger and positions reconcile over a buy and sell sequence", () => {
  interface World {
    book: TradeBook;
    balance: number;
    ledger: number[];
    positionShares: number[];
    positionCostBasis: number[];
  }

  function apply(world: World, requested: TradeRequest): World {
    const index = world.book.outcomeIds.indexOf(requested.outcomeId);
    const plan = planTrade(
      world.book,
      {
        balance: world.balance,
        positionShares: world.positionShares[index],
        positionCostBasis: world.positionCostBasis[index],
      },
      requested,
      NOW,
    );
    if (!plan.ok) throw new Error(`refused: ${plan.code}`);

    const shares = world.book.sharesOutstanding.slice();
    shares[index] = plan.outcomeSharesAfter;
    const positionShares = world.positionShares.slice();
    positionShares[index] = plan.positionSharesAfter;
    const costBasis = world.positionCostBasis.slice();
    costBasis[index] = plan.positionCostBasisAfter;

    return {
      book: { ...world.book, sharesOutstanding: shares },
      balance: roundCredits(world.balance + plan.delta),
      ledger: [...world.ledger, plan.delta],
      positionShares,
      positionCostBasis: costBasis,
    };
  }

  const start: World = {
    book: book([0, 0, 0]),
    balance: 500,
    ledger: [500],
    positionShares: [0, 0, 0],
    positionCostBasis: [0, 0, 0],
  };

  it("keeps the balance equal to the sum of the ledger", () => {
    let world = start;
    for (const step of [
      { outcomeId: "o0", side: "buy" as const, shares: 30 },
      { outcomeId: "o1", side: "buy" as const, shares: 12.5 },
      { outcomeId: "o0", side: "sell" as const, shares: 10 },
      { outcomeId: "o2", side: "buy" as const, shares: 4 },
      { outcomeId: "o1", side: "sell" as const, shares: 12.5 },
    ]) {
      world = apply(world, request(step));
    }

    expect(world.balance).toBeCloseTo(
      roundCredits(world.ledger.reduce((total, delta) => total + delta, 0)),
      9,
    );
    expect(world.positionShares).toEqual([20, 0, 4]);
    expect(world.book.sharesOutstanding).toEqual([20, 0, 4]);
    // Nothing sold out leaves basis behind, and nothing held loses it.
    expect(world.positionCostBasis[1]).toBe(0);
    expect(world.positionCostBasis[0]).toBeGreaterThan(0);
  });
});
