import { db, collection, query, where, orderBy, limit, getDocs, getAggregateFromServer, getCountFromServer, sum, Timestamp } from "../firebase.js";
import { store, isAdmin, isCustomer } from "../store.js";
import { L, esc, $, $$, money, fmtDate, num, statusBadge, startOfDay, startOfMonth, loadScript, errMsg, getLang, toast, firstName, downloadFile, isoDay, round2 } from "../utils.js";
import { stat, empty, skeleton, avatar } from "../ui.js";
import { getActiveSRs, available, myCustomerAccount } from "../data.js";
import { rangeBar, wireRangeBar, rangeWheres } from "../range.js";

const TS = (d) => Timestamp.fromDate(d);
const sumQ = async (qy, field) => { const r = await getAggregateFromServer(qy, { t: sum(field) }); return r.data().t || 0; };
const cntQ = async (qy) => (await getCountFromServer(qy)).data().count;

export default async function render(ctx) {
  ctx.setTitle(L("ড্যাশবোর্ড", "Dashboard"));
  return isAdmin() ? adminDash(ctx) : isCustomer() ? customerDash(ctx) : srDash(ctx);
}

// ===================== কাস্টমার =====================
async function customerDash({ el }) {
  const p = store.profile;
  el.innerHTML = `
    <div class="page-head"><div><h1>${greet()}, ${esc(firstName(p.name))} 👋</h1><div class="muted small">${esc(store.settings.nameBn)}</div></div></div>
    <div id="cwrap">${skeleton(2)}</div>`;
  if (!p.customerId) { $("#cwrap", el).innerHTML = `<div class="card"><div class="notice notice-amber">${L("আপনার অ্যাকাউন্ট এখনো কোনো দোকানে যুক্ত হয়নি। অফিসে যোগাযোগ করুন।", "Your account isn't linked to a shop yet. Please contact the office.")}</div></div>`; return; }
  try {
    const a = await myCustomerAccount(p.customerId);
    const due = a.balance || 0;
    const recentInv = a.invoices.slice(0, 5), recentPay = a.payments.slice(0, 5);
    $("#cwrap", el).innerHTML = `
      <div class="card hero-due mb" style="background:linear-gradient(135deg,var(--brand),var(--brand-600));color:#fff">
        <div class="small" style="opacity:.85">${esc(a.shop?.shopName || "")}</div>
        <div style="font-size:.9rem;opacity:.85;margin-top:8px">${L("বর্তমান বকেয়া", "Current due")}</div>
        <div style="font-size:2rem;font-weight:800;margin-top:2px">${money(due)}</div>
        <div class="small" style="opacity:.85;margin-top:6px">${due > 0 ? L("অফিসকে পরিশোধ করুন ও পেমেন্ট জানান", "Please pay the office and report it") : L("কোনো বকেয়া নেই — ধন্যবাদ!", "No dues — thank you!")}</div>
      </div>
      <div class="grid g2 keep2 mb">
        <a class="btn btn-primary" href="#/my-order">＋ ${L("অর্ডার দিন", "Place order")}</a>
        <a class="btn btn-accent" href="#/my-pay">💳 ${L("পেমেন্ট জানান", "Report payment")}</a>
        <a class="btn btn-ghost" href="#/my-account">🧾 ${L("আমার ইনভয়েস", "My invoices")}</a>
        <a class="btn btn-ghost" href="#/my-ledger">📒 ${L("লেজার", "Ledger")}</a>
      </div>
      <div class="grid g2">
        <div class="card"><div class="card-head"><h3>${L("সাম্প্রতিক ইনভয়েস", "Recent invoices")}</h3><a href="#/my-account" class="small">${L("সব", "All")} →</a></div>
          ${recentInv.length ? `<div class="list">${recentInv.map((x) => `<a class="li click" href="#/invoices/${esc(x.no || x.id)}"><div class="li-main"><div class="li-t">${esc(x.no)}</div><div class="li-s">${fmtDate(x.createdAt)}</div></div><b>${money(x.total)}</b></a>`).join("")}</div>` : empty(L("এখনও কোনো ইনভয়েস নেই", "No invoices yet"), "📄")}</div>
        <div class="card"><div class="card-head"><h3>${L("সাম্প্রতিক পেমেন্ট", "Recent payments")}</h3></div>
          ${recentPay.length ? `<div class="list">${recentPay.map((x) => `<div class="li"><div class="li-main"><div class="li-t">${money(x.amount)} · ${esc(x.method || "")}</div><div class="li-s">${fmtDate(x.createdAt)} · ${statusBadge(x.status)}</div></div></div>`).join("")}</div>` : empty(L("এখনও কোনো পেমেন্ট নেই", "No payments yet"), "💳")}</div>
      </div>`;
  } catch (e) {
    console.error(e);
    $("#cwrap", el).innerHTML = `<div class="notice notice-red">⚠ ${esc(errMsg(e))}</div>`;
  }
}

function greet() {
  const h = new Date().getHours();
  return h < 12 ? L("শুভ সকাল", "Good morning") : h < 17 ? L("শুভ দুপুর", "Good afternoon") : L("শুভ সন্ধ্যা", "Good evening");
}

async function lineChart(canvas, labels, sets) {
  await loadScript("/vendor/chart.umd.js");
  const Chart = window.Chart;
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
  return new Chart(canvas, {
    type: "bar",
    data: { labels, datasets: sets.map((s, i) => ({ label: s.label, data: s.data, backgroundColor: i ? "#e0a12e" : "#0b6e4f", borderRadius: 5, maxBarThickness: 18 })) },
    options: {
      responsive: true, maintainAspectRatio: false, animation: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? false : { duration: 600 },
      plugins: { legend: { position: "bottom", labels: { boxWidth: 10, usePointStyle: true } }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${money(c.parsed.y)}` } } },
      scales: { x: { grid: { display: false } }, y: { beginAtZero: true, grid: { color: "#eef2f0" }, ticks: { callback: (v) => (v >= 100000 ? (v / 100000).toFixed(1) + (getLang() === "en" ? "L" : " লাখ") : v >= 1000 ? (v / 1000).toFixed(0) + "k" : v) } } },
    },
  });
}

// ===================== Super Admin =====================
async function adminDash({ el }) {
  const p = store.profile;
  el.innerHTML = `
    <div class="page-head"><div><h1>${greet()}, ${esc(firstName(p.name))} 👋</h1><div class="muted small">${fmtDate(new Date())} · ${esc(store.settings.nameBn)}</div></div>
      <div class="row"><a class="btn btn-primary" href="#/orders/new">＋ ${L("নতুন বিক্রি", "New sale")}</a></div></div>
    <div id="todo" class="mb"></div>
    ${rangeBar("month")}
    <div class="period-note muted small mb" id="pnote"></div>
    <div id="kpi">${skeleton(2)}</div>
    <div class="card mt" id="srcard">
      <div class="card-head"><h3>${L("প্রতি SR — বিক্রি ও কালেকশন", "Per-SR — sales & collection")}</h3>
        <button class="btn btn-ghost btn-sm" id="sr-csv">⬇ ${L("রিপোর্ট (CSV)", "Report (CSV)")}</button></div>
      <div id="srperf">${skeleton(3)}</div>
    </div>
    <div class="grid g2 mt">
      <div class="card"><div class="card-head"><h3>${L("সাম্প্রতিক ইনভয়েস", "Recent invoices")}</h3><a href="#/invoices" class="small">${L("সব", "All")} →</a></div><div id="rinv">${skeleton(3)}</div></div>
      <div class="card"><div class="card-head"><h3>${L("সাম্প্রতিক কালেকশন", "Recent collections")}</h3><a href="#/payments?s=verified" class="small">${L("সব", "All")} →</a></div><div id="rpay">${skeleton(3)}</div></div>
    </div>
    <div class="card mt"><div class="card-head"><h3>${L("গত ১৪ দিনের বিক্রি ও কালেকশন", "Sales & collections — last 14 days")}</h3></div><div class="chart-box"><canvas id="ch"></canvas></div></div>
    <div class="card mt"><div class="card-head"><h3>${L("এলাকাভিত্তিক রিপোর্ট", "Territory report")}</h3><button class="btn btn-ghost btn-sm" id="terr-btn">${L("লোড করুন", "Load")}</button></div><div id="terr" class="small muted">${L("এলাকা অনুযায়ী কাস্টমার, বকেয়া ও মোট বিক্রি দেখতে \"লোড করুন\" চাপুন।", "Click Load to see customers, dues and sales by area.")}</div></div>`;

  const invC = collection(db, "invoices"), payC = collection(db, "payments");
  let srReport = [], curLabel = "";
  const toDate = (ts) => ts ? (ts.toDate ? ts.toDate() : new Date((ts.seconds || 0) * 1000)) : null;
  const inRange = (d, r) => d && (!r.from || d >= r.from) && (!r.to || d < r.to);

  // সব ইনভয়েস ও যাচাইকৃত কালেকশন একবার আনি — পরিসরের হিসাব client-side (কোনো composite index লাগে না)
  let _data = null;
  const ensureData = async () => {
    if (_data) return _data;
    const [invSnap, paySnap, srs] = await Promise.all([
      getDocs(invC),
      getDocs(query(payC, where("status", "==", "verified"))),
      getActiveSRs(),
    ]);
    _data = {
      invoices: invSnap.docs.map((d) => { const x = d.data(); return { ...x, _c: toDate(x.createdAt) }; }),
      payments: paySnap.docs.map((d) => { const x = d.data(); return { ...x, _v: toDate(x.verifiedAt) }; }),
      srs,
    };
    return _data;
  };

  // ---- বর্তমান স্ন্যাপশট (পরিসর-নিরপেক্ষ): স্টক মূল্য, বাজারে বকেয়া, SR-দের হাতে নগদ ----
  let snapshotHTML = skeleton(1);
  const loadSnapshot = async () => {
    try {
      const [custSnap, srSnap, pendingSr, pendOrders, prodSnap] = await Promise.all([
        getDocs(collection(db, "customers")),
        getDocs(query(collection(db, "users"), where("role", "==", "sr"))),
        cntQ(query(collection(db, "users"), where("status", "==", "pending"))),
        cntQ(query(collection(db, "orders"), where("status", "==", "pending"))),
        getDocs(collection(db, "products")),
      ]);
      const customers = custSnap.docs.map((d) => d.data());
      const due = customers.reduce((s, c) => s + (c.balance || 0), 0);
      const nCust = customers.length;
      const srDocs = srSnap.docs.map((d) => d.data());
      const activeSr = srDocs.filter((u) => u.status === "active").length;
      const srCash = srDocs.reduce((s, u) => s + (u.cashInHand || 0), 0);
      const prods = prodSnap.docs.map((d) => d.data()).filter((x) => x.active !== false);
      const stockValue = prods.reduce((s, x) => s + (x.stock || 0) * (x.dealerPrice || 0), 0);
      const low = prods.filter((x) => (x.minStock || 0) > 0 && available(x) <= x.minStock).length;
      // করণীয়
      const todos = [];
      if (pendOrders) todos.push(`<a class="li click" href="#/orders?s=pending"><span>🧾</span><div class="li-main"><div class="li-t">${num(pendOrders)} ${L("টি অর্ডার অনুমোদনের অপেক্ষায়", "orders awaiting approval")}</div></div><span>→</span></a>`);
      if (pendingSr) todos.push(`<a class="li click" href="#/srs"><span>👥</span><div class="li-main"><div class="li-t">${num(pendingSr)} ${L("টি নতুন SR আবেদন", "new SR applications")}</div></div><span>→</span></a>`);
      if (low) todos.push(`<a class="li click" href="#/products"><span>⚠</span><div class="li-main"><div class="li-t">${num(low)} ${L("টি প্রোডাক্টের স্টক কম", "products low on stock")}</div></div><span>→</span></a>`);
      if (!store.settings.lastBackupAt || Date.now() - store.settings.lastBackupAt.toDate() > 8 * 864e5) todos.push(`<a class="li click" href="#/settings?tab=backup"><span>💾</span><div class="li-main"><div class="li-t">${L("এক সপ্তাহের বেশি ব্যাকআপ নেওয়া হয়নি", "No backup in over a week")}</div></div><span>→</span></a>`);
      $("#todo", el).innerHTML = todos.length ? `<div class="card"><div class="card-head"><h3>${L("আজকের করণীয়", "Needs your attention")}</h3></div><div class="list">${todos.join("")}</div></div>` : "";
      // "বিক্রি হয়েছে কিন্তু কালেকশন বাকি" = বাজারে মোট বকেয়া (বর্তমান)
      snapshotHTML = `
        <div class="kpi-sec-ttl">${L("বর্তমান অবস্থা", "Current status")}</div>
        <div class="grid g4 keep2">
          ${stat(L("স্টকে মালের মূল্য", "Stock value"), money(stockValue), L("ডিলার দামে", "at dealer price"), "🏬", "green", true)}
          ${stat(L("সেল হয়েছে, কালেকশন বাকি", "Sold — not yet collected"), money(due), `${num(nCust)} ${L("কাস্টমার", "customers")}`, "⏳", "amber", true)}
          ${stat(L("SR-দের হাতে নগদ", "Cash with SRs"), money(srCash), L("জমা দেওয়া বাকি", "pending deposit"), "💰", "amber")}
          ${stat(L("সক্রিয় SR", "Active SRs"), num(activeSr), pendingSr ? `${num(pendingSr)} ${L("আবেদন", "pending")}` : "", "👥", "blue")}
          ${stat(L("অপেক্ষমাণ অর্ডার", "Pending orders"), num(pendOrders), "", "🕒", pendOrders ? "amber" : "green")}
          ${stat(L("প্রোডাক্ট", "Products"), num(prods.length), low ? `⚠ ${num(low)} ${L("টির স্টক কম", "low")}` : L("স্টক ঠিক আছে", "Stock OK"), "📦", low ? "red" : "green")}
        </div>`;
      paint();
    } catch (e) { console.error(e); snapshotHTML = `<div class="notice notice-red">⚠ ${esc(errMsg(e))}</div>`; paint(); }
  };

  // ---- পরিসর-চালিত মেট্রিক (বিক্রি, কালেকশন, ইনভয়েস সংখ্যা) — client-side ফিল্টার ----
  let periodHTML = skeleton(1);
  const loadPeriod = async (r) => {
    curLabel = r.label;
    $("#pnote", el).innerHTML = `📅 ${L("দেখাচ্ছে", "Showing")}: <b>${esc(r.label)}</b>`;
    periodHTML = skeleton(1); $("#srperf", el).innerHTML = skeleton(3); paint();
    try {
      const { invoices, payments, srs } = await ensureData();
      const invR = invoices.filter((x) => inRange(x._c, r));
      const payR = payments.filter((x) => inRange(x._v, r));
      const sales = invR.reduce((s, x) => s + (x.total || 0), 0);
      const coll = payR.reduce((s, x) => s + (x.amount || 0), 0);
      const nInv = invR.length, nColl = payR.length;
      periodHTML = `
        <div class="kpi-sec-ttl">${L("এই পরিসরে", "In this range")} · ${esc(r.label)}</div>
        <div class="grid g4 keep2">
          ${stat(L("বিক্রি", "Sales"), money(sales), `${num(nInv)} ${L("ইনভয়েস", "invoices")}`, "🧾", "green", true)}
          ${stat(L("মোট কালেকশন", "Total collection"), money(coll), `${num(nColl)} ${L("বার", "payments")}`, "💳", "blue", true)}
        </div>`;
      paint();
      // প্রতি SR (client-side গ্রুপিং)
      const byId = {};
      srs.forEach((u) => (byId[u.id] = { u, s: 0, c: 0, n: 0 }));
      invR.forEach((x) => { if (byId[x.srId]) { byId[x.srId].s += x.total || 0; byId[x.srId].n++; } });
      payR.forEach((x) => { if (byId[x.srId]) byId[x.srId].c += x.amount || 0; });
      const rows = Object.values(byId).sort((a, b) => b.c - a.c);
      srReport = rows;
      const maxC = Math.max(1, ...rows.map((x) => x.c));
      $("#srperf", el).innerHTML = rows.length ? `<div class="list">${rows.map((x) => `<a class="li click" href="#/srs/${x.u.id}" style="padding:9px 10px">${avatar(x.u)}<div class="li-main"><div class="li-t">${esc(x.u.name)}</div>
        <div style="height:6px;background:var(--line-2);border-radius:4px;margin:4px 0"><div style="height:100%;width:${(x.c / maxC) * 100}%;background:var(--brand);border-radius:4px"></div></div>
        <div class="li-s">${L("কালেকশন", "Coll.")} <b>${money(x.c)}</b> · ${L("বিক্রি", "Sales")} ${money(x.s)} · ${num(x.n)} ${L("ইনভয়েস", "inv")}</div></div></a>`).join("")}</div>` : empty(L("সক্রিয় SR নেই", "No active SRs"), "👥");
    } catch (e) {
      console.error(e);
      periodHTML = `<div class="notice notice-red">⚠ ${esc(errMsg(e))}</div>`;
      $("#srperf", el).innerHTML = ""; paint();
    }
  };

  const paint = () => { const k = $("#kpi", el); if (k) k.innerHTML = periodHTML + `<div class="mt"></div>` + snapshotHTML; };

  // CSV রিপোর্ট (পরিসর অনুযায়ী প্রতি SR)
  $("#sr-csv", el).onclick = () => {
    if (!srReport.length) return toast(L("তথ্য নেই", "No data"), "err");
    const head = ["SR", "Phone", "Sales", "Collection", "Invoices"];
    const lines = [head.join(",")].concat(srReport.map((x) => [
      `"${(x.u.name || "").replace(/"/g, '""')}"`, `"${x.u.phone || ""}"`, round2(x.s), round2(x.c), x.n,
    ].join(",")));
    const totS = round2(srReport.reduce((a, x) => a + x.s, 0)), totC = round2(srReport.reduce((a, x) => a + x.c, 0));
    lines.push(["TOTAL", "", totS, totC, srReport.reduce((a, x) => a + x.n, 0)].join(","));
    downloadFile(`SR-report_${(curLabel || "").replace(/\s+/g, "-")}_${isoDay()}.csv`, "\ufeff" + lines.join("\n"), "text/csv;charset=utf-8");
  };

  loadSnapshot();
  const apply = wireRangeBar(el, loadPeriod, { sel: "month" });
  apply && apply();

  // চার্ট (গত ১৪ দিন)
  let chart = null;
  try {
    const days = [...Array(14)].map((_, i) => { const d = startOfDay(); d.setDate(d.getDate() - 13 + i); return d; });
    const { invoices: allInv, payments: allPay } = await ensureData();
    const sumIn = (arr, dkey, vkey, from, to) => arr.reduce((s, x) => (x[dkey] && x[dkey] >= from && x[dkey] < to) ? s + (x[vkey] || 0) : s, 0);
    const sales = days.map((d) => { const e = new Date(d); e.setDate(e.getDate() + 1); return sumIn(allInv, "_c", "total", d, e); });
    const colls = days.map((d) => { const e = new Date(d); e.setDate(e.getDate() + 1); return sumIn(allPay, "_v", "amount", d, e); });
    chart = await lineChart($("#ch", el), days.map((d) => num(`${d.getDate()}/${d.getMonth() + 1}`)), [{ label: L("বিক্রি", "Sales"), data: sales }, { label: L("কালেকশন", "Collection"), data: colls }]);
  } catch (e) { console.warn(e); }

  // সাম্প্রতিক তালিকা
  try {
    const [ri, rp] = await Promise.all([
      getDocs(query(invC, orderBy("createdAt", "desc"), limit(6))),
      getDocs(query(payC, where("status", "==", "verified"), orderBy("verifiedAt", "desc"), limit(6))),
    ]);
    $("#rinv", el).innerHTML = ri.empty ? empty(L("এখনও কোনো ইনভয়েস নেই", "No invoices yet"), "📄") : `<div class="list">${ri.docs.map((d) => { const x = d.data(); return `<a class="li click" href="#/invoices/${d.id}"><div class="li-main"><div class="li-t">${esc(x.customer?.shopName)}</div><div class="li-s">${esc(x.no)} · ${esc(x.srName)} · ${fmtDate(x.createdAt)}</div></div><b>${money(x.total)}</b></a>`; }).join("")}</div>`;
    $("#rpay", el).innerHTML = rp.empty ? empty(L("এখনও কোনো কালেকশন নেই", "No collections yet"), "💳") : `<div class="list">${rp.docs.map((d) => { const x = d.data(); return `<div class="li"><div class="li-main"><div class="li-t">${esc(x.customerName)}</div><div class="li-s">${esc(x.srName)} · ${fmtDate(x.verifiedAt)}</div></div><b style="color:var(--green)">${money(x.amount)}</b></div>`; }).join("")}</div>`;
  } catch (e) { console.warn(e); }

  $("#terr-btn", el).onclick = async () => {
    $("#terr", el).innerHTML = skeleton(2);
    try {
      const cs = await getDocs(collection(db, "customers"));
      const by = {};
      cs.forEach((d) => { const c = d.data(); const k = c.areaName || "—"; by[k] ??= { n: 0, due: 0, sales: 0, srs: new Set() }; by[k].n++; by[k].due += c.balance || 0; by[k].sales += c.totalSales || 0; by[k].srs.add(c.assignedSrName); });
      const rows = Object.entries(by).sort((a, b) => b[1].sales - a[1].sales);
      $("#terr", el).innerHTML = `<div class="table-wrap"><table class="tbl stack"><thead><tr><th>${L("এলাকা", "Area")}</th><th class="r">${L("কাস্টমার", "Customers")}</th><th class="r">${L("মোট বিক্রি", "Total sales")}</th><th class="r">${L("বকেয়া", "Due")}</th><th>SR</th></tr></thead><tbody>
        ${rows.map(([k, v]) => `<tr><td data-l="${L("এলাকা", "Area")}"><b>${esc(k)}</b></td><td class="r" data-l="${L("কাস্টমার", "Customers")}">${num(v.n)}</td><td class="r" data-l="${L("মোট বিক্রি", "Sales")}">${money(v.sales)}</td><td class="r" data-l="${L("বকেয়া", "Due")}">${money(v.due)}</td><td data-l="SR">${esc([...v.srs].filter(Boolean).join(", "))}</td></tr>`).join("")}</tbody></table></div>`;
    } catch (e) { $("#terr", el).textContent = errMsg(e); }
  };
  return () => chart && chart.destroy();
}

// ===================== SR =====================
async function srDash({ el }) {
  const p = store.profile, uid = store.user.uid;
  const month = startOfMonth();
  el.innerHTML = `
    <div class="page-head"><div><h1>${greet()}, ${esc(firstName(p.name))} 👋</h1><div class="muted small">📍 ${esc((p.areaNames || []).join(", ") || L("এলাকা দেওয়া হয়নি", "No area assigned"))}</div></div></div>
    <div class="card mb" id="duty"></div>
    ${rangeBar("month")}
    <div class="period-note muted small mb" id="pnote"></div>
    <div id="kpi">${skeleton(2)}</div>
    <div class="grid g2 mt">
      <div class="card"><div class="card-head"><h3>${L("দ্রুত কাজ", "Quick actions")}</h3></div><div class="grid g2 keep2">
        <a class="btn btn-primary" href="#/orders/new">🧾 ${L("নতুন অর্ডার", "New order")}</a><a class="btn btn-accent" href="#/payments">💳 ${L("কালেকশন", "Collect")}</a>
        <a class="btn btn-ghost" href="#/customers">🏪 ${L("আমার দোকান", "My shops")}</a><a class="btn btn-ghost" href="#/products">📦 ${L("স্টক দেখুন", "Stock")}</a></div></div>
      <div class="card"><div class="card-head"><h3>${L("সাম্প্রতিক লেনদেন", "Recent activity")}</h3></div><div id="recent">${skeleton(3)}</div></div>
    </div>`;

  // ডিউটি/লোকেশন (স্বচ্ছ — SR নিজে দেখে ও বন্ধ করতে পারে)
  const { startDuty, stopDuty, onDuty } = await import("../app.js");
  const paintDuty = () => {
    const on = onDuty();
    $("#duty", el).innerHTML = `<div class="row-between"><div><b>${on ? "🟢 " + L("কাজ চলছে — লোকেশন অফিসে শেয়ার হচ্ছে", "On duty — location shared with office") : "⚪ " + L("লোকেশন বন্ধ আছে", "Location off")}</b>
      <div class="small muted">${L("কাজের সময় অ্যাপ খোলা থাকলে লোকেশন নিজে থেকে চালু হয়; শুধু অফিস দেখে। চাইলে আজকের মতো বন্ধ রাখতে পারেন।", "Location turns on automatically while the app is open during work; only the office sees it. You can pause it for today.")}</div></div>
      <button class="btn ${on ? "btn-ghost" : "btn-primary"}" id="duty-btn">${on ? "⏸ " + L("আজকের মতো বন্ধ", "Pause today") : "▶ " + L("আবার চালু", "Resume")}</button></div>`;
    $("#duty-btn", el).onclick = async () => { if (onDuty()) await stopDuty(true); else startDuty(); setTimeout(paintDuty, 300); };
  };
  paintDuty();

  const inv = collection(db, "invoices"), pay = collection(db, "payments");
  const mine = where("srId", "==", uid);

  // স্ন্যাপশট (পরিসর-নিরপেক্ষ): আমার দোকানের বকেয়া, হাতে নগদ, জমা
  let snapHTML = skeleton(1);
  (async () => {
    try {
      const [due, nCust, depSnap] = await Promise.all([
        sumQ(query(collection(db, "customers"), where("assignedSrId", "==", uid)), "balance"),
        cntQ(query(collection(db, "customers"), where("assignedSrId", "==", uid))),
        getDocs(query(collection(db, "deposits"), where("srId", "==", uid))),
      ]);
      const deposited = depSnap.docs.reduce((s, d) => s + (d.data().amount || 0), 0);
      snapHTML = `
        <div class="kpi-sec-ttl">${L("আমার বর্তমান অবস্থা", "My current status")}</div>
        <div class="grid g4 keep2">
          ${stat(L("আমার বাজারে বকেয়া", "Market due (my shops)"), money(due), `${num(nCust)} ${L("দোকান", "shops")}`, "⏳", "amber", true)}
          ${stat(L("হাতে নগদ (জমা দিতে হবে)", "Cash in hand"), money(p.cashInHand || 0), L("অফিসে জমা দিন", "deposit at office"), "💰", "amber")}
          ${stat(L("কোম্পানিতে জমা দিয়েছি", "Deposited to company"), money(deposited), "", "🏦", "green")}
          ${stat(L("বেতন (সর্বশেষ মাস)", "Salary (set)"), p.salary ? money(p.salary) : "—", { fixed: L("নির্দিষ্ট", "Fixed"), commission: L("শুধু কমিশন", "Commission"), both: L("বেতন + কমিশন", "Salary + comm.") }[p.salaryType] || "", "🪪", "blue")}
        </div>`;
      paint();
    } catch (e) { console.warn(e); snapHTML = ""; paint(); }
  })();

  let periodHTML = skeleton(1);
  const loadPeriod = async (r) => {
    $("#pnote", el).innerHTML = `📅 ${L("দেখাচ্ছে", "Showing")}: <b>${esc(r.label)}</b>`;
    periodHTML = skeleton(1); paint();
    try {
      const invW = rangeWheres("createdAt", r), payW = rangeWheres("verifiedAt", r);
      const [s, c, n] = await Promise.all([
        sumQ(query(inv, mine, ...invW), "total"),
        sumQ(query(pay, mine, where("status", "==", "verified"), ...payW), "amount"),
        cntQ(query(inv, mine, ...invW)),
      ]);
      const comm = (p.commissionBasis === "sales" ? s : c) * (Number(p.commissionRate) || 0) / 100;
      periodHTML = `
        <div class="kpi-sec-ttl">${L("এই পরিসরে", "In this range")} · ${esc(r.label)}</div>
        <div class="grid g4 keep2">
          ${stat(L("আমার বিক্রি", "My sales"), money(s), `${num(n)} ${L("ইনভয়েস", "invoices")}`, "🧾", "green", true)}
          ${stat(L("আমার কালেকশন", "My collection"), money(c), "", "💳", "blue", true)}
          ${stat(L("আনুমানিক কমিশন", "Est. commission"), money(comm), `${num(p.commissionRate || 0)}%`, "★", "green")}
        </div>`;
      paint();
    } catch (e) { console.warn(e); periodHTML = `<div class="notice notice-red">⚠ ${esc(errMsg(e))}</div>`; paint(); }
  };
  const paint = () => { const k = $("#kpi", el); if (k) k.innerHTML = periodHTML + `<div class="mt"></div>` + snapHTML; };
  const apply = wireRangeBar(el, loadPeriod, { sel: "month" });
  apply && apply();

  try {
    const [ro, rp] = await Promise.all([
      getDocs(query(collection(db, "orders"), mine, orderBy("createdAt", "desc"), limit(5))),
      getDocs(query(pay, mine, orderBy("createdAt", "desc"), limit(5))),
    ]);
    const items = [
      ...ro.docs.map((d) => ({ t: d.data().createdAt?.seconds || 0, h: `<a class="li click" href="#/orders/${d.id}"><span>🧾</span><div class="li-main"><div class="li-t">${esc(d.data().customerName)}</div><div class="li-s">${fmtDate(d.data().createdAt, true)}</div></div><div class="right"><b>${money(d.data().total)}</b><div>${statusBadge(d.data().status)}</div></div></a>` })),
      ...rp.docs.map((d) => ({ t: d.data().createdAt?.seconds || 0, h: `<div class="li"><span>💳</span><div class="li-main"><div class="li-t">${esc(d.data().customerName)}</div><div class="li-s">${fmtDate(d.data().createdAt, true)}</div></div><div class="right"><b>${money(d.data().amount)}</b><div>${statusBadge(d.data().status)}</div></div></div>` })),
    ].sort((a, b) => b.t - a.t).slice(0, 8);
    $("#recent", el).innerHTML = items.length ? `<div class="list">${items.map((x) => x.h).join("")}</div>` : empty(L("এখনও কিছু নেই — প্রথম অর্ডারটি নিন!", "Nothing yet — take your first order!"), "🚀");
  } catch (e) { console.warn(e); }
}
