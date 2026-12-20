import Link from "next/link";
import { Glyph } from "@/components/ui/glyph";
import { SectionHead } from "@/components/ui/page";
import { formatCredits } from "@/lib/credits";
import type { SettledMarket } from "@/lib/market-queries";
import { formatResolvesAt } from "@/lib/markets";

export function SettledList({ markets, preview = false }: { markets: readonly SettledMarket[]; preview?: boolean }) {
  return (
    <section className="min-w-0">
      <SectionHead title="Recently settled" icon="flag" href={preview ? "/markets?tab=settled" : undefined} action="Results" />
      {markets.length === 0 ? <p className="text-sm text-muted">The first market result will appear here.</p> : (
        <ol className="panel divide-y divide-border-faint overflow-hidden">
          {markets.map((market) => (
            <li key={market.id}>
              <Link href={`/m/${market.id}`} className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-4 hover:bg-surface-raised sm:px-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto]">
                <div>
                  <p className="font-medium tracking-tight wrap-anywhere group-hover:text-primary-text">{market.question}</p>
                  <p className="mt-1 text-[.8rem] wrap-anywhere text-subtle">{market.communityName ?? market.scope} · {formatResolvesAt(market.resolvesAt)}</p>
                </div>
                <div className="col-start-1 min-w-0 text-sm lg:col-start-2">
                  {market.status === "resolved" ? (
                    <p className="flex items-center gap-2 font-medium text-won"><Glyph name="trophy" size={16} className="shrink-0" />
                      <span className="wrap-anywhere">{market.winnerLabel ?? "Resolved"}</span></p>
                  ) : <p className="font-medium text-muted">Voided</p>}
                  <p className="mt-1 text-[.8rem] text-subtle">
                    {market.traders === 0 ? "No trades" : market.status === "voided" ? `${formatCredits(market.paidOut)} cr refunded`
                      : `${formatCredits(market.paidOut)} cr paid to ${market.paidBuilders} of ${market.traders} traders`}
                  </p>
                </div>
                <Glyph name="chevron" className="col-start-2 row-span-2 row-start-1 text-subtle lg:col-start-3 lg:row-span-1" />
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
