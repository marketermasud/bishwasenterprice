import {
  auth, db, onAuthStateChanged, signOut, doc, onSnapshot, collection, query, where, limit, updateDoc, serverTimestamp, setDoc, getDoc,
} from "./firebase.js";
import { store, emit, subscribe, isAdmin, isSR, isCustomer, startSettingsListener, logoHTML } from "./store.js";
import { recordSession } from "./data.js";
import { L, esc, $, $$, toast, setLang, getLang, initials, errMsg } from "./utils.js";

// ===== রুট টেবিল =====
// role: public | any (যেকোনো সক্রিয় ইউজার) | admin | sr
const ROUTES = [
  { path: "/login", page: "login", role: "public" },
  { path: "/register", page: "register", role: "public" },
  { path: "/register-customer", page: "register-customer", role: "public" },
  { path: "/pending", page: "pending", role: "auth" },
  { path: "/dashboard", page: "dashboard", role: "any" },
  { path: "/orders", page: "orders", role: "any" },
  { path: "/orders/new", page: "order-new", role: "any" },
  { path: "/orders/:id", page: "order-view", role: "any" },
  { path: "/invoices", page: "invoices", role: "any" },
  { path: "/invoices/:id", page: "invoice-view", role: "any" },
  { path: "/payments", page: "payments", role: "any" },
  { path: "/customers", page: "customers", role: "any" },
  { path: "/customers/:id", page: "customer-view", role: "any" },
  { path: "/products", page: "products", role: "any" },
  { path: "/areas", page: "areas", role: "admin" },
  { path: "/srs", page: "srs", role: "admin" },
  { path: "/srs/:id", page: "sr-view", role: "admin" },
  { path: "/cash", page: "cash", role: "admin" },
  { path: "/tracking", page: "tracking", role: "admin" },
  { path: "/customer-accounts", page: "customer-accounts", role: "admin" },
  { path: "/notifications", page: "notifications", role: "any" },
  { path: "/settings", page: "settings", role: "admin" },
  { path: "/profile", page: "profile", role: "any" },
  // কাস্টমার পোর্টাল (role: customer)
  { path: "/my-account", page: "my-account", role: "customer" },
  { path: "/my-ledger", page: "my-ledger", role: "customer" },
  { path: "/my-order", page: "my-order", role: "customer" },
  { path: "/my-pay", page: "my-pay", role: "customer" },
];

// কাস্টমার যেসব পাতায় যেতে পারে (অন্য সব পাতা তার জন্য বন্ধ)
const CUSTOMER_PAGES = ["dashboard", "profile", "notifications", "my-account", "my-ledger", "my-order", "my-pay", "invoice-view"];

function matchRoute(hash) {
  const path = (hash.replace(/^#/, "") || "/dashboard").split("?")[0];
  for (const r of ROUTES) {
    const pa = r.path.split("/"), pb = path.split("/");
    if (pa.length !== pb.length) continue;
    const params = {}; let ok = true;
    for (let i = 0; i < pa.length; i++) {
      if (pa[i].startsWith(":")) params[pa[i].slice(1)] = decodeURIComponent(pb[i]);
      else if (pa[i] !== pb[i]) { ok = false; break; }
    }
    if (ok) return { ...r, params, path };
  }
  return null;
}
export const qs = () => new URLSearchParams((location.hash.split("?")[1]) || "");
export const go = (path) => { if (location.hash !== "#" + path) location.hash = path; else router(); };

// ===== নেভিগেশন =====
function navItems() {
  if (isAdmin()) return [
    { sec: L("মূল", "Main") },
    { to: "/dashboard", i: "◧", t: L("ড্যাশবোর্ড", "Dashboard") },
    { to: "/orders", i: "🧾", t: L("অর্ডার", "Orders"), cnt: "orders" },
    { to: "/invoices", i: "📄", t: L("ইনভয়েস", "Invoices") },
    { to: "/payments", i: "💳", t: L("কালেকশন", "Collections") },
    { to: "/customers", i: "🏪", t: L("কাস্টমার ও লেজার", "Customers & ledger") },
    { sec: L("ব্যবস্থাপনা", "Manage") },
    { to: "/products", i: "📦", t: L("প্রোডাক্ট ও স্টক", "Products & stock") },
    { to: "/srs", i: "👥", t: L("SR ব্যবস্থাপনা", "Sales reps"), cnt: "srs" },
    { to: "/cash", i: "💰", t: L("SR ক্যাশ ও জমা", "SR cash & deposits") },
    { to: "/areas", i: "📍", t: L("এলাকা", "Areas") },
    { to: "/tracking", i: "🛰", t: L("SR লোকেশন ও ভিজিট", "SR tracking") },
    { to: "/customer-accounts", i: "🪪", t: L("কাস্টমার অ্যাকাউন্ট", "Customer accounts") },
    { sec: L("সিস্টেম", "System") },
    { to: "/notifications", i: "🔔", t: L("নোটিফিকেশন", "Notifications") },
    { to: "/settings", i: "⚙", t: L("সেটিংস ও ব্যাকআপ", "Settings & backup") },
    { to: "/profile", i: "👤", t: L("আমার প্রোফাইল", "My profile") },
  ];
  if (isCustomer()) return [
    { sec: L("আমার", "Mine") },
    { to: "/dashboard", i: "◧", t: L("ড্যাশবোর্ড", "Dashboard") },
    { to: "/my-account", i: "🧾", t: L("আমার ইনভয়েস ও বকেয়া", "Invoices & dues") },
    { to: "/my-ledger", i: "📒", t: L("লেজার (লেনদেন)", "Ledger") },
    { to: "/my-order", i: "＋", t: L("অর্ডার দিন", "Place order") },
    { to: "/my-pay", i: "💳", t: L("পেমেন্ট জানান", "Report payment") },
    { sec: L("অন্যান্য", "Other") },
    { to: "/notifications", i: "🔔", t: L("নোটিফিকেশন", "Notifications") },
    { to: "/profile", i: "👤", t: L("আমার প্রোফাইল", "My profile") },
  ];
  return [
    { sec: L("মূল", "Main") },
    { to: "/dashboard", i: "◧", t: L("ড্যাশবোর্ড", "Dashboard") },
    { to: "/orders/new", i: "＋", t: L("নতুন অর্ডার", "New order") },
    { to: "/orders", i: "🧾", t: L("আমার অর্ডার", "My orders") },
    { to: "/invoices", i: "📄", t: L("ইনভয়েস", "Invoices") },
    { to: "/payments", i: "💳", t: L("কালেকশন", "Collections") },
    { to: "/customers", i: "🏪", t: L("আমার কাস্টমার", "My customers") },
    { to: "/products", i: "📦", t: L("স্টক দেখুন", "Stock") },
    { sec: L("অন্যান্য", "Other") },
    { to: "/notifications", i: "🔔", t: L("নোটিফিকেশন", "Notifications") },
    { to: "/profile", i: "👤", t: L("আমার প্রোফাইল", "My profile") },
  ];
}
function bottomItems() {
  if (isAdmin()) return [
    { to: "/dashboard", i: "◧", t: L("হোম", "Home") },
    { to: "/orders", i: "🧾", t: L("অর্ডার", "Orders") },
    { to: "/orders/new", i: "＋", t: L("বিক্রি", "Sell"), fab: true },
    { to: "/payments", i: "💳", t: L("কালেকশন", "Collect") },
    { menu: true, i: "☰", t: L("মেনু", "Menu") },
  ];
  if (isCustomer()) return [
    { to: "/dashboard", i: "◧", t: L("হোম", "Home") },
    { to: "/my-account", i: "🧾", t: L("ইনভয়েস", "Invoices") },
    { to: "/my-order", i: "＋", t: L("অর্ডার", "Order"), fab: true },
    { to: "/my-pay", i: "💳", t: L("পেমেন্ট", "Pay") },
    { menu: true, i: "☰", t: L("মেনু", "Menu") },
  ];
  return [
    { to: "/dashboard", i: "◧", t: L("হোম", "Home") },
    { to: "/customers", i: "🏪", t: L("কাস্টমার", "Shops") },
    { to: "/orders/new", i: "＋", t: L("অর্ডার", "Order"), fab: true },
    { to: "/payments", i: "💳", t: L("কালেকশন", "Collect") },
    { menu: true, i: "☰", t: L("মেনু", "Menu") },
  ];
}

const counts = { orders: 0, payments: 0, srs: 0, notif: 0 };
let countUnsubs = [];
function startCounters() {
  countUnsubs.forEach((u) => u()); countUnsubs = []; counts._init = false;
  const me = store.user.uid;
  const to = isAdmin() ? "admin" : me;
  countUnsubs.push(onSnapshot(query(collection(db, "notifications"), where("to", "==", to), where("read", "==", false), limit(99)),
    (s) => {
      // অ্যাপ খোলা কিন্তু অন্য ট্যাবে থাকলে ফোন/কম্পিউটারে নোটিফিকেশন দেখাই (ফ্রি, সার্ভার ছাড়া)
      s.docChanges().forEach((ch) => {
        if (ch.type !== "added" || ch.doc.metadata.hasPendingWrites || counts._init !== true) return;
        const n = ch.doc.data();
        if (document.hidden && "Notification" in window && Notification.permission === "granted") {
          try { new Notification(n.title, { body: n.body || "", icon: "/icons/icon-192.png", tag: ch.doc.id }); } catch {}
        } else toast("🔔 " + n.title);
      });
      counts._init = true; counts.notif = s.size; paintCounts();
    }, () => {}));
  if (isAdmin()) {
    countUnsubs.push(onSnapshot(query(collection(db, "orders"), where("status", "==", "pending"), limit(99)), (s) => { counts.orders = s.size; paintCounts(); }, () => {}));
    countUnsubs.push(onSnapshot(query(collection(db, "users"), where("status", "==", "pending"), limit(99)), (s) => { counts.srs = s.size; paintCounts(); }, () => {}));
  }
}
function paintCounts() {
  $$("[data-cnt]").forEach((el) => { const n = counts[el.dataset.cnt] || 0; el.textContent = n > 98 ? "99+" : n; el.classList.toggle("hide", !n); });
}

let layoutBuilt = false;
function buildLayout() {
  const p = store.profile, s = store.settings;
  const root = $("#root");
  root.innerHTML = `
  <div class="app">
    <aside class="sidebar" id="sidebar">
      <div class="side-brand">
        <span id="sb-logo">${logoHTML(40)}</span>
        <div><div class="nm" id="sb-name">${esc(getLang() === "en" ? s.nameEn : s.nameBn)}</div><div class="sub">ERP · ${isAdmin() ? "SUPER ADMIN" : isCustomer() ? "CUSTOMER" : "SALES REP"}</div></div>
      </div>
      <nav class="side-nav" id="side-nav"></nav>
      <div class="side-foot">
        <a href="#/profile" id="sb-av">${p.photo ? `<img class="avatar" src="${p.photo}" alt="">` : `<span class="avatar">${esc(initials(p.name))}</span>`}</a>
        <div style="flex:1;min-width:0"><div id="sb-uname" style="color:#fff;font-weight:600;font-size:.88rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.name)}</div>
        <div class="tiny" style="color:#8fb3a5">${esc(p.email || "")}</div></div>
        <button class="icon-btn" id="logout-btn" title="${L("লগআউট", "Logout")}" style="color:#cfe1da">⎋</button>
      </div>
    </aside>
    <div class="scrim" id="scrim"></div>
    <div class="main">
      <div id="net" class="net-banner hide">${L("ইন্টারনেট নেই — কাজ ফোনে জমা থাকবে, নেট এলে পাঠানো হবে", "Offline — changes will sync when online")}</div>
      <header class="topbar">
        <button class="icon-btn menu-btn" id="menu-btn" aria-label="menu">☰</button>
        <div class="ttl" id="page-title"></div>
        <span id="track-ind" class="badge badge-green hide" title="${L("লোকেশন শেয়ার চালু", "Location sharing on")}">📍 ${L("কাজ চলছে", "On duty")}</span>
        <button class="lang-switch" id="lang-btn">${getLang() === "bn" ? "EN" : "বাং"}</button>
        <a class="icon-btn" href="#/notifications" aria-label="notifications">🔔<span class="dot-cnt hide" data-cnt="notif"></span></a>
      </header>
      <main class="content" id="view"></main>
    </div>
    <nav class="bottom-nav" id="bottom-nav"></nav>
  </div>`;
  $("#logout-btn").onclick = async () => { await signOut(auth); go("/login"); };
  const closeMenu = () => { $("#sidebar").classList.remove("open"); $("#scrim").classList.remove("open"); };
  $("#menu-btn").onclick = () => { $("#sidebar").classList.add("open"); $("#scrim").classList.add("open"); };
  $("#scrim").onclick = closeMenu;
  $("#side-nav").addEventListener("click", (e) => { if (e.target.closest("a")) closeMenu(); });
  $("#lang-btn").onclick = () => { setLang(getLang() === "bn" ? "en" : "bn"); layoutBuilt = false; router(); };
  window.addEventListener("online", net); window.addEventListener("offline", net); net();
  renderNav();
  layoutBuilt = true;
  startCounters();
}
function net() { const n = $("#net"); if (n) n.classList.toggle("hide", navigator.onLine); }
function renderNav() {
  const cur = (location.hash.replace(/^#/, "") || "/dashboard").split("?")[0];
  const items = navItems();
  const isOn = (to) => cur === to || (to !== "/dashboard" && to !== "/orders/new" && cur.startsWith(to + "/") && !(to === "/orders" && cur === "/orders/new"));
  $("#side-nav").innerHTML = items.map((it) => it.sec ? `<div class="nav-sec">${it.sec}</div>` :
    `<a class="nav-a ${isOn(it.to) ? "on" : ""}" href="#${it.to}"><span class="i">${it.i}</span>${it.t}${it.cnt ? `<span class="cnt hide" data-cnt="${it.cnt}"></span>` : ""}</a>`).join("");
  $("#bottom-nav").innerHTML = bottomItems().map((it) => it.menu
    ? `<a href="javascript:void 0" id="bn-menu"><span class="i">${it.i}</span>${it.t}</a>`
    : `<a href="#${it.to}" class="${it.fab ? "fab" : ""} ${cur === it.to ? "on" : ""}"><span class="i">${it.i}</span>${it.t}</a>`).join("");
  const bm = $("#bn-menu"); if (bm) bm.onclick = () => { $("#sidebar").classList.add("open"); $("#scrim").classList.add("open"); };
  paintCounts();
}
export function setTitle(t) { const el = $("#page-title"); if (el) el.textContent = t; }

// ===== রাউটার =====
let cleanup = null, routeSeq = 0;
async function router() {
  if (window.__holdRoute || store.user === undefined) return;
  const seq = ++routeSeq;
  // পাতা বদলালে খোলা মোডাল বন্ধ
  document.querySelectorAll(".modal-wrap").forEach((m) => m.remove());
  document.body.classList.remove("no-scroll");
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  const r = matchRoute(location.hash || "#/dashboard");
  const loggedIn = !!store.user;
  const p = store.profile;

  if (!r) return go(loggedIn ? "/dashboard" : "/login");
  if (r.role === "public") {
    if (loggedIn && p && p.status === "active") return go("/dashboard");
    layoutBuilt = false;
    return mountPage(r, $("#root"), seq);
  }
  if (!loggedIn) return go("/login");
  if (!p || p.status !== "active") {
    if (r.page !== "pending") return go("/pending");
    layoutBuilt = false;
    return mountPage(r, $("#root"), seq);
  }
  if (r.page === "pending") return go("/dashboard");
  // কাস্টমার শুধু নিজের পাতাগুলোতে; বাকি সব পাতা তার জন্য বন্ধ
  if (isCustomer()) {
    if (!CUSTOMER_PAGES.includes(r.page)) return go("/dashboard");
  } else if (r.role === "customer") {
    return go("/dashboard");
  }
  if (r.role === "admin" && !isAdmin()) { toast(L("এই পাতা শুধু Super Admin-এর জন্য", "Super Admin only"), "err"); return go("/dashboard"); }
  if (r.role === "sr" && !isSR()) return go("/dashboard");
  if (!layoutBuilt || !$("#view")) buildLayout(); else renderNav();
  const view = $("#view");
  view.style.animation = "none"; void view.offsetWidth; view.style.animation = "";
  return mountPage(r, view, seq);
}

async function mountPage(r, el, seq) {
  el.innerHTML = `<div class="loading-page"><span class="spinner dark" style="width:30px;height:30px"></span></div>`;
  try {
    const mod = await import(`./pages/${r.page}.js`);
    if (seq !== routeSeq) return;
    window.scrollTo(0, 0);
    const res = await mod.default({ el, params: r.params, setTitle, go, qs });
    if (seq !== routeSeq) { if (typeof res === "function") res(); return; }
    if (typeof res === "function") cleanup = res;
  } catch (e) {
    console.error(e);
    el.innerHTML = `<div class="card"><div class="notice notice-red">⚠ ${esc(errMsg(e))}</div></div>`;
  }
}

// ===== লোকেশন শেয়ার (শুধু SR "কাজ শুরু" করলে, অ্যাপ খোলা থাকা অবস্থায়) =====
let watchId = null, lastSent = 0;
export function startDuty() {
  if (!navigator.geolocation) return toast(L("এই ফোনে GPS নেই", "GPS not available"), "err");
  if (watchId != null) return;
  watchId = navigator.geolocation.watchPosition(async (pos) => {
    $("#track-ind")?.classList.remove("hide");
    if (Date.now() - lastSent < 3 * 60 * 1000) return;
    lastSent = Date.now();
    try {
      await updateDoc(doc(db, "users", store.user.uid), {
        lastLocation: { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: Math.round(pos.coords.accuracy), at: serverTimestamp() },
        onDuty: true,
      });
    } catch (e) { console.warn(e); }
  }, (err) => { toast(L("লোকেশন পাওয়া যায়নি: ", "Location error: ") + err.message, "err"); }, { enableHighAccuracy: true, maximumAge: 60000, timeout: 30000 });
  localStorage.removeItem("be_duty_paused");
}
// pause=true হলে SR নিজে "আজকের মতো বন্ধ" করেছে — পরের অ্যাপ-ওপেনে আবার চালু হবে না যতক্ষণ না আবার চালু করে।
// লগআউট/স্থগিতের সময় pause ছাড়া শুধু watch বন্ধ হয়।
export async function stopDuty(pause = false) {
  if (watchId != null) navigator.geolocation.clearWatch(watchId);
  watchId = null; lastSent = 0;
  if (pause) localStorage.setItem("be_duty_paused", "1");
  $("#track-ind")?.classList.add("hide");
  try { await updateDoc(doc(db, "users", store.user.uid), { onDuty: false, dutyEndedAt: serverTimestamp() }); } catch {}
}
export const onDuty = () => watchId != null;

// ===== চালু =====
setLang(localStorage.getItem("be_lang") || "bn");
startSettingsListener();
subscribe((what) => {
  if (what === "profile" && layoutBuilt && store.profile) {
    const p = store.profile;
    const n = $("#sb-uname"); if (n) n.textContent = p.name || "";
    const av = $("#sb-av"); if (av) av.innerHTML = p.photo ? `<img class="avatar" src="${p.photo}" alt="">` : `<span class="avatar">${esc(initials(p.name))}</span>`;
  }
  if ((what === "settings" || what === "logo") && layoutBuilt) {
    const s = store.settings;
    const n = $("#sb-name"); if (n) n.textContent = getLang() === "en" ? s.nameEn : s.nameBn;
    const lg = $("#sb-logo"); if (lg) lg.innerHTML = logoHTML(40);
  }
});

let profileUnsub = null, firstRoute = true;

// ===== Super Admin =====
// কে Super Admin তা ঠিক হয় firestore.rules-এর ADMIN তালিকা (UID বা ইমেইল) থেকে।
// লগইনের পর অ্যাপ নিজে থেকে প্রোফাইলটাকে Super Admin হিসেবে লেখার চেষ্টা করে —
// rules-এর তালিকায় থাকলে সফল হয়, না থাকলে Firebase নিজেই আটকে দেয়।
let claimTried = null, verifiedFor = null;
async function tryClaimAdmin(user, existing) {
  try {
    const data = { role: "super_admin", status: "active", email: (user.email || "").toLowerCase(), adminSince: existing?.adminSince || serverTimestamp() };
    if (!existing?.name) data.name = user.displayName || (user.email || "Admin").split("@")[0];
    if (!existing) { data.createdAt = serverTimestamp(); data.cashInHand = 0; }
    await setDoc(doc(db, "users", user.uid), data, { merge: true });
    return true;
  } catch (e) { return false; }
}
/** প্রোফাইলে super_admin লেখা থাকলেও rules-এর তালিকা থেকে বাদ পড়লে আর অ্যাডমিন নয় */
async function verifyAdmin() {
  try { await getDoc(doc(db, "counters", "invoice")); return true; }
  catch (e) { return e.code !== "permission-denied"; }
}

onAuthStateChanged(auth, (user) => {
  store.user = user;
  if (profileUnsub) { profileUnsub(); profileUnsub = null; }
  countUnsubs.forEach((u) => u()); countUnsubs = [];
  claimTried = null; verifiedFor = null;
  if (!user) {
    store.profile = null; layoutBuilt = false;
    if (onDuty()) stopDuty();
    router(); firstRoute = false; return;
  }
  profileUnsub = onSnapshot(doc(db, "users", user.uid), async (snap) => {
    let prof = snap.exists() ? { id: snap.id, ...snap.data() } : null;
    // Super Admin তালিকায় আছেন কিনা একবার চেষ্টা করে দেখি (রেজিস্ট্রেশন চলাকালীন নয়)
    if ((!prof || prof.role !== "super_admin") && claimTried !== user.uid && !window.__holdRoute) {
      claimTried = user.uid;
      if (await tryClaimAdmin(user, prof)) return; // সফল হলে snapshot আবার আসবে
    }
    if (prof?.role === "super_admin" && prof.status === "active") {
      if (verifiedFor !== user.uid) {
        if (!(await verifyAdmin())) prof = { ...prof, status: "admin_revoked" };
        else verifiedFor = user.uid;
      }
    }
    const prev = store.profile;
    store.profile = prof;
    emit("profile");
    const statusChanged = !prev || prev.status !== prof?.status || prev.role !== prof?.role;
    if (statusChanged || firstRoute) {
      layoutBuilt = false; firstRoute = false;
      // সক্রিয় SR অ্যাপ খুললে কাজের লোকেশন নিজে থেকে চালু হয় (ব্যাজে "কাজ চলছে" দেখা যায়; রেজিস্ট্রেশনে সম্মতি নেওয়া আছে)।
      // SR চাইলে প্রোফাইল থেকে সাময়িক বন্ধ করতে পারে ("আজকের মতো বন্ধ") — পরে অ্যাপ খুললে আবার চালু হবে।
      if (prof?.status === "active" && prof.role === "sr" && localStorage.getItem("be_duty_paused") !== "1") startDuty();
      if (prof && prof.status !== "active" && onDuty()) stopDuty();
      if (prof?.status === "active") recordSession(); // স্বচ্ছ ডিভাইস রেকর্ড (ইউজার নিজে ও Super Admin দেখে)
      router();
    }
  }, (e) => {
    console.warn("profile", e);
    store.profile = null; router();
  });
});
window.addEventListener("hashchange", () => router());

if ("serviceWorker" in navigator && location.protocol === "https:") {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
let deferredPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredPrompt = e; emit("installable"); });
export const canInstall = () => !!deferredPrompt;
export async function promptInstall() { if (!deferredPrompt) return; deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; }
