import Link from "next/link";
import { Glyph } from "@/components/ui/glyph";
import { DAILY_SCORERS, DAILY_TOKEN_CAP, compareHref, formatTokens, type LeaguePeriod } from "@/lib/league";

export function LeaguePeriodSwitch({ period, left, right }: { period: LeaguePeriod; left?: string; right?: string }) {
  return (
    <nav aria-label="League period" className="segmented">
      {(["week", "month"] as const).map((value) => (
        <Link key={value} aria-current={value === period ? "page" : undefined} scroll={false}
          href={left && right ? compareHref(left, right, value) : value === "week" ? "/communities" : "/communities?period=month"}>
          This {value}
        </Link>
      ))}
    </nav>
  );
}

export function LeagueRules() {
  return (
    <details className="group mt-5 border-y border-border text-sm text-muted">
      <summary className="flex min-h-14 list-none items-center gap-2 font-medium text-foreground hover:text-primary-text [&::-webkit-details-marker]:hidden">
        <Glyph name="verified" size={18} className="text-primary" />How team scores work
        <Glyph name="down" size={16} className="ml-auto transition-transform group-open:rotate-180" />
      </summary>
      <div className="grid gap-5 pb-6 sm:grid-cols-3">
        <p>Each UTC day, your top {DAILY_SCORERS} builders contribute up to {formatTokens(DAILY_TOKEN_CAP)} tokens each. The league adds daily scores starting Monday or the first of the month.</p>
        <p>Only your earliest current public community scores your usage. Counting starts on the first full UTC day after you join. Unlisted communities stay out of the league.</p>
        <p>Only verified usage with qualifying receipts or a provider report counts. Identical receipt sets count once. <Link href="/docs/competition" className="inline-link">See a scoring example</Link></p>
      </div>
    </details>
  );
}
