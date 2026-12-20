/*
  Database reads for Markets and the landing page's market-adjacent totals.
  Kept out of lib/markets.ts so the pure rules stay testable without a database,
  and out of the pages so a query is written once.

  Prices are never stored. They are `lmsrPrices` over the shares outstanding, so
  a list and a Market page always agree, and there is no cache to go stale.
*/
import { competitiveUsage } from "./competitive-usage";
import { SYNC_SLOT_HOURS, lmsrPrices, type MemberSnapshot } from "@tokenburnmarket/core";
import { and, asc, desc, eq, gt, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { db } from "@/db";
import {
  builderDays,
  builders,
  communities,
  devices,
  markets,
  memberships,
  outcomes,
  positions,
  trades,
  usageDays,
  type MarketParams,
} from "@/db/schema";
import { betNet, betState, isSettled, type BetFlows, type BetState } from "./bets";
import { periodRange, type Period } from "./leaderboard";
import type { MarketScope, MarketStatus } from "./markets";

export interface OutcomePrice {
  id: string;
  label: string;
  sharesOutstanding: number;
  /** Instantaneous LMSR price, which also reads as the market's probability. */
  price: number;
}

export interface MarketSummary {
  id: string;
  question: string;
  scope: MarketScope;
  status: MarketStatus;
  closesAt: Date;
  opensAt: Date;
  resolvesAt: Date;
  traders: number;
  creditsInPlay: number;
  /** The LMSR liquidity parameter, fixed at creation. Prices cannot be read without it. */
  b: number;
  communitySlug: string | null;
  communityName: string | null;
  country: string | null;
  outcomes: OutcomePrice[];
}

/** Prices for one book, in `sort` order. Empty in, empty out. */
function priceBook(
  rows: readonly { id: string; label: string; sharesOutstanding: number }[],
  b: number,
): OutcomePrice[] {
  if (rows.length < 2) return rows.map((row) => ({ ...row, price: 0 }));
  const prices = lmsrPrices(
    rows.map((row) => row.sharesOutstanding),
    b,
  );
  return rows.map((row, index) => ({ ...row, price: prices[index] }));
}

/** Loads the books for a set of Markets in one query, then prices each one. */
async function booksFor(marketIds: string[], b: Map<string, number>) {
  const books = new Map<string, OutcomePrice[]>();
  if (marketIds.length === 0) return books;

  const rows = await db
    .select({
      marketId: outcomes.marketId,
      id: outcomes.id,
      label: outcomes.label,
      sharesOutstanding: outcomes.sharesOutstanding,
    })
    .from(outcomes)
    .where(inArray(outcomes.marketId, marketIds))
    .orderBy(asc(outcomes.marketId), asc(outcomes.sort));

  const grouped = new Map<string, typeof rows>();
  for (const row of rows) {
    const list = grouped.get(row.marketId) ?? [];
    list.push(row);
    grouped.set(row.marketId, list);
  }
  for (const [marketId, list] of grouped) {
    books.set(marketId, priceBook(list, b.get(marketId) ?? 1));
  }
  return books;
}

const marketColumns = {
  id: markets.id,
  question: markets.question,
  scope: markets.scope,
  status: markets.status,
  closesAt: markets.closesAt,
  opensAt: markets.opensAt,
  resolvesAt: markets.resolvesAt,
  // Qualify the outer id in projections so the inner table cannot shadow it.
  traders: sql<number>`(select count(distinct t.builder_id) from trades t where t.market_id = markets.id)::int`,
  creditsInPlay: sql<number>`(select coalesce(sum(p.cost_basis), 0) from positions p where p.market_id = markets.id)::double precision`,
  b: markets.b,
  country: markets.country,
  communitySlug: communities.slug,
  communityName: communities.name,
};

type MarketRow = Omit<MarketSummary, "outcomes">;

async function summarize(rows: MarketRow[]): Promise<MarketSummary[]> {
  const books = await booksFor(
    rows.map((row) => row.id),
    new Map(rows.map((row) => [row.id, row.b])),
  );
  return rows.map((row) => ({ ...row, outcomes: books.get(row.id) ?? [] }));
}

/*
  The Markets a viewer can trade right now: everything global, their country's,
  and the Communities they belong to. A signed-out viewer sees the global ones,
  which is enough to understand what the page is for.
*/
/** Global Markets, the viewer's country's, and their Communities': what /markets lists. */
function visibleTo(viewerId: string | null, country: string | null, includePublic = false) {
  const visible = [eq(markets.scope, "global")];
  if (includePublic) visible.push(eq(communities.visibility, "public"));
  if (country) visible.push(and(eq(markets.scope, "country"), eq(markets.country, country))!);
  if (viewerId) {
    visible.push(
      and(
        eq(markets.scope, "community"),
        sql`exists (
          select 1 from ${memberships}
          where ${memberships.communityId} = ${markets.communityId}
            and ${memberships.builderId} = ${viewerId}
        )`,
      )!,
    );
  }
  return or(...visible);
}

export async function openMarketsFor(
  viewerId: string | null,
  country: string | null,
): Promise<MarketSummary[]> {
  const rows = await db
    .select(marketColumns)
    .from(markets)
    .leftJoin(communities, eq(communities.id, markets.communityId))
    .where(
      and(eq(markets.status, "open"), lte(markets.opensAt, sql`now()`), gt(markets.closesAt, sql`now()`), visibleTo(viewerId, country)),
    )
    .orderBy(asc(markets.closesAt));

  return summarize(rows);
}

/** Visitors can read public community markets. Only members can buy in them. */
export async function marketDirectory(viewerId: string | null, country: string | null) {
  const rows = await db
    .select(marketColumns)
    .from(markets)
    .leftJoin(communities, eq(communities.id, markets.communityId))
    .where(and(
      visibleTo(viewerId, country, true),
      inArray(markets.status, ["open", "closed"]),
      lte(markets.opensAt, sql`now()`),
    ))
    .orderBy(asc(markets.closesAt), asc(markets.id));
  return summarize(rows);
}

/** A settled Market as the "recently settled" list shows it: who won and who got paid. */
export interface SettledMarket {
  id: string;
  question: string;
  status: "resolved" | "voided";
  scope: MarketScope;
  communityName: string | null;
  resolvesAt: Date;
  winnerLabel: string | null;
  /** Credits paid to winning shares, or refunded on a void. */
  paidOut: number;
  /** Builders who got a payout or a refund. */
  paidBuilders: number;
  /** Builders who traded it at all. */
  traders: number;
}

/*
  The latest settled Markets the viewer can see, traded ones only: a Market
  nobody bet on settled into silence and is not news. Literal table names in
  the subqueries for the same reason as `betsFor`.
*/
export async function recentlySettledFor(
  viewerId: string | null,
  country: string | null,
  limit = 6,
): Promise<SettledMarket[]> {
  const rows = await db
    .select({
      id: markets.id,
      question: markets.question,
      status: markets.status,
      scope: markets.scope,
      communityName: communities.name,
      resolvesAt: markets.resolvesAt,
      winnerLabel: sql<string | null>`(select o.label from outcomes o where o.id = markets.winning_outcome_id)`,
      paidOut: sql<number>`coalesce((
        select sum(l.delta) from credit_ledger l
        where l.ref_id = 'market:' || markets.id::text and l.reason in ('payout', 'refund')
      ), 0)::double precision`,
      paidBuilders: sql<number>`(
        select count(*) from credit_ledger l
        where l.ref_id = 'market:' || markets.id::text and l.reason in ('payout', 'refund')
      )::int`,
      traders: sql<number>`(
        select count(distinct t.builder_id) from trades t where t.market_id = markets.id
      )::int`,
    })
    .from(markets)
    .leftJoin(communities, eq(communities.id, markets.communityId))
    .where(
      and(
        inArray(markets.status, ["resolved", "voided"]),
        visibleTo(viewerId, country, true),
      ),
    )
    .orderBy(desc(markets.resolvesAt))
    .limit(limit);

  return rows.map((row) => ({
    ...row,
    status: row.status as SettledMarket["status"],
    paidOut: Number(row.paidOut),
    paidBuilders: Number(row.paidBuilders),
    traders: Number(row.traders),
  }));
}

/** A Community's own open Markets, for the panel on /c/:slug. */
export async function openMarketsForCommunity(communityId: string): Promise<MarketSummary[]> {
  const rows = await db
    .select(marketColumns)
    .from(markets)
    .leftJoin(communities, eq(communities.id, markets.communityId))
    .where(and(eq(markets.communityId, communityId), eq(markets.status, "open"), lte(markets.opensAt, sql`now()`), gt(markets.closesAt, sql`now()`)))
    .orderBy(asc(markets.closesAt));

  return summarize(rows);
}

export interface MarketDetail extends MarketSummary {
  tape: TradeRow[];
  unlisted: boolean;
  communityId: string | null;
  type: string;
  params: MarketParams;
  winningOutcomeId: string | null;
  /** Set while settling waits on a quarantine review, cleared once it settles. */
  holdUntil: Date | null;
  /** Why the Market is held or voided, in the words the resolver wrote. */
  resolutionNote: string | null;
}

/**
 * Read the current book and its fills in one Postgres snapshot. A fill
 * between two reads would otherwise be undone from the wrong book.
 */
export async function marketById(id: string, historyLimit = 0): Promise<MarketDetail | null> {
  const [record] = await db
    .select({
      ...marketColumns,
      communityId: markets.communityId,
      type: markets.type,
      params: markets.params,
      winningOutcomeId: markets.winningOutcomeId,
      holdUntil: markets.holdUntil,
      resolutionNote: markets.resolutionNote,
      unlisted: sql<boolean>`coalesce(communities.visibility = 'unlisted', false)`,
      book: sql<Omit<OutcomePrice, "price">[]>`(
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', o.id, 'label', o.label, 'sharesOutstanding', o.shares_outstanding
        ) order by o.sort), '[]'::jsonb) from outcomes o where o.market_id = markets.id
      )`,
      tape: sql<TradeRow[]>`(
        select coalesce(jsonb_agg(f order by f."createdAt" desc, f.id desc), '[]'::jsonb) from (
          select t.id, b.handle, t.outcome_id as "outcomeId", t.side, t.shares, t.credits,
            t.price_after as "priceAfter", t.created_at as "createdAt"
          from trades t join builders b on b.id = t.builder_id
          where t.market_id = markets.id order by t.created_at desc, t.id desc
          limit ${historyLimit}
        ) f
      )`,
    })
    .from(markets)
    .leftJoin(communities, eq(communities.id, markets.communityId))
    .where(eq(markets.id, id))
    .limit(1);
  if (!record) return null;
  const { book, ...row } = record;
  return { ...row, outcomes: priceBook(book, row.b) };
}

export interface ViewerPosition {
  outcomeId: string;
  shares: number;
  costBasis: number;
}

/** Only ever called for the viewer themselves: what someone holds is their business. */
export async function positionsIn(marketId: string, builderId: string): Promise<ViewerPosition[]> {
  return db
    .select({
      outcomeId: positions.outcomeId,
      shares: positions.shares,
      costBasis: positions.costBasis,
    })
    .from(positions)
    .where(and(eq(positions.marketId, marketId), eq(positions.builderId, builderId), gt(positions.shares, 0)));
}

/** One outcome a Builder holds on a Market, by label. */
export interface BetHolding {
  outcomeId: string;
  label: string;
  shares: number;
  costBasis: number;
}

/** One Builder's bet on one Market: what went in, what came back, where it stands. */
export interface BetRow extends BetFlows {
  marketId: string;
  question: string;
  status: MarketStatus;
  closesAt: Date;
  resolvesAt: Date;
  state: BetState;
  /** Realised result once settled; null while the Market can still move. */
  net: number | null;
  winnerLabel: string | null;
  /** Outcomes still held, which is what pays if the Market settles on one. */
  holdings: BetHolding[];
}

/*
  Every Market a Builder has traded, newest close first, with the flows that
  decide its result. Buys and sells come from the trade tape; what settling paid
  comes from the ledger rows keyed by `market:<id>`. Only ever called for the
  Builder themselves, like `positionsIn`.
*/
export async function betsFor(
  builderId: string,
  options: { limit?: number; marketId?: string; now?: Date } = {},
): Promise<BetRow[]> {
  const { limit = 50, marketId, now = new Date() } = options;
  /*
    Spelled out with table names rather than interpolated columns: a column in a
    select projection renders unqualified, and inside this subquery `id` would
    quietly bind to the ledger's own id (see lib/trade-store.ts).
  */
  const paid = sql<number>`coalesce((
    select sum(l.delta) from credit_ledger l
    where l.builder_id = ${builderId}
      and l.ref_id = 'market:' || markets.id::text
      and l.reason in ('payout', 'refund')
  ), 0)::double precision`;

  const rows = await db
    .select({
      marketId: markets.id,
      question: markets.question,
      status: markets.status,
      closesAt: markets.closesAt,
      resolvesAt: markets.resolvesAt,
      winningOutcomeId: markets.winningOutcomeId,
      bought: sql<number>`coalesce(sum(trades.credits) filter (where trades.side = 'buy'), 0)::double precision`,
      sold: sql<number>`coalesce(sum(trades.credits) filter (where trades.side = 'sell'), 0)::double precision`,
      paid,
    })
    .from(trades)
    .innerJoin(markets, eq(markets.id, trades.marketId))
    .where(and(eq(trades.builderId, builderId), marketId ? eq(markets.id, marketId) : undefined))
    .groupBy(markets.id)
    .orderBy(desc(markets.closesAt))
    .limit(limit);
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.marketId);
  const [held, winners] = await Promise.all([
    db
      .select({
        marketId: positions.marketId,
        outcomeId: positions.outcomeId,
        label: outcomes.label,
        shares: positions.shares,
        costBasis: positions.costBasis,
      })
      .from(positions)
      .innerJoin(outcomes, eq(outcomes.id, positions.outcomeId))
      .where(
        and(
          eq(positions.builderId, builderId),
          inArray(positions.marketId, ids),
          gt(positions.shares, 0),
        ),
      )
      .orderBy(asc(outcomes.sort)),
    db
      .select({ id: outcomes.id, label: outcomes.label })
      .from(outcomes)
      .innerJoin(markets, eq(markets.winningOutcomeId, outcomes.id))
      .where(inArray(markets.id, ids)),
  ]);
  const winnerLabels = new Map(winners.map((row) => [row.id, row.label]));

  return rows.map((row) => {
    const flows = { bought: Number(row.bought), sold: Number(row.sold), paid: Number(row.paid) };
    const state = betState(row.status, row.closesAt, flows, now);
    return {
      marketId: row.marketId,
      question: row.question,
      status: row.status,
      closesAt: row.closesAt,
      resolvesAt: row.resolvesAt,
      ...flows,
      state,
      net: isSettled(state) ? betNet(flows) : null,
      winnerLabel: row.winningOutcomeId ? (winnerLabels.get(row.winningOutcomeId) ?? null) : null,
      holdings: held
        .filter((holding) => holding.marketId === row.marketId)
        .map(({ outcomeId, label, shares, costBasis }) => ({ outcomeId, label, shares, costBasis })),
    };
  });
}

export interface TradeRow {
  id: string;
  handle: string;
  outcomeId: string;
  side: "buy" | "sell";
  shares: number;
  credits: number;
  priceAfter: number;
  createdAt: string;
}

export const TRADE_PAGE_SIZE = 25;
export const PRICE_HISTORY_LIMIT = 400;

/** The Communities a Builder may open a Market in: the ones they are in. */
export async function communitiesForBuilder(builderId: string) {
  return db
    .select({ id: communities.id, slug: communities.slug, name: communities.name })
    .from(memberships)
    .innerJoin(communities, eq(communities.id, memberships.communityId))
    .where(eq(memberships.builderId, builderId))
    .orderBy(asc(communities.name));
}

/** Members decide `b` (ADR 0002), so creation counts them before fixing it. */
export async function memberCount(communityId: string): Promise<number> {
  const [row] = await db
    .select({ members: sql<number>`count(*)::int` })
    .from(memberships)
    .where(eq(memberships.communityId, communityId));
  return row?.members ?? 0;
}

/** Global Markets have no Community to size, so liquidity is counted over everyone. */
/**
 * Median Credit balance of a Market's audience: a Community's members, one
 * country's Builders, or everyone. Sizes a new Market's depth (ADR 0008).
 */
export async function medianBalance(
  audience: { communityId: string } | { country: string } | { global: true },
): Promise<number> {
  const where =
    "communityId" in audience
      ? sql`exists (
          select 1 from ${memberships}
          where ${memberships.communityId} = ${audience.communityId}
            and ${memberships.builderId} = ${builders.id}
        )`
      : "country" in audience
        ? eq(builders.country, audience.country)
        : undefined;
  const [row] = await db
    .select({
      median: sql<number>`coalesce(percentile_cont(0.5) within group (order by ${builders.creditBalance}), 0)::double precision`,
    })
    .from(builders)
    .where(where);
  return Number(row?.median ?? 0);
}

export async function builderCount(country?: string | null): Promise<number> {
  const [row] = await db
    .select({ builders: sql<number>`count(*)::int` })
    .from(builders)
    .where(country ? eq(builders.country, country) : undefined);
  return row?.builders ?? 0;
}

/** Private scoring input. Stable order lets creation detect changes since the preview. */
export async function countryMarketRoster(country: string, reader: Pick<typeof db, "select"> = db): Promise<string[]> {
  const rows = await reader.select({ id: builders.id }).from(builders)
    .where(eq(builders.country, country)).orderBy(asc(builders.id));
  return rows.map(({ id }) => id);
}

/** Prefer participation over fill count, so repeated trades by one builder cannot rank a market. */
export async function featuredOpenMarket(now = new Date()): Promise<MarketSummary | null> {
  const [row] = await db
    .select(marketColumns)
    .from(markets)
    .leftJoin(communities, eq(communities.id, markets.communityId))
    .where(and(
      eq(markets.status, "open"),
      lte(markets.opensAt, now),
      gt(markets.closesAt, now),
      or(eq(markets.scope, "global"), eq(communities.visibility, "public")),
    ))
    .orderBy(desc(marketColumns.traders), asc(markets.closesAt), asc(markets.id))
    .limit(1);
  return row ? (await summarize([row]))[0] : null;
}

/** Public homepage stats. The weekly token total comes from the world board. */
export interface SiteStats {
  buildersConnected: number;
  openMarkets: number;
  creditsInPlay: number;
}

/*
  Cached for a Sync Slot, like the boards: the landing page is the one page
  every stranger loads, and it should not be the one that wakes the database.
*/
export const cachedSiteStats = unstable_cache(
  async (): Promise<SiteStats> => {
    const [[connected], [open], [staked]] = await Promise.all([
      db
        .select({ n: sql<number>`count(distinct ${devices.builderId})::int` })
        .from(devices)
        .where(isNull(devices.revokedAt)),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(markets)
        .where(and(eq(markets.status, "open"), lte(markets.opensAt, sql`now()`), gt(markets.closesAt, sql`now()`))),
      db
        .select({ credits: sql<number>`coalesce(sum(${positions.costBasis}), 0)::double precision` })
        .from(positions)
        .innerJoin(markets, eq(markets.id, positions.marketId))
        .where(eq(markets.status, "open")),
    ]);

    return {
      buildersConnected: Number(connected?.n ?? 0),
      openMarkets: Number(open?.n ?? 0),
      creditsInPlay: Number(staked?.credits ?? 0),
    };
  },
  ["site-stats"],
  { revalidate: SYNC_SLOT_HOURS * 3600, tags: ["leaderboard"] },
);

export interface ModelBurnDay {
  day: string;
  model: string;
  tokens: number;
}

/**
 * The Season the landing hero chart covers. A month has enough days for a lead
 * to change hands, and it is one of the Seasons the Leaderboards already use.
 */
export const MODEL_BURN_SEASON = "month" satisfies Period;

/**
 * Global tokens per model and UTC day from `start` to `end`, for the landing
 * hero. Every model is returned: the mapper in landing.ts picks the leaders,
 * and the total has to count the models it leaves out.
 */
export async function globalModelBurnDays(start: string, end: string): Promise<ModelBurnDay[]> {
  const tokens = sql<number>`sum(
    ${usageDays.inputTokens} + ${usageDays.cachedInputTokens} + ${usageDays.cacheWriteTokens}
    + ${usageDays.outputTokens} + ${usageDays.reasoningTokens}
  )`;

  const rows = await db
    .select({ day: usageDays.day, model: usageDays.model, tokens })
    .from(usageDays)
    .where(
      and(
        gte(usageDays.day, start),
        lte(usageDays.day, end),
        isNull(usageDays.duplicateOfDeviceId),
        sql`${usageDays.trustLevel} <> 'quarantined'`,
      ),
    )
    .groupBy(usageDays.day, usageDays.model)
    .orderBy(asc(usageDays.day));

  return rows.map((row) => ({ day: row.day, model: row.model, tokens: Number(row.tokens) }));
}

/*
  The Season's dates are arguments, so they are part of the cache key. A new
  month gets a new entry at once, instead of showing the last month's rows
  until the entry expires.
*/
const cachedModelBurnDays = unstable_cache(
  async (start: string, end: string) => globalModelBurnDays(start, end),
  ["global-model-burn-days"],
  { revalidate: SYNC_SLOT_HOURS * 3600, tags: ["leaderboard"] },
);

export function cachedGlobalModelBurnDays(now = new Date()): Promise<ModelBurnDay[]> {
  const season = periodRange(MODEL_BURN_SEASON, now);
  return cachedModelBurnDays(season.start!, season.end);
}

/** Seven calendar days keeps a daily race close to what people are using now. */
export const MODEL_RANKING_WINDOW_DAYS = 7;

export function modelRankingSince(now: Date): string {
  const start = now.getTime() - (MODEL_RANKING_WINDOW_DAYS - 1) * 86_400_000;
  return new Date(start).toISOString().slice(0, 10);
}

/*
  The models a Model Race runs on: the most burnt over the last seven UTC days, in
  scope. Only models eligible for settlement can occupy a named slot.
*/
export async function modelsInPlay(
  limit: number,
  country: string | null = null,
  now: Date = new Date(),
): Promise<string[]> {
  const rows = await db.execute<{ model: string }>(sql`
    with counted as (${competitiveUsage(modelRankingSince(now), now.toISOString().slice(0, 10))})
    select c.model
    from counted c join builders b on b.id = c.builder_id
    ${country ? sql`where b.country = ${country}` : sql``}
    group by c.model
    order by sum(c.tokens) desc, c.model
    limit ${limit}
  `);
  return rows.rows.map((row) => row.model);
}

/** A Community as the template forms and the weekly job both need it. */
export interface CommunityForMarkets {
  id: string;
  slug: string;
  name: string;
  ownerId: string;
  membersCanCreate: boolean;
  /** Ranked by recent Usage: a Top Burner names the first few and pools the rest. */
  members: MemberSnapshot[];
}

/** How far back Usage is read when ranking members for a Top Burner. */
export const RANKING_WINDOW_DAYS = 28;

function rankingSince(now: Date): string {
  return new Date(now.getTime() - RANKING_WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
}

/*
  Communities with their members already ranked, in one query. Ranking is by
  Usage cost over the last few weeks, because a Top Burner names only the first
  seven members and pools the rest under "someone else": the order decides who
  is worth a price of their own, and recent burn is the honest guess.
*/
export async function communitiesForMarkets(
  options: { builderId?: string; now?: Date } = {},
): Promise<CommunityForMarkets[]> {
  const since = rankingSince(options.now ?? new Date());
  const mine = options.builderId
    ? sql`exists (
        select 1 from ${memberships}
        where ${memberships.communityId} = ${communities.id}
          and ${memberships.builderId} = ${options.builderId}
      )`
    : undefined;
  const burn = sql`coalesce(sum(${builderDays.verifiedCostUsd}) filter (
    where ${builderDays.trustLevelMin} <> 'quarantined'
  ), 0)`;

  const rows = await db
    .select({
      id: communities.id,
      slug: communities.slug,
      name: communities.name,
      ownerId: communities.ownerId,
      membersCanCreate: communities.marketsMembersCanCreate,
      builderId: builders.id,
      handle: builders.handle,
    })
    .from(communities)
    .innerJoin(memberships, eq(memberships.communityId, communities.id))
    .innerJoin(builders, eq(builders.id, memberships.builderId))
    .leftJoin(builderDays, and(eq(builderDays.builderId, builders.id), gte(builderDays.day, since)))
    .where(mine)
    .groupBy(
      communities.id,
      communities.slug,
      communities.name,
      communities.ownerId,
      communities.marketsMembersCanCreate,
      builders.id,
      builders.handle,
    )
    .orderBy(asc(communities.name), desc(burn), asc(builders.handle));

  const grouped = new Map<string, CommunityForMarkets>();
  for (const row of rows) {
    const community = grouped.get(row.id) ?? { ...row, members: [] };
    community.members.push({ builderId: row.builderId, handle: row.handle });
    grouped.set(row.id, community);
  }
  return [...grouped.values()];
}
