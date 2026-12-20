import { createHash } from "node:crypto";
import { MODEL_RACE_MODELS, type ModelRaceParams } from "@tokenburnmarket/core";
import type { Country } from "@/lib/countries";
import { builderCount, countryMarketRoster, modelsInPlay } from "@/lib/market-queries";
import { periodForChoice, planTemplateMarket, raceModels, type MarketPlan, type PeriodChoice } from "@/lib/market-templates";
import { openingPreview, previewTerms, type RaceField } from "./preview";

/** Read the scoring field on the server for both the preview and the final submission. */
export async function raceInput(country: Country | undefined, now: Date) {
  const [observed, roster, count] = await Promise.all([
    modelsInPlay(MODEL_RACE_MODELS, country?.code, now),
    country ? countryMarketRoster(country.code) : undefined,
    country ? undefined : builderCount(),
  ]);
  const params: Omit<ModelRaceParams, "period"> = {
    template: "model_race",
    models: raceModels(observed),
    scope: country
      ? { kind: "country", country: country.code, countryName: country.name }
      : { kind: "global" },
    ...(roster ? { roster } : {}),
  };
  return { params, audience: roster?.length ?? count ?? 0 };
}

/** A change detector, never proof of permission. No country builder IDs reach the client. */
export function raceTerms(plan: MarketPlan): string {
  return createHash("sha256").update(previewTerms(plan)).digest("base64url");
}

export async function racePreview(country: Country | undefined, now: Date): Promise<RaceField> {
  const { params, audience } = await raceInput(country, now);
  function forWeek(week: PeriodChoice): RaceField["weeks"][PeriodChoice] {
    if (params.models.length < 2) {
      return { ok: false, error: "Pick a region where at least two models have verified tokens in the last seven days." };
    }
    const plan = planTemplateMarket({ params: { ...params, period: periodForChoice(week, now) }, audience }, now);
    return plan.ok ? { ok: true, value: openingPreview(plan.value, raceTerms(plan.value)) } : plan;
  }
  return { country, weeks: { this_week: forWeek("this_week"), next_week: forWeek("next_week") } };
}
