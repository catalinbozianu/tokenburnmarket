import { expect, test } from "@playwright/test";
import { and, eq } from "drizzle-orm";
import { generateDeviceKeyPair } from "@tokenburnmarket/core";
import { db } from "../src/db";
import { generateInviteCode } from "../src/lib/communities";
import { builders, communities, deviceConnectCodes, memberships, trades } from "../src/db/schema";

let handle: string;
let code: string | undefined;

/* A 1x1 transparent PNG. Development sign-in points the avatar at github.com/<handle>.png. */
const AVATAR_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

test.beforeAll(async ({}, workerInfo) => {
  const setupHandle = workerInfo.config.metadata.setupHandle;
  if (typeof setupHandle !== "string" || !/^tbm-setup-e2e-[a-f0-9]{12}$/.test(setupHandle)) {
    throw new Error("Run this test with playwright.setup.config.ts.");
  }
  handle = setupHandle;
});

test.afterAll(async () => {
  if (code) await db.delete(deviceConnectCodes).where(eq(deviceConnectCodes.code, code));
  if (handle) {
    // Signup credits, devices and approved codes cascade from this run's account.
    await db.delete(builders).where(and(
      eq(builders.handle, handle),
      eq(builders.githubId, `dev:${handle}`),
    ));
  }
});

test("signed-in setup stays discoverable through connection and revocation", async ({ page, request }) => {
  const browserErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") browserErrors.push(message.text());
  });
  page.on("pageerror", (error) => browserErrors.push(error.message));
  // The generated handle has no GitHub account; keep the run off the network.
  await page.route("https://github.com/*.png", (route) =>
    route.fulfill({ contentType: "image/png", body: AVATAR_PNG }),
  );

  await test.step("an account without devices can open setup from Settings", async () => {
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/signin\?next=/);
    await page.getByRole("button", { name: `Sign in as ${handle}`, exact: true }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`@${handle}`);
    await expect(page.getByText("No device yet. Start with the prompt above.")).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: /^(devices|credits)$/ })).toHaveText([
      "devices", "credits",
    ]);
    await page.getByText("Set up manually instead", { exact: true }).click();
    await page.getByRole("link", { name: "Open the guide", exact: true }).click();
    await expect(page).toHaveURL(/\/docs\/setup#manual$/);
    await expect(page.locator("details")).toHaveAttribute("open", "");
    await expect(page.getByRole("heading", { name: "1. install the CLI", exact: true })).toBeInViewport();

    await page.goto("/settings");
    const connect = page.getByRole("link", { name: "Connect a computer", exact: true });
    await expect(connect).toHaveAttribute("href", "/docs/setup");
    await expect(page.getByRole("link", { name: "Connect another computer", exact: true })).toHaveCount(0);
    await connect.click();
    await expect(page).toHaveURL(/\/docs\/setup$/);
  });

  await test.step("the signed-in homepage opens setup directly and the profile has no connect action", async () => {
    await page.goto("/");
    const setup = page.getByRole("link", { name: "Get the setup prompt", exact: true });
    await expect(setup).toHaveAttribute("href", "/docs/setup");
    await setup.click();
    await expect(page).toHaveURL(/\/docs\/setup$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Connect a computer.");

    await page.goto(`/@${handle}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(handle);
    await expect(page.getByRole("link", { name: /^Connect (a|another) computer$/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Copy prompt", exact: true })).toHaveCount(0);
  });

  await test.step("approving a real device changes Devices to Connect another computer", async () => {
    const keys = await generateDeviceKeyPair();
    const response = await request.post("/api/connect/start", {
      data: { publicKey: keys.publicKey, deviceName: "Setup browser test computer" },
    });
    expect(response.status()).toBe(201);
    ({ code } = await response.json());
    expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    await page.goto(`/connect/${code}`);
    await expect(page.getByText("Setup browser test computer", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Device approved.");
    await page.getByRole("link", { name: "See your devices", exact: true }).click();
    await expect(page.getByText("Setup browser test computer", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: /^(devices|credits)$/ })).toHaveText([
      "devices", "credits",
    ]);
    const connect = page.getByRole("link", { name: "Connect another computer", exact: true });
    await expect(connect).toHaveAttribute("href", "/docs/setup");
    await expect(page.getByRole("link", { name: "Connect a computer", exact: true })).toHaveCount(0);
    await connect.click();
    await expect(page).toHaveURL(/\/docs\/setup$/);
  });

  await test.step("a revoked device does not count as an active computer", async () => {
    await page.goto("/settings");
    await page.getByRole("button", { name: "Revoke", exact: true }).click();
    await expect(page.getByText("revoked", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Connect a computer", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Connect another computer", exact: true })).toHaveCount(0);
  });
  expect(browserErrors).toEqual([]);
});

test("an invite requires confirmation, then the member can open and trade a unique market", async ({ page }) => {
  test.setTimeout(60_000);
  await page.route("https://github.com/*.png", (route) =>
    route.fulfill({ contentType: "image/png", body: AVATAR_PNG }),
  );
  const id = crypto.randomUUID();
  const slug = `market-test-${id.slice(0, 10)}`;
  const oldCode = generateInviteCode(), freshCode = generateInviteCode();
  await db.insert(builders).values({ id, handle: slug, githubId: `test:${id}` });
  try {
    const [team] = await db.insert(communities).values({
      name: slug, slug, ownerId: id, inviteCode: oldCode, visibility: "unlisted",
    }).returning({ id: communities.id });
    await db.insert(memberships).values({ communityId: team.id, builderId: id, role: "owner" });
    const roster = () => db.select().from(memberships).where(eq(memberships.communityId, team.id));

    await page.goto(`/join/${oldCode}`);
    await page.getByRole("button", { name: `Sign in as ${handle}`, exact: true }).click();
    await expect(page.getByRole("heading", { name: `Join ${slug}?` })).toBeVisible();
    expect(await roster()).toHaveLength(1);
    // A code rotated while a confirmation page was open cannot grant access.
    await db.update(communities).set({ inviteCode: freshCode }).where(eq(communities.id, team.id));
    await page.getByRole("button", { name: "Join community" }).click();
    await expect(page.getByRole("heading", { name: "This invite has expired" })).toBeVisible();
    expect(await roster()).toHaveLength(1);
    await page.goto(`/join/${freshCode}`);
    await page.getByRole("button", { name: "Join community" }).click();
    await expect(page).toHaveURL(new RegExp(`/c/${slug}$`));
    expect(await roster()).toHaveLength(2);
    await page.goto("/compare");
    await expect(page.locator("main")).not.toContainText(slug);

    const create = async () => {
      await page.goto(`/markets/new?community=${slug}&template=head_to_head`);
      await page.getByText("Next week", { exact: true }).click();
      await page.getByRole("button", { name: "Open market", exact: true }).click();
    };
    await create();
    await expect(page).toHaveURL(/\/m\/[0-9a-f-]{36}$/);
    const path = new URL(page.url()).pathname;
    const side = page.getByLabel("Outcome", { exact: true });
    const own = await side.inputValue();
    await side.selectOption(own === "0" ? "1" : "0");
    await expect(page.getByRole("button", { name: "Buy shares", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: `Back @${handle}`, exact: true }).click();
    await expect(side).toHaveValue(own);
    const amount = page.getByLabel("Credit budget", { exact: true });
    await amount.fill("4.25");
    await page.getByRole("button", { name: "Buy shares", exact: true }).click();
    await expect(page.getByText("Trade filled", { exact: true })).toBeVisible();
    await expect(amount).toHaveValue("");
    await page.getByRole("button", { name: "Sell", exact: true }).click();
    await page.getByRole("button", { name: "Max", exact: true }).click();
    await page.getByRole("button", { name: "Sell shares", exact: true }).click();
    await expect(page.getByText(/Sold .* shares for/)).toBeVisible();
    const fills = await db.select().from(trades).where(eq(trades.marketId, path.slice(3)));
    expect(fills).toHaveLength(2);
    const buy = fills.find((fill) => fill.side === "buy")!;
    expect(buy.credits).toBeLessThanOrEqual(4.25);
    expect(fills.find((fill) => fill.side === "sell")?.shares).toBe(buy.shares);
    await create();
    await expect(page.getByRole("link", { name: "View existing market" })).toHaveAttribute("href", path);
  } finally {
    // Deleting this test's owner cascades to its own team, market, memberships and trades.
    await db.delete(builders).where(and(eq(builders.id, id), eq(builders.githubId, `test:${id}`)));
  }
});
