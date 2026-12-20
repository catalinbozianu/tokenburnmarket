import Link from "next/link";
import { DEFAULT_METRIC, METRIC_LABELS, METRICS, PERIOD_LABELS, PERIODS, type Metric, type Period } from "@/lib/leaderboard";
import type { Region } from "@/lib/regions";

export interface BoardQuery {
  period: Period;
  metric: Metric;
}

export function boardHref(path: string, query: BoardQuery): string {
  const params = new URLSearchParams();
  if (query.period !== "week") params.set("period", query.period);
  if (query.metric !== DEFAULT_METRIC) params.set("metric", query.metric);
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}

export function RegionTabs({ regions, active, query }: { regions: readonly Region[]; active: string; query: BoardQuery }) {
  return (
    <nav aria-label="Region" className="flex flex-wrap gap-x-5 border-b border-border sm:gap-x-6">
      {regions.map((region) => (
        <Link key={region.slug} className="nav-link min-h-12" aria-current={region.slug === active ? "page" : undefined}
          href={boardHref(region.slug === "world" ? "/leaderboard" : `/leaderboard/${region.slug}`, query)}>
          {region.name}
        </Link>
      ))}
    </nav>
  );
}

export function BoardSwitches({ path, query }: { path: string; query: BoardQuery }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5">
      <nav aria-label="Season" className="segmented max-sm:w-full max-[390px]:[&_a]:px-2 max-[390px]:[&_a]:text-xs">
        {PERIODS.map((period) => (
          <Link key={period} href={boardHref(path, { ...query, period })} scroll={false} aria-current={period === query.period ? "page" : undefined}>
            <span className="first-letter:uppercase">{PERIOD_LABELS[period]}</span>
          </Link>
        ))}
      </nav>
      <nav aria-label="Rank by" className="segmented max-sm:w-full max-[390px]:[&_a]:px-2 max-[390px]:[&_a]:text-xs">
        {METRICS.map((metric) => (
          <Link key={metric} href={boardHref(path, { ...query, metric })} scroll={false} aria-current={metric === query.metric ? "page" : undefined}>
            <span className="first-letter:uppercase">{METRIC_LABELS[metric]}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
