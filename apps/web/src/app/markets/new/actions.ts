"use server";

/*
  Opening a Market from a template. The form sends a template and its
  parameters; everything a person could type is validated here and then handed
  to core, which decides the question, the Outcomes and the rules sentence. The
  page only ever picks; it never writes a label or a period of its own.

  Two permissions, checked in this file and nowhere else:
  a Community Market needs membership, and the owner's switch when it is off;
  a global or country Market needs an admin handle.
*/

import type { MarketTemplateParams } from "@tokenburnmarket/core";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdmin } from "@/lib/admin";
import { insertMarket } from "@/lib/auto-markets-store";
import { countryByCode } from "@/lib/countries";
import {
  medianBalance,
  communitiesForMarkets,
  type CommunityForMarkets,
} from "@/lib/market-queries";
import {
  normalizePeriodChoice,
  periodForChoice,
  planTemplateMarket,
} from "@/lib/market-templates";
import { previewTerms, targetAmount } from "./preview";
import { raceInput, raceTerms } from "./race-preview";

export type CreateMarketState = {
  status: "idle" | "error";
  message?: string;
  existingMarketId?: string;
  refreshRequired?: boolean;
  fieldErrors?: {
    community?: string;
    builder?: string;
    amount?: string;
    scope?: string;
    period?: string;
  };
};

const NOTHING_OPENED = "Nothing opened.";
const REVIEW_AGAIN: CreateMarketState = {
  status: "error",
  message: "The week or contenders changed. Review the updated market before opening it.",
  refreshRequired: true,
};

function fail(message: string, fieldErrors?: CreateMarketState["fieldErrors"]): CreateMarketState {
  return { status: "error", message, fieldErrors };
}

/** Whether this Builder may open a Market in this Community right now. */
function mayCreateIn(
  community: CommunityForMarkets,
  builderId: string,
  admin: boolean,
): boolean {
  return community.membersCanCreate || community.ownerId === builderId || admin;
}

export async function createMarket(
  _previous: CreateMarketState,
  formData: FormData,
): Promise<CreateMarketState> {
  const session = await auth();
  if (!session?.user?.id) return fail("Sign in again to open a market.");
  const builderId = session.user.id;
  const admin = isAdmin(session.user.handle);

  const template = formData.get("template")?.toString() ?? "";
  const period = periodForChoice(
    normalizePeriodChoice(formData.get("period")?.toString()),
    new Date(),
  );

  let params: MarketTemplateParams;
  let audience: number;
  let communitySlug: string | undefined;
  /** Median balance of that audience, which deepens the Market (ADR 0008). */
  let depth: number;
  /** Only a Top Burner needs these: its Outcomes are not named in its params. */
  let members: CommunityForMarkets["members"] | undefined;

  if (template === "model_race") {
    if (!admin) return fail("Model races are opened by admins.");

    const where = formData.get("where")?.toString().trim() ?? "global";
    const country = where === "global" ? undefined : countryByCode(where);
    if (where !== "global" && !country) {
      return fail(NOTHING_OPENED, { scope: "Pick a country, or the whole world." });
    }

    const input = await raceInput(country, new Date());
    if (input.params.models.length < 2) {
      return fail("At least two models need recent verified usage before opening a model race.");
    }
    params = { ...input.params, period };
    audience = input.audience;
    depth = await medianBalance(country ? { country: country.code } : { global: true });
  } else {
    const communityId = formData.get("communityId")?.toString().trim() ?? "";
    // Reading the Builder's own Communities is the membership check.
    const mine = await communitiesForMarkets({ builderId });
    const community = mine.find((row) => row.id === communityId);
    if (!community) {
      return fail(NOTHING_OPENED, { community: "Pick a community you are in." });
    }
    if (!mayCreateIn(community, builderId, admin)) {
      return fail(NOTHING_OPENED, {
        community: "The owner of this community opens its markets.",
      });
    }

    if (community.members.length < 2) {
      return fail(NOTHING_OPENED, { community: "Invite a second member before opening a market." });
    }
    communitySlug = community.slug;
    const scope = {
      kind: "community" as const,
      communityId: community.id,
      communityName: community.name,
    };
    audience = community.members.length;
    depth = await medianBalance({ communityId: community.id });
    const memberById = new Map(
      community.members.map((member) => [member.builderId, member] as const),
    );

    if (template === "top_burner") {
      params = { template: "top_burner", scope, period };
      members = community.members;
    } else if (template === "threshold") {
      const member = memberById.get(formData.get("builderId")?.toString() ?? "");
      const costUsd = targetAmount(formData.get("costUsd")?.toString() ?? "");
      if (!member) return fail(NOTHING_OPENED, { builder: "Pick a member." });
      if (costUsd === null) return fail(NOTHING_OPENED, { amount: "Enter an amount in dollars." });
      params = { template: "threshold", scope, period, threshold: { ...member, costUsd } };
    } else if (template === "head_to_head") {
      const first = memberById.get(formData.get("builderA")?.toString() ?? "");
      const second = memberById.get(formData.get("builderB")?.toString() ?? "");
      if (!first || !second) return fail(NOTHING_OPENED, { builder: "Pick two members." });
      if (first.builderId === second.builderId) {
        return fail(NOTHING_OPENED, { builder: "Pick two different members." });
      }
      params = { template: "head_to_head", scope, period, pair: [first, second] };
    } else {
      return fail("That is not a template.");
    }
  }

  const plan = planTemplateMarket({ params, members, audience, medianBalance: depth });
  if (!plan.ok) return fail(NOTHING_OPENED, { period: plan.error });
  const expected = template === "model_race" ? raceTerms(plan.value) : previewTerms(plan.value);
  if (formData.get("preview") !== expected) return REVIEW_AGAIN;

  const result = await insertMarket(plan.value, builderId);
  if (!result.created) {
    if (result.refreshRequired) return REVIEW_AGAIN;
    if (!result.id) return fail("That question is unavailable for the selected week. Choose a different question or week.");
    return {
      status: "error",
      message: template === "threshold"
        ? "That member already has a threshold for the selected week. Only one amount is allowed."
        : "That market already exists for the selected period.",
      existingMarketId: result.id,
    };
  }
  revalidatePath("/markets");
  if (communitySlug) revalidatePath(`/c/${communitySlug}`);
  redirect(`/m/${result.id}`);
}
