import Link from "next/link";
import { currentBuilder } from "@/auth";
import { Glyph } from "@/components/ui/glyph";
import { ShareLink } from "@/components/ui/share-link";
import { BoardSwitches, RegionTabs, type BoardQuery } from "./board-controls";
import { BoardTable, formatBoardTotal } from "./board-table";
import { CountryPicker } from "./region-picker";
import { PERIOD_LABELS } from "@/lib/leaderboard";
import { cachedBoard, scopeForRegion } from "@/lib/leaderboard-queries";
import { regionTabs, type Region } from "@/lib/regions";

const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export async function RegionBoard({ region, query }: { region: Region; query: BoardQuery }) {
  const [viewer, board] = await Promise.all([
    currentBuilder(),
    cachedBoard({ scope: scopeForRegion(region), period: query.period, metric: query.metric }),
  ]);
  const path = region.slug === "world" ? "/leaderboard" : `/leaderboard/${region.slug}`;
  const season = PERIOD_LABELS[query.period];
  const regions = regionTabs(viewer?.country);
  if (!regions.some((item) => item.slug === region.slug)) regions.push(region);

  return (
    <div className="shell page">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="eyebrow mb-3"><Glyph name="globe" />Builder rankings</p>
          <h1 className="type-title">{region.name} leaderboard</h1>
          <p className="mt-3 text-sm text-muted">
            {board.range.start ? date.formatRange(new Date(board.range.start), new Date(board.range.end)) : "All recorded days"} UTC
          </p>
        </div>
        <div className="flex max-w-full flex-wrap gap-2">
          <CountryPicker query={query} active={region.slug} />
          <ShareLink />
        </div>
      </header>
      <div className="mt-7 mb-5">
        <RegionTabs regions={regions} active={region.slug} query={query} />
        <div className="mt-5"><BoardSwitches path={path} query={query} /></div>
      </div>
      <BoardTable rows={board.rows} metric={query.metric} label={`${region.name} · ${season}`}
        caption={`${formatBoardTotal(board.total, query.metric)} ${season}`} showRankChange={query.period !== "all"} />
      <div className="mt-6 flex flex-wrap items-start justify-between gap-4 text-sm text-muted">
        <p className="max-w-[65ch]">Checked shows how much of each builder’s usage cost passed evidence checks. Historical reports may include unverified activity. Quarantined usage is excluded. <Link href="/docs/verification" className="text-foreground underline">How checks work</Link></p>
        <Link href="/communities" className="inline-flex items-center gap-2 text-primary-text hover:underline"><Glyph name="trophy" />Community league</Link>
      </div>
    </div>
  );
}
