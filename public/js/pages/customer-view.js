import { db, doc, onSnapshot, getDocs, collection, query, where, orderBy, limit, updateDoc, addDoc, serverTimestamp, writeBatch } from "../firebase.js";
import { store, isAdmin } from "../store.js";
import { L, esc, $, $$, toast, errMsg, openModal, money, fmtDate, num, statusBadge, normalizeBDMobile, PAY_METHODS, confirmBox } from "../utils.js";
import { pageHead, kv, empty, skeleton, withBusy, opt, typeLabel } from "../ui.js";
import { adjustCustomer, getActiveSRs, getAreas, audit, createReturn, receiveReturn, rejectReturn, getReturns } from "../data.js";
import { openPaymentModal } from "../payment-modal.js";
import { openWhatsApp } from "../wa-send.js";

export default function render({ el, params, setTitle, go }) {
  setTitle(L("কাস্টমার", "Customer"));
  const admin = isAdmin();
  const id = params.id;
  let c = null, tab = "ledger";
  const unsub = onSnapshot(doc(db, "customers", id), (s) => {
    if (!s.exists()) { el.innerHTML = `<div class="card">${L("পাওয়া যায়নি", "Not found")}</div>`; return; }
    c = { id: s.id, ...s.data() }; paint();
  }, (e) => { el.innerHTML = `<div class="notice notice-red">${esc(errMsg(e))}</div>`; });

  function paint() {
    const over = c.creditLimit > 0 && (c.balance || 0) > c.creditLimit;
    setTitle(c.shopName);
    el.innerHTML = pageHead(esc(c.shopName), `<a href="#/customers">← ${L("সব কাস্টমার", "All customers")}</a>`) + `
      <div class="grid g3 keep2 mb">
        <div class="card stat stat-hero"><div class="k">${L("বর্তমান বকেয়া", "Current due")}</div><div class="v">${money(c.balance || 0)}</div><div class="s">${c.creditLimit ? L("সীমা ", "Limit ") + money(c.creditLimit) : L("সীমা নেই", "No limit")}${over ? " · ⚠ " + L("সীমা পার", "over") : ""}</div></div>
        <div class="card stat"><div class="k">${L("মোট ক্রয়", "Total purchases")}</div><div class="v">${money(c.totalSales || 0)}</div></div>
        <div class="card stat"><div class="k">${L("মোট পরিশোধ", "Total paid")}</div><div class="v">${money(c.totalPaid || 0)}</div></div>
      </div>
      <div class="row mb">
        <a class="btn btn-primary" href="#/orders/new?c=${c.id}">🧾 ${L("নতুন অর্ডার", "New order")}</a>
        <button class="btn btn-accent" id="b-pay">💳 ${L("কালেকশন", "Collect")}</button>
        <button class="btn btn-wa" id="b-wa">WhatsApp ${L("বকেয়া মেসেজ", "balance")}</button>
        <button class="btn btn-ghost" id="b-return">📦 ${L("পণ্য ফেরত", "Product return")}</button>
        ${!admin ? `<button class="btn btn-ghost" id="b-visit">📍 ${L("ভিজিট চেক-ইন", "Visit check-in")}</button>` : ""}
        <a class="btn btn-ghost" href="tel:${esc(c.mobile)}">📞</a>
        <button class="btn btn-ghost" id="b-edit">✎ ${L("সম্পাদনা", "Edit")}</button>
        ${admin ? `<button class="btn btn-ghost" id="b-adj">± ${L("সমন্বয়", "Adjust")}</button><button class="btn btn-ghost" id="b-transfer">⇄ ${L("SR বদল", "Change SR")}</button>` : ""}
      </div>
      <div class="grid" style="grid-template-columns:minmax(0,1fr) minmax(0,320px)" id="cv-grid">
        <div>
          <div class="tabs">${[["ledger", L("লেজার / খাতা", "Ledger")], ["invoices", L("ইনভয়েস", "Invoices")], ["payments", L("কালেকশন", "Collections")], ["returns", L("ফেরত", "Returns")], ["visits", L("ভিজিট", "Visits")]].map(([k, t]) => `<button class="tab ${tab === k ? "on" : ""}" data-t="${k}">${t}</button>`).join("")}</div>
          <div class="card" id="tabbody">${skeleton(4)}</div>
        </div>
        <div class="card">${kv([
          [L("মালিক", "Owner"), esc(c.ownerName)], [L("মোবাইল", "Mobile"), esc(c.mobile)],
          ["WhatsApp", esc(c.whatsapp || c.mobile) + (c.whatsapp ? "" : ` <span class="tiny muted">(${L("মোবাইল", "mobile")})</span>`)],
          [L("ঠিকানা", "Address"), esc(c.address)], [L("এলাকা", "Area"), esc(c.areaName)], [L("ধরন", "Type"), typeLabel(c.type)],
          ["SR", esc(c.assignedSrName)], [L("আগের বকেয়া (শুরু)", "Opening balance"), money(c.openingBalance || 0)],
          [L("লোকেশন", "Location"), c.lat ? `<a target="_blank" rel="noopener" href="https://maps.google.com/?q=${c.lat},${c.lng}">${L("ম্যাপে দেখুন", "Open map")}</a>` : "—"],
          [L("নোট", "Notes"), esc(c.notes)], [L("যোগ হয়েছে", "Added"), fmtDate(c.createdAt)],
        ])}</div>
      </div>`;
    if (window.innerWidth < 900) $("#cv-grid", el).style.gridTemplateColumns = "1fr";
    $$("[data-t]", el).forEach((b) => (b.onclick = () => { tab = b.dataset.t; $$("[data-t]", el).forEach((x) => x.classList.toggle("on", x === b)); loadTab(); }));
    $("#b-pay", el).onclick = () => openPaymentModal(c);
    $("#b-wa", el).onclick = () => openWhatsApp({
      customerId: c.id, title: L("বকেয়ার তথ্য পাঠান", "Send balance"),
      text: L(`আসসালামু আলাইকুম, ${c.shopName}।\n${store.settings.nameBn} — আপনার বর্তমান বকেয়া ${money(c.balance || 0)}।\nপরিশোধের জন্য অনুরোধ রইল। ধন্যবাদ।`,
        `Assalamu Alaikum, ${c.shopName}.\n${store.settings.nameEn} — your current due is ${money(c.balance || 0)}.\nKindly arrange payment. Thank you.`),
    });
    const bv = $("#b-visit", el); if (bv) bv.onclick = () => checkIn(bv);
    $("#b-return", el).onclick = returnModal;
    $("#b-edit", el).onclick = editModal;
    if (admin) { $("#b-adj", el).onclick = adjModal; $("#b-transfer", el).onclick = transferModal; }
    loadTab();
  }

  async function loadTab() {
    const box = $("#tabbody", el); box.innerHTML = skeleton(3);
    const mine = !admin ? [where("srId", "==", store.user.uid)] : [];
    try {
      if (tab === "ledger") {
        let s;
        try { s = await getDocs(query(collection(db, "ledger"), where("customerId", "==", id), orderBy("at", "asc"), limit(500))); }
        catch (er) { if (admin || er.code !== "permission-denied") throw er; s = await getDocs(query(collection(db, "ledger"), where("customerId", "==", id), where("srId", "==", store.user.uid), orderBy("at", "asc"), limit(500))); }
        const rows = s.docs.map((d) => d.data());
        const label = { invoice: L("ইনভয়েস", "Invoice"), payment: L("জমা", "Payment"), credit_note: L("ক্রেডিট নোট (ফেরত/ছাড়)", "Credit note"), debit_note: L("ডেবিট নোট", "Debit note") };
        box.innerHTML = `<div class="table-wrap"><table class="tbl stack"><thead><tr><th>${L("তারিখ", "Date")}</th><th>${L("বিবরণ", "Details")}</th><th class="r">${L("বাকি (ডেবিট)", "Debit")}</th><th class="r">${L("জমা (ক্রেডিট)", "Credit")}</th><th class="r">${L("ব্যালান্স", "Balance")}</th></tr></thead><tbody>
          <tr><td data-l="${L("তারিখ", "Date")}">${fmtDate(c.createdAt)}</td><td data-l="${L("বিবরণ", "Details")}">${L("শুরুর বকেয়া", "Opening balance")}</td><td class="r" data-l="${L("ডেবিট", "Debit")}">${c.openingBalance ? money(c.openingBalance) : "—"}</td><td class="r" data-l="${L("ক্রেডিট", "Credit")}">—</td><td class="r" data-l="${L("ব্যালান্স", "Balance")}">${money(c.openingBalance || 0)}</td></tr>
          ${rows.map((r) => `<tr><td data-l="${L("তারিখ", "Date")}">${fmtDate(r.at)}</td>
            <td data-l="${L("বিবরণ", "Details")}">${label[r.type] || r.type} ${r.type === "invoice" ? `<a href="#/invoices/${esc(r.ref)}">${esc(r.ref)}</a>` : `<span class="tiny muted">${esc(r.type === "payment" ? (PAY_METHODS()[r.note] || r.note || "") : r.note || "")}</span>`}</td>
            <td class="r" data-l="${L("ডেবিট", "Debit")}">${r.debit ? money(r.debit) : "—"}</td><td class="r" data-l="${L("ক্রেডিট", "Credit")}">${r.credit ? money(r.credit) : "—"}</td>
            <td class="r" data-l="${L("ব্যালান্স", "Balance")}"><b>${money(r.balanceAfter)}</b></td></tr>`).join("")}
          </tbody></table></div>`;
      } else if (tab === "invoices") {
        const s = await getDocs(query(collection(db, "invoices"), where("customerId", "==", id), ...mine, orderBy("createdAt", "desc"), limit(100)));
        box.innerHTML = s.empty ? empty(L("কোনো ইনভয়েস নেই", "No invoices")) : `<div class="list">${s.docs.map((d) => { const x = d.data(); return `<a class="li click" href="#/invoices/${d.id}"><div class="li-main"><div class="li-t">${esc(x.no)}</div><div class="li-s">${fmtDate(x.createdAt)} · ${esc(x.srName)}</div></div><b>${money(x.total)}</b></a>`; }).join("")}</div>`;
      } else if (tab === "payments") {
        const s = await getDocs(query(collection(db, "payments"), where("customerId", "==", id), ...mine, orderBy("createdAt", "desc"), limit(100)));
        box.innerHTML = s.empty ? empty(L("কোনো কালেকশন নেই", "No collections")) : `<div class="list">${s.docs.map((d) => { const x = d.data(); return `<div class="li"><div class="li-main"><div class="li-t">${money(x.amount)} · ${esc(PAY_METHODS()[x.method] || x.method)}</div><div class="li-s">${fmtDate(x.createdAt, true)} · ${esc(x.receivedByName || "")}${x.ref ? " · " + esc(x.ref) : ""}</div></div>${statusBadge(x.status)}</div>`; }).join("")}</div>`;
      } else if (tab === "returns") {
        const rets = await getReturns(id);
        box.innerHTML = rets.length ? `<div class="list">${rets.map((r) => `<div class="li">
          <div class="li-main"><div class="li-t">${money(r.amount)} ${statusBadge(r.status)}</div>
            <div class="li-s">${fmtDate(r.createdAt, true)} · ${esc(r.createdByName || r.srName || "")}${r.note ? " · " + esc(r.note) : ""}${r.status === "rejected" && r.rejectReason ? " · " + esc(r.rejectReason) : ""}</div></div>
          ${admin && r.status === "pending" ? `<div class="row" style="gap:6px;flex:0 0 auto"><button class="btn btn-primary btn-sm" data-recv="${esc(r.id)}">✓ ${L("রিসিভ", "Receive")}</button><button class="btn btn-ghost btn-sm" data-rej="${esc(r.id)}">${L("বাতিল", "Reject")}</button></div>` : ""}</div>`).join("")}</div>
          <div class="notice notice-blue small mt">ℹ ${L("SR পণ্য ফেরত তুললে তা এখানে “রিসিভের অপেক্ষায়” থাকে। Super Admin রিসিভ করলে তবেই কাস্টমারের বকেয়া কমে (ক্রেডিট নোট হিসেবে লেজারে ওঠে)।", "When an SR files a return it stays “awaiting receipt” here. The customer's balance drops only after the Super Admin receives it (posted to the ledger as a credit note).")}</div>`
          : empty(L("কোনো পণ্য ফেরত নেই", "No returns"), "📦");
        $$("[data-recv]", box).forEach((b) => (b.onclick = () => withBusy(b, async () => { try { await receiveReturn(b.dataset.recv); toast(L("ফেরত রিসিভ হয়েছে — বকেয়া কমেছে", "Return received — balance reduced")); loadTab(); } catch (er) { toast(errMsg(er), "err"); } })));
        $$("[data-rej]", box).forEach((b) => (b.onclick = async () => { const reason = await confirmBox(L("এই ফেরত বাতিল করবেন?", "Reject this return?"), { danger: true, input: L("কারণ", "Reason") }); if (reason === false) return; try { await rejectReturn(b.dataset.rej, reason); toast(L("ফেরত বাতিল হয়েছে", "Return rejected")); loadTab(); } catch (er) { toast(errMsg(er), "err"); } }));
      } else if (tab === "visits") {
        const s = await getDocs(query(collection(db, "visits"), where("customerId", "==", id), ...mine, orderBy("at", "desc"), limit(50)));
        box.innerHTML = s.empty ? empty(L("কোনো ভিজিট রেকর্ড নেই", "No visits recorded"), "📍") : `<div class="list">${s.docs.map((d) => { const x = d.data(); return `<div class="li"><div class="li-main"><div class="li-t">${esc(x.srName || "")}</div><div class="li-s">${fmtDate(x.at, true)} · ±${num(x.acc || 0)}m${x.distance != null ? ` · ${L("দোকান থেকে", "from shop")} ${num(x.distance)}m` : ""}${x.note ? " · " + esc(x.note) : ""}</div></div><a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="https://maps.google.com/?q=${x.lat},${x.lng}">${L("ম্যাপ", "Map")}</a></div>`; }).join("")}</div>`;
      }
    } catch (e) { box.innerHTML = `<div class="notice notice-red small">${esc(errMsg(e))}</div>`; }
  }

  async function checkIn(btn) {
    if (!navigator.geolocation) return toast(L("GPS নেই", "No GPS"), "err");
    await withBusy(btn, async () => {
      try {
        const pos = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }));
        const lat = pos.coords.latitude, lng = pos.coords.longitude;
        let distance = null;
        if (c.lat) { const R = 6371000, toR = (x) => x * Math.PI / 180; const dLat = toR(lat - c.lat), dLng = toR(lng - c.lng); const a = Math.sin(dLat / 2) ** 2 + Math.cos(toR(c.lat)) * Math.cos(toR(lat)) * Math.sin(dLng / 2) ** 2; distance = Math.round(2 * R * Math.asin(Math.sqrt(a))); }
        await addDoc(collection(db, "visits"), { customerId: id, customerName: c.shopName, srId: store.user.uid, srName: store.profile.name, lat, lng, acc: Math.round(pos.coords.accuracy), distance, at: serverTimestamp() });
        if (!c.lat) await updateDoc(doc(db, "customers", id), { lat, lng });
        toast(distance != null && distance > 300 ? L(`চেক-ইন হয়েছে, তবে দোকান থেকে ${distance} মিটার দূরে`, `Checked in, ${distance} m from shop`) : L("চেক-ইন সম্পন্ন ✓", "Checked in ✓"), distance > 300 ? "warn" : "ok");
        if (tab === "visits") loadTab();
      } catch (e) { toast(e.code === 1 ? L("লোকেশনের অনুমতি দিন", "Allow location access") : errMsg(e), "err"); }
    });
  }

  function editModal() {
    const m = openModal({
      title: L("কাস্টমার সম্পাদনা", "Edit customer"),
      body: `
        ${admin ? `<div class="field"><label>${L("দোকানের নাম", "Shop name")}</label><input class="input" id="e-shop" value="${esc(c.shopName)}"></div>` : ""}
        <div class="grid g2">
          <div class="field"><label>${L("মালিকের নাম", "Owner")}</label><input class="input" id="e-owner" value="${esc(c.ownerName || "")}"></div>
          <div class="field"><label>WhatsApp</label><input class="input" id="e-wa" type="tel" value="${esc(c.whatsapp || "")}" placeholder="${L("খালি = মোবাইল নম্বর", "empty = mobile")}"></div>
        </div>
        <div class="field"><label>${L("ঠিকানা", "Address")}</label><input class="input" id="e-addr" value="${esc(c.address || "")}"></div>
        <div class="field"><label>${L("নোট", "Notes")}</label><input class="input" id="e-notes" value="${esc(c.notes || "")}"></div>
        ${admin ? `<div class="grid g2">
          <div class="field"><label>${L("ধরন", "Type")}</label><select class="input" id="e-type">${["retailer", "dealer", "walkin"].map((t) => opt(t, typeLabel(t), c.type === t)).join("")}</select></div>
          <div class="field"><label>${L("বাকির সীমা", "Credit limit")}</label><input class="input" id="e-limit" type="number" value="${c.creditLimit || 0}"></div>
          <div class="field"><label>${L("অবস্থা", "Status")}</label><select class="input" id="e-status">${opt("active", L("সক্রিয়", "Active"), c.status !== "inactive")}${opt("inactive", L("নিষ্ক্রিয়", "Inactive"), c.status === "inactive")}</select></div>
          <div class="field"><label>BIN (${L("VAT ইনভয়েসে", "for VAT invoice")})</label><input class="input" id="e-bin" value="${esc(c.bin || "")}"></div></div>
          <div class="hint">${L("মোবাইল নম্বর বদলাতে নতুন কাস্টমার তৈরি করুন অথবা অডিটের কারণে এখানে বদল বন্ধ রাখা হয়েছে।", "Mobile is the unique key and cannot be changed here.")}</div>` : ""}`,
      footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="e-ok">${L("সংরক্ষণ", "Save")}</button>`,
    });
    $("#e-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
      const waRaw = $("#e-wa", m.el).value.trim();
      const wa = waRaw ? normalizeBDMobile(waRaw) : null;
      if (waRaw && !wa) return toast(L("WhatsApp নম্বর সঠিক নয়", "Invalid WhatsApp number"), "err");
      const upd = { ownerName: $("#e-owner", m.el).value.trim(), whatsapp: wa, address: $("#e-addr", m.el).value.trim(), notes: $("#e-notes", m.el).value.trim() };
      if (admin) Object.assign(upd, { shopName: $("#e-shop", m.el).value.trim() || c.shopName, type: $("#e-type", m.el).value, creditLimit: Number($("#e-limit", m.el).value) || 0, status: $("#e-status", m.el).value, bin: $("#e-bin", m.el).value.trim() });
      try { await updateDoc(doc(db, "customers", id), upd); audit("customer.edit", id, upd); toast(L("সংরক্ষিত", "Saved")); m.close(); } catch (er) { toast(errMsg(er), "err"); }
    });
  }

  function adjModal() {
    const m = openModal({
      title: L("ব্যালান্স সমন্বয়", "Balance adjustment"), size: "sm",
      body: `<p class="small muted">${L("ইনভয়েস কখনো মোছা হয় না — ফেরত, ছাড় বা ভুল সংশোধন এখানে নোট হিসেবে লেজারে ওঠে।", "Invoices are never deleted — returns, discounts and corrections are posted as notes.")}</p>
        <div class="seg"><button class="on" data-k="credit">${L("ক্রেডিট নোট (বকেয়া কমবে)", "Credit note (−)")}</button><button data-k="debit">${L("ডেবিট নোট (বকেয়া বাড়বে)", "Debit note (+)")}</button></div>
        <div class="field"><label class="req">${L("টাকা", "Amount")}</label><input class="input" id="a-amt" type="number" min="0" step="0.01"></div>
        <div class="field"><label class="req">${L("কারণ", "Reason")}</label><input class="input" id="a-note" placeholder="${L("যেমন: মাল ফেরত — ইনভয়েস BE-2026-00012", "e.g. goods returned")}"></div>`,
      footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="a-ok">${L("লেজারে তুলুন", "Post")}</button>`,
    });
    let kind = "credit";
    $$("[data-k]", m.el).forEach((b) => (b.onclick = () => { kind = b.dataset.k; $$("[data-k]", m.el).forEach((x) => x.classList.toggle("on", x === b)); }));
    $("#a-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
      const amt = Number($("#a-amt", m.el).value), note = $("#a-note", m.el).value.trim();
      if (!(amt > 0) || !note) return toast(L("টাকা ও কারণ দিন", "Amount and reason required"), "err");
      try { await adjustCustomer(id, amt, kind, note); toast(L("লেজারে উঠেছে", "Posted")); m.close(); loadTab(); } catch (er) { toast(errMsg(er), "err"); }
    });
  }

  function returnModal() {
    const m = openModal({
      title: `📦 ${L("পণ্য ফেরত", "Product return")} — ${esc(c.shopName)}`, size: "sm",
      body: `<p class="small muted">${admin
        ? L("ফেরতের পরিমাণ ও কারণ দিন। রিসিভ করলে কাস্টমারের বকেয়া কমবে।", "Enter the return amount and reason. On receipt the customer's balance drops.")
        : L("ফেরতের পরিমাণ ও কারণ দিন। এটি অফিসে “রিসিভের অপেক্ষায়” যাবে — Super Admin রিসিভ করলে তবেই বকেয়া কমবে।", "Enter the return amount and reason. It goes to the office as “awaiting receipt” — the balance drops only after the Super Admin receives it.")}</p>
        <div class="field"><label class="req">${L("ফেরতের মূল্য (৳)", "Return value (৳)")}</label><input class="input" id="r-amt" type="number" min="1" step="0.01" inputmode="decimal"></div>
        <div class="field"><label class="req">${L("কারণ / কোন পণ্য", "Reason / which products")}</label><input class="input" id="r-note" placeholder="${L("যেমন: ৫টি পাইপ ত্রুটিপূর্ণ — ইনভয়েস BE-2026-00012", "e.g. 5 pipes defective — invoice BE-2026-00012")}"></div>`,
      footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="r-ok">${admin ? L("ফেরত রিসিভ করুন", "Receive return") : L("ফেরত পাঠান", "Submit return")}</button>`,
    });
    $("#r-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
      const amount = Number($("#r-amt", m.el).value), note = $("#r-note", m.el).value.trim();
      if (!(amount > 0) || !note) return toast(L("পরিমাণ ও কারণ দিন", "Amount and reason required"), "err");
      try {
        const rid = await createReturn({ customerId: id, customerName: c.shopName, srId: admin ? (c.assignedSrId || null) : store.user.uid, srName: c.assignedSrName || store.profile.name, amount, note });
        if (admin) { await receiveReturn(rid); toast(L("ফেরত রিসিভ হয়েছে — বকেয়া কমেছে", "Return received — balance reduced")); }
        else toast(L("ফেরত অফিসে পাঠানো হয়েছে — রিসিভের অপেক্ষায়", "Return sent to office — awaiting receipt"));
        m.close(); tab = "returns"; $$("[data-t]", el).forEach((x) => x.classList.toggle("on", x.dataset.t === "returns")); loadTab();
      } catch (er) { toast(errMsg(er), "err"); }
    });
  }

  async function transferModal() {
    const srs = await getActiveSRs(); const areas = await getAreas();
    const m = openModal({
      title: L("কাস্টমার অন্য SR-কে দিন", "Transfer to another SR"), size: "sm",
      body: `<div class="field"><label>${L("নতুন SR", "New SR")}</label><select class="input" id="t-sr">${srs.map((s) => opt(s.id, s.name, s.id === c.assignedSrId)).join("")}</select></div>
        <div class="field"><label>${L("এলাকা", "Area")}</label><select class="input" id="t-area">${areas.map((a) => opt(a.id, a.name, a.id === c.areaId)).join("")}</select></div>
        <div class="hint">${L("আগের বিক্রি ও কালেকশনের কৃতিত্ব আগের SR-এর কাছেই থাকবে।", "Past sales stay credited to the previous SR.")}</div>`,
      footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="t-ok">${L("বদল করুন", "Transfer")}</button>`,
    });
    $("#t-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
      const s = $("#t-sr", m.el), a = $("#t-area", m.el);
      try {
        const b = writeBatch(db);
        b.update(doc(db, "customers", id), { assignedSrId: s.value, assignedSrName: s.options[s.selectedIndex].text, areaId: a.value, areaName: a.options[a.selectedIndex].text });
        b.update(doc(db, "customer_phones", c.mobile), { srId: s.value, srName: s.options[s.selectedIndex].text });
        await b.commit();
        audit("customer.transfer", id, { from: c.assignedSrId, to: s.value });
        toast(L("SR বদল হয়েছে", "Transferred")); m.close();
      } catch (er) { toast(errMsg(er), "err"); }
    });
  }
  return unsub;
}
