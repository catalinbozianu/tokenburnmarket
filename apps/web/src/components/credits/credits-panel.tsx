import Link from "next/link";
import { Glyph } from "@/components/ui/glyph";
import {
  creditEntryDay,
  creditEntryMarketId,
  creditReasonLabel,
  formatCredits,
  formatDelta,
} from "@/lib/credits";
import type { CreditEntry } from "@/lib/credit-queries";

const stamp = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" });

export function CreditsPanel({ balance, entries }: { balance: number; entries: readonly CreditEntry[] }) {
  return (
    <section id="credits" className="panel min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-6">
        <div>
          <h2 className="type-heading flex items-center gap-2.5 capitalize"><Glyph name="credits" size={22} className="text-primary" />credits</h2>
          <p className="mt-2 max-w-[65ch] text-sm text-muted">
            Eligible usage earns play credits after each UTC day. Each winning share pays one credit.{" "}
            <Link href="/docs/credits" className="font-medium text-primary-text hover:underline">How credits work</Link>
          </p>
        </div>
        <div>
          <p className="type-label">Balance</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight wrap-anywhere text-primary-text tabular-nums">
            {formatCredits(balance)} cr
          </p>
        </div>
      </div>
      {entries.length === 0 ? (
        <p className="border-t border-border p-4 text-sm text-muted sm:px-6">Your credit history will appear here.</p>
      ) : (
        <>
          <div className="type-label hidden grid-cols-[1fr_1.7fr_7rem] gap-3 border-y border-border bg-surface-sunken px-6 py-3 sm:grid" aria-hidden>
            <span>When · UTC</span><span>Reason</span><span className="text-right">Change</span>
          </div>
          <ol className="divide-y divide-border-faint max-sm:border-t max-sm:border-border" aria-label="Recent credit history">
            {entries.map((entry) => {
              const day = creditEntryDay(entry.reason, entry.refId);
              const marketId = entry.tradeMarketId ?? creditEntryMarketId(entry.reason, entry.refId);
              const reason = creditReasonLabel(entry.reason);
              return (
                <li key={entry.id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-3 text-sm sm:grid-cols-[1fr_1.7fr_7rem] sm:px-6">
                  <time dateTime={entry.createdAt.toISOString()} className="text-xs text-muted tabular-nums max-sm:row-start-2 sm:text-sm">
                    {stamp.format(entry.createdAt)}<span className="sm:sr-only"> UTC</span>
                  </time>
                  <p className="min-w-0 first-letter:uppercase">
                    {marketId ? (
                      <Link href={`/m/${marketId}`} className="font-medium underline decoration-border-strong hover:text-primary-text">{reason}</Link>
                    ) : reason}
                    {day && <span className="ml-2 text-subtle tabular-nums">{day}</span>}
                  </p>
                  <span className={`type-data text-right text-[.85rem] max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1 ${entry.delta > 0 ? "text-won" : ""}`}>
                    {formatDelta(entry.delta)}
                  </span>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
}
