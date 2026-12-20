import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Glyph } from "@/components/ui/glyph";
import { SectionHead } from "@/components/ui/page";
import { CostSparkline } from "@/components/usage/cost-sparkline";
import {
  USAGE_WINDOW_DAYS,
  tokensIn,
  type UsageGroup,
  type UsageHistory,
  type UsageSummary,
  type UsageWindowDays,
} from "@/lib/usage";

const money = (usd: number) => usd.toLocaleString("en-US", {
  style: "currency", currency: "USD", maximumFractionDigits: usd > 0 && usd < 0.01 ? 4 : 2,
});
const tokens = (count: number) => count.toLocaleString("en-US");
const monthFormat = new Intl.DateTimeFormat("en", { month: "short", year: "numeric", timeZone: "UTC" });
const dayFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

function UsageHistorySection({ history }: { history: UsageHistory }) {
  if (!history.firstDay) return null;
  const months = history.months.slice(-12);
  const peak = Math.max(...months.map((month) => month.costUsd), 0);
  return (
    <section className="panel min-w-0 p-4 sm:p-6">
      <SectionHead title="All-time usage" icon="clock" />
      <p className="text-sm text-muted">Since {dayFormat.format(new Date(history.firstDay))}</p>
      <dl className="mt-4 flex flex-wrap gap-x-10 gap-y-4">
        <Metric label="Counted cost" value={money(history.totalCostUsd)} />
        <Metric label="Tokens" value={tokens(history.totalTokens)} />
        <Metric label="Active days" value={tokens(history.activeDays)} />
      </dl>
      <h3 className="mt-6 border-t border-border pt-5 text-sm font-medium">Monthly cost</h3>
      <ol className="mt-3 space-y-3">
        {months.map((month) => (
          <li key={month.month} className="type-data grid grid-cols-[auto_1fr_auto] items-center gap-3 text-xs sm:text-sm">
            <span className="text-muted">{monthFormat.format(new Date(`${month.month}-01`))}</span>
            <span className="h-1.5 rounded-xs bg-surface-raised" aria-hidden>
              <span className="block h-full rounded-xs bg-cyber" style={{ width: `${peak ? month.costUsd / peak * 100 : 0}%` }} />
            </span>
            <span className="min-w-16 text-right">{money(month.costUsd)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="type-label">{label}</dt>
      <dd className="mt-1 text-[1.3rem] leading-tight font-semibold tracking-tight wrap-anywhere tabular-nums sm:text-[1.5rem]">{value}</dd>
    </div>
  );
}

function Totals({ rows, byModel = false }: { rows: UsageGroup[]; byModel?: boolean }) {
  const active = rows.filter((row) => row.costUsd > 0 || row.tokens > 0);
  if (!active.length) return null;
  const total = active.reduce((sum, row) => sum + row.costUsd, 0);
  return (
    <section className="panel min-w-0 overflow-hidden">
      <h3 className="flex items-center gap-2.5 px-4 py-4 text-lg font-semibold tracking-tight sm:px-6">
        <Glyph name={byModel ? "chip" : "terminal"} size={19} className="text-primary" />
        {byModel ? "By model" : "By agent"}
      </h3>
      <div aria-hidden className="type-label hidden grid-cols-[1fr_21%_26%_6.25rem] gap-3 border-t border-border bg-surface-sunken px-6 py-3 text-right sm:grid">
        <span className="text-left">{byModel ? "Model" : "Agent"}</span><span>Cost</span><span>Tokens</span><span>Checks</span>
      </div>
      <ul className="divide-y divide-border-faint border-t border-border">
        {active.map((row) => (
          <li key={`${row.provider} ${row.model}`}
            className="grid min-w-0 grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 px-4 py-3 text-sm sm:grid-cols-[1fr_21%_26%_6.25rem] sm:px-6">
            <div className="min-w-0">
              <p className="font-medium wrap-anywhere">{row.model || row.provider}</p>
              {row.model && <p className="mt-0.5 text-xs wrap-anywhere text-subtle">{row.provider}</p>}
              {total > 0 && (
                <div className="mt-1.5 h-1 max-w-36 rounded-xs bg-surface-raised" aria-hidden>
                  <div className="h-full rounded-xs bg-primary" style={{ width: `${row.costUsd / total * 100}%` }} />
                </div>
              )}
            </div>
            <p className="type-data min-w-0 text-[.8rem] wrap-anywhere sm:text-right">
              <span className="sr-only">Counted cost </span>{money(row.costUsd)}
            </p>
            <p className="type-data min-w-0 text-right text-[.8rem] wrap-anywhere text-muted">
              {tokens(row.tokens)}<span className="sm:sr-only"> tokens</span>
            </p>
            <div className="col-start-2 row-start-1 text-right sm:col-start-4">
              <Badge tone={row.trustLevel}>{row.trustLevel === "verified" ? "Checked" : "Reported"}</Badge>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

type SourceTotal = { source: "provider" | "runtime" | "legacy"; tokens: number; costUsd: number };

const sourceNames = {
  provider: "Provider report",
  runtime: "T3 runtime",
  legacy: "Earlier history",
};

function MeasurementSources({ summary }: { summary: UsageSummary & { byMeasurement?: SourceTotal[] } }) {
  // Before the measurement migration all accepted totals use the historical rules.
  const breakdown: SourceTotal[] = summary.byMeasurement ?? [
    { source: "legacy", tokens: summary.totalTokens, costUsd: summary.totalCostUsd },
  ];
  const rows = breakdown.filter((group) => group.tokens > 0 || group.costUsd > 0);
  if (!rows.length) return null;
  return (
    <section className="panel p-4 sm:p-6">
      <SectionHead title="Evidence sources" icon="verified" action="Scoring rules" href="/docs/verification" />
      <dl className="divide-y divide-border">
        {rows.map((row) => (
          <div className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm" key={row.source}>
            <dt className="font-medium">{sourceNames[row.source]}</dt>
            <dd className="type-data text-[.8rem] text-muted">{tokens(row.tokens)} tokens · {money(row.costUsd)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-subtle">Only provider reports confirm usage independently. T3 turn counters and older receipts come from local files.</p>
    </section>
  );
}

export function UsagePanel({ summary, history, windowDays, isOwner, profilePath }: {
  summary: UsageSummary;
  history: UsageHistory;
  windowDays: UsageWindowDays;
  isOwner: boolean;
  profilePath: string;
}) {
  const active = summary.days.filter((point) => point.costUsd > 0 || point.tokens > 0);
  return (
    <div className="min-w-0 space-y-6">
      <section className="panel min-w-0 p-4 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="type-heading flex items-center gap-2.5"><Glyph name="flame" size={22} className="text-primary" />Agent usage</h2>
          <nav aria-label="Usage period" className="segmented">
            {USAGE_WINDOW_DAYS.map((days) => (
              <Link key={days} href={days === 30 ? profilePath : `${profilePath}?days=${days}`}
                aria-current={windowDays === days ? "page" : undefined} scroll={false}>
                {days} days
              </Link>
            ))}
          </nav>
        </div>
        {active.length ? (
          <>
            <dl className="mb-4 flex flex-wrap gap-x-10 gap-y-4 border-b border-border pb-5">
              <Metric label="Counted cost" value={money(summary.totalCostUsd)} />
              <Metric label="Tokens" value={tokens(summary.totalTokens)} />
              <Metric label="Active days" value={`${active.length} / ${windowDays}`} />
            </dl>
            <CostSparkline key={windowDays} points={summary.days} />
          </>
        ) : (
          <div className="border-t border-border pt-5 text-sm text-muted">
            <p>{history.firstDay ? `No usage counted in the last ${windowDays} days.` : "No usage counted yet."}</p>
            {isOwner && <Link href="/settings#devices" className="mt-3 inline-flex min-h-10 items-center gap-2 font-medium text-primary-text hover:underline">
              Check device sync<Glyph name="arrow" size={16} />
            </Link>}
          </div>
        )}
      </section>

      {active.length > 0 && (
        <>
          <MeasurementSources summary={summary} />
          <Totals rows={summary.byProvider} />
          <Totals rows={summary.byModel} byModel />
          <p className="text-sm text-muted">
            Tokens include input, cache reads and writes, output and reasoning. Earlier checked totals used signed local receipts.
            Machine owners can edit local records. Reported totals lack matching receipts.{" "}
            <Link href="/docs/verification" className="inline-link">How usage is checked</Link>
          </p>
        </>
      )}

      {isOwner && summary.quarantined.length > 0 && (
        <section className="panel min-w-0 p-4 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="type-heading">Excluded usage</h2>
            <Badge tone="quarantined">Private</Badge>
          </div>
          <p className="mt-3 text-sm text-muted">These rows are excluded from public totals, credits and competition.</p>
          <ul className="mt-4 divide-y divide-border-faint border-t border-border">
            {summary.quarantined.map((row, i) => (
              <li key={`${row.day}-${row.provider}-${row.model}-${i}`} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium wrap-anywhere">{row.model}</p>
                  <p className="mt-1 text-xs wrap-anywhere text-subtle">{row.provider} · {row.day}</p>
                </div>
                <span className="type-data text-[.8rem] text-muted">{money(row.costUsd)} · {tokens(tokensIn(row))} tokens</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <UsageHistorySection history={history} />
    </div>
  );
}
