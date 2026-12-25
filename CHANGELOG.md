# Changelog

## 1.0.0

- Published as `@ustaalon/revenue-companion` on GitHub Packages.

- Streaming replies with a Stop button, Retry, Copy, and a Sources list built from links in the answer.
- Warning dialog that offers to mask PPS numbers, IBANs, card numbers and passwords before sending.
- Topic-based agent and skill routing, tax-year selector, and four new agents and skills: PAYE credits, rental income, capital gains, and VAT.
- Conversation search, rename, delete, Markdown export, and print/PDF.
- Planner view with a document checklist, your own dates, and a rate-free gain calculator.
- Keyboard shortcuts, mobile drawer, PWA manifest, delete-all-data and diagnostics in Settings.
- Electron desktop app (`npm run desktop`, `desktop:pack`, `desktop:dist`) and a slimmer Claude-style chat layout and scrollbar.
- `revenue-companion` bin entry, `HOST` env var, and an untested example Dockerfile.

## 1.0.0

- Local chat UI for GitHub Copilot CLI with Irish Revenue agents and skills loaded automatically.
- Chat history with per-chat URLs, Settings with light, dark and system themes, Markdown replies, and drag-and-drop attachments.
- MCP server (`mcp-server.js`) and Claude plugin metadata.
- Developer agents `code-reviewer` and `principal-engineer`.
- Local server restricted to localhost origins and an allowlist of static files.
- Tests and CI on Linux and Windows, Playwright UI and accessibility tests, Dependabot, and a security policy.
- Fixed unescaped attachment names in the UI, path handling in the static server, color contrast, and added a Copilot CLI availability banner.
