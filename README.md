# Revenue Companion

A local, Revenue-focused chat interface for GitHub Copilot CLI. It automatically uses the repository's `.github/agents` and `.github/skills`, supports local conversations and file context, and keeps browser data on the user's device.

![Revenue Companion interface](docs/revenue-companion.png)

## Run

Run `node server.js` from this folder, then open `http://127.0.0.1:3210`. The server serves the UI and exposes a local bridge to the installed `copilot` command. Repository agents and skills are loaded automatically, and conversations are stored locally in the browser. The app requires this bridge and has no demo mode or alternate connection settings.

## Connect a Copilot bridge

The included bridge runs Copilot CLI in non-interactive prompt mode with the repository passed through `--add-dir`, so Copilot loads all `.github/agents` and `.github/skills` using its normal discovery rules. The bridge also includes all repository agent and skill Markdown in the prompt so Copilot can route automatically; files selected with **Add context** are uploaded only for that request and passed to Copilot CLI with `--attachment`, then removed from the temporary directory. It accepts a POST request at `http://127.0.0.1:3210/api/chat`.

The browser sends:

```json
{
  "message": "User message",
  "history": []
}
```

The local bridge loads the matching files from `.github/agents` and `.github/skills`, then passes the request to Copilot CLI. This UI does not contain credentials, call ROS, or expose secrets.

## Example usage

Start the app:

```powershell
node server.js
```

Then open `http://127.0.0.1:3210` and ask questions such as:

> Help me organise the information I need before preparing my Irish Form 11. Do not ask for passwords or PPS numbers.

You can add a local payslip or statement with **Add context**, or drag a file into the composer. Review any response against official Revenue guidance before acting.

## MCP server

Revenue Companion can run as a local [Model Context Protocol](https://modelcontextprotocol.io/) server over standard input/output:

```powershell
node mcp-server.js
```

The server exposes:

- `revenue_chat` â€” ask a question with optional conversation history and repository context.
- `revenue_list_context` â€” list the agents and skills loaded automatically.

Example generic MCP client configuration:

```json
{
  "mcpServers": {
    "revenue-companion": {
      "command": "node",
      "args": ["C:/path/to/revenue-ie-companion/mcp-server.js"]
    }
  }
}
```

The MCP server starts Copilot CLI locally; it does not expose a public network endpoint.

## Claude plugin

The repository includes `.claude-plugin/plugin.json` and `.mcp.json`. Install or add the repository as a Claude plugin using your Claude clientâ€™s plugin workflow, then enable the `revenue-companion` MCP server. Claude will be able to call the same `revenue_chat` and `revenue_list_context` tools.

Other MCP-capable AI clients can use the generic configuration above.

## Features

- Streaming replies with Stop, Retry, Copy, and a Sources list; unofficial-guidance note on every answer.
- Sensitive-data check (PPS, IBAN, card, password) with a mask-and-send option, run in your browser.
- Agents are routed by topic: year-end, ROS, employee shares, PAYE credits, rental income, capital gains, VAT.
- Tax-year selector, conversation search/rename/delete, Markdown export, print to PDF.
- Planner (`/tools/`): checklist, your own dates, and a gain calculator. It ships no tax rates or deadlines; enter values you have verified on revenue.ie.
- Shortcuts: `/` focus, `Alt+N` new chat, `?` help, `Esc` stop.
- Settings: delete all local data and copy diagnostics (no conversation content).

## Install from GitHub Packages

`@ustaalon/revenue-companion` 1.0.0 is published to GitHub Packages. GitHub Packages requires authentication even for public packages: create a personal access token (classic) with `read:packages` and add this to your user `~/.npmrc`:

```
@ustaalon:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=YOUR_TOKEN
```

Then run it with `npx @ustaalon/revenue-companion` (or `npm install -g @ustaalon/revenue-companion` and `revenue-companion`). Copilot CLI must be installed and signed in. Keep the token out of the repository.

## Desktop app (Electron)

Run `npm install`, then `npm run desktop` to open Revenue Companion in its own window. It starts the same local server on `127.0.0.1:3210` (or reuses one that is already running), loads only that local page, and opens external links in your default browser. Copilot CLI must be installed and signed in.

To package it: `npm run desktop:pack` (unpacked app in `dist/win-unpacked`) or `npm run desktop:dist` (installer for the current OS). Builds are unsigned, so Windows SmartScreen or macOS Gatekeeper will warn. Only the Windows unpacked build has been tested.

## MCP install snippets

Claude Desktop, Cursor and VS Code use the same server entry (adjust the path):

```json
{ "mcpServers": { "revenue-companion": { "command": "node", "args": ["C:/dev/revenue-ie/mcp-server.js"] } } }
```

In VS Code use the key `servers` in `.vscode/mcp.json`.

## Docker (untested example)

`docker build -t revenue-companion .` then `docker run -p 127.0.0.1:3210:3210 revenue-companion`. Copilot CLI must be available and signed in inside the container.

## Contributing

1. Fork the repository and create a focused branch.
2. Make the smallest change that solves the issue.
3. Validate your change with:

   ```powershell
   npm run check
   npm test
   npm run test:e2e   # Playwright UI tests; first run: npx playwright install chromium
   ```

   Tests use the built-in Node test runner (no dependencies) and run in CI on Linux and Windows via `.github/workflows/ci.yml`.

4. Open a pull request using the pull request template and describe how it was tested.

Developer agents `code-reviewer` and `principal-engineer` in `.github/agents/` can help review changes and plan designs when you use Copilot CLI in this repository. They are not loaded into the Revenue chat by default.

Keep the app local-only, do not add credentials or personal tax information, and preserve the distinction between this unofficial tool and official Revenue services.

## Support

For bugs and feature requests, open an issue at [GitHub Issues](https://github.com/ustaalon/revenue-ie-companion/issues) with reproduction steps and relevant error output. Do not include passwords, PPS numbers, payment details, or private tax documents.

For security concerns, do not open a public issue. Use GitHub's private security reporting for the repository or contact the maintainer privately.

If Revenue Companion is useful, you can support development via [PayPal](https://paypal.me/ustaalon) or [Ko-fi](https://ko-fi.com/ustaalon).

## Disclaimer

Revenue Companion is an unofficial community tool. Copilot responses can be inaccurate or incomplete; review official Revenue guidance and consult a qualified adviser before making filing or payment decisions.
