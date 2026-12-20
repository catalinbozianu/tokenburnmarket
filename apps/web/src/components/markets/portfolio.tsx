import Link from "next/link";
import { EmptyState } from "@/components/ui/page";
import { betLabel, betRecord } from "@/lib/bets";
import { formatCredits, formatDelta } from "@/lib/credits";
import { formatClosesIn, formatResolvesAt } from "@/lib/markets";
import type { BetRow } from "@/lib/market-queries";

export function Portfolio({ bets, now }: { bets: BetRow[]; now: Date }) {
  const active = bets.filter((bet) => bet.net === null && bet.holdings.length);
  const closed = bets.filter((bet) => bet.net !== null || !bet.holdings.length);
  const staked = active.reduce((sum, bet) => sum + bet.holdings.reduce((cost, item) => cost + item.costBasis, 0), 0);
  const record = betRecord(bets);
  if (!bets.length) {
    return <EmptyState icon="market" title="No positions yet">
      <Link href="/markets" className="inline-link">Pick an open market</Link> to preview your first trade.
    </EmptyState>;
  }
  return (
    <div>
      <dl className="panel mb-8 flex flex-wrap gap-x-10 gap-y-4 p-5 sm:gap-x-16 sm:px-7">
        {[
          ["At cost", `${formatCredits(staked)} cr`], ["Active markets", active.length],
          ["Wins", record.resolved ? `${record.won} / ${record.resolved}` : "—"], ["Settled net", `${formatDelta(record.net)} cr`],
        ].map(([label, amount]) => (
          <div key={label}><dt className="type-label">{label}</dt><dd className="type-heading mt-2">{amount}</dd></div>
        ))}
      </dl>
      {active.length > 0 && (
        <>
          <h2 className="type-heading mb-4">Your holdings</h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {active.map((bet) => (
              <article key={bet.marketId} className="panel min-w-0 p-5">
                <p className="mb-2 text-sm text-muted">{bet.state === "open" ? formatClosesIn(bet.closesAt, now) : `Settlement due ${formatResolvesAt(bet.resolvesAt)}`}</p>
                <Link href={`/m/${bet.marketId}`} className="text-lg font-semibold tracking-tight wrap-anywhere hover:text-primary-text">{bet.question}</Link>
                <ul className="mt-4 divide-y divide-border border-t border-border">
                  {bet.holdings.map((item) => (
                    <li key={item.outcomeId}>
                      <Link href={`/m/${bet.marketId}?outcome=${item.outcomeId}#trade`}
                        className="flex flex-wrap items-center justify-between gap-2 pt-3 pb-2 text-sm hover:text-primary-text">
                        <span className="font-medium wrap-anywhere">{item.label}</span>
                        <span className="type-data text-xs text-muted">{formatCredits(item.costBasis)} cr paid · {formatCredits(item.shares)} cr if it wins</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </>
      )}
      {closed.length > 0 && (
        <>
          <h2 className="type-heading mt-8 mb-4">Trade history</h2>
          <ol className="panel divide-y divide-border-faint overflow-hidden">
            {closed.map((bet) => (
              <li key={bet.marketId}>
                <Link href={`/m/${bet.marketId}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-surface-raised">
                  <span className="min-w-0 text-sm font-medium wrap-anywhere">{bet.question}</span>
                  <span className="type-data text-sm">
                    {bet.net === null ? "Sold out" : <>{betLabel(bet)} · <span className={bet.net > 0 ? "text-won" : ""}>{formatDelta(bet.net)} cr</span></>}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </>
      )}
      {bets.length >= 200 && <p className="mt-4 text-sm text-subtle">Figures cover the most recent 200 markets.</p>}
    </div>
  );
}
