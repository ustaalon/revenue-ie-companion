const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// app.js is a browser IIFE, so load only its pure Markdown helpers.
const source = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
const start = source.indexOf("function renderMarkdown(");
const end = source.indexOf("function addFiles(");
assert.ok(start > 0 && end > start, "markdown helpers found in app.js");
const sandbox = {};
vm.runInNewContext(`${source.slice(start, end)}; this.renderMarkdown = renderMarkdown; this.escapeHtml = escapeHtml;`, sandbox);
const { renderMarkdown, escapeHtml } = sandbox;

test("escapes HTML special characters", () => {
  assert.equal(escapeHtml(`<a href="x" onclick='y'>&</a>`), "&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;");
});

test("does not allow raw HTML or script injection", () => {
  const html = renderMarkdown("<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>");
  assert.ok(!/<script|<img/i.test(html));
  assert.match(html, /&lt;script&gt;/);
});

test("renders headings, lists, and paragraphs", () => {
  const html = renderMarkdown("# Title\n\n- one\n- two\n\n1. first\n2. second\n\nText line");
  assert.match(html, /<h1>Title<\/h1>/);
  assert.match(html, /<ul><li>one<\/li><li>two<\/li><\/ul>/);
  assert.match(html, /<ol><li>first<\/li><li>second<\/li><\/ol>/);
  assert.match(html, /<p>Text line<\/p>/);
});

test("renders inline code, bold, and italics", () => {
  const html = renderMarkdown("Use `code`, **bold**, and *italic*.");
  assert.match(html, /<code>code<\/code>/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<em>italic<\/em>/);
});

test("escapes content inside markdown formatting", () => {
  const html = renderMarkdown("**<b>x</b>** and `<i>`");
  assert.match(html, /<strong>&lt;b&gt;x&lt;\/b&gt;<\/strong>/);
  assert.match(html, /<code>&lt;i&gt;<\/code>/);
});

test("handles empty input", () => {
  assert.equal(renderMarkdown(""), "");
});
