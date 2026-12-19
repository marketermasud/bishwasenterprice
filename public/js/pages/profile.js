import { auth, db, doc, updateDoc, signOut, sendPasswordResetEmail, collection, query, where, orderBy, limit, getDocs, EmailAuthProvider, reauthenticateWithCredential, updatePassword } from "../firebase.js";
import { store, isAdmin, subscribe } from "../store.js";
import { L, esc, $, $$, toast, errMsg, compressImage, money, fmtDate, num, setLang, getLang, openModal, normalizeBDMobile } from "../utils.js";
import { pageHead, kv, avatar, withBusy, stat } from "../ui.js";
import { srAccount, getSalaries, getSessions } from "../data.js";
import { canInstall, promptInstall, startDuty, stopDuty, onDuty } from "../app.js";

// Super Admin নিজের সব তথ্য বদলাতে পারেন; SR শুধু মোবাইল, ঠিকানা ও ছবি (বাকিটা অফিস ঠিক করে)
const ADMIN_FIELDS = () => [
  ["name", L("পূর্ণ নাম", "Full name"), "text", true],
  ["designation", L("পদবি", "Designation"), "text"],
  ["phone", L("মোবাইল", "Mobile"), "tel", true],
  ["phone2", L("বিকল্প মোবাইল", "Alternate mobile"), "tel"],
  ["contactEmail", L("যোগাযোগের ইমেইল", "Contact email"), "email"],
  ["fatherName", L("পিতার নাম", "Father's name"), "text"],
  ["dob", L("জন্ম তারিখ", "Date of birth"), "date"],
  ["nid", L("NID নম্বর", "NID number"), "text"],
  ["presentAddress", L("বর্তমান ঠিকানা", "Present address"), "textarea"],
  ["permanentAddress", L("স্থায়ী ঠিকানা", "Permanent address"), "textarea"],
  ["emergencyName", L("জরুরি যোগাযোগ (নাম)", "Emergency contact name"), "text"],
  ["emergencyPhone", L("জরুরি যোগাযোগ (মোবাইল)", "Emergency phone"), "tel"],
  ["bio", L("নিজের সম্পর্কে / নোট", "About / notes"), "textarea"],
];
const SR_FIELDS = () => [
  ["phone", L("মোবাইল", "Mobile"), "tel", true],
  ["presentAddress", L("বর্তমান ঠিকানা", "Present address"), "textarea"],
];

export default function render({ el, setTitle, go }) {
  setTitle(L("আমার প্রোফাইল", "My profile"));
  const paint = async () => {
    const p = store.profile;
    const admin = isAdmin();
    const fields = admin ? ADMIN_FIELDS() : SR_FIELDS();
    el.innerHTML = pageHead(L("আমার প্রোফাইল", "My profile"), "", `<button class="btn btn-primary" id="edit">✎ ${L("তথ্য সম্পাদনা", "Edit details")}</button>`) + `
      <div class="grid g2">
        <div class="card center">${avatar(p, "lg")}
          <h2 style="margin-top:10px">${esc(p.name)}</h2>
          <div class="muted">${esc(p.designation || (admin ? "Super Admin" : "Sales Representative"))}</div>
          <div class="small muted">${esc(p.email)}</div>
          <div class="row mt" style="justify-content:center"><label class="btn btn-ghost btn-sm" for="ph">📷 ${L("ছবি বদল", "Change photo")}</label><input type="file" id="ph" accept="image/*" hidden></div>
          <div class="divider"></div>
          <div class="grid" style="gap:8px">
            ${!admin ? `<button class="btn ${onDuty() ? "btn-ghost" : "btn-primary"}" id="duty">${onDuty() ? "⏸ " + L("আজকের মতো লোকেশন বন্ধ", "Pause location today") : "▶ " + L("লোকেশন আবার চালু করুন", "Resume location")}</button>
            <p class="tiny muted" style="margin:-2px 0 2px">${L("কাজের সময় অ্যাপ খুললে লোকেশন নিজে থেকে চালু হয় (উপরে “কাজ চলছে” দেখাবে)। শুধু অফিস দেখতে পায়।", "Location turns on automatically while the app is open during work (shown as “On duty”). Only the office can see it.")}</p>` : ""}
            <button class="btn btn-ghost" id="lang">🌐 ${getLang() === "bn" ? "Switch to English" : "বাংলায় দেখুন"}</button>
            <button class="btn btn-ghost ${canInstall() ? "" : "hide"}" id="install">📲 ${L("ফোনে অ্যাপ হিসেবে ইনস্টল করুন", "Install as app")}</button>
            <button class="btn btn-ghost" id="pw">🔑 ${L("পাসওয়ার্ড পরিবর্তন", "Change password")}</button>
            <button class="btn btn-danger" id="out">⎋ ${L("লগআউট", "Log out")}</button>
          </div>
          <p class="small muted mt">${L("iPhone-এ ইনস্টল: Safari → Share → Add to Home Screen", "iPhone: Safari → Share → Add to Home Screen")}</p>
        </div>
        <div class="grid" style="align-content:start">
          <div class="card"><div class="card-head"><h3>${L("আমার তথ্য", "My details")}</h3></div>${kv([
            [L("ভূমিকা", "Role"), admin ? "Super Admin" : "Sales Representative"],
            [L("লগইন ইমেইল", "Login email"), esc(p.email)],
            ...(admin ? ADMIN_FIELDS() : [["phone", L("মোবাইল", "Mobile")], ["presentAddress", L("বর্তমান ঠিকানা", "Present address")], ["permanentAddress", L("স্থায়ী ঠিকানা", "Permanent address")]])
              .filter(([k]) => k !== "name").map(([k, t]) => [t, esc(k === "dob" ? (p[k] || "") : p[k] || "") || "—"]),
            !admin ? [L("এলাকা", "Areas"), esc((p.areaNames || []).join(", "))] : null,
            !admin ? [L("হাতে নগদ", "Cash in hand"), money(p.cashInHand || 0)] : null,
            !admin ? [L("কমিশন", "Commission"), `${num(p.commissionRate || 0)}%`] : null,
            ["UID", `<code class="tiny" style="word-break:break-all">${esc(store.user.uid)}</code>`],
          ])}
          ${!admin ? `<p class="hint mt">${L("নাম, এলাকা, বেতন ও কমিশন বদলাতে অফিসে যোগাযোগ করুন।", "Contact the office to change name, area or pay.")}</p>` : ""}</div>
          ${!admin ? `<div class="card"><div class="card-head"><h3>${L("কোম্পানির সাথে আমার হিসাব", "My account with company")}</h3></div><div id="acct">…</div></div>` : ""}
          ${!admin ? `<div class="card"><div class="card-head"><h3>${L("আমার ক্যাশ জমার ইতিহাস", "My deposits")}</h3></div><div id="deps" class="small muted">…</div></div>` : ""}
          ${!admin ? `<div class="card"><div class="card-head"><h3>${L("আমার বেতন / পারিশ্রমিক", "My salary")}</h3></div><div id="sal" class="small muted">…</div></div>` : ""}
          <div class="card"><div class="card-head"><h3>${L("আমার ডিভাইস / লগইন", "My devices / logins")}</h3></div><div id="mydev" class="small muted">…</div></div>
        </div>
      </div>`;

    $("#edit", el).onclick = () => {
      const m = openModal({
        title: L("তথ্য সম্পাদনা", "Edit details"), size: "lg",
        body: `<div class="grid g2">${fields.map(([k, t, type, req]) => `<div class="field" ${type === "textarea" ? 'style="grid-column:1/-1"' : ""}><label class="${req ? "req" : ""}">${t}</label>${type === "textarea"
          ? `<textarea class="input" data-k="${k}" rows="2">${esc(p[k] || "")}</textarea>`
          : `<input class="input" data-k="${k}" type="${type}" value="${esc(p[k] || "")}">`}</div>`).join("")}</div>
          <p class="hint">${L("পাসওয়ার্ড বদলাতে প্রোফাইল পেজে \"🔑 পাসওয়ার্ড পরিবর্তন\" বোতামটি ব্যবহার করুন। লগইন ইমেইল বদলাতে অফিসে/Firebase Console-এ যোগাযোগ করুন।", "To change your password, use the '🔑 Change password' button on your profile. To change your login email, use the office / Firebase Console.")}</p>`,
        footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="e-ok">${L("সংরক্ষণ", "Save")}</button>`,
      });
      $("#e-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
        const upd = {};
        $$("[data-k]", m.el).forEach((i) => (upd[i.dataset.k] = i.value.trim()));
        for (const [k, t, , req] of fields) if (req && !upd[k]) return toast(`${t} ${L("দিন", "is required")}`, "err");
        for (const k of ["phone", "phone2", "emergencyPhone"]) {
          if (upd[k]) { const n = normalizeBDMobile(upd[k]); if (!n) return toast(L("মোবাইল নম্বর সঠিক নয়", "Invalid mobile number"), "err"); upd[k] = n; }
        }
        try { await updateDoc(doc(db, "users", store.user.uid), upd); toast(L("সংরক্ষিত", "Saved")); m.close(); }
        catch (er) { toast(errMsg(er), "err"); }
      });
    };
    $("#ph", el).onchange = async (e) => { try { const photo = await compressImage(e.target.files[0], { size: 192, maxKB: 40 }); await updateDoc(doc(db, "users", store.user.uid), { photo }); toast(L("ছবি আপডেট হয়েছে", "Photo updated")); } catch (er) { toast(errMsg(er), "err"); } };
    const d = $("#duty", el); if (d) d.onclick = async () => { if (onDuty()) await stopDuty(true); else startDuty(); setTimeout(paint, 400); };
    $("#lang", el).onclick = () => { setLang(getLang() === "bn" ? "en" : "bn"); location.reload(); };
    $("#install", el).onclick = promptInstall;
    $("#pw", el).onclick = () => changePasswordModal();
    $("#out", el).onclick = async () => { if (onDuty()) await stopDuty(); await signOut(auth); go("/login"); };
    getSessions(store.user.uid).then((ds) => {
      const box = $("#mydev", el); if (!box) return;
      box.innerHTML = ds.length
        ? `<div class="small muted mb">${ds.length} ${L("টি ডিভাইসে লগইন আছে", "device(s) signed in")}</div><div class="list">${ds.map((s) => `<div class="li"><div class="li-main"><div class="li-t">${esc(s.label || s.platform || "Device")}${s.id === (localStorage.getItem("be_sid") || "") ? ` <span class="pill" style="background:var(--brand-50);color:var(--brand)">${L("এই ডিভাইস", "this device")}</span>` : ""}</div><div class="li-s">${L("সর্বশেষ সক্রিয়", "Last active")}: ${fmtDate(s.lastSeen, true)}</div></div></div>`).join("")}</div>`
        : L("এখনও কোনো ডিভাইস রেকর্ড নেই।", "No device records yet.");
    }).catch(() => {});
    if (!admin) {
      srAccount(store.user.uid).then((a) => {
        const box = $("#acct", el); if (!box) return;
        const owed = p.cashInHand || 0;
        box.innerHTML = `<div class="grid g2 keep2 mb">
            ${stat(L("কোম্পানি থেকে নেওয়া মাল", "Goods taken"), money(a.goods), "", "📦", "blue")}
            ${stat(L("বাজার থেকে আদায়", "Collected"), money(a.collected), "", "💳", "green")}
            ${stat(L("কোম্পানিতে জমা দিয়েছি", "Deposited"), money(a.deposited), "", "🏦", "green")}
            ${stat(L("হাতে নগদ (জমা দিতে বাকি)", "In hand (to deposit)"), money(owed), "", "💰", "amber")}
          </div>
          <div class="notice ${owed > 0 ? "notice-amber" : "notice-blue"} small">${owed > 0
            ? L(`আপনার হাতে ৳${num(money(owed, false))} আছে — কোম্পানিতে জমা দিন।`, `You hold ৳${num(money(owed, false))} — please deposit to the company.`)
            : L("আপনার হাতে জমা দেওয়ার মতো নগদ নেই।", "No cash pending deposit.")}
            ${a.marketDue > 0 ? " " + L(`বাজারে বকেয়া ৳${num(money(a.marketDue, false))}।`, `Market outstanding ৳${num(money(a.marketDue, false))}.`) : ""}</div>`;
      }).catch((e) => { const box = $("#acct", el); if (box) box.innerHTML = `<div class="small muted">${esc(errMsg(e))}</div>`; });
      try {
        const s = await getDocs(query(collection(db, "deposits"), where("srId", "==", store.user.uid), orderBy("at", "desc"), limit(20)));
        $("#deps", el).innerHTML = s.empty ? L("এখনও কোনো জমা নেই", "No deposits yet") : `<div class="list">${s.docs.map((x) => `<div class="li"><div class="li-main"><div class="li-t">${money(x.data().amount)}</div><div class="li-s">${fmtDate(x.data().at, true)} · ${esc(x.data().method)}</div></div></div>`).join("")}</div>`;
      } catch (er) { $("#deps", el).textContent = errMsg(er); }
      try {
        const sals = await getSalaries(store.user.uid);
        const tot = sals.reduce((s, x) => s + (x.amount || 0), 0);
        $("#sal", el).innerHTML = sals.length
          ? `<div class="small muted mb">${L("মোট পাওয়া", "Total received")}: <b>${money(tot)}</b></div><div class="list">${sals.map((x) => `<div class="li"><div class="li-main"><div class="li-t">${money(x.amount)}${x.forMonth ? ` · ${esc(x.forMonth)}` : ""}</div><div class="li-s">${fmtDate(x.at, true)} · ${esc(x.method || "")}${x.note ? " · " + esc(x.note) : ""}</div></div></div>`).join("")}</div>`
          : L("এখনও কোনো বেতন জমা হয়নি।", "No salary received yet.");
      } catch (er) { $("#sal", el).textContent = errMsg(er); }
    }
  };
  paint();
  return subscribe((w) => { if (w === "profile" || w === "installable") paint(); });
}

// পাসওয়ার্ড পরিবর্তন — সব ইউজার (সুপার অ্যাডমিন সহ) নিজে নিজে বদলাতে পারে।
// বর্তমান পাসওয়ার্ড দিয়ে পুনঃপ্রমাণ (reauth) → নতুন পাসওয়ার্ড সেট। ভুলে গেলে রিসেট ইমেইল।
function changePasswordModal() {
  const email = store.profile?.email || auth.currentUser?.email || "";
  const m = openModal({
    title: L("পাসওয়ার্ড পরিবর্তন", "Change password"), size: "sm",
    body: `
      <p class="small muted mb">${L("নিরাপত্তার জন্য প্রথমে বর্তমান পাসওয়ার্ড দিন, তারপর নতুন পাসওয়ার্ড বসান।", "For security, enter your current password, then set a new one.")}</p>
      <div class="field"><label class="req">${L("বর্তমান পাসওয়ার্ড", "Current password")}</label><input class="input" id="cp-cur" type="password" autocomplete="current-password"></div>
      <div class="field"><label class="req">${L("নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)", "New password (min 6 characters)")}</label><input class="input" id="cp-new" type="password" autocomplete="new-password"></div>
      <div class="field"><label class="req">${L("নতুন পাসওয়ার্ড আবার দিন", "Confirm new password")}</label><input class="input" id="cp-new2" type="password" autocomplete="new-password"></div>
      <label class="check"><input type="checkbox" id="cp-show"> ${L("পাসওয়ার্ড দেখুন", "Show passwords")}</label>
      <p class="hint mt">${L("পাসওয়ার্ড ভুলে গেছেন?", "Forgot your password?")} <a href="#" id="cp-reset">${L("রিসেট ইমেইল পাঠান", "Send reset email")}</a></p>`,
    footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="cp-ok">${L("পাসওয়ার্ড বদলান", "Change password")}</button>`,
  });
  $("#cp-show", m.el).onchange = (e) => { const t = e.target.checked ? "text" : "password"; ["cp-cur", "cp-new", "cp-new2"].forEach((id) => { const i = $("#" + id, m.el); if (i) i.type = t; }); };
  $("#cp-reset", m.el).onclick = async (e) => {
    e.preventDefault();
    if (!email) return toast(L("ইমেইল পাওয়া যায়নি", "No email on file"), "err");
    try { await sendPasswordResetEmail(auth, email); toast(L("ইমেইলে রিসেট লিংক পাঠানো হয়েছে", "Reset link sent to your email")); m.close(); }
    catch (er) { toast(errMsg(er), "err"); }
  };
  $("#cp-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
    const cur = $("#cp-cur", m.el).value, nw = $("#cp-new", m.el).value, nw2 = $("#cp-new2", m.el).value;
    if (!cur) return toast(L("বর্তমান পাসওয়ার্ড দিন", "Enter current password"), "err");
    if (nw.length < 6) return toast(L("নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে", "New password must be at least 6 characters"), "err");
    if (nw !== nw2) return toast(L("দুইটি নতুন পাসওয়ার্ড মিলছে না", "New passwords do not match"), "err");
    if (nw === cur) return toast(L("নতুন পাসওয়ার্ড বর্তমানটির থেকে ভিন্ন হতে হবে", "New password must differ from the current one"), "err");
    const user = auth.currentUser;
    if (!user || !user.email) return toast(L("আবার লগইন করে চেষ্টা করুন", "Please sign in again and retry"), "err");
    try {
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, cur));
      await updatePassword(user, nw);
      toast(L("পাসওয়ার্ড পরিবর্তন হয়েছে ✓", "Password changed ✓"));
      m.close();
    } catch (er) {
      const code = er?.code || "";
      if (code === "auth/wrong-password" || code === "auth/invalid-credential")
        return toast(L("বর্তমান পাসওয়ার্ড সঠিক নয়", "Current password is incorrect"), "err");
      if (code === "auth/weak-password")
        return toast(L("পাসওয়ার্ড খুব দুর্বল — আরও শক্ত দিন", "Password too weak — choose a stronger one"), "err");
      if (code === "auth/too-many-requests")
        return toast(L("অনেকবার চেষ্টা হয়েছে — কিছুক্ষণ পর আবার চেষ্টা করুন", "Too many attempts — try again later"), "err");
      toast(errMsg(er), "err");
    }
  });
}
