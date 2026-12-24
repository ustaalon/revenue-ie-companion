const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { contextFiles, root } = require("../copilot-core");

function frontmatter(file) {
  const match = fs.readFileSync(file, "utf8").match(/^---\r?\n([\s\S]*?)\r?\n---/);
  assert.ok(match, `${file} needs frontmatter`);
  return Object.fromEntries(match[1].split(/\r?\n/).map((line) => {
    const index = line.indexOf(":");
    return [line.slice(0, index).trim(), line.slice(index + 1).trim()];
  }));
}

test("every default context file exists", () => {
  for (const relativePath of contextFiles) {
    assert.ok(fs.existsSync(path.join(root, relativePath)), relativePath);
  }
});

test("agents have name matching filename and a description", () => {
  const dir = path.join(root, ".github", "agents");
  const files = fs.readdirSync(dir).filter((name) => name.endsWith(".agent.md"));
  assert.ok(files.length > 0);
  for (const name of files) {
    const meta = frontmatter(path.join(dir, name));
    assert.equal(meta.name, name.replace(".agent.md", ""), name);
    assert.ok(meta.description, `${name} description`);
  }
});

test("skills have name matching folder and a description", () => {
  const dir = path.join(root, ".github", "skills");
  for (const folder of fs.readdirSync(dir)) {
    const meta = frontmatter(path.join(dir, folder, "SKILL.md"));
    assert.equal(meta.name, folder, folder);
    assert.ok(meta.description, `${folder} description`);
  }
});

test("Revenue agents and skills are all loaded by default", () => {
  for (const kind of ["agents", "skills"]) {
    const dir = path.join(root, ".github", kind);
    const defaults = contextFiles.filter((file) => file.startsWith(`.github/${kind}/`));
    assert.ok(defaults.length > 0);
    for (const file of defaults) assert.ok(fs.existsSync(path.join(root, file)), file);
  }
});

test("project guardrails never request sensitive data", () => {
  const agents = fs.readFileSync(path.join(root, "AGENTS.md"), "utf8");
  assert.match(agents, /PPS numbers/);
  for (const file of contextFiles.filter((f) => f.includes("/agents/"))) {
    assert.match(fs.readFileSync(path.join(root, file), "utf8"), /never|do not/i, file);
  }
});
