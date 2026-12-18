// A4 ইনভয়েস তৈরি, PDF, প্রিন্ট ও WhatsApp — অ্যাপ ও পাবলিক ইনভয়েস পাতা দুই জায়গাতেই ব্যবহৃত
import { L, esc, money, qtyFmt, fmtDate, amountInWords, num, loadScript, getLang, toWaNumber } from "./utils.js";

const UNIT = { pcs: ["পিস", "pcs"], length: ["লেন্থ", "length"], bundle: ["বান্ডেল", "bundle"], ft: ["ফুট", "ft"], box: ["বক্স", "box"], kg: ["কেজি", "kg"], ltr: ["লিটার", "ltr"], can: ["কৌটা", "can"] };
const unitL = (u) => { const x = UNIT[u]; return x ? L(x[0], x[1]) : (u || ""); };
const METHOD = { cash: ["ক্যাশ", "Cash"], bkash: ["bKash", "bKash"], nagad: ["Nagad", "Nagad"], bank: ["ব্যাংক", "Bank"], cheque: ["চেক", "Cheque"], other: ["অন্যান্য", "Other"] };

export async function qrDataURL(text) {
  await loadScript("/vendor/qrcode.js");
  const qr = window.qrcode(0, "M"); qr.addData(text); qr.make();
  return qr.createDataURL(4, 0);
}

/** ইনভয়েসের A4 পাতা (HTML) */
export function invoiceSheetHTML(inv, { logo = null, qr = null, verifyUrl = "" } = {}) {
  const b = inv.biz || {};
  const c = inv.customer || {};
  const en = getLang() === "en";
  const name1 = en ? (b.nameEn || b.nameBn) : (b.nameBn || b.nameEn);
  const name2 = en ? (b.nameBn || "") : (b.nameEn || "");
  const logoHtml = logo ? `<img class="inv-logo" src="${logo}" alt="">` : `<div class="inv-logo-mark">${esc((b.nameBn || "বি").trim().charAt(0))}</div>`;
  const rows = (inv.items || []).map((it, i) => `
    <tr>
      <td class="c">${num(i + 1)}</td>
      <td><div class="d1">${esc(it.name)}${it.size ? " — " + esc(it.size) : ""}</div>${it.spec || it.brand ? `<div class="d2">${esc([it.spec, it.brand].filter(Boolean).join(" · "))}</div>` : ""}</td>
      <td class="r">${qtyFmt(it.qty)} ${esc(unitL(it.unit))}</td>
      <td class="r">${money(it.price, false)}</td>
      <td class="r">${it.lineDisc ? money(it.lineDisc, false) : "—"}</td>
      <td class="r">${money(it.qty * it.price - (it.lineDisc || 0), false)}</td>
    </tr>`).join("");
  const payLines = (b.paymentInfo || "").trim();
  return `
  <div class="inv-sheet" data-no="${esc(inv.no)}">
    <div class="inv-top"></div>
    <div class="inv-pad">
      <div class="inv-head">
        <div class="inv-biz">${logoHtml}
          <div style="min-width:0">
            <div class="inv-bn">${esc(name1)}</div>
            ${name2 ? `<div class="inv-en">${esc(name2)}</div>` : ""}
            ${b.tagline ? `<div class="inv-tag">${esc(b.tagline)}</div>` : ""}
            <div class="inv-contact">${esc(b.address || "")}<br>
              ${[b.phone, b.phone2].filter(Boolean).map((p) => "☎ " + esc(p)).join("  ")}${b.email ? "  ✉ " + esc(b.email) : ""}${b.website ? "  🌐 " + esc(b.website) : ""}
              ${b.vatMode && b.bin ? `<br><b>BIN:</b> ${esc(b.bin)}` : ""}</div>
          </div>
        </div>
        <div class="inv-title">
          <div class="t1">${b.vatMode ? L("কর চালানপত্র", "TAX INVOICE") : L("ইনভয়েস", "INVOICE")}</div>
          <div class="t2">${b.vatMode ? L("মূসক-৬.৩ ধাঁচে", "Mushak-6.3 format") : L("বিক্রয় রসিদ", "Sales invoice")}</div>
          <div class="inv-meta">
            <div><span>${L("ইনভয়েস নং", "Invoice no.")}</span><b>${esc(inv.no)}</b></div>
            <div><span>${L("তারিখ", "Date")}</span><b>${fmtDate(inv.createdAt, true)}</b></div>
            <div><span>${L("অর্ডার নং", "Order no.")}</span><b style="font-size:8pt">${esc(inv.orderId || "—")}</b></div>
            <div><span>${L("বিক্রয় প্রতিনিধি", "Sales rep")}</span><b>${esc(inv.srName || "—")}</b></div>
          </div>
        </div>
      </div>

      <div class="inv-parties">
        <div class="inv-box"><h4>${L("ক্রেতা", "Bill to")}</h4>
          <div class="big">${esc(c.shopName || "")}</div>
          ${c.ownerName ? `<div class="ln">${L("মালিক", "Owner")}: ${esc(c.ownerName)}</div>` : ""}
          <div class="ln">☎ ${esc(c.mobile || "")}</div>
          ${c.address || c.areaName ? `<div class="ln">${esc([c.address, c.areaName].filter(Boolean).join(", "))}</div>` : ""}
          ${b.vatMode && c.bin ? `<div class="ln"><b>BIN:</b> ${esc(c.bin)}</div>` : ""}
        </div>
        <div class="inv-box"><h4>${L("হিসাবের সারাংশ", "Account summary")}</h4>
          <div class="ln" style="display:flex;justify-content:space-between"><span>${L("আগের বকেয়া", "Previous due")}</span><b>${money(inv.prevDue || 0)}</b></div>
          <div class="ln" style="display:flex;justify-content:space-between"><span>${L("এই ইনভয়েস", "This invoice")}</span><b>${money(inv.total)}</b></div>
          <div class="ln" style="display:flex;justify-content:space-between"><span>${L("এখন জমা", "Paid now")}</span><b>${money(inv.paidNow || 0)}</b></div>
          <div class="ln" style="display:flex;justify-content:space-between;border-top:1px dashed #cfd8d3;margin-top:1mm;padding-top:1mm"><span><b>${L("মোট বকেয়া", "Total due")}</b></span><b style="color:#b7791f">${money(inv.dueAfter || 0)}</b></div>
        </div>
      </div>

      <table class="inv-items">
        <colgroup><col class="c-sl"><col class="c-desc"><col class="c-qty"><col class="c-rate"><col class="c-disc"><col class="c-amt"></colgroup>
        <thead><tr><th class="c">${L("ক্রম", "SL")}</th><th>${L("পণ্যের বিবরণ", "Description")}</th><th class="r">${L("পরিমাণ", "Qty")}</th><th class="r">${L("দর (৳)", "Rate (৳)")}</th><th class="r">${L("ছাড়", "Disc.")}</th><th class="r">${L("মোট (৳)", "Amount (৳)")}</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>

      <div class="inv-bottom">
        <div>
          <div class="inv-words"><div class="lb">${L("কথায়", "In words")}</div><b>${esc(amountInWords(inv.total))}</b></div>
          ${inv.paidNow ? `<div class="inv-pay">✓ ${L("জমা", "Received")} ${money(inv.paidNow)} (${esc(METHOD[inv.payMethod] ? L(...METHOD[inv.payMethod]) : inv.payMethod || "")})</div>` : ""}
          ${payLines ? `<div class="inv-pay"><b>${L("পেমেন্টের মাধ্যম", "Payment options")}:</b>\n${esc(payLines)}</div>` : ""}
        </div>
        <div class="inv-tot">
          <div><span>${L("উপমোট", "Subtotal")}</span><span>${money(inv.subtotal)}</span></div>
          ${inv.discount ? `<div><span>${L("ছাড়", "Discount")}</span><span>− ${money(inv.discount)}</span></div>` : ""}
          ${b.vatMode ? `<div><span>VAT (${num(b.vatRate || 0)}%)</span><span>${money(inv.vat || 0)}</span></div>` : ""}
          ${inv.delivery ? `<div><span>${L("ডেলিভারি চার্জ", "Delivery")}</span><span>${money(inv.delivery)}</span></div>` : ""}
          <div class="gt"><span>${L("সর্বমোট", "Grand total")}</span><span>${money(inv.total)}</span></div>
          ${inv.paidNow ? `<div><span>${L("জমা", "Paid")}</span><span>− ${money(inv.paidNow)}</span></div>` : ""}
          <div class="due"><span>${L("মোট বকেয়া", "Balance due")}</span><span>${money(inv.dueAfter || 0)}</span></div>
        </div>
      </div>

      <div class="inv-sign">
        <div>${L("ক্রেতার স্বাক্ষর", "Customer signature")}</div>
        <div>${L("অনুমোদিত স্বাক্ষর", "Authorised signature")}<br><span style="font-size:7.5pt">${esc(name1)}</span></div>
      </div>
    </div>
    <div class="inv-foot">
      ${qr ? `<div class="qr"><img src="${qr}" alt="QR"></div>` : ""}
      <div class="note">${b.invoiceFooter ? `<b>${esc(b.invoiceFooter)}</b><br>` : ""}
        ${qr ? L("QR স্ক্যান করে এই ইনভয়েস যাচাই করুন", "Scan the QR to verify this invoice") : ""}
        <br><span style="font-size:7pt">${L("কম্পিউটারে তৈরি ইনভয়েস", "Computer-generated invoice")} · ${esc(inv.no)}</span></div>
    </div>
  </div>`;
}

/** স্ক্রিনের চওড়া অনুযায়ী A4 পাতা ছোট করে দেখানো (প্রিন্ট/PDF-এ আসল মাপ) */
export function fitSheet(scaler) {
  const sheet = scaler.querySelector(".inv-sheet"); if (!sheet) return () => {};
  const apply = () => {
    sheet.style.transform = "none";
    const natural = sheet.offsetWidth, h = sheet.offsetHeight;
    const avail = scaler.clientWidth;
    const k = Math.min(1, avail / natural);
    sheet.style.transform = `scale(${k})`;
    sheet.style.margin = "0";
    scaler.style.height = h * k + "px";
    if (k >= 1) { sheet.style.marginLeft = (avail - natural) / 2 + "px"; }
  };
  apply();
  const ro = new ResizeObserver(apply); ro.observe(scaler);
  if (document.fonts?.ready) document.fonts.ready.then(apply);
  return () => ro.disconnect();
}

/** ফোনের স্ক্রিন যত ছোটই হোক, PDF সবসময় আসল A4 মাপে (৭৯৪px) তৈরি হয় — কোনো পাশ কাটে না */
export async function buildPdf(sheetHTML, filename, { save = true } = {}) {
  await loadScript("/vendor/html2pdf.bundle.min.js");
  const holder = document.createElement("div");
  holder.style.cssText = "position:fixed;left:-10000px;top:0;width:794px;background:#fff;z-index:-1";
  holder.innerHTML = sheetHTML;
  const sheet = holder.querySelector(".inv-sheet");
  sheet.classList.add("pdf-mode");
  document.body.appendChild(holder);
  try {
    if (document.fonts?.ready) await document.fonts.ready;
    await Promise.all([...holder.querySelectorAll("img")].map((im) => im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; })));
    const worker = window.html2pdf().set({
      margin: 0, filename,
      image: { type: "jpeg", quality: 0.96 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff", windowWidth: 794, width: 794, scrollX: 0, scrollY: 0 },
      jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
      pagebreak: { mode: ["css", "legacy"], avoid: ["tr", ".inv-bottom", ".inv-sign", ".inv-foot"] },
    }).from(sheet);
    if (save) { await worker.save(); return null; }
    return await worker.outputPdf("blob");
  } finally { holder.remove(); }
}

export function printSheet(sheetHTML) {
  const root = document.createElement("div");
  root.className = "inv-print-root";
  root.innerHTML = sheetHTML;
  document.body.appendChild(root);
  const done = () => { root.remove(); window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  setTimeout(() => window.print(), 200);
  setTimeout(done, 60000);
}

/** ছোট/মোবাইল থার্মাল প্রিন্টার (রেস্টুরেন্ট স্টাইল রসিদ) — ৫৮মিমি বা ৮০মিমি কাগজ।
 *  সরু কাগজে সুন্দরভাবে বসে এমন মনোস্পেস ("রসিদ") ফন্ট ও কম্প্যাক্ট লেআউট। */
export function thermalReceiptHTML(inv, { logo = null, qr = null, verifyUrl = "", width = 80 } = {}) {
  const b = inv.biz || {};
  const c = inv.customer || {};
  const en = getLang() === "en";
  const name1 = en ? (b.nameEn || b.nameBn) : (b.nameBn || b.nameEn);
  const name2 = en ? (b.nameBn || "") : (b.nameEn || "");
  const row = (k, v, cls = "") => `<div class="r-row ${cls}"><span>${k}</span><span>${v}</span></div>`;
  const items = (inv.items || []).map((it) => {
    const amt = it.qty * it.price - (it.lineDisc || 0);
    return `<div class="r-item">
      <div class="r-item-name">${esc(it.name)}${it.size ? " — " + esc(it.size) : ""}</div>
      <div class="r-row r-item-line"><span>${qtyFmt(it.qty)} ${esc(unitL(it.unit))} × ${money(it.price, false)}</span><span>${money(amt, false)}</span></div>
    </div>`;
  }).join("");
  const payLines = (b.paymentInfo || "").trim();
  return `
  <div class="rcpt" data-w="${width === 58 ? "58" : "80"}" data-no="${esc(inv.no)}">
    ${logo ? `<div class="r-c"><img class="r-logo" src="${logo}" alt=""></div>` : ""}
    <div class="r-c r-biz">${esc(name1)}</div>
    ${name2 ? `<div class="r-c r-biz2">${esc(name2)}</div>` : ""}
    ${b.tagline ? `<div class="r-c r-sub">${esc(b.tagline)}</div>` : ""}
    ${b.address ? `<div class="r-c r-sub">${esc(b.address)}</div>` : ""}
    ${[b.phone, b.phone2].filter(Boolean).length ? `<div class="r-c r-sub">☎ ${esc([b.phone, b.phone2].filter(Boolean).join(", "))}</div>` : ""}
    ${b.vatMode && b.bin ? `<div class="r-c r-sub">BIN: ${esc(b.bin)}</div>` : ""}
    <div class="r-hr"></div>
    <div class="r-c r-ttl">${b.vatMode ? L("কর চালানপত্র", "TAX INVOICE") : L("বিক্রয় রসিদ", "SALES RECEIPT")}</div>
    ${row(L("ইনভয়েস", "Invoice"), esc(inv.no))}
    ${row(L("তারিখ", "Date"), fmtDate(inv.createdAt, true))}
    ${row(L("ক্রেতা", "Customer"), esc(c.shopName || ""))}
    ${c.mobile ? row(L("মোবাইল", "Mobile"), esc(c.mobile)) : ""}
    ${(c.address || c.areaName) ? `<div class="r-addr">${L("ঠিকানা", "Address")}: ${esc([c.address, c.areaName].filter(Boolean).join(", "))}</div>` : ""}
    ${inv.srName ? row(L("বিক্রয় প্রতিনিধি", "Sales rep"), esc(inv.srName)) : ""}
    <div class="r-hr"></div>
    ${items}
    <div class="r-hr"></div>
    ${row(L("উপমোট", "Subtotal"), money(inv.subtotal))}
    ${inv.discount ? row(L("ছাড়", "Discount"), "− " + money(inv.discount)) : ""}
    ${b.vatMode ? row(`VAT (${num(b.vatRate || 0)}%)`, money(inv.vat || 0)) : ""}
    ${inv.delivery ? row(L("ডেলিভারি", "Delivery"), money(inv.delivery)) : ""}
    ${row(L("সর্বমোট", "Grand total"), money(inv.total), "r-grand")}
    ${inv.paidNow ? row(L("জমা", "Paid"), "− " + money(inv.paidNow)) : ""}
    ${(inv.prevDue || 0) ? row(L("আগের বকেয়া", "Previous due"), money(inv.prevDue)) : ""}
    ${row(L("মোট বকেয়া", "Balance due"), money(inv.dueAfter || 0), "r-due")}
    <div class="r-hr"></div>
    <div class="r-words">${L("কথায়", "In words")}: ${esc(amountInWords(inv.total))}</div>
    ${inv.paidNow ? `<div class="r-sub2">✓ ${L("জমা", "Received")} ${money(inv.paidNow)}${inv.payMethod ? " (" + esc(METHOD[inv.payMethod] ? L(...METHOD[inv.payMethod]) : inv.payMethod) + ")" : ""}</div>` : ""}
    ${payLines ? `<div class="r-hr"></div><div class="r-sub2" style="white-space:pre-line">${esc(payLines)}</div>` : ""}
    <div class="r-hr"></div>
    ${qr ? `<div class="r-c"><img class="r-qr" src="${qr}" alt="QR"></div><div class="r-c r-foot">${L("QR স্ক্যান করে ইনভয়েস যাচাই করুন", "Scan QR to verify")}</div>` : ""}
    ${b.invoiceFooter ? `<div class="r-c r-foot"><b>${esc(b.invoiceFooter)}</b></div>` : ""}
    <div class="r-c r-foot">${L("ধন্যবাদ — আবার আসবেন", "Thank you — visit again")}</div>
    <div class="r-c r-foot" style="opacity:.75">${esc(inv.no)}</div>
  </div>`;
}

/** থার্মাল রসিদ প্রিন্ট: কাগজের প্রস্থ অনুযায়ী @page সাইজ বসিয়ে ব্রাউজারের প্রিন্ট খোলে
 *  (প্রিন্ট ডায়ালগে থার্মাল প্রিন্টার বা "Save as PDF" বেছে নেওয়া যায়) */
export function printThermal(receiptHTML, width = 80) {
  const w = width === 58 ? 58 : 80;
  const root = document.createElement("div");
  root.className = "rcpt-print-root";
  root.innerHTML = receiptHTML;
  const style = document.createElement("style");
  style.className = "rcpt-print-style";
  style.textContent = `@media print{
    @page{size:${w}mm auto;margin:0}
    html,body{background:#fff!important;margin:0!important}
    body *{visibility:hidden!important}
    .rcpt-print-root,.rcpt-print-root *{visibility:visible!important}
    .rcpt-print-root{position:absolute;left:0;top:0;width:${w}mm}
    .rcpt-print-root .rcpt{box-shadow:none;margin:0;width:${w}mm}
  }`;
  document.body.appendChild(style);
  document.body.appendChild(root);
  const done = () => { root.remove(); style.remove(); window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  setTimeout(() => window.print(), 250);
  setTimeout(done, 60000);
}

export function waText(inv, url, srName) {
  const b = inv.biz || {};
  const lines = getLang() === "en" ? [
    `Assalamu Alaikum, ${inv.customer?.shopName || ""}.`,
    `${b.nameEn || b.nameBn} — Invoice #${inv.no}`,
    `Date: ${fmtDate(inv.createdAt)} | Total: ${money(inv.total)}`,
    `Previous due: ${money(inv.prevDue || 0)} | Current due: ${money(inv.dueAfter || 0)}`,
    `View / download invoice: ${url}`,
    `Thank you${srName ? " — " + srName : ""}`,
  ] : [
    `আসসালামু আলাইকুম, ${inv.customer?.shopName || ""}।`,
    `${b.nameBn || b.nameEn} — ইনভয়েস #${inv.no}`,
    `তারিখ: ${fmtDate(inv.createdAt)} | মোট: ${money(inv.total)}`,
    `আগের বকেয়া: ${money(inv.prevDue || 0)} | বর্তমান বকেয়া: ${money(inv.dueAfter || 0)}`,
    `ইনভয়েস দেখুন/ডাউনলোড: ${url}`,
    `ধন্যবাদ${srName ? " — " + srName : ""}`,
  ];
  return lines.join("\n");
}
export function waLink(number, text) {
  const n = toWaNumber(number);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null;
}
