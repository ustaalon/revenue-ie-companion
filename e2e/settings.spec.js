const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;

test("settings has its own route that survives refresh", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Settings/ }).click();
  await expect(page).toHaveURL(/\/settings\/$/);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.getByRole("button", { name: "Back to chat" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("deep-linking to /settings/ works", async ({ page }) => {
  await page.goto("/settings/");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
});

test("appearance defaults to System and remembers the chosen option", async ({ page }) => {
  await page.goto("/settings/");
  const system = page.locator('[data-theme-choice="system"]');
  await expect(system).toHaveAttribute("aria-pressed", "true");

  await page.locator('[data-theme-choice="dark"]').click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator('[data-theme-choice="dark"]')).toHaveAttribute("aria-pressed", "true");
  await expect(system).toHaveAttribute("aria-pressed", "false");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator('[data-theme-choice="dark"]')).toHaveAttribute("aria-pressed", "true");

  await page.locator('[data-theme-choice="light"]').click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("System follows the OS color scheme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("support links point to PayPal and Ko-fi", async ({ page }) => {
  await page.goto("/settings/");
  await expect(page.getByRole("link", { name: /PayPal/ })).toHaveAttribute("href", "https://paypal.me/ustaalon");
  await expect(page.getByRole("link", { name: /Ko-fi/ })).toHaveAttribute("href", "https://ko-fi.com/ustaalon");
});

test("shows a banner when Copilot CLI is unavailable", async ({ page }) => {
  await page.route("**/api/health", (route) => route.fulfill({ json: { ok: true, copilot: false } }));
  await page.goto("/");
  await expect(page.locator("#health-banner")).toContainText("Copilot CLI was not found");
});

test("no banner when Copilot CLI is available", async ({ page }) => {
  await page.route("**/api/health", (route) => route.fulfill({ json: { ok: true, copilot: true } }));
  await page.goto("/");
  await expect(page.locator("#health-banner")).toBeHidden();
});

for (const scheme of ["light", "dark"]) {
  for (const route of ["/", "/settings/"]) {
    test(`no serious accessibility violations on ${route} (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(route);
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
      const serious = results.violations.filter((v) => ["serious", "critical"].includes(v.impact));
      expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    });
  }
}
