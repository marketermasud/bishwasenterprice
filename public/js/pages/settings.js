import { db, auth, doc, setDoc, getDocs, collection, query, orderBy, limit, serverTimestamp, deleteField, EmailAuthProvider, reauthenticateWithCredential, sendPasswordResetEmail } from "../firebase.js";
import { store, logoHTML, DEFAULT_SETTINGS } from "../store.js";
import { L, esc, $, $$, toast, errMsg, compressImage, downloadFile, fmtDate, isoDay, openModal, confirmBox } from "../utils.js";
import { pageHead, withBusy } from "../ui.js";
import { audit, hasResetPin, setResetPin, factoryReset, restoreFromBackup } from "../data.js";

const BACKUP_COLLECTIONS = ["settings", "users", "areas", "customers", "customer_phones", "products", "product_costs", "stock_moves", "orders", "invoices", "public_invoices", "payments", "ledger", "deposits", "salaries", "visits", "returns", "notices", "customer_invites", "counters", "audit_logs"];

export default function render({ el, setTitle, qs }) {
  setTitle(L("সেটিংস", "Settings"));
  let tab = qs().get("tab") || "biz";
  const paint = () => {
    const s = store.settings;
    const f = (k, label, type = "text", hint = "") => `<div class="field"><label>${label}</label>${type === "textarea"
      ? `<textarea class="input" data-k="${k}" rows="3">${esc(s[k] ?? "")}</textarea>`
      : `<input class="input" data-k="${k}" type="${type}" value="${esc(s[k] ?? "")}">`}${hint ? `<div class="hint">${hint}</div>` : ""}</div>`;
    let body = "";
    if (tab === "biz") body = `
      <div class="card">
        <div class="card-head"><h3>${L("লোগো", "Logo")}</h3></div>
        <div class="grid g2">
          <div>
            <div class="small muted mb">${L("অ্যাপ / ব্র্যান্ড লোগো — সব পাতায়", "App / brand logo — everywhere")}</div>
            <div class="row"><span id="logo-prev">${logoHTML(64)}</span>
              <label class="btn btn-ghost btn-sm" for="logo-in">${L("আপলোড", "Upload")}</label><input type="file" id="logo-in" accept="image/*" hidden>
              ${store.logo ? `<button class="btn btn-ghost btn-sm" id="logo-rm">${L("সরান", "Remove")}</button>` : ""}</div>
          </div>
          <div>
            <div class="small muted mb">${L("ইনভয়েস লোগো — শুধু ইনভয়েসে; সব SR-এর কাছে অটো যায়", "Invoice logo — invoices only; auto-syncs to all SRs")}</div>
            <div class="row"><span id="inv-logo-prev">${store.invoiceLogo ? `<img class="logo-img" src="${store.invoiceLogo}" alt="" style="width:64px;height:64px;object-fit:contain">` : `<span class="logo-mark" style="width:64px;height:64px;font-size:26px">🧾</span>`}</span>
              <label class="btn btn-ghost btn-sm" for="inv-logo-in">${L("আপলোড", "Upload")}</label><input type="file" id="inv-logo-in" accept="image/*" hidden>
              ${store.invoiceLogo ? `<button class="btn btn-ghost btn-sm" id="inv-logo-rm">${L("সরান", "Remove")}</button>` : ""}</div>
          </div>
        </div>
        <div class="hint mt">${L("PNG (স্বচ্ছ ব্যাকগ্রাউন্ড) ভালো। ইনভয়েস লোগো না দিলে অ্যাপ লোগোই ইনভয়েসে বসবে। সব সাথে সাথে সবার কাছে আপডেট হয়।", "Transparent PNG works best. If no invoice logo is set, the app logo is used on invoices. Everything updates for everyone instantly.")}</div>
      </div>
      <div class="card mt"><div class="card-head"><h3>${L("ব্যবসার তথ্য", "Business profile")}</h3></div>
        <div class="grid g2">${f("nameBn", L("ব্যবসার নাম (বাংলা)", "Business name (Bangla)"))}${f("nameEn", L("ব্যবসার নাম (English)", "Business name (English)"))}</div>
        ${f("tagline", L("ট্যাগলাইন", "Tagline"))}
        ${f("address", L("ঠিকানা", "Address"), "textarea")}
        <div class="grid g2">${f("phone", L("ফোন", "Phone"), "tel")}${f("phone2", L("দ্বিতীয় ফোন", "Phone 2"), "tel")}${f("email", L("ইমেইল", "Email"), "email")}${f("website", L("ওয়েবসাইট", "Website"))}</div>
        <div class="grid g2">${f("workingHours", L("কাজের সময়", "Working hours"))}<div class="field"><label>${L("ডিফল্ট ভাষা", "Default language")}</label><select class="input" data-k="defaultLang"><option value="bn" ${s.defaultLang !== "en" ? "selected" : ""}>বাংলা</option><option value="en" ${s.defaultLang === "en" ? "selected" : ""}>English</option></select></div></div>
        ${f("description", L("ব্যবসার বিবরণ", "Description"), "textarea")}
        <button class="btn btn-primary" id="save">${L("সংরক্ষণ — সবার কাছে সাথে সাথে আপডেট হবে", "Save — updates for everyone instantly")}</button>
      </div>`;
    if (tab === "inv") body = `
      <div class="card"><div class="card-head"><h3>${L("ইনভয়েস ও বিক্রি", "Invoice & sales")}</h3></div>
        <div class="grid g2">${f("invoicePrefix", L("ইনভয়েস নম্বরের শুরু", "Invoice prefix"), "text", L("যেমন BE → BE-2026-00001", "e.g. BE → BE-2026-00001"))}${f("maxDiscountPct", L("SR সর্বোচ্চ ছাড় দিতে পারবে (%)", "Max SR discount (%)"), "number")}</div>
        ${f("invoiceFooter", L("ইনভয়েসের নিচের লেখা", "Invoice footer"), "textarea")}
        ${f("paymentInfo", L("পেমেন্ট তথ্য (bKash/Nagad/ব্যাংক)", "Payment info (bKash/Nagad/bank)"), "textarea", L("প্রতিটি লাইনে একটি, যেমন: bKash (মার্চেন্ট): 01XXXXXXXXX", "One per line"))}
        ${f("appUrl", L("ওয়েবসাইটের ঠিকানা (লাইভ লিংক)", "Website address (live URL)"), "url", L("যেমন https://bishwas-erp.web.app — WhatsApp-এ পাঠানো ইনভয়েস লিংক এটা দিয়ে তৈরি হয়", "Used to build WhatsApp invoice links"))}
        <div class="divider"></div>
        <label class="check mb"><input type="checkbox" data-k="vatMode" ${s.vatMode ? "checked" : ""}> ${L("VAT মোড চালু (মূসক ৬.৩ ধাঁচের ইনভয়েস, BIN ও VAT লাইন)", "VAT mode (Mushak 6.3 style: BIN + VAT line)")}</label>
        <div class="grid g2">${f("bin", L("ব্যবসার BIN", "Business BIN"))}${f("vatRate", L("VAT হার (%)", "VAT rate (%)"), "number")}</div>
        <button class="btn btn-primary" id="save">${L("সংরক্ষণ", "Save")}</button>
      </div>`;
    if (tab === "backup") body = `
      <div class="card"><div class="card-head"><h3>${L("ব্যাকআপ", "Backup")}</h3></div>
        <p>${L("ফ্রি প্ল্যানে স্বয়ংক্রিয় ব্যাকআপ নেই, তাই সপ্তাহে একবার এখান থেকে পুরো ডাটা ডাউনলোড করে Google Drive-এ রেখে দিন।", "The free plan has no automatic backups — download everything weekly and keep it in Google Drive.")}</p>
        <div class="notice notice-amber small mb">${L("ব্যাকআপ নিতে প্রতিটি ডকুমেন্ট একবার পড়া হয় (দৈনিক ফ্রি সীমা ৫০,০০০ read)। ডাটা খুব বেশি হলে রাতে নিন।", "Backup reads every document once (free limit 50,000 reads/day).")}</div>
        <button class="btn btn-primary" id="backup">⬇ ${L("পুরো ডাটা ডাউনলোড (JSON)", "Download all data (JSON)")}</button>
        <div id="bk-log" class="small muted mt"></div>
        ${s.lastBackupAt ? `<p class="small mt">${L("শেষ ব্যাকআপ", "Last backup")}: ${fmtDate(s.lastBackupAt, true)}</p>` : ""}
      </div>
      <div class="card mt"><div class="card-head"><h3>♻ ${L("ডেটা রিস্টোর (ব্যাকআপ থেকে)", "Restore data (from backup)")}</h3></div>
        <p>${L("আগে ডাউনলোড করা ব্যাকআপ JSON ফাইল থেকে ডেটা ফিরিয়ে আনুন।", "Bring data back from a previously downloaded backup JSON file.")}</p>
        <div class="notice notice-amber small mb">⚠ ${L("একই আইডির ডকুমেন্ট ব্যাকআপের ডেটা দিয়ে বদলে যাবে (overwrite)। নিরাপত্তার জন্য রিসেট PIN লাগবে। আগে এখনকার ডেটার একটা ব্যাকআপ নিয়ে রাখা ভালো।", "Documents with the same ID get overwritten with the backup data. The reset PIN is required. It's wise to back up current data first.")}</div>
        <label class="btn btn-ghost" for="restore-in">📂 ${L("ব্যাকআপ ফাইল বেছে নিন (.json)", "Choose backup file (.json)")}</label>
        <input type="file" id="restore-in" accept="application/json,.json" hidden>
        <div id="rs-log" class="small muted mt"></div>
      </div>`;
    if (tab === "audit") body = `<div class="card"><div class="card-head"><h3>${L("অডিট লগ (সাম্প্রতিক ১০০)", "Audit log (latest 100)")}</h3></div><div id="audit">…</div></div>`;
    if (tab === "danger") body = `
      <div class="card"><div class="card-head"><h3>🔐 ${L("রিসেট PIN", "Reset PIN")}</h3></div>
        <p class="small muted">${L("ডেটা মুছে ফেলার কাজটি এই PIN দিয়ে সুরক্ষিত। ৪–৮ অঙ্কের একটি PIN রাখুন।", "The data-wipe action is protected by this PIN. Use a 4–8 digit PIN.")}</p>
        <div id="pin-state" class="small mb">…</div>
        <div class="row"><button class="btn btn-ghost" id="set-pin">🔑 ${L("PIN সেট / পরিবর্তন", "Set / change PIN")}</button>
          <button class="btn btn-ghost" id="forgot-pin">${L("PIN ভুলে গেছেন?", "Forgot PIN?")}</button></div>
      </div>
      <div class="card mt" style="border:1.5px solid var(--red-50)">
        <div class="card-head"><h3 style="color:var(--red)">🧹 ${L("সব ডেটা মুছে ফেলুন (রিসেট)", "Clear all data (reset)")}</h3></div>
        <p class="small">${L("টেস্ট শেষে লাইভে যাওয়ার আগে সব অর্ডার, ইনভয়েস, কালেকশন, কাস্টমার, SR/কাস্টমার অ্যাকাউন্ট ইত্যাদি মুছে পরিষ্কার শুরু করতে এটি ব্যবহার করুন।", "Use this to wipe all orders, invoices, collections, customers, SR/customer accounts etc. for a clean start before going live.")}</p>
        <div class="notice notice-amber small mb">⚠ ${L("যা থাকবে: ব্যবসার সেটিংস, লোগো ও আপনার (Super Admin) অ্যাকাউন্ট। যা মুছবে ফিরবে না — আগে ব্যাকআপ নিন।", "Kept: business settings, logo and your Super Admin account. Deleted data cannot be recovered — take a backup first.")}</div>
        <button class="btn btn-danger" id="wipe">🧹 ${L("সব ডেটা মুছে ফেলুন", "Clear all data")}</button>
      </div>`;

    el.innerHTML = pageHead(L("সেটিংস", "Settings")) + `
      <div class="tabs">${[["biz", L("ব্যবসার প্রোফাইল", "Business profile")], ["inv", L("ইনভয়েস ও VAT", "Invoice & VAT")], ["backup", L("ব্যাকআপ", "Backup")], ["audit", L("অডিট লগ", "Audit log")], ["danger", L("রিসেট", "Reset")]]
        .map(([k, t]) => `<button class="tab ${tab === k ? "on" : ""}" data-t="${k}">${t}</button>`).join("")}</div>
      <div style="max-width:860px">${body}</div>`;
    $$("[data-t]", el).forEach((b) => (b.onclick = () => { tab = b.dataset.t; paint(); }));
    const save = $("#save", el);
    if (save) save.onclick = () => withBusy(save, async () => {
      const upd = {};
      $$("[data-k]", el).forEach((i) => {
        const k = i.dataset.k;
        upd[k] = i.type === "checkbox" ? i.checked : i.type === "number" ? Number(i.value) || 0 : i.value.trim();
      });
      if (upd.nameBn === "") upd.nameBn = DEFAULT_SETTINGS.nameBn;
      if (upd.appUrl) upd.appUrl = upd.appUrl.replace(/\/+$/, "");
      try { await setDoc(doc(db, "settings", "business"), { ...upd, updatedAt: serverTimestamp(), updatedBy: store.user.uid }, { merge: true }); await audit("settings.update", "business", Object.keys(upd)); toast(L("সংরক্ষিত — সবার কাছে আপডেট হয়েছে", "Saved — updated for everyone")); }
      catch (e) { toast(errMsg(e), "err"); }
    });
    const li = $("#logo-in", el);
    if (li) li.onchange = async () => {
      try {
        const data = await compressImage(li.files[0], { size: 320, square: false, maxKB: 90 });
        await setDoc(doc(db, "settings", "logo"), { data, updatedAt: serverTimestamp() }, { merge: true });
        await audit("settings.logo", "logo"); toast(L("লোগো আপডেট হয়েছে", "Logo updated")); paint();
      } catch (e) { toast(errMsg(e), "err"); }
    };
    const lr = $("#logo-rm", el);
    if (lr) lr.onclick = async () => { await setDoc(doc(db, "settings", "logo"), { data: null }, { merge: true }); toast(L("লোগো সরানো হয়েছে", "Logo removed")); paint(); };
    const ili = $("#inv-logo-in", el);
    if (ili) ili.onchange = async () => {
      try {
        const invoice = await compressImage(ili.files[0], { size: 320, square: false, maxKB: 90 });
        await setDoc(doc(db, "settings", "logo"), { invoice, invoiceUpdatedAt: serverTimestamp() }, { merge: true });
        await audit("settings.logo", "invoice-logo"); toast(L("ইনভয়েস লোগো আপডেট হয়েছে", "Invoice logo updated")); paint();
      } catch (e) { toast(errMsg(e), "err"); }
    };
    const ilr = $("#inv-logo-rm", el);
    if (ilr) ilr.onclick = async () => { await setDoc(doc(db, "settings", "logo"), { invoice: null }, { merge: true }); toast(L("ইনভয়েস লোগো সরানো হয়েছে", "Invoice logo removed")); paint(); };
    const bk = $("#backup", el);
    if (bk) bk.onclick = () => withBusy(bk, async () => {
      const out = { exportedAt: new Date().toISOString(), app: "bishwas-erp", collections: {} };
      const log = $("#bk-log", el);
      try {
        for (const c of BACKUP_COLLECTIONS) {
          log.textContent = L("পড়া হচ্ছে: ", "Reading: ") + c;
          const snap = await getDocs(collection(db, c));
          out.collections[c] = snap.docs.map((d) => ({ _id: d.id, ...JSON.parse(JSON.stringify(d.data())) }));
        }
        downloadFile(`bishwas-backup-${isoDay()}.json`, JSON.stringify(out, null, 1));
        await setDoc(doc(db, "settings", "business"), { lastBackupAt: serverTimestamp() }, { merge: true });
        log.textContent = L("সম্পন্ন ✓", "Done ✓");
      } catch (e) { log.textContent = ""; toast(errMsg(e), "err"); }
    });
    const ri = $("#restore-in", el);
    if (ri) ri.onchange = async () => {
      const file = ri.files[0]; ri.value = "";
      if (!file) return;
      let parsed;
      try { parsed = JSON.parse(await file.text()); }
      catch { return toast(L("ফাইলটি সঠিক JSON নয়", "Not a valid JSON file"), "err"); }
      if (!parsed || !parsed.collections || typeof parsed.collections !== "object") return toast(L("এটি সঠিক ব্যাকআপ ফাইল নয়", "Not a valid backup file"), "err");
      if (!(await hasResetPin().catch(() => false))) return toast(L("আগে “রিসেট” ট্যাবে একটি PIN সেট করুন", "Set a PIN in the Reset tab first"), "err");
      const entries = Object.entries(parsed.collections).filter(([c, a]) => Array.isArray(a) && a.length);
      const total = entries.reduce((s, [, a]) => s + a.length, 0);
      if (!total) return toast(L("ব্যাকআপে কোনো ডেটা নেই", "No data in this backup"), "err");
      const counts = entries.map(([c, a]) => `${c} (${a.length})`).join(", ");
      const CONFIRM = L("রিস্টোর", "RESTORE");
      const m = openModal({
        title: `♻ ${L("ডেটা রিস্টোর", "Restore data")}`, size: "sm",
        body: `<p class="small">${L("ফাইল", "File")}: <b>${esc(file.name)}</b></p>
          <p class="small muted">${L("মোট", "Total")} <b>${total}</b> ${L("ডকুমেন্ট", "documents")} — ${esc(counts)}</p>
          <div class="notice notice-amber small mb">⚠ ${L("একই আইডির ডকুমেন্ট ব্যাকআপের ডেটা দিয়ে বদলে যাবে।", "Documents with the same ID will be overwritten with the backup data.")}</div>
          <div class="field"><label class="req">${L("রিসেট PIN", "Reset PIN")}</label><input class="input" id="rs-pin" type="password" inputmode="numeric" maxlength="8" autocomplete="off"></div>
          <div class="field"><label class="req">${L(`নিশ্চিত করতে লিখুন: ${CONFIRM}`, `Type ${CONFIRM} to confirm`)}</label><input class="input" id="rs-confirm" autocomplete="off"></div>
          <div id="rs-mlog" class="small muted"></div>`,
        footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="rs-ok">♻ ${L("রিস্টোর শুরু করুন", "Start restore")}</button>`,
      });
      $("#rs-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
        if ($("#rs-confirm", m.el).value.trim() !== CONFIRM) return toast(L(`“${CONFIRM}” লিখে নিশ্চিত করুন`, `Type “${CONFIRM}” to confirm`), "err");
        const pin = $("#rs-pin", m.el).value;
        const mlog = $("#rs-mlog", m.el);
        try {
          const n = await restoreFromBackup({ pin, data: parsed, onProgress: (c, k) => { mlog.textContent = L("রিস্টোর হচ্ছে: ", "Restoring: ") + c + " (" + k + ")"; } });
          toast(L(`রিস্টোর সম্পন্ন ✓ — ${n} ডকুমেন্ট`, `Restore complete ✓ — ${n} documents`)); m.close();
          setTimeout(() => location.reload(), 900);
        } catch (er) { toast(errMsg(er), "err"); }
      });
    };
    if (tab === "audit") loadAudit();
    if (tab === "danger") wireDanger();
  };

  async function reauth() {
    // পরিচয় যাচাই: অ্যাকাউন্টের পাসওয়ার্ড (ইমেইল থেকে রিসেটযোগ্য) চেয়ে নিশ্চিত হই — PIN ভুলে গেলেও এভাবে নতুন PIN রাখা যায়
    return new Promise((resolve) => {
      const m = openModal({
        title: L("পরিচয় নিশ্চিত করুন", "Confirm it's you"), size: "sm",
        body: `<p class="small muted">${L("নিরাপত্তার জন্য আপনার অ্যাকাউন্টের পাসওয়ার্ড দিন।", "For security, enter your account password.")}</p>
          <div class="field"><label class="req">${L("অ্যাকাউন্ট পাসওয়ার্ড", "Account password")}</label><input class="input" id="ra-pw" type="password" autocomplete="current-password"></div>
          <p class="tiny muted">${L("পাসওয়ার্ড মনে নেই? নিচের “রিসেট ইমেইল পাঠান” দিয়ে ইমেইলে লিংক নিন, পাসওয়ার্ড বদলে আবার চেষ্টা করুন।", "Forgot it? Use “Send reset email” to get a link by email, change it, then try again.")}</p>
          <button class="btn btn-ghost btn-sm" id="ra-reset" type="button">✉ ${L("রিসেট ইমেইল পাঠান", "Send reset email")}</button>`,
        footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="ra-ok">${L("নিশ্চিত", "Confirm")}</button>`,
        onClose: () => resolve(false),
      });
      $("#ra-reset", m.el).onclick = async () => { try { await sendPasswordResetEmail(auth, store.profile.email); toast(L("ইমেইলে রিসেট লিংক পাঠানো হয়েছে", "Reset link sent to your email")); } catch (e) { toast(errMsg(e), "err"); } };
      $("#ra-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
        const pw = $("#ra-pw", m.el).value;
        if (!pw) return toast(L("পাসওয়ার্ড দিন", "Enter password"), "err");
        try {
          await reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(store.profile.email, pw));
          m._resolved = true; m.close(); resolve(true);
        } catch (er) { toast(errMsg(er), "err"); }
      });
    });
  }

  async function wireDanger() {
    const st = $("#pin-state", el);
    const pinSet = await hasResetPin().catch(() => false);
    if (st) st.innerHTML = pinSet
      ? `<span class="badge badge-green">✓ ${L("PIN সেট করা আছে", "PIN is set")}</span>`
      : `<span class="badge badge-amber">${L("এখনও PIN সেট করা হয়নি", "No PIN set yet")}</span> <span class="muted">— ${L("ডেটা মুছতে হলে আগে একটি PIN রাখুন।", "set one before you can wipe data.")}</span>`;

    const setPin = async (requireReauth) => {
      if (requireReauth && !(await reauth())) return;
      const m = openModal({
        title: L("রিসেট PIN সেট করুন", "Set reset PIN"), size: "sm",
        body: `<div class="field"><label class="req">${L("নতুন PIN (৪–৮ অঙ্ক)", "New PIN (4–8 digits)")}</label><input class="input" id="p1" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password"></div>
          <div class="field"><label class="req">${L("আবার দিন", "Confirm PIN")}</label><input class="input" id="p2" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password"></div>`,
        footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="p-ok">${L("সংরক্ষণ", "Save")}</button>`,
      });
      $("#p-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
        const a = $("#p1", m.el).value, b = $("#p2", m.el).value;
        if (!/^\d{4,8}$/.test(a)) return toast(L("৪–৮ অঙ্কের PIN দিন", "Enter a 4–8 digit PIN"), "err");
        if (a !== b) return toast(L("দুটি PIN মিলছে না", "PINs do not match"), "err");
        try { await setResetPin(a); toast(L("PIN সংরক্ষিত হয়েছে", "PIN saved")); m.close(); wireDanger(); } catch (er) { toast(errMsg(er), "err"); }
      });
    };

    const sp = $("#set-pin", el); if (sp) sp.onclick = () => setPin(pinSet); // আগে PIN থাকলে পরিচয় যাচাই করে বদলাতে হবে
    const fp = $("#forgot-pin", el); if (fp) fp.onclick = () => setPin(true); // ভুলে গেলে: পরিচয় যাচাই (ইমেইল-নির্ভর) করে নতুন PIN

    const wipe = $("#wipe", el);
    if (wipe) wipe.onclick = async () => {
      if (!pinSet) return toast(L("আগে রিসেট PIN সেট করুন", "Set a reset PIN first"), "err");
      const CONFIRM = L("মুছুন", "DELETE");
      const m = openModal({
        title: `🧹 ${L("সব ডেটা মুছে ফেলুন", "Clear all data")}`, size: "sm",
        body: `<div class="notice notice-red small mb">⚠ ${L("এটি ফেরানো যাবে না। সব অর্ডার, ইনভয়েস, কালেকশন, লেজার, কাস্টমার এবং SR/কাস্টমার অ্যাকাউন্ট মুছে যাবে।", "This cannot be undone. All orders, invoices, collections, ledger, customers and SR/customer accounts will be deleted.")}</div>
          <label class="check mb"><input type="checkbox" id="w-master"> ${L("প্রোডাক্ট ও এলাকাও মুছে ফেলুন", "Also delete products & areas")}</label>
          <div class="field"><label class="req">${L("রিসেট PIN", "Reset PIN")}</label><input class="input" id="w-pin" type="password" inputmode="numeric" maxlength="8" autocomplete="off"></div>
          <div class="field"><label class="req">${L(`নিশ্চিত করতে লিখুন: ${CONFIRM}`, `Type ${CONFIRM} to confirm`)}</label><input class="input" id="w-confirm" autocomplete="off"></div>
          <div id="w-log" class="small muted"></div>`,
        footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-danger" id="w-ok">🧹 ${L("চিরতরে মুছে ফেলুন", "Delete permanently")}</button>`,
      });
      $("#w-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
        const pin = $("#w-pin", m.el).value, conf = $("#w-confirm", m.el).value.trim();
        if (conf !== CONFIRM) return toast(L(`“${CONFIRM}” লিখে নিশ্চিত করুন`, `Type “${CONFIRM}” to confirm`), "err");
        const includeMaster = $("#w-master", m.el).checked;
        const log = $("#w-log", m.el);
        try {
          await factoryReset({ pin, includeMaster, onProgress: (c) => { log.textContent = L("মুছছে: ", "Deleting: ") + c; } });
          log.textContent = ""; toast(L("সব ডেটা মুছে ফেলা হয়েছে ✓ — পরিষ্কার শুরু", "All data cleared ✓ — fresh start")); m.close();
          setTimeout(() => location.reload(), 800);
        } catch (er) { toast(errMsg(er), "err"); }
      });
    };
  }
  async function loadAudit() {
    try {
      const s = await getDocs(query(collection(db, "audit_logs"), orderBy("at", "desc"), limit(100)));
      $("#audit", el).innerHTML = `<div class="table-wrap"><table class="tbl stack"><thead><tr><th>${L("সময়", "Time")}</th><th>${L("কে", "Who")}</th><th>${L("কাজ", "Action")}</th><th>${L("লক্ষ্য", "Target")}</th></tr></thead><tbody>${
        s.docs.map((d) => { const a = d.data(); return `<tr><td data-l="${L("সময়", "Time")}">${fmtDate(a.at, true)}</td><td data-l="${L("কে", "Who")}">${esc(a.byName)}</td><td data-l="${L("কাজ", "Action")}"><span class="pill">${esc(a.action)}</span></td><td data-l="${L("লক্ষ্য", "Target")}" class="small">${esc(a.target)}</td></tr>`; }).join("")}</tbody></table></div>`;
    } catch (e) { $("#audit", el).innerHTML = esc(errMsg(e)); }
  }
  paint();
}
