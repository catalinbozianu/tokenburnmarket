/*
  Database reads for Communities. Kept out of lib/communities.ts so the pure rules
  stay testable without a database, and out of the pages so a query is written once.
*/
import { and, asc, count, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { builders, communities, memberships } from "@/db/schema";

export type DirectoryEntry = {
  slug: string;
  name: string;
  bio: string | null;
  members: number;
};

/** The public directory. Unlisted Communities are never listed, only linked. */
export async function publicCommunities(): Promise<DirectoryEntry[]> {
  return db
    .select({
      slug: communities.slug,
      name: communities.name,
      bio: communities.bio,
      members: count(memberships.builderId),
    })
    .from(communities)
    .leftJoin(memberships, eq(memberships.communityId, communities.id))
    .where(eq(communities.visibility, "public"))
    .groupBy(communities.id)
    .orderBy(desc(count(memberships.builderId)), asc(communities.name));
}

/** Viewer-only navigation. The first public entry uses the same order as leagueContributions. */
export async function membershipsFor(builderId: string | undefined) {
  if (!builderId) return [];
  return db
    .select({
      slug: communities.slug,
      name: communities.name,
      visibility: communities.visibility,
      joinedAt: memberships.joinedAt,
    })
    .from(memberships)
    .innerJoin(communities, eq(communities.id, memberships.communityId))
    .where(eq(memberships.builderId, builderId))
    .orderBy(asc(memberships.joinedAt), asc(communities.id));
}

export async function communityBySlug(slug: string) {
  const [community] = await db
    .select()
    .from(communities)
    .where(eq(communities.slug, slug.toLowerCase()))
    .limit(1);
  return community ?? null;
}

export type Member = {
  id: string;
  handle: string;
  avatarUrl: string | null;
  role: "owner" | "member";
  joinedAt: Date;
  latestTrust: "verified" | "reported" | null;
};

/** Owner first, then the order people joined: a member list is a small leaderboard. */
export async function membersOf(communityId: string): Promise<Member[]> {
  return db
    .select({
      id: builders.id,
      handle: builders.handle,
      avatarUrl: builders.avatarUrl,
      role: memberships.role,
      joinedAt: memberships.joinedAt,
      latestTrust: sql<Member["latestTrust"]>`(
        select d.trust_level_min from builder_days d
        where d.builder_id = builders.id and d.trust_level_min <> 'quarantined'
          and (d.total_tokens > 0 or d.cost_usd > 0)
        order by d.day desc limit 1
      )`,
    })
    .from(memberships)
    .innerJoin(builders, eq(builders.id, memberships.builderId))
    .where(eq(memberships.communityId, communityId))
    .orderBy(desc(eq(memberships.role, "owner")), asc(memberships.joinedAt));
}

/** Membership decides who sees the invite link, so it is always read server-side. */
export async function isMember(communityId: string, builderId: string): Promise<boolean> {
  const [row] = await db
    .select({ builderId: memberships.builderId })
    .from(memberships)
    .where(
      and(eq(memberships.communityId, communityId), eq(memberships.builderId, builderId)),
    )
    .limit(1);
  return Boolean(row);
}
