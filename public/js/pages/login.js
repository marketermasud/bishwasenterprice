import { auth, signInWithEmailAndPassword, sendPasswordResetEmail } from "../firebase.js";
import { store, logoHTML, subscribe } from "../store.js";
import { L, esc, $, toast, errMsg, getLang, setLang } from "../utils.js";

export function authShell(inner) {
  const s = store.settings;
  return `
  <div class="auth">
    <section class="auth-hero">
      <div class="auth-brand">${logoHTML(58)}<div><div class="nm" data-biz="nameBn">${esc(s.nameBn)}</div><div class="en" data-biz="nameEn">${esc(s.nameEn)}</div></div></div>
      <div>
        <h2>${L("আপনার ব্যবসার প্রতিটি টাকার হিসাব, এক জায়গায়।", "Every taka of your business, in one place.")}</h2>
        <p class="lead" data-biz="tagline">${esc(s.tagline)}</p>
        <div class="auth-feats">
          <div>🧾 ${L("SR-এর অর্ডার থেকে এক ক্লিকে ইনভয়েস ও স্টক আপডেট", "Orders to invoices with live stock")}</div>
          <div>💳 ${L("যাচাই করা কালেকশন ও দোকানভিত্তিক বকেয়া খাতা", "Verified collections & shop ledgers")}</div>
          <div>📲 ${L("WhatsApp-এ সরাসরি কাস্টমারকে A4 ইনভয়েস", "A4 invoices straight to WhatsApp")}</div>
        </div>
      </div>
      <div class="small" style="opacity:.7">${esc(s.address || "")}${s.phone ? " · " + esc(s.phone) : ""}</div>
      <svg class="pipes" viewBox="0 0 600 160" preserveAspectRatio="none"><g fill="none" stroke="#fff" stroke-width="14" stroke-linecap="round"><path d="M-10 120 H220 Q250 120 250 90 V40 Q250 10 280 10 H620"/><path d="M-10 150 H380 Q410 150 410 120 V70 H620"/></g></svg>
    </section>
    <section class="auth-side">
      <div class="auth-card">
        <div class="row-between" style="margin-bottom:10px"><span></span><button class="lang-switch" id="auth-lang">${getLang() === "bn" ? "English" : "বাংলা"}</button></div>
        <div class="auth-mobile-brand">${logoHTML(64)}<div style="font-size:1.35rem;font-weight:700;color:var(--brand)" data-biz="nameBn">${esc(s.nameBn)}</div><div class="small muted" style="letter-spacing:.14em;font-weight:700" data-biz="nameEn">${esc(s.nameEn)}</div></div>
        ${inner}
      </div>
    </section>
  </div>`;
}
export function bindAuthShell(el, rerender) {
  $("#auth-lang", el).onclick = () => { setLang(getLang() === "bn" ? "en" : "bn"); rerender(); };
  return subscribe((w) => {
    if (w !== "settings" && w !== "logo") return;
    const s = store.settings;
    el.querySelectorAll("[data-biz]").forEach((n) => { n.textContent = s[n.dataset.biz] || ""; });
  });
}

export default function render({ el, go }) {
  let mode = "sr";
  let unsub = null;
  const paint = () => {
    if (unsub) unsub();
    el.innerHTML = authShell(`
      <h1 style="margin-bottom:4px">${L("স্বাগতম 👋", "Welcome 👋")}</h1>
      <p class="muted">${L("আপনার অ্যাকাউন্টে লগইন করুন", "Sign in to your account")}</p>
      <div class="seg" role="tablist">
        <button class="${mode === "sr" ? "on" : ""}" data-m="sr">${L("SR", "SR")}</button>
        <button class="${mode === "customer" ? "on" : ""}" data-m="customer">${L("কাস্টমার", "Customer")}</button>
        <button class="${mode === "admin" ? "on" : ""}" data-m="admin">${L("Super Admin", "Super Admin")}</button>
      </div>
      <form id="lf" autocomplete="on">
        <div class="field"><label for="em">${L("ইমেইল", "Email")}</label><input class="input" id="em" type="email" autocomplete="username" required></div>
        <div class="field"><label for="pw">${L("পাসওয়ার্ড", "Password")}</label>
          <div style="position:relative"><input class="input" id="pw" type="password" autocomplete="current-password" required minlength="6">
          <button type="button" class="icon-btn" id="pw-eye" style="position:absolute;right:3px;top:3px" aria-label="show">👁</button></div></div>
        <div class="row-between mb"><span></span><a href="javascript:void 0" id="forgot" class="small">${L("পাসওয়ার্ড ভুলে গেছেন?", "Forgot password?")}</a></div>
        <button class="btn btn-primary btn-block" id="lbtn" type="submit">${mode === "admin" ? L("Super Admin হিসেবে লগইন", "Sign in as Super Admin") : L("লগইন", "Sign in")}</button>
      </form>
      ${mode === "sr" ? `<div class="divider"></div>
      <p class="center" style="margin:0">${L("অ্যাকাউন্ট নেই?", "Don't have an account?")} <a href="#/register" style="font-weight:700">${L("SR অ্যাকাউন্ট তৈরি করুন", "Create SR account")}</a></p>` :
      mode === "customer" ? `<div class="divider"></div>
      <p class="center" style="margin:0">${L("অ্যাকাউন্ট নেই?", "Don't have an account?")} <a href="#/register-customer" style="font-weight:700">${L("কাস্টমার অ্যাকাউন্ট তৈরি করুন", "Create customer account")}</a></p>` :
      `<p class="small muted center mt">${L("Super Admin অ্যাকাউন্ট পাবলিকভাবে তৈরি করা যায় না।", "Super Admin accounts cannot be created publicly.")}</p>`}
    `);
    unsub = bindAuthShell(el, paint);
    el.querySelectorAll("[data-m]").forEach((b) => (b.onclick = () => { mode = b.dataset.m; paint(); }));
    $("#pw-eye", el).onclick = () => { const p = $("#pw", el); p.type = p.type === "password" ? "text" : "password"; };
    $("#forgot", el).onclick = async () => {
      const em = $("#em", el).value.trim();
      if (!em) return toast(L("আগে ইমেইল লিখুন", "Type your email first"), "warn");
      try { await sendPasswordResetEmail(auth, em); toast(L("পাসওয়ার্ড রিসেট লিংক ইমেইলে পাঠানো হয়েছে", "Reset link sent to your email")); }
      catch (e) { toast(errMsg(e), "err"); }
    };
    $("#lf", el).onsubmit = async (e) => {
      e.preventDefault();
      const b = $("#lbtn", el); b.disabled = true; b.innerHTML = `<span class="spinner"></span>`;
      try {
        await signInWithEmailAndPassword(auth, $("#em", el).value.trim(), $("#pw", el).value);
        // রোল অনুযায়ী রিডাইরেক্ট app.js নিজে করবে
        location.hash = "#/dashboard";
      } catch (err) {
        toast(errMsg(err), "err"); b.disabled = false; b.textContent = L("লগইন", "Sign in");
      }
    };
  };
  paint();
  return () => unsub && unsub();
}
