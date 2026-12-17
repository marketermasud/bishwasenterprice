// ============================================================
//  সময়-পরিসর (time range) নির্বাচন — ড্যাশবোর্ড ও রিপোর্টে ব্যবহৃত।
//  প্রতিটি মেট্রিক আজ / গতকাল / ৭ দিন / এই মাস / কাস্টম / সব সময় — যেকোনো
//  পরিসরে দেখা যায়। from/to হলো Date অথবা null (null = সীমা নেই)।
// ============================================================
import { where, Timestamp } from "./firebase.js";
import { L, startOfDay, startOfMonth } from "./utils.js";

const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

/** preset key → { from, to, label }; from/to = Date | null */
export function rangeFor(key, opts = {}) {
  const sod = startOfDay();
  switch (key) {
    case "today": return { key, from: sod, to: addDays(sod, 1), label: L("আজ", "Today") };
    case "yesterday": return { key, from: addDays(sod, -1), to: sod, label: L("গতকাল", "Yesterday") };
    case "7d": return { key, from: addDays(sod, -6), to: addDays(sod, 1), label: L("গত ৭ দিন", "Last 7 days") };
    case "30d": return { key, from: addDays(sod, -29), to: addDays(sod, 1), label: L("গত ৩০ দিন", "Last 30 days") };
    case "month": { const m = startOfMonth(); return { key, from: m, to: startOfMonth(addDays(m, 32)), label: L("এই মাস", "This month") }; }
    case "all": return { key, from: null, to: null, label: L("সব সময়", "All time") };
    case "custom": {
      const f = opts.from ? startOfDay(new Date(opts.from)) : sod;
      const t = opts.to ? addDays(startOfDay(new Date(opts.to)), 1) : addDays(f, 1);
      return { key, from: f, to: t, label: L("কাস্টম", "Custom") };
    }
    default: return rangeFor("month");
  }
}

export const PRESETS = [
  { k: "today", t: L("আজ", "Today") },
  { k: "yesterday", t: L("গতকাল", "Yesterday") },
  { k: "7d", t: L("৭ দিন", "7 days") },
  { k: "month", t: L("এই মাস", "Month") },
  { k: "all", t: L("সব", "All") },
  { k: "custom", t: L("কাস্টম", "Custom") },
];

/** একটি date-field + range → Firestore where() constraints (array) */
export function rangeWheres(field, r) {
  const w = [];
  if (r && r.from) w.push(where(field, ">=", Timestamp.fromDate(r.from)));
  if (r && r.to) w.push(where(field, "<", Timestamp.fromDate(r.to)));
  return w;
}

/** range-selector bar HTML (preset বোতাম + কাস্টম তারিখ) */
export function rangeBar(sel = "month", custom = {}) {
  const btns = PRESETS.map((p) => `<button class="rb-btn ${p.k === sel ? "on" : ""}" data-rk="${p.k}">${p.t}</button>`).join("");
  return `<div class="range-bar" id="range-bar">
    <div class="rb-row">${btns}</div>
    <div class="rb-custom ${sel === "custom" ? "" : "hide"}" id="rb-custom">
      <input type="date" class="input" id="rb-from" value="${custom.from || ""}">
      <span class="rb-dash">—</span>
      <input type="date" class="input" id="rb-to" value="${custom.to || ""}">
    </div>
  </div>`;
}

/** rangeBar-কে সক্রিয় করে; পরিসর বদলালে onChange(range) ডাকে */
export function wireRangeBar(root, onChange, state = { sel: "month" }) {
  const bar = root.querySelector("#range-bar");
  if (!bar) return;
  const custom = bar.querySelector("#rb-custom");
  const apply = () => {
    const r = rangeFor(state.sel, { from: bar.querySelector("#rb-from")?.value, to: bar.querySelector("#rb-to")?.value });
    onChange(r);
  };
  bar.querySelectorAll(".rb-btn").forEach((b) => b.onclick = () => {
    state.sel = b.dataset.rk;
    bar.querySelectorAll(".rb-btn").forEach((x) => x.classList.toggle("on", x === b));
    custom.classList.toggle("hide", state.sel !== "custom");
    if (state.sel !== "custom") apply();
  });
  bar.querySelector("#rb-from")?.addEventListener("change", apply);
  bar.querySelector("#rb-to")?.addEventListener("change", apply);
  return apply;
}
