import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth, execute, revalidate } = vi.hoisted(() => ({
  auth: vi.fn(), execute: vi.fn(), revalidate: vi.fn(),
}));

vi.mock("@/auth", () => ({ auth }));
vi.mock("@/lib/trade-store", () => ({ executeTrade: execute }));
vi.mock("next/cache", () => ({ revalidatePath: revalidate }));

import { placeTrade } from "./actions";

function order() {
  const data = new FormData();
  for (const [k,v] of Object.entries({
    viewerId: "original", marketId: "market", outcomeId: "yes", side: "buy",
    shares: "15.5", previewAveragePrice: "0.5", maxCredits: "7.75",
  })) data.set(k, v);
  return data;
}

describe("market order action", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.mockResolvedValue({ user: { id: "original" } });
  });

  it("requires the same signed-in account that reviewed the quote", async () => {
    for (const session of [null, { user: { id: "another" } }]) {
      auth.mockResolvedValueOnce(session);
      expect(await placeTrade({ status: "idle" }, order())).toMatchObject({ status: "error" });
    }
    const data = order();
    data.delete("viewerId");
    expect(await placeTrade({ status: "idle" }, data)).toMatchObject({ status: "error" });
    expect(execute).not.toHaveBeenCalled();
  });

  it.each(["maxCredits", "previewAveragePrice", "shares", "side"])("refuses a missing %s", async (name) => {
    const data = order();
    data.delete(name);
    expect(await placeTrade({ status: "idle" }, data)).toMatchObject({ status: "error" });
    expect(execute).not.toHaveBeenCalled();
  });

  it("preserves the reviewed limit, refreshes the quote and refuses a blind retry", async () => {
    const data = order();
    data.set("acceptSlippage", "true");
    execute.mockResolvedValueOnce({ ok: false, code: "price_moved", message: "Price changed" });
    expect(await placeTrade({ status: "idle" }, data)).toMatchObject({ status: "price_moved" });
    expect(execute).toHaveBeenCalledExactlyOnceWith("original", "market", {
      outcomeId: "yes", side: "buy", shares: 15.5, maxCredits: 7.75,
      previewAveragePrice: 0.5, acceptSlippage: false,
    });
    expect(revalidate).toHaveBeenCalledWith("/m/market");
  });
});
