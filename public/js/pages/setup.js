// প্রথমবার চালু: একবারই Super Admin তৈরি করা যায়। এরপর এই পাতা নিজে থেকে বন্ধ হয়ে যায়
// (firestore.rules-এ settings/setup ডক একবার তৈরি হলে আর বদলানো যায় না)।
import { auth, db, createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile, doc, getDoc, writeBatch, serverTimestamp } from "../firebase.js";
import { authShell, bindAuthShell } from "./login.js";
import { DEFAULT_SETTINGS } from "../store.js";
import { L, $, toast, errMsg, normalizeBDMobile } from "../utils.js";

export default async function render({ el }) {
  let unsub = null;
  let done = false;
  try { done = (await getDoc(doc(db, "settings", "setup"))).exists(); } catch (e) { done = false; }
  const paint = () => {
    if (unsub) unsub();
    el.innerHTML = authShell(done ? `
      <div class="center"><div style="font-size:2.6rem">🔒</div>
      <h2>${L("সেটআপ আগেই সম্পন্ন", "Setup already completed")}</h2>
      <p class="muted">${L("Super Admin আগেই তৈরি করা হয়েছে। নিরাপত্তার জন্য এই পাতা এখন বন্ধ।", "A Super Admin already exists. This page is locked.")}</p>
      <a class="btn btn-primary" href="#/login">${L("লগইন পাতায় যান", "Go to login")}</a></div>` : `
      <h1 style="margin-bottom:4px">${L("প্রথমবার সেটআপ", "First-time setup")}</h1>
      <p class="muted small">${L("এখানে একবারই মালিকের (Super Admin) অ্যাকাউন্ট তৈরি হবে। ওয়েবসাইট লাইভ করার সাথে সাথেই এটা করে ফেলুন।", "Create the owner (Super Admin) account once. Do this right after going live.")}</p>
      <form id="sf">
        <div class="field"><label class="req">${L("আপনার নাম", "Your name")}</label><input class="input" id="nm" required></div>
        <div class="field"><label class="req">${L("মোবাইল", "Mobile")}</label><input class="input" id="ph" type="tel" required placeholder="01XXXXXXXXX"></div>
        <div class="field"><label class="req">${L("ইমেইল", "Email")}</label><input class="input" id="em" type="email" required autocomplete="username"></div>
        <div class="field"><label class="req">${L("পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)", "Password (min 8)")}</label><input class="input" id="pw" type="password" minlength="8" required autocomplete="new-password"></div>
        <button class="btn btn-primary btn-block" id="sb">${L("Super Admin তৈরি করুন", "Create Super Admin")}</button>
      </form>`);
    unsub = bindAuthShell(el, paint);
    const f = $("#sf", el);
    if (!f) return;
    f.onsubmit = async (e) => {
      e.preventDefault();
      const name = $("#nm", el).value.trim(), phone = normalizeBDMobile($("#ph", el).value), email = $("#em", el).value.trim(), pw = $("#pw", el).value;
      if (!name || !phone) return toast(L("নাম ও সঠিক মোবাইল দিন", "Enter name and valid mobile"), "err");
      if (pw.length < 8) return toast(L("পাসওয়ার্ড কমপক্ষে ৮ অক্ষর", "Password min 8 chars"), "err");
      const b = $("#sb", el); b.disabled = true; b.innerHTML = `<span class="spinner"></span>`;
      window.__holdRoute = true;
      try {
        let cred;
        try { cred = await createUserWithEmailAndPassword(auth, email, pw); }
        catch (err) { if (err.code === "auth/email-already-in-use") cred = await signInWithEmailAndPassword(auth, email, pw); else throw err; }
        await updateProfile(cred.user, { displayName: name });
        const uid = cred.user.uid;
        const batch = writeBatch(db);
        batch.set(doc(db, "settings", "setup"), { adminUid: uid, at: serverTimestamp() });
        batch.set(doc(db, "users", uid), { role: "super_admin", status: "active", name, phone, email: email.toLowerCase(), cashInHand: 0, createdAt: serverTimestamp() });
        batch.set(doc(db, "settings", "business"), { ...DEFAULT_SETTINGS, phone, email, appUrl: location.origin, updatedAt: serverTimestamp() });
        batch.set(doc(db, "counters", "invoice"), { seq: 0 });
        await batch.commit();
        window.__holdRoute = false;
        toast(L("সেটআপ সম্পন্ন! স্বাগতম।", "Setup complete! Welcome."));
        location.hash = "#/settings";
        location.reload();
      } catch (err) {
        window.__holdRoute = false;
        toast(errMsg(err), "err"); b.disabled = false; b.textContent = L("Super Admin তৈরি করুন", "Create Super Admin");
      }
    };
  };
  paint();
  return () => unsub && unsub();
}
