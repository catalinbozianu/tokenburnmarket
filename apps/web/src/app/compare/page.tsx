import type { Metadata } from "next";
import Link from "next/link";
import { LeaguePeriodSwitch, LeagueRules } from "@/components/league/league-info";
import { ScoreChart } from "@/components/league/score-chart";
import { TeamPicker } from "@/components/league/team-picker";
import { Avatar, Emblem } from "@/components/ui/avatar";
import { Glyph } from "@/components/ui/glyph";
import { EmptyState, TextLink } from "@/components/ui/page";
import { ShareLink } from "@/components/ui/share-link";
import { compareHref, formatScore, formatTokens, leaguePeriod, matchup, type LeagueTeam } from "@/lib/league";
import { publicLeague, publicPair } from "@/lib/league-queries";
import { compareCard } from "@/lib/share-cards";

const defaultMetadata: Metadata = {
  title: "Compare communities",
  description: "Go head to head on team score, daily wins and top contributors in the public token league.",
  alternates: { canonical: "/compare" },
};

export async function generateMetadata({ searchParams }: PageProps<"/compare">): Promise<Metadata> {
  const params = await searchParams;
  const period = leaguePeriod(params.period);
  const pair = await publicPair(period, params.left, params.right);
  if (!pair) return defaultMetadata;
  const [a, b] = pair;
  const title = `${a.name} vs ${b.name} · This ${period}`;
  const card = compareCard(a, b, period);
  const description = card.alt;
  const url = compareHref(a.slug, b.slug, period);
  const query = new URLSearchParams({ left: a.slug, right: b.slug, period });
  const images = [{ url: `/compare/share?${query}`, width: 1200, height: 630, alt: card.alt }];
  return {
    title, description,
    alternates: { canonical: url },
    openGraph: { type: "website", title, description, url, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

function TeamScore({ team, color }: { team: LeagueTeam; color: string }) {
  return (
    <div className="relative row-span-3 grid min-w-0 grid-rows-subgrid justify-items-center text-center">
      <Link href={`/c/${team.slug}`} className="group flex max-w-full flex-col items-center gap-2 sm:flex-row sm:gap-3">
        <Emblem seed={team.slug} size={38} />
        <h2 className="text-[.94rem] leading-tight font-semibold tracking-tight wrap-anywhere group-hover:underline sm:text-xl">{team.name}</h2>
      </Link>
      <p className={`mt-4 font-display text-[clamp(1.65rem,6.1vw,4.75rem)] leading-none tracking-[-.05em] ${color}`}
        title={team.score.toLocaleString("en-US")}>{formatScore(team.score)}</p>
      <p className="type-label mt-2 text-[.66rem] sm:text-xs">
        {team.rank ? `#${team.rank} in league` : "Unranked"}
      </p>
    </div>
  );
}

function Contributors({ team }: { team: LeagueTeam }) {
  return (
    <section className="min-w-0">
      <h3 className="flex items-center gap-2.5 px-4 py-4 font-medium sm:px-6"><Emblem seed={team.slug} size={26} /><span className="truncate">{team.name}</span></h3>
      {team.leaders.length ? (
        <ol className="divide-y divide-border-faint border-t border-border-faint">
          {team.leaders.map((person) => (
            <li key={person.handle}>
              <Link href={`/@${person.handle}`} className="flex min-h-14 items-center gap-3 px-4 text-sm hover:bg-surface-raised sm:px-6">
                <Avatar handle={person.handle} url={person.avatarUrl} size={28} />
                <span className="min-w-0 truncate">@{person.handle}</span>
                <span className="type-data ml-auto">{formatScore(person.score)}</span>
              </Link>
            </li>
          ))}
        </ol>
      ) : <p className="px-4 pb-6 text-sm text-muted sm:px-6">No scoring days yet.</p>}
    </section>
  );
}

export default async function ComparePage({ searchParams }: PageProps<"/compare">) {
  const params = await searchParams;
  const period = leaguePeriod(params.period);
  const { teams, days } = await publicLeague(period);
  const [a, b] = matchup(teams, params.left, params.right);
  if (!a || !b) {
    return (
      <div className="shell page">
        <h1 className="type-title mb-8">Compare communities</h1>
        <EmptyState title="Two public teams make a race" icon="versus">
          <p>Once two communities are public you can compare their daily scores here.</p>
          <TextLink href="/communities/new">Start a community</TextLink>
        </EmptyState>
      </div>
    );
  }
  const differentPair = (params.left && a.slug !== params.left) || (params.right && b.slug !== params.right);
  const lead = Math.abs(a.score - b.score);
  const leader = a.score > b.score ? a : b;
  const firstWins = a.daily.filter((score, i) => score > b.daily[i]).length;
  const secondWins = b.daily.filter((score, i) => score > a.daily[i]).length;
  const stats = [
    { label: "Daily wins", left: firstWins, right: secondWins },
    { label: "Active builders", left: a.active, right: b.active },
    { label: "Members", left: a.members, right: b.members },
    { label: "Eligible tokens", left: a.verifiedTokens, right: b.verifiedTokens },
  ];
  return (
    <div className="shell page">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <Link href="/communities" className="eyebrow mb-3 hover:underline"><Glyph name="back" size={16} />Community league</Link>
          <h1 className="type-title">Head to head</h1>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-3">
          <LeaguePeriodSwitch period={period} left={a.slug} right={b.slug} />
          <ShareLink key={compareHref(a.slug, b.slug, period)} path={compareHref(a.slug, b.slug, period)} />
        </div>
      </div>
      {differentPair && <p role="status" className="mt-4 text-sm text-muted">That pairing is unavailable. Showing two distinct public communities.</p>}
      <div className="mt-8">
        <TeamPicker choices={teams.map(({ slug, name }) => ({ slug, name }))} left={a.slug} right={b.slug} period={period} />
      </div>
      <section aria-label="Team scores" className="panel relative isolate mt-4 overflow-hidden">
        <div aria-hidden className="dot-field pointer-events-none absolute inset-0 -z-10 opacity-60 [mask-image:linear-gradient(to_right,black,transparent_42%,transparent_58%,black)]" />
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-2 px-2 py-7 sm:px-8 sm:py-10">
          <TeamScore team={a} color="text-primary-text" />
          <div className="row-span-3 flex flex-col items-center gap-2">
            <Glyph name="versus" size={26} className="hidden text-muted sm:block" />
            <span className="font-display text-xl text-subtle sm:text-3xl">VS</span>
          </div>
          <TeamScore team={b} color="text-cyber" />
        </div>
        <p className="border-t border-border bg-surface-sunken px-4 py-3 text-center text-sm text-muted">
          {lead ? <><b className="font-semibold wrap-anywhere text-foreground">{leader.name}</b> leads by {formatTokens(lead)} {lead === 1 ? "point" : "points"} this {period}</>
            : a.score ? "Both teams are tied" : "The first scoring day is still up for grabs."}
        </p>
      </section>
      <div className="mt-6 grid items-stretch gap-6 lg:grid-cols-[1.65fr_1fr]">
        <ScoreChart key={period + a.slug + "/" + b.slug} days={days} teams={[{ name: a.name, daily: a.daily }, { name: b.name, daily: b.daily }]} />
        <section className="panel px-4 py-5 sm:p-6">
          <h2 className="type-heading mb-3 flex min-h-12 items-center">Side by side</h2>
          <dl className="divide-y divide-border-faint">
            {stats.map((row) => (
              <div key={row.label} className="grid grid-cols-[1fr_auto_1fr] items-center gap-1 py-4 text-sm">
                <dt className="col-start-2 text-center text-muted">{row.label}</dt>
                <dd className="type-data col-start-1 row-start-1 font-medium text-primary-text sm:text-lg"><span className="sr-only">{a.name} </span>{formatScore(row.left)}</dd>
                <dd className="type-data col-start-3 row-start-1 text-right font-medium text-cyber sm:text-lg"><span className="sr-only">{b.name} </span>{formatScore(row.right)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-[.8rem] text-subtle">Eligible tokens include all contributors before the daily cap. Tied days go to neither team.</p>
        </section>
      </div>
      <h2 className="type-heading mt-9 mb-4">Top contributors</h2>
      <div className="panel grid divide-y divide-border overflow-hidden sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        <Contributors team={a} />
        <Contributors team={b} />
      </div>
      <LeagueRules />
    </div>
  );
}
