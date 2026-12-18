import { db, doc, onSnapshot, updateDoc, serverTimestamp, collection, query, where, getDocs, limit, Timestamp } from "../firebase.js";
import { store } from "../store.js";
import { L, esc, $, $$, fmtDate, statusBadge, money, num, qtyFmt, toast, errMsg, openModal, confirmBox, startOfMonth, isoDay, normalizeBDMobile } from "../utils.js";
import { pageHead, kv, avatar, stat, withBusy, opt, empty, skeleton } from "../ui.js";
import { getAreas, audit, notify, srAccount, recordSalary, getSalaries, getSessions, commissionFor } from "../data.js";

export default function render({ el, params, setTitle, go }) {
  setTitle(L("SR প্রোফাইল", "SR profile"));
  const id = params.id;
  let u = null, tab = "overview";
  const unsub = onSnapshot(doc(db, "users", id), (s) => { u = s.exists() ? { id: s.id, ...s.data() } : null; paint(); });

  async function loadStats() {
    const box = $("#sr-stats", el); if (!box) return;
    try {
      // শুধু srId equality দিয়ে আনি (auto single-field index; composite লাগে না) — তারপর চলতি মাস client-side
      const m0 = startOfMonth();
      const toDate = (ts) => ts ? (ts.toDate ? ts.toDate() : new Date((ts.seconds || 0) * 1000)) : null;
      const [invS, payS, custS] = await Promise.all([
        getDocs(query(collection(db, "invoices"), where("srId", "==", id), limit(4000))),
        getDocs(query(collection(db, "payments"), where("srId", "==", id), limit(5000))),
        getDocs(query(collection(db, "customers"), where("assignedSrId", "==", id), limit(4000))),
      ]);
      const sales = invS.docs.reduce((a, d) => { const x = d.data(), c = toDate(x.createdAt); return c && c >= m0 ? a + (x.total || 0) : a; }, 0);
      const coll = payS.docs.reduce((a, d) => { const x = d.data(), v = toDate(x.verifiedAt); return x.status === "verified" && v && v >= m0 ? a + (x.amount || 0) : a; }, 0);
      const comm = commissionFor(u, sales, coll);
      box.innerHTML = `<div class="grid g4 keep2">
        ${stat(L("এই মাসে বিক্রি", "Sales this month"), money(sales), "", "🧾", "blue")}
        ${stat(L("এই মাসে যাচাইকৃত কালেকশন", "Verified collection"), money(coll), "", "💳", "green")}
        ${stat(L("হাতে নগদ", "Cash in hand"), money(u.cashInHand || 0), L("কোম্পানিতে জমা বাকি", "Not yet deposited"), "💰", "amber")}
        ${stat(L("আনুমানিক কমিশন", "Est. commission"), money(comm), `${num(u.commissionRate || 0)}% · ${num(custS.size)} ${L("কাস্টমার", "customers")}`, "★", "green")}
      </div>`;
    } catch (e) { box.innerHTML = `<div class="notice notice-amber small">${esc(errMsg(e))}</div>`; }
  }

  async function loadDevices(box) {
    const d = $("#sr-dev", box); if (!d) return;
    try {
      const ds = await getSessions(id);
      d.innerHTML = ds.length
        ? `<div class="small muted mb">${ds.length} ${L("টি ডিভাইসে লগইন আছে", "device(s) signed in")}</div><div class="list">${ds.map((s) => `<div class="li"><div class="li-main"><div class="li-t">${esc(s.label || s.platform || "Device")}${s.net ? ` <span class="pill">${esc(s.net)}</span>` : ""}</div><div class="li-s">${L("সর্বশেষ সক্রিয়", "Last active")}: ${fmtDate(s.lastSeen, true)}</div><div class="tiny muted" style="word-break:break-all">${L("ডিভাইস আইডি", "Device ID")}: <code>${esc(s.id)}</code></div></div></div>`).join("")}</div>`
        : L("এখনও কোনো ডিভাইস রেকর্ড নেই।", "No device records yet.");
    } catch (e) { d.innerHTML = `<div class="small muted">${esc(errMsg(e))}</div>`; }
  }

  function paint() {
    if (!u) { el.innerHTML = `<div class="card">${L("পাওয়া যায়নি", "Not found")}</div>`; return; }
    const st = u.status;
    const actions = [];
    if (st === "pending" || st === "needs_info") {
      actions.push(`<button class="btn btn-primary" id="a-approve">✓ ${L("অনুমোদন", "Approve")}</button>`,
        `<button class="btn btn-ghost" id="a-info">${L("আরও তথ্য চান", "Request info")}</button>`,
        `<button class="btn btn-danger" id="a-reject">${L("বাতিল", "Reject")}</button>`);
    } else if (st === "active") {
      actions.push(`<button class="btn btn-primary" id="a-assign">${L("এলাকা / বেতন / কমিশন", "Territory / pay")}</button>`,
        `<button class="btn btn-danger" id="a-suspend">${L("স্থগিত করুন", "Suspend")}</button>`);
    } else if (st === "suspended") actions.push(`<button class="btn btn-primary" id="a-reactivate">${L("আবার সক্রিয় করুন", "Reactivate")}</button>`);
    else if (st === "rejected") actions.push(`<button class="btn btn-ghost" id="a-reopen">${L("আবার বিবেচনা", "Reconsider")}</button>`);
    else if (st === "deleted") actions.push(`<button class="btn btn-primary" id="a-restore">♻ ${L("অ্যাকাউন্ট পুনরুদ্ধার", "Restore account")}</button>`);
    if (st !== "deleted") actions.push(`<button class="btn btn-ghost" id="a-edit">✎ ${L("তথ্য সংশোধন", "Edit info")}</button>`);
    if (st !== "deleted") actions.push(`<button class="btn btn-danger" id="a-delete">🗑 ${L("অ্যাকাউন্ট ডিলিট", "Delete account")}</button>`);

    const showAcct = st === "active" || st === "deleted";
    const tabs = showAcct
      ? [["overview", L("সারসংক্ষেপ", "Overview")], ["goods", L("মাল ও হিসাব", "Goods & account")], ["customers", L("কাস্টমার", "Customers")]]
      : [["overview", L("সারসংক্ষেপ", "Overview")]];

    el.innerHTML = pageHead(esc(u.name), `<a href="#/srs">← ${L("সব SR", "All SRs")}</a>`, "") + `
      <div class="grid" style="grid-template-columns:minmax(0,320px) minmax(0,1fr)" id="sr-grid">
        <div class="card center">
          ${avatar(u, "lg")}
          <h2 style="margin-top:10px">${esc(u.name)}</h2>
          <div>${statusBadge(st)}</div>
          ${u.statusNote ? `<div class="notice notice-amber small mt">${esc(u.statusNote)}</div>` : ""}
          <div class="row mt" style="justify-content:center">
            ${u.phone ? `<a class="btn btn-ghost btn-sm" href="tel:${esc(u.phone)}">📞 ${L("কল", "Call")}</a><a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="https://wa.me/88${esc(u.phone)}">WhatsApp</a>` : ""}
          </div>
          <div class="divider"></div>
          <div class="grid" style="gap:8px">${actions.join("")}</div>
        </div>
        <div class="grid" style="align-content:start">
          ${tabs.length > 1 ? `<div class="tabs" id="sr-tabs">${tabs.map(([k, t]) => `<button class="tab ${tab === k ? "on" : ""}" data-tb="${k}">${t}</button>`).join("")}</div>` : ""}
          <div id="sr-tab"></div>
        </div>
      </div>`;
    if (window.innerWidth < 860) $("#sr-grid", el).style.gridTemplateColumns = "1fr";
    $$("[data-tb]", el).forEach((b) => (b.onclick = () => { tab = b.dataset.tb; paint(); }));
    bind();
    paintTab();
  }

  function paintTab() {
    const box = $("#sr-tab", el); if (!box) return;
    const acct = u.status === "active" || u.status === "deleted";
    if (tab === "overview" || (u.status !== "active" && u.status !== "deleted")) {
      box.innerHTML = `
        ${u.status === "deleted" ? `<div class="notice notice-red mb">🗑 ${L("এই অ্যাকাউন্টটি ডিলিট করা হয়েছে", "This account was deleted")}${u.deletedAt ? ` · ${fmtDate(u.deletedAt, true)}` : ""}${u.deletedByName ? ` · ${esc(u.deletedByName)}` : ""}। ${L("ডেটা সংরক্ষিত আছে; চাইলে পুনরুদ্ধার করা যাবে।", "Data is kept; you can restore it.")}</div>` : ""}
        ${acct ? `<div id="sr-stats" class="mb"></div>` : ""}
        <div class="card mb"><div class="card-head"><h3>${L("ব্যক্তিগত তথ্য", "Personal")}</h3></div>${kv([
          [L("মোবাইল", "Mobile"), esc(u.phone)], [L("ইমেইল", "Email"), esc(u.email)], [L("পিতার নাম", "Father"), esc(u.fatherName)],
          [L("জন্ম তারিখ", "DOB"), esc(u.dob)], ["NID", esc(u.nid)], [L("বর্তমান ঠিকানা", "Present address"), esc(u.presentAddress)],
          [L("স্থায়ী ঠিকানা", "Permanent address"), esc(u.permanentAddress)], [L("অভিজ্ঞতা", "Experience"), esc(u.experience)],
          [L("জরুরি যোগাযোগ", "Emergency"), esc([u.emergencyName, u.emergencyPhone].filter(Boolean).join(" · "))],
          [L("আবেদনের তারিখ", "Applied"), fmtDate(u.createdAt, true)],
        ])}</div>
        <div class="card"><div class="card-head"><h3>${L("কাজ ও পারিশ্রমিক", "Work & pay")}</h3></div>${kv([
          [L("পছন্দের এলাকা", "Preferred areas"), esc((u.prefAreas || []).join(", "))],
          [L("নির্ধারিত এলাকা", "Assigned areas"), esc((u.areaNames || []).join(", ")) || "—"],
          [L("বেতনের ধরন", "Salary type"), { fixed: L("নির্দিষ্ট বেতন", "Fixed"), commission: L("শুধু কমিশন", "Commission only"), both: L("বেতন + কমিশন", "Salary + commission") }[u.salaryType] || "—"],
          [L("মাসিক বেতন", "Monthly salary"), u.salary ? money(u.salary) : "—"],
          [L("কমিশন", "Commission"), u.commissionRate ? `${num(u.commissionRate)}% ${u.commissionBasis === "sales" ? L("বিক্রির উপর", "of sales") : u.commissionBasis === "both" ? L("বিক্রি ও কালেকশন দুটোতেই", "of sales & collections") : L("যাচাইকৃত কালেকশনের উপর", "of verified collections")}` : "—"],
          [L("মাসিক টার্গেট", "Monthly target"), u.target ? money(u.target) : "—"],
          [L("অনুমোদন", "Approved"), u.approvedAt ? `${fmtDate(u.approvedAt)} · ${esc(u.approvedByName || "")}` : "—"],
          [L("শেষ লোকেশন", "Last location"), u.lastLocation ? `<a target="_blank" rel="noopener" href="https://maps.google.com/?q=${u.lastLocation.lat},${u.lastLocation.lng}">${L("ম্যাপে দেখুন", "View on map")}</a> · ${fmtDate(u.lastLocation.at, true)}` : "—"],
        ])}</div>
        ${acct ? `<div class="card mt"><div class="card-head"><h3>${L("ডিভাইস ও লগইন", "Devices & logins")}</h3></div><div id="sr-dev" class="small muted">…</div></div>` : ""}`;
      if (acct) { loadStats(); loadDevices(box); }
    } else if (tab === "goods") {
      box.innerHTML = skeleton(4);
      loadGoods(box);
    } else if (tab === "customers") {
      box.innerHTML = skeleton(4);
      loadCustomers(box);
    }
  }

  async function loadGoods(box) {
    let a;
    try { a = await srAccount(id); }
    catch (e) { box.innerHTML = `<div class="notice notice-red">${esc(errMsg(e))}</div>`; return; }
    const owedToCompany = u.cashInHand || 0; // আদায় করা কিন্তু কোম্পানিতে জমা দেয়নি
    box.innerHTML = `
      <div class="card mb"><div class="card-head"><h3>${L("কোম্পানির সাথে হিসাব", "Account with company")}</h3></div>
        <div class="grid g3 keep2 mb">
          ${stat(L("আমার থেকে মাল নিয়েছে", "Goods taken (sales)"), money(a.goods), L("মোট ইনভয়েস", "total invoiced"), "📦", "blue")}
          ${stat(L("বাজার থেকে আদায়", "Collected from market"), money(a.collected), L("যাচাইকৃত কালেকশন", "verified"), "💳", "green")}
          ${stat(L("কোম্পানিতে জমা দিয়েছে", "Deposited to company"), money(a.deposited), "", "🏦", "green")}
          ${stat(L("হাতে নগদ (জমা দিতে বাকি)", "Cash in hand (to deposit)"), money(owedToCompany), L("কোম্পানিকে এখনই দিতে হবে", "owed to company now"), "💰", "amber")}
          ${stat(L("বাজারে বকেয়া (দোকানে আটকে)", "Market outstanding"), money(a.marketDue), L("দোকান থেকে আদায় বাকি", "yet to collect from shops"), "🏪", "amber")}
        </div>
        <div class="notice notice-blue small">ℹ ${L(
          `মাল ৳${num(money(a.goods, false))} = বাজার থেকে আদায় ৳${num(money(a.collected, false))} + বাজারে বকেয়া ৳${num(money(a.marketDue, false))}। এই SR কোম্পানিতে জমা দিয়েছে ৳${num(money(a.deposited, false))}; তার হাতে এখন নগদ ৳${num(money(owedToCompany, false))} (কোম্পানিতে জমা দিতে বাকি)।`,
          `Goods ৳${num(money(a.goods, false))} = collected ৳${num(money(a.collected, false))} + market due ৳${num(money(a.marketDue, false))}. This SR has deposited ৳${num(money(a.deposited, false))} to the company; ৳${num(money(owedToCompany, false))} cash is still in hand (to deposit).`)}</div>
      </div>

      <div class="card mb"><div class="card-head"><h3>${L("বেতন / পারিশ্রমিক", "Salary / pay")}</h3>
        <button class="btn btn-primary btn-sm" id="pay-sal">＋ ${L("বেতন পরিশোধ", "Pay salary")}</button></div>
        <div id="sal-list" class="small muted">…</div></div>

      <div class="card mb"><div class="card-head"><h3>${L("কোন মাল কত নিয়েছে", "Products taken")}</h3><span class="pill">${num(a.products.length)} ${L("পণ্য", "items")}</span></div>
        ${a.products.length ? `<div class="list">${a.products.map((p) => `<div class="li"><div class="li-main"><div class="li-t">${esc(p.name)} ${p.size ? `<span class="pill">${esc(p.size)}</span>` : ""}</div><div class="li-s">${qtyFmt(p.qty)} ${esc(p.unit || "")}</div></div><b>${money(p.value)}</b></div>`).join("")}</div>` : empty(L("এখনও কোনো মাল যায়নি", "No goods dispatched yet"), "📦")}</div>

      <div class="card"><div class="card-head"><h3>${L("ইনভয়েস অনুযায়ী মাল", "Invoices & items")}</h3><span class="pill">${num(a.invoices.length)}</span></div>
        ${a.invoices.length ? `<div class="list">${a.invoices.map((inv) => `
          <details class="inv-row"><summary class="li" style="cursor:pointer"><div class="li-main"><div class="li-t">${esc(inv.no)} · ${esc(inv.customer?.shopName || "")}</div><div class="li-s">${fmtDate(inv.createdAt, true)} · ${num((inv.items || []).length)} ${L("আইটেম", "items")}</div></div><b>${money(inv.total)}</b></summary>
          <div class="list" style="padding:6px 12px 10px">${(inv.items || []).map((it) => `<div class="li"><div class="li-main"><div class="li-t">${esc(it.name)} ${esc(it.size || "")}</div><div class="li-s">${qtyFmt(it.qty)} ${esc(it.unit || "")} × ${money(it.price)}</div></div><span>${money((it.qty || 0) * (it.price || 0))}</span></div>`).join("")}</div></details>`).join("")}</div>` : empty(L("কোনো ইনভয়েস নেই", "No invoices"), "📄")}</div>`;

    $("#pay-sal", box).onclick = () => salaryModal();
    loadSalaries(box);
  }

  async function loadSalaries(box) {
    const list = $("#sal-list", box); if (!list) return;
    try {
      const sals = await getSalaries(id);
      const total = sals.reduce((s, x) => s + (x.amount || 0), 0);
      list.innerHTML = sals.length
        ? `<div class="small muted mb">${L("মোট পরিশোধ", "Total paid")}: <b>${money(total)}</b></div><div class="list">${sals.map((x) => `<div class="li"><div class="li-main"><div class="li-t">${money(x.amount)}${x.forMonth ? ` · ${esc(x.forMonth)}` : ""}</div><div class="li-s">${fmtDate(x.at, true)} · ${esc(x.method || "")}${x.note ? " · " + esc(x.note) : ""} · ${esc(x.byName || "")}</div></div></div>`).join("")}</div>`
        : L("এখনও কোনো বেতন পরিশোধ হয়নি।", "No salary paid yet.");
    } catch (e) {
      // salaries কালেকশনের rules/ইনডেক্স না থাকলে এখানে আসবে
      list.innerHTML = `<div class="notice notice-amber small">${L("বেতনের রেকর্ড দেখাতে Firestore rules ও ইনডেক্স দরকার (নিচে নির্দেশনা)।", "Salary records need a Firestore rule and index (see notes).")} <br><span class="tiny">${esc(errMsg(e))}</span></div>`;
    }
  }

  function salaryModal() {
    const m = openModal({
      title: `${L("বেতন / পারিশ্রমিক পরিশোধ", "Pay salary")} — ${esc(u.name)}`, size: "sm",
      body: `<p class="small muted">${L("নির্ধারিত মাসিক বেতন", "Set monthly salary")}: <b>${u.salary ? money(u.salary) : L("নেই", "none")}</b></p>
        <div class="field"><label class="req">${L("টাকা", "Amount")}</label><input class="input" id="s-amt" type="number" min="1" step="0.01" value="${u.salary || ""}"></div>
        <div class="field"><label>${L("কোন মাসের", "For month")}</label><input class="input" id="s-mon" type="month" value="${isoDay().slice(0, 7)}"></div>
        <div class="field"><label>${L("কীভাবে", "Method")}</label><select class="input" id="s-m">${opt("cash", L("নগদ", "Cash"))}${opt("bank", L("ব্যাংক", "Bank"))}${opt("bkash", "bKash")}${opt("nagad", "Nagad")}</select></div>
        <div class="field"><label>${L("নোট", "Note")}</label><input class="input" id="s-n"></div>`,
      footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="s-ok">${L("পরিশোধ নিশ্চিত", "Confirm payment")}</button>`,
    });
    $("#s-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
      const amount = Number($("#s-amt", m.el).value);
      if (!amount || amount <= 0) return toast(L("টাকার পরিমাণ দিন", "Enter amount"), "err");
      try {
        await recordSalary({ srId: id, srName: u.name, amount, forMonth: $("#s-mon", m.el).value, method: $("#s-m", m.el).value, note: $("#s-n", m.el).value.trim() });
        toast(L("বেতন পরিশোধ রেকর্ড হয়েছে", "Salary recorded")); m.close();
        const box = $("#sr-tab", el); if (box) loadSalaries(box);
      } catch (er) { toast(errMsg(er), "err"); }
    });
  }

  async function loadCustomers(box) {
    let a;
    try { a = await srAccount(id); }
    catch (e) { box.innerHTML = `<div class="notice notice-red">${esc(errMsg(e))}</div>`; return; }
    const cs = a.customers;
    box.innerHTML = `
      <div class="card"><div class="card-head"><h3>${L("এই SR-এর কাস্টমার", "This SR's customers")}</h3>
        <span class="pill">${num(cs.length)} ${L("দোকান", "shops")} · ${L("বকেয়া", "due")} ${money(a.marketDue)}</span></div>
        <div class="notice notice-blue small mb">ℹ ${L("Super Admin হিসেবে আপনি দেখতে পারছেন। বিস্তারিত ও লেজার দেখতে দোকানে ট্যাপ করুন।", "You can view these as Super Admin. Tap a shop for full ledger.")}</div>
        ${cs.length ? `<div class="list">${cs.map((c) => `<a class="li click" href="#/customers/${esc(c.id)}">
          <span class="avatar" style="background:var(--blue-50);color:var(--blue)">🏪</span>
          <div class="li-main"><div class="li-t">${esc(c.shopName)}</div><div class="li-s">${esc(c.ownerName || "")} · ${esc(c.mobile || "")} · ${esc(c.areaName || "")}</div></div>
          <div class="right"><b style="color:${(c.balance || 0) > 0 ? "var(--amber)" : "var(--green)"}">${money(c.balance || 0)}</b><div class="tiny muted">${L("বকেয়া", "due")}</div></div></a>`).join("")}</div>` : empty(L("এই SR-এর কোনো কাস্টমার নেই", "No customers under this SR"), "🏪")}</div>`;
  }

  async function setStatus(status, note, extra = {}) {
    await updateDoc(doc(db, "users", id), { status, statusNote: note || "", statusChangedAt: serverTimestamp(), statusChangedBy: store.user.uid, ...extra });
    await audit("sr.status", id, { status, note });
  }

  async function assignModal(isApprove) {
    const areas = await getAreas(true);
    const sel = new Set(u.areaIds || []);
    const m = openModal({
      title: isApprove ? L("SR অনুমোদন", "Approve SR") : L("এলাকা, বেতন ও কমিশন", "Territory & pay"), size: "md",
      body: `
        <div class="field"><label class="req">${L("কাজের এলাকা", "Working areas")}</label>
          ${areas.length ? `<div class="row">${areas.filter((a) => a.active !== false).map((a) => `<label class="check pill" style="padding:6px 10px"><input type="checkbox" value="${a.id}" data-n="${esc(a.name)}" ${sel.has(a.id) ? "checked" : ""}> ${esc(a.name)}</label>`).join("")}</div>`
            : `<div class="notice notice-amber">${L("আগে <a href='#/areas'>এলাকা</a> তৈরি করুন", "Create <a href='#/areas'>areas</a> first")}</div>`}
          <div class="hint">${L("SR-এর পছন্দ: ", "SR preference: ")}${esc((u.prefAreas || []).join(", ") || "—")}</div></div>
        <div class="grid g2">
          <div class="field"><label>${L("বেতনের ধরন", "Salary type")}</label><select class="input" id="m-st">
            ${opt("both", L("বেতন + কমিশন", "Salary + commission"), u.salaryType === "both" || !u.salaryType)}${opt("fixed", L("নির্দিষ্ট বেতন", "Fixed salary"), u.salaryType === "fixed")}${opt("commission", L("শুধু কমিশন", "Commission only"), u.salaryType === "commission")}</select></div>
          <div class="field"><label>${L("মাসিক বেতন (৳)", "Monthly salary (৳)")}</label><input class="input" id="m-sal" type="number" min="0" value="${u.salary || 0}"></div>
          <div class="field"><label>${L("কমিশন %", "Commission %")}</label><input class="input" id="m-cr" type="number" min="0" max="100" step="0.1" value="${u.commissionRate ?? 1}"></div>
          <div class="field"><label>${L("কমিশনের ভিত্তি", "Commission basis")}</label><select class="input" id="m-cb">
            ${opt("both", L("বিক্রি ও কালেকশন দুটোতেই (প্রস্তাবিত)", "Sales & collections (recommended)"), u.commissionBasis === "both")}${opt("collection", L("শুধু যাচাইকৃত কালেকশন", "Verified collections only"), u.commissionBasis === "collection")}${opt("sales", L("শুধু বিক্রি", "Sales only"), u.commissionBasis === "sales")}</select></div>
          <div class="field"><label>${L("মাসিক বিক্রির টার্গেট (৳)", "Monthly sales target (৳)")}</label><input class="input" id="m-tg" type="number" min="0" value="${u.target || 0}"></div>
        </div>`,
      footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="m-ok">${isApprove ? L("অনুমোদন দিন", "Approve") : L("সংরক্ষণ", "Save")}</button>`,
    });
    $("#m-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
      const checked = $$("input[type=checkbox]:checked", m.el);
      if (!checked.length) return toast(L("কমপক্ষে একটি এলাকা দিন", "Select at least one area"), "err");
      const payload = {
        areaIds: checked.map((c) => c.value), areaNames: checked.map((c) => c.dataset.n),
        salaryType: $("#m-st", m.el).value, salary: Number($("#m-sal", m.el).value) || 0,
        commissionRate: Number($("#m-cr", m.el).value) || 0, commissionBasis: $("#m-cb", m.el).value, target: Number($("#m-tg", m.el).value) || 0,
      };
      try {
        if (isApprove) {
          await setStatus("active", "", { ...payload, approvedAt: serverTimestamp(), approvedBy: store.user.uid, approvedByName: store.profile.name, cashInHand: u.cashInHand || 0 });
          await notify(id, L("আপনার অ্যাকাউন্ট অনুমোদিত হয়েছে 🎉", "Your account is approved 🎉"), L("এলাকা: ", "Areas: ") + payload.areaNames.join(", "), "#/dashboard");
          toast(L("SR অনুমোদিত হয়েছে", "SR approved"));
        } else {
          await updateDoc(doc(db, "users", id), payload); await audit("sr.assign", id, payload);
          toast(L("সংরক্ষিত", "Saved"));
        }
        m.close();
      } catch (e) { toast(errMsg(e), "err"); }
    });
  }

  function editModal() {
    const fields = [["name", L("নাম", "Name")], ["phone", L("মোবাইল", "Mobile")], ["fatherName", L("পিতার নাম", "Father")], ["nid", "NID"], ["presentAddress", L("বর্তমান ঠিকানা", "Present address")], ["permanentAddress", L("স্থায়ী ঠিকানা", "Permanent address")], ["experience", L("অভিজ্ঞতা", "Experience")], ["emergencyName", L("জরুরি (নাম)", "Emergency name")], ["emergencyPhone", L("জরুরি (মোবাইল)", "Emergency phone")]];
    const m = openModal({
      title: L("তথ্য সংশোধন", "Edit info"),
      body: `<div class="grid g2">${fields.map(([k, t]) => `<div class="field"><label>${t}</label><input class="input" data-k="${k}" value="${esc(u[k] || "")}"></div>`).join("")}</div>`,
      footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="m-ok">${L("সংরক্ষণ", "Save")}</button>`,
    });
    $("#m-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
      const upd = {}; $$("[data-k]", m.el).forEach((i) => (upd[i.dataset.k] = i.value.trim()));
      if (upd.phone && !normalizeBDMobile(upd.phone)) return toast(L("মোবাইল সঠিক নয়", "Invalid mobile"), "err");
      if (upd.phone) upd.phone = normalizeBDMobile(upd.phone);
      try { await updateDoc(doc(db, "users", id), upd); await audit("sr.edit", id, upd); toast(L("সংরক্ষিত", "Saved")); m.close(); } catch (e) { toast(errMsg(e), "err"); }
    });
  }

  function bind() {
    const on = (sel, fn) => { const b = $(sel, el); if (b) b.onclick = fn; };
    on("#a-approve", () => assignModal(true));
    on("#a-assign", () => assignModal(false));
    on("#a-edit", editModal);
    on("#a-reject", async () => { const r = await confirmBox(L("আবেদন বাতিল করবেন?", "Reject this application?"), { danger: true, input: L("কারণ লিখুন", "Reason") }); if (r === false) return; try { await setStatus("rejected", r); toast(L("বাতিল করা হয়েছে", "Rejected")); } catch (e) { toast(errMsg(e), "err"); } });
    on("#a-info", async () => { const r = await confirmBox(L("SR-এর কাছে কী তথ্য চান?", "What information is needed?"), { input: L("যেমন: NID-এর ছবি দিন", "e.g. Provide NID") }); if (!r) return; try { await setStatus("needs_info", r); await notify(id, L("আরও তথ্য প্রয়োজন", "More info needed"), r, "#/pending"); toast(L("পাঠানো হয়েছে", "Sent")); } catch (e) { toast(errMsg(e), "err"); } });
    on("#a-suspend", async () => { const r = await confirmBox(L("এই SR-কে স্থগিত করলে সাথে সাথে সব কাজ বন্ধ হয়ে যাবে।", "Suspending blocks all access immediately."), { danger: true, okText: L("স্থগিত", "Suspend"), input: L("কারণ", "Reason") }); if (r === false) return; try { await setStatus("suspended", r, { onDuty: false }); toast(L("স্থগিত করা হয়েছে", "Suspended")); } catch (e) { toast(errMsg(e), "err"); } });
    on("#a-reactivate", async () => { if (!(await confirmBox(L("আবার সক্রিয় করবেন?", "Reactivate?")))) return; try { await setStatus("active", ""); await notify(id, L("অ্যাকাউন্ট আবার সক্রিয়", "Account reactivated"), "", "#/dashboard"); } catch (e) { toast(errMsg(e), "err"); } });
    on("#a-reopen", async () => { try { await setStatus("pending", ""); } catch (e) { toast(errMsg(e), "err"); } });
    on("#a-delete", async () => {
      const r = await confirmBox(L("এই SR অ্যাকাউন্টটি ডিলিট করবেন? সে আর লগইন করতে পারবে না। তার সব তথ্য “ডিলিটেড ইউজার”-এ সংরক্ষিত থাকবে, চাইলে পরে পুনরুদ্ধার করা যাবে।", "Delete this SR account? They can no longer log in. All their data is kept under “Deleted users” and can be restored later."), { danger: true, okText: L("ডিলিট", "Delete"), input: L("কারণ (ঐচ্ছিক)", "Reason (optional)") });
      if (r === false) return;
      try { await setStatus("deleted", r || "", { deletedAt: serverTimestamp(), deletedBy: store.user.uid, deletedByName: store.profile.name, onDuty: false }); toast(L("অ্যাকাউন্ট ডিলিট করা হয়েছে", "Account deleted")); location.hash = "#/srs?tab=deleted"; } catch (e) { toast(errMsg(e), "err"); }
    });
    on("#a-restore", async () => {
      if (!(await confirmBox(L("এই অ্যাকাউন্টটি পুনরুদ্ধার করে আবার সক্রিয় করবেন?", "Restore and reactivate this account?")))) return;
      try { await setStatus("active", "", { deletedAt: null, restoredAt: serverTimestamp(), restoredBy: store.user.uid }); await notify(id, L("আপনার অ্যাকাউন্ট আবার সক্রিয় করা হয়েছে", "Your account has been restored"), "", "#/dashboard"); toast(L("পুনরুদ্ধার হয়েছে", "Restored")); } catch (e) { toast(errMsg(e), "err"); }
    });
  }
  return unsub;
}
