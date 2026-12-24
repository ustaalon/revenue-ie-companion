const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const root = path.resolve(__dirname);
const contextFiles = [
  ".github/agents/employee-share-tax-assistant.agent.md",
  ".github/agents/revenue-year-end-assistant.agent.md",
  ".github/agents/ros-filing-guide.agent.md",
  ".github/skills/espp-employer-shares/SKILL.md",
  ".github/skills/form-11-preparation/SKILL.md",
  ".github/skills/revenue-year-end-checklist/SKILL.md",
  ".github/skills/ros-pay-and-file/SKILL.md",
  "README.md"
];

function runCopilot(body, channel, options) {
  const spawnProcess = (options && options.spawn) || spawn;
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) return Promise.reject(createError("A message is required.", 400));

  const selectedContextFiles = [
    ...contextFiles.filter((relativePath) => relativePath.startsWith(".github/")),
    ...(Array.isArray(body.contextFiles) ? body.contextFiles : [])
  ];
  const markdownContext = selectedContextFiles
    .filter((relativePath) => contextFiles.indexOf(relativePath) >= 0)
    .map(readContext)
    .filter(Boolean)
    .join("\n\n");
  const history = Array.isArray(body.history)
    ? body.history.slice(-8)
      .filter((item) => item && typeof item.content === "string")
      .map((item) => `${item.role === "user" ? "User" : "Assistant"}: ${item.content}`)
      .join("\n")
    : "";
  const prompt = [
    `You are responding through the Revenue Companion ${channel || "interface"}.`,
    "Use the repository's relevant agents and skills automatically. Do not ask the user to select an agent or skill.",
    markdownContext ? `Selected repository markdown context:\n${markdownContext}` : "",
    history ? `Recent conversation:\n${history}` : "",
    `User's latest message:\n${message}`,
    "Answer directly and concisely. Respect the relevant repository agent instructions and safety boundaries."
  ].filter(Boolean).join("\n\n");

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "revenue-companion-"));
  const args = [
    "--no-color", "--silent", "--output-format", "text", "--no-ask-user",
    "--add-dir", root, "-C", root, "-p", prompt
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
    removeTemp(tempDir);
    return Promise.reject(createError("One or more attachments could not be read.", 400));
  }

  return new Promise((resolve, reject) => {
    const child = spawnProcess("copilot", args, { cwd: root, windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.on("error", (error) => {
      removeTemp(tempDir);
      reject(createError(`Could not start Copilot CLI: ${error.message}`, 502));
    });
    child.on("close", (code) => {
      removeTemp(tempDir);
      const reply = stdout.trim();
      if (code !== 0 || !reply) {
        reject(createError(stderr.trim() || `Copilot CLI exited with code ${code}.`, 502));
        return;
      }
      resolve(reply);
    });
  });
}

function readContext(relativePath) {
  const filePath = path.join(root, relativePath);
  return fs.existsSync(filePath) ? `--- ${relativePath} ---\n${fs.readFileSync(filePath, "utf8")}` : "";
}

function removeTemp(tempDir) {
  fs.rmSync(tempDir, { recursive: true, force: true });
}

function createError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

module.exports = { contextFiles, root, runCopilot };
