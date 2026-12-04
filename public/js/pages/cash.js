import { db, collection, query, where, orderBy, limit, onSnapshot, getDocs } from "../firebase.js";
import { L, esc, $, $$, toast, errMsg, openModal, money, fmtDate, num } from "../utils.js";
import { pageHead, empty, skeleton, withBusy, avatar, opt, stat } from "../ui.js";
import { recordDeposit } from "../data.js";

export default function render({ el, setTitle }) {
  setTitle(L("SR ক্যাশ ও জমা", "SR cash & deposits"));
  el.innerHTML = pageHead(L("SR-এর হাতে নগদ ও কোম্পানিতে জমা", "SR cash in hand & deposits"), L("ক্যাশ কালেকশন যাচাই হলে SR-এর হাতে নগদ বাড়ে; অফিসে জমা দিলে এখানে লিখে রাখুন", "Verified cash collections add to the SR's cash in hand; record deposits here")) +
    `<div id="top" class="mb"></div><div class="card"><div class="card-head"><h3>${L("সাম্প্রতিক জমা", "Recent deposits")}</h3></div><div id="dep">${skeleton(3)}</div></div>`;
  let srs = [];
  const u1 = onSnapshot(query(collection(db, "users"), where("role", "==", "sr"), where("status", "==", "active")), (s) => {
    srs = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.cashInHand || 0) - (a.cashInHand || 0));
    const total = srs.reduce((a, u) => a + (u.cashInHand || 0), 0);
    $("#top", el).innerHTML = `<div class="grid g3 keep2 mb">${stat(L("সব SR-এর হাতে মোট নগদ", "Total cash with SRs"), money(total), "", "💰", "amber", true)}</div>
      <div class="list">${srs.map((u) => `<div class="li">${avatar(u)}<div class="li-main"><div class="li-t">${esc(u.name)}</div><div class="li-s">${esc(u.phone || "")}</div></div>
        <div class="right"><b style="color:${(u.cashInHand || 0) > 0 ? "var(--amber)" : "var(--green)"}">${money(u.cashInHand || 0)}</b></div>
        <button class="btn btn-primary btn-sm" data-dep="${u.id}" ${(u.cashInHand || 0) > 0 ? "" : "disabled"}>${L("জমা নিন", "Receive")}</button></div>`).join("") || empty(L("সক্রিয় SR নেই", "No active SRs"))}</div>`;
    $$("[data-dep]", el).forEach((b) => (b.onclick = () => depModal(srs.find((u) => u.id === b.dataset.dep))));
  });
  const u2 = onSnapshot(query(collection(db, "deposits"), orderBy("at", "desc"), limit(50)), (s) => {
    $("#dep", el).innerHTML = s.empty ? empty(L("এখনও কোনো জমা নেই", "No deposits yet")) : `<div class="list">${s.docs.map((d) => { const x = d.data(); return `<div class="li"><div class="li-main"><div class="li-t">${esc(x.srName)} — ${money(x.amount)}</div><div class="li-s">${fmtDate(x.at, true)} · ${esc(x.method)} · ${esc(x.byName || "")}${x.note ? " · " + esc(x.note) : ""}</div></div></div>`; }).join("")}</div>`;
  }, (e) => { $("#dep", el).innerHTML = esc(errMsg(e)); });
  function depModal(u) {
    const m = openModal({
      title: `${L("জমা গ্রহণ", "Receive deposit")} — ${esc(u.name)}`, size: "sm",
      body: `<p>${L("হাতে আছে", "Holding")}: <b>${money(u.cashInHand || 0)}</b></p>
        <div class="field"><label class="req">${L("টাকা", "Amount")}</label><input class="input" id="d-amt" type="number" min="1" step="0.01" value="${u.cashInHand || 0}"></div>
        <div class="field"><label>${L("কীভাবে", "How")}</label><select class="input" id="d-m">${opt("cash", L("হাতে হাতে অফিসে", "Cash at office"))}${opt("bank", L("ব্যাংকে জমা", "Bank deposit"))}${opt("bkash", "bKash")}${opt("nagad", "Nagad")}</select></div>
        <div class="field"><label>${L("নোট / স্লিপ নং", "Note / slip no.")}</label><input class="input" id="d-n"></div>`,
      footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="d-ok">${L("জমা নিশ্চিত", "Confirm")}</button>`,
    });
    $("#d-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
      try { await recordDeposit(u.id, Number($("#d-amt", m.el).value), $("#d-m", m.el).value, $("#d-n", m.el).value.trim()); toast(L("জমা রেকর্ড হয়েছে", "Deposit recorded")); m.close(); }
      catch (er) { toast(errMsg(er), "err"); }
    });
  }
  return () => { u1(); u2(); };
}
