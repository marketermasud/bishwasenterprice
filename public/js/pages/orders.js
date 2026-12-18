import { db, collection, query, where, orderBy, limit, onSnapshot } from "../firebase.js";
import { store, isAdmin } from "../store.js";
import { L, esc, $, $$, money, fmtDate, statusBadge, num, errMsg } from "../utils.js";
import { pageHead, empty, skeleton } from "../ui.js";

export default function render({ el, setTitle, qs }) {
  const admin = isAdmin();
  setTitle(admin ? L("অর্ডার", "Orders") : L("আমার অর্ডার", "My orders"));
  let tab = qs().get("s") || (admin ? "todeliver" : "all");
  let unsub = null, rows = [];
  el.innerHTML = pageHead(admin ? L("অর্ডার", "Orders") : L("আমার অর্ডার", "My orders"), "",
    `<a class="btn btn-primary" href="#/orders/new">＋ ${admin ? L("নতুন বিক্রি", "New sale") : L("নতুন অর্ডার", "New order")}</a>`) +
    `<div class="tabs" id="tabs"></div><div id="list">${skeleton(5)}</div>`;
  const TABS = [["todeliver", L("ডেলিভারি বাকি", "To deliver")], ["dispatched", L("ইনভয়েস হয়েছে", "Invoiced")], ["rejected", L("বাতিল", "Rejected")], ["all", L("সব", "All")]];
  const paintTabs = () => {
    $("#tabs", el).innerHTML = TABS.map(([k, t]) => `<button class="tab ${tab === k ? "on" : ""}" data-t="${k}">${t}</button>`).join("");
    $$("[data-t]", el).forEach((b) => (b.onclick = () => { tab = b.dataset.t; paintTabs(); listen(); }));
  };
  const paint = () => {
    let list = rows;
    if (!admin && tab !== "all") list = rows.filter((o) => tab === "rejected" ? ["rejected", "cancelled"].includes(o.status) : tab === "todeliver" ? ["confirmed", "pending", "approved"].includes(o.status) : o.status === tab);
    if (admin && tab === "rejected") list = rows.filter((o) => ["rejected", "cancelled"].includes(o.status));
    $("#list", el).innerHTML = list.length ? `<div class="list">${list.map((o) => `
      <a class="li click" href="#/orders/${o.id}">
        <div class="li-main"><div class="li-t">${esc(o.customerName)} ${o.overLimit ? `<span class="badge badge-red">${L("সীমা পার", "Over limit")}</span>` : ""}${o._pending ? ` <span class="badge badge-amber">${L("পাঠানো হয়নি", "Not synced")}</span>` : ""}</div>
          <div class="li-s">${fmtDate(o.createdAt, true)} · ${num(o.items?.length || 0)} ${L("আইটেম", "items")}${admin ? " · " + esc(o.srName) : ""}${o.invoiceNo ? " · " + esc(o.invoiceNo) : ""}</div></div>
        <div class="right"><b>${money(o.total || 0)}</b><div style="margin-top:4px">${statusBadge(o.status)}</div></div>
      </a>`).join("")}</div>` : `<div class="card">${empty(L("এখানে কোনো অর্ডার নেই", "No orders here"), "🧾")}</div>`;
  };
  const listen = () => {
    if (unsub) unsub();
    $("#list", el).innerHTML = skeleton(4);
    let qy;
    if (admin) {
      if (tab === "all") qy = query(collection(db, "orders"), orderBy("createdAt", "desc"), limit(150));
      else if (tab === "rejected") qy = query(collection(db, "orders"), where("status", "in", ["rejected", "cancelled"]), orderBy("createdAt", "desc"), limit(100));
      else if (tab === "todeliver") qy = query(collection(db, "orders"), where("status", "in", ["confirmed", "pending", "approved"]), orderBy("createdAt", "desc"), limit(150));
      else qy = query(collection(db, "orders"), where("status", "==", tab), orderBy("createdAt", "desc"), limit(150));
    } else qy = query(collection(db, "orders"), where("srId", "==", store.user.uid), orderBy("createdAt", "desc"), limit(200));
    unsub = onSnapshot(qy, { includeMetadataChanges: true }, (s) => {
      rows = s.docs.map((d) => ({ id: d.id, ...d.data(), _pending: d.metadata.hasPendingWrites }));
      paint();
    }, (e) => { $("#list", el).innerHTML = `<div class="notice notice-red">${esc(errMsg(e))}</div>`; });
  };
  paintTabs(); listen();
  return () => unsub && unsub();
}
