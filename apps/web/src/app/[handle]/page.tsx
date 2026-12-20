import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { BetsPanel } from "@/components/markets/bets-panel";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Glyph } from "@/components/ui/glyph";
import { ShareLink } from "@/components/ui/share-link";
import { UsagePanel } from "@/components/usage/usage-panel";
import { builderByHandle, handleFromSegment } from "@/lib/builders";
import { countryByCode } from "@/lib/countries";
import { formatCredits } from "@/lib/credits";
import { betsFor } from "@/lib/market-queries";
import { profileTitle } from "@/lib/share-cards";
import { parseUsageWindow } from "@/lib/usage";
import { builderUsage, builderUsageHistory, cachedBurnSeasons } from "@/lib/usage-queries";

async function load(segment: string) {
  const handle = handleFromSegment(decodeURIComponent(segment));
  return handle ? builderByHandle(handle) : null;
}

export async function generateMetadata({ params }: PageProps<"/[handle]">): Promise<Metadata> {
  const builder = await load((await params).handle);
  if (!builder) return { title: "Not found" };

  const burn = await cachedBurnSeasons(builder.id);
  const title = profileTitle(builder.handle, burn.weekCostUsd);
  const description = `${builder.handle} on tokenburnmarket. Agent usage, play credits and market results.`;
  const path = `/@${builder.handle}`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "profile", url: path, title, description },
    twitter: { card: "summary_large_image", title, description },
  };
}

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export default async function BuilderProfile({ params, searchParams }: PageProps<"/[handle]">) {
  const builder = await load((await params).handle);
  if (!builder) notFound();

  const windowDays = parseUsageWindow((await searchParams).days);
  const region = countryByCode(builder.country);
  const isOwner = (await auth())?.user?.id === builder.id;
  const [usage, history, bets] = await Promise.all([
    builderUsage(builder.id, { days: windowDays, includeQuarantined: isOwner }),
    builderUsageHistory(builder.id),
    // Only the aggregate record is public. Individual positions stay in the owner view.
    betsFor(builder.id, { limit: 200 }),
  ]);

  return (
    <div className="shell page">
      <header className="flex flex-wrap items-center justify-between gap-5">
        <div className="flex min-w-0 items-center gap-4 sm:gap-5">
          <Avatar handle={builder.handle} url={builder.avatarUrl} size={72} />
          <div className="min-w-0">
            <h1 className="type-title">{builder.handle}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[.84rem] text-muted">
              <span>Joined {dateFormat.format(builder.createdAt)}</span>
              {region && (
                <Link href={`/leaderboard/${region.code.toLowerCase()}`} className="inline-flex items-center gap-1.5 hover:text-primary-text">
                  <Glyph name="globe" size={15} />{region.name}
                </Link>
              )}
              {builder.xHandle && (
                <a className="inline-flex items-center gap-1 hover:text-primary-text" href={`https://x.com/${builder.xHandle}`}
                  rel="me noreferrer" target="_blank">
                  @{builder.xHandle} on X<Glyph name="upRight" size={14} />
                </a>
              )}
            </p>
          </div>
        </div>
        <div className="flex min-w-0 flex-wrap gap-2">
          <ShareLink />
          {isOwner && <Button as={Link} href="/settings#profile" variant="secondary">Edit profile</Button>}
        </div>
      </header>

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,1.9fr)_minmax(19rem,1fr)]">
        <UsagePanel
          summary={usage}
          history={history}
          windowDays={windowDays}
          isOwner={isOwner}
          profilePath={`/@${builder.handle}`}
        />
        <aside className="flex min-w-0 flex-col gap-6">
          <section className="panel relative isolate overflow-hidden p-5 sm:p-6">
            <div className="dot-field pointer-events-none absolute inset-0 -z-10 opacity-60 [mask-image:linear-gradient(to_left,black,transparent_72%)]" aria-hidden />
            <h2 className="type-label flex items-center gap-2"><Glyph name="credits" size={17} className="text-primary" />Play credits</h2>
            <p className="mt-2 text-[2rem] leading-tight font-semibold tracking-[-.045em] wrap-anywhere text-primary-text tabular-nums">
              {formatCredits(builder.creditBalance)}
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Button as={Link} href="/markets">Browse markets<Glyph name="arrow" size={16} /></Button>
              {isOwner && <Button as={Link} href="/settings#credits" variant="ghost">Ledger</Button>}
            </div>
          </section>
          <BetsPanel bets={bets} isOwner={isOwner} handle={builder.handle} limit={6} moreHref="/markets?tab=mine" />
        </aside>
      </div>
    </div>
  );
}
