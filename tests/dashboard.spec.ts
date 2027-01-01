import { test, expect } from "@playwright/test";
test("demo, account, check-in, reload, sign-out and sign-in", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Small habits.",
  );
  await page.getByRole("link", { name: "Try the demo" }).first().click();
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page.locator("article")).toHaveCount(4);
  const example = page.locator("article").nth(1);
  await expect(example).toContainText("Sugary drinks");
  await expect(example).toContainText("Weekly limit · 3");
  await expect(example).toContainText("fewer than last week");
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Sign in" })
    .click();
  await page.getByText("Create account").click();
  const email = crypto.randomUUID() + "@example.com";
  async function credentials() {
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("long-test-password");
  }
  await credentials();
  await button("Create account").click();
  await button("Add a habit").click();
  await page.getByLabel("Habit name").fill("Swim");
  await button("Create habit").click();
  await button("Log today").click();
  await button("Logged").click();
  await button("Add one").click();
  await button("Save").click();
  await expect(page.locator(".today")).toHaveClass(/l2/);
  await page.reload();
  await expect(page.locator(".today")).toHaveClass(/l2/);
  await page.locator("summary").click();
  await button("Sign out").click();
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Sign in" })
    .click();
  await credentials();
  await button("Sign in").click();
  await expect(page.getByText("Swim", { exact: true })).toBeVisible();
  await button("Edit Swim").click();
  await button("Delete").click();
  await button("Delete habit").click();
  await expect(button("Add a habit")).toBeVisible();
});
test("mobile can log and switch periods", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("link", { name: "Try the demo" }).first().click();
  await expect(page).toHaveURL(/\/demo$/);
  await page.reload();
  await page.locator(".today").first().click();
  await page.getByRole("button", { name: "Add one" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByLabel("Activity period").selectOption("13");
  await expect(page.locator(".cells").first().locator(">*")).toHaveCount(91);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
});

test("landing page sample is isolated and signup is reachable", async ({
  page,
}) => {
  await page.goto("/");
  const today = page.locator(".today");
  await expect(today).toHaveClass(/l0/);
  await page.getByRole("button", { name: "Log today" }).click();
  await expect(today).toHaveClass(/l4/);
  await page.getByRole("button", { name: "Read a book", exact: true }).click();
  await expect(today).toHaveAttribute("aria-label", /^Read a book/);
  expect(
    await page.evaluate(() => localStorage.getItem("dayleaf.demo")),
  ).toBeNull();
  await page.getByRole("link", { name: "FAQ" }).click();
  await page.getByText("What do the colors mean?").click();
  await expect(page.getByText(/Each habit has its own color/)).toBeVisible();
  await page.getByRole("link", { name: "Start tracking free" }).click();
  await expect(
    page.getByRole("heading", { name: "Create account" }),
  ).toBeVisible();
});
test("reduce a habit and lower the weekly limit without losing counts", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("New habit").click();
  await button("Reduce").click();
  await page.getByLabel("Habit name").fill("Soda");
  await page.getByLabel("Weekly limit").fill("3");
  await button("Create habit").click();
  const card = page.locator("article").filter({ hasText: "Soda" });
  await card.getByText("Log occurrence").click();
  await card.getByText("Today · 1").click();
  await button("Add one").click();
  await button("Save").click();
  await card.getByText("Weekly limit · 3").click();
  await page.getByLabel("Weekly limit").fill("0");
  await button("Save").click();
  await page.reload();
  await expect(card).toContainText("2 over limit");
  await expect(card).not.toContainText("day streak");
  await expect(card.locator(".today")).toHaveClass(/l2/);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
});

test("returning demo users keep their edits and can remove the reduction example", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() =>
    localStorage.setItem(
      "dayleaf.demo",
      JSON.stringify([
        {
          id: crypto.randomUUID(),
          name: "My walk",
          icon: 0,
          color: 0,
          days: { "2026-08-01": 2 },
        },
      ]),
    ),
  );
  await page.goto("/demo");
  await expect(page.getByRole("heading", { name: "My walk" })).toBeVisible();
  await page.reload();
  await expect(page.locator("article")).toHaveCount(2);
  await page.getByRole("button", { name: "Edit Sugary drinks" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete habit" }).click();
  await expect(page.locator("article")).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole("heading", { name: "My walk" })).toBeVisible();
  await expect(page.locator("article")).toHaveCount(1);
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("dayleaf.demo")!)[0].days,
    ),
  ).toEqual({ "2026-08-01": 2 });
});

for (const width of [1280, 390])
  test(`add a passkey, sign in with it and remove it at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
      },
    });
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const email = crypto.randomUUID() + "@example.com";
    await page.goto("/sign-up");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("long-test-password");
    await button("Create account").click();
    await page.locator("summary").click();
    await button("Passkeys").click();
    const password = page.getByLabel("Confirm your password");
    await button("Add a passkey").click();
    await password.fill("wrong-test-password");
    await button("Continue").click();
    await expect(page.getByRole("alert")).toHaveText("Incorrect password.");
    await page.screenshot({ path: test.info().outputPath("confirm.png") });
    await password.fill("long-test-password");
    await button("Continue").click();
    await expect(page.getByText("Not used yet")).toBeVisible();
    await button("Add a passkey").click();
    await password.fill("long-test-password");
    await button("Continue").click();
    await expect(page.getByRole("alert")).toContainText(
      "already has a passkey",
    );
    await button("Close").click();
    await page.locator("summary").click();
    await button("Sign out").click();
    await page.goto("/sign-in");
    await button("Sign in with a passkey").click();
    await expect(button("Add a habit")).toBeVisible();
    await page.locator("summary").click();
    await expect(page.getByText(email)).toBeVisible();
    await button("Passkeys").click();
    await expect(page.getByText(/Last used/)).toBeVisible();
    await page.screenshot({
      path: test.info().outputPath("passkeys.png"),
    });
    expect(await page.evaluate(() => document.body.scrollWidth)).toBe(width);
    await page.getByRole("button", { name: /^Remove passkey/ }).click();
    await button("Remove").click();
    await expect(page.getByText(/Last used/)).toHaveCount(0);
  });
