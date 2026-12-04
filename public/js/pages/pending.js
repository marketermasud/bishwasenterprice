import { auth, signOut } from "../firebase.js";
import { store } from "../store.js";
import { authShell, bindAuthShell } from "./login.js";
import { L, esc } from "../utils.js";

export default function render({ el, go }) {
  let unsub = null;
  const paint = () => {
    if (unsub) unsub();
    const p = store.profile;
    let icon = "⏳", title, text;
    if (!p) { icon = "⚠️"; title = L("প্রোফাইল পাওয়া যায়নি", "Profile not found"); text = L("আপনার অ্যাকাউন্টের প্রোফাইল তৈরি হয়নি। আবার রেজিস্ট্রেশন করুন বা Super Admin-এর সাথে যোগাযোগ করুন।", "Your profile is missing. Register again or contact the Super Admin."); }
    else if (p.status === "pending") { title = L("অনুমোদনের অপেক্ষায়", "Waiting for approval"); text = L("আপনার রেজিস্ট্রেশন সফলভাবে জমা হয়েছে। Super Admin-এর অনুমোদনের জন্য অপেক্ষা করুন। অনুমোদন হলে এই পাতা নিজে থেকেই ড্যাশবোর্ডে চলে যাবে।", "Your registration has been submitted successfully. Please wait for Super Admin approval. This page will open your dashboard automatically."); }
    else if (p.status === "needs_info") { icon = "📝"; title = L("আরও তথ্য প্রয়োজন", "More information needed"); text = esc(p.statusNote || "") || L("Super Admin আপনার কাছে আরও তথ্য চেয়েছেন। যোগাযোগ করুন।", "The Super Admin requested more information."); }
    else if (p.status === "rejected") { icon = "✖"; title = L("আবেদন বাতিল হয়েছে", "Application rejected"); text = esc(p.statusNote || "") || L("বিস্তারিত জানতে অফিসে যোগাযোগ করুন।", "Contact the office for details."); }
    else if (p.status === "admin_revoked") { icon = "🔒"; title = L("Super Admin অনুমতি নেই", "Super Admin access removed"); text = L("আপনার UID বা ইমেইল এখন firestore.rules-এর Super Admin তালিকায় নেই। তালিকায় যোগ করে আবার deploy করলে ঢুকতে পারবেন।", "Your UID/email is not in the Super Admin list in firestore.rules."); }
    else if (p.status === "suspended") { icon = "⛔"; title = L("অ্যাকাউন্ট স্থগিত", "Account suspended"); text = esc(p.statusNote || "") || L("আপনার অ্যাকাউন্ট সাময়িকভাবে বন্ধ। অফিসে যোগাযোগ করুন।", "Your account is suspended. Contact the office."); }
    const s = store.settings;
    el.innerHTML = authShell(`<div class="center">
      <div style="font-size:3rem">${icon}</div>
      <h2>${title}</h2><p>${text}</p>
      ${p ? `<p class="small muted">${esc(p.name || "")} · ${esc(p.email || "")}</p>` : ""}
      ${store.user ? `<p class="tiny muted" style="word-break:break-all">UID: <code>${esc(store.user.uid)}</code></p>` : ""}
      ${s.phone ? `<p class="small">${L("অফিস", "Office")}: <a href="tel:${esc(s.phone)}">${esc(s.phone)}</a></p>` : ""}
      <div class="row" style="justify-content:center">
      ${!p ? `<a class="btn btn-primary" href="#/register">${L("রেজিস্ট্রেশন", "Register")}</a>` : ""}
      <button class="btn btn-ghost" id="lo">${L("লগআউট", "Log out")}</button></div></div>`);
    unsub = bindAuthShell(el, paint);
    el.querySelector("#lo").onclick = async () => { await signOut(auth); go("/login"); };
  };
  paint();
  return () => unsub && unsub();
}
