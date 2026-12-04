import { auth, db, doc, updateDoc, signOut, sendPasswordResetEmail, collection, query, where, orderBy, limit, getDocs } from "../firebase.js";
import { store, isAdmin, subscribe } from "../store.js";
import { L, esc, $, toast, errMsg, compressImage, money, fmtDate, num, setLang, getLang } from "../utils.js";
import { pageHead, kv, avatar } from "../ui.js";
import { canInstall, promptInstall, startDuty, stopDuty, onDuty } from "../app.js";

export default function render({ el, setTitle, go }) {
  setTitle(L("আমার প্রোফাইল", "My profile"));
  const paint = async () => {
    const p = store.profile;
    el.innerHTML = pageHead(L("আমার প্রোফাইল", "My profile")) + `
      <div class="grid g2">
        <div class="card center">${avatar(p, "lg")}
          <h2 style="margin-top:10px">${esc(p.name)}</h2><div class="muted">${esc(p.email)}</div>
          <div class="row mt" style="justify-content:center"><label class="btn btn-ghost btn-sm" for="ph">📷 ${L("ছবি বদল", "Change photo")}</label><input type="file" id="ph" accept="image/*" hidden></div>
          <div class="divider"></div>
          <div class="grid" style="gap:8px">
            ${!isAdmin() ? `<button class="btn ${onDuty() ? "btn-ghost" : "btn-primary"}" id="duty">${onDuty() ? "⏹ " + L("কাজ শেষ (লোকেশন বন্ধ)", "End duty") : "▶ " + L("কাজ শুরু (লোকেশন চালু)", "Start duty")}</button>` : ""}
            <button class="btn btn-ghost" id="lang">🌐 ${getLang() === "bn" ? "Switch to English" : "বাংলায় দেখুন"}</button>
            <button class="btn btn-ghost" id="install" ${canInstall() ? "" : "hidden"}>📲 ${L("ফোনে অ্যাপ হিসেবে ইনস্টল করুন", "Install as app")}</button>
            <button class="btn btn-ghost" id="pw">🔑 ${L("পাসওয়ার্ড রিসেট ইমেইল", "Password reset email")}</button>
            <button class="btn btn-danger" id="out">⎋ ${L("লগআউট", "Log out")}</button>
          </div>
          <p class="small muted mt">${L("iPhone-এ ইনস্টল: Safari → Share → Add to Home Screen", "iPhone: Safari → Share → Add to Home Screen")}</p>
        </div>
        <div class="grid" style="align-content:start">
          <div class="card">${kv([
            [L("মোবাইল", "Mobile"), esc(p.phone)], [L("ভূমিকা", "Role"), isAdmin() ? "Super Admin" : "Sales Representative"],
            !isAdmin() ? [L("এলাকা", "Areas"), esc((p.areaNames || []).join(", "))] : null,
            !isAdmin() ? [L("হাতে নগদ", "Cash in hand"), money(p.cashInHand || 0)] : null,
            !isAdmin() ? [L("কমিশন", "Commission"), `${num(p.commissionRate || 0)}%`] : null,
            [L("ঠিকানা", "Address"), esc(p.presentAddress)],
          ])}</div>
          ${!isAdmin() ? `<div class="card"><div class="card-head"><h3>${L("আমার ক্যাশ জমার ইতিহাস", "My deposits")}</h3></div><div id="deps" class="small muted">…</div></div>` : ""}
        </div>
      </div>`;
    $("#ph", el).onchange = async (e) => { try { const photo = await compressImage(e.target.files[0], { size: 192, maxKB: 40 }); await updateDoc(doc(db, "users", store.user.uid), { photo }); toast(L("ছবি আপডেট হয়েছে", "Photo updated")); } catch (er) { toast(errMsg(er), "err"); } };
    const d = $("#duty", el); if (d) d.onclick = async () => { if (onDuty()) await stopDuty(); else startDuty(); setTimeout(paint, 400); };
    $("#lang", el).onclick = () => { setLang(getLang() === "bn" ? "en" : "bn"); location.reload(); };
    $("#install", el).onclick = promptInstall;
    $("#pw", el).onclick = async () => { try { await sendPasswordResetEmail(auth, store.profile.email); toast(L("ইমেইলে লিংক পাঠানো হয়েছে", "Reset link sent")); } catch (er) { toast(errMsg(er), "err"); } };
    $("#out", el).onclick = async () => { if (onDuty()) await stopDuty(); await signOut(auth); go("/login"); };
    if (!isAdmin()) {
      try {
        const s = await getDocs(query(collection(db, "deposits"), where("srId", "==", store.user.uid), orderBy("at", "desc"), limit(20)));
        $("#deps", el).innerHTML = s.empty ? L("এখনও কোনো জমা নেই", "No deposits yet") : `<div class="list">${s.docs.map((x) => `<div class="li"><div class="li-main"><div class="li-t">${money(x.data().amount)}</div><div class="li-s">${fmtDate(x.data().at, true)} · ${esc(x.data().method)}</div></div></div>`).join("")}</div>`;
      } catch (er) { $("#deps", el).textContent = errMsg(er); }
    }
  };
  paint();
  return subscribe((w) => { if (w === "profile" || w === "installable") paint(); });
}
