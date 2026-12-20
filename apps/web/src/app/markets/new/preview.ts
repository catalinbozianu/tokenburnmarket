import { marketTemplateRulesText, type MarketPeriod, type MarketTemplate, type MarketTemplateParams, type MemberSnapshot } from "@tokenburnmarket/core";
import type { Country } from "@/lib/countries";
import { planTemplateMarket, type MarketPlan, type PeriodChoice } from "@/lib/market-templates";
import type { Normalized } from "@/lib/markets";

export interface FormCommunity {
  id: string;
  slug: string;
  name: string;
  members: MemberSnapshot[];
}

export interface RaceField {
  country?: Country;
  weeks: Record<PeriodChoice, Normalized<OpeningPreview>>;
}

/** Only display fields may cross from a private country race to its preview. */
export interface OpeningPreview {
  question: string;
  outcomes: { label: string; sort: number }[];
  closesAt: Date;
  resolvesAt: Date;
  rules: string;
  terms: string;
}

export function openingPreview(plan: MarketPlan, terms: string): OpeningPreview {
  return {
    question: plan.question,
    outcomes: plan.outcomes.map(({ label, sort }) => ({ label, sort })),
    closesAt: plan.closesAt,
    resolvesAt: plan.resolvesAt,
    rules: marketTemplateRulesText(plan.params),
    terms,
  };
}

/** A target is a dollar amount the form can quote exactly, down to one cent. */
export function targetAmount(value: string): number | null {
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0.01 && amount <= 1_000_000 && Number(amount.toFixed(2)) === amount
    ? amount
    : null;
}

/** The server looks everyone up again. This preview never supplies the book or its depth. */
export function previewMarket({
  template, community, first, second, amount, period, now,
}: {
  template: Exclude<MarketTemplate, "model_race">;
  community?: FormCommunity;
  first?: MemberSnapshot;
  second?: MemberSnapshot;
  amount: string;
  period: MarketPeriod;
  now: Date;
}): Normalized<OpeningPreview> {
  if (!community || !first || !second) {
    return { ok: false, error: "Choose an eligible community to see the opening prices." };
  }
  const scope = {
    kind: "community" as const, communityId: community.id, communityName: community.name,
  };
  let params: MarketTemplateParams;
  if (template === "threshold") {
    const costUsd = targetAmount(amount);
    if (costUsd === null) {
      return { ok: false, error: "Enter a target between $0.01 and $1,000,000 with up to two decimals." };
    }
    params = { template, scope, period, threshold: { ...first, costUsd } };
  } else if (template === "head_to_head") {
    params = { template, scope, period, pair: [first, second] };
  } else {
    params = { template, scope, period };
  }
  const plan = planTemplateMarket({ params, members: community.members, audience: community.members.length }, now);
  return plan.ok ? { ok: true, value: openingPreview(plan.value, previewTerms(plan.value)) } : plan;
}

/** A date rollover or roster change must not silently open a different question. */
export function previewTerms(plan: MarketPlan): string {
  return JSON.stringify([plan.params, plan.outcomes.map((item) => item.label)]);
}
