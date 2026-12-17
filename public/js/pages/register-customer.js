import { auth, db, createUserWithEmailAndPassword, updateProfile, doc, setDoc, serverTimestamp } from "../firebase.js";
import { authShell, bindAuthShell } from "./login.js";
import { L, esc, $, toast, errMsg, normalizeBDMobile } from "../utils.js";
import { notify, validateInvite } from "../data.js";

export default function render({ el }) {
  let unsub = null;
  const d = {};
  const v = (k) => esc(d[k] || "");
  const f = (k, label, type = "text", req = false, extra = "") =>
    `<div class="field"><label class="${req ? "req" : ""}">${label}</label><input class="input" data-k="${k}" type="${type}" value="${v(k)}" ${extra}></div>`;

  const paint = () => {
    if (unsub) unsub();
    el.innerHTML = authShell(`
      <a href="#/login" class="small">← ${L("লগইনে ফিরুন", "Back to login")}</a>
      <h1 style="margin:8px 0 4px">${L("কাস্টমার অ্যাকাউন্ট তৈরি", "Create customer account")}</h1>
      <p class="muted small">${L("নিজের দোকানের ইনভয়েস, বকেয়া ও লেনদেন দেখুন; অর্ডার ও পেমেন্ট জানান।", "See your shop's invoices, dues & ledger; place orders and report payments.")}</p>
      <form id="rf" novalidate>
        ${f("name", L("আপনার নাম", "Your name"), "text", true)}
        ${f("phone", L("মোবাইল নম্বর", "Mobile number"), "tel", true, 'inputmode="tel" placeholder="01XXXXXXXXX"')}
        ${f("email", L("ইমেইল (লগইনের জন্য)", "Email (for login)"), "email", true, 'autocomplete="username"')}
        <div class="grid g2">${f("password", L("পাসওয়ার্ড", "Password"), "password", true, 'minlength="6" autocomplete="new-password"')}${f("password2", L("আবার পাসওয়ার্ড", "Confirm password"), "password", true, 'minlength="6" autocomplete="new-password"')}</div>
        ${f("code", L("অ্যাক্সেস কোড (অফিস দিয়ে থাকলে)", "Access code (if the office gave one)"), "text", false, 'style="text-transform:uppercase" placeholder="XXXXXXX"')}
        <div class="notice notice-blue small mb">ℹ ${L("কোড থাকলে সরাসরি আপনার দোকানে যুক্ত হয়ে যাবেন। কোড না থাকলে অ্যাকাউন্ট তৈরি হবে এবং অফিস (Super Admin) অনুমোদন করে আপনার দোকানে যুক্ত করবে।", "With a code you're linked to your shop instantly. Without one, your account is created and the office (Super Admin) approves and links it to your shop.")}</div>
        <label class="check mb"><input type="checkbox" id="agree"> ${L("তথ্য সঠিক এবং আমি এই দোকানের মালিক/প্রতিনিধি", "The info is correct and I represent this shop")}</label>
        <button class="btn btn-primary btn-block" id="next" type="submit">${L("অ্যাকাউন্ট তৈরি করুন", "Create account")}</button>
      </form>`);
    unsub = bindAuthShell(el, paint);
    $("#rf", el).onsubmit = async (e) => {
      e.preventDefault();
      ["name", "phone", "email", "password", "password2", "code"].forEach((k) => { d[k] = $(`[data-k=${k}]`, el)?.value || ""; });
      if (!d.name.trim()) return toast(L("নাম লিখুন", "Enter your name"), "err");
      if (!normalizeBDMobile(d.phone)) return toast(L("সঠিক মোবাইল নম্বর দিন", "Enter a valid mobile"), "err");
      if (!/^\S+@\S+\.\S+$/.test(d.email || "")) return toast(L("সঠিক ইমেইল দিন", "Enter a valid email"), "err");
      if ((d.password || "").length < 6) return toast(L("পাসওয়ার্ড কমপক্ষে ৬ অক্ষর", "Password min 6 chars"), "err");
      if (d.password !== d.password2) return toast(L("দুইটি পাসওয়ার্ড মিলছে না", "Passwords do not match"), "err");
      if (!$("#agree", el).checked) return toast(L("সম্মতির ঘরে টিক দিন", "Please tick the agreement"), "err");

      const b = $("#next", el); b.disabled = true; b.innerHTML = `<span class="spinner"></span>`;
      window.__holdRoute = true;
      try {
        const cred = auth.currentUser ? { user: auth.currentUser } : await createUserWithEmailAndPassword(auth, d.email.trim(), d.password);
        await updateProfile(cred.user, { displayName: d.name.trim() });
        // সাইন-ইন হওয়ার পর কোড যাচাই (কোড থাকলে সরাসরি লিংক + active)
        let invite = null;
        if (d.code.trim()) { try { invite = await validateInvite(d.code); } catch { invite = null; } }
        const base = { role: "customer", name: d.name.trim(), phone: normalizeBDMobile(d.phone), email: d.email.trim().toLowerCase(), createdAt: serverTimestamp() };
        if (invite) {
          await setDoc(doc(db, "users", cred.user.uid), { ...base, status: "active", customerId: invite.customerId, inviteCode: invite.code });
          await notify("admin", L("কাস্টমার অ্যাকাউন্ট চালু (কোড)", "Customer account activated (code)"), d.name.trim(), "#/customer-accounts");
          window.__holdRoute = false;
          location.hash = "#/dashboard";
          return;
        }
        // কোড নেই/ভুল → pending, অফিস অনুমোদন করবে
        await setDoc(doc(db, "users", cred.user.uid), { ...base, status: "pending" });
        await notify("admin", L("নতুন কাস্টমার অ্যাকাউন্টের আবেদন", "New customer account request"), d.name.trim() + (d.code.trim() ? L(" (কোড মেলেনি)", " (code invalid)") : ""), "#/customer-accounts");
        window.__holdRoute = false;
        el.innerHTML = authShell(`<div class="center">
          <div style="font-size:3rem">✅</div>
          <h2>${L("আবেদন জমা হয়েছে", "Request submitted")}</h2>
          <p>${d.code.trim() ? L("আপনার কোডটি মেলেনি, তাই অ্যাকাউন্টটি অনুমোদনের জন্য অফিসে পাঠানো হয়েছে।", "Your code didn't match, so the account was sent to the office for approval.") : L("অফিস (Super Admin) অনুমোদন করে আপনার দোকানে যুক্ত করবে। অনুমোদন হলে এই পাতা নিজে থেকেই ড্যাশবোর্ডে যাবে।", "The office (Super Admin) will approve and link it to your shop. This page opens your dashboard automatically once approved.")}</p>
          <a class="btn btn-primary" href="#/pending">${L("অবস্থা দেখুন", "Check status")}</a></div>`);
      } catch (err) {
        window.__holdRoute = false;
        toast(errMsg(err), "err"); b.disabled = false; b.textContent = L("অ্যাকাউন্ট তৈরি করুন", "Create account");
      }
    };
  };
  paint();
  return () => unsub && unsub();
}
