import { db, collection, query, where, orderBy, limit, getDocs, getAggregateFromServer, getCountFromServer, sum, Timestamp } from "../firebase.js";
import { store, isAdmin } from "../store.js";
import { L, esc, $, $$, money, fmtDate, num, statusBadge, startOfDay, startOfMonth, loadScript, errMsg, getLang, toast, firstName, downloadFile, isoDay, round2 } from "../utils.js";
import { stat, empty, skeleton, avatar } from "../ui.js";
import { getActiveSRs, available, commissionFor, salaryPaidForMonth } from "../data.js";
import { rangeBar, wireRangeBar, rangeWheres } from "../range.js";

const TS = (d) => Timestamp.fromDate(d);
const sumQ = async (qy, field) => { const r = await getAggregateFromServer(qy, { t: sum(field) }); return r.data().t || 0; };
const cntQ = async (qy) => (await getCountFromServer(qy)).data().count;

export default async function render(ctx) {
  ctx.setTitle(L("ড্যাশবোর্ড", "Dashboard"));
  return isAdmin() ? adminDash(ctx) : srDash(ctx);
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
    data: { labels, datasets: sets.map((s, i) => ({ label: s.label, data: s.data, backgroundColor: i ? "#e0a12e" : "#1d5fa8", borderRadius: 5, maxBarThickness: 18 })) },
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
        cntQ(query(collection(db, "orders"), where("status", "in", ["confirmed", "pending", "approved"]))),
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
      if (pendOrders) todos.push(`<a class="li click" href="#/orders?s=todeliver"><span>🧾</span><div class="li-main"><div class="li-t">${num(pendOrders)} ${L("টি অর্ডার ডেলিভারির অপেক্ষায়", "orders to deliver")}</div></div><span>→</span></a>`);
      if (pendingSr) todos.push(`<a class="li click" href="#/srs"><span>👥</span><div class="li-main"><div class="li-t">${num(pendingSr)} ${L("টি নতুন SR আবেদন", "new SR applications")}</div></div><span>→</span></a>`);
      if (low) todos.push(`<a class="li click" href="#/products"><span>⚠</span><div class="li-main"><div class="li-t">${num(low)} ${L("টি প্রোডাক্টের স্টক কম", "products low on stock")}</div></div><span>→</span></a>`);
      if (!store.settings.lastBackupAt || Date.now() - store.settings.lastBackupAt.toDate() > 8 * 864e5) todos.push(`<a class="li click" href="#/settings?tab=backup"><span>💾</span><div class="li-main"><div class="li-t">${L("এক সপ্তাহের বেশি ব্যাকআপ নেওয়া হয়নি", "No backup in over a week")}</div></div><span>→</span></a>`);
      $("#todo", el).innerHTML = todos.length ? `<div class="card"><div class="card-head"><h3>${L("আজকের করণীয়", "Needs your attention")}</h3></div><div class="list">${todos.join("")}</div></div>` : "";
      // "বিক্রি হয়েছে কিন্তু কালেকশন বাকি" = বাজারে মোট বকেয়া (বর্তমান)
      snapshotHTML = `
        <div class="kpi-sec-ttl">${L("বর্তমান অবস্থা", "Current status")}</div>
        <div class="grid g4 keep2">
          ${stat(L("স্টকে মালের মূল্য", "Stock value"), money(stockValue), L("রিটেইলার দামে", "at retailer price"), "🏬", "green", true)}
          ${stat(L("সেল হয়েছে, কালেকশন বাকি", "Sold — not yet collected"), money(due), `${num(nCust)} ${L("কাস্টমার", "customers")}`, "⏳", "amber", true)}
          ${stat(L("SR-দের হাতে নগদ", "Cash with SRs"), money(srCash), L("জমা দেওয়া বাকি", "pending deposit"), "💰", "amber")}
          ${stat(L("সক্রিয় SR", "Active SRs"), num(activeSr), pendingSr ? `${num(pendingSr)} ${L("আবেদন", "pending")}` : "", "👥", "blue")}
          ${stat(L("ডেলিভারি বাকি অর্ডার", "Orders to deliver"), num(pendOrders), "", "🚚", pendOrders ? "amber" : "green")}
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
  el.innerHTML = `
    <div class="page-head"><div><h1>${greet()}, ${esc(firstName(p.name))} 👋</h1><div class="muted small">📍 ${esc((p.areaNames || []).join(", ") || L("এলাকা দেওয়া হয়নি", "No area assigned"))}</div></div></div>
    <div id="salcard" class="mb"></div>
    ${rangeBar("month")}
    <div class="period-note muted small mb" id="pnote"></div>
    <div id="kpi">${skeleton(2)}</div>
    <div class="grid g2 mt">
      <div class="card"><div class="card-head"><h3>${L("দ্রুত কাজ", "Quick actions")}</h3></div><div class="grid g2 keep2">
        <a class="btn btn-primary" href="#/orders/new">🧾 ${L("নতুন অর্ডার", "New order")}</a><a class="btn btn-accent" href="#/payments">💳 ${L("কালেকশন", "Collect")}</a>
        <a class="btn btn-ghost" href="#/customers">🏪 ${L("আমার দোকান", "My shops")}</a><a class="btn btn-ghost" href="#/products">📦 ${L("স্টক দেখুন", "Stock")}</a></div></div>
      <div class="card"><div class="card-head"><h3>${L("সাম্প্রতিক লেনদেন", "Recent activity")}</h3></div><div id="recent">${skeleton(3)}</div></div>
    </div>`;

  const toDate = (ts) => ts ? (ts.toDate ? ts.toDate() : new Date((ts.seconds || 0) * 1000)) : null;
  const inRange = (d, r) => d && (!r.from || d >= r.from) && (!r.to || d < r.to);

  // আমার সব ডেটা একবারেই আনি — শুধু srId equality (Firestore নিজে single-field index রাখে; কোনো composite index লাগে না, তাই "ইনডেক্স নেই" ভুল আর আসবে না)
  let data = null, dataErr = null;
  const ensureMine = async () => {
    if (data || dataErr) return;
    try {
      const [invS, payS, depS, custS, salS, ordS] = await Promise.all([
        getDocs(query(collection(db, "invoices"), where("srId", "==", uid), limit(4000))),
        getDocs(query(collection(db, "payments"), where("srId", "==", uid), limit(5000))),
        getDocs(query(collection(db, "deposits"), where("srId", "==", uid), limit(2000))),
        getDocs(query(collection(db, "customers"), where("assignedSrId", "==", uid), limit(4000))),
        getDocs(query(collection(db, "salaries"), where("srId", "==", uid), limit(1000))),
        getDocs(query(collection(db, "orders"), where("srId", "==", uid), limit(4000))),
      ]);
      data = {
        invoices: invS.docs.map((d) => { const x = d.data(); return { ...x, _c: toDate(x.createdAt) }; }),
        payments: payS.docs.map((d) => { const x = d.data(); return { id: d.id, ...x, _c: toDate(x.createdAt), _v: toDate(x.verifiedAt) }; }),
        deposits: depS.docs.map((d) => d.data()),
        customers: custS.docs.map((d) => d.data()),
        salaries: salS.docs.map((d) => d.data()),
        orders: ordS.docs.map((d) => ({ id: d.id, ...d.data(), _c: toDate(d.data().createdAt) })),
      };
    } catch (e) { console.warn(e); dataErr = e; }
  };

  let salHTML = skeleton(1), snapHTML = skeleton(1), periodHTML = skeleton(1);
  const paint = () => { const k = $("#kpi", el); if (k) k.innerHTML = periodHTML + `<div class="mt"></div>` + snapHTML; const sc = $("#salcard", el); if (sc) sc.innerHTML = salHTML; };

  await ensureMine();
  if (dataErr) {
    salHTML = ""; snapHTML = `<div class="notice notice-red">⚠ ${esc(errMsg(dataErr))}</div>`;
    periodHTML = ""; paint();
    return;
  }

  // ---- বেতন কার্ড (চলতি মাস) ----
  {
    const monthKey = isoDay().slice(0, 7);
    const monthName = new Date().toLocaleDateString(getLang() === "en" ? "en-US" : "bn-BD", { month: "long", year: "numeric" });
    const m0 = startOfMonth();
    const sales = round2(data.invoices.filter((x) => x._c && x._c >= m0).reduce((a, x) => a + (x.total || 0), 0));
    const coll = round2(data.payments.filter((x) => x.status === "verified" && x._v && x._v >= m0).reduce((a, x) => a + (x.amount || 0), 0));
    const paid = round2(data.salaries.filter((x) => (x.forMonth || "") === monthKey).reduce((a, x) => a + (x.amount || 0), 0));
    const type = p.salaryType || "both";
    const basic = type === "commission" ? 0 : (Number(p.salary) || 0);
    const comm = commissionFor(p, sales, coll);
    const due = round2(basic + comm);
    const remaining = round2(due - paid);
    const basisTxt = { sales: L("বিক্রির উপর", "on sales"), both: L("বিক্রি ও কালেকশন দুটোতেই", "on sales & collections") }[p.commissionBasis] || L("কালেকশনের উপর", "on collections");
    salHTML = `<div class="card">
      <div class="card-head"><h3>💵 ${L("আমার বেতন", "My salary")} · ${esc(monthName)}</h3>
        ${remaining > 0 ? `<span class="badge badge-amber">${L("বাকি", "Due")} ${money(remaining)}</span>` : paid > 0 ? `<span class="badge badge-green">${L("পরিশোধিত", "Paid up")}</span>` : ""}</div>
      <div class="grid g4 keep2">
        ${stat(L("বেসিক বেতন", "Basic salary"), basic ? money(basic) : "—", type === "commission" ? L("শুধু কমিশন", "commission only") : "", "🪪", "blue")}
        ${stat(L("অর্জিত কমিশন", "Commission earned"), money(comm), `${num(p.commissionRate || 0)}% · ${basisTxt}`, "★", "green")}
        ${stat(L("এ মাসে পরিশোধ হয়েছে", "Paid so far"), money(paid), "", "🏦", "green")}
        ${stat(L("এখনও বাকি", "Still due"), money(remaining < 0 ? 0 : remaining), remaining < 0 ? L("অগ্রিম ", "Advance ") + money(-remaining) : "", "⏳", remaining > 0 ? "amber" : "green")}
      </div>
      <div class="notice notice-blue small mt">ℹ ${L(
        `মোট প্রাপ্য = বেসিক ৳${num(money(basic, false))} + কমিশন ৳${num(money(comm, false))} = ৳${num(money(due, false))}। এ পর্যন্ত পেয়েছেন ৳${num(money(paid, false))}, বাকি ৳${num(money(remaining < 0 ? 0 : remaining, false))}। বিক্রি বা কালেকশন বাড়লে কমিশনও বাড়বে।`,
        `Total due = basic ৳${num(money(basic, false))} + commission ৳${num(money(comm, false))} = ৳${num(money(due, false))}. Received ৳${num(money(paid, false))} so far, ৳${num(money(remaining < 0 ? 0 : remaining, false))} remaining. Commission grows as your sales or collections grow.`)}</div>
    </div>`;
  }

  // ---- স্ন্যাপশট (পরিসর-নিরপেক্ষ) ----
  {
    const marketDue = round2(data.customers.reduce((a, c) => a + (c.balance || 0), 0));
    const deposited = round2(data.deposits.reduce((a, d) => a + (d.amount || 0), 0));
    snapHTML = `
      <div class="kpi-sec-ttl">${L("আমার বর্তমান অবস্থা", "My current status")}</div>
      <div class="grid g4 keep2">
        ${stat(L("আমার বাজারে বকেয়া", "Market due (my shops)"), money(marketDue), `${num(data.customers.length)} ${L("দোকান", "shops")}`, "⏳", "amber", true)}
        ${stat(L("হাতে নগদ (জমা দিতে হবে)", "Cash in hand"), money(p.cashInHand || 0), L("অফিসে জমা দিন", "deposit at office"), "💰", "amber")}
        ${stat(L("কোম্পানিতে জমা দিয়েছি", "Deposited to company"), money(deposited), "", "🏦", "green")}
        ${stat(L("কাস্টমার", "Customers"), num(data.customers.length), L("আমার দোকান", "my shops"), "🏪", "blue")}
      </div>`;
  }

  // ---- পরিসর-চালিত (client-side ফিল্টার) ----
  const loadPeriod = (r) => {
    $("#pnote", el).innerHTML = `📅 ${L("দেখাচ্ছে", "Showing")}: <b>${esc(r.label)}</b>`;
    const invR = data.invoices.filter((x) => inRange(x._c, r));
    const payR = data.payments.filter((x) => x.status === "verified" && inRange(x._v, r));
    const s = round2(invR.reduce((a, x) => a + (x.total || 0), 0));
    const c = round2(payR.reduce((a, x) => a + (x.amount || 0), 0));
    const comm = commissionFor(p, s, c);
    periodHTML = `
      <div class="kpi-sec-ttl">${L("এই পরিসরে", "In this range")} · ${esc(r.label)}</div>
      <div class="grid g4 keep2">
        ${stat(L("আমার বিক্রি", "My sales"), money(s), `${num(invR.length)} ${L("ইনভয়েস", "invoices")}`, "🧾", "green", true)}
        ${stat(L("আমার কালেকশন", "My collection"), money(c), "", "💳", "blue", true)}
        ${stat(L("আনুমানিক কমিশন", "Est. commission"), money(comm), `${num(p.commissionRate || 0)}%`, "★", "green")}
      </div>`;
    paint();
  };
  const apply = wireRangeBar(el, loadPeriod, { sel: "month" });
  apply && apply();
  paint();

  // ---- সাম্প্রতিক লেনদেন (client-side সাজানো) ----
  const recent = [
    ...data.orders.map((o) => ({ t: o._c ? o._c.getTime() : 0, h: `<a class="li click" href="#/orders/${o.id}"><span>🧾</span><div class="li-main"><div class="li-t">${esc(o.customerName)}</div><div class="li-s">${fmtDate(o.createdAt, true)}</div></div><div class="right"><b>${money(o.total)}</b><div>${statusBadge(o.status)}</div></div></a>` })),
    ...data.payments.map((x) => ({ t: x._c ? x._c.getTime() : 0, h: `<div class="li"><span>💳</span><div class="li-main"><div class="li-t">${esc(x.customerName)}</div><div class="li-s">${fmtDate(x.createdAt, true)}</div></div><div class="right"><b>${money(x.amount)}</b><div>${statusBadge(x.status)}</div></div></div>` })),
  ].sort((a, b) => b.t - a.t).slice(0, 8);
  $("#recent", el).innerHTML = recent.length ? `<div class="list">${recent.map((x) => x.h).join("")}</div>` : empty(L("এখনও কিছু নেই — প্রথম অর্ডারটি নিন!", "Nothing yet — take your first order!"), "🚀");
}
