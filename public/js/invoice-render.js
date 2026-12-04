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
        ${qr ? L("QR স্ক্যান করে এই ইনভয়েস যাচাই করুন", "Scan the QR to verify this invoice") + (verifyUrl ? `<br><span style="font-size:7pt;word-break:break-all">${esc(verifyUrl)}</span>` : "") : ""}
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
