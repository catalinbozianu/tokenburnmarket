import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Glyph } from "@/components/ui/glyph";
import { ShareLink } from "@/components/ui/share-link";
import { CommunityBoard } from "@/components/leaderboard/community-board";
import { communityBySlug } from "@/lib/community-queries";
import { parseBoardQuery } from "@/lib/leaderboard";
import { boardTitle } from "@/lib/share-cards";

/*
  The full Community board. The panel on /c/[slug] is the same component with a
  shorter limit, so the two can never disagree about a rank.
*/

export async function generateMetadata({
  params,
  searchParams,
}: PageProps<"/c/[slug]/leaderboard">): Promise<Metadata> {
  const community = await communityBySlug((await params).slug);
  if (!community) return { title: "Not found" };

  const { period } = parseBoardQuery(await searchParams);
  const title = boardTitle(community.name, period);
  const description = `Who is burning the most in ${community.name}.`;
  const path = `/c/${community.slug}/leaderboard`;

  return {
    title,
    description,
    openGraph: { type: "website", url: path, title, description },
    twitter: { card: "summary_large_image", title, description },
    alternates:
      community.visibility === "public"
        ? { canonical: `/c/${community.slug}/leaderboard` }
        : undefined,
    robots: community.visibility === "unlisted" ? { index: false, follow: false } : undefined,
  };
}

export default async function CommunityLeaderboardPage({
  params,
  searchParams,
}: PageProps<"/c/[slug]/leaderboard">) {
  const community = await communityBySlug((await params).slug);
  if (!community) notFound();

  return (
    <section className="shell page">
      <header className="mb-9 flex flex-wrap items-end justify-between gap-5">
        <div>
          <Link href={`/c/${community.slug}`} className="eyebrow mb-3 hover:underline">
            <Glyph name="back" size={16} />Community
          </Link>
          <h1 className="type-title">{community.name} leaderboard</h1>
        </div>
        <ShareLink />
      </header>

      <CommunityBoard
        community={community}
        query={parseBoardQuery(await searchParams)}
        showSwitches
      />

      <p className="mt-6 max-w-[65ch] text-sm text-muted">
        This board ranks all current members. The public league only counts eligible days for a builder’s first public team.{" "}
        <Link href="/docs/verification" className="text-foreground underline">How checks work</Link>
      </p>
    </section>
  );
}
