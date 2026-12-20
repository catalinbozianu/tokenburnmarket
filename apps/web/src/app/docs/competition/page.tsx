import type { Metadata } from "next";
import Link from "next/link";
import { Glyph } from "@/components/ui/glyph";
import { Button } from "@/components/ui/button";
import { DAILY_SCORERS, DAILY_TOKEN_CAP, formatTokens } from "@/lib/league";

export const metadata: Metadata = {
  title: "Community scoring",
  description: "How a community earns league points each UTC day, who counts, and how to compare two teams.",
  alternates: { canonical: "/docs/competition" },
};

export default function DocsCompetitionPage() {
  return (
    <article>
      <p className="eyebrow"><Glyph name="trophy" size={16} />Communities</p>
      <h1 className="type-title mt-3">How teams score</h1>
      <p className="page-intro mt-4">
        Every UTC day, each public team gets one point per verified token from its top {DAILY_SCORERS} builders.
        Each builder can contribute up to {formatTokens(DAILY_TOKEN_CAP)} points that day. Tomorrow a different trio can take the lead.
      </p>
      <figure className="panel my-8 p-5 sm:p-6">
        <figcaption className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <span className="type-label">Example day</span>
          <strong className="text-lg font-medium tracking-tight">187M points</strong>
        </figcaption>
        <ol className="space-y-4">
          {[[150, 100], [62, 62], [25, 25], [13, 0]].map(([burn, points]) => (
            <li className="grid grid-cols-[5.5rem_1fr_4.5rem] items-center gap-3 text-sm text-muted sm:grid-cols-[7rem_1fr_6rem]" key={burn}>
              <span>{burn}M tokens</span>
              <span className="h-2 overflow-hidden rounded-sm bg-border">
                <span className="block h-full bg-primary" style={{ width: `${points}%` }} />
              </span>
              <span className="type-data text-right text-foreground">{points || "0"}{points > 0 && "M"} pts</span>
            </li>
          ))}
        </ol>
        <p className="mt-6 border-t border-border pt-4 text-sm text-muted">
          The first builder hits the cap. The fourth stays in the activity totals.
          The three scoring contributions add up to 100M + 62M + 25M.
        </p>
      </figure>
      <h2 className="type-heading">Which team gets my points?</h2>
      <p className="mt-3 text-muted">
        You represent the first public community you joined among your current memberships.
        Only full UTC days since joining that team qualify. Joining at lunchtime means you start scoring at the next midnight UTC.
        Unlisted communities stay out of public matchups.
      </p>
      <p className="mt-3 text-muted">
        The standings reflect current memberships. If you leave a team or are removed, the league recalculates
        using your next eligible team and its own join date. One builder can never score for two teams at the same time.
      </p>
      <h2 className="type-heading mt-9">When does the race reset?</h2>
      <p className="mt-3 text-muted">
        Weeks start on Monday at 00:00 UTC. Months start on the first. Tied teams share a rank.
        A team without points stays unranked. Eligible late syncs can change the standings.
        Switch between daily points and running totals on the comparison chart.
      </p>
      <h2 className="type-heading mt-9">Which usage counts?</h2>
      <p className="mt-3 text-muted">
        Only positive, verified usage with qualifying evidence counts. Identical receipt sets count once.
        Reported, duplicated and quarantined usage earns no points.
        Your personal usage and your market balance keep their own totals.
        The <Link href="/docs/verification" className="inline-link">verification guide</Link> explains each source.
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-5">
        <Button as={Link} href="/compare">Compare teams <Glyph name="versus" size={16} /></Button>
        <Link className="text-sm text-primary-text hover:underline" href="/communities">View standings</Link>
      </div>
    </article>
  );
}
