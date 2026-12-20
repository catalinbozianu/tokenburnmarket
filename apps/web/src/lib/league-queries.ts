import { SYNC_SLOT_HOURS } from "@tokenburnmarket/core";
import { sql } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { db } from "@/db";
import { competitiveUsage } from "./competitive-usage";
import { publicCommunities } from "./community-queries";
import { periodRange } from "./leaderboard";
import { rankLeague, type Contribution, type LeaguePeriod } from "./league";

/*
  Verified rows only, even when a day mixes providers. A full UTC day must
  start after joining, and only the earliest current public membership scores.
*/
export async function leagueContributions(start: string, through: string): Promise<Contribution[]> {
  const result = await db.execute<Contribution & Record<string, unknown>>(sql`
    with roster as (
      select distinct on (m.builder_id) m.builder_id, c.slug, m.joined_at
      from memberships m join communities c on c.id = m.community_id
      where c.visibility = 'public'
      order by m.builder_id, m.joined_at, c.id
    ), counted as (
      ${competitiveUsage(start, through)}
    )
    select r.slug, c.day::text as day, b.handle, b.avatar_url as "avatarUrl",
      sum(c.tokens)::double precision as tokens
    from counted c
    join roster r on r.builder_id = c.builder_id
    join builders b on b.id = c.builder_id
    where c.day >= (r.joined_at at time zone 'UTC')
    group by r.slug, c.day, b.id
  `);
  return result.rows;
}

const cachedLeague = unstable_cache(
  async (start: string, through: string) => {
    const [directory, rows] = await Promise.all([publicCommunities(), leagueContributions(start, through)]);
    return rankLeague(directory, rows, start, through);
  },
  ["community-league"],
  { revalidate: SYNC_SLOT_HOURS * 3600, tags: ["leaderboard"] },
);

export function publicLeague(period: LeaguePeriod = "week", now = new Date()) {
  const range = periodRange(period, now);
  return cachedLeague(range.start!, now.toISOString().slice(0, 10));
}

/** Link previews must describe the exact pair, even when a team has left the directory. */
export async function publicPair(period: LeaguePeriod, left: unknown, right: unknown) {
  if (typeof left !== "string" || typeof right !== "string" || !left || !right || left === right) return null;
  const { teams } = await publicLeague(period);
  const a = teams.find((team) => team.slug === left);
  const b = teams.find((team) => team.slug === right);
  return a && b ? [a, b] as const : null;
}
