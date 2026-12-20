"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Glyph } from "@/components/ui/glyph";
import { formatReturn, LONG_ODDS_PRICE, winScenario } from "@/lib/bets";
import type { OutcomePrice } from "@/lib/market-queries";
import { formatPriceCents, MAX_TRADE_SHARES } from "@/lib/markets";
import {
  allocationBudget, BALANCE_ALLOCATION_PRESETS, orderPreview, shareInputValue, tradeAmount,
  type TicketMode,
} from "@/lib/trade-allocation";
import type { TradeState } from "./actions";

export type BuyRestriction = ReturnType<typeof import("@/lib/trade").participantLimit> | "membership";

export function TradeForm({
  marketId, b, outcomes, index, held, balance, viewerId, restriction, communitySlug, select, state, action, pending,
}: {
  marketId: string; b: number; outcomes: OutcomePrice[]; index: number; held: number;
  balance: number | null; viewerId: string | null; restriction: BuyRestriction; communitySlug: string | null;
  state: TradeState; action: (data: FormData) => void; pending: boolean;
  select: (index: number) => void;
}) {
  const own = restriction && typeof restriction === "object" ? restriction.onlyOutcome : null;
  const canBuy = restriction === null || own === index;
  const [mode, setMode] = useState<TicketMode>(!canBuy && held > 0 ? "sell" : "budget");
  const [manualAmount, setAmount] = useState("10");
  // This form remounts on outcome changes. Show a receipt only for a submission here.
  const [edited, setEdited] = useState(true);
  const filled = state.status === "filled" && !edited;
  const amount = filled ? "" : manualAmount;
  const selected = outcomes[index];
  const selling = mode === "sell";
  const preview = orderPreview({
    book: outcomes.map((row) => row.sharesOutstanding), b, index, mode, value: amount, held,
  });
  const { quote } = preview;
  const win = quote && !selling ? winScenario(quote.shares, quote.credits) : null;
  const insufficient = balance !== null && !selling && quote && quote.credits > balance;
  const disabled = !quote || pending || Boolean(insufficient) || (!canBuy && !selling);
  const available = selling ? Math.min(MAX_TRADE_SHARES, held) : balance;
  const nextPath = `/m/${marketId}?outcome=${selected.id}#trade`;
  const message = insufficient ? "That costs more than your available credits." : amount && preview.error;

  function edit(value: string) {
    setAmount(value);
    setEdited(true);
  }

  function switchMode(next: TicketMode) {
    if (next === mode) return;
    if (next === "sell" || selling) edit("");
    else edit(quote ? shareInputValue(next === "budget" ? quote.credits : quote.shares) : "");
    setMode(next);
  }

  return (
    <form action={action} onSubmit={() => setEdited(false)} className="panel min-w-0 p-4 sm:p-6">
      <input type="hidden" name="viewerId" value={viewerId ?? ""} />
      <input type="hidden" name="marketId" value={marketId} />
      <input type="hidden" name="outcomeId" value={selected.id} />
      <input type="hidden" name="side" value={selling ? "sell" : "buy"} />
      <input type="hidden" name="shares" value={quote?.shares ?? ""} />
      <input type="hidden" name="maxCredits" value={preview.ceiling ?? ""} />
      <input type="hidden" name="previewAveragePrice" value={quote?.averagePrice ?? ""} />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="type-heading">{balance === null ? "Preview trade" : "Trade"}</h2>
        {balance !== null && <span className="type-data flex items-center gap-1.5 text-sm text-muted">
          <Glyph name="credits" size={16} className="text-primary" />{tradeAmount(balance)} cr
        </span>}
      </div>
      <fieldset disabled={pending} className="min-w-0">
        <legend className="sr-only">Order</legend>
        {balance !== null && (
          <div className="segmented mb-4 w-full">
            <button type="button" aria-pressed={!selling} onClick={() => switchMode("budget")} disabled={!canBuy} className="disabled:opacity-45">Buy</button>
            <button type="button" aria-pressed={selling} onClick={() => switchMode("sell")} disabled={!held} className="disabled:opacity-45">Sell</button>
          </div>
        )}
        <label className="type-label block" htmlFor="order-outcome">Outcome</label>
        <div className="relative mt-2 flex items-center">
          <span aria-hidden className="pointer-events-none absolute left-3.5 size-2.5 rounded-[2px]" style={{ background: `var(--series-${index})` }} />
          <select id="order-outcome" value={index} onChange={(event) => select(Number(event.target.value))}
            className="h-12 w-full min-w-0 appearance-none truncate rounded-control border border-border-strong bg-surface-sunken pr-8 pl-9 text-sm font-medium hover:border-subtle">
            {outcomes.map((item, i) => <option value={i} key={item.id}>{item.label} · {formatPriceCents(item.price)}</option>)}
          </select>
          <Glyph name="down" size={16} className="pointer-events-none absolute right-3 text-muted" />
        </div>
        <div className="mt-4 flex min-h-9 items-center justify-between">
          <label htmlFor="order-amount" className="type-label">{mode === "budget" ? "Credit budget" : selling ? "Shares to sell" : "Shares to buy"}</label>
          {!selling ? (
            <button type="button" onClick={() => switchMode(mode === "budget" ? "shares" : "budget")}
              className="flex items-center gap-1.5 py-2 text-xs text-muted hover:text-primary-text">
              <Glyph name="swap" size={14} />{mode === "budget" ? "Use shares" : "Use credits"}
            </button>
          ) : <span className="text-xs text-muted">{tradeAmount(held)} held</span>}
        </div>
        <div className="relative mt-1 flex items-center">
          <input type="number" step="0.0001" min="0.0001" required inputMode="decimal" id="order-amount" autoComplete="off"
            placeholder="0" value={amount} onChange={(event) => edit(event.target.value)} aria-invalid={Boolean(message)}
            className="type-data h-14 w-full min-w-0 rounded-control border border-border-strong bg-surface-sunken pr-16 pl-3.5 text-xl font-medium placeholder:text-subtle [&::-webkit-inner-spin-button]:appearance-none" />
          <span className="pointer-events-none absolute right-3.5 text-sm text-subtle">{mode === "budget" ? "cr" : "shares"}</span>
        </div>
        {mode !== "shares" && (
          <div className="mt-2 grid grid-cols-4 gap-1.5">
            {(available === null ? [5, 10, 25, 50] : BALANCE_ALLOCATION_PRESETS).map((part) => {
              const value = available === null ? part : allocationBudget(available, part);
              return <button type="button" key={part} disabled={!value} aria-pressed={Number(amount) === value && value > 0}
                className="min-h-10 rounded-control border border-border text-sm font-medium text-muted hover:border-subtle hover:text-foreground disabled:opacity-50 aria-pressed:border-primary-border aria-pressed:bg-primary-subtle aria-pressed:text-primary-text"
                onClick={() => edit(shareInputValue(value))}>
                {available === null ? `${part} cr` : part === 100 ? "Max" : `${part}%`}
              </button>;
            })}
          </div>
        )}
        {available !== null && available > 0 && mode !== "shares" && (
          <input type="range" min={0} max={100} step={1} aria-label={selling ? "Percent of holding" : "Percent of balance"}
            className="mt-2 block h-7 w-full cursor-pointer accent-primary"
            value={Math.max(0, Math.min(100, Math.round((Number(amount) || 0) * 100 / available)))}
            onChange={(event) => edit(shareInputValue(allocationBudget(available, Number(event.target.value))))} />
        )}

        {!edited && !pending && state.message && (
          <p role="alert" className="mt-4 text-sm text-ember">{state.message} {state.status === "price_moved" && "Review the updated quote before submitting again."}</p>
        )}
        {message && <p className="mt-3 text-sm text-destructive" role="alert">{message}</p>}
        {filled && state.filled && (
          <div role="status" className="mt-4 border-t border-border pt-4 text-sm">
            <p className="flex items-center gap-2 font-semibold text-won"><Glyph name="check" />Trade filled</p>
            <p className="mt-1 text-muted">{state.filled.side === "buy" ? "Bought" : "Sold"} {tradeAmount(state.filled.shares)} shares for {tradeAmount(state.filled.credits)} cr at {formatPriceCents(state.filled.averagePrice)} on average.</p>
          </div>
        )}
        {quote && (
          <div className="mt-4 border-t border-border pt-4">
            <dl className="space-y-2 text-sm text-muted" aria-live="polite">
              <QuoteLine label="Average price" value={formatPriceCents(quote.averagePrice)} />
              <QuoteLine label="Shares" value={tradeAmount(quote.shares)} />
              <QuoteLine label={selling ? "You receive" : "You pay"} value={`${tradeAmount(quote.credits)} cr`} />
              {win && <QuoteLine label="Payout if it wins" value={`${tradeAmount(win.payout)} cr`} />}
            </dl>
            {win && <>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-1 text-sm font-medium">
                <span>Potential profit</span>
                <span className="type-data text-won">+{tradeAmount(win.profit)} cr ({formatReturn(win.returnRate)})</span>
              </div>
              <p className="mt-1 text-xs text-muted">If it loses, you lose {tradeAmount(quote.credits)} cr.</p>
              {quote.averagePrice >= LONG_ODDS_PRICE && <p className="mt-3 text-sm text-ember">At this price you risk most of the payout for very little upside.</p>}
            </>}
            {mode === "budget" && quote.shares === MAX_TRADE_SHARES && <p className="mt-2 text-xs text-muted">Limited to 100,000 shares per trade.</p>}
          </div>
        )}

        {balance === null ? (
          <Button as={Link} href={`/signin?next=${encodeURIComponent(nextPath)}`} className="mt-5 min-h-12 w-full">
            Sign in to trade<Glyph name="arrow" size={16} />
          </Button>
        ) : !selling && restriction === "threshold" ? (
          <p className="mt-4 text-sm text-muted">You can follow this market. You can’t buy either side of your own usage target.</p>
        ) : !selling && own !== null && own !== index ? (
          <p className="mt-4 text-sm text-muted">
            Racers can only back their own outcome.{" "}
            <button type="button" className="inline-link" onClick={() => select(own)}>Back {outcomes[own].label}</button>
          </p>
        ) : !canBuy && !selling ? (
          <p className="mt-4 text-sm text-muted">Only members can buy. <Link href={`/c/${communitySlug}#invite`} className="inline-link">How to join</Link></p>
        ) : (
          <Button type="submit" className="mt-5 min-h-12 w-full" disabled={disabled}>
            {pending ? "Placing trade…" : selling ? "Sell shares" : "Buy shares"}
          </Button>
        )}
        {!filled && (selling || canBuy) && <p className="mt-3 text-xs leading-relaxed text-subtle">
          {selling ? "The sale pauses if proceeds fall by more than 1%." :
            mode === "budget" ? "You’ll never spend more than your budget." : "You’ll never pay more than the displayed cost."} Play credits only.
        </p>}
      </fieldset>
    </form>
  );
}

function QuoteLine({ label, value }: { label: string; value: string }) {
  return <div className="flex flex-wrap justify-between gap-1"><dt>{label}</dt><dd className="type-data text-foreground">{value}</dd></div>;
}
