import Link from "next/link";
import { Glyph } from "@/components/ui/glyph";
import { formatCredits } from "@/lib/credits";
import { formatClosesIn, formatProbability, formatResolvesAt } from "@/lib/markets";
import type { MarketSummary } from "@/lib/market-queries";

export function marketAudience(market: Pick<MarketSummary, "scope" | "communityName" | "country">) {
  if (market.scope === "global") return "Global";
  if (market.scope === "country") return market.country ?? "Country";
  return market.communityName ?? "Community";
}

export function MarketCard({ market, now, featured = false }: {
  market: MarketSummary; now: Date; featured?: boolean;
}) {
  const url = `/m/${market.id}`;
  const isOpen = market.status === "open" && market.closesAt > now;
  const book = market.outcomes.map((outcome, index) => ({ ...outcome, index }))
    .sort((a, b) => b.price - a.price);
  const visible = book.slice(0, featured ? 4 : 3);
  const remaining = book.length - visible.length;
  return (
    <article className="panel flex h-full min-w-0 flex-col px-4 py-4 transition-colors hover:border-border-strong sm:px-6 sm:py-5">
      <div className="mb-3 flex items-center justify-between gap-3 text-xs text-muted">
        <span className="flex min-w-0 items-center gap-1.5">
          <Glyph name={market.scope === "community" ? "users" : "globe"} size={15} className="shrink-0" />
          <span className="truncate">{marketAudience(market)}</span>
        </span>
        <span title={formatResolvesAt(market.closesAt)} className="flex shrink-0 items-center gap-1.5">
          <span className={`size-1.5 rounded-full ${isOpen ? "bg-won" : "bg-ember"}`} aria-hidden />
          {isOpen ? formatClosesIn(market.closesAt, now) : "Awaiting settlement"}
        </span>
      </div>
      <h3 className={`font-semibold leading-tight tracking-[-0.03em] wrap-anywhere ${featured ? "text-[1.4rem] sm:text-[1.65rem]" : "text-[1.18rem]"}`}>
        <Link href={url} className="hover:text-primary-text">{market.question}</Link>
      </h3>
      <ol className="mt-4 mb-4 space-y-1.5">
        {visible.map((outcome) => (
          <li key={outcome.id}>
            <Link href={isOpen ? `${url}?outcome=${outcome.id}#trade` : url}
              title={outcome.label}
              className="group relative flex min-h-11 items-center gap-3 overflow-hidden rounded-lg border border-border bg-surface-sunken px-3 text-sm transition-colors hover:border-current"
              style={{ color: `var(--series-${outcome.index})` }}>
              <span aria-hidden className="absolute inset-y-0 left-0 bg-current opacity-[.14] transition-opacity group-hover:opacity-25" style={{ width: `${outcome.price * 100}%` }} />
              <span className="relative flex min-w-0 grow items-center gap-2">
                <span aria-hidden className="size-2 shrink-0 rounded-[2px] bg-current" />
                <span className="truncate font-medium text-foreground">{outcome.label}</span>
              </span>
              <span className="type-data relative font-semibold">{formatProbability(outcome.price)}</span>
              <Glyph name="chevron" size={14} className="relative shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
            </Link>
          </li>
        ))}
      </ol>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border pt-3 text-[0.8rem] text-muted">
        <span>{formatCredits(market.creditsInPlay)} cr in play · {market.traders} {market.traders === 1 ? "trader" : "traders"}</span>
        <Link href={url} className="inline-flex items-center gap-1.5 py-1 font-medium text-foreground hover:text-primary-text">
          {remaining ? `+${remaining} more` : "View market"}<Glyph name="arrow" size={15} />
        </Link>
      </div>
    </article>
  );
}
