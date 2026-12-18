import { db, doc, onSnapshot, getDoc, getDocs, collection } from "../firebase.js";
import { store, isAdmin } from "../store.js";
import { L, esc, $, $$, toast, errMsg, openModal, money, qtyFmt, fmtDate, statusBadge, confirmBox, num, PAY_METHODS } from "../utils.js";
import { pageHead, kv, withBusy, opt } from "../ui.js";
import { approveOrder, rejectOrder, cancelApprovedOrder, invoiceOrder, available, calcTotals } from "../data.js";
import { unitName } from "./products.js";

export default function render({ el, params, setTitle, go }) {
  setTitle(L("অর্ডার", "Order"));
  const admin = isAdmin();
  const id = params.id;
  let o = null, stock = {};
  const loadStock = async () => {
    if (!admin) return;
    try { (await getDocs(collection(db, "products"))).forEach((d) => (stock[d.id] = d.data())); } catch {}
  };
  const unsub = onSnapshot(doc(db, "orders", id), { includeMetadataChanges: true }, async (s) => {
    if (!s.exists()) { el.innerHTML = `<div class="card">${L("অর্ডার পাওয়া যায়নি", "Order not found")}</div>`; return; }
    o = { id: s.id, ...s.data(), _pending: s.metadata.hasPendingWrites };
    if (admin && ["pending", "approved"].includes(o.status)) await loadStock();
    paint();
  }, (e) => { el.innerHTML = `<div class="notice notice-red">${esc(errMsg(e))}</div>`; });

  function paint() {
    const st = o.status;
    const lines = o.items.map((it) => {
      const p = stock[it.productId];
      const av = p ? (st === "approved" ? p.stock || 0 : available(p)) : null;
      const short = admin && p && ["pending", "approved"].includes(st) && av < it.qty;
      return `<tr><td data-l="${L("প্রোডাক্ট", "Product")}" class="full"><b>${esc(it.name)}</b> ${it.size ? `<span class="pill">${esc(it.size)}</span>` : ""}${short ? ` <span class="badge badge-red">${L("স্টক কম", "Low stock")}: ${qtyFmt(av)}</span>` : ""}</td>
        <td class="r" data-l="${L("পরিমাণ", "Qty")}">${qtyFmt(it.qty)} ${unitName(it.unit)}</td><td class="r" data-l="${L("দর", "Rate")}">${money(it.price)}</td><td class="r" data-l="${L("মোট", "Amount")}"><b>${money(it.qty * it.price)}</b></td></tr>`;
    }).join("");
    let actions = "";
    if (admin && st === "pending") actions = `<button class="btn btn-primary" id="a-inv">🧾 ${L("অনুমোদন ও ইনভয়েস", "Approve & invoice")}</button><button class="btn btn-ghost" id="a-approve">✓ ${L("শুধু অনুমোদন (স্টক রিজার্ভ)", "Approve only (reserve)")}</button><button class="btn btn-danger" id="a-reject">${L("বাতিল", "Reject")}</button>`;
    if (admin && st === "approved") actions = `<button class="btn btn-primary" id="a-inv">🚚 ${L("ডেলিভারি ও ইনভয়েস", "Dispatch & invoice")}</button><button class="btn btn-danger" id="a-cancel">${L("বাতিল (রিজার্ভ ছাড়ুন)", "Cancel (release)")}</button>`;
    if (st === "dispatched" && o.invoiceNo) actions = `<a class="btn btn-primary" href="#/invoices/${esc(o.invoiceNo)}">📄 ${L("ইনভয়েস দেখুন ও WhatsApp", "View invoice & WhatsApp")}</a>`;
    el.innerHTML = pageHead(`${L("অর্ডার", "Order")} <span class="small muted">${esc(o.id)}</span>`, `<a href="#/orders">← ${L("সব অর্ডার", "All orders")}</a>`) + `
      ${o._pending ? `<div class="notice notice-amber mb">⏳ ${L("এই অর্ডার এখনও অফিসে পৌঁছায়নি — ইন্টারনেট এলে নিজে থেকে যাবে।", "Not yet synced — will upload when online.")}</div>` : ""}
      ${st === "rejected" || st === "cancelled" ? `<div class="notice notice-red mb">✖ ${esc(o.rejectReason || o.cancelReason || L("বাতিল করা হয়েছে", "Rejected"))}</div>` : ""}
      ${o.overLimit && ["pending", "approved"].includes(st) ? `<div class="notice notice-amber mb">⚠ ${L("এই অর্ডারে কাস্টমারের বাকির সীমা পার হচ্ছে।", "This order exceeds the customer's credit limit.")}</div>` : ""}
      <div class="grid" style="grid-template-columns:minmax(0,1fr) minmax(0,330px)" id="ov-grid">
        <div class="card" style="padding:0"><div class="table-wrap"><table class="tbl stack"><thead><tr><th>${L("প্রোডাক্ট", "Product")}</th><th class="r">${L("পরিমাণ", "Qty")}</th><th class="r">${L("দর", "Rate")}</th><th class="r">${L("মোট", "Amount")}</th></tr></thead><tbody>${lines}</tbody></table></div>
          <div style="padding:14px 18px;max-width:360px;margin-left:auto">
            <div class="sum-row"><span>${L("উপমোট", "Subtotal")}</span><span>${money(o.subtotal)}</span></div>
            ${o.discount ? `<div class="sum-row"><span>${L("ছাড়", "Discount")}</span><span>− ${money(o.discount)}</span></div>` : ""}
            ${o.vat ? `<div class="sum-row"><span>VAT</span><span>${money(o.vat)}</span></div>` : ""}
            ${o.delivery ? `<div class="sum-row"><span>${L("ডেলিভারি", "Delivery")}</span><span>${money(o.delivery)}</span></div>` : ""}
            <div class="sum-row total"><span>${L("সর্বমোট", "Total")}</span><span>${money(o.total)}</span></div>
          </div></div>
        <div class="grid" style="align-content:start">
          <div class="card">${kv([[L("অবস্থা", "Status"), statusBadge(st)], [L("দোকান", "Shop"), `<a href="#/customers/${o.customerId}">${esc(o.customerName)}</a>`], [L("মোবাইল", "Mobile"), esc(o.customerMobile)], [L("এলাকা", "Area"), esc(o.areaName)], ["SR", esc(o.srName)],
            [L("তৈরি", "Created"), `${fmtDate(o.createdAt, true)} · ${esc(o.createdByName || "")}`], o.approvedAt ? [L("অনুমোদন", "Approved"), fmtDate(o.approvedAt, true)] : null, o.invoiceNo ? [L("ইনভয়েস", "Invoice"), `<a href="#/invoices/${esc(o.invoiceNo)}">${esc(o.invoiceNo)}</a>`] : null, o.note ? [L("নোট", "Note"), esc(o.note)] : null])}</div>
          ${actions ? `<div class="card grid" style="gap:8px">${actions}</div>` : ""}
        </div>
      </div>`;
    if (window.innerWidth < 900) $("#ov-grid", el).style.gridTemplateColumns = "1fr";
    bind();
  }
  function bind() {
    const on = (s, fn) => { const b = $(s, el); if (b) b.onclick = fn; };
    on("#a-approve", (e) => withBusy(e.currentTarget, async () => { try { await approveOrder(id); toast(L("অনুমোদিত — স্টক রিজার্ভ হয়েছে", "Approved — stock reserved")); } catch (er) { toast(errMsg(er), "err"); } }));
    on("#a-reject", async () => { const r = await confirmBox(L("অর্ডার বাতিল করবেন?", "Reject this order?"), { danger: true, input: L("কারণ (SR দেখবে)", "Reason (SR will see)") }); if (r === false) return; try { await rejectOrder(id, r); toast(L("বাতিল হয়েছে", "Rejected")); } catch (er) { toast(errMsg(er), "err"); } });
    on("#a-cancel", async () => { const r = await confirmBox(L("অর্ডার বাতিল করে রিজার্ভ করা স্টক ছেড়ে দেবেন?", "Cancel and release reserved stock?"), { danger: true, input: L("কারণ", "Reason") }); if (r === false) return; try { await cancelApprovedOrder(id, r); toast(L("বাতিল হয়েছে", "Cancelled")); } catch (er) { toast(errMsg(er), "err"); } });
    on("#a-inv", () => invoiceModal());
  }
  function invoiceModal() {
    const s = store.settings;
    const m = openModal({
      title: L("ইনভয়েস তৈরি", "Create invoice"), size: "sm",
      body: `<p class="small muted">${L("ইনভয়েস হলে স্টক কমবে, কাস্টমারের লেজারে উঠবে। পরে মোছা যাবে না — শুধু ক্রেডিট নোট দিয়ে সংশোধন।", "Invoicing deducts stock and posts to the ledger. It cannot be deleted later — only corrected with credit notes.")}</p>
        <div class="grid g2"><div class="field"><label>${L("মোট ছাড় (%)", "Discount (%)")}</label><input class="input" id="i-discpct" type="number" min="0" max="100" step="0.5" value="${o.discountPct || 0}"></div>
        <div class="field"><label>${L("মোট ছাড় (৳)", "Discount (৳)")}</label><input class="input" id="i-disc" type="number" min="0" step="0.01" value="${o.discountFlat != null ? o.discountFlat : (o.discount || 0)}"></div>
        <div class="field"><label>${L("ডেলিভারি (৳)", "Delivery")}</label><input class="input" id="i-del" type="number" min="0" step="0.01" value="${o.delivery || 0}"></div>
        <div class="field"><label>${L("এখনই জমা (৳)", "Paid now")}</label><input class="input" id="i-paid" type="number" min="0" step="0.01" value="0"></div>
        <div class="field"><label>${L("মাধ্যম", "Method")}</label><select class="input" id="i-pm">${Object.entries(PAY_METHODS()).filter(([k]) => k !== "cheque").map(([k, v]) => opt(k, v)).join("")}</select></div></div>
        <div id="i-sum" class="card" style="background:var(--line-2);border:0"></div>`,
      footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="i-ok">🧾 ${L("ইনভয়েস তৈরি করুন", "Create invoice")}</button>`,
    });
    const recalc = () => { const t = calcTotals(o.items, Number($("#i-disc", m.el).value) || 0, Number($("#i-del", m.el).value) || 0, !!s.vatMode, s.vatRate, Number($("#i-discpct", m.el).value) || 0); $("#i-sum", m.el).innerHTML = `${t.discount ? `<div class="sum-row"><span>${L("মোট ছাড়", "Discount")}</span><span>− ${money(t.discount)}</span></div>` : ""}<div class="sum-row total" style="border-top:1px solid var(--line)"><span>${L("সর্বমোট", "Total")}</span><span>${money(t.total)}</span></div>`; };
    m.el.querySelectorAll("input").forEach((i) => (i.oninput = recalc)); recalc();
    $("#i-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
      try {
        const no = await invoiceOrder(id, { discount: Number($("#i-disc", m.el).value) || 0, discountPct: Number($("#i-discpct", m.el).value) || 0, delivery: Number($("#i-del", m.el).value) || 0, paidNow: Number($("#i-paid", m.el).value) || 0, payMethod: $("#i-pm", m.el).value });
        toast(L("ইনভয়েস তৈরি হয়েছে", "Invoice created")); m.close(); go(`/invoices/${no}`);
      } catch (er) { toast(errMsg(er), "err"); }
    });
  }
  return unsub;
}
