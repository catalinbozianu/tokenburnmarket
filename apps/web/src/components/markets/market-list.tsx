"use client";

import { useState } from "react";
import { Glyph } from "@/components/ui/glyph";
import { EmptyState } from "@/components/ui/page";
import type { MarketSummary } from "@/lib/market-queries";
import { MarketCard, marketAudience } from "./market-card";

const field = "h-11 max-w-full rounded-control border border-border-strong bg-surface px-3 text-sm text-foreground hover:border-subtle";

export function MarketList({ markets, now, settling }: {
  markets: MarketSummary[]; now: Date; settling: boolean;
}) {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState("all");
  const [sort, setSort] = useState("soon");
  const term = query.trim().toLowerCase();
  const matches = markets.filter((market) =>
    (scope === "all" || market.scope === scope) &&
    [market.question, marketAudience(market), ...market.outcomes.map((item) => item.label)]
      .some((value) => value.toLowerCase().includes(term)),
  );
  matches.sort((a, b) => {
    if (sort === "popular") return b.traders - a.traders;
    if (sort === "volume") return b.creditsInPlay - a.creditsInPlay;
    if (sort === "new") return b.opensAt.getTime() - a.opensAt.getTime();
    const key = settling ? "resolvesAt" : "closesAt";
    return a[key].getTime() - b[key].getTime();
  });

  return (
    <div>
      <div className="mb-5 grid grid-cols-2 gap-2 sm:flex sm:gap-3">
        <label className="relative col-span-2 flex min-w-0 flex-1 items-center">
          <Glyph name="search" className="pointer-events-none absolute left-3.5 text-subtle" />
          <input type="search" autoComplete="off" value={query} onChange={(event) => setQuery(event.target.value)}
            aria-label="Search markets" placeholder="Search questions, teams or outcomes"
            className={`${field} w-full pl-10 placeholder:text-subtle`} />
        </label>
        <select aria-label="Filter by scope" value={scope} onChange={(event) => setScope(event.target.value)} className={field}>
          <option value="all">All scopes</option>
          <option value="global">Global</option>
          <option value="community">Communities</option>
          {markets.some((market) => market.scope === "country") && <option value="country">Country</option>}
        </select>
        <select aria-label="Sort markets" value={sort} onChange={(event) => setSort(event.target.value)} className={field}>
          <option value="soon">{settling ? "Settling soon" : "Closing soon"}</option>
          <option value="popular">Most traders</option>
          <option value="volume">Credits in play</option>
          <option value="new">Newest first</option>
        </select>
      </div>
      <p className="sr-only" role="status">{matches.length} matching markets</p>
      {matches.length ? (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {matches.map((market) => <MarketCard key={market.id} market={market} now={now} />)}
        </div>
      ) : (
        <EmptyState title="No matching markets" icon="search">
          <button type="button" className="min-h-10 text-primary-text hover:underline" onClick={() => { setScope("all"); setQuery(""); }}>Clear search and filters</button>
        </EmptyState>
      )}
    </div>
  );
}
