import { db, collection, query, where, orderBy, limit, onSnapshot } from "../firebase.js";
import { store, isAdmin } from "../store.js";
import { L, esc, $, $$, toast, errMsg, openModal, money, fmtDate, statusBadge, confirmBox, PAY_METHODS, debounce, num } from "../utils.js";
import { pageHead, empty, skeleton, withBusy } from "../ui.js";
import { verifyPayment, rejectPayment, getMyCustomers } from "../data.js";
import { openPaymentModal, offerReceipt } from "../payment-modal.js";

export default function render({ el, setTitle }) {
  const admin = isAdmin();
  setTitle(L("কালেকশন", "Collections"));
  let tab = admin ? "pending" : "all", rows = [], unsub = null;
  el.innerHTML = pageHead(L("কালেকশন", "Collections"), admin ? L("SR-দের জমা দেওয়া টাকা যাচাই করুন — যাচাইয়ের পরেই বকেয়া কমে", "Verify SR collections — dues reduce only after verification") : "",
    `<button class="btn btn-primary" id="new">＋ ${L("নতুন কালেকশন", "New collection")}</button>`) + `<div class="tabs" id="tabs"></div><div id="sum" class="mb"></div><div id="list">${skeleton(4)}</div>`;
  const TABS = admin ? [["pending", L("যাচাইয়ের অপেক্ষায়", "To verify")], ["verified", L("যাচাইকৃত", "Verified")], ["rejected", L("বাতিল", "Rejected")]]
    : [["all", L("সব", "All")], ["pending", L("অপেক্ষমাণ", "Pending")], ["verified", L("যাচাইকৃত", "Verified")], ["rejected", L("বাতিল", "Rejected")]];
  const methods = PAY_METHODS();
  const paintTabs = () => {
    $("#tabs", el).innerHTML = TABS.map(([k, t]) => `<button class="tab ${tab === k ? "on" : ""}" data-t="${k}">${t}</button>`).join("");
    $$("[data-t]", el).forEach((b) => (b.onclick = () => { tab = b.dataset.t; paintTabs(); listen(); }));
  };
  const paint = () => {
    const list = admin || tab === "all" ? rows : rows.filter((r) => r.status === tab);
    $("#sum", el).innerHTML = `<span class="pill">${num(list.length)}</span> <span class="pill">${L("মোট", "Total")}: <b>${money(list.reduce((s, r) => s + (r.amount || 0), 0))}</b></span>`;
    $("#list", el).innerHTML = list.length ? `<div class="list">${list.map((p) => `
      <div class="li" style="flex-wrap:wrap">
        <span class="avatar" style="background:var(--green-50);color:var(--green)">৳</span>
        <div class="li-main"><div class="li-t"><a href="#/customers/${p.customerId}">${esc(p.customerName)}</a> — ${money(p.amount)}</div>
          <div class="li-s">${esc(methods[p.method] || p.method)}${p.ref ? " · " + esc(p.ref) : ""}${p.method === "cheque" ? ` · ${L("চেক", "Chq")} ${esc(p.chequeNo)} ${esc(p.chequeBank)} ${esc(p.chequeDate)}` : ""} · ${fmtDate(p.createdAt, true)}${admin ? " · " + esc(p.receivedByName || p.srName) : ""}${p.note ? " · " + esc(p.note) : ""}${p.rejectReason ? " · ✖ " + esc(p.rejectReason) : ""}</div></div>
        <div class="row">${statusBadge(p.status)}
          ${admin && p.status === "pending" ? `<button class="btn btn-primary btn-sm" data-v="${p.id}">✓ ${L("যাচাই", "Verify")}</button><button class="btn btn-ghost btn-sm" data-r="${p.id}">✖</button>` : ""}
          ${p.status === "verified" ? `<button class="btn btn-ghost btn-sm" data-wa="${p.id}" title="WhatsApp">🟢 ${L("রসিদ", "Receipt")}</button>` : ""}</div>
      </div>`).join("")}</div>` : `<div class="card">${empty(tab === "pending" && admin ? L("যাচাইয়ের অপেক্ষায় কিছু নেই 🎉", "Nothing to verify 🎉") : L("কিছু নেই", "Nothing here"), "💳")}</div>`;
    $$("[data-v]", el).forEach((b) => (b.onclick = () => withBusy(b, async () => {
      try { const r = await verifyPayment(b.dataset.v); toast(L("যাচাইকৃত — লেজার ও বকেয়া আপডেট হয়েছে", "Verified — ledger updated")); offerReceipt({ id: r.customerId, shopName: r.customerName }, r.amount, r.newBal); }
      catch (e) { toast(errMsg(e), "err"); }
    })));
    $$("[data-r]", el).forEach((b) => (b.onclick = async () => { const r = await confirmBox(L("এই কালেকশন বাতিল করবেন?", "Reject this collection?"), { danger: true, input: L("কারণ (যেমন: টাকা পাওয়া যায়নি / চেক বাউন্স)", "Reason") }); if (r === false) return; try { await rejectPayment(b.dataset.r, r); toast(L("বাতিল হয়েছে", "Rejected")); } catch (e) { toast(errMsg(e), "err"); } }));
    $$("[data-wa]", el).forEach((b) => (b.onclick = () => { const p = rows.find((x) => x.id === b.dataset.wa); offerReceipt({ id: p.customerId, shopName: p.customerName }, p.amount, p.balanceAfter ?? 0); }));
  };
  const listen = () => {
    if (unsub) unsub();
    const qy = admin ? query(collection(db, "payments"), where("status", "==", tab), orderBy("createdAt", "desc"), limit(150))
      : query(collection(db, "payments"), where("srId", "==", store.user.uid), orderBy("createdAt", "desc"), limit(200));
    unsub = onSnapshot(qy, (s) => { rows = s.docs.map((d) => ({ id: d.id, ...d.data() })); paint(); }, (e) => { $("#list", el).innerHTML = `<div class="notice notice-red">${esc(errMsg(e))}</div>`; });
  };
  $("#new", el).onclick = async () => {
    const list = (await getMyCustomers(admin ? null : store.user.uid)).filter((c) => c.status !== "inactive");
    const m = openModal({ title: L("কোন দোকান থেকে কালেকশন?", "Collect from which shop?"), body: `<div class="search mb"><input class="input" id="cq" placeholder="${L("দোকান / মোবাইল", "Shop / mobile")}"></div><div class="list" id="cl"></div>` });
    const pl = () => {
      const t = $("#cq", m.el).value.trim().toLowerCase();
      const f = list.filter((c) => !t || `${c.shopName} ${c.mobile} ${c.ownerName}`.toLowerCase().includes(t)).sort((a, b) => (b.balance || 0) - (a.balance || 0)).slice(0, 60);
      $("#cl", m.el).innerHTML = f.map((c) => `<div class="li click" data-id="${c.id}"><div class="li-main"><div class="li-t">${esc(c.shopName)}</div><div class="li-s">${esc(c.mobile)}${admin ? " · " + esc(c.assignedSrName) : ""}</div></div><b>${money(c.balance || 0)}</b></div>`).join("") || empty(L("কাস্টমার নেই", "No customers"));
      $$("[data-id]", m.el).forEach((n) => (n.onclick = () => { m.close(); openPaymentModal(list.find((c) => c.id === n.dataset.id)); }));
    };
    $("#cq", m.el).oninput = debounce(pl, 150); pl();
  };
  paintTabs(); listen();
  return () => unsub && unsub();
}
