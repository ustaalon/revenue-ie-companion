const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const { spawn } = require("node:child_process");

const root = path.resolve(__dirname, "..");
let child;
let port;

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.listen(0, "127.0.0.1", () => {
      const { port: found } = probe.address();
      probe.close(() => resolve(found));
    });
    probe.on("error", reject);
  });
}

function request(method, urlPath, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method, path: urlPath, headers }, (res) => {
      let data = "";
      res.on("data", (chunk) => { data += chunk; });
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

test.before(async () => {
  port = await freePort();
  child = spawn(process.execPath, ["server.js"], { cwd: root, env: { ...process.env, PORT: String(port) } });
  await new Promise((resolve, reject) => {
    child.stdout.on("data", (chunk) => { if (chunk.toString().includes("running")) resolve(); });
    child.on("error", reject);
    setTimeout(() => reject(new Error("Server did not start.")), 5000);
  });
});

test.after(() => { if (child) child.kill(); });

test("serves the app shell for root, settings, and chat routes", async () => {
  for (const route of ["/", "/settings/", "/chat/abc123/"]) {
    const res = await request("GET", route);
    assert.equal(res.status, 200, route);
    assert.match(res.body, /<html/i, route);
  }
});

test("serves only allowed static assets", async () => {
  for (const asset of ["/app.js", "/styles.css", "/icon.png"]) {
    assert.equal((await request("GET", asset)).status, 200, asset);
  }
  for (const blocked of ["/server.js", "/.git/config", "/package.json", "/..%2fserver.js"]) {
    assert.equal((await request("GET", blocked)).status, 404, blocked);
  }
});

test("rejects non-local origins and hosts", async () => {
  const origin = await request("GET", "/api/context", { headers: { Origin: "https://evil.example" } });
  assert.equal(origin.status, 403);
  const host = await request("GET", "/api/context", { headers: { Host: "evil.example" } });
  assert.equal(host.status, 403);
});

test("lists context files", async () => {
  const res = await request("GET", "/api/context");
  assert.equal(res.status, 200);
  const { files } = JSON.parse(res.body);
  assert.ok(files.some((file) => file.category === "Agent"));
  assert.ok(files.some((file) => file.category === "Skill"));
});

test("health endpoint reports Copilot CLI availability", async () => {
  const res = await request("GET", "/api/health");
  assert.equal(res.status, 200);
  const health = JSON.parse(res.body);
  assert.equal(health.ok, true);
  assert.equal(typeof health.copilot, "boolean");
});

test("chat requires a message", async () => {
  const res = await request("POST", "/api/chat", {
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "   " })
  });
  assert.equal(res.status, 400);
  assert.match(JSON.parse(res.body).error, /message is required/i);
});

test("chat rejects invalid JSON", async () => {
  const res = await request("POST", "/api/chat", { headers: { "Content-Type": "application/json" }, body: "{nope" });
  assert.equal(res.status, 400);
});
