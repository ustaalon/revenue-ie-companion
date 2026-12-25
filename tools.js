(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(null);
  else root.RevenueTools = factory(root.document);
}(typeof self !== "undefined" ? self : this, function (document) {
  "use strict";

  var storageKey = "revenue-companion-planner-v1";
  var defaultItems = [
    "Employment income statements (P60 or end-of-year statement)",
    "Self-employed income and expense records",
    "Rental income and expenses",
    "Share, ESPP, and RSU statements",
    "Capital gains and disposal records",
    "Bank interest and investment income statements",
    "Preliminary tax payment record",
    "Receipts for reliefs and credits"
  ];

  function round2(value) { return Math.round((value + Number.EPSILON) * 100) / 100; }

  function computeGain(input) {
    var number = function (value) { var n = Number(value); return isFinite(n) && n > 0 ? n : 0; };
    var proceeds = number(input.proceeds);
    var gain = round2(proceeds - number(input.cost) - number(input.expenses));
    var taxable = Math.max(0, round2(gain - number(input.exemption)));
    var rate = Math.min(100, number(input.rate));
    return { gain: gain, taxable: taxable, tax: round2(taxable * rate / 100) };
  }

  function load() {
    try {
      var saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (saved && typeof saved === "object") {
        return {
          taxYear: typeof saved.taxYear === "string" ? saved.taxYear : "",
          checklists: saved.checklists && typeof saved.checklists === "object" ? saved.checklists : {},
          deadlines: Array.isArray(saved.deadlines) ? saved.deadlines : []
        };
      }
    } catch (error) { /* fall through to defaults */ }
    return { taxYear: "", checklists: {}, deadlines: [] };
  }

  var state = document ? load() : null;

  function save() { localStorage.setItem(storageKey, JSON.stringify(state)); }
  function yearKey() { return state.taxYear || "all"; }
  function items() {
    var key = yearKey();
    if (!Array.isArray(state.checklists[key])) {
      state.checklists[key] = defaultItems.map(function (text) { return { text: text, done: false }; });
    }
    return state.checklists[key];
  }
  function getTaxYear() { return state ? state.taxYear : ""; }

  function renderChecklist() {
    var list = document.getElementById("checklist");
    document.getElementById("checklist-year").textContent = state.taxYear ? "· " + state.taxYear : "";
    list.innerHTML = "";
    items().forEach(function (item, index) {
      var row = document.createElement("li");
      var label = document.createElement("label");
      var box = document.createElement("input");
      box.type = "checkbox";
      box.checked = !!item.done;
      box.addEventListener("change", function () { item.done = box.checked; save(); });
      var text = document.createElement("span");
      text.textContent = item.text;
      label.appendChild(box);
      label.appendChild(text);
      var remove = document.createElement("button");
      remove.type = "button";
      remove.className = "icon-action";
      remove.setAttribute("aria-label", "Remove " + item.text);
      remove.textContent = "×";
      remove.addEventListener("click", function () { items().splice(index, 1); save(); renderChecklist(); });
      row.appendChild(label);
      row.appendChild(remove);
      list.appendChild(row);
    });
  }

  function renderDeadlines() {
    var list = document.getElementById("deadline-list");
    list.innerHTML = "";
    state.deadlines.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).forEach(function (item) {
      var row = document.createElement("li");
      var text = document.createElement("span");
      text.textContent = item.date + " · " + item.title;
      var remove = document.createElement("button");
      remove.type = "button";
      remove.className = "icon-action";
      remove.setAttribute("aria-label", "Remove " + item.title);
      remove.textContent = "×";
      remove.addEventListener("click", function () {
        state.deadlines = state.deadlines.filter(function (other) { return other !== item; });
        save();
        renderDeadlines();
      });
      row.appendChild(text);
      row.appendChild(remove);
      list.appendChild(row);
    });
    if (!state.deadlines.length) {
      var empty = document.createElement("li");
      empty.className = "muted";
      empty.textContent = "No dates added yet.";
      list.appendChild(empty);
    }
  }

  function renderCalculator() {
    var read = function (id) { return document.getElementById(id).value; };
    var result = computeGain({
      proceeds: read("calc-proceeds"), cost: read("calc-cost"), expenses: read("calc-expenses"),
      exemption: read("calc-exemption"), rate: read("calc-rate")
    });
    var money = function (value) { return value.toLocaleString("en-IE", { style: "currency", currency: "EUR" }); };
    document.getElementById("calc-result").textContent =
      "Gain: " + money(result.gain) + " · Taxable after exemption: " + money(result.taxable) + " · Estimated tax: " + money(result.tax);
  }

  function populateTaxYears() {
    var select = document.getElementById("tax-year");
    var current = new Date().getFullYear();
    select.innerHTML = "";
    var any = document.createElement("option");
    any.value = "";
    any.textContent = "Any tax year";
    select.appendChild(any);
    for (var year = current; year >= current - 5; year -= 1) {
      var option = document.createElement("option");
      option.value = String(year);
      option.textContent = "Tax year " + year;
      select.appendChild(option);
    }
    select.value = state.taxYear;
    if (select.value !== state.taxYear) { state.taxYear = ""; select.value = ""; }
    select.addEventListener("change", function () {
      state.taxYear = select.value;
      save();
      renderChecklist();
    });
  }

  function init() {
    populateTaxYears();
    renderChecklist();
    renderDeadlines();
    renderCalculator();
    document.getElementById("checklist-form").addEventListener("submit", function (event) {
      event.preventDefault();
      var input = document.getElementById("checklist-input");
      var text = input.value.trim();
      if (!text) return;
      items().push({ text: text, done: false });
      input.value = "";
      save();
      renderChecklist();
    });
    document.getElementById("deadline-form").addEventListener("submit", function (event) {
      event.preventDefault();
      var title = document.getElementById("deadline-title");
      var date = document.getElementById("deadline-date");
      if (!title.value.trim() || !date.value) return;
      state.deadlines.push({ title: title.value.trim(), date: date.value });
      title.value = "";
      date.value = "";
      save();
      renderDeadlines();
    });
    document.getElementById("calc-form").addEventListener("input", renderCalculator);
    document.getElementById("calc-form").addEventListener("submit", function (event) { event.preventDefault(); });
  }

  if (document) init();

  return { computeGain: computeGain, getTaxYear: getTaxYear, storageKey: storageKey };
}));
