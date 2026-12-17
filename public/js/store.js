// অ্যাপের কেন্দ্রীয় অবস্থা: লগইন করা ইউজার, তার প্রোফাইল, ব্যবসার সেটিংস (real-time)
import { db, doc, onSnapshot } from "./firebase.js";

export const DEFAULT_SETTINGS = {
  nameBn: "বিশ্বাস এন্টারপ্রাইজ",
  nameEn: "BISHWAS ENTERPRISE",
  tagline: "পিভিসি ও ইউপিভিসি পাইপ, ফিটিংস ও স্যানিটারি সামগ্রীর বিশ্বস্ত পরিবেশক",
  address: "পাবনা, বাংলাদেশ",
  phone: "",
  phone2: "",
  email: "",
  website: "",
  bin: "",
  vatMode: false,
  vatRate: 15,
  invoicePrefix: "BE",
  invoiceFooter: "ক্রয়ের জন্য ধন্যবাদ। বিক্রিত মাল ফেরত নেওয়া হয় না (ত্রুটিপূর্ণ ছাড়া)।",
  paymentInfo: "",
  currency: "BDT",
  defaultLang: "bn",
  workingHours: "সকাল ৯টা – রাত ৮টা",
  description: "",
  appUrl: "",
  maxDiscountPct: 5,
};

const state = {
  user: undefined,     // Firebase auth user (undefined = এখনও জানা যায়নি)
  profile: null,       // users/{uid} ডক
  settings: { ...DEFAULT_SETTINGS },
  logo: null,          // dataURL — অ্যাপ/ব্র্যান্ড লোগো (সব পাতায়)
  invoiceLogo: null,   // dataURL — শুধু ইনভয়েসে বসে (না থাকলে logo ব্যবহার হয়)
};
const subs = new Set();
export const store = state;
export function subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }
export function emit(what) { subs.forEach((fn) => { try { fn(what, state); } catch (e) { console.error(e); } }); }

export const isAdmin = () => state.profile?.role === "super_admin" && state.profile?.status === "active";
export const isSR = () => state.profile?.role === "sr" && state.profile?.status === "active";
export const isCustomer = () => state.profile?.role === "customer" && state.profile?.status === "active";
export const uid = () => state.user?.uid;

// ব্যবসার সেটিংস ও লোগো — সবার জন্য real-time
let settingsStarted = false;
export function startSettingsListener() {
  if (settingsStarted) return; settingsStarted = true;
  onSnapshot(doc(db, "settings", "business"), (snap) => {
    state.settings = { ...DEFAULT_SETTINGS, ...(snap.exists() ? snap.data() : {}) };
    applyBranding(); emit("settings");
  }, (e) => console.warn("settings", e.code));
  onSnapshot(doc(db, "settings", "logo"), (snap) => {
    state.logo = snap.exists() ? snap.data().data || null : null;
    state.invoiceLogo = snap.exists() ? snap.data().invoice || null : null;
    applyBranding(); emit("logo");
  }, (e) => console.warn("logo", e.code));
}

export function logoHTML(size = 44) {
  const s = state.settings;
  if (state.logo) return `<img class="logo-img" src="${state.logo}" alt="logo" style="width:${size}px;height:${size}px">`;
  const ch = (s.nameBn || "বি").trim().charAt(0) || "বি";
  return `<span class="logo-mark" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.5)}px">${ch}</span>`;
}

function applyBranding() {
  const s = state.settings;
  document.title = `${s.nameEn || s.nameBn} — ERP`;
  if (state.logo) {
    let l = document.querySelector("link[rel=icon]");
    if (l) l.href = state.logo;
  }
}
