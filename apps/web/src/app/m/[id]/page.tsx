import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { currentBuilder } from "@/auth";
import { marketAudience } from "@/components/markets/market-card";
import { ResolutionPanel } from "@/components/markets/resolution-panel";
import { Avatar } from "@/components/ui/avatar";
import { Glyph } from "@/components/ui/glyph";
import { ShareLink } from "@/components/ui/share-link";
import { isMember } from "@/lib/community-queries";
import { formatCredits } from "@/lib/credits";
import { betsFor, marketById, positionsIn, PRICE_HISTORY_LIMIT, TRADE_PAGE_SIZE, type TradeRow } from "@/lib/market-queries";
import { displayStatus, formatClosesIn, formatPriceCents, formatResolvesAt, isTradable, marketRulesText } from "@/lib/markets";
import { priceSamples } from "@/lib/price-history";
import { participantLimit } from "@/lib/trade";
import { tradeAmount } from "@/lib/trade-allocation";
import { MarketBook } from "./market-book";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const loadMarket = cache((id: string) => UUID.test(id) ? marketById(id, PRICE_HISTORY_LIMIT) : null);

export async function generateMetadata({ params }: PageProps<"/m/[id]">): Promise<Metadata> {
  const market = await loadMarket((await params).id);
  if (!market) return { title: "Not found" };
  const title = market.question;
  const description = marketRulesText(market.params, market.resolvesAt);
  const path = `/m/${market.id}`;
  return {
    title, description,
    alternates: { canonical: path },
    robots: market.unlisted ? { index: false, follow: false } : undefined,
    openGraph: { type: "website", url: path, title, description },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function MarketPage({ params, searchParams }: PageProps<"/m/[id]">) {
  const { id } = await params;
  const [market, builder, query] = await Promise.all([loadMarket(id), currentBuilder(), searchParams]);
  if (!market) notFound();
  const now = new Date();
  const status = displayStatus(market.status, market.closesAt, now);
  const tradable = isTradable(market.status, market.closesAt, now) && market.opensAt <= now;
  const settled = status === "resolved" || status === "voided";
  const [holdings, bets, canBuy] = await Promise.all([
    builder && !settled ? positionsIn(market.id, builder.id) : [],
    builder ? betsFor(builder.id, { marketId: market.id, limit: 1, now }) : [],
    builder && market.scope === "community" && market.communityId ? isMember(market.communityId, builder.id) : true,
  ]);
  const restriction = !canBuy ? "membership" : builder ? participantLimit(market.params, builder.id) : null;
  const labels = new Map(market.outcomes.map((outcome) => [outcome.id, outcome.label]));
  const requested = market.outcomes.findIndex(({ id }) => id === query.outcome);
  const preferred = market.winningOutcomeId ?? holdings[0]?.outcomeId;
  const current = market.outcomes.findIndex(({ id }) => id === preferred);
  const own = restriction && typeof restriction === "object" ? restriction.onlyOutcome : 0;
  const initial = requested >= 0 ? requested : current >= 0 ? current : own;
  const rules = (
    <section className="panel p-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-semibold"><Glyph name="book" className="text-primary" />Market rules</h2>
      <p className="mt-3 text-sm wrap-anywhere text-muted">{marketRulesText(market.params, market.resolvesAt)}</p>
      <dl className="mt-4 space-y-2 border-t border-border pt-4 text-[.8rem]">
        {[
          ["Trading closes", formatResolvesAt(market.closesAt)],
          ["Settlement due", formatResolvesAt(market.resolvesAt)],
          ["Liquidity (b)", formatCredits(market.b)],
        ].map(([label, value]) => (
          <div className="flex flex-wrap justify-between gap-x-3" key={label}>
            <dt className="text-muted">{label}</dt><dd className="type-data">{value}</dd>
          </div>
        ))}
      </dl>
      <Link href="/docs/markets" className="mt-4 inline-flex items-center gap-1.5 text-sm text-primary-text hover:underline">Pricing and refunds<Glyph name="arrow" size={15} /></Link>
    </section>
  );
  return (
    <div className="shell page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/markets" className="eyebrow hover:underline"><Glyph name="back" size={16} />Markets</Link>
        <ShareLink path={`/m/${market.id}`} />
      </div>
      <header className="mt-5 mb-7">
        <h1 className="max-w-[35ch] text-[clamp(1.7rem,3.8vw,2.85rem)] leading-[1.13] font-semibold tracking-[-.045em] wrap-anywhere">{market.question}</h1>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted">
          <span className="inline-flex min-w-0 items-center gap-2">
            <Glyph name={market.communitySlug ? "users" : "globe"} size={16} className="shrink-0" />
            {market.communitySlug ? <Link className="truncate hover:text-primary-text" href={`/c/${market.communitySlug}`}>{marketAudience(market)}</Link> : marketAudience(market)}
          </span>
          <span className="inline-flex items-center gap-2"><Glyph name="clock" size={16} />
            {tradable ? formatClosesIn(market.closesAt, now) : status === "closed" ? "Settling" : status === "open" ? "Upcoming" : status}
          </span>
          <span>{market.traders} {market.traders === 1 ? "trader" : "traders"}</span>
          {!settled && <span>{formatCredits(market.creditsInPlay)} cr in play</span>}
        </div>
      </header>

      {!tradable && <div className="mb-6">
        <ResolutionPanel status={market.status} closesAt={market.closesAt} resolvesAt={market.resolvesAt}
          winnerLabel={market.winningOutcomeId ? labels.get(market.winningOutcomeId) ?? null : null}
          note={market.resolutionNote} holdUntil={market.holdUntil} bet={bets[0] ?? null} now={now} />
      </div>}
      <MarketBook key={`${market.id}/${query.outcome ?? ""}`} marketId={market.id} b={market.b} outcomes={market.outcomes}
        initial={initial} samples={priceSamples(market.outcomes, market.b, market.tape)} hasTrades={market.tape.length > 0}
        winner={market.winningOutcomeId} holdings={holdings} balance={builder?.creditBalance ?? null}
        viewerId={builder?.id ?? null} restriction={restriction} communitySlug={market.communitySlug} tradable={tradable} rules={rules}
        activity={<TradeTape trades={market.tape.slice(0, TRADE_PAGE_SIZE)} labels={labels} />} />
    </div>
  );
}

const stamp = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function TradeTape({ trades, labels }: { trades: TradeRow[]; labels: Map<string, string> }) {
  return (
    <section className="min-w-0">
      <h2 className="type-heading mb-4">Recent trades</h2>
      {!trades.length ? <p className="text-sm text-muted">Nobody has traded this market yet.</p> :
        <ol className="divide-y divide-border border-y border-border">
          {trades.map((trade) => (
            <li key={trade.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 text-sm">
              <Avatar handle={trade.handle} size={30} />
              <div className="min-w-0 flex-1">
                <p className="wrap-anywhere"><Link href={`/@${trade.handle}`} className="font-medium hover:text-primary-text">@{trade.handle}</Link>
                  <span className="text-muted">{trade.side === "buy" ? " bought " : " sold "}</span>{labels.get(trade.outcomeId)}
                </p>
                <time dateTime={trade.createdAt} className="text-xs text-subtle">{stamp.format(new Date(trade.createdAt))} UTC · {tradeAmount(trade.shares)} shares</time>
              </div>
              <div className="text-right">
                <p className="type-data">{tradeAmount(trade.credits)} cr</p>
                <p className="text-xs text-subtle">{formatPriceCents(trade.priceAfter)} after</p>
              </div>
            </li>
          ))}
        </ol>}
    </section>
  );
}
