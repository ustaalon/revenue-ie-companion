const test = require("node:test");
const assert = require("node:assert");
const RevenueRedact = require("../redact");
const { computeGain } = require("../tools");
const { selectContextFiles, contextFiles } = require("../copilot-core");

test("redaction detects and masks PPS numbers, IBANs, cards and passwords", () => {
  const text = "PPS 1234567TA, IBAN IE29AIBK93115212345678, card 4111 1111 1111 1111, password: hunter2";
  const types = RevenueRedact.types(text);
  assert.ok(types.length >= 3, types.join(","));
  const masked = RevenueRedact.mask(text);
  assert.doesNotMatch(masked, /1234567TA|IE29AIBK|4111 1111|hunter2/);
  assert.match(masked, /\[REDACTED /);
});

test("redaction leaves ordinary text and non-Luhn numbers alone", () => {
  assert.deepStrictEqual(RevenueRedact.types("I sold 1234 shares for 5678 euro"), []);
  assert.deepStrictEqual(RevenueRedact.types("number 1234 5678 9012 3456"), []);
});

test("computeGain applies cost, expenses, exemption and rate without defaults", () => {
  assert.deepStrictEqual(computeGain({ proceeds: 10000, cost: 4000, expenses: 500, exemption: 1270, rate: 33 }), { gain: 5500, taxable: 4230, tax: 1395.9 });
  assert.deepStrictEqual(computeGain({}), { gain: 0, taxable: 0, tax: 0 });
  assert.strictEqual(computeGain({ proceeds: 100, cost: 500, exemption: 0, rate: 33 }).tax, 0);
});

test("selectContextFiles routes by topic and falls back to the year-end and ROS agents", () => {
  assert.ok(selectContextFiles("I have a VAT return").includes(".github/agents/vat-assistant.agent.md"));
  assert.ok(selectContextFiles("RSU vesting").includes(".github/agents/employee-share-tax-assistant.agent.md"));
  const fallback = selectContextFiles("hello");
  assert.strictEqual(fallback.length, 2);
  for (const file of fallback) assert.ok(contextFiles.includes(file));
});
