import { L, esc } from "./utils.js";

export const pageHead = (title, sub = "", actions = "") => `
  <div class="page-head"><div><h1>${title}</h1>${sub ? `<div class="muted small">${sub}</div>` : ""}</div><div class="row">${actions}</div></div>`;
export const empty = (text, icon = "🗂") => `<div class="empty"><div class="e-ico">${icon}</div><div>${text}</div></div>`;
export const skeleton = (rows = 5) => `<div class="grid" style="gap:10px">${Array.from({ length: rows }, () => `<div class="skel" style="height:54px"></div>`).join("")}</div>`;
export const kv = (pairs) => `<dl class="kv">${pairs.filter(Boolean).map(([k, v]) => `<dt>${k}</dt><dd>${v ?? "—"}</dd>`).join("")}</dl>`;
export const avatar = (u, cls = "") => u?.photo ? `<img class="avatar ${cls}" src="${u.photo}" alt="">` : `<span class="avatar ${cls}">${esc((u?.name || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase())}</span>`;
export const stat = (k, v, s = "", ico = "", tone = "green", hero = false) => `
  <div class="card stat ${hero ? "stat-hero" : ""}">${ico ? `<span class="ico ico-${tone}">${ico}</span>` : ""}
  <div class="k">${k}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ""}</div>`;
export const spin = `<span class="spinner"></span>`;
export async function withBusy(btn, fn) {
  const html = btn.innerHTML; btn.disabled = true; btn.innerHTML = spin;
  try { return await fn(); } finally { btn.disabled = false; btn.innerHTML = html; }
}
export const opt = (v, t, sel) => `<option value="${esc(v)}" ${sel ? "selected" : ""}>${esc(t)}</option>`;
export const typeLabel = (t) => ({ dealer: L("ডিলার", "Dealer"), retailer: L("রিটেইলার", "Retailer"), walkin: L("সাধারণ ক্রেতা", "Walk-in") }[t] || t);
