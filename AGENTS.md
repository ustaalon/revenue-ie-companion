# Revenue Companion agent guidance

## Project purpose

Revenue Companion is an unofficial, local-only browser interface and MCP server for GitHub Copilot CLI. It helps users work with Irish Revenue topics while automatically loading the repository's agents and skills.

## Important constraints

- Never request, store, or expose passwords, PPS numbers, payment details, broker credentials, certificates, or private tax documents.
- Keep browser conversations and attachments local to the user's device.
- Preserve the distinction between Revenue Companion and official Revenue services.
- Prefer official Revenue guidance and identify uncertainty rather than inventing tax treatment.

## Development

- Browser entrypoint: `index.html`, `app.js`, and `styles.css`.
- Copilot bridge: `server.js` and shared execution in `copilot-core.js`.
- MCP entrypoint: `mcp-server.js`.
- Repository agents and skills live under `.github/`.
- Validate JavaScript changes with `npm run check` (runs `node --check` on `app.js`, `server.js`, `copilot-core.js`, and `mcp-server.js`) and `npm test` (Node built-in test runner, tests in `test/`). UI changes should also pass `npm run test:e2e` (Playwright, specs in `e2e/`, includes accessibility checks).

## Also

- Front-end scripts: `redact.js` (sensitive-data detection), `tools.js` (planner), `sw.js` (service worker). Chat uses the `/api/chat/stream` NDJSON endpoint.
- Planner and calculators must never hard-code tax rates or deadlines.
- `npm run check` also covers these files; update it when adding JS files.

- Desktop shell: `electron/main.js` starts or reuses the local server and loads only `http://127.0.0.1:<port>/`; keep `asar: false` because Copilot CLI is run with the app folder as its working directory.

