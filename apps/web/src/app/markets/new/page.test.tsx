import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextUtcWeek } from "@tokenburnmarket/core";
import { previewMarket, targetAmount } from "./preview";

const { auth, communitiesForMarkets, modelsInPlay, builderCount, countryMarketRoster, insertMarket } = vi.hoisted(() => ({
  auth: vi.fn(),
  communitiesForMarkets: vi.fn(),
  modelsInPlay: vi.fn(),
  builderCount: vi.fn(),
  countryMarketRoster: vi.fn(),
  insertMarket: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth }));
vi.mock("@/lib/auto-markets-store", () => ({ insertMarket }));
vi.mock("@/lib/market-queries", () => ({
  communitiesForMarkets, modelsInPlay, builderCount, countryMarketRoster, medianBalance: async () => 500,
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...await importOriginal<typeof import("next/navigation")>(),
  useRouter: () => ({}),
}));

const { default: NewMarketPage } = await import("./page");
const { createMarket } = await import("./actions");
const { racePreview } = await import("./race-preview");
const now = new Date("2026-08-17T12:00:00Z");
const first = { builderId: "11111111-1111-4111-8111-111111111111", handle: "ada" };
const second = { builderId: "22222222-2222-4222-8222-222222222222", handle: "theo" };
const team = {
  id: "33333333-3333-4333-8333-333333333333", slug: "orbit", name: "Orbit",
  members: [first, second], membersCanCreate: true, ownerId: second.builderId,
};

async function render(query: Record<string, string> = {}) {
  const page = await NewMarketPage({ params: Promise.resolve({}), searchParams: Promise.resolve(query) });
  return renderToStaticMarkup(page);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.stubEnv("ADMIN_HANDLES", "");
  auth.mockResolvedValue({ user: { id: first.builderId, handle: first.handle } });
  communitiesForMarkets.mockResolvedValue([team]);
  insertMarket.mockResolvedValue({ id: "existing", created: false });
});

afterEach(() => {
  vi.resetAllMocks();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("opening a market", () => {
  it("preserves the selected question and community through sign-in", async () => {
    auth.mockResolvedValue(null);
    await expect(render({ community: "orbit", template: "threshold" })).rejects.toMatchObject({
      digest: expect.stringContaining("/signin?next=%2Fmarkets%2Fnew%3Fcommunity%3Dorbit%26template%3Dthreshold"),
    });
    expect(communitiesForMarkets).not.toHaveBeenCalled();
  });

  it("preselects an eligible team from the link and only lists teams this builder can use", async () => {
    communitiesForMarkets.mockResolvedValue([
      { ...team, id: second.builderId, slug: "earth", name: "Earth" },
      { ...team, id: first.builderId, slug: "mars", name: "Mars", membersCanCreate: false },
      team,
    ]);
    const html = await render({ community: "orbit", template: "top_burner" });
    expect(html).toContain("Who burns most in Orbit");
    expect(html).toContain("Earth");
    expect(html).not.toContain("Mars");
    expect(html).not.toContain("Model Race");
    expect(html.match(/>50%<\/span>/g)).toHaveLength(2);
    expect(html).toContain("fewer than two builders with positive cost");
    expect(modelsInPlay).not.toHaveBeenCalled();
    const unavailable = await render({ community: "mars" });
    expect(unavailable).toContain("Choose a community");
    expect(unavailable).not.toContain("Opening odds");
  });

  it("guides a solo owner to their invite link", async () => {
    communitiesForMarkets.mockResolvedValue([{ ...team, ownerId: first.builderId, members: [first] }]);
    const html = await render();
    expect(html).toContain("/c/orbit#invite");
    expect(html).not.toContain("Market setup");
  });

  it("shows a threshold's future usage week, earlier close and late-sync window", async () => {
    const html = await render({ template: "threshold" });
    expect(html).toContain("24-30 Aug 2026");
    expect(html).toContain("2026-08-24T00:00:00.000Z");
    expect(html).toContain("2026-09-01T00:00:00.000Z");
    expect(html).toContain("A zero or missing cost voids the market.");
    expect(html).toContain("cannot buy either side");
    expect(targetAmount("0.29")).toBe(0.29);
    expect(targetAmount("0.291")).toBeNull();
  });

  it("handles the last minutes before Monday without showing impossible opening prices", async () => {
    vi.setSystemTime(new Date("2026-08-23T23:55:00Z"));
    const threshold = await render({ template: "threshold" });
    expect(threshold).toContain("Try again on Monday");
    expect(threshold).not.toContain("Opening odds");
    const comparison = await render({ template: "head_to_head" });
    expect(comparison).toContain("Does @ada out-burn @theo, 24-30 Aug 2026?");
    expect(comparison).toContain("Opening odds");
  });

  it("shows only the selected region's actual model contenders, or explains a missing field", async () => {
    vi.stubEnv("ADMIN_HANDLES", first.handle);
    modelsInPlay.mockResolvedValue(["alpha", "beta"]);
    countryMarketRoster.mockResolvedValue([first.builderId, second.builderId]);
    const query = { template: "model_race", where: "RO" };
    const html = await render(query);
    expect(modelsInPlay).toHaveBeenCalledWith(expect.any(Number), "RO", now);
    expect(countryMarketRoster).toHaveBeenCalledWith("RO");
    expect(builderCount).not.toHaveBeenCalled();
    expect(html).toContain("Which model burns most in Romania");
    expect(html.match(/>33.3%<\/span>/g)).toHaveLength(3);
    modelsInPlay.mockResolvedValue(["alpha"]);
    const sparse = await render(query);
    expect(sparse).toContain("at least two models");
    expect(sparse).not.toContain("Opening odds");
  });

  it("keeps country IDs server-side and detects a changed roster with the same model lineup", async () => {
    vi.stubEnv("ADMIN_HANDLES", first.handle);
    const roster = [first.builderId, second.builderId];
    modelsInPlay.mockResolvedValue(["alpha", "beta"]);
    countryMarketRoster.mockResolvedValue(roster);
    const race = await racePreview({ name: "Romania", code: "RO" }, now);
    for (const id of roster) expect(JSON.stringify(race)).not.toContain(id);
    const quote = race.weeks.this_week;
    if (!quote.ok) throw new Error(quote.error);
    const form = new FormData();
    form.set("template", "model_race");
    form.set("period", "this_week");
    form.set("where", "RO");
    form.set("preview", quote.value.terms);
    countryMarketRoster.mockResolvedValueOnce([first.builderId]);
    expect(await createMarket({ status: "idle" }, form)).toMatchObject({ refreshRequired: true });
    expect(insertMarket).not.toHaveBeenCalled();
    await createMarket({ status: "idle" }, form);
    expect(insertMarket).toHaveBeenCalledWith(expect.objectContaining({
      params: expect.objectContaining({ rulesVersion: 2, roster }),
    }), first.builderId);
  });

  it("requires a preview and never returns a destination on a cross-community conflict", async () => {
    const form = topBurnerForm();
    form.delete("preview");
    expect(await createMarket({ status: "idle" }, form)).toMatchObject({ refreshRequired: true });
    expect(insertMarket).not.toHaveBeenCalled();
    insertMarket.mockResolvedValueOnce({ id: null, created: false });
    const result = await createMarket({ status: "idle" }, topBurnerForm());
    expect(result.status).toBe("error");
    expect(result.message).toContain("unavailable for the selected week");
    expect(result).not.toHaveProperty("existingMarketId");
  });

  it("returns the existing market even when the real liquidity differs from the preview", async () => {
    const result = await createMarket({ status: "idle" }, topBurnerForm());
    expect(result).toMatchObject({ status: "error", existingMarketId: "existing" });
    expect(insertMarket).toHaveBeenCalledWith(expect.objectContaining({ type: "top_burner" }), first.builderId);
  });

  it("asks the creator to review a changed roster or UTC week before writing", async () => {
    const form = topBurnerForm();
    communitiesForMarkets.mockResolvedValueOnce([{ ...team, members: [second, first] }]);
    expect(await createMarket({ status: "idle" }, form)).toMatchObject({ refreshRequired: true });
    vi.setSystemTime(new Date("2026-08-24T01:00Z"));
    expect(await createMarket({ status: "idle" }, form)).toMatchObject({ refreshRequired: true });
    expect(insertMarket).not.toHaveBeenCalled();
  });
});

function topBurnerForm() {
  const preview = previewMarket({
    template: "top_burner", period: nextUtcWeek(now), now, community: team, first, second, amount: "",
  });
  if (!preview.ok) throw new Error(preview.error);
  const form = new FormData();
  form.set("template", "top_burner");
  form.set("period", "next_week");
  form.set("communityId", team.id);
  form.set("preview", preview.value.terms);
  return form;
}
