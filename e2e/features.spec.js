const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;

const ndjson = (...events) => events.map((event) => JSON.stringify(event)).join("\n") + "\n";
const mockReply = (page, reply) =>
  page.route("**/api/chat/stream", (route) => route.fulfill({
    contentType: "application/x-ndjson",
    body: ndjson({ type: "chunk", text: reply }, { type: "done", reply })
  }));

async function send(page, text) {
  await page.locator("#message-input").fill(text);
  await page.keyboard.press("Enter");
}

test("starter prompt fills the composer", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Form 11 checklist" }).click();
  await expect(page.locator("#message-input")).toHaveValue(/Form 11/);
});

test("answers show sources and the verify note, and can be retried", async ({ page }) => {
  await mockReply(page, "See https://www.revenue.ie/en/self-assessment/index.aspx for details.");
  await page.goto("/");
  await send(page, "Where do I look?");
  await expect(page.locator(".message-sources a")).toHaveAttribute("href", /revenue\.ie/);
  await expect(page.locator(".message-sources a")).toHaveAttribute("rel", /noopener/);
  await expect(page.locator(".answer-note")).toContainText("Verify");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.locator(".message.user")).toHaveCount(1);
  await expect(page.locator(".message.assistant")).toHaveCount(1);
});

test("sensitive data triggers the redaction dialog and can be masked", async ({ page }) => {
  let body;
  await page.route("**/api/chat/stream", (route) => {
    body = route.request().postDataJSON();
    return route.fulfill({ contentType: "application/x-ndjson", body: ndjson({ type: "done", reply: "ok" }) });
  });
  await page.goto("/");
  await send(page, "My PPS is 1234567TA");
  await expect(page.locator("#redact-dialog")).toBeVisible();
  await page.locator("#redact-mask").click();
  await expect(page.locator(".message.assistant")).toBeVisible();
  expect(body.message).not.toContain("1234567TA");
  expect(body.message).toContain("[REDACTED");
});

test("stop keeps a partial reply", async ({ page }) => {
  await page.route("**/api/chat/stream", () => { /* never responds */ });
  await page.goto("/");
  await send(page, "slow question");
  await expect(page.locator("#stop-button")).toBeVisible();
  await page.locator("#stop-button").click();
  await expect(page.locator(".message.assistant")).toContainText("Generation stopped");
  await expect(page.locator("#send-button")).toBeVisible();
});

test("conversations can be searched, renamed, and deleted", async ({ page }) => {
  await mockReply(page, "reply");
  await page.goto("/");
  await send(page, "Alpha topic");
  await expect(page.locator(".conversation-item")).toHaveCount(1);

  await page.locator("#conversation-search").fill("zzz");
  await expect(page.locator(".conversation-item")).toHaveCount(0);
  await page.locator("#conversation-search").fill("alpha");
  await expect(page.locator(".conversation-item")).toHaveCount(1);

  page.once("dialog", (dialog) => dialog.accept("Renamed chat"));
  await page.getByRole("button", { name: /^Rename/ }).click();
  await expect(page.locator(".conversation-item")).toContainText("Renamed chat");

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: /^Delete/ }).click();
  await expect(page.locator(".conversation-item")).toHaveCount(0);
});

test("export downloads the conversation as Markdown", async ({ page }) => {
  await mockReply(page, "exported answer");
  await page.goto("/");
  await send(page, "Export me");
  await expect(page.locator(".message.assistant")).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#export-chat").click()]);
  expect(download.suggestedFilename()).toMatch(/\.md$/);
});

test("keyboard shortcuts open help and focus the composer", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("?");
  await expect(page.locator("#shortcuts-dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("/");
  await expect(page.locator("#message-input")).toBeFocused();
});

test("planner stores checklist and dates locally and calculates a gain", async ({ page }) => {
  await page.goto("/tools/");
  await expect(page.getByRole("heading", { name: "Planner" })).toBeVisible();
  await page.locator("#checklist-input").fill("Broker statement");
  await page.getByRole("button", { name: "Add", exact: true }).first().click();
  await expect(page.locator("#checklist")).toContainText("Broker statement");
  await page.locator("#deadline-title").fill("My filing date");
  await page.locator("#deadline-date").fill("2030-01-31");
  await page.locator("#deadline-form").getByRole("button").click();
  await page.reload();
  await expect(page.locator("#checklist")).toContainText("Broker statement");
  await expect(page.locator("#deadline-list")).toContainText("My filing date");

  await page.locator("#calc-proceeds").fill("1000");
  await page.locator("#calc-cost").fill("400");
  await expect(page.locator("#calc-result")).toContainText("600");
});

test("clear data wipes local storage", async ({ page }) => {
  await mockReply(page, "reply");
  await page.goto("/");
  await send(page, "to be deleted");
  await expect(page.locator(".message.assistant")).toBeVisible();
  await page.goto("/settings/");
  page.once("dialog", (dialog) => dialog.accept());
  await page.locator("#clear-data").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator(".conversation-item")).toHaveCount(0);
});

test("mobile drawer opens from the menu button", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  await page.locator("#menu-toggle").click();
  await expect(page.getByRole("button", { name: /New chat/ })).toBeInViewport();
});

for (const theme of ["light", "dark"]) {
  test(`planner has no serious accessibility violations (${theme})`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem("revenue-tax-desk-theme", value), theme);
    await page.goto("/tools/");
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(results.violations.filter((v) => ["serious", "critical"].includes(v.impact))).toEqual([]);
  });
}
