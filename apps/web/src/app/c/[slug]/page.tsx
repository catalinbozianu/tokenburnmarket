import type { Metadata } from "next";
import { Avatar, Emblem } from "@/components/ui/avatar";
import { Glyph } from "@/components/ui/glyph";
import { SectionHead } from "@/components/ui/page";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { CommunityBoard } from "@/components/leaderboard/community-board";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GitHubIcon } from "@/components/ui/icons";
import { CommandLine } from "@/components/ui/command-line";
import { inviteUrl } from "@/lib/communities";
import { communityBySlug, membersOf } from "@/lib/community-queries";
import { MarketCard } from "@/components/markets/market-card";
import { BOARD_PREVIEW_LIMIT } from "@/lib/leaderboard-queries";
import { openMarketsForCommunity } from "@/lib/market-queries";
import { compareHref, formatTokens } from "@/lib/league";
import { publicLeague } from "@/lib/league-queries";
import { removeMember, rotateInvite, setMembersCanCreateMarkets } from "./actions";

/*
  Public Community page. Unlisted Communities render the same, minus the directory
  listing and with robots noindex: the URL is the secret, not the page.
*/

export async function generateMetadata({ params }: PageProps<"/c/[slug]">): Promise<Metadata> {
  const community = await communityBySlug((await params).slug);
  if (!community) return { title: "Not found" };

  const title = community.name;
  const description = community.bio ?? `${community.name} on tokenburnmarket.`;
  const path = `/c/${community.slug}`;

  return {
    title,
    description,
    openGraph: { type: "website", url: path, title, description },
    twitter: { card: "summary_large_image", title, description },
    alternates: community.visibility === "public" ? { canonical: path } : undefined,
    robots: community.visibility === "unlisted" ? { index: false, follow: false } : undefined,
  };
}

/** The origin of the request, so an invite copied on a preview deploy points at it. */
async function requestOrigin(): Promise<string> {
  const headerList = await headers();
  const host = headerList.get("host") ?? "localhost:3000";
  const protocol = headerList.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${protocol}://${host}`;
}

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export default async function CommunityPage({ params }: PageProps<"/c/[slug]">) {
  const { slug } = await params;
  const community = await communityBySlug(slug);
  if (!community) notFound();

  const now = new Date();
  const [session, members, openMarkets, league] = await Promise.all([
    auth(),
    membersOf(community.id),
    openMarketsForCommunity(community.id),
    community.visibility === "public" ? publicLeague("week", now) : null,
  ]);
  const viewerId = session?.user?.id ?? null;
  const viewerIsMember = Boolean(viewerId && members.some((m) => m.id === viewerId));
  const viewerIsOwner = viewerId === community.ownerId;
  // The invite code never reaches a non-member's HTML, so the origin is only needed here.
  const invite = viewerIsMember ? inviteUrl(await requestOrigin(), community.inviteCode) : null;

  const team = league?.teams.find((entry) => entry.slug === community.slug);
  const canCreate = viewerIsMember && (community.marketsMembersCanCreate || viewerIsOwner);
  return (
    <div className="shell page">
      <Link href="/communities" className="eyebrow mb-5 hover:underline"><Glyph name="back" size={16} />Community league</Link>
      <header className="flex flex-wrap items-center justify-between gap-6">
        <div className="flex min-w-0 items-center gap-4">
          <Emblem seed={community.slug} size={66} />
          <div className="min-w-0">
            <h1 className="type-title">{community.name}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
              {members.length} {members.length === 1 ? "member" : "members"} · Since {dateFormat.format(community.createdAt)}
              {community.visibility === "unlisted" && <Badge>Unlisted</Badge>}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {team && league && league.teams.length > 1 && <Button as={Link} href={compareHref(community.slug)}>
            <Glyph name="versus" />Compare teams
          </Button>}
          <Button as={Link} href="#invite" variant="secondary">
            <Glyph name="users" />{viewerIsMember ? "Invite builders" : "How to join"}
          </Button>
        </div>
      </header>
      {community.bio && <p className="page-intro wrap-anywhere">{community.bio}</p>}

      {team && (
        <div className="panel mt-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-5 sm:px-7">
          <div className="flex items-center gap-3">
            <Glyph name="trophy" size={26} className="text-primary" />
            <div>
              <p className="type-label">Weekly league rank</p>
              <p className="type-heading mt-1">{team.rank ? `#${team.rank}` : "Unranked"}</p>
            </div>
          </div>
          <div>
            <p className="type-label">Team score</p>
            <p className="type-heading mt-1 text-primary-text">{formatTokens(team.score)}</p>
          </div>
          <div>
            <p className="type-label">Active builders</p>
            <p className="type-heading mt-1">{team.active} <span className="text-subtle">/ {team.members}</span></p>
          </div>
          <p className="max-w-[35ch] text-sm text-muted">Each day the top three builders score up to 100M tokens apiece. <Link href="/docs/competition" className="text-foreground underline">League rules</Link></p>
        </div>
      )}

      <section className="mt-10">
        <SectionHead title="Top builders this week" icon="flame" href={`/c/${community.slug}/leaderboard`} action="Full board" />
        <CommunityBoard community={community} query={{ period: "week", metric: "tokens" }} limit={BOARD_PREVIEW_LIMIT} />
      </section>

      <section className="mt-10">
        <SectionHead icon="market" title="Community markets" action="Open a market"
          href={canCreate ? `/markets/new?community=${community.slug}` : undefined} />
        {openMarkets.length ? (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {openMarkets.map((market) => <MarketCard key={market.id} market={market} now={now} />)}
          </div>
        ) : <p className="text-muted">No markets are open here. {canCreate ? "Pick a question to get started." : "Check back when the next one opens."}</p>}
      </section>

      <div className="mt-10 grid items-start gap-6 lg:grid-cols-[1.25fr_1fr]">
        <section className="panel min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
            <h2 className="type-heading">Members</h2>
            <Link href="/docs/verification" className="text-sm text-muted hover:text-primary-text">Latest active day</Link>
          </div>
          <ul>
            {members.map((member) => (
              <li key={member.id} className="flex min-w-0 flex-wrap items-center gap-2 border-t border-border-faint px-4 py-3 sm:gap-3 sm:px-6">
                <Link href={`/@${member.handle}`} className="flex min-w-0 items-center gap-2 text-sm font-medium hover:text-primary-text">
                  <Avatar handle={member.handle} url={member.avatarUrl} size={28} />
                  <span className="truncate">@{member.handle}</span>
                </Link>
                {member.role === "owner" && <Badge>Owner</Badge>}
                <span className="ml-auto flex items-center gap-3">
                  {member.latestTrust ? (
                    <Badge tone={member.latestTrust}>{member.latestTrust === "verified" ? "Checked" : "Reported"}</Badge>
                  ) : <span className="text-xs text-subtle">No activity</span>}
                  {viewerIsOwner && member.role !== "owner" && (
                    <form action={removeMember}>
                      <input type="hidden" name="slug" value={community.slug} />
                      <input type="hidden" name="builderId" value={member.id} />
                      <button type="submit" className="min-h-10 text-xs text-subtle hover:text-destructive" aria-label={`Remove @${member.handle}`}>Remove</button>
                    </form>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <aside id="invite" className="panel min-w-0 p-5 sm:p-6">
          {invite ? (
            <>
              <h2 className="type-heading">Invite builders</h2>
              <p className="mt-3 mb-4 text-sm text-muted">Anyone with this link can join. Share it with your team.</p>
              <CommandLine command={invite} prompt={null} />
            </>
          ) : (
            <>
              <h2 className="type-heading">Join this community</h2>
              <p className="mt-3 text-sm text-muted">Ask a member for an invite link. Open it while signed in to join the team and trade in its markets.</p>
              {!viewerId && (
                <Button as={Link} href={`/signin?next=/c/${community.slug}`} variant="secondary" className="mt-5">
                  <GitHubIcon />Sign in with GitHub
                </Button>
              )}
            </>
          )}
          {viewerIsOwner && (
            <details className="group mt-5 border-t border-border pt-3">
              <summary className="flex min-h-10 list-none items-center justify-between text-sm font-medium">
                Owner settings<Glyph name="down" className="group-open:rotate-180" />
              </summary>
              <form action={rotateInvite} className="mt-4">
                <input type="hidden" name="slug" value={community.slug} />
                <p className="mb-3 text-sm text-muted">Rotating the code disables the current link. Members keep their places.</p>
                <Button type="submit" variant="secondary">Rotate invite code</Button>
              </form>
              <form action={setMembersCanCreateMarkets} className="mt-6">
                <input type="hidden" name="slug" value={community.slug} />
                <input type="hidden" name="allow" value={community.marketsMembersCanCreate ? "false" : "true"} />
                <p className="mb-3 text-sm text-muted">{community.marketsMembersCanCreate ? "Any member can open a market." : "Only you can open a market."}</p>
                <Button type="submit" variant="secondary">{community.marketsMembersCanCreate ? "Restrict to owner" : "Let members open markets"}</Button>
              </form>
            </details>
          )}
        </aside>
      </div>
    </div>
  );
}
