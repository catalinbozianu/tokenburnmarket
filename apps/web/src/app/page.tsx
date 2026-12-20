import Link from "next/link";
import { Burn } from "@/components/brand/burn";
import { Glyph } from "@/components/ui/glyph";
import { EmptyState, SectionHead } from "@/components/ui/page";
import { MarketCard } from "@/components/markets/market-card";
import { Standings } from "@/components/league/standings";
import { hasScoredUsage } from "@/lib/usage-queries";
import { auth } from "@/auth";
import { membershipsFor } from "@/lib/community-queries";
import { compareHref } from "@/lib/league";
import { publicLeague } from "@/lib/league-queries";
import { Button } from "@/components/ui/button";
import { ModelBurnChart } from "@/components/landing/model-burn-chart";
import { RegionBoards, type RegionBoardPreview } from "@/components/landing/region-boards";
import { StatsStrip } from "@/components/landing/stats-strip";
import { Steps } from "@/components/landing/steps";
import { modelBurnChartData, statCells } from "@/lib/landing";
import { PERIOD_LABELS } from "@/lib/leaderboard";
import { BOARD_PREVIEW_LIMIT, cachedBoard, scopeForRegion } from "@/lib/leaderboard-queries";
import {
  MODEL_BURN_SEASON,
  cachedGlobalModelBurnDays,
  cachedSiteStats,
  featuredOpenMarket,
} from "@/lib/market-queries";
import { regionBySlug } from "@/lib/regions";

/*
  The landing preview shows the world, three busy continents and Romania. The
  full set of Regions lives at /leaderboard; five tabs is as much as a landing
  section can carry without becoming the leaderboard page.
*/
const PREVIEW_REGIONS = ["world", "europe", "north-america", "asia", "ro"];

async function previewBoards(): Promise<RegionBoardPreview[]> {
  const regions = PREVIEW_REGIONS.map((slug) => regionBySlug(slug)).filter(
    (region) => region !== null,
  );

  return Promise.all(
    regions.map(async (region) => {
      const board = await cachedBoard({
        scope: scopeForRegion(region),
        period: "week",
        metric: "tokens",
        limit: BOARD_PREVIEW_LIMIT,
        // Eight rows is too shallow for a rank change to mean anything.
        comparePrevious: false,
      });
      return {
        slug: region.slug,
        name: region.name,
        rows: board.rows,
        total: board.total,
      };
    }),
  );
}

export default async function Home() {
  // Resolve the request before starting live queries. A static build has no viewer.
  const session = await auth();
  const now = new Date();
  const [boards, stats, modelBurnDays, league, featured, mine, hasUsage] = await Promise.all([
    previewBoards(),
    cachedSiteStats(),
    cachedGlobalModelBurnDays(now),
    publicLeague("week", now),
    featuredOpenMarket(now),
    membershipsFor(session?.user?.id),
    session?.user?.id ? hasScoredUsage(session.user.id) : false,
  ]);
  const weekTokens = boards.find((board) => board.slug === "world")?.total ?? 0;
  const team = mine.find((entry) => entry.visibility === "public");
  const rival = league.teams.find((entry) => entry.slug !== team?.slug);
  const today = now.toISOString().slice(0, 10);
  const modelBurn = modelBurnChartData(modelBurnDays, today, PERIOD_LABELS[MODEL_BURN_SEASON]);

  return (
    <div className="shell pb-20">
      <section className="relative isolate grid grid-cols-[1fr_auto] items-center gap-y-5 overflow-clip pt-8 pb-9 md:grid-cols-[.95fr_1.05fr] md:gap-y-0 md:py-10 lg:py-12">
        <div className="rise relative z-10 md:col-start-1 md:row-start-1 md:self-end">
          <div className="eyebrow mb-5 max-md:sr-only">
            <span className="flex items-end gap-[3px]" aria-hidden><span className="h-2 w-1 bg-primary/60" /><span className="h-3 w-1 bg-primary/80" /><span className="h-4 w-1 bg-primary" /></span>
            AI coding leaderboard
          </div>
          <h1 className="text-[min(8.35vw,4.75rem)] leading-[.96] font-[650] tracking-[-.065em] md:text-[clamp(3rem,6.7vw,5.75rem)]">
            Who burns <span className="block">the most</span>{" "}
            <span className="block font-display text-[1.11em] leading-[.98] font-normal tracking-[-.055em] text-primary">tokens?</span>
          </h1>
        </div>
        <div aria-hidden className="relative -z-10 col-start-2 row-start-1 mr-1 w-[43vw] max-w-72 md:row-span-2 md:mr-0 md:w-full md:max-w-none">
          <div className="dot-field absolute -inset-x-10 inset-y-0 -z-10 opacity-60 [mask-image:radial-gradient(ellipse,#000_28%,transparent_73%)]" />
          <div className="scale-[1.10] md:scale-[1.065]"><Burn /></div>
        </div>
        <div className="rise relative z-10 col-span-2 md:col-span-1 md:col-start-1 md:row-start-2 md:self-start" style={{ "--i": 1 } as React.CSSProperties}>
          <p className="max-w-[42ch] text-base leading-[1.55] text-muted md:mt-5 md:text-[1.08rem] lg:text-[1.15rem]">
            Track your AI coding tokens. Race other builders, take your team to the top and predict who wins next.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-2.5 lg:mt-7">
            {hasUsage && team && rival ? (
              <Button as={Link} href={compareHref(team.slug, rival.slug)} className="min-h-12 max-[440px]:w-full lg:px-5 lg:text-[.94rem]">
                <Glyph name="versus" />Compare my team
              </Button>
            ) : (
              <Button as={Link} href="/docs/setup" className="min-h-12 max-[440px]:w-full lg:px-5 lg:text-[.94rem]">
                <Glyph name="terminal" />Get the setup prompt
              </Button>
            )}
            <Button as={Link} href="/leaderboard" variant="secondary" className="min-h-12 max-[440px]:w-full lg:px-5 lg:text-[.94rem]">
              View leaderboard<Glyph name="arrow" size={17} />
            </Button>
          </div>
        </div>
      </section>
      <section aria-label="Site totals">
        <StatsStrip cells={statCells({ ...stats, weekTokens })} />
      </section>
      <div className="mt-8 grid gap-8 md:mt-10 lg:grid-cols-[1.12fr_1fr]">
        <section className="flex min-w-0 flex-col">
          <SectionHead title="Community league" icon="trophy" action="Standings" href="/communities" />
          <Standings teams={league.teams} compact scoringTeam={team?.slug} />
        </section>
        <section className="flex min-w-0 flex-col">
          <SectionHead title="Featured market" icon="market" action="All markets" href="/markets" />
          {featured ? <MarketCard market={featured} now={now} featured /> : (
            <EmptyState icon="market" title="No open markets">
              <Link href="/markets" className="inline-link">See the latest results</Link> or open a market with your community.
            </EmptyState>
          )}
        </section>
      </div>
      <section className="mt-14">
        <SectionHead title="Top builders this week" icon="flame" action="Full leaderboard" href="/leaderboard" />
        <RegionBoards boards={boards} metric="tokens" season={PERIOD_LABELS.week} />
      </section>
      <div className="mt-14">
        <ModelBurnChart data={modelBurn} />
      </div>
      <section className="mt-16 border-t border-border pt-10">
        <SectionHead icon="terminal" title="How to play" href="/docs" action="Read the docs" />
        <Steps />
      </section>
      <p className="mt-10 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
        <Glyph name="verified" size={17} className="text-primary" />
        Local receipts help flag duplicates. They can still be altered.
        <Link className="text-foreground underline decoration-border-strong hover:text-primary-text" href="/docs/verification">How checks work</Link>
      </p>
    </div>
  );
}
