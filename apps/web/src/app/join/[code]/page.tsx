import type { Metadata } from "next";
import Link from "next/link";
import { eq, sql } from "drizzle-orm";
import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { Emblem } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { db } from "@/db";
import { communities } from "@/db/schema";
import { isInviteCode } from "@/lib/communities";
import { isMember } from "@/lib/community-queries";

export const metadata: Metadata = {
  title: "Community invite",
  description: "Follow an invite to a community.",
  robots: { index: false, follow: false },
};

async function joinCommunity(code: string) {
  "use server";
  const session = await auth();
  if (!session?.user?.id) redirect(`/signin?next=/join/${encodeURIComponent(code)}`);
  if (!isInviteCode(code)) redirect("/communities");
  // Only the owner of the current code can grant membership, even if it
  // rotated while the confirmation page was open. GET never changes a team.
  const result = await db.execute<{ slug: string }>(sql`
    with invited as (
      select id, slug from communities where invite_code = ${code} for share
    ), joined as (
      insert into memberships (community_id, builder_id, role)
      select id, ${session.user.id}::uuid, 'member' from invited
      on conflict do nothing
    )
    select slug from invited
  `);
  const community = result.rows[0];
  if (!community) redirect(`/join/${code}`);
  updateTag("leaderboard");
  redirect(`/c/${community.slug}`);
}

export default async function JoinPage({ params }: PageProps<"/join/[code]">) {
  const { code } = await params;
  const session = await auth();
  if (!session?.user?.id) redirect(`/signin?next=/join/${encodeURIComponent(code)}`);
  const [team] = isInviteCode(code)
    ? await db.select().from(communities).where(eq(communities.inviteCode, code)).limit(1) : [];
  if (team && await isMember(team.id, session.user.id)) redirect(`/c/${team.slug}`);
  return (
    <div className="shell page">
      <section className="panel mx-auto max-w-xl p-6 sm:p-10">
        <p className="eyebrow mb-5">Community invite</p>
        {team ? (
          <>
            <Emblem seed={team.slug} size={56} />
            <h1 className="type-title mt-4">Join {team.name}?</h1>
            <p className="page-intro">Members can see you on the roster and you can trade in community markets.</p>
            {team.visibility === "public" && (
              <p className="mt-4 text-sm text-muted">Only your first current public team gets your league score, starting with your first full UTC day.</p>
            )}
            <form action={joinCommunity.bind(null, code)} className="mt-6 flex flex-wrap gap-3">
              <Button type="submit">Join community</Button>
              <Button as={Link} href={`/c/${team.slug}`} variant="secondary">View team</Button>
            </form>
          </>
        ) : (
          <>
            <h1 className="type-title">This invite has expired</h1>
            <p className="page-intro">Ask a member for a fresh link.</p>
            <Button as={Link} href="/communities" variant="secondary" className="mt-6">Browse communities</Button>
          </>
        )}
      </section>
    </div>
  );
}
