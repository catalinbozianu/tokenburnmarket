import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/auth";
import { LeaguePeriodSwitch, LeagueRules } from "@/components/league/league-info";
import { Standings } from "@/components/league/standings";
import { Button } from "@/components/ui/button";
import { Glyph } from "@/components/ui/glyph";
import { membershipsFor } from "@/lib/community-queries";
import { compareHref, leaguePeriod } from "@/lib/league";
import { publicLeague } from "@/lib/league-queries";

export const metadata: Metadata = {
  title: "Community league",
  description: "See which developer communities lead the weekly and monthly token races. Compare teams and start your own.",
  alternates: { canonical: "/communities" },
};

export default async function CommunitiesPage({ searchParams }: PageProps<"/communities">) {
  const period = leaguePeriod((await searchParams).period);
  const [{ teams }, session] = await Promise.all([publicLeague(period), auth()]);
  const mine = await membershipsFor(session?.user?.id);
  const primary = mine.find((entry) => entry.visibility === "public");
  const rival = teams.find((team) => team.slug !== primary?.slug);
  const first = primary?.slug ?? teams[0]?.slug;
  return (
    <div className="shell page">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="eyebrow mb-3"><Glyph name="trophy" />Public communities</p>
          <h1 className="type-title">Community league</h1>
          <p className="page-intro">Every day, your top three builders score up to 100M tokens each. See where your team stands and pick a rival.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button as={Link} href={session?.user?.id ? "/communities/new" : "/signin?next=/communities/new"} variant="secondary">
            <Glyph name="plus" size={16} />New community
          </Button>
          {teams.length > 1 && <Button as={Link} href={compareHref(first, primary ? rival?.slug : teams[1].slug, period)}>
            <Glyph name="versus" />Compare teams
          </Button>}
        </div>
      </header>
      {mine.length > 0 && (
        <nav aria-label="Your communities" className="mt-8 flex flex-wrap items-center gap-2">
          <span className="type-label mr-1">My teams</span>
          {mine.map((team) => (
            <Link key={team.slug} href={`/c/${team.slug}`}
              className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-control border border-border bg-surface px-3 text-sm hover:border-subtle hover:text-primary-text">
              <span className="truncate">{team.name}</span>
              {team === primary && <span className="inline-flex shrink-0 items-center gap-1 text-xs text-primary-text"><Glyph name="trophy" size={14} />Scoring team</span>}
              {team.visibility === "unlisted" && <span className="text-xs text-subtle">Unlisted</span>}
            </Link>
          ))}
        </nav>
      )}
      <div className="mt-9 mb-4 flex flex-wrap items-center justify-between gap-3">
        <LeaguePeriodSwitch period={period} />
        <p className="text-sm text-subtle">{teams.filter((team) => team.active).length} of {teams.length} teams active</p>
      </div>
      <Standings teams={teams} period={period} scoringTeam={primary?.slug} />
      <LeagueRules />
    </div>
  );
}
