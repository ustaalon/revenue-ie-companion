const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const root = path.resolve(__dirname, "..");
const appRoot = path.resolve(__dirname);
const port = Number(process.env.PORT || 3210);
const maxBody = 50 * 1024 * 1024;
const contextFiles = [
  ".github/agents/employee-share-tax-assistant.agent.md",
  ".github/agents/revenue-year-end-assistant.agent.md",
  ".github/agents/ros-filing-guide.agent.md",
  ".github/skills/espp-employer-shares/SKILL.md",
  ".github/skills/form-11-preparation/SKILL.md",
  ".github/skills/revenue-year-end-checklist/SKILL.md",
  ".github/skills/ros-pay-and-file/SKILL.md",
  "copilot-agent-ui/README.md"
];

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
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) {
    sendJson(response, 400, { error: "A message is required." });
    return;
  }

  const skillInstruction = "Use the repository's relevant agents and skills automatically. Do not ask the user to select an agent or skill.";
  const selectedContextFiles = [
    ...contextFiles.filter((relativePath) => relativePath.startsWith(".github/")),
    ...(Array.isArray(body.contextFiles) ? body.contextFiles : [])
  ];
  const markdownContext = selectedContextFiles
    .filter((relativePath) => contextFiles.indexOf(relativePath) >= 0)
    .map((relativePath) => {
      const filePath = path.join(root, relativePath);
      return fs.existsSync(filePath)
        ? `--- ${relativePath} ---\n${fs.readFileSync(filePath, "utf8")}`
        : "";
    })
    .filter(Boolean)
    .join("\n\n");
  const history = Array.isArray(body.history)
    ? body.history.slice(-8).filter((item) => item && typeof item.content === "string")
      .map((item) => `${item.role === "user" ? "User" : "Assistant"}: ${item.content}`)
      .join("\n")
    : "";
  const prompt = [
    "You are responding through the Revenue Companion UI.",
    skillInstruction,
    markdownContext ? `Selected repository markdown context:\n${markdownContext}` : "",
    history ? `Recent conversation:\n${history}` : "",
    `User's latest message:\n${message}`,
    "Answer directly and concisely. Respect the relevant repository agent instructions and safety boundaries."
  ].filter(Boolean).join("\n\n");

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "copilot-agent-studio-"));
  const args = [
    "--no-color",
    "--silent",
    "--output-format", "text",
    "--no-ask-user",
    "--add-dir", root,
    "-C", root,
    "-p", prompt
  ];
  try {
    const attachments = Array.isArray(body.attachments) ? body.attachments.slice(0, 8) : [];
    attachments.forEach((attachment, index) => {
      if (!attachment || typeof attachment.name !== "string" || typeof attachment.data !== "string") return;
      const match = attachment.data.match(/^data:[^;]+;base64,(.+)$/);
      if (!match) return;
      const safeName = path.basename(attachment.name).replace(/[^a-zA-Z0-9._-]/g, "_") || `attachment-${index}`;
      const filePath = path.join(tempDir, `${index}-${safeName}`);
      fs.writeFileSync(filePath, Buffer.from(match[1], "base64"));
      args.push("--attachment", filePath);
    });
  } catch (error) {
    fs.rmSync(tempDir, { recursive: true, force: true });
    sendJson(response, 400, { error: "One or more attachments could not be read." });
    return;
  }

  const child = spawn("copilot", args, { cwd: root, windowsHide: true });
  let stdout = "";
  let stderr = "";
  let settled = false;

  child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
  child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
  child.on("error", (error) => {
    if (settled) return;
    settled = true;
    fs.rmSync(tempDir, { recursive: true, force: true });
    sendJson(response, 502, { error: `Could not start Copilot CLI: ${error.message}` });
  });
  child.on("close", (code) => {
    if (settled) return;
    settled = true;
    fs.rmSync(tempDir, { recursive: true, force: true });
    const reply = stdout.trim();
    if (code !== 0 || !reply) {
      sendJson(response, 502, {
        error: stderr.trim() || `Copilot CLI exited with code ${code}.`
      });
      return;
    }
    sendJson(response, 200, { reply });
  });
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
