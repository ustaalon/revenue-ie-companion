const http = require("http");
const fs = require("fs");
const path = require("path");
const appRoot = path.resolve(__dirname);
const { contextFiles, root, runCopilot } = require("./copilot-core");
const port = Number(process.env.PORT || 3210);
const maxBody = 50 * 1024 * 1024;
const server = http.createServer((request, response) => {
  setCors(response);

  if (request.method === "OPTIONS") {
    response.writeHead(204);
    response.end();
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

server.listen(port, "127.0.0.1", () => {
  console.log(`Revenue Companion running at http://127.0.0.1:${port}`);
  console.log(`Copilot workspace: ${root}`);
});

function handleChat(body, response) {
  runCopilot(body, "UI")
    .then((reply) => sendJson(response, 200, { reply }))
    .catch((error) => sendJson(response, error.statusCode || 502, { error: error.message }));
}

function serveStatic(request, response) {
  const pathName = request.url.split("?")[0];
  const isChatRoute = pathName.indexOf("/chat/") === 0;
  const requested = pathName === "/" || pathName === "/settings" || pathName === "/settings/" || isChatRoute
    ? "/index.html"
    : pathName;
  const file = path.resolve(appRoot, "." + requested);
  if (!file.startsWith(appRoot) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    sendJson(response, 404, { error: "Not found." });
    return;
  }
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
  response.writeHead(200, {
    "Content-Type": types[path.extname(file)] || "application/octet-stream",
    "Cache-Control": "no-store"
  });
  fs.createReadStream(file).pipe(response);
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

function setCors(response) {
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");
  response.setHeader("Access-Control-Allow-Private-Network", "true");
}

function sendJson(response, status, payload) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
}

function contextLabel(relativePath) {
  const parts = relativePath.split("/");
  if (relativePath.startsWith(".github/agents/")) return parts[parts.length - 1].replace(".agent.md", "");
  if (relativePath.startsWith(".github/skills/")) return parts[parts.length - 2];
  if (relativePath.startsWith("tools/")) return parts[parts.length - 2] + " README";
  return parts[parts.length - 1];
}
