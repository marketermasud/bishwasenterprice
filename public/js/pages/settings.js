import { db, doc, setDoc, getDocs, collection, query, orderBy, limit, serverTimestamp, deleteField } from "../firebase.js";
import { store, logoHTML, DEFAULT_SETTINGS } from "../store.js";
import { L, esc, $, $$, toast, errMsg, compressImage, downloadFile, fmtDate, isoDay } from "../utils.js";
import { pageHead, withBusy } from "../ui.js";
import { audit } from "../data.js";

const BACKUP_COLLECTIONS = ["settings", "users", "areas", "customers", "customer_phones", "products", "product_costs", "stock_moves", "orders", "invoices", "payments", "ledger", "deposits", "visits", "counters", "audit_logs"];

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
      </div>`;
    if (tab === "audit") body = `<div class="card"><div class="card-head"><h3>${L("অডিট লগ (সাম্প্রতিক ১০০)", "Audit log (latest 100)")}</h3></div><div id="audit">…</div></div>`;

    el.innerHTML = pageHead(L("সেটিংস", "Settings")) + `
      <div class="tabs">${[["biz", L("ব্যবসার প্রোফাইল", "Business profile")], ["inv", L("ইনভয়েস ও VAT", "Invoice & VAT")], ["backup", L("ব্যাকআপ", "Backup")], ["audit", L("অডিট লগ", "Audit log")]]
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
    if (tab === "audit") loadAudit();
  };
  async function loadAudit() {
    try {
      const s = await getDocs(query(collection(db, "audit_logs"), orderBy("at", "desc"), limit(100)));
      $("#audit", el).innerHTML = `<div class="table-wrap"><table class="tbl stack"><thead><tr><th>${L("সময়", "Time")}</th><th>${L("কে", "Who")}</th><th>${L("কাজ", "Action")}</th><th>${L("লক্ষ্য", "Target")}</th></tr></thead><tbody>${
        s.docs.map((d) => { const a = d.data(); return `<tr><td data-l="${L("সময়", "Time")}">${fmtDate(a.at, true)}</td><td data-l="${L("কে", "Who")}">${esc(a.byName)}</td><td data-l="${L("কাজ", "Action")}"><span class="pill">${esc(a.action)}</span></td><td data-l="${L("লক্ষ্য", "Target")}" class="small">${esc(a.target)}</td></tr>`; }).join("")}</tbody></table></div>`;
    } catch (e) { $("#audit", el).innerHTML = esc(errMsg(e)); }
  }
  paint();
}
