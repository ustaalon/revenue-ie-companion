# Revenue Companion

A dependency-free browser UI for chatting with the repository's `.github/agents` and attaching `.github/skills`.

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
