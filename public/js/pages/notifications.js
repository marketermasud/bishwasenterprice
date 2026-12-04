import { db, collection, query, where, orderBy, limit, onSnapshot, updateDoc, doc, writeBatch } from "../firebase.js";
import { store, isAdmin } from "../store.js";
import { L, esc, $, $$, fmtDate, errMsg, toast } from "../utils.js";
import { pageHead, empty, skeleton } from "../ui.js";

export default function render({ el, setTitle }) {
  setTitle(L("নোটিফিকেশন", "Notifications"));
  const to = isAdmin() ? "admin" : store.user.uid;
  let rows = [];
  el.innerHTML = pageHead(L("নোটিফিকেশন", "Notifications"), "", `<button class="btn btn-ghost" id="all">✓ ${L("সব পড়া হয়েছে", "Mark all read")}</button>`) + `<div id="list">${skeleton(4)}</div>`;
  $("#all", el).onclick = async () => {
    const unread = rows.filter((r) => !r.read);
    if (!unread.length) return;
    const b = writeBatch(db); unread.slice(0, 450).forEach((r) => b.update(doc(db, "notifications", r.id), { read: true }));
    try { await b.commit(); } catch (e) { toast(errMsg(e), "err"); }
  };
  if ("Notification" in window && Notification.permission === "default") {
    el.insertAdjacentHTML("afterbegin", `<div class="notice notice-blue mb" id="np">🔔 ${L("অ্যাপ খোলা থাকা অবস্থায় ফোনে নোটিফিকেশন পেতে", "To get phone alerts while the app is open,")} <a href="javascript:void 0" id="np-btn"><b>${L("অনুমতি দিন", "allow notifications")}</b></a></div>`);
    $("#np-btn", el).onclick = async () => { await Notification.requestPermission(); $("#np", el)?.remove(); };
  }
  return onSnapshot(query(collection(db, "notifications"), where("to", "==", to), orderBy("createdAt", "desc"), limit(100)), (s) => {
    rows = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    $("#list", el).innerHTML = rows.length ? `<div class="list">${rows.map((n) => `
      <a class="li click" data-id="${n.id}" href="${esc(n.link || "#/notifications")}" style="${n.read ? "opacity:.65" : "border-left:4px solid var(--accent)"}">
        <span>🔔</span><div class="li-main"><div class="li-t">${esc(n.title)}</div><div class="li-s">${esc(n.body || "")} · ${fmtDate(n.createdAt, true)}</div></div>
        ${n.read ? "" : `<span class="badge badge-amber">${L("নতুন", "New")}</span>`}</a>`).join("")}</div>` : `<div class="card">${empty(L("কোনো নোটিফিকেশন নেই", "No notifications"), "🔔")}</div>`;
    $$("[data-id]", el).forEach((a) => a.addEventListener("click", () => { const n = rows.find((r) => r.id === a.dataset.id); if (n && !n.read) updateDoc(doc(db, "notifications", n.id), { read: true }).catch(() => {}); }));
  }, (e) => { $("#list", el).innerHTML = `<div class="notice notice-red">${esc(errMsg(e))}</div>`; });
}
