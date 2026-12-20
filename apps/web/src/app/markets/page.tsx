import type { Metadata } from "next";
import Link from "next/link";
import { currentBuilder } from "@/auth";
import { HowToPlay } from "@/components/markets/how-to-play";
import { MarketList } from "@/components/markets/market-list";
import { Portfolio } from "@/components/markets/portfolio";
import { SettledList } from "@/components/markets/settled-list";
import { Button } from "@/components/ui/button";
import { Glyph } from "@/components/ui/glyph";
import { EmptyState, TextLink } from "@/components/ui/page";
import { formatCredits } from "@/lib/credits";
import { betsFor, marketDirectory, recentlySettledFor } from "@/lib/market-queries";
import { isTradable } from "@/lib/markets";

export const metadata: Metadata = {
  title: "Prediction markets",
  description: "Use play credits to back builders and models, compare odds, and track your positions.",
  alternates: { canonical: "/markets" },
};

export default async function MarketsPage({ searchParams }: PageProps<"/markets">) {
  const [builder, params] = await Promise.all([currentBuilder(), searchParams]);
  const tab = ["settling", "settled", "mine"].find((value) => params.tab === value) ?? "open";
  const viewer = builder?.id ?? null;
  const country = builder?.country ?? null;
  const [directory, settled, bets] = await Promise.all([
    marketDirectory(viewer, country),
    tab === "settled" || tab === "open" ? recentlySettledFor(viewer, country, tab === "settled" ? 50 : 4) : [],
    builder ? betsFor(builder.id, { limit: 200 }) : [],
  ]);
  const now = new Date();
  const open = directory.filter((market) => isTradable(market.status, market.closesAt, now));
  const settling = directory.filter((market) => !isTradable(market.status, market.closesAt, now));
  const visible = tab === "settling" ? settling : open;
  const mine = bets.filter((bet) => bet.net === null && bet.holdings.length).length;
  const tabs = [
    { id: "open", label: "Open", count: open.length },
    { id: "settling", label: "Settling", count: settling.length },
    { id: "settled", label: "Settled" },
    { id: "mine", label: "My positions", count: builder ? mine : undefined },
  ];
  return (
    <div className="shell page">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="eyebrow mb-3"><Glyph name="market" />Play credits</p>
          <h1 className="type-title">Prediction markets</h1>
          <p className="page-intro">Back a builder or a model. Each winning share pays one credit. You can sell before trading closes.</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {builder && <Link href="/settings" className="flex items-center gap-2 text-sm hover:text-primary-text">
            <Glyph name="credits" className="text-primary" /><span className="type-data">{formatCredits(builder.creditBalance)} cr</span>
          </Link>}
          <Button as={Link} href={builder ? "/markets/new" : "/signin?next=/markets/new"}>
            <Glyph name="plus" />Open a market
          </Button>
        </div>
      </header>
      <nav aria-label="Market status" className="mt-8 mb-5 flex flex-wrap gap-x-5 gap-y-1 border-b border-border sm:gap-8">
        {tabs.map(({ id, label, count }) => (
          <Link key={id} href={id === "open" ? "/markets" : `/markets?tab=${id}`} scroll={false} aria-current={tab === id ? "page" : undefined}
            className="nav-link min-h-12 gap-2 pb-1 max-sm:text-sm">
            {label}
            {count !== undefined && <span className={`type-data text-xs ${tab === id ? "text-primary-text" : "text-subtle"}`}>{count}</span>}
          </Link>
        ))}
      </nav>
      {tab === "mine" ? (
        builder ? <Portfolio bets={bets} now={now} /> :
          <EmptyState icon="credits" title="Track your positions">
            <TextLink href="/signin?next=%2Fmarkets%3Ftab%3Dmine">Sign in to see your trades</TextLink>
          </EmptyState>
      ) : tab === "settled" ? <SettledList markets={settled} /> :
        visible.length ? <MarketList key={tab} markets={visible} now={now} settling={tab === "settling"} /> : (
          <EmptyState icon="market" title={tab === "settling" ? "No markets awaiting settlement" : "No open markets right now"}>
            {tab === "settling" ? <TextLink href="/markets">Browse open markets</TextLink> :
              <>Invite another builder and <Link href="/markets/new" className="inline-link">open a community market</Link>.</>}
          </EmptyState>
        )}
      {tab === "open" && <>
        <div className="my-9"><HowToPlay open={!bets.some((bet) => bet.net !== null)} /></div>
        <SettledList markets={settled} preview />
      </>}
    </div>
  );
}
