import { store } from "../store.js";
import { L, esc, $, money, fmtDate, statusBadge, errMsg } from "../utils.js";
import { pageHead, stat, empty, skeleton } from "../ui.js";
import { myCustomerAccount } from "../data.js";

export default async function render({ el, setTitle }) {
  setTitle(L("আমার ইনভয়েস ও বকেয়া", "My invoices & dues"));
  const p = store.profile;
  el.innerHTML = pageHead(L("আমার ইনভয়েস ও বকেয়া", "My invoices & dues"), esc(store.settings.nameBn)) + `<div id="w">${skeleton(4)}</div>`;
  if (!p.customerId) { $("#w", el).innerHTML = `<div class="card"><div class="notice notice-amber">${L("আপনার অ্যাকাউন্ট এখনো কোনো দোকানে যুক্ত হয়নি।", "Your account isn't linked to a shop yet.")}</div></div>`; return; }
  try {
    const a = await myCustomerAccount(p.customerId);
    const totalInv = a.invoices.reduce((s, x) => s + (x.total || 0), 0);
    const totalPaid = a.payments.filter((x) => x.status === "verified").reduce((s, x) => s + (x.amount || 0), 0);
    $("#w", el).innerHTML = `
      <div class="grid g3 keep2 mb">
        ${stat(L("বর্তমান বকেয়া", "Current due"), money(a.balance || 0), "", "⏳", (a.balance || 0) > 0 ? "amber" : "green", true)}
        ${stat(L("মোট কেনা (ইনভয়েস)", "Total billed"), money(totalInv), `${a.invoices.length} ${L("ইনভয়েস", "invoices")}`, "🧾", "blue")}
        ${stat(L("মোট পরিশোধ (যাচাইকৃত)", "Total paid (verified)"), money(totalPaid), "", "💳", "green")}
      </div>
      <div class="card mb"><div class="card-head"><h3>${L("আমার ইনভয়েস", "My invoices")}</h3></div>
        ${a.invoices.length ? `<div class="list">${a.invoices.map((x) => `<a class="li click" href="#/invoices/${esc(x.no || x.id)}">
          <div class="li-main"><div class="li-t">${esc(x.no)}</div><div class="li-s">${fmtDate(x.createdAt, true)} · ${(x.items || []).length} ${L("আইটেম", "items")}</div></div>
          <div class="right"><b>${money(x.total)}</b></div></a>`).join("")}</div>` : empty(L("এখনও কোনো ইনভয়েস নেই", "No invoices yet"), "📄")}</div>
      <div class="card"><div class="card-head"><h3>${L("আমার পেমেন্টের ইতিহাস", "My payment history")}</h3><a href="#/my-pay" class="small">＋ ${L("পেমেন্ট জানান", "Report payment")}</a></div>
        ${a.payments.length ? `<div class="list">${a.payments.map((x) => `<div class="li"><div class="li-main"><div class="li-t">${money(x.amount)} · ${esc(x.method || "")}</div><div class="li-s">${fmtDate(x.createdAt, true)}${x.ref ? " · " + esc(x.ref) : ""}</div></div><div class="right">${statusBadge(x.status)}</div></div>`).join("")}</div>` : empty(L("এখনও কোনো পেমেন্ট জানানো হয়নি", "No payments reported yet"), "💳")}</div>`;
  } catch (e) { $("#w", el).innerHTML = `<div class="notice notice-red">⚠ ${esc(errMsg(e))}</div>`; }
}
