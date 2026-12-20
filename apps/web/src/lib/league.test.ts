import { describe, expect, it } from "vitest";
import { compareHref, matchup, rankLeague, type Contribution } from "./league";

const publicTeams = ["charlie", "bravo", "alpha", "delta"].map((slug) => ({
  slug, name: slug, bio: null, members: 8,
}));
const monday = "2026-12-14";
const tuesday = "2026-12-15";
const entry = (slug: string, handle: string, tokens: number, day = monday): Contribution =>
  ({ slug, handle, tokens, day, avatarUrl: null });

describe("public community competition", () => {
  it("counts the top three anew each day, caps one builder, and keeps raw totals separate", () => {
    const league = rankLeague(publicTeams, [
      entry("alpha", "low", 1),
      entry("alpha", "second", 25),
      entry("alpha", "third", 18),
      entry("alpha", "whale", 500_000_000),
      entry("alpha", "low", 6, tuesday),
      entry("alpha", "future", 81, "2026-12-16"),
      entry("alpha", "extra", 0),
      entry("unlisted", "ghost", 58),
    ], monday, tuesday);
    expect(league.days).toEqual([monday, tuesday]);
    expect(league.teams[0]).toMatchObject({
      slug: "alpha", active: 4, daily: [100_000_043, 6], score: 100_000_049,
      verifiedTokens: 500_000_050, rank: 1,
    });
    expect(league.teams[0].leaders.map((row) => row.handle)).toEqual(["whale", "second", "third"]);
    expect(league.teams.at(-1)?.rank).toBeNull();
    expect(league.teams).toHaveLength(4);
  });

  it("shares tied ranks and skips the next place, leaving empty teams unranked", () => {
    const { teams } = rankLeague(publicTeams, [
      entry("bravo", "two", 90), entry("alpha", "one", 90), entry("delta", "three", 80),
    ], monday, monday);
    expect(teams.map((team) => [team.slug, team.rank])).toEqual([
      ["alpha", 1], ["bravo", 1], ["delta", 3], ["charlie", null],
    ]);
    expect(matchup(teams, "delta", "delta")).toEqual([teams[2], teams[0]]);
    expect(matchup(teams, "unknown", "alpha")).toEqual([teams[1], teams[0]]);
    expect(matchup(teams.slice(0, 1))).toEqual([teams[0], undefined]);
    expect(compareHref("bravo", "alpha", "month")).toBe("/compare?left=bravo&right=alpha&period=month");
  });
});
