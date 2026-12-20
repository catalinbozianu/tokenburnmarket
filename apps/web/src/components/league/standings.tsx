import Link from "next/link";
import { Emblem } from "@/components/ui/avatar";
import { Rank } from "@/components/ui/rank";
import { Glyph } from "@/components/ui/glyph";
import { EmptyState } from "@/components/ui/page";
import { compareHref, formatScore, type LeaguePeriod, type LeagueTeam } from "@/lib/league";

function DailyBars({ team }: { team: LeagueTeam }) {
  const max = Math.max(1, ...team.daily);
  return (
    <span aria-hidden className="hidden h-7 items-end justify-end gap-[2px] sm:flex">
      {team.daily.map((value, index) => (
        <span key={index} className={`min-h-0.5 max-w-2 flex-1 rounded-[1px] ${value ? "bg-cyber/70" : "bg-border-strong"}`}
          style={{ height: `${value / max * 100}%` }} />
      ))}
    </span>
  );
}

export function Standings({ teams, compact = false, period = "week", scoringTeam }: {
  teams: readonly LeagueTeam[]; compact?: boolean; period?: LeaguePeriod; scoringTeam?: string;
}) {
  if (!teams.length) {
    return <EmptyState title="The league is open" icon="trophy">
      <Link href="/communities/new" className="inline-link">Start a public community</Link> to enter the standings.
    </EmptyState>;
  }
  const columns = compact
    ? "grid-cols-[1.25rem_minmax(0,1fr)_auto] sm:grid-cols-[1.25rem_minmax(0,1fr)_4rem_5.4rem]"
    : "grid-cols-[1.25rem_minmax(0,1fr)_auto_2rem] sm:grid-cols-[2rem_minmax(0,1fr)_5rem_6rem_6rem_3rem] lg:grid-cols-[3rem_minmax(0,1fr)_8rem_9rem_9rem_7.5rem]";
  const grid = `grid items-center gap-x-2 px-3 sm:gap-x-4 sm:px-5 ${columns}`;
  return (
    <div className="panel flex h-full flex-col overflow-hidden">
      <div className={`${grid} type-label border-b border-border bg-surface-sunken py-3 text-[.67rem]`}>
        <span className="text-center">#</span>
        <span>Community</span>
        {!compact && <span className="hidden text-right sm:block">Active</span>}
        <span className="hidden text-right sm:block">{compact ? "Daily" : "Daily score"}</span>
        <span className="text-right">{compact ? "Score" : "Team score"}</span>
      </div>
      <ol className="flex flex-1 flex-col divide-y divide-border-faint">
        {(compact ? teams.slice(0, 5) : teams).map((team) => (
          <li key={team.slug} className={`${grid} ${scoringTeam === team.slug ? "bg-primary-subtle" : ""} grow transition-colors hover:bg-surface-raised ${compact ? "min-h-14" : "min-h-20"}`}>
            <Rank rank={team.rank} />
            <Link href={`/c/${team.slug}`} className="group flex min-w-0 items-center gap-2.5 py-3 sm:gap-3">
              <Emblem seed={team.slug} size={compact ? 30 : 38} />
              <div className="min-w-0">
                <p title={team.name} className={`truncate font-medium tracking-[-.015em] group-hover:text-primary-text ${compact ? "text-sm" : ""}`}>{team.name}</p>
                {!compact && <>
                  <p className="truncate text-xs text-subtle sm:hidden">{team.active} active of {team.members}</p>
                  <p className="hidden truncate text-sm text-subtle sm:block">{team.bio || `/c/${team.slug}`}</p>
                </>}
              </div>
            </Link>
            {!compact && <span className="type-data hidden text-right text-sm sm:block">{team.active}<span className="text-subtle"> / {team.members}</span></span>}
            <DailyBars team={team} />
            <span className={`type-data text-right font-medium ${compact ? "text-sm" : "text-sm sm:text-base"}`} title={team.score.toLocaleString("en-US")}>{formatScore(team.score)}</span>
            {!compact && teams.length >= 2 && <Link href={compareHref(team.slug, scoringTeam, period)}
              aria-label={`Compare ${team.name}`} className="flex min-h-10 items-center justify-center gap-2 rounded-control text-sm text-muted transition-colors hover:bg-primary-subtle hover:text-primary-text">
              <Glyph name="versus" /><span className="hidden lg:inline">Compare</span>
            </Link>}
          </li>
        ))}
      </ol>
      {compact && <Link href={teams.length > 1 ? compareHref(scoringTeam ?? teams[0].slug, teams.find((team) => team.slug !== (scoringTeam ?? teams[0].slug))?.slug) : "/communities"} className="flex min-h-12 items-center justify-center gap-2 border-t border-border text-sm font-medium text-primary-text transition-colors hover:bg-primary-subtle">
        <Glyph name="versus" size={17} />{teams.length > 1 ? "Compare communities" : "View standings"}<Glyph name="arrow" size={16} />
      </Link>}
    </div>
  );
}
