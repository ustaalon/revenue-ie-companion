const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "./e2e",
  timeout: 30000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: "http://127.0.0.1:3211", trace: "retain-on-failure" },
  webServer: {
    command: "node server.js",
    url: "http://127.0.0.1:3211/api/context",
    env: { PORT: "3211", REVENUE_COMPANION_SKIP_COPILOT_CHECK: "1" },
    reuseExistingServer: !process.env.CI
  }
});
