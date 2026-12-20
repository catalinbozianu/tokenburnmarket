import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { Button } from "@/components/ui/button";
import { Glyph } from "@/components/ui/glyph";
import { EmptyState, TextLink } from "@/components/ui/page";
import { isAdmin } from "@/lib/admin";
import { countries, countryByCode } from "@/lib/countries";
import { communitiesForMarkets } from "@/lib/market-queries";
import { TEMPLATE_CARDS } from "@/lib/market-templates";
import { racePreview } from "./race-preview";
import { TemplateForm } from "./template-form";

export const metadata: Metadata = {
  title: "Open a market",
  description: "Set up a weekly prediction market and review its opening prices and settlement rules.",
  robots: { index: false, follow: false },
};

export default async function NewMarketPage({ searchParams }: PageProps<"/markets/new">) {
  const [session, query] = await Promise.all([auth(), searchParams]);
  const slug = typeof query.community === "string" ? query.community.toLowerCase() : "";
  const requested = TEMPLATE_CARDS.find((card) => card.template === query.template);
  const country = typeof query.where === "string" ? countryByCode(query.where) : undefined;
  if (!session?.user?.id) {
    const params = new URLSearchParams();
    if (slug) params.set("community", slug);
    if (requested) params.set("template", requested.template);
    if (country) params.set("where", country.code);
    const next = params.size ? `/markets/new?${params}` : "/markets/new";
    redirect(`/signin?next=${encodeURIComponent(next)}`);
  }

  const builderId = session.user.id;
  const admin = isAdmin(session.user.handle);
  const now = new Date();
  const [mine, race] = await Promise.all([
    communitiesForMarkets({ builderId, now }),
    admin ? racePreview(country, now) : undefined,
  ]);
  const permitted = mine.filter((team) => team.membersCanCreate || team.ownerId === builderId || admin);
  const eligible = permitted.filter((team) => team.members.length >= 2);
  const selected = eligible.find((team) => team.slug === slug);
  const solo = permitted.find((team) => team.slug === slug) ?? permitted[0];
  const template = requested && (admin || !requested.adminOnly)
    ? requested.template
    : eligible.length ? "head_to_head" : "model_race";

  return (
    <div className="shell page">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/markets" className="eyebrow mb-3 w-fit hover:underline">
            <Glyph name="back" size={16} />Prediction markets
          </Link>
          <h1 className="type-title">Open a market</h1>
          <p className="page-intro">Pick a weekly question and review the opening prices. Creating a market costs no credits.</p>
        </div>
        <TextLink href="/docs/markets">How markets work</TextLink>
      </header>

      {!admin && !eligible.length ? (
        <div className="mt-8">
          <EmptyState icon="users" title={solo ? "Invite a second builder" : "Find a community to trade with"}>
            {solo ? (
              <>
                <p>Markets need at least two members. Share the invite link for {solo.name} to bring someone in.</p>
                <Button as={Link} href={`/c/${solo.slug}#invite`} className="mt-5">
                  <Glyph name="link" />Get invite link
                </Button>
              </>
            ) : (
              <>
                <p>{mine.length
                  ? "Your communities only let owners open markets. Ask an owner to allow member markets or start your own team."
                  : "Join a community by invite, or start one and invite a second builder."}</p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <Button as={Link} href="/communities/new">Start a community</Button>
                  <Button as={Link} href="/communities" variant="secondary">Browse communities</Button>
                </div>
              </>
            )}
          </EmptyState>
        </div>
      ) : (
        <TemplateForm
          initialTemplate={eligible.length ? template : "model_race"}
          initialCommunityId={selected?.id ?? (slug ? "" : eligible[0]?.id)}
          communities={eligible.map(({ id, slug, name, members }) => ({ id, slug, name, members }))}
          race={race ? { countries, ...race } : undefined}
          now={now}
        />
      )}
    </div>
  );
}
