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
- Validate JavaScript changes with `node --check app.js`, `node --check server.js`, `node --check copilot-core.js`, and `node --check mcp-server.js`.
