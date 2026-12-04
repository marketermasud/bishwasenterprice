import { db, collection, query, where, orderBy, limit, getDocs, getAggregateFromServer, getCountFromServer, sum, Timestamp } from "../firebase.js";
import { store, isAdmin } from "../store.js";
import { L, esc, $, $$, money, fmtDate, num, statusBadge, startOfDay, startOfMonth, loadScript, errMsg, getLang, toast, firstName } from "../utils.js";
import { stat, empty, skeleton, avatar } from "../ui.js";
import { getActiveSRs, available } from "../data.js";
import { startDuty, stopDuty, onDuty } from "../app.js";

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
  const today = startOfDay(), month = startOfMonth();
  el.innerHTML = `
    <div class="page-head"><div><h1>${greet()}, ${esc(firstName(p.name))} 👋</h1><div class="muted small">${fmtDate(new Date())} · ${esc(store.settings.nameBn)}</div></div>
      <div class="row"><a class="btn btn-primary" href="#/orders/new">＋ ${L("নতুন বিক্রি", "New sale")}</a></div></div>
    <div id="todo" class="mb"></div>
    <div id="kpi">${skeleton(2)}</div>
    <div class="grid mt" style="grid-template-columns:minmax(0,2fr) minmax(0,1fr)" id="g1">
      <div class="card"><div class="card-head"><h3>${L("গত ১৪ দিনের বিক্রি ও কালেকশন", "Sales & collections — last 14 days")}</h3></div><div class="chart-box"><canvas id="ch"></canvas></div></div>
      <div class="card"><div class="card-head"><h3>${L("SR পারফরম্যান্স (এই মাস)", "SR performance (month)")}</h3></div><div id="srperf">${skeleton(3)}</div></div>
    </div>
    <div class="grid g2 mt">
      <div class="card"><div class="card-head"><h3>${L("সাম্প্রতিক ইনভয়েস", "Recent invoices")}</h3><a href="#/invoices" class="small">${L("সব", "All")} →</a></div><div id="rinv">${skeleton(3)}</div></div>
      <div class="card"><div class="card-head"><h3>${L("সাম্প্রতিক কালেকশন", "Recent collections")}</h3><a href="#/payments?s=verified" class="small">${L("সব", "All")} →</a></div><div id="rpay">${skeleton(3)}</div></div>
    </div>
    <div class="card mt"><div class="card-head"><h3>${L("এলাকাভিত্তিক রিপোর্ট", "Territory report")}</h3><button class="btn btn-ghost btn-sm" id="terr-btn">${L("লোড করুন", "Load")}</button></div><div id="terr" class="small muted">${L("এলাকা অনুযায়ী কাস্টমার, বকেয়া ও মোট বিক্রি দেখতে \"লোড করুন\" চাপুন।", "Click Load to see customers, dues and sales by area.")}</div></div>`;
  if (window.innerWidth < 1000) $("#g1", el).style.gridTemplateColumns = "1fr";

  let chart = null;
  try {
    const inv = collection(db, "invoices"), pay = collection(db, "payments");
    const [salesToday, salesMonth, salesAll, collToday, collMonth, due, customers, activeSr, pendingSr, pendOrders, pendPay, prodSnap] = await Promise.all([
      sumQ(query(inv, where("createdAt", ">=", TS(today))), "total"),
      sumQ(query(inv, where("createdAt", ">=", TS(month))), "total"),
      sumQ(inv, "total"),
      sumQ(query(pay, where("status", "==", "verified"), where("verifiedAt", ">=", TS(today))), "amount"),
      sumQ(query(pay, where("status", "==", "verified"), where("verifiedAt", ">=", TS(month))), "amount"),
      sumQ(collection(db, "customers"), "balance"),
      cntQ(collection(db, "customers")),
      cntQ(query(collection(db, "users"), where("role", "==", "sr"), where("status", "==", "active"))),
      cntQ(query(collection(db, "users"), where("status", "==", "pending"))),
      cntQ(query(collection(db, "orders"), where("status", "==", "pending"))),
      cntQ(query(pay, where("status", "==", "pending"))),
      getDocs(collection(db, "products")),
    ]);
    const prods = prodSnap.docs.map((d) => d.data()).filter((x) => x.active !== false);
    const stockValue = prods.reduce((s, x) => s + (x.stock || 0) * (x.dealerPrice || 0), 0);
    const low = prods.filter((x) => (x.minStock || 0) > 0 && available(x) <= x.minStock).length;
    const todos = [];
    if (pendOrders) todos.push(`<a class="li click" href="#/orders?s=pending"><span>🧾</span><div class="li-main"><div class="li-t">${num(pendOrders)} ${L("টি অর্ডার অনুমোদনের অপেক্ষায়", "orders awaiting approval")}</div></div><span>→</span></a>`);
    if (pendPay) todos.push(`<a class="li click" href="#/payments"><span>💳</span><div class="li-main"><div class="li-t">${num(pendPay)} ${L("টি কালেকশন যাচাইয়ের অপেক্ষায়", "collections to verify")}</div></div><span>→</span></a>`);
    if (pendingSr) todos.push(`<a class="li click" href="#/srs"><span>👥</span><div class="li-main"><div class="li-t">${num(pendingSr)} ${L("টি নতুন SR আবেদন", "new SR applications")}</div></div><span>→</span></a>`);
    if (low) todos.push(`<a class="li click" href="#/products"><span>⚠</span><div class="li-main"><div class="li-t">${num(low)} ${L("টি প্রোডাক্টের স্টক কম", "products low on stock")}</div></div><span>→</span></a>`);
    if (!store.settings.lastBackupAt || Date.now() - store.settings.lastBackupAt.toDate() > 8 * 864e5) todos.push(`<a class="li click" href="#/settings?tab=backup"><span>💾</span><div class="li-main"><div class="li-t">${L("এক সপ্তাহের বেশি ব্যাকআপ নেওয়া হয়নি", "No backup in over a week")}</div></div><span>→</span></a>`);
    $("#todo", el).innerHTML = todos.length ? `<div class="card"><div class="card-head"><h3>${L("আজকের করণীয়", "Needs your attention")}</h3></div><div class="list">${todos.join("")}</div></div>` : "";
    $("#kpi", el).innerHTML = `
      <div class="grid g4 keep2">
        ${stat(L("আজকের বিক্রি", "Today's sales"), money(salesToday), L("এই মাসে ", "Month: ") + money(salesMonth), "🧾", "green", true)}
        ${stat(L("আজকের কালেকশন (যাচাইকৃত)", "Today's verified collection"), money(collToday), L("এই মাসে ", "Month: ") + money(collMonth), "💳", "blue")}
        ${stat(L("মোট বকেয়া (বাজারে)", "Total outstanding"), money(due), `${num(customers)} ${L("কাস্টমার", "customers")}`, "⏳", "amber")}
        ${stat(L("মোট বিক্রি (শুরু থেকে)", "Total sales (all time)"), money(salesAll), "", "📈", "green")}
        ${stat(L("সক্রিয় SR", "Active SRs"), num(activeSr), pendingSr ? `${num(pendingSr)} ${L("আবেদন অপেক্ষমাণ", "pending")}` : "", "👥", "blue")}
        ${stat(L("অপেক্ষমাণ অর্ডার", "Pending orders"), num(pendOrders), "", "🕒", "amber")}
        ${stat(L("প্রোডাক্ট", "Products"), num(prods.length), low ? `⚠ ${num(low)} ${L("টির স্টক কম", "low")}` : L("স্টক ঠিক আছে", "Stock OK"), "📦", low ? "red" : "green")}
        ${stat(L("স্টকের মূল্য (ডিলার দামে)", "Stock value (dealer)"), money(stockValue), "", "🏬", "green")}
      </div>`;

    // চার্ট
    const days = [...Array(14)].map((_, i) => { const d = startOfDay(); d.setDate(d.getDate() - 13 + i); return d; });
    const sales = await Promise.all(days.map((d) => { const e = new Date(d); e.setDate(e.getDate() + 1); return sumQ(query(inv, where("createdAt", ">=", TS(d)), where("createdAt", "<", TS(e))), "total"); }));
    const colls = await Promise.all(days.map((d) => { const e = new Date(d); e.setDate(e.getDate() + 1); return sumQ(query(pay, where("status", "==", "verified"), where("verifiedAt", ">=", TS(d)), where("verifiedAt", "<", TS(e))), "amount"); }));
    chart = await lineChart($("#ch", el), days.map((d) => num(`${d.getDate()}/${d.getMonth() + 1}`)), [{ label: L("বিক্রি", "Sales"), data: sales }, { label: L("কালেকশন", "Collection"), data: colls }]);

    // SR পারফরম্যান্স
    const srs = await getActiveSRs();
    const perf = await Promise.all(srs.map(async (u) => ({
      u, s: await sumQ(query(inv, where("srId", "==", u.id), where("createdAt", ">=", TS(month))), "total"),
      c: await sumQ(query(pay, where("srId", "==", u.id), where("status", "==", "verified"), where("verifiedAt", ">=", TS(month))), "amount"),
    })));
    perf.sort((a, b) => b.s - a.s);
    const max = Math.max(1, ...perf.map((x) => x.s));
    $("#srperf", el).innerHTML = perf.length ? `<div class="list">${perf.map((x) => `<a class="li click" href="#/srs/${x.u.id}" style="padding:9px 10px">${avatar(x.u)}<div class="li-main"><div class="li-t">${esc(x.u.name)}</div>
      <div style="height:6px;background:var(--line-2);border-radius:4px;margin:4px 0"><div style="height:100%;width:${(x.s / max) * 100}%;background:var(--brand);border-radius:4px"></div></div>
      <div class="li-s">${L("বিক্রি", "Sales")} ${money(x.s)} · ${L("কালেকশন", "Coll.")} ${money(x.c)}${x.u.target ? ` · ${Math.round((x.s / x.u.target) * 100)}% ${L("টার্গেট", "target")}` : ""}</div></div></a>`).join("")}</div>` : empty(L("সক্রিয় SR নেই", "No active SRs"), "👥");

    const [ri, rp] = await Promise.all([
      getDocs(query(inv, orderBy("createdAt", "desc"), limit(6))),
      getDocs(query(pay, where("status", "==", "verified"), orderBy("verifiedAt", "desc"), limit(6))),
    ]);
    $("#rinv", el).innerHTML = ri.empty ? empty(L("এখনও কোনো ইনভয়েস নেই", "No invoices yet"), "📄") : `<div class="list">${ri.docs.map((d) => { const x = d.data(); return `<a class="li click" href="#/invoices/${d.id}"><div class="li-main"><div class="li-t">${esc(x.customer?.shopName)}</div><div class="li-s">${esc(x.no)} · ${esc(x.srName)} · ${fmtDate(x.createdAt)}</div></div><b>${money(x.total)}</b></a>`; }).join("")}</div>`;
    $("#rpay", el).innerHTML = rp.empty ? empty(L("এখনও কোনো কালেকশন নেই", "No collections yet"), "💳") : `<div class="list">${rp.docs.map((d) => { const x = d.data(); return `<div class="li"><div class="li-main"><div class="li-t">${esc(x.customerName)}</div><div class="li-s">${esc(x.srName)} · ${fmtDate(x.verifiedAt)}</div></div><b style="color:var(--green)">${money(x.amount)}</b></div>`; }).join("")}</div>`;
  } catch (e) {
    console.error(e);
    $("#kpi", el).innerHTML = `<div class="notice notice-red">⚠ ${esc(errMsg(e))}${e.code === "failed-precondition" ? `<br><span class="small">${L("README-এর \"ইনডেক্স\" ধাপটি করুন (firebase deploy --only firestore:indexes)।", "Deploy Firestore indexes as in README.")}</span>` : ""}</div>`;
  }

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
  const today = startOfDay(), month = startOfMonth();
  el.innerHTML = `
    <div class="page-head"><div><h1>${greet()}, ${esc(firstName(p.name))} 👋</h1><div class="muted small">📍 ${esc((p.areaNames || []).join(", ") || L("এলাকা দেওয়া হয়নি", "No area assigned"))}</div></div></div>
    <div class="card mb" id="duty"></div>
    <div id="kpi">${skeleton(2)}</div>
    <div class="grid g2 mt">
      <div class="card"><div class="card-head"><h3>${L("দ্রুত কাজ", "Quick actions")}</h3></div><div class="grid g2 keep2">
        <a class="btn btn-primary" href="#/orders/new">🧾 ${L("নতুন অর্ডার", "New order")}</a><a class="btn btn-accent" href="#/payments">💳 ${L("কালেকশন", "Collect")}</a>
        <a class="btn btn-ghost" href="#/customers">🏪 ${L("আমার দোকান", "My shops")}</a><a class="btn btn-ghost" href="#/products">📦 ${L("স্টক দেখুন", "Stock")}</a></div></div>
      <div class="card"><div class="card-head"><h3>${L("সাম্প্রতিক লেনদেন", "Recent activity")}</h3></div><div id="recent">${skeleton(3)}</div></div>
    </div>`;
  const paintDuty = () => {
    const on = onDuty();
    $("#duty", el).innerHTML = `<div class="row-between"><div><b>${on ? "🟢 " + L("কাজ চলছে — লোকেশন শেয়ার চালু", "On duty — location shared") : "⚪ " + L("কাজ শুরু করেননি", "Off duty")}</b>
      <div class="small muted">${L("অ্যাপ খোলা থাকলে প্রতি ৩ মিনিটে লোকেশন যায়। \"কাজ শেষ\" চাপলে বন্ধ হয়।", "While the app is open, location is sent every 3 min. Stops on 'End duty'.")}</div></div>
      <button class="btn ${on ? "btn-ghost" : "btn-primary"}" id="duty-btn">${on ? L("কাজ শেষ", "End duty") : L("কাজ শুরু", "Start duty")}</button></div>`;
    $("#duty-btn", el).onclick = async () => { if (onDuty()) await stopDuty(); else startDuty(); setTimeout(paintDuty, 300); };
  };
  paintDuty();
  try {
    const inv = collection(db, "invoices"), pay = collection(db, "payments");
    const mine = where("srId", "==", uid);
    const [sToday, sMonth, cToday, cMonth, due, nCust, pendOrd, pendPay] = await Promise.all([
      sumQ(query(inv, mine, where("createdAt", ">=", TS(today))), "total"),
      sumQ(query(inv, mine, where("createdAt", ">=", TS(month))), "total"),
      sumQ(query(pay, mine, where("status", "==", "verified"), where("verifiedAt", ">=", TS(today))), "amount"),
      sumQ(query(pay, mine, where("status", "==", "verified"), where("verifiedAt", ">=", TS(month))), "amount"),
      sumQ(query(collection(db, "customers"), where("assignedSrId", "==", uid)), "balance"),
      cntQ(query(collection(db, "customers"), where("assignedSrId", "==", uid))),
      cntQ(query(collection(db, "orders"), mine, where("status", "==", "pending"))),
      sumQ(query(pay, mine, where("status", "==", "pending")), "amount"),
    ]);
    const comm = (p.commissionBasis === "sales" ? sMonth : cMonth) * (Number(p.commissionRate) || 0) / 100;
    const tgt = Number(p.target) || 0;
    $("#kpi", el).innerHTML = `
      ${tgt ? `<div class="card mb"><div class="row-between"><b>${L("মাসিক টার্গেট", "Monthly target")}</b><span>${money(sMonth)} / ${money(tgt)}</span></div>
        <div style="height:10px;background:var(--line-2);border-radius:6px;margin-top:8px;overflow:hidden"><div style="height:100%;width:${Math.min(100, (sMonth / tgt) * 100)}%;background:linear-gradient(90deg,var(--brand),#16a06f);border-radius:6px;transition:width 1s"></div></div>
        <div class="small muted mt">${num(Math.round((sMonth / tgt) * 100))}% ${L("অর্জিত", "achieved")}</div></div>` : ""}
      <div class="grid g4 keep2">
        ${stat(L("আজকের বিক্রি", "Today's sales"), money(sToday), L("এই মাসে ", "Month: ") + money(sMonth), "🧾", "green", true)}
        ${stat(L("আজকের যাচাইকৃত কালেকশন", "Today's verified collection"), money(cToday), L("এই মাসে ", "Month: ") + money(cMonth), "💳", "blue")}
        ${stat(L("আমার দোকানের মোট বকেয়া", "Outstanding (my shops)"), money(due), `${num(nCust)} ${L("টি দোকান", "shops")}`, "⏳", "amber")}
        ${stat(L("এই মাসের আনুমানিক কমিশন", "Est. commission (month)"), money(comm), `${num(p.commissionRate || 0)}%`, "★", "green")}
        ${stat(L("হাতে নগদ (জমা দিতে হবে)", "Cash in hand"), money(p.cashInHand || 0), "", "💰", "amber")}
        ${stat(L("অপেক্ষমাণ অর্ডার", "Pending orders"), num(pendOrd), "", "🕒", "blue")}
        ${stat(L("যাচাই বাকি কালেকশন", "Unverified collections"), money(pendPay), L("যাচাই না হওয়া পর্যন্ত গণনায় নেই", "Not counted until verified"), "⌛", "amber")}
        ${stat(L("বেতন", "Salary"), p.salary ? money(p.salary) : "—", { fixed: L("নির্দিষ্ট", "Fixed"), commission: L("শুধু কমিশন", "Commission"), both: L("বেতন + কমিশন", "Salary + comm.") }[p.salaryType] || "", "🪪", "blue")}
      </div>`;
    const [ro, rp] = await Promise.all([
      getDocs(query(collection(db, "orders"), mine, orderBy("createdAt", "desc"), limit(5))),
      getDocs(query(pay, mine, orderBy("createdAt", "desc"), limit(5))),
    ]);
    const items = [
      ...ro.docs.map((d) => ({ t: d.data().createdAt?.seconds || 0, h: `<a class="li click" href="#/orders/${d.id}"><span>🧾</span><div class="li-main"><div class="li-t">${esc(d.data().customerName)}</div><div class="li-s">${fmtDate(d.data().createdAt, true)}</div></div><div class="right"><b>${money(d.data().total)}</b><div>${statusBadge(d.data().status)}</div></div></a>` })),
      ...rp.docs.map((d) => ({ t: d.data().createdAt?.seconds || 0, h: `<div class="li"><span>💳</span><div class="li-main"><div class="li-t">${esc(d.data().customerName)}</div><div class="li-s">${fmtDate(d.data().createdAt, true)}</div></div><div class="right"><b>${money(d.data().amount)}</b><div>${statusBadge(d.data().status)}</div></div></div>` })),
    ].sort((a, b) => b.t - a.t).slice(0, 8);
    $("#recent", el).innerHTML = items.length ? `<div class="list">${items.map((x) => x.h).join("")}</div>` : empty(L("এখনও কিছু নেই — প্রথম অর্ডারটি নিন!", "Nothing yet — take your first order!"), "🚀");
  } catch (e) {
    console.error(e);
    $("#kpi", el).innerHTML = `<div class="notice notice-red">⚠ ${esc(errMsg(e))}</div>`;
  }
}
