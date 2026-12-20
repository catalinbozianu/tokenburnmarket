import { expect, test } from "@playwright/test";

/*
  What has to be true of a deployment before anyone is told about it: the pages
  a stranger can reach render, and they render the things that make them those
  pages rather than an error boundary.

  Public pages only. Signing in needs a GitHub OAuth app, and a smoke test that
  owns credentials is a smoke test nobody runs.
*/

test("landing renders with the stats strip", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Who burns the most tokens?");
  await expect(page.getByRole("link", { name: "View leaderboard" })).toHaveAttribute("href", "/leaderboard");
  await expect(page.getByRole("link", { name: "Full leaderboard" })).toHaveAttribute("href", "/leaderboard");

  const stats = page.getByRole("region", { name: "Site totals" });
  await expect(stats).toBeVisible();
  for (const label of ["builders connected", "tokens this week", "open markets", "credits in play"]) {
    await expect(stats.getByText(label, { exact: true })).toBeVisible();
  }

  const setup = page.getByRole("link", { name: "Get the setup prompt", exact: true });
  await expect(setup).toHaveAttribute("href", "/docs/setup");
  await setup.click();
  await expect(page).toHaveURL(/\/docs\/setup$/);
});

test("the flame responds to the pointer and scrolling, then respects reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const flame = page.locator('main img[src*="burn.webp"]');
  const overlay = flame.locator("+ canvas");
  await expect(flame).toBeVisible();
  await expect(overlay).toHaveCSS("opacity", "0");
  await expect(async () => {
    await flame.hover();
    await expect(overlay).toHaveCSS("opacity", "1", { timeout: 500 });
  }).toPass({ timeout: 5000 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(overlay).toHaveCSS("opacity", "0");
  await flame.click();
  await page.mouse.wheel(0, 60);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expect(overlay).toHaveCSS("opacity", "0");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(overlay).toHaveCSS("opacity", "1");
  await flame.click();
  await expect(overlay).toHaveCSS("opacity", "0", { timeout: 7000 });
  await flame.click();
  await expect(overlay).toHaveCSS("opacity", "1");
  await page.evaluate(() => window.scrollTo(0, window.innerHeight));
  await expect(overlay).toHaveCSS("opacity", "0", { timeout: 1500 });
});

test("the world leaderboard renders", async ({ page }) => {
  await page.goto("/leaderboard");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("World");
  const metrics = page.getByRole("navigation", { name: "Rank by" });
  await expect(metrics.getByRole("link", { name: "Tokens" })).toHaveAttribute("aria-current", "page");
  await metrics.getByRole("link", { name: "Cost" }).click();
  await expect(page).toHaveURL(/leaderboard\?metric=cost$/);
  await expect(metrics.getByRole("link", { name: "Cost" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "this week" })).toBeVisible();
});

test("long setup commands stay readable and copy in full on mobile", async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/docs/setup");
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: new URL(page.url()).origin,
  });

  const text = "claude mcp add tokenburnmarket -- npx -y tokenburnmarket mcp";
  const command = page.locator("code").getByText(text, { exact: true });
  await command.scrollIntoViewIfNeeded();
  const lines = await command.evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return new Set(Array.from(range.getClientRects(), (rect) => rect.top)).size;
  });
  expect(lines).toBe(1);

  await command.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => command.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0);

  await command.locator("..").getByRole("button", { name: "copy", exact: true }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(text);
  await page.setViewportSize({ width: 320, height: 720 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("setup offers a copied agent prompt and a complete manual connection flow", async ({ context, page }) => {
  await page.goto("/docs/setup");
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: new URL(page.url()).origin,
  });
  await page.reload();

  const setup = page.getByRole("region", { name: "Give this prompt to your agent." });
  const copy = setup.getByRole("button");
  await expect(copy).toHaveText("Copy prompt");
  await copy.click();
  await expect(copy).toHaveText("Copied");

  const prompt = await page.evaluate(() => navigator.clipboard.readText());
  expect(prompt).toContain("tokenburnmarket connect");
  expect(prompt).toContain("If upload fails, retry with `tokenburnmarket sync`, not connect.");
  expect(prompt).toContain("tokenburnmarket daemon install");
  expect(prompt).not.toContain("--interval");
  expect(prompt).toContain("00:00, 06:00, 12:00 and 18:00 UTC");
  expect(prompt).toContain("Finish only when");
  expect(prompt).toContain('no eligible history and sync reports "Nothing to sync."');
  expect(prompt).toContain("MCP is optional.");
  expect(prompt).not.toContain("tokenburnmarket mcp setup");

  const manual = page.locator("details");
  await expect(manual).not.toHaveAttribute("open");
  await page.getByRole("link", { name: "New computer: manual setup", exact: true }).click();
  await expect(manual).toHaveAttribute("open", "");
  await expect(manual.locator("code")).toHaveText([
    "node --version",
    "npm install --global tokenburnmarket@latest",
    "tokenburnmarket connect",
    "tokenburnmarket daemon install",
    "tokenburnmarket status",
  ]);
  await expect(manual).toContainText("confirm the account in the terminal");
  await expect(manual).toContainText("Get-Command tokenburnmarket");
  await expect(manual).toContainText("If this computer has no eligible history");
  await expect(manual).toContainText('may show "never"');
  const update = page.locator("#update");
  await expect(update).toContainText("restarts the daemon on macOS and Linux");
  await expect(update).toContainText("If update is an unknown command or says it cannot update itself");
  await expect(update).toContainText("Neither path restarts the scheduled task.");
  await expect(update).toContainText("A computer set up with MCP only does not have one yet");
  await expect(update.locator("code")).toHaveText([
    "tokenburnmarket update",
    "tokenburnmarket daemon install",
    "npm install --global tokenburnmarket@latest",
    "tokenburnmarket daemon install",
    "systemctl --user restart tokenburnmarket",
    "schtasks /End /TN tokenburnmarket",
    "schtasks /Run /TN tokenburnmarket",
    "tokenburnmarket sync --all",
    "tokenburnmarket status",
  ]);
  for (const heading of ["if update does not run", "windows", "sync and check"]) {
    await expect(update.getByRole("heading", { name: heading, exact: true })).toBeVisible();
  }
});

test("manual setup opens from direct and recovery links after being closed", async ({ page }) => {
  await page.goto("/docs/setup#manual");
  const manual = page.locator("details");
  const summary = manual.locator("summary");
  const install = page.getByRole("heading", { name: "1. install the CLI", exact: true });
  await expect(manual).toHaveAttribute("open", "");
  await expect(install).toBeInViewport();

  await summary.click();
  await expect(manual).not.toHaveAttribute("open");
  await page.getByRole("link", { name: "the connection steps above", exact: true }).click();
  await expect(manual).toHaveAttribute("open", "");
  await expect(install).toBeInViewport();

  await summary.click();
  await page.getByRole("link", { name: "New computer: manual setup", exact: true }).click();
  await expect(manual).toHaveAttribute("open", "");
  await expect(install).toBeInViewport();

  await page.goto("/signin");
  await page.goBack();
  await expect(manual).toHaveAttribute("open", "");
  await expect(install).toBeInViewport();

  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(manual).not.toHaveAttribute("open");
  await page.keyboard.press("Space");
  await expect(manual).toHaveAttribute("open", "");

  await page.goto("/docs/verification");
  await page.goto("/docs/setup#update");
  await expect(manual).not.toHaveAttribute("open");
  await expect(page.getByRole("heading", { name: "Already connected? Update and sync.", exact: true })).toBeInViewport();
});

for (const path of ["/", "/markets", "/leaderboard", "/communities", "/compare", "/docs", "/docs/competition", "/docs/markets", "/docs/setup"]) {
  test(`${path} has no sideways scroll at phone width`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
}

test("markets explain how to play to someone who has not bet yet", async ({ page }) => {
  await page.goto("/markets");
  const rules = page.locator("details", { hasText: "how to play" });
  await expect(rules).toHaveAttribute("open", "");
  await expect(rules.getByRole("heading", { name: "Back an outcome" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "recently settled" })).toBeVisible();
});

test("community comparison keeps a distinct shared pair across periods", async ({ page }) => {
  await page.goto("/compare");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const first = page.getByRole("combobox", { name: "First community" });
  if (!(await first.count())) {
    await expect(page.getByRole("heading", { name: "Two public teams make a race" })).toBeVisible();
    return;
  }
  const second = page.getByRole("combobox", { name: "Second community" });
  const a = await first.inputValue(), b = await second.inputValue();
  expect(a).not.toEqual(b);
  await expect(first.locator(`option[value="${b}"]`)).toHaveJSProperty("disabled", true);
  await page.getByRole("link", { name: "Swap communities" }).click();
  await expect(first).toHaveValue(b);
  await expect(second).toHaveValue(a);
  await page.getByRole("navigation", { name: "League period" }).getByText("This month").click();
  await expect(page).toHaveURL(/period=month/);
  await expect(first).toHaveValue(b);
  await expect(second).toHaveValue(a);
  const image = page.locator('meta[property="og:image"]').first();
  await expect(image).toHaveAttribute("content", /\/compare\/share\?/);
  const share = new URL((await image.getAttribute("content"))!);
  expect(share.searchParams.get("left")).toBe(b);
  expect(share.searchParams.get("right")).toBe(a);
  expect(share.searchParams.get("period")).toBe("month");
  const response = await page.request.get(share.pathname + share.search);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("image/png");
  await page.getByRole("button", { name: "Daily", exact: true }).click();
  const chart = page.getByRole("slider", { name: "Daily scores by day" });
  await chart.press("Home");
  await expect(chart).toHaveAttribute("aria-valuenow", "1");
  await chart.press("End");
  await expect(chart).toHaveAttribute("aria-valuenow", (await chart.getAttribute("aria-valuemax"))!);
});

test("share images require two distinct public communities", async ({ request }) => {
  for (const suffix of ["", "?left=abc&right=abc", "?left=unknown&right=.."]) {
    const response = await request.get(`/compare/share${suffix}`);
    expect(response.status()).toBe(404);
  }
});

test("a missing page offers a route back to the leaderboard", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("tbm-theme", "light"));
  await page.goto("/this-page-does-not-exist");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(main.getByRole("link", { name: "Leaderboard" })).toHaveAttribute("href", "/leaderboard");
});

test("markets can be filtered, cleared and previewed without an account", async ({ page }) => {
  await page.goto("/markets");
  const search = page.getByRole("searchbox", { name: "Search markets" });
  if (!(await search.count())) {
    await expect(page.getByRole("heading", { name: "No open markets right now" })).toBeVisible();
    return;
  }
  await search.fill("never a real market / 123456789xyz");
  await expect(page.getByRole("heading", { name: "No matching markets" })).toBeVisible();
  await page.getByRole("button", { name: "Clear search and filters" }).click();
  await expect(search).toHaveValue("");
  await page.getByRole("combobox", { name: "Sort markets" }).selectOption("popular");
  const outcome = page.locator('main a[href*="?outcome="]').first();
  const href = await outcome.getAttribute("href");
  await outcome.click();
  await expect(page).toHaveURL(new URL(href!, page.url()).toString());
  await expect(page.getByRole("heading", { name: "Preview trade" })).toBeVisible();
  await page.getByLabel("Credit budget", { exact: true }).fill("4.25");
  await expect(page.getByText("You pay", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in to trade" })).toBeVisible();
});
