import { db, doc, setDoc, getDoc, serverTimestamp } from "../firebase.js";
import { store, isAdmin } from "../store.js";
import { L, esc, $, $$, toast, errMsg, openModal, money, qtyFmt, num, debounce, round2 } from "../utils.js";
import { pageHead, empty, skeleton, withBusy, opt, typeLabel } from "../ui.js";
import { getProducts, getMyCustomers, getActiveSRs, available, priceFor, calcTotals, newOrderId, notify, invoiceOrder } from "../data.js";
import { unitName } from "./products.js";
import { customerFormModal } from "./customers.js";

export default async function render({ el, setTitle, go, qs }) {
  const admin = isAdmin();
  setTitle(admin ? L("নতুন বিক্রি / অর্ডার", "New sale / order") : L("নতুন অর্ডার", "New order"));
  el.innerHTML = skeleton(6);
  const s = store.settings;
  let products = [], customers = [], srs = [];
  try {
    [products, customers, srs] = await Promise.all([getProducts(), getMyCustomers(admin ? null : store.user.uid), admin ? getActiveSRs() : Promise.resolve([])]);
  } catch (e) { el.innerHTML = `<div class="notice notice-red">${esc(errMsg(e))}</div>`; return; }
  customers = customers.filter((c) => c.status !== "inactive");

  const cart = new Map(); // productId -> qty
  let customer = customers.find((c) => c.id === qs().get("c")) || null;
  let cat = "all", q = "";
  const orderId = newOrderId(); // একবারই তৈরি — দুইবার চাপলেও একটাই অর্ডার

  el.innerHTML = pageHead(admin ? L("নতুন বিক্রি / অর্ডার", "New sale / order") : L("নতুন অর্ডার", "New order"), `<span class="tiny muted">${esc(orderId)}</span>`) + `
    <div class="card mb" id="cust-card"></div>
    <div class="row mb"><div class="search grow"><input class="input" id="q" placeholder="${L("প্রোডাক্ট বা সাইজ খুঁজুন (যেমন: ১ ইঞ্চি, elbow)", "Search product or size")}"></div></div>
    <div class="tabs" id="cats"></div>
    <div id="plist"></div>
    <div class="cart-bar hide" id="cart-bar">
      <div class="grow"><div class="tiny" style="opacity:.75" id="cb-count"></div><div style="font-weight:700;font-size:1.1rem" id="cb-total"></div></div>
      <button class="btn btn-accent" id="review">${L("পর্যালোচনা ও জমা", "Review & submit")} →</button>
    </div>`;

  function paintCustomer() {
    const cc = $("#cust-card", el);
    if (!customer) {
      cc.innerHTML = `<div class="row-between"><div><div class="label">${L("কাস্টমার / দোকান", "Customer / shop")}</div><div class="muted small">${L("প্রথমে দোকান বেছে নিন", "Choose a shop first")}</div></div>
        <div class="row"><button class="btn btn-primary" id="pick">${L("দোকান বেছে নিন", "Choose shop")}</button><button class="btn btn-ghost" id="newc">＋ ${L("নতুন", "New")}</button></div></div>`;
    } else {
      const over = customer.creditLimit > 0 && (customer.balance || 0) > customer.creditLimit;
      cc.innerHTML = `<div class="row-between"><div style="min-width:0"><div class="li-t" style="font-weight:700">🏪 ${esc(customer.shopName)} <span class="pill">${typeLabel(customer.type)}</span></div>
        <div class="small muted">${esc(customer.ownerName || "")} · ${esc(customer.mobile)} · ${esc(customer.areaName || "")}${admin ? " · SR: " + esc(customer.assignedSrName) : ""}</div>
        <div class="small">${L("বকেয়া", "Due")}: <b style="color:${over ? "var(--red)" : "inherit"}">${money(customer.balance || 0)}</b>${customer.creditLimit ? ` / ${L("সীমা", "limit")} ${money(customer.creditLimit)}` : ""}${over ? ` <span class="badge badge-red">${L("সীমা পার", "Over limit")}</span>` : ""}</div></div>
        <button class="btn btn-ghost btn-sm" id="pick">${L("বদল", "Change")}</button></div>`;
    }
    $("#pick", el).onclick = pickCustomer;
    const nc = $("#newc", el); if (nc) nc.onclick = () => customerFormModal({ onCreated: async (id) => { customers = await getMyCustomers(admin ? null : store.user.uid); customer = customers.find((c) => c.id === id); paintCustomer(); paintProducts(); } });
  }

  function pickCustomer() {
    let srF = "all";
    const m = openModal({
      title: L("দোকান বেছে নিন", "Choose shop"), size: "md",
      body: `<div class="row mb"><div class="search grow"><input class="input" id="cq" placeholder="${L("দোকান / মোবাইল", "Shop / mobile")}"></div>
        ${admin ? `<select class="input" id="csr" style="max-width:180px">${opt("all", L("সব SR", "All SRs"))}${srs.map((x) => opt(x.id, x.name)).join("")}</select>` : ""}</div><div id="cl" class="list"></div>`,
    });
    const paintList = () => {
      const term = $("#cq", m.el).value.trim().toLowerCase();
      const list = customers.filter((c) => (srF === "all" || c.assignedSrId === srF) && (!term || `${c.shopName} ${c.ownerName} ${c.mobile} ${c.areaName}`.toLowerCase().includes(term))).slice(0, 80);
      $("#cl", m.el).innerHTML = list.length ? list.map((c) => `<div class="li click" data-id="${c.id}"><div class="li-main"><div class="li-t">${esc(c.shopName)}</div><div class="li-s">${esc(c.mobile)} · ${esc(c.areaName || "")}${admin ? " · " + esc(c.assignedSrName) : ""}</div></div><span class="small">${money(c.balance || 0)}</span></div>`).join("") : empty(L("কাস্টমার নেই", "No customers"));
      $$("[data-id]", m.el).forEach((n) => (n.onclick = () => { customer = customers.find((c) => c.id === n.dataset.id); m.close(); paintCustomer(); paintProducts(); }));
    };
    $("#cq", m.el).oninput = debounce(paintList, 150);
    const csr = $("#csr", m.el); if (csr) csr.onchange = () => { srF = csr.value; paintList(); };
    paintList(); setTimeout(() => $("#cq", m.el).focus(), 100);
  }

  function paintProducts() {
    const cats = [...new Set(products.map((p) => p.category).filter(Boolean))];
    $("#cats", el).innerHTML = [`<button class="tab ${cat === "all" ? "on" : ""}" data-c="all">${L("সব", "All")}</button>`, ...cats.map((c) => `<button class="tab ${cat === c ? "on" : ""}" data-c="${esc(c)}">${esc(c)}</button>`)].join("");
    $$("[data-c]", el).forEach((b) => (b.onclick = () => { cat = b.dataset.c; paintProducts(); }));
    let list = products.filter((p) => cat === "all" || p.category === cat);
    if (q) list = list.filter((p) => `${p.name} ${p.size} ${p.spec} ${p.brand} ${p.sku}`.toLowerCase().includes(q));
    if (!products.length) { $("#plist", el).innerHTML = `<div class="card">${empty(L("এখনও কোনো প্রোডাক্ট যোগ হয়নি", "No products yet"), "📦")}</div>`; return; }
    $("#plist", el).innerHTML = `<div class="prod-list" style="max-height:none">${list.map((p) => {
      const av = available(p), qv = cart.get(p.id) || 0, price = priceFor(p, customer?.type);
      return `<div class="prod-item" data-p="${p.id}">
        <div class="pi-main"><div class="pi-name">${esc(p.name)} ${p.size ? `<span class="pill">${esc(p.size)}</span>` : ""}</div>
          <div class="pi-meta">${money(price)}/${unitName(p.unit)} · ${L("স্টক", "Stock")}: <b style="color:${av ? "var(--green)" : "var(--red)"}">${qtyFmt(av)}</b>${p.spec ? " · " + esc(p.spec) : ""}</div></div>
        <div class="qty"><button data-dec>−</button><input type="number" min="0" step="1" inputmode="decimal" value="${qv || ""}" placeholder="0"><button data-inc>＋</button></div>
      </div>`; }).join("") || empty(L("কিছু পাওয়া যায়নি", "No match"))}</div>`;
    $$("[data-p]", el).forEach((row) => {
      const id = row.dataset.p, inp = $("input", row);
      const set = (v) => { v = Math.max(0, round2(v)); const p = products.find((x) => x.id === id); if (v > available(p)) { toast(L(`স্টকে আছে মাত্র ${qtyFmt(available(p))}`, `Only ${available(p)} in stock`), "warn"); v = available(p); } if (v) cart.set(id, v); else cart.delete(id); inp.value = v || ""; paintCart(); };
      $("[data-dec]", row).onclick = () => set((cart.get(id) || 0) - 1);
      $("[data-inc]", row).onclick = () => set((cart.get(id) || 0) + 1);
      inp.onchange = () => set(Number(inp.value) || 0);
    });
  }
  function items() {
    return [...cart.entries()].map(([pid, qty]) => {
      const p = products.find((x) => x.id === pid);
      return { productId: pid, name: p.name, size: p.size || "", spec: p.spec || "", brand: p.brand || "", unit: p.unit || "pcs", qty, price: priceFor(p, customer?.type) };
    });
  }
  function paintCart() {
    const bar = $("#cart-bar", el);
    bar.classList.toggle("hide", !cart.size);
    const t = calcTotals(items(), 0, 0, false);
    $("#cb-count", el).textContent = `${num(cart.size)} ${L("টি আইটেম", "items")}`;
    $("#cb-total", el).textContent = money(t.subtotal);
  }

  $("#q", el).oninput = debounce((e) => { q = e.target.value.trim().toLowerCase(); paintProducts(); }, 150);
  $("#review", el).onclick = () => {
    if (!customer) { toast(L("আগে দোকান বেছে নিন", "Choose a shop first"), "err"); return pickCustomer(); }
    const its = items();
    const maxPct = admin ? 100 : Number(s.maxDiscountPct) || 0;
    const m = openModal({
      title: L("অর্ডার পর্যালোচনা", "Review order"), size: "md",
      body: `<div class="small muted mb">🏪 ${esc(customer.shopName)} · ${esc(customer.mobile)}</div>
        ${admin ? (customer.assignedSrId
          ? `<div class="notice mb">🧑‍💼 SR: <b>${esc(customer.assignedSrName || "")}</b> — ${L("এই ইনভয়েস/অর্ডার এই SR-এর অ্যাকাউন্টে যাবে। অন্য SR-এর নামে করতে চাইলে কাস্টমারের পেজ থেকে SR বদল করুন।", "This invoice/order will go to this SR's account. To use another SR, transfer the customer first.")}</div>`
          : `<div class="notice notice-red mb">⚠ ${L("এই কাস্টমারের কোনো SR সেট করা নেই — আগে কাস্টমারের পেজ থেকে SR দিন।", "This customer has no SR assigned — assign one first.")}</div>`) : ""}
        <div class="label mb">${L("পণ্য ও ছাড় % (প্রতিটিতে আলাদা ছাড় দিতে পারেন)", "Items & discount % (per-item optional)")}</div>
        <div class="list mb">${its.map((it, i) => `<div class="li"><div class="li-main"><div class="li-t">${esc(it.name)} ${esc(it.size)}</div><div class="li-s">${qtyFmt(it.qty)} ${unitName(it.unit)} × ${money(it.price)}</div></div>
          <div class="row" style="align-items:center;gap:6px;flex:0 0 auto">
            <input class="input" data-dpct="${i}" type="number" min="0" max="100" step="0.5" value="${it.discPct || ""}" placeholder="0" style="width:58px;text-align:right" title="${L("এই পণ্যে ছাড় %", "Discount % on this item")}"><span class="tiny muted">%</span>
            <b data-lnet="${i}" style="min-width:72px;text-align:right">${money(it.qty * it.price)}</b>
          </div></div>`).join("")}</div>
        <div class="grid g2">
          <div class="field"><label>${L("মোট ছাড় (%)", "Total discount (%)")}</label><input class="input" id="r-discpct" type="number" min="0" max="100" step="0.5" value="0"></div>
          <div class="field"><label>${L("মোট ছাড় (৳)", "Total discount (৳)")}</label><input class="input" id="r-disc" type="number" min="0" step="0.01" value="0"><div class="hint">${admin ? L("% বা ৳ — যেভাবে দরকার", "% or ৳") : L(`সর্বোচ্চ ${num(maxPct)}%`, `Max ${maxPct}%`)}</div></div>
        </div>
        <div class="field"><label>${L("ডেলিভারি চার্জ (৳)", "Delivery charge (৳)")}</label><input class="input" id="r-del" type="number" min="0" step="0.01" value="0"></div>
        <div class="field"><label>${L("নোট (ডেলিভারির সময়, ঠিকানা ইত্যাদি)", "Note")}</label><input class="input" id="r-note"></div>
        <div id="r-sum" class="card" style="background:var(--line-2);border:0"></div>
        <div id="r-warn" class="mt"></div>
        ${admin ? `<div class="divider"></div><div class="grid g2"><div class="field"><label>${L("এখনই জমা (৳) — ঐচ্ছিক", "Paid now (৳) — optional")}</label><input class="input" id="r-paid" type="number" min="0" step="0.01" value="0"></div>
          <div class="field"><label>${L("জমার মাধ্যম", "Method")}</label><select class="input" id="r-pm">${opt("cash", L("ক্যাশ", "Cash"))}${opt("bkash", "bKash")}${opt("nagad", "Nagad")}${opt("bank", L("ব্যাংক", "Bank"))}</select></div></div>` : ""}`,
      footer: admin
        ? `<button class="btn btn-ghost" id="r-save">${L("অর্ডার হিসেবে রাখুন", "Save as order")}</button><button class="btn btn-primary" id="r-inv">🧾 ${L("এখনই ইনভয়েস করুন", "Invoice now")}</button>`
        : `<button class="btn btn-ghost" data-close>${L("ফিরে যান", "Back")}</button><button class="btn btn-primary" id="r-save">${L("অর্ডার জমা দিন", "Submit order")}</button>`,
    });
    const recalc = () => {
      $$("[data-dpct]", m.el).forEach((inp) => { its[Number(inp.dataset.dpct)].discPct = Math.min(Math.max(Number(inp.value) || 0, 0), 100); });
      its.forEach((it, i) => { const n = $(`[data-lnet="${i}"]`, m.el); if (n) n.textContent = money(it.qty * it.price * (1 - (Number(it.discPct) || 0) / 100)); });
      const t = calcTotals(its, Number($("#r-disc", m.el).value) || 0, Number($("#r-del", m.el).value) || 0, !!s.vatMode, s.vatRate, Number($("#r-discpct", m.el).value) || 0);
      $("#r-sum", m.el).innerHTML = `<div class="sum-row"><span>${L("উপমোট", "Subtotal")}</span><span>${money(t.subtotal)}</span></div>
        ${t.discount ? `<div class="sum-row"><span>${L("মোট ছাড়", "Discount")}${t.discountPct ? ` (${num(t.discountPct)}%${t.lineDisc ? " + " + L("পণ্যভিত্তিক", "per-item") : ""})` : t.lineDisc ? ` (${L("পণ্যভিত্তিক", "per-item")})` : ""}</span><span>− ${money(t.discount)}</span></div>` : ""}
        ${t.vat ? `<div class="sum-row"><span>VAT</span><span>${money(t.vat)}</span></div>` : ""}
        ${t.delivery ? `<div class="sum-row"><span>${L("ডেলিভারি", "Delivery")}</span><span>${money(t.delivery)}</span></div>` : ""}
        <div class="sum-row total"><span>${L("সর্বমোট", "Total")}</span><span>${money(t.total)}</span></div>`;
      const after = (customer.balance || 0) + t.total;
      $("#r-warn", m.el).innerHTML = customer.creditLimit > 0 && after > customer.creditLimit ? `<div class="notice notice-amber">⚠ ${L(`এই অর্ডারের পর বকেয়া হবে ${money(after)}, যা বাকির সীমা (${money(customer.creditLimit)}) ছাড়িয়ে যাবে। অফিস অনুমোদন দিলে তবেই যাবে।`, `Due after this order ${money(after)} exceeds the credit limit ${money(customer.creditLimit)}. Needs office approval.`)}</div>` : "";
      return t;
    };
    $$("input", m.el).forEach((i) => (i.oninput = recalc)); recalc();

    const build = () => {
      const t = recalc();
      if (!customer.assignedSrId) { toast(L("এই কাস্টমারের SR সেট করা নেই", "Customer has no SR assigned"), "err"); return null; }
      if (!admin && t.discount > t.subtotal * maxPct / 100 + 0.001) { toast(L(`ছাড় সর্বোচ্চ ${maxPct}% দিতে পারবেন`, `Max discount ${maxPct}%`), "err"); return null; }
      return {
        srId: customer.assignedSrId, srName: customer.assignedSrName,
        customerId: customer.id, customerName: customer.shopName, customerMobile: customer.mobile, customerType: customer.type || "retailer", areaName: customer.areaName || "",
        items: its, subtotal: t.subtotal, vat: t.vat, total: t.total, delivery: t.delivery,
        discount: t.discount, discountFlat: Number($("#r-disc", m.el).value) || 0, discountPct: Number($("#r-discpct", m.el).value) || 0,
        note: $("#r-note", m.el).value.trim(), status: "confirmed",
        overLimit: customer.creditLimit > 0 && (customer.balance || 0) + t.total > customer.creditLimit,
        createdBy: store.user.uid, createdByName: store.profile.name, createdByRole: admin ? "admin" : "sr", createdAt: serverTimestamp(),
      };
    };
    $("#r-save", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
      const data = build(); if (!data) return;
      try {
        const existing = await getDoc(doc(db, "orders", orderId)).catch(() => null);
        if (existing?.exists()) { m.close(); return go(`/orders/${orderId}`); }
        const p = setDoc(doc(db, "orders", orderId), data);
        if (!navigator.onLine) {
          toast(L("নেট নেই — অর্ডার ফোনে সেভ হয়েছে, নেট এলে নিজে থেকে অফিসে যাবে", "Offline — saved on phone, will sync automatically"), "warn");
          p.catch((er) => toast(errMsg(er), "err"));
        } else {
          await p;
          if (!admin) notify("admin", L("নতুন অর্ডার", "New order"), `${data.customerName} — ${money(data.total)} (${data.srName})`, `#/orders/${orderId}`);
          toast(L("অর্ডার জমা হয়েছে", "Order submitted"));
        }
        m.close(); go(`/orders/${orderId}`);
      } catch (er) { toast(errMsg(er), "err"); }
    });
    const ri = $("#r-inv", m.el);
    if (ri) ri.onclick = (e) => withBusy(e.currentTarget, async () => {
      const data = build(); if (!data) return;
      try {
        const ex = await getDoc(doc(db, "orders", orderId));
        if (!ex.exists()) await setDoc(doc(db, "orders", orderId), data);
        const no = await invoiceOrder(orderId, { paidNow: Number($("#r-paid", m.el).value) || 0, payMethod: $("#r-pm", m.el).value });
        toast(L("ইনভয়েস তৈরি হয়েছে", "Invoice created")); m.close(); go(`/invoices/${no}`);
      } catch (er) { toast(errMsg(er), "err"); }
    });
  };

  paintCustomer(); paintProducts(); paintCart();
  if (!customer && customers.length) pickCustomer();
}
