import type { DirectoryEntry } from "./community-queries";

export const DAILY_SCORERS = 3;
export const DAILY_TOKEN_CAP = 100_000_000;
export type LeaguePeriod = "week" | "month";

export interface Contribution {
  slug: string;
  handle: string;
  avatarUrl: string | null;
  day: string;
  tokens: number;
}

export interface LeagueTeam extends DirectoryEntry {
  rank: number | null;
  score: number;
  verifiedTokens: number;
  active: number;
  daily: number[];
  leaders: { handle: string; avatarUrl: string | null; score: number }[];
}

export interface League {
  days: string[];
  teams: LeagueTeam[];
}

export function leaguePeriod(value: unknown): LeaguePeriod {
  return value === "month" ? "month" : "week";
}

/** Every row represents one builder-day, already attributed to exactly one public team. */
export function rankLeague(
  directory: readonly DirectoryEntry[],
  rows: readonly Contribution[],
  start: string,
  through: string,
): League {
  const days: string[] = [];
  for (let time = Date.parse(start); time <= Date.parse(through); time += 86_400_000) {
    days.push(new Date(time).toISOString().slice(0, 10));
  }

  const byTeam = new Map<string, Map<string, Contribution[]>>();
  for (const row of rows) {
    if (row.tokens <= 0 || !Number.isFinite(row.tokens) || row.day < start || row.day > through) continue;
    const team = byTeam.get(row.slug) ?? new Map<string, Contribution[]>();
    const day = team.get(row.day) ?? [];
    day.push(row);
    team.set(row.day, day);
    byTeam.set(row.slug, team);
  }

  const teams: LeagueTeam[] = directory.map((entry) => {
    const team = byTeam.get(entry.slug);
    const scorers = new Map<string, LeagueTeam["leaders"][number]>();
    const active = new Set<string>();
    let verifiedTokens = 0;
    const daily = days.map((date) => {
      const contributors = team?.get(date) ?? [];
      contributors.sort((a, b) => b.tokens - a.tokens || a.handle.localeCompare(b.handle));
      let total = 0;
      for (const [index, { handle, avatarUrl, tokens }] of contributors.entries()) {
        verifiedTokens += tokens;
        active.add(handle);
        if (index >= DAILY_SCORERS) continue;
        const counted = Math.min(tokens, DAILY_TOKEN_CAP);
        const leader = scorers.get(handle) ?? { handle, avatarUrl, score: 0 };
        leader.score += counted;
        scorers.set(handle, leader);
        total += counted;
      }
      return total;
    });
    return {
      ...entry,
      score: daily.reduce((sum, score) => sum + score, 0),
      rank: null,
      verifiedTokens,
      active: active.size,
      daily,
      leaders: [...scorers.values()]
        .sort((a, b) => b.score - a.score || a.handle.localeCompare(b.handle))
        .slice(0, DAILY_SCORERS),
    };
  });

  teams.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name) || a.slug.localeCompare(b.slug));
  teams.forEach((team, index) => {
    if (team.score === 0) return;
    const previous = teams[index - 1];
    team.rank = team.score === previous?.score ? previous.rank : index + 1;
  });
  return { teams, days };
}

/** Slugs are only matched against the public standings. An unlisted slug behaves like a typo. */
export function matchup(teams: readonly LeagueTeam[], left?: unknown, right?: unknown) {
  const a = teams.find((team) => team.slug === left);
  const b = teams.find((team) => team.slug === right);
  const first = a ?? teams.find((team) => team !== b) ?? teams[0];
  const second = b && b !== first ? b : teams.find((team) => team !== first);
  return [first, second] as const;
}

export function compareHref(left?: string, right?: string, period: LeaguePeriod = "week") {
  const query = new URLSearchParams();
  if (left) query.set("left", left);
  if (right && right !== left) query.set("right", right);
  if (period !== "week") query.set("period", period);
  return query.size ? `/compare?${query}` : "/compare";
}

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
const aligned = new Intl.NumberFormat("en-US", { notation: "compact", minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const formatScore = (score: number) => score >= 1000 ? aligned.format(score) : compact.format(score);
export const formatTokens = (tokens: number) => compact.format(tokens);
