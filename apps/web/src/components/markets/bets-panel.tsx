import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Glyph } from "@/components/ui/glyph";
import { betLabel, betRecord } from "@/lib/bets";
import { formatCredits, formatDelta } from "@/lib/credits";
import type { BetRow } from "@/lib/market-queries";
import { formatClosesIn } from "@/lib/markets";

/** The settled record is public. Market names, holdings and individual results are owner-only. */
export function BetsPanel({ bets, isOwner, handle, limit = 30, moreHref, now = new Date() }: {
  bets: readonly BetRow[];
  isOwner: boolean;
  handle: string;
  limit?: number;
  moreHref?: string;
  now?: Date;
}) {
  const record = betRecord(bets);
  return (
    <section className="panel min-w-0 overflow-hidden">
      <div className="p-5 sm:p-6">
        <h2 className="type-heading flex items-center gap-2.5">
          <Glyph name="market" size={22} className="text-primary" />Market record
        </h2>
        {bets.length >= 200 && <p className="mt-2 text-sm text-subtle">Most recent 200 markets</p>}
        {record.settled ? (
          <dl className="mt-5 flex flex-wrap gap-x-7 gap-y-3">
            <div>
              <dt className="type-label">Won</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">
                {record.resolved ? <>{record.won}<span className="text-sm font-normal text-subtle"> / {record.resolved}</span></> : "—"}
              </dd>
            </div>
            <div>
              <dt className="type-label">Lost</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">{record.lost}</dd>
            </div>
            <div>
              <dt className="type-label">Net credits</dt>
              <dd className={`mt-1 text-xl font-semibold tabular-nums ${record.net > 0 ? "text-won" : ""}`}>{formatDelta(record.net)}</dd>
            </div>
          </dl>
        ) : (
          <p className="mt-3 text-sm wrap-anywhere text-muted">
            {isOwner ? bets.length ? "Your results appear here after settlement." : "Pick an outcome to start your market record."
              : `${handle} has no settled bets yet.`}
          </p>
        )}
      </div>
      {isOwner && bets.length > 0 && (
        <>
          <ol className="divide-y divide-border-faint border-t border-border">
            {bets.slice(0, limit).map((bet) => (
              <li key={bet.marketId}>
                <Link href={`/m/${bet.marketId}`} className="block px-5 py-4 hover:bg-surface-raised sm:px-6">
                  <p className="text-sm leading-snug font-medium wrap-anywhere">{bet.question}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Badge tone={bet.state === "won" ? "won" : "neutral"}>{betLabel(bet)}</Badge>
                    <BetLine bet={bet} now={now} />
                  </div>
                </Link>
              </li>
            ))}
          </ol>
          {moreHref && (
            <Link href={moreHref} className="flex min-h-12 items-center justify-center gap-2 border-t border-border text-sm font-medium text-primary-text hover:bg-primary-subtle">
              My positions<Glyph name="arrow" size={16} />
            </Link>
          )}
        </>
      )}
    </section>
  );
}

function BetLine({ bet, now }: { bet: BetRow; now: Date }) {
  const quiet = "min-w-0 text-[.8rem] wrap-anywhere text-muted tabular-nums";
  if (bet.net !== null) {
    return (
      <span className={quiet}>
        {formatCredits(bet.bought)} cr staked ·{" "}
        <span className={bet.net > 0 ? "text-won" : "text-foreground"}>{formatDelta(bet.net)} cr net</span>
      </span>
    );
  }
  const top = bet.holdings.reduce<BetRow["holdings"][number] | null>(
    (best, holding) => (!best || holding.shares > best.shares ? holding : best), null,
  );
  return (
    <span className={quiet}>
      {top ? `${formatCredits(top.shares)} cr if ${top.label} wins` : "Position sold"}
      {bet.state === "open" && ` · ${formatClosesIn(bet.closesAt, now)}`}
    </span>
  );
}
