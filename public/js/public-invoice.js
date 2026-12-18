// কাস্টমারের জন্য পাবলিক ইনভয়েস পাতা: invoice.html?t=<গোপন টোকেন>
// শুধু টোকেন জানা থাকলেই এই একটি ইনভয়েস দেখা যায়; তালিকা বা অন্য কোনো ডাটা দেখা যায় না।
import { db, doc, getDoc } from "./firebase.js";
import { L, esc, $, setLang, getLang, money } from "./utils.js";
import { invoiceSheetHTML, fitSheet, buildPdf, printSheet, thermalReceiptHTML, printThermal, qrDataURL } from "./invoice-render.js";

const token = new URLSearchParams(location.search).get("t") || "";
setLang(localStorage.getItem("be_lang") || "bn");
let inv = null, logo = null, qr = null, stopFit = null;

async function load() {
  if (!/^[A-Za-z0-9]{16,64}$/.test(token)) return fail();
  try {
    const s = await getDoc(doc(db, "public_invoices", token));
    if (!s.exists()) return fail();
    inv = s.data();
    try { const l = await getDoc(doc(db, "settings", "logo")); logo = l.exists() ? (l.data().invoice || l.data().data) : null; } catch {}
    try { qr = await qrDataURL(location.href); } catch {}
    paint();
  } catch (e) { fail(e.message); }
}
function fail(msg) {
  $("#scaler").innerHTML = `<div class="card center"><div style="font-size:2.4rem">🔍</div><h2>${L("ইনভয়েস পাওয়া যায়নি", "Invoice not found")}</h2><p class="muted">${esc(msg || L("লিংকটি সঠিক কিনা দেখুন।", "Please check the link."))}</p></div>`;
}
const html = () => invoiceSheetHTML(inv, { logo, qr, verifyUrl: "" });
function paint() {
  const b = inv.biz || {};
  document.title = `${inv.no} — ${b.nameEn || b.nameBn}`;
  $("#pub-title").innerHTML = `${esc(getLang() === "en" ? b.nameEn || b.nameBn : b.nameBn)} · ${esc(inv.no)} · ${money(inv.total)}`;
  $("#scaler").innerHTML = html();
  if (stopFit) stopFit();
  stopFit = fitSheet($("#scaler"));
  $("#b-pdf").disabled = false; $("#b-print").disabled = false; $("#b-rcpt").disabled = false;
  $("#b-lang").textContent = getLang() === "bn" ? "EN" : "বাং";
}
$("#b-pdf").onclick = async (e) => {
  const b = e.currentTarget; b.disabled = true; b.innerHTML = `<span class="spinner"></span>`;
  try { await buildPdf(html(), `${inv.no}.pdf`); } catch (er) { alert(er.message); }
  b.disabled = false; b.textContent = "⬇ PDF";
};
$("#b-print").onclick = () => printSheet(html());
$("#b-rcpt").onclick = () => {
  const width = Number(localStorage.getItem("be_rcpt_w")) || 80;
  printThermal(thermalReceiptHTML(inv, { logo, qr, verifyUrl: location.href, width }), width);
};
$("#b-lang").onclick = () => { setLang(getLang() === "bn" ? "en" : "bn"); if (inv) paint(); };
load();
