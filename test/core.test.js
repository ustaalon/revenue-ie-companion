const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { EventEmitter } = require("node:events");
const { contextFiles, runCopilot } = require("../copilot-core");

// Fake child process that records its arguments and replies asynchronously.
function fakeSpawn({ stdout = "", stderr = "", code = 0, error } = {}) {
  const calls = [];
  const spawn = (command, args, options) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    const attached = args.map((value, i) => args[i - 1] === "--attachment" ? { path: value, content: fs.existsSync(value) ? fs.readFileSync(value, "utf8") : null } : null).filter(Boolean);
    calls.push({ command, args, options, attached });
    setImmediate(() => {
      if (error) return child.emit("error", new Error(error));
      if (stdout) child.stdout.emit("data", Buffer.from(stdout));
      if (stderr) child.stderr.emit("data", Buffer.from(stderr));
      child.emit("close", code);
    });
    return child;
  };
  return { spawn, calls };
}

const promptOf = (call) => call.args[call.args.indexOf("-p") + 1];

test("rejects a missing or blank message with status 400", async () => {
  for (const message of [undefined, "", "   ", 42]) {
    await assert.rejects(runCopilot({ message }), (error) => error.statusCode === 400);
  }
});

test("returns the trimmed Copilot reply and uses non-interactive flags", async () => {
  const fake = fakeSpawn({ stdout: "  Hello there \n" });
  const reply = await runCopilot({ message: "Hi" }, "UI", { spawn: fake.spawn });
  assert.equal(reply, "Hello there");
  const { command, args } = fake.calls[0];
  assert.equal(command, "copilot");
  for (const flag of ["--no-color", "--silent", "--no-ask-user", "--add-dir", "-C", "-p"]) {
    assert.ok(args.includes(flag), flag);
  }
});

test("prompt names the channel, includes the message, and loads default agents and skills", async () => {
  const fake = fakeSpawn({ stdout: "ok" });
  await runCopilot({ message: "What is Form 11?" }, "MCP server", { spawn: fake.spawn });
  const prompt = promptOf(fake.calls[0]);
  assert.match(prompt, /Revenue Companion MCP server/);
  assert.match(prompt, /What is Form 11\?/);
  assert.ok(prompt.includes("--- .github/agents/revenue-year-end-assistant.agent.md ---"));
  assert.ok(!prompt.includes("--- .github/agents/vat-assistant.agent.md ---"));
});

test("ignores context files that are not on the allowlist", async () => {
  const fake = fakeSpawn({ stdout: "ok" });
  await runCopilot({ message: "Hi", contextFiles: ["package.json", "../secrets.md"] }, "UI", { spawn: fake.spawn });
  const prompt = promptOf(fake.calls[0]);
  assert.ok(!prompt.includes("--- package.json ---"));
  assert.ok(!prompt.includes("secrets.md"));
});

test("includes only the last 8 history items and skips malformed ones", async () => {
  const history = Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `turn-${i}` }));
  history.push(null, { role: "user", content: 5 });
  const fake = fakeSpawn({ stdout: "ok" });
  await runCopilot({ message: "Hi", history }, "UI", { spawn: fake.spawn });
  const prompt = promptOf(fake.calls[0]);
  assert.ok(prompt.includes("User: turn-10"));
  assert.ok(!prompt.includes("turn-3"));
});

test("writes valid attachments to a sanitized temp file and cleans up afterwards", async () => {
  const data = "data:text/plain;base64," + Buffer.from("receipt").toString("base64");
  const fake = fakeSpawn({ stdout: "ok" });
  await runCopilot({
    message: "Hi",
    attachments: [
      { name: "../../evil name.txt", data },
      { name: "bad.txt", data: "not-a-data-url" },
      { name: 5, data }
    ]
  }, "UI", { spawn: fake.spawn });
  const { attached } = fake.calls[0];
  assert.equal(attached.length, 1);
  assert.equal(attached[0].content, "receipt");
  assert.match(attached[0].path, /0-evil_name\.txt$/);
  assert.ok(!fs.existsSync(attached[0].path), "temp file removed");
});

test("limits attachments to 8", async () => {
  const data = "data:text/plain;base64," + Buffer.from("x").toString("base64");
  const fake = fakeSpawn({ stdout: "ok" });
  await runCopilot({ message: "Hi", attachments: Array.from({ length: 12 }, (_, i) => ({ name: `f${i}.txt`, data })) }, "UI", { spawn: fake.spawn });
  assert.equal(fake.calls[0].attached.length, 8);
});

test("reports a non-zero exit with stderr and status 502", async () => {
  const fake = fakeSpawn({ stderr: "not signed in", code: 1 });
  await assert.rejects(runCopilot({ message: "Hi" }, "UI", { spawn: fake.spawn }), (error) => {
    return error.statusCode === 502 && /not signed in/.test(error.message);
  });
});

test("reports an empty reply as an error", async () => {
  const fake = fakeSpawn({ stdout: "   ", code: 0 });
  await assert.rejects(runCopilot({ message: "Hi" }, "UI", { spawn: fake.spawn }), (error) => error.statusCode === 502);
});

test("reports a missing Copilot CLI", async () => {
  const fake = fakeSpawn({ error: "spawn copilot ENOENT" });
  await assert.rejects(runCopilot({ message: "Hi" }, "UI", { spawn: fake.spawn }), (error) => {
    return error.statusCode === 502 && /Could not start Copilot CLI/.test(error.message);
  });
});
