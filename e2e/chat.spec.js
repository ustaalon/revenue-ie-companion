const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;

const mockReply = (page, reply = "Here is **guidance**:\n\n- Step one\n- Step two") =>
  page.route("**/api/chat/stream", (route) => route.fulfill({
    contentType: "application/x-ndjson",
    body: JSON.stringify({ type: "chunk", text: reply }) + "\n" + JSON.stringify({ type: "done", reply }) + "\n"
  }));

test("empty state shows the brand and hides recent conversations", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Revenue Companion");
  await expect(page.getByRole("heading", { name: /How can I help/ })).toBeVisible();
  await expect(page.locator("#recent-conversations-section")).toBeHidden();
});

test("sends a message, renders Markdown, and gives the chat its own URL", async ({ page }) => {
  await mockReply(page);
  await page.goto("/");
  await page.locator("#message-input").fill("What is Form 11?");
  await page.keyboard.press("Enter");

  await expect(page.locator(".message.user")).toContainText("What is Form 11?");
  const reply = page.locator(".message.assistant .message-bubble");
  await expect(reply.locator("strong")).toHaveText("guidance");
  await expect(reply.locator("li")).toHaveCount(2);
  await expect(page.locator(".message.assistant .message-meta")).toHaveText("Revenue Companion");
  await expect(page).toHaveURL(/\/chat\/[^/]+\/$/);
  await expect(page.locator(".conversation-item")).toHaveCount(1);
});

test("chat survives a refresh on its own URL", async ({ page }) => {
  await mockReply(page, "Saved reply");
  await page.goto("/");
  await page.locator("#message-input").fill("Remember me");
  await page.keyboard.press("Enter");
  await expect(page.locator(".message.assistant")).toContainText("Saved reply");
  const url = page.url();

  await page.reload();
  await expect(page).toHaveURL(url);
  await expect(page.locator(".message.user")).toContainText("Remember me");
  await expect(page.locator(".message.assistant")).toContainText("Saved reply");
});

test("assistant HTML is escaped, not executed", async ({ page }) => {
  await mockReply(page, "<img src=x onerror=\"window.__xss=1\"> <script>window.__xss=1</script>");
  await page.goto("/");
  await page.locator("#message-input").fill("test");
  await page.keyboard.press("Enter");
  await expect(page.locator(".message.assistant")).toContainText("<img");
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  await expect(page.locator(".message.assistant img")).toHaveCount(0);
});

test("new chat starts empty and keeps the previous chat listed", async ({ page }) => {
  await mockReply(page);
  await page.goto("/");
  await page.locator("#message-input").fill("First question");
  await page.keyboard.press("Enter");
  await expect(page.locator(".message.assistant")).toBeVisible();

  await page.getByRole("button", { name: /New chat/ }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator(".message")).toHaveCount(0);
  await expect(page.locator(".conversation-item")).toHaveCount(1);

  await page.locator(".conversation-item").click();
  await expect(page.locator(".message.user")).toContainText("First question");
});

test("shows a friendly message when the request fails", async ({ page }) => {
  await page.route("**/api/chat/stream", (route) => route.fulfill({ status: 502, json: { error: "not signed in" } }));
  await page.goto("/");
  await page.locator("#message-input").fill("Hello");
  await page.keyboard.press("Enter");
  await expect(page.locator(".message.assistant")).toContainText("not signed in");
});

test("attachments can be added, listed, and removed with safe rendering", async ({ page }) => {
  await page.goto("/");
  await page.locator("#file-input").setInputFiles({ name: "<b>notes</b>.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  const chip = page.locator(".attachment-chip");
  await expect(chip).toHaveCount(1);
  await expect(chip.locator("span")).toHaveText("<b>notes</b>.txt");
  await expect(chip.locator("b")).toHaveCount(0);
  await chip.getByRole("button").click();
  await expect(chip).toHaveCount(0);
});

test("sends attachments with the chat request", async ({ page }) => {
  let body;
  await page.route("**/api/chat/stream", (route) => {
    body = route.request().postDataJSON();
    return route.fulfill({ json: { reply: "ok" } });
  });
  await page.goto("/");
  await page.locator("#file-input").setInputFiles({ name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(page.locator(".attachment-chip")).toHaveCount(1);
  await page.locator("#message-input").fill("see file");
  await page.keyboard.press("Enter");
  await expect(page.locator(".message.assistant")).toBeVisible();
  expect(body.message).toBe("see file");
  expect(body.attachments[0].name).toBe("a.txt");
  expect(body.attachments[0].data).toMatch(/^data:text\/plain;base64,/);
});

test("drag and drop adds a file to the composer", async ({ page }) => {
  await page.goto("/");
  const dataTransfer = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(["dropped"], "dropped.txt", { type: "text/plain" }));
    return transfer;
  });
  await page.locator("#composer").dispatchEvent("dragover", { dataTransfer });
  await expect(page.locator("#composer")).toHaveClass(/drag-active/);
  await page.locator("#composer").dispatchEvent("drop", { dataTransfer });
  await expect(page.locator(".attachment-chip span")).toHaveText("dropped.txt");
  await expect(page.locator("#composer")).not.toHaveClass(/drag-active/);
});
