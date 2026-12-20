/*
  Turning a template into the rows a Market is made of. The template rules live
  in core; what lives here is everything the web app adds on top: which weeks a
  form may pick, how liquidity is sized from the audience, and the shape the
  creation action and the automatic job both insert.

  No database here, so a plan can be asserted without one.
*/
import {
  ANOTHER_MODEL_LABEL,
  MODEL_RACE_MODELS,
  MarketTemplateParamsSchema,
  autoMarketKey,
  buildTemplateOutcomes,
  lmsrLiquidityForAudience,
  lmsrLiquidityForMembers,
  lmsrLiquidityForStakes,
  marketTemplateQuestion,
  nextUtcWeek,
  periodClosesAt,
  utcWeekOf,
  type MarketPeriod,
  type MarketTemplateParams,
  type MemberSnapshot,
  type TemplateOutcome,
} from "@tokenburnmarket/core";
import { MIN_OPEN_MINUTES, resolutionTimeFor, type MarketScope, type Normalized } from "./markets";

/** The weeks a form may point a Market at. Nothing older, nothing further out. */
export const PERIOD_CHOICES = ["this_week", "next_week"] as const;
export type PeriodChoice = (typeof PERIOD_CHOICES)[number];

export const PERIOD_CHOICE_LABELS: Record<PeriodChoice, string> = {
  this_week: "this week",
  next_week: "next week",
};

export function normalizePeriodChoice(input: string | null | undefined): PeriodChoice {
  return input === "next_week" ? "next_week" : "this_week";
}

export function periodForChoice(choice: PeriodChoice, now: Date): MarketPeriod {
  return choice === "next_week" ? nextUtcWeek(now) : utcWeekOf(now);
}

/*
  The models a Model Race runs on, in current usage order. Outcomes are facts
  about this Market, so an unobserved model must never be invented as fallback.
*/
export function raceModels(observed: readonly string[]): string[] {
  return [...new Set(observed)]
    .filter((model) => model.trim() && model.trim().toLowerCase() !== ANOTHER_MODEL_LABEL)
    .slice(0, MODEL_RACE_MODELS);
}

/** What the picker shows, in the order it shows it. */
export interface TemplateCard {
  template: MarketTemplateParams["template"];
  title: string;
  blurb: string;
  /** True when only an admin may open it, because its scope is bigger than a Community. */
  adminOnly: boolean;
}

export const TEMPLATE_CARDS: readonly TemplateCard[] = [
  {
    template: "top_burner",
    title: "Top Burner",
    blurb: "Which member will lead the week in verified usage cost? The roster locks at opening.",
    adminOnly: false,
  },
  {
    template: "threshold",
    title: "Threshold",
    blurb: "Will one member reach a spending target next week? Trading stops before Monday.",
    adminOnly: false,
  },
  {
    template: "head_to_head",
    title: "Head-to-Head",
    blurb: "Pick two members. Higher verified usage cost wins the week. A tie refunds both sides.",
    adminOnly: false,
  },
  {
    template: "model_race",
    title: "Model Race",
    blurb: "Which model will burn the most verified tokens worldwide or in one country? Admins only.",
    adminOnly: true,
  },
];

/** Everything an insert needs, and nothing a caller has to decide twice. */
export interface MarketPlan {
  scope: MarketScope;
  communityId: string | null;
  country: string | null;
  type: MarketTemplateParams["template"];
  question: string;
  params: MarketTemplateParams;
  b: number;
  closesAt: Date;
  resolvesAt: Date;
  outcomes: TemplateOutcome[];
  /** Shared by the creation form and the cron. Unique in Postgres. */
  autoKey: string;
}

export interface PlanInput {
  params: MarketTemplateParams;
  /** Ranked members, for the one template whose Outcomes are not named in its params. */
  members?: readonly MemberSnapshot[];
  /** How many people can trade it: Community members, or Builders in the wider scope. */
  audience: number;
  /** Median Credit balance of that audience, which deepens the Market (ADR 0008). */
  medianBalance?: number;
}

/*
  Liquidity is fixed at creation and never moves: changing `b` would reprice
  every Position already held. The headcount rule (ADR 0002) is the floor; half
  the audience's median balance (ADR 0008) is what usually sets it, so a bet of
  a typical size moves the price without pinning it.
*/
export function liquidityFor(scope: MarketScope, audience: number, medianBalance = 0): number {
  const headcount =
    scope === "community" ? lmsrLiquidityForMembers(audience) : lmsrLiquidityForAudience(audience);
  return lmsrLiquidityForStakes(headcount, medianBalance, audience);
}

/**
 * One book per question. Reversing the pair, nudging a target or renaming
 * someone cannot open another subsidised book. Keep existing cron keys intact.
 */
function marketKey(params: MarketTemplateParams): string {
  const { template, scope, period } = params;
  switch (params.template) {
    case "threshold":
      return autoMarketKey(template, params.threshold.builderId, period);
    case "head_to_head":
      return autoMarketKey(template, params.pair.map((member) => member.builderId).sort().join(":"), period);
    case "model_race": {
      const key = autoMarketKey(template, scope.kind === "country" ? scope.country : "global", period);
      // The weekly race and Monday's daily race share a start but have different answers.
      return period.start === period.end ? key : `${key}:${period.end}`;
    }
    case "top_burner":
      return autoMarketKey(template, scope.kind === "community" ? scope.communityId : "global", period);
  }
}

/**
 * The Market a template describes: question, Outcomes, liquidity and the two
 * timestamps. A Threshold becomes knowable as soon as the target is hit, so
 * trading must stop before the first measured day. Settlement still waits for
 * the whole period and its late-sync buffer.
 */
export function planTemplateMarket(
  input: PlanInput,
  now: Date = new Date(),
): Normalized<MarketPlan> {
  const scope = input.params.scope.kind;
  if (scope === "community" && input.audience < 2) {
    return { ok: false, error: "Invite a second member before opening a market." };
  }

  const validated = MarketTemplateParamsSchema.safeParse({
    ...input.params,
    rulesVersion: 2,
    ...(input.params.template === "top_burner"
      ? { roster: input.members?.map((member) => member.builderId) }
      : {}),
  });
  if (!validated.success) return { ok: false, error: "Those parameters do not make a market." };

  const params = validated.data;
  const periodEnd = periodClosesAt(params.period);
  const closesAt =
    params.template === "threshold" ? new Date(`${params.period.start}T00:00:00.000Z`) : periodEnd;

  if (closesAt.getTime() - now.getTime() < MIN_OPEN_MINUTES * 60_000) {
    if (params.template === "threshold") {
      return {
        ok: false,
        error: `A threshold needs at least ${MIN_OPEN_MINUTES} minutes of trading before the week begins.`,
      };
    }
    return { ok: false, error: "That period is over. Pick the next one." };
  }

  return {
    ok: true,
    value: {
      scope,
      communityId: params.scope.kind === "community" ? params.scope.communityId : null,
      country: params.scope.kind === "country" ? params.scope.country : null,
      type: params.template,
      question: marketTemplateQuestion(params),
      params,
      b: liquidityFor(scope, input.audience, input.medianBalance),
      closesAt,
      resolvesAt: resolutionTimeFor(periodEnd),
      outcomes: buildTemplateOutcomes(params, input.members),
      autoKey: marketKey(params),
    },
  };
}
