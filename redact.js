(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RevenueRedact = factory();
}(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function luhn(digits) {
    var sum = 0;
    var double = false;
    for (var i = digits.length - 1; i >= 0; i -= 1) {
      var n = Number(digits[i]);
      if (double) { n *= 2; if (n > 9) n -= 9; }
      sum += n;
      double = !double;
    }
    return sum % 10 === 0;
  }

  var rules = [
    { type: "PPS number", pattern: /\b\d{7}\s?[A-W][A-IW]?\b/gi },
    { type: "IBAN", pattern: /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){2,7}(?:\s?[A-Z0-9]{1,4})?\b/g },
    { type: "card number", pattern: /\b(?:\d[ -]?){13,19}\b/g, validate: function (match) { var d = match.replace(/\D/g, ""); return d.length >= 13 && d.length <= 19 && luhn(d); } },
    { type: "password or PIN", pattern: /\b(?:password|passcode|passwd|pin)\s*(?:is|:|=)\s*\S+/gi }
  ];

  function find(text) {
    var found = [];
    var value = String(text || "");
    rules.forEach(function (rule) {
      var match;
      rule.pattern.lastIndex = 0;
      while ((match = rule.pattern.exec(value)) !== null) {
        if (!rule.validate || rule.validate(match[0])) found.push({ type: rule.type, text: match[0], index: match.index });
      }
    });
    return found;
  }

  function mask(text) {
    var value = String(text || "");
    rules.forEach(function (rule) {
      rule.pattern.lastIndex = 0;
      value = value.replace(rule.pattern, function (match) {
        return !rule.validate || rule.validate(match) ? "[REDACTED " + rule.type.toUpperCase() + "]" : match;
      });
    });
    return value;
  }

  function types(text) {
    var seen = [];
    find(text).forEach(function (item) { if (seen.indexOf(item.type) < 0) seen.push(item.type); });
    return seen;
  }

  return { find: find, mask: mask, types: types };
}));
