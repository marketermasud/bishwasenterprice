import { db, collection, query, where, orderBy, limit, onSnapshot } from "../firebase.js";
import { store, isAdmin } from "../store.js";
import { L, esc, $, money, fmtDate, num, debounce, errMsg } from "../utils.js";
import { pageHead, empty, skeleton } from "../ui.js";

export default function render({ el, setTitle }) {
  const admin = isAdmin();
  setTitle(L("ইনভয়েস", "Invoices"));
  let rows = [], q = "";
  el.innerHTML = pageHead(L("ইনভয়েস", "Invoices"), L("সর্বশেষ ২০০টি", "Latest 200")) +
    `<div class="search mb"><input class="input" id="q" placeholder="${L("ইনভয়েস নং বা দোকানের নাম", "Invoice no. or shop")}"></div><div id="sum" class="mb"></div><div id="list">${skeleton(5)}</div>`;
  const paint = () => {
    const list = q ? rows.filter((r) => `${r.no} ${r.customer?.shopName} ${r.srName}`.toLowerCase().includes(q)) : rows;
    $("#sum", el).innerHTML = `<span class="pill">${num(list.length)} ${L("টি", "invoices")}</span> <span class="pill">${L("মোট", "Total")}: <b>${money(list.reduce((s, r) => s + (r.total || 0), 0))}</b></span>`;
    $("#list", el).innerHTML = list.length ? `<div class="list">${list.map((r) => `
      <a class="li click" href="#/invoices/${esc(r.id)}">
        <span class="avatar" style="background:var(--blue-50);color:var(--blue)">📄</span>
        <div class="li-main"><div class="li-t">${esc(r.customer?.shopName || "")}</div><div class="li-s">${esc(r.no)} · ${fmtDate(r.createdAt, true)}${admin ? " · " + esc(r.srName) : ""}${r.shareCount ? " · ✓ WhatsApp" : ""}</div></div>
        <div class="right"><b>${money(r.total)}</b><div class="tiny muted">${L("বকেয়া", "due")} ${money(r.dueAfter || 0)}</div></div>
      </a>`).join("")}</div>` : `<div class="card">${empty(L("কোনো ইনভয়েস নেই", "No invoices"), "📄")}</div>`;
  };
  $("#q", el).oninput = debounce((e) => { q = e.target.value.trim().toLowerCase(); paint(); }, 150);
  const qy = admin ? query(collection(db, "invoices"), orderBy("createdAt", "desc"), limit(200))
    : query(collection(db, "invoices"), where("srId", "==", store.user.uid), orderBy("createdAt", "desc"), limit(200));
  return onSnapshot(qy, (s) => { rows = s.docs.map((d) => ({ id: d.id, ...d.data() })); paint(); },
    (e) => { $("#list", el).innerHTML = `<div class="notice notice-red">${esc(errMsg(e))}</div>`; });
}
