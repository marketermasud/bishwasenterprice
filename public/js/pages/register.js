import { auth, db, createUserWithEmailAndPassword, updateProfile, doc, setDoc, serverTimestamp, signOut, getDocs, collection } from "../firebase.js";
import { authShell, bindAuthShell } from "./login.js";
import { L, esc, $, $$, toast, errMsg, compressImage, normalizeBDMobile, num } from "../utils.js";
import { notify } from "../data.js";

export default async function render({ el }) {
  let step = 1, photo = null, unsub = null;
  const data = {};
  let areas = [];
  try { areas = (await getDocs(collection(db, "areas"))).docs.map((d) => ({ id: d.id, ...d.data() })).filter((a) => a.active !== false); } catch { areas = []; }

  const save = () => {
    $$("[data-k]", el).forEach((i) => { data[i.dataset.k] = i.value; });
    if (step === 2 && $$("[data-area]", el).length) data.prefAreas = $$("[data-area]:checked", el).map((c) => c.value);
  };
  const v = (k) => esc(data[k] || "");
  const f = (k, label, type = "text", req = false, extra = "") =>
    `<div class="field"><label class="${req ? "req" : ""}">${label}</label><input class="input" data-k="${k}" type="${type}" value="${v(k)}" ${req ? "required" : ""} ${extra}></div>`;

  const paint = () => {
    if (unsub) unsub();
    let body = "";
    if (step === 1) body = `
      <div class="photo-pick mb">
        <div class="ph" id="ph">${photo ? `<img src="${photo}">` : "📷"}</div>
        <div><label class="btn btn-ghost btn-sm" for="photo-in">${L("প্রোফাইল ছবি দিন", "Add profile photo")}</label>
        <input type="file" id="photo-in" accept="image/*" capture="user" hidden>
        <div class="hint mt">${L("ছবি নিজে থেকে বর্গাকার ও ছোট হয়ে যাবে", "Auto-cropped square & compressed")}</div></div>
      </div>
      ${f("name", L("পূর্ণ নাম", "Full name"), "text", true)}
      ${f("fatherName", L("পিতার নাম (ঐচ্ছিক)", "Father's name (optional)"))}
      <div class="grid g2">${f("phone", L("মোবাইল নম্বর", "Mobile number"), "tel", true, 'inputmode="tel" placeholder="01XXXXXXXXX"')}${f("dob", L("জন্ম তারিখ (ঐচ্ছিক)", "Date of birth"), "date")}</div>
      ${f("nid", L("NID নম্বর", "NID number"), "text", false, 'inputmode="numeric"')}`;
    if (step === 2) body = `
      <div class="field"><label class="req">${L("বর্তমান ঠিকানা", "Present address")}</label><textarea class="input" data-k="presentAddress" rows="2" required>${v("presentAddress")}</textarea></div>
      <div class="field"><label>${L("স্থায়ী ঠিকানা", "Permanent address")}</label><textarea class="input" data-k="permanentAddress" rows="2">${v("permanentAddress")}</textarea></div>
      <div class="field"><label>${L("পছন্দের কাজের এলাকা", "Preferred working areas")}</label>
        ${areas.length ? `<div class="row">${areas.map((a) => `<label class="check pill" style="padding:6px 10px"><input type="checkbox" data-area value="${esc(a.name)}" ${(data.prefAreas || []).includes(a.name) ? "checked" : ""}> ${esc(a.name)}</label>`).join("")}</div>`
        : `<input class="input" data-k="prefAreasText" value="${v("prefAreasText")}" placeholder="${L("যেমন: ঈশ্বরদী, পাবনা সদর", "e.g. Ishwardi, Pabna Sadar")}">`}
        <div class="hint">${L("চূড়ান্ত এলাকা Super Admin অনুমোদনের সময় ঠিক করবেন", "Final territory is assigned by Super Admin")}</div></div>
      ${f("experience", L("আগের অভিজ্ঞতা", "Previous experience"), "text", false, `placeholder="${L("যেমন: ২ বছর, হার্ডওয়্যার লাইনে", "e.g. 2 years in hardware")}"`)}
      <div class="grid g2">${f("emergencyName", L("জরুরি যোগাযোগ (নাম)", "Emergency contact name"))}${f("emergencyPhone", L("জরুরি যোগাযোগ (মোবাইল)", "Emergency phone"), "tel")}</div>`;
    if (step === 3) body = `
      ${f("email", L("ইমেইল (লগইনের জন্য)", "Email (for login)"), "email", true, 'autocomplete="username"')}
      <div class="grid g2">${f("password", L("পাসওয়ার্ড", "Password"), "password", true, 'minlength="6" autocomplete="new-password"')}${f("password2", L("আবার পাসওয়ার্ড", "Confirm password"), "password", true, 'minlength="6" autocomplete="new-password"')}</div>
      <div class="notice notice-blue mb">📍 ${L("কাজের সময় অ্যাপ খোলা থাকলে আপনার লোকেশন অফিসের সাথে শেয়ার হবে (স্ক্রিনে “কাজ চলছে” দেখাবে)। শুধু অফিস (Super Admin) তা দেখতে পায়, অন্য কেউ নয়। প্রয়োজনে প্রোফাইল থেকে “আজকের মতো বন্ধ” করতে পারবেন। গোপনে কোনো ট্র্যাকিং হয় না।", "While the app is open during work, your location is shared with the office (shown on screen as “On duty”). Only the office (Super Admin) can see it. You can pause it for the day from your profile. No hidden tracking.")}</div>
      <label class="check mb"><input type="checkbox" id="agree"> ${L("আমি উপরের তথ্য সঠিক দিয়েছি এবং লোকেশন নীতিতে সম্মত", "I confirm the info is correct and agree to the location policy")}</label>`;

    el.innerHTML = authShell(`
      <a href="#/login" class="small">← ${L("লগইনে ফিরুন", "Back to login")}</a>
      <h1 style="margin:8px 0 4px">${L("SR অ্যাকাউন্ট তৈরি", "Create SR account")}</h1>
      <p class="muted small">${L(`ধাপ ${num(step)}/৩ — `, `Step ${step}/3 — `)}${[L("ব্যক্তিগত তথ্য", "Personal info"), L("ঠিকানা ও কাজ", "Address & work"), L("লগইন তথ্য", "Login details")][step - 1]}</p>
      <div class="steps">${[1, 2, 3].map((i) => `<div class="st ${i <= step ? "on" : ""}"></div>`).join("")}</div>
      <form id="rf" novalidate>${body}
        <div class="row mt">${step > 1 ? `<button type="button" class="btn btn-ghost" id="back">← ${L("আগে", "Back")}</button>` : ""}
        <button class="btn btn-primary grow" id="next" type="submit">${step < 3 ? L("পরের ধাপ →", "Next →") : L("রেজিস্ট্রেশন জমা দিন", "Submit registration")}</button></div>
      </form>`);
    unsub = bindAuthShell(el, paint);
    const pin = $("#photo-in", el);
    if (pin) pin.onchange = async () => {
      try { photo = await compressImage(pin.files[0], { size: 192, maxKB: 40 }); $("#ph", el).innerHTML = `<img src="${photo}">`; }
      catch (e) { toast(e.message, "err"); }
    };
    const back = $("#back", el); if (back) back.onclick = () => { save(); step--; paint(); };
    $("#rf", el).onsubmit = async (e) => {
      e.preventDefault(); save();
      if (step === 1) {
        if (!data.name?.trim()) return toast(L("নাম লিখুন", "Enter your name"), "err");
        if (!normalizeBDMobile(data.phone)) return toast(L("সঠিক মোবাইল নম্বর দিন", "Enter a valid mobile"), "err");
        if (!photo) return toast(L("প্রোফাইল ছবি দিন", "Add a profile photo"), "err");
        step = 2; return paint();
      }
      if (step === 2) {
        if (!data.presentAddress?.trim()) return toast(L("বর্তমান ঠিকানা লিখুন", "Enter present address"), "err");
        step = 3; return paint();
      }
      if (!/^\S+@\S+\.\S+$/.test(data.email || "")) return toast(L("সঠিক ইমেইল দিন", "Enter a valid email"), "err");
      if ((data.password || "").length < 6) return toast(L("পাসওয়ার্ড কমপক্ষে ৬ অক্ষর", "Password min 6 chars"), "err");
      if (data.password !== data.password2) return toast(L("দুইটি পাসওয়ার্ড মিলছে না", "Passwords do not match"), "err");
      if (!$("#agree", el).checked) return toast(L("সম্মতির ঘরে টিক দিন", "Please tick the agreement"), "err");
      const b = $("#next", el); b.disabled = true; b.innerHTML = `<span class="spinner"></span>`;
      window.__holdRoute = true;
      try {
        const cred = auth.currentUser ? { user: auth.currentUser } : await createUserWithEmailAndPassword(auth, data.email.trim(), data.password);
        await updateProfile(cred.user, { displayName: data.name.trim() });
        const prefAreas = data.prefAreas?.length ? data.prefAreas : (data.prefAreasText || "").split(/[,،]/).map((s) => s.trim()).filter(Boolean);
        await setDoc(doc(db, "users", cred.user.uid), {
          role: "sr", status: "pending",
          name: data.name.trim(), fatherName: (data.fatherName || "").trim(), phone: normalizeBDMobile(data.phone),
          email: data.email.trim().toLowerCase(), dob: data.dob || "", nid: (data.nid || "").trim(),
          presentAddress: (data.presentAddress || "").trim(), permanentAddress: (data.permanentAddress || "").trim(),
          prefAreas, experience: (data.experience || "").trim(),
          emergencyName: (data.emergencyName || "").trim(), emergencyPhone: (data.emergencyPhone || "").trim(),
          photo, createdAt: serverTimestamp(),
        });
        await notify("admin", L("নতুন SR আবেদন", "New SR application"), data.name.trim(), "#/srs");
        window.__holdRoute = false;
        el.innerHTML = authShell(`<div class="center">
          <div style="font-size:3rem">✅</div>
          <h2>${L("রেজিস্ট্রেশন সফল", "Registration submitted")}</h2>
          <p>${L("আপনার রেজিস্ট্রেশন সফলভাবে জমা হয়েছে। Super Admin-এর অনুমোদনের জন্য অপেক্ষা করুন।", "Your registration has been submitted successfully. Please wait for Super Admin approval.")}</p>
          <a class="btn btn-primary" href="#/pending">${L("অবস্থা দেখুন", "Check status")}</a></div>`);
      } catch (err) {
        window.__holdRoute = false;
        toast(errMsg(err), "err"); b.disabled = false; b.textContent = L("রেজিস্ট্রেশন জমা দিন", "Submit registration");
        // অ্যাকাউন্ট তৈরি হয়ে প্রোফাইল লেখা ব্যর্থ হলে আবার "জমা দিন" চাপলে শুধু প্রোফাইল লেখা হবে
      }
    };
  };
  paint();
  return () => unsub && unsub();
}
