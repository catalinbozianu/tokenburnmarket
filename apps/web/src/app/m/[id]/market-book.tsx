"use client";

import { useActionState, useState } from "react";
import { PriceChart } from "@/components/markets/price-chart";
import { Glyph } from "@/components/ui/glyph";
import type { OutcomePrice, ViewerPosition } from "@/lib/market-queries";
import type { PriceSample } from "@/lib/price-history";
import { formatPriceCents, formatProbability } from "@/lib/markets";
import { tradeAmount } from "@/lib/trade-allocation";
import { placeTrade, type TradeState } from "./actions";
import { TradeForm, type BuyRestriction } from "./trade-form";

const initialState: TradeState = { status: "idle" };

export function MarketBook({ marketId, b, outcomes, winner, samples, initial, holdings, balance,
  viewerId, restriction, communitySlug, tradable, hasTrades, rules, activity }: {
  marketId: string; b: number; outcomes: OutcomePrice[]; winner: string | null; samples: PriceSample[];
  initial: number; holdings: ViewerPosition[]; balance: number | null; viewerId: string | null; restriction: BuyRestriction;
  communitySlug: string | null; tradable: boolean; hasTrades: boolean; rules: React.ReactNode; activity: React.ReactNode;
}) {
  const [index, setIndex] = useState(initial);
  const [state, action, pending] = useActionState(placeTrade, initialState);
  const selected = outcomes[index] ?? outcomes[0];
  if (!selected || outcomes.length < 2) return <p className="text-muted">This market has no available outcomes.</p>;
  const held = new Map(holdings.map((item) => [item.outcomeId, item]));
  const totalCost = holdings.reduce((sum, item) => sum + item.costBasis, 0);
  function choose(i: number) {
    setIndex(i);
    if (tradable && window.matchMedia("(max-width: 1023px)").matches) {
      document.getElementById("trade")?.scrollIntoView({ block: "start" });
    }
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(22rem,1fr)] lg:gap-8">
      <section className="panel min-w-0 overflow-hidden">
        <PriceChart outcomes={outcomes} samples={samples} selected={index} hasTrades={hasTrades} />
        <div className="flex items-center justify-between border-b border-border bg-surface-sunken px-4 py-3 sm:px-6">
          <h2 className="type-label">Outcome</h2>
          <span className="type-label">{tradable ? "Odds" : "Final price"}</span>
        </div>
        <ol className="divide-y divide-border-faint">
          {outcomes.map((item, i) => {
            const position = held.get(item.id);
            return (
              <li key={item.id}>
                <button type="button" aria-pressed={i === index} disabled={pending} onClick={() => choose(i)}
                  className="group grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-4 text-left transition-colors hover:bg-surface-raised aria-pressed:bg-surface-raised sm:px-6">
                  <span className="flex size-5 items-center justify-center rounded-full border" style={{ color: `var(--series-${i})` }}>
                    {i === index && <span className="size-2.5 rounded-full bg-current" />}
                  </span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2 font-medium wrap-anywhere">
                      {item.label}{winner === item.id && <span className="inline-flex items-center gap-1 text-sm text-won"><Glyph name="trophy" size={16} />Winner</span>}
                    </span>
                    {position && <span className="mt-1 block text-xs text-muted">{tradeAmount(position.shares)} shares · {tradeAmount(position.costBasis)} cr paid</span>}
                    <span className="mt-2 block h-1 w-full overflow-hidden rounded-sm bg-border">
                      <span className="block h-full" style={{ width: `${item.price * 100}%`, background: `var(--series-${i})` }} />
                    </span>
                  </span>
                  <span className="type-data min-w-[4.3rem] text-right text-base font-semibold">
                    {tradable ? formatProbability(item.price, 1) : formatPriceCents(item.price)}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </section>
      <aside id="trade" className="min-w-0 space-y-5 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        {tradable && <TradeForm key={selected.id} marketId={marketId} b={b} outcomes={outcomes} index={index} select={setIndex}
          held={held.get(selected.id)?.shares ?? 0} balance={balance} viewerId={viewerId}
          restriction={restriction} communitySlug={communitySlug} state={state} action={action} pending={pending} />}
        {holdings.length > 0 && !winner && (
          <section className="panel p-5">
            <h2 className="type-heading">Your holdings</h2>
            <p className="mt-1 text-sm text-muted">{tradeAmount(totalCost)} cr total cost</p>
            <ol className="mt-4 divide-y divide-border border-t border-border">
              {outcomes.map((item, i) => {
                const position = held.get(item.id);
                if (!position) return null;
                return (
                  <li key={item.id}>
                    <button className="flex w-full flex-wrap justify-between gap-2 py-3 text-left text-sm hover:text-primary-text" type="button" disabled={pending} onClick={() => choose(i)}>
                      <span className="font-medium wrap-anywhere">{item.label}</span>
                      <span className="type-data text-muted">{tradeAmount(position.shares)} cr if it wins</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        )}
        {rules}
      </aside>
      {activity}
    </div>
  );
}
