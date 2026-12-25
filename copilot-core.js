const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const root = path.resolve(__dirname);
const contextFiles = [
  ".github/agents/employee-share-tax-assistant.agent.md",
  ".github/agents/revenue-year-end-assistant.agent.md",
  ".github/agents/ros-filing-guide.agent.md",
  ".github/agents/paye-credits-assistant.agent.md",
  ".github/agents/rental-income-assistant.agent.md",
  ".github/agents/capital-gains-tax-assistant.agent.md",
  ".github/agents/vat-assistant.agent.md",
  ".github/skills/espp-employer-shares/SKILL.md",
  ".github/skills/form-11-preparation/SKILL.md",
  ".github/skills/revenue-year-end-checklist/SKILL.md",
  ".github/skills/ros-pay-and-file/SKILL.md",
  ".github/skills/paye-tax-credits/SKILL.md",
  ".github/skills/rental-income-preparation/SKILL.md",
  ".github/skills/cgt-disposal-schedule/SKILL.md",
  ".github/skills/vat-return-preparation/SKILL.md",
  "README.md"
];

// Keeps the prompt well under the Windows command-line limit by loading only relevant files.
const topics = {
  shares: { pattern: /espp|rsu|share|option|employer|stock|equity|vest|payslip/i, files: [".github/agents/employee-share-tax-assistant.agent.md", ".github/skills/espp-employer-shares/SKILL.md"] },
  yearEnd: { pattern: /year.?end|form 11|self.?assess|return|preliminary|deadline|self.?employ/i, files: [".github/agents/revenue-year-end-assistant.agent.md", ".github/skills/revenue-year-end-checklist/SKILL.md", ".github/skills/form-11-preparation/SKILL.md"] },
  ros: { pattern: /\bros\b|pay and file|submit|filing|acknowledg/i, files: [".github/agents/ros-filing-guide.agent.md", ".github/skills/ros-pay-and-file/SKILL.md"] },
  paye: { pattern: /paye|tax credit|relief|p60|payslip|myaccount|medical|rent credit/i, files: [".github/agents/paye-credits-assistant.agent.md", ".github/skills/paye-tax-credits/SKILL.md"] },
  rental: { pattern: /rent(al)?\b|landlord|tenant|property|letting/i, files: [".github/agents/rental-income-assistant.agent.md", ".github/skills/rental-income-preparation/SKILL.md"] },
  cgt: { pattern: /\bcgt\b|capital gain|disposal|sold|sale of|crypto|etf|fund/i, files: [".github/agents/capital-gains-tax-assistant.agent.md", ".github/skills/cgt-disposal-schedule/SKILL.md"] },
  vat: { pattern: /\bvat\b|value.added/i, files: [".github/agents/vat-assistant.agent.md", ".github/skills/vat-return-preparation/SKILL.md"] }
};
const maxContextChars = 16000;

function selectContextFiles(text) {
  const matched = [];
  Object.keys(topics).forEach((key) => {
    if (topics[key].pattern.test(text)) topics[key].files.forEach((file) => { if (matched.indexOf(file) < 0) matched.push(file); });
  });
  if (matched.length) return matched;
  return topics.yearEnd.files.slice(0, 1).concat(topics.ros.files.slice(0, 1));
}

function runCopilot(body, channel, options) {
  const spawnProcess = (options && options.spawn) || spawn;
  const onData = options && options.onData;
  const signal = options && options.signal;
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) return Promise.reject(createError("A message is required.", 400));

  const recentText = Array.isArray(body.history)
    ? body.history.slice(-4).filter((item) => item && typeof item.content === "string").map((item) => item.content).join("\n")
    : "";
  const selectedContextFiles = [
    ...selectContextFiles(`${message}\n${recentText}`),
    ...(Array.isArray(body.contextFiles) ? body.contextFiles : [])
  ];
  let usedChars = 0;
  const markdownContext = selectedContextFiles
    .filter((relativePath, index, all) => contextFiles.indexOf(relativePath) >= 0 && all.indexOf(relativePath) === index)
    .map(readContext)
    .filter((block) => {
      if (!block || usedChars + block.length > maxContextChars) return false;
      usedChars += block.length;
      return true;
    })
    .join("\n\n");
  const taxYear = typeof body.taxYear === "string" && /^20\d\d$/.test(body.taxYear) ? body.taxYear : "";

  const history = Array.isArray(body.history)
    ? body.history.slice(-8)
      .filter((item) => item && typeof item.content === "string")
      .map((item) => `${item.role === "user" ? "User" : "Assistant"}: ${item.content}`)
      .join("\n")
    : "";
  const prompt = [
    `You are responding through the Revenue Companion ${channel || "interface"}.`,
    "Use the repository's relevant agents and skills automatically. Do not ask the user to select an agent or skill.",
    taxYear ? `The user is working on tax year ${taxYear}; verify year-specific rules on revenue.ie.` : "",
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
    let cancelled = false;
    const onAbort = () => { cancelled = true; if (child.kill) child.kill(); };
    if (signal) {
      if (signal.aborted) onAbort(); else signal.addEventListener("abort", onAbort, { once: true });
    }
    child.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      stdout += text;
      if (onData) onData(text);
    });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.on("error", (error) => {
      removeTemp(tempDir);
      reject(createError(`Could not start Copilot CLI: ${error.message}`, 502));
    });
    child.on("close", (code) => {
      removeTemp(tempDir);
      if (signal) signal.removeEventListener("abort", onAbort);
      if (cancelled) {
        reject(createError("Request cancelled.", 499));
        return;
      }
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

module.exports = { contextFiles, root, runCopilot, selectContextFiles };
