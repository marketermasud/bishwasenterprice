import { db, doc, onSnapshot, getDoc, getDocs, collection } from "../firebase.js";
import { store, isAdmin } from "../store.js";
import { L, esc, $, $$, toast, errMsg, openModal, money, qtyFmt, fmtDate, statusBadge, confirmBox, num, PAY_METHODS } from "../utils.js";
import { pageHead, kv, withBusy, opt } from "../ui.js";
import { approveOrder, rejectOrder, cancelApprovedOrder, invoiceOrder, available, calcTotals, priceFor } from "../data.js";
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
    if (admin && ["pending", "approved", "confirmed"].includes(o.status)) await loadStock();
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
    if (admin && ["confirmed", "pending"].includes(st)) actions = `<button class="btn btn-primary" id="a-deliver">🚚 ${L("ডেলিভারি, সম্পাদনা ও ইনভয়েস", "Deliver, edit & invoice")}</button><button class="btn btn-ghost" id="a-approve">✓ ${L("স্টক রিজার্ভ (ঐচ্ছিক)", "Reserve stock (optional)")}</button><button class="btn btn-danger" id="a-reject">${L("বাতিল", "Reject")}</button>`;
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
    on("#a-deliver", () => deliverModal());
  }
  function deliverModal() {
    const s = store.settings;
    let edit = (o.items || []).map((it) => ({ ...it, discPct: Number(it.discPct) || 0 }));
    const prods = Object.entries(stock).map(([id, p]) => ({ id, ...p })).filter((p) => p.active !== false)
      .sort((a, b) => `${a.name} ${a.size || ""}`.localeCompare(`${b.name} ${b.size || ""}`));
    const m = openModal({
      title: `🚚 ${L("ডেলিভারি ও ইনভয়েস", "Deliver & invoice")} — ${esc(o.customerName)}`, size: "md",
      body: `<p class="small muted">${L("আসলে যা মাল দিচ্ছেন সেভাবে ঠিক করুন — পরিমাণ বদলান, বাদ দিন (✕) বা নতুন পণ্য যোগ করুন। তারপর ইনভয়েস তৈরি হবে ও স্টক কমবে।", "Adjust to what you actually deliver — change qty, remove (✕), or add products. Then the invoice is created and stock deducts.")}</p>
        <div id="d-items" class="list mb"></div>
        <div class="field mb"><select class="input" id="d-pick"><option value="">＋ ${L("পণ্য যোগ করুন", "Add a product")}…</option>${prods.map((p) => `<option value="${p.id}">${esc(p.name)} ${esc(p.size || "")} — ${money(priceFor(p, o.customerType), false)}</option>`).join("")}</select></div>
        <div class="grid g2">
          <div class="field"><label>${L("মোট ছাড় (%)", "Discount (%)")}</label><input class="input" id="d-discpct" type="number" min="0" max="100" step="0.5" value="${o.discountPct || 0}"></div>
          <div class="field"><label>${L("মোট ছাড় (৳)", "Discount (৳)")}</label><input class="input" id="d-disc" type="number" min="0" step="0.01" value="${o.discountFlat != null ? o.discountFlat : (o.discount || 0)}"></div>
          <div class="field"><label>${L("ডেলিভারি (৳)", "Delivery")}</label><input class="input" id="d-del" type="number" min="0" step="0.01" value="${o.delivery || 0}"></div>
          <div class="field"><label>${L("এখনই জমা (৳)", "Paid now")}</label><input class="input" id="d-paid" type="number" min="0" step="0.01" value="0"></div>
        </div>
        <div class="field"><label>${L("জমার মাধ্যম", "Method")}</label><select class="input" id="d-pm">${Object.entries(PAY_METHODS()).filter(([k]) => k !== "cheque").map(([k, v]) => opt(k, v)).join("")}</select></div>
        <div id="d-sum" class="card" style="background:var(--line-2);border:0"></div>`,
      footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="d-ok">🚚 ${L("ডেলিভার্ড ও ইনভয়েস তৈরি", "Deliver & create invoice")}</button>`,
    });
    const recalc = () => {
      const t = calcTotals(edit, Number($("#d-disc", m.el).value) || 0, Number($("#d-del", m.el).value) || 0, !!s.vatMode, s.vatRate, Number($("#d-discpct", m.el).value) || 0);
      $("#d-sum", m.el).innerHTML = `<div class="sum-row"><span>${L("উপমোট", "Subtotal")}</span><span>${money(t.subtotal)}</span></div>${t.discount ? `<div class="sum-row"><span>${L("মোট ছাড়", "Discount")}</span><span>− ${money(t.discount)}</span></div>` : ""}${t.delivery ? `<div class="sum-row"><span>${L("ডেলিভারি", "Delivery")}</span><span>${money(t.delivery)}</span></div>` : ""}<div class="sum-row total"><span>${L("সর্বমোট", "Total")}</span><span>${money(t.total)}</span></div>`;
    };
    const renderItems = () => {
      $("#d-items", m.el).innerHTML = edit.length ? edit.map((it, i) => `<div class="li">
        <div class="li-main" style="min-width:0"><div class="li-t">${esc(it.name)} ${esc(it.size || "")}</div><div class="li-s">${money(it.price)} / ${esc(unitName(it.unit))}</div></div>
        <div class="row" style="gap:6px;align-items:center;flex:0 0 auto">
          <input class="input" data-q="${i}" type="number" min="0" step="1" inputmode="decimal" value="${it.qty}" style="width:62px;text-align:right" title="${L("পরিমাণ", "Qty")}">
          <input class="input" data-dp="${i}" type="number" min="0" max="100" step="0.5" value="${it.discPct || ""}" placeholder="0" style="width:50px;text-align:right" title="${L("ছাড় %", "Disc %")}"><span class="tiny muted">%</span>
          <button type="button" class="btn btn-ghost btn-sm" data-rm="${i}" title="${L("বাদ দিন", "Remove")}">✕</button>
        </div></div>`).join("") : `<div class="notice notice-amber">${L("কোনো পণ্য নেই — অন্তত একটি যোগ করুন", "No items — add at least one")}</div>`;
      $$("[data-q]", m.el).forEach((inp) => (inp.oninput = () => { edit[+inp.dataset.q].qty = Math.max(0, Number(inp.value) || 0); recalc(); }));
      $$("[data-dp]", m.el).forEach((inp) => (inp.oninput = () => { edit[+inp.dataset.dp].discPct = Math.min(Math.max(Number(inp.value) || 0, 0), 100); recalc(); }));
      $$("[data-rm]", m.el).forEach((b) => (b.onclick = () => { edit.splice(+b.dataset.rm, 1); renderItems(); recalc(); }));
    };
    $("#d-pick", m.el).onchange = (e) => {
      const pid = e.target.value; e.target.value = "";
      const p = stock[pid]; if (!p) return;
      const ex = edit.find((it) => it.productId === pid);
      if (ex) ex.qty = (Number(ex.qty) || 0) + 1;
      else edit.push({ productId: pid, name: p.name, size: p.size || "", spec: p.spec || "", brand: p.brand || "", unit: p.unit || "pcs", qty: 1, price: priceFor(p, o.customerType), discPct: 0 });
      renderItems(); recalc();
    };
    ["#d-disc", "#d-discpct", "#d-del", "#d-paid"].forEach((sel) => { const i = $(sel, m.el); if (i) i.oninput = recalc; });
    renderItems(); recalc();
    $("#d-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
      const items = edit.filter((it) => it.productId && Number(it.qty) > 0);
      if (!items.length) return toast(L("অন্তত একটি পণ্য দরকার", "Add at least one item"), "err");
      try {
        const no = await invoiceOrder(id, { items, discount: Number($("#d-disc", m.el).value) || 0, discountPct: Number($("#d-discpct", m.el).value) || 0, delivery: Number($("#d-del", m.el).value) || 0, paidNow: Number($("#d-paid", m.el).value) || 0, payMethod: $("#d-pm", m.el).value });
        toast(L("ডেলিভার্ড — ইনভয়েস তৈরি হয়েছে", "Delivered — invoice created")); m.close(); go(`/invoices/${no}`);
      } catch (er) { toast(errMsg(er), "err"); }
    });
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
