const http = require("http");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const appRoot = path.resolve(__dirname);
const { contextFiles, root, runCopilot } = require("./copilot-core");
const port = Number(process.env.PORT || 3210);
const maxBody = 50 * 1024 * 1024;
const packageVersion = require("./package.json").version;
const server = http.createServer((request, response) => {
  if (!isLocalOrigin(request.headers.origin) || !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(request.headers.host || "")) {
    sendJson(response, 403, { error: "Only local access is allowed." });
    return;
  }

  if (request.method === "GET" && request.url === "/api/health") {
    checkCopilot().then((copilot) => sendJson(response, 200, { ok: true, copilot, version: packageVersion }));
    return;
  }

  if (request.method === "POST" && request.url === "/api/chat/stream") {
    readBody(request)
      .then((body) => handleChatStream(body, request, response))
      .catch((error) => sendJson(response, 400, { error: error.message }));
    return;
  }

  if (request.method === "POST" && request.url === "/api/chat") {
    readBody(request)
      .then((body) => handleChat(body, response))
      .catch((error) => sendJson(response, 400, { error: error.message }));
    return;
  }

  if (request.method === "GET" && request.url === "/api/context") {
    sendJson(response, 200, {
      files: contextFiles.filter((relativePath) => fs.existsSync(path.join(root, relativePath))).map((relativePath) => ({
        path: relativePath,
        label: contextLabel(relativePath),
        category: relativePath.startsWith(".github/agents/") ? "Agent" : relativePath.startsWith(".github/skills/") ? "Skill" : "Workspace"
      }))
    });
    return;
  }

  serveStatic(request, response);
});

const host = process.env.HOST || "127.0.0.1";
server.listen(port, host, () => {
  console.log(`Revenue Companion running at http://${host}:${port}`);
  console.log(`Copilot workspace: ${root}`);
});

// Streams newline-delimited JSON events; the client disconnecting cancels Copilot.
function handleChatStream(body, request, response) {
  const controller = new AbortController();
  response.on("close", () => { if (!response.writableEnded) controller.abort(); });
  response.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" });
  const send = (event) => { if (!response.writableEnded) response.write(JSON.stringify(event) + "\n"); };
  runCopilot(body, "UI", { signal: controller.signal, onData: (text) => send({ type: "chunk", text }) })
    .then((reply) => { send({ type: "done", reply }); response.end(); })
    .catch((error) => { send({ type: "error", error: error.message, status: error.statusCode || 502 }); response.end(); });
}

function handleChat(body, response) {
  runCopilot(body, "UI")
    .then((reply) => sendJson(response, 200, { reply }))
    .catch((error) => sendJson(response, error.statusCode || 502, { error: error.message }));
}

const staticFiles = {
  "/index.html": { file: path.join(appRoot, "index.html"), type: "text/html" },
  "/app.js": { file: path.join(appRoot, "app.js"), type: "text/javascript" },
  "/redact.js": { file: path.join(appRoot, "redact.js"), type: "text/javascript" },
  "/tools.js": { file: path.join(appRoot, "tools.js"), type: "text/javascript" },
  "/styles.css": { file: path.join(appRoot, "styles.css"), type: "text/css" },
  "/icon.png": { file: path.join(appRoot, "icon.png"), type: "image/png" },
  "/manifest.webmanifest": { file: path.join(appRoot, "manifest.webmanifest"), type: "application/manifest+json" },
  "/sw.js": { file: path.join(appRoot, "sw.js"), type: "text/javascript" }
};

function serveStatic(request, response) {
  const pathName = request.url.split("?")[0];
  const isChatRoute = pathName.indexOf("/chat/") === 0;
  const requested = pathName === "/" || pathName === "/settings" || pathName === "/settings/" || pathName === "/tools" || pathName === "/tools/" || isChatRoute
    ? "/index.html"
    : pathName;
  const entry = Object.prototype.hasOwnProperty.call(staticFiles, requested) ? staticFiles[requested] : null;
  if (!entry || !fs.existsSync(entry.file)) {
    sendJson(response, 404, { error: "Not found." });
    return;
  }
  response.writeHead(200, { "Content-Type": entry.type, "Cache-Control": "no-store" });
  fs.createReadStream(entry.file).pipe(response);
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let data = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      data += chunk;
      if (data.length > maxBody) {
        request.destroy();
        reject(new Error("Request body is too large."));
      }
    });
    request.on("end", () => {
      try { resolve(JSON.parse(data || "{}")); } catch (error) { reject(new Error("Request body must be valid JSON.")); }
    });
    request.on("error", reject);
  });
}

function checkCopilot() {
  if (process.env.REVENUE_COMPANION_SKIP_COPILOT_CHECK) return Promise.resolve(true);
  return new Promise((resolve) => {
    const child = spawn("copilot", ["--version"], { windowsHide: true });
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
  });
}

function isLocalOrigin(origin) {
  return !origin || /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin);
}

function sendJson(response, status, payload) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
}

function contextLabel(relativePath) {
  const parts = relativePath.split("/");
  if (relativePath.startsWith(".github/agents/")) return parts[parts.length - 1].replace(".agent.md", "");
  if (relativePath.startsWith(".github/skills/")) return parts[parts.length - 2];
  return parts[parts.length - 1];
}
