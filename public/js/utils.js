// ===== ভাষা =====
let LANG = localStorage.getItem("be_lang") || "bn";
export const getLang = () => LANG;
export function setLang(l) { LANG = l; localStorage.setItem("be_lang", l); document.documentElement.lang = l; }
/** L('বাংলা', 'English') — বর্তমান ভাষা অনুযায়ী লেখা দেয় */
export const L = (bn, en) => (LANG === "en" ? (en ?? bn) : bn);

// ===== সংখ্যা ও টাকা =====
const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
export const toBnDigits = (s) => String(s).replace(/[0-9]/g, (d) => BN_DIGITS[d]);
export const num = (s) => (LANG === "bn" ? toBnDigits(s) : String(s));

/** লাখ-কোটি পদ্ধতিতে কমা: 1,25,000 */
export function groupIN(n, decimals = 0) {
  const neg = n < 0; n = Math.abs(Number(n) || 0);
  let [i, d] = n.toFixed(decimals).split(".");
  let last3 = i.slice(-3), rest = i.slice(0, -3);
  if (rest) rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + ",";
  return (neg ? "-" : "") + rest + last3 + (d && Number(d) ? "." + d : "");
}
export const money = (n, withSymbol = true) => (withSymbol ? "৳" : "") + num(groupIN(round2(n), 2));
export const qtyFmt = (n) => num(groupIN(n, 2));
export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// ===== তারিখ =====
export function toDate(v) {
  if (!v) return null;
  if (v.toDate) return v.toDate();
  if (v instanceof Date) return v;
  if (typeof v === "number" || typeof v === "string") return new Date(v);
  if (v.seconds) return new Date(v.seconds * 1000);
  return null;
}
export function fmtDate(v, withTime = false) {
  const d = toDate(v); if (!d) return "—";
  const p = (x) => String(x).padStart(2, "0");
  let s = `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
  if (withTime) {
    let h = d.getHours(), ap = h >= 12 ? "PM" : "AM"; h = h % 12 || 12;
    s += ` ${p(h)}:${p(d.getMinutes())} ${ap}`;
  }
  return num(s);
}
export const startOfDay = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const startOfMonth = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), 1);
export const isoDay = (d = new Date()) => { const p = (x) => String(x).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

// ===== ফোন নম্বর =====
/** যেকোনো বাংলাদেশি মোবাইল → 01XXXXXXXXX, ভুল হলে null */
export function normalizeBDMobile(input) {
  if (!input) return null;
  let s = String(input).replace(/[০-৯]/g, (d) => BN_DIGITS.indexOf(d)).replace(/[^\d]/g, "");
  if (s.startsWith("00880")) s = s.slice(4);
  if (s.startsWith("880")) s = s.slice(2);
  if (s.length === 10 && s.startsWith("1")) s = "0" + s;
  return /^01[3-9]\d{8}$/.test(s) ? s : null;
}
/** WhatsApp-এর আন্তর্জাতিক ফরম্যাট: 8801XXXXXXXXX */
export const toWaNumber = (m) => { const n = normalizeBDMobile(m); return n ? "88" + n : null; };

// ===== HTML নিরাপদ করা =====
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ===== আইডি =====
export function randomId(len = 20) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const arr = new Uint32Array(len); crypto.getRandomValues(arr);
  return [...arr].map((x) => chars[x % chars.length]).join("");
}

// ===== টোস্ট =====
export function toast(msg, type = "ok") {
  let box = $("#toasts");
  if (!box) { box = document.createElement("div"); box.id = "toasts"; document.body.appendChild(box); }
  const t = document.createElement("div");
  t.className = `toast toast-${type}`;
  t.innerHTML = `<span class="toast-dot"></span><span>${esc(msg)}</span>`;
  box.appendChild(t);
  requestAnimationFrame(() => t.classList.add("show"));
  setTimeout(() => { t.classList.remove("show"); setTimeout(() => t.remove(), 300); }, type === "err" ? 5200 : 3200);
}
export function errMsg(e) {
  const code = e?.code || "";
  const map = {
    "auth/invalid-credential": L("ইমেইল বা পাসওয়ার্ড ভুল", "Wrong email or password"),
    "auth/wrong-password": L("পাসওয়ার্ড ভুল", "Wrong password"),
    "auth/user-not-found": L("এই ইমেইলে কোনো অ্যাকাউন্ট নেই", "No account with this email"),
    "auth/email-already-in-use": L("এই ইমেইলে আগেই অ্যাকাউন্ট আছে", "Email already in use"),
    "auth/weak-password": L("পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে", "Password must be at least 6 characters"),
    "auth/too-many-requests": L("অনেকবার চেষ্টা হয়েছে, একটু পরে চেষ্টা করুন", "Too many attempts, try later"),
    "auth/network-request-failed": L("ইন্টারনেট সংযোগ নেই", "No internet connection"),
    "permission-denied": L("এই কাজের অনুমতি নেই", "Permission denied"),
    "unavailable": L("সার্ভারে পৌঁছানো যাচ্ছে না — ইন্টারনেট দেখুন", "Server unreachable — check internet"),
    "resource-exhausted": L("আজকের ফ্রি সীমা শেষ — কাল আবার চলবে", "Daily free quota reached"),
    "failed-precondition": L("তথ্য প্রস্তুত হচ্ছে — একটু পরে আবার চেষ্টা করুন।", "Data is being prepared — please try again shortly."),
  };
  if (map[code]) return map[code];
  return e?.message || String(e);
}

// ===== মোডাল =====
export function openModal({ title, body, footer = "", size = "md", onClose } = {}) {
  const wrap = document.createElement("div");
  wrap.className = "modal-wrap";
  wrap.innerHTML = `<div class="modal modal-${size}" role="dialog" aria-modal="true">
    <div class="modal-head"><h3>${title || ""}</h3><button class="icon-btn" data-close aria-label="close">✕</button></div>
    <div class="modal-body">${body || ""}</div>
    ${footer ? `<div class="modal-foot">${footer}</div>` : ""}
  </div>`;
  document.body.appendChild(wrap);
  document.body.classList.add("no-scroll");
  requestAnimationFrame(() => wrap.classList.add("show"));
  const close = () => {
    wrap.classList.remove("show");
    setTimeout(() => { wrap.remove(); if (!$(".modal-wrap")) document.body.classList.remove("no-scroll"); }, 200);
    onClose && onClose();
  };
  wrap.addEventListener("click", (e) => { if (e.target === wrap || e.target.closest("[data-close]")) close(); });
  return { el: wrap, close, body: $(".modal-body", wrap), foot: $(".modal-foot", wrap) };
}
export function confirmBox(message, { okText, danger = false, input = null } = {}) {
  return new Promise((resolve) => {
    const m = openModal({
      title: L("নিশ্চিত করুন", "Please confirm"), size: "sm",
      body: `<p>${message}</p>${input ? `<textarea class="input" id="cb-input" rows="3" placeholder="${esc(input)}"></textarea>` : ""}`,
      footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button>
               <button class="btn ${danger ? "btn-danger" : "btn-primary"}" id="cb-ok">${okText || L("হ্যাঁ", "Yes")}</button>`,
      onClose: () => resolve(false),
    });
    $("#cb-ok", m.el).onclick = () => {
      const val = input ? $("#cb-input", m.el).value.trim() : true;
      resolve(input ? (val || "") : true);
      m.el.remove(); document.body.classList.remove("no-scroll");
    };
  });
}

// ===== ছবি ছোট করা (Firebase Storage ছাড়া, Firestore-এ রাখার জন্য) =====
/** বর্গাকার কেটে size×size করে WebP/JPEG dataURL দেয় (≈১৫–৩০ KB) */
export function compressImage(file, { size = 256, quality = 0.78, square = true, maxKB = 120 } = {}) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\/(jpeg|png|webp|gif|bmp)$/i.test(file.type)) return reject(new Error(L("শুধু JPG/PNG/WebP ছবি দিন", "Only JPG/PNG/WebP images")));
    if (file.size > 15 * 1024 * 1024) return reject(new Error(L("ছবি ১৫ MB-এর বেশি", "Image larger than 15 MB")));
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let sw = img.width, sh = img.height, sx = 0, sy = 0, tw, th;
      if (square) { const m = Math.min(sw, sh); sx = (sw - m) / 2; sy = (sh - m) / 2; sw = sh = m; tw = th = size; }
      else { const r = Math.min(1, size / Math.max(sw, sh)); tw = Math.round(sw * r); th = Math.round(sh * r); }
      const c = document.createElement("canvas"); c.width = tw; c.height = th;
      const ctx = c.getContext("2d");
      if (!square) { ctx.clearRect(0, 0, tw, th); } else { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, tw, th); }
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, tw, th);
      let q = quality, out = c.toDataURL("image/webp", q);
      if (!out.startsWith("data:image/webp")) out = c.toDataURL(square ? "image/jpeg" : "image/png", q);
      while (out.length * 0.75 > maxKB * 1024 && q > 0.35) { q -= 0.1; out = c.toDataURL("image/webp", q); }
      resolve(out);
    };
    img.onerror = () => reject(new Error(L("ছবি পড়া যায়নি", "Could not read image")));
    img.src = url;
  });
}

// ===== কথায় টাকা =====
const BN_WORDS = "শূন্য এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ এগারো বারো তেরো চৌদ্দ পনেরো ষোলো সতেরো আঠারো উনিশ বিশ একুশ বাইশ তেইশ চব্বিশ পঁচিশ ছাব্বিশ সাতাশ আটাশ ঊনত্রিশ ত্রিশ একত্রিশ বত্রিশ তেত্রিশ চৌত্রিশ পঁয়ত্রিশ ছত্রিশ সাঁইত্রিশ আটত্রিশ ঊনচল্লিশ চল্লিশ একচল্লিশ বিয়াল্লিশ তেতাল্লিশ চুয়াল্লিশ পঁয়তাল্লিশ ছেচল্লিশ সাতচল্লিশ আটচল্লিশ ঊনপঞ্চাশ পঞ্চাশ একান্ন বায়ান্ন তিপ্পান্ন চুয়ান্ন পঞ্চান্ন ছাপ্পান্ন সাতান্ন আটান্ন ঊনষাট ষাট একষট্টি বাষট্টি তেষট্টি চৌষট্টি পঁয়ষট্টি ছেষট্টি সাতষট্টি আটষট্টি ঊনসত্তর সত্তর একাত্তর বাহাত্তর তিয়াত্তর চুয়াত্তর পঁচাত্তর ছিয়াত্তর সাতাত্তর আটাত্তর ঊনআশি আশি একাশি বিরাশি তিরাশি চুরাশি পঁচাশি ছিয়াশি সাতাশি আটাশি ঊননব্বই নব্বই একানব্বই বিরানব্বই তিরানব্বই চুরানব্বই পঁচানব্বই ছিয়ানব্বই সাতানব্বই আটানব্বই নিরানব্বই".split(" ");
function bnWords(n) {
  n = Math.floor(n);
  if (n < 100) return BN_WORDS[n];
  const parts = [];
  const crore = Math.floor(n / 10000000); n %= 10000000;
  const lakh = Math.floor(n / 100000); n %= 100000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  const hundred = Math.floor(n / 100); n %= 100;
  if (crore) parts.push(bnWords(crore) + " কোটি");
  if (lakh) parts.push(BN_WORDS[lakh] + " লক্ষ");
  if (thousand) parts.push(BN_WORDS[thousand] + " হাজার");
  if (hundred) parts.push(BN_WORDS[hundred] + "শত");
  if (n) parts.push(BN_WORDS[n]);
  return parts.join(" ");
}
const EN_ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const EN_TENS = "  twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
function en99(n) { return n < 20 ? EN_ONES[n] : EN_TENS[Math.floor(n / 10)] + (n % 10 ? "-" + EN_ONES[n % 10] : ""); }
function enWords(n) {
  n = Math.floor(n);
  if (n < 100) return en99(n);
  const parts = [];
  const crore = Math.floor(n / 10000000); n %= 10000000;
  const lakh = Math.floor(n / 100000); n %= 100000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  const hundred = Math.floor(n / 100); n %= 100;
  if (crore) parts.push(enWords(crore) + " crore");
  if (lakh) parts.push(en99(lakh) + " lakh");
  if (thousand) parts.push(en99(thousand) + " thousand");
  if (hundred) parts.push(EN_ONES[hundred] + " hundred");
  if (n) parts.push(en99(n));
  return parts.join(" ");
}
export function amountInWords(amount, lang = LANG) {
  const a = Math.abs(round2(amount));
  const taka = Math.floor(a), paisa = Math.round((a - taka) * 100);
  if (lang === "en") {
    let s = enWords(taka) + " taka";
    if (paisa) s += " and " + en99(paisa) + " paisa";
    return s.charAt(0).toUpperCase() + s.slice(1) + " only";
  }
  let s = bnWords(taka) + " টাকা";
  if (paisa) s += " " + BN_WORDS[paisa] + " পয়সা";
  return s + " মাত্র";
}

// ===== বিবিধ =====
export const debounce = (fn, ms = 300) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const _scripts = {};
export function loadScript(src) {
  if (_scripts[src]) return _scripts[src];
  _scripts[src] = new Promise((res, rej) => {
    const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("Failed to load " + src));
    document.head.appendChild(s);
  });
  return _scripts[src];
}
export function downloadFile(name, content, type = "application/json") {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
export const initials = (name = "") => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0] || "").join("").toUpperCase() || "?";
export function statusBadge(st) {
  const map = {
    pending: ["amber", L("অপেক্ষমাণ", "Pending")], active: ["green", L("সক্রিয়", "Active")],
    suspended: ["red", L("স্থগিত", "Suspended")], rejected: ["red", L("বাতিল", "Rejected")],
    confirmed: ["blue", L("ডেলিভারি বাকি", "To deliver")], approved: ["blue", L("অনুমোদিত", "Approved")], dispatched: ["green", L("ডেলিভারি/ইনভয়েস", "Invoiced")],
    cancelled: ["gray", L("বাতিল", "Cancelled")], verified: ["green", L("যাচাইকৃত", "Verified")],
    needs_info: ["amber", L("তথ্য চাওয়া হয়েছে", "Info requested")], inactive: ["gray", L("নিষ্ক্রিয়", "Inactive")],
    deposited: ["blue", L("ব্যাংকে জমা", "Deposited")], cleared: ["green", L("ক্লিয়ার", "Cleared")], bounced: ["red", L("বাউন্স", "Bounced")],
    received: ["green", L("রিসিভ হয়েছে", "Received")], returning: ["amber", L("ফেরত — রিসিভের অপেক্ষায়", "Return — awaiting receipt")],
  };
  const [c, t] = map[st] || ["gray", st || "—"];
  return `<span class="badge badge-${c}">${t}</span>`;
}
export const PAY_METHODS = () => ({
  cash: L("ক্যাশ", "Cash"), bkash: "bKash", nagad: "Nagad", bank: L("ব্যাংক ট্রান্সফার", "Bank transfer"),
  cheque: L("চেক", "Cheque"), other: L("অন্যান্য", "Other"),
});
/** সম্ভাষণের জন্য নাম: "মোঃ রফিকুল বিশ্বাস" → "রফিকুল" */
export function firstName(name = "") {
  const skip = /^(মোঃ|মো:|মোহাম্মদ|মুহাম্মদ|মোসাঃ|মোছাঃ|md\.?|mohammad|muhammad|mst\.?|mrs?\.?)$/i;
  const parts = String(name).trim().split(/\s+/).filter((w) => !skip.test(w));
  return parts[0] || String(name).trim();
}
