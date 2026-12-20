"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatPeriodShort, periodClosesAt, type MarketTemplate, type MemberSnapshot } from "@tokenburnmarket/core";
import { Avatar, Emblem } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Glyph, type GlyphName } from "@/components/ui/glyph";
import { SectionHead } from "@/components/ui/page";
import type { Country } from "@/lib/countries";
import { PERIOD_CHOICES, TEMPLATE_CARDS, periodForChoice, type PeriodChoice } from "@/lib/market-templates";
import { MIN_OPEN_MINUTES } from "@/lib/markets";
import { createMarket, type CreateMarketState } from "./actions";
import { MarketPreview } from "./market-preview";
import { previewMarket, type FormCommunity, type RaceField } from "./preview";

const icons: Record<MarketTemplate, GlyphName> = {
  head_to_head: "versus", top_burner: "flame", threshold: "target", model_race: "chip",
};

const field = "h-12 w-full min-w-0 truncate rounded-(--radius-control) border border-border-strong bg-surface-sunken pr-3 pl-11 text-base font-medium text-foreground hover:border-subtle sm:text-sm";
const idle: CreateMarketState = { status: "idle" };

function MemberPicker({ name, label, members, selected, onChange }: {
  name: string;
  label: string;
  members: MemberSnapshot[];
  selected: MemberSnapshot;
  onChange: (id: string) => void;
}) {
  return (
    <label className="min-w-0">
      <span className="type-label">{label}</span>
      <span className="relative mt-2 block">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center">
          <Avatar handle={selected.handle} size={22} />
        </span>
        <select id={name} name={name} required value={selected.builderId} onChange={(event) => onChange(event.target.value)} className={field}>
          {members.map((member) => <option key={member.builderId} value={member.builderId}>@{member.handle}</option>)}
        </select>
      </span>
    </label>
  );
}

export function TemplateForm({ initialTemplate, initialCommunityId, communities, race, now }: {
  initialTemplate: MarketTemplate;
  initialCommunityId?: string;
  communities: FormCommunity[];
  race?: RaceField & { countries: Country[] };
  now: Date;
}) {
  const router = useRouter();
  const [refreshing, refresh] = useTransition();
  const [state, action, pending] = useActionState(createMarket, idle);
  const [edited, setEdited] = useState(false);
  const [template, setTemplate] = useState(initialTemplate);
  const [communityId, setCommunityId] = useState(initialCommunityId ?? "");
  const [picks, setPicks] = useState<string[]>([]);
  const [amount, setAmount] = useState("50");
  const [preferredWeek, setWeek] = useState<PeriodChoice>("this_week");

  const community = communities.find((row) => row.id === communityId);
  const members = community?.members ?? [];
  const first = members.find((row) => row.builderId === picks[0]) ?? members[0];
  const second = members.find((row) => row.builderId === picks[1] && row !== first) ?? members.find((row) => row !== first);
  const thisWeekEnds = periodClosesAt(periodForChoice("this_week", now));
  const tooLate = thisWeekEnds.getTime() - now.getTime() < MIN_OPEN_MINUTES * 60_000;
  const nextOnly = template === "threshold" || tooLate;
  const week = nextOnly ? "next_week" : preferredWeek;
  const period = periodForChoice(week, now);
  const preview = template === "model_race"
    ? race?.weeks[week] ?? { ok: false as const, error: "Only admins can open model races." }
    : previewMarket({ template, community, first, second, amount, period, now });
  const selected = TEMPLATE_CARDS.find((card) => card.template === template);
  const feedback = !pending && !edited && state.status === "error" ? state : null;

  function changeRegion(code: string) {
    const query = new URLSearchParams({ template: "model_race", where: code });
    if (community) query.set("community", community.slug);
    refresh(() => router.replace(`/markets/new?${query}`, { scroll: false }));
  }

  return (
    <form action={action} onChange={() => setEdited(true)} onSubmit={() => setEdited(false)}
      className="mt-8 grid min-w-0 items-start gap-7 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)] lg:gap-9">
      <section className="min-w-0">
        <SectionHead title="Market setup" icon="market" />
        <fieldset className="panel min-w-0 space-y-6 p-4 sm:p-6" disabled={pending || refreshing}>
          <legend className="sr-only">Market setup</legend>
          <fieldset className="min-w-0">
            <legend className="type-label">Question type</legend>
            <div className={`segmented mt-2 grid w-full ${race ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}>
              {TEMPLATE_CARDS.filter((card) => !card.adminOnly || race).map((card) => {
                const unavailable = !card.adminOnly && !communities.length;
                return (
                  <label key={card.template}
                    className={`min-h-20 min-w-0 flex-col px-1 py-2 text-center leading-tight ${unavailable ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}>
                    <input type="radio" name="template" value={card.template} checked={template === card.template}
                      disabled={unavailable} onChange={() => setTemplate(card.template)} className="sr-only" />
                    <Glyph name={icons[card.template]} size={20} className={template === card.template ? "text-primary" : ""} />
                    <span className="text-[.8rem] sm:text-sm">{card.title}</span>
                  </label>
                );
              })}
            </div>
            <p className="mt-3 text-sm text-muted">{selected?.blurb}</p>
            {!communities.length && (
              <p className="mt-2 text-sm text-muted">Other questions need a{" "}
                <Link className="inline-link" href="/communities">community</Link> with at least two members.
              </p>
            )}
          </fieldset>

          {template === "model_race" && race ? (
            <div>
              <label className="type-label" htmlFor="where">Region</label>
              <div className="relative mt-2">
                <Glyph name="globe" className="pointer-events-none absolute top-3.5 left-3 text-muted" size={20} />
                <select id="where" name="where" value={race.country?.code ?? "global"} className={field}
                  onChange={(event) => changeRegion(event.target.value)}>
                  <option value="global">Worldwide</option>
                  {race.countries.map((country) => <option key={country.code} value={country.code}>{country.name}</option>)}
                </select>
              </div>
              <p className="mt-2 text-sm text-muted">Verified token use in this region over the last seven days determines the lineup. Any signed-in builder can trade.</p>
            </div>
          ) : (
            <div>
              <label className="type-label" htmlFor="communityId">Community</label>
              <div className="relative mt-2">
                <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center">
                  {community ? <Emblem seed={community.slug} size={23} /> : <Glyph name="users" />}
                </span>
                <select id="communityId" name="communityId" required value={community?.id ?? ""} className={field}
                  onChange={(event) => { setCommunityId(event.target.value); setPicks([]); }}>
                  {!community && <option value="" disabled>Choose a community</option>}
                  {communities.map((team) => (
                    <option key={team.id} value={team.id}>{team.name} · {team.members.length} members</option>
                  ))}
                </select>
              </div>
              <p className="mt-2 text-sm text-muted">{community
                ? "Only members can buy shares. Anyone with the link can see the market."
                : "That community is unavailable. Pick one with at least two members where you can open markets."}</p>
            </div>
          )}

          {first && second && (template === "head_to_head" || template === "threshold") && (
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              <MemberPicker name={template === "threshold" ? "builderId" : "builderA"}
                label={template === "threshold" ? "Builder" : "First builder"} members={members} selected={first}
                onChange={(id) => setPicks([id, id === second.builderId ? first.builderId : second.builderId])} />
              {template === "head_to_head" ? (
                <MemberPicker name="builderB" label="Second builder" members={members} selected={second}
                  onChange={(id) => setPicks([id === first.builderId ? second.builderId : first.builderId, id])} />
              ) : (
                <label className="min-w-0">
                  <span className="type-label">Target in USD</span>
                  <span className="relative mt-2 block">
                    <span className="type-data pointer-events-none absolute inset-y-0 left-4 flex items-center text-muted" aria-hidden>$</span>
                    <input id="costUsd" name="costUsd" type="number" inputMode="decimal" min="0.01" max="1000000" step="0.01" required
                      value={amount} onChange={(event) => setAmount(event.target.value)} className={`${field} type-data`} />
                  </span>
                </label>
              )}
            </div>
          )}

          <fieldset className="min-w-0">
            <legend className="type-label">Usage week · UTC</legend>
            <div className="segmented mt-2 grid w-full grid-cols-2">
              {PERIOD_CHOICES.map((choice) => {
                const disabled = nextOnly && choice === "this_week";
                return (
                  <label key={choice} className={`min-w-0 flex-col gap-1 px-2 py-2 text-center ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}>
                    <input className="sr-only" type="radio" name="period" value={choice}
                      checked={choice === week} disabled={disabled} onChange={() => setWeek(choice)} />
                    <span>{choice === "this_week" ? "This week" : "Next week"}</span>
                    <span className="type-data text-xs text-muted">{formatPeriodShort(periodForChoice(choice, now))}</span>
                  </label>
                );
              })}
            </div>
            {template === "threshold" ? (
              <p className="mt-2 text-sm text-muted">{tooLate
                ? "The window to open a threshold has closed. Try again on Monday at 00:00 UTC."
                : "One target per builder each week across all communities. Trading closes when the week starts."}</p>
            ) : tooLate ? (
              <p className="mt-2 text-sm text-muted">This week has less than {MIN_OPEN_MINUTES} minutes left for trading.</p>
            ) : template !== "model_race" && (
              <p className="mt-2 text-sm text-muted">{template === "head_to_head"
                ? "Each pair can race once a week across all communities."
                : "Each community can host one Top Burner per week. Identical rosters share that limit."}</p>
            )}
          </fieldset>
        </fieldset>
        <p className="mt-4 flex items-start gap-2 text-sm text-muted">
          <Glyph name="info" size={16} className="mt-0.5 shrink-0" />
          <span>Verified usage passes receipt checks. Local history can still be altered.{" "}
            <Link href="/docs/verification" className="text-foreground underline decoration-border-strong hover:text-primary-text">How checks work</Link>
          </span>
        </p>
      </section>

      <section className="min-w-0" aria-busy={refreshing}>
        <SectionHead title="Market preview" icon="trend" />
        <div className="panel p-4 sm:p-6">
          {refreshing ? (
            <p role="status" className="text-sm text-muted">Checking current data…</p>
          ) : preview.ok ? (
            <>
              <input type="hidden" name="preview" value={preview.value.terms} />
              <MarketPreview plan={preview.value} />
            </>
          ) : (
            <p role="status" className="text-sm text-muted">{preview.error}</p>
          )}
          {feedback && (
            <p role="alert" className={`mt-4 text-sm ${feedback.existingMarketId ? "text-primary-text" : "text-destructive"}`}>
              {Object.values(feedback.fieldErrors ?? {})[0] ?? feedback.message}
            </p>
          )}
          {feedback?.existingMarketId ? (
            <Button as={Link} href={`/m/${feedback.existingMarketId}`} className="mt-6 min-h-12 w-full">
              View existing market <Glyph name="arrow" />
            </Button>
          ) : feedback?.refreshRequired ? (
            <Button type="button" className="mt-6 min-h-12 w-full" onClick={() => {
              setEdited(true);
              refresh(() => router.refresh());
            }}>Refresh preview</Button>
          ) : (
            <Button type="submit" className="mt-6 min-h-12 w-full" disabled={pending || refreshing || !preview.ok}>
              {pending ? "Opening…" : <>Open market <Glyph name="arrow" /></>}
            </Button>
          )}
        </div>
      </section>
    </form>
  );
}
