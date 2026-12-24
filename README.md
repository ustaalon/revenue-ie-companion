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

## Contributing

1. Fork the repository and create a focused branch.
2. Make the smallest change that solves the issue.
3. Validate JavaScript changes with:

   ```powershell
   node --check app.js
   node --check server.js
   ```

4. Open a pull request describing the change and how it was tested.

Keep the app local-only, do not add credentials or personal tax information, and preserve the distinction between this unofficial tool and official Revenue services.

## Support

For bugs and feature requests, open an issue at [GitHub Issues](https://github.com/ustaalon/revenue-ie-companion/issues) with reproduction steps and relevant error output. Do not include passwords, PPS numbers, payment details, or private tax documents.

For security concerns, do not open a public issue. Use GitHub's private security reporting for the repository or contact the maintainer privately.

If Revenue Companion is useful, you can support development via [PayPal](https://paypal.me/ustaalon) or [Ko-fi](https://ko-fi.com/ustaalon).

## Disclaimer

Revenue Companion is an unofficial community tool. Copilot responses can be inaccurate or incomplete; review official Revenue guidance and consult a qualified adviser before making filing or payment decisions.
