import { db, doc, getDoc } from "../firebase.js";
import { store } from "../store.js";
import { L, esc, $, $$, toast, errMsg, money, fmtDate, openModal } from "../utils.js";
import { pageHead, withBusy, skeleton } from "../ui.js";
import { publicInvoiceUrl, logInvoiceShare } from "../data.js";
import { invoiceSheetHTML, fitSheet, buildPdf, printSheet, thermalReceiptHTML, printThermal, qrDataURL, waText } from "../invoice-render.js";
import { openWhatsApp } from "../wa-send.js";

export default async function render({ el, params, setTitle }) {
  setTitle(L("ইনভয়েস", "Invoice"));
  el.innerHTML = skeleton(3);
  let inv;
  try {
    const s = await getDoc(doc(db, "invoices", params.id));
    if (!s.exists()) { el.innerHTML = `<div class="card">${L("ইনভয়েস পাওয়া যায়নি", "Invoice not found")}</div>`; return; }
    inv = { id: s.id, ...s.data() };
  } catch (e) { el.innerHTML = `<div class="notice notice-red">${esc(errMsg(e))}</div>`; return; }
  setTitle(inv.no);
  const url = publicInvoiceUrl(inv.token);
  let qr = null; try { qr = await qrDataURL(url); } catch {}
  const html = () => invoiceSheetHTML(inv, { logo: store.invoiceLogo || store.logo, qr, verifyUrl: url });
  const fname = `${inv.no}-${(inv.customer?.shopName || "").replace(/[^\p{L}\p{N}]+/gu, "_").slice(0, 30)}.pdf`;

  el.innerHTML = pageHead(esc(inv.no), `${esc(inv.customer?.shopName || "")} · ${fmtDate(inv.createdAt, true)} · ${money(inv.total)}`, "") + `
    <div class="card mb no-print">
      <div class="row">
        <button class="btn btn-wa" id="b-wa">🟢 ${L("WhatsApp-এ পাঠান", "Send on WhatsApp")}</button>
        <button class="btn btn-primary" id="b-pdf">⬇ ${L("PDF ডাউনলোড (A4)", "Download PDF (A4)")}</button>
        <button class="btn btn-ghost" id="b-print">🖨 ${L("প্রিন্ট (A4)", "Print (A4)")}</button>
        <button class="btn btn-ghost" id="b-rcpt">🧾 ${L("রসিদ প্রিন্ট (ছোট প্রিন্টার)", "Receipt print (small printer)")}</button>
        <button class="btn btn-ghost" id="b-copy">🔗 ${L("লিংক কপি", "Copy link")}</button>
      </div>
      ${inv.lastSharedAt ? `<div class="small muted mt">✓ ${L("শেষ পাঠানো", "Last sent")}: ${fmtDate(inv.lastSharedAt, true)} → ${esc(inv.lastSharedTo || "")}</div>` : ""}
    </div>
    <div class="inv-scaler" id="scaler">${html()}</div>`;
  const stopFit = fitSheet($("#scaler", el));

  $("#b-wa", el).onclick = () => openWhatsApp({
    customerId: inv.customerId,
    title: L("ইনভয়েস WhatsApp-এ পাঠান", "Send invoice on WhatsApp"),
    text: waText(inv, url, store.profile?.role === "sr" ? store.profile.name : inv.srName),
    onSent: (n) => logInvoiceShare(inv.id, n),
    makePdf: async () => ({ blob: await buildPdf(html(), fname, { save: false }), name: fname }),
  });
  $("#b-pdf", el).onclick = (e) => withBusy(e.currentTarget, async () => { try { await buildPdf(html(), fname); } catch (er) { toast(errMsg(er), "err"); } });
  $("#b-print", el).onclick = () => printSheet(html());
  $("#b-rcpt", el).onclick = () => receiptModal();
  $("#b-copy", el).onclick = async () => { try { await navigator.clipboard.writeText(url); toast(L("লিংক কপি হয়েছে", "Link copied")); } catch { prompt("Link", url); } };

  // রসিদ প্রিন্ট (থার্মাল/মোবাইল প্রিন্টার) — কাগজের প্রস্থ বেছে প্রিভিউ দেখে প্রিন্ট
  function receiptModal() {
    let width = Number(localStorage.getItem("be_rcpt_w")) || 80;
    const rHtml = () => thermalReceiptHTML(inv, { logo: store.invoiceLogo || store.logo, qr, verifyUrl: url, width });
    const m = openModal({
      title: `🧾 ${L("রসিদ প্রিন্ট", "Receipt print")}`, size: "sm",
      body: `<p class="small muted">${L("ছোট/মোবাইল থার্মাল প্রিন্টারের (রেস্টুরেন্ট স্টাইল) জন্য। কাগজের প্রস্থ বেছে নিন — প্রিন্ট ডায়ালগে প্রিন্টার বা “Save as PDF” বেছে নিতে পারবেন।", "For small/mobile thermal printers (restaurant style). Pick your paper width — in the print dialog choose the printer or “Save as PDF”.")}</p>
        <div class="seg mb" id="rw"><button class="${width === 80 ? "on" : ""}" data-w="80">80 mm</button><button class="${width === 58 ? "on" : ""}" data-w="58">58 mm</button></div>
        <div class="rcpt-preview" id="rprev">${rHtml()}</div>`,
      footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="r-print">🖨 ${L("প্রিন্ট করুন", "Print")}</button>`,
    });
    const redraw = () => { $("#rprev", m.el).innerHTML = rHtml(); };
    $$("[data-w]", m.el).forEach((b) => (b.onclick = () => { width = Number(b.dataset.w); localStorage.setItem("be_rcpt_w", width); $$("[data-w]", m.el).forEach((x) => x.classList.toggle("on", x === b)); redraw(); }));
    $("#r-print", m.el).onclick = () => { printThermal(rHtml(), width); m.close(); };
  }
  return stopFit;
}
