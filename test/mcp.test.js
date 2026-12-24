const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const readline = require("node:readline");
const { spawn } = require("node:child_process");

const root = path.resolve(__dirname, "..");

function startClient() {
  const child = spawn(process.execPath, ["mcp-server.js"], { cwd: root });
  const pending = new Map();
  readline.createInterface({ input: child.stdout }).on("line", (line) => {
    const message = JSON.parse(line);
    const resolve = pending.get(message.id);
    if (resolve) { pending.delete(message.id); resolve(message); }
  });
  let nextId = 1;
  const call = (method, params) => new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${method}`)), 5000);
    pending.set(id, (message) => { clearTimeout(timer); resolve(message); });
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });
  return { call, stop: () => child.kill() };
}

test("MCP server handshake, tools, and errors", async (t) => {
  const client = startClient();
  t.after(client.stop);

  const init = await client.call("initialize", { protocolVersion: "2024-11-05" });
  assert.equal(init.result.serverInfo.name, "revenue-companion");

  const list = await client.call("tools/list");
  assert.deepEqual(list.result.tools.map((tool) => tool.name).sort(), ["revenue_chat", "revenue_list_context"]);

  const context = await client.call("tools/call", { name: "revenue_list_context", arguments: {} });
  assert.match(context.result.content[0].text, /\.github\/agents\//);

  const empty = await client.call("tools/call", { name: "revenue_chat", arguments: { message: "" } });
  assert.match(empty.error.message, /message is required/i);

  const unknown = await client.call("tools/call", { name: "nope", arguments: {} });
  assert.equal(unknown.error.code, -32602);

  const missing = await client.call("does/not/exist");
  assert.equal(missing.error.code, -32601);
});
