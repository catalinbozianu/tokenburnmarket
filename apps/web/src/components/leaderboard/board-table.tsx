import Link from "next/link";
import { Rank } from "@/components/ui/rank";
import { Avatar } from "@/components/ui/avatar";
import { Glyph } from "@/components/ui/glyph";
import { METRIC_LABELS, METRICS, metricValue, verifiedPercent, type BoardRow, type Metric } from "@/lib/leaderboard";
import { formatTokens } from "@/lib/league";

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const credits = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2, signDisplay: "exceptZero" });

export function formatMetric(value: number, metric: Metric): string {
  if (metric === "cost") return value > 0 && value < 0.01 ? "<$0.01" : dollars.format(value);
  if (metric === "tokens") return formatTokens(value);
  if (Math.abs(value) < .01 && value !== 0) return (value < 0 ? "−" : "+") + "<0.01";
  return credits.format(value);
}

export function formatBoardTotal(value: number, metric: Metric): string {
  const total = formatMetric(value, metric);
  return metric === "cost" ? total : `${total} ${METRIC_LABELS[metric]}`;
}

function Movement({ value }: { value: number | null }) {
  if (value === null) return <span className="text-xs text-subtle">New</span>;
  if (value === 0) return <span aria-label="No change" className="text-subtle">–</span>;
  return <span className={value > 0 ? "text-won" : "text-ember"}>{value > 0 ? "+" : ""}{value}</span>;
}

export interface BoardTableProps {
  rows: readonly BoardRow[]; metric: Metric; label: string;
  caption?: string; empty?: string; showRankChange?: boolean; id?: string;
}

export function BoardTable({ rows, metric, label, caption, empty = "No burn here yet.", showRankChange = true, id }: BoardTableProps) {
  const max = rows[0]?.value ?? 0;
  return (
    <div id={id} className="panel overflow-hidden">
      <table className="w-full table-fixed text-left text-sm">
        <caption className="sr-only">{label}, by {METRIC_LABELS[metric]}</caption>
        <thead className="type-label bg-surface-sunken text-[.66rem]">
          <tr className="border-b border-border [&>th]:h-11 [&>th]:font-medium">
            <th scope="col" className="w-10 text-center sm:w-16">#</th>
            <th scope="col">Builder</th>
            <th scope="col" className="hidden w-24 text-right lg:table-cell">Checked</th>
            {METRICS.map((key) => (
              <th scope="col" key={key} aria-sort={key === metric ? "descending" : undefined}
                className={`w-[7.1rem] pr-3 text-right sm:w-[8.5rem] sm:pr-5 md:w-[15%] ${key === metric ? "text-primary-text" : "hidden md:table-cell"}`}>
                <span className="inline-flex items-center gap-1">{METRIC_LABELS[key]}{key === metric && <Glyph name="down" size={13} />}</span>
              </th>
            ))}
            {showRankChange && <th scope="col" className="hidden w-[5.5rem] pr-5 text-right sm:table-cell">Change</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-border-faint">
          {rows.map((row) => {
            const checked = row.totalTokens || row.costUsd ? `${verifiedPercent(row) ?? 100}%` : null;
            return (
              <tr key={row.builderId} className="transition-colors hover:bg-surface-raised focus-within:bg-surface-raised">
                <td className="py-3 text-center"><Rank rank={row.rank} /></td>
                <th scope="row" className="pr-1 text-left font-medium">
                  <Link href={`/@${row.handle}`} className="flex min-h-[3.75rem] items-center gap-2 hover:text-primary-text sm:gap-3">
                    <Avatar handle={row.handle} url={row.avatarUrl} size={32} />
                    <span className="min-w-0">
                      <span className="block truncate" title={row.handle}>{row.handle}</span>
                      {checked && <span className="block text-[.68rem] font-normal text-subtle lg:hidden">{checked} checked</span>}
                    </span>
                  </Link>
                </th>
                <td className="type-data hidden text-right text-xs text-muted lg:table-cell">
                  <span className="inline-flex items-center gap-1.5">
                    {checked === "100%" && <Glyph name="verified" size={14} className="text-won" />}
                    {checked ?? "–"}
                  </span>
                </td>
                {METRICS.map((key) => {
                  const value = metricValue(row, key);
                  return (
                    <td key={key} className={`type-data pr-3 text-right text-[.82rem] sm:pr-5 sm:text-sm ${key === metric ? "font-medium text-foreground" : "hidden text-muted md:table-cell"}`}>
                      <span title={value.toLocaleString("en-US", { maximumFractionDigits: 6 })}
                        className={`relative inline-flex max-w-full items-center justify-end py-1.5 ${key === metric ? "w-full" : ""}`}>
                        {key === metric && value > 0 && max > 0 && <span aria-hidden className="absolute right-0 bottom-0 h-0.5 rounded-full bg-primary/65" style={{ width: `${value / max * 100}%` }} />}
                        <span className="truncate">{formatMetric(value, key)}</span>
                      </span>
                    </td>
                  );
                })}
                {showRankChange && <td className="type-data hidden pr-5 text-right text-[.8rem] sm:table-cell"><Movement value={row.rankChange} /></td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      {!rows.length ? (
        <div className="px-5 py-10 text-center text-sm text-muted">
          {empty} <Link href="/docs/setup" className="inline-link">Connect a computer</Link>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3.5 text-xs text-subtle sm:px-6">
          <span>{rows.length} {rows.length === 1 ? "builder" : "builders"} shown{showRankChange ? " · Change from the previous period" : ""}</span>
          {caption && <span className="type-data text-muted">{caption}</span>}
        </div>
      )}
    </div>
  );
}
