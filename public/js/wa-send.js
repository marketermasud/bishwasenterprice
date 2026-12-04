// WhatsApp-এ পাঠানো: কাস্টমারের সেভ করা নম্বর নিজে থেকে বসে, না থাকলে/ভুল হলে অন্য নম্বর দিয়ে পাঠানো ও সেভ করা যায়
import { db, doc, getDoc, updateDoc, serverTimestamp } from "./firebase.js";
import { L, esc, $, $$, toast, errMsg, openModal, normalizeBDMobile, toWaNumber } from "./utils.js";
import { audit } from "./data.js";

/**
 * @param {object} o
 * @param {string} o.customerId
 * @param {string} o.text      — পাঠানোর মেসেজ
 * @param {string} [o.title]
 * @param {Function} [o.onSent] — (number) => void
 * @param {Function} [o.makePdf] — () => Promise<{blob, name}> (ঐচ্ছিক: PDF ফাইল শেয়ার)
 */
export async function openWhatsApp({ customerId, text, title, onSent, makePdf }) {
  let c = {};
  try { const s = await getDoc(doc(db, "customers", customerId)); c = s.exists() ? s.data() : {}; } catch (e) { toast(errMsg(e), "err"); }
  const saved = c.whatsapp || c.mobile || "";
  const usingWa = !!c.whatsapp;
  const m = openModal({
    title: title || L("WhatsApp-এ পাঠান", "Send on WhatsApp"), size: "md",
    body: `
      <div class="field"><label>${L("কাকে পাঠাবেন", "Send to")}</label>
        <label class="check li" style="margin-bottom:8px"><input type="radio" name="wan" value="saved" ${saved ? "checked" : "disabled"}>
          <div class="li-main"><div class="li-t">${esc(saved || L("কোনো নম্বর সেভ নেই", "No number saved"))}</div>
          <div class="li-s">${usingWa ? L("কাস্টমারের সেভ করা WhatsApp নম্বর", "Saved WhatsApp number") : L("কাস্টমারের মোবাইল নম্বর", "Customer's mobile number")} · ${esc(c.shopName || "")}</div></div></label>
        <label class="check li"><input type="radio" name="wan" value="other" ${saved ? "" : "checked"}>
          <div class="li-main"><div class="li-t">${L("অন্য WhatsApp নম্বর", "Another WhatsApp number")}</div>
          <div class="li-s">${L("এই নম্বরে WhatsApp না থাকলে", "If the saved number has no WhatsApp")}</div></div></label>
      </div>
      <div id="other-box" class="${saved ? "hide" : ""}">
        <div class="field"><label>${L("WhatsApp নম্বর", "WhatsApp number")}</label><input class="input" id="wa-other" type="tel" inputmode="tel" placeholder="01XXXXXXXXX"></div>
        <label class="check mb"><input type="checkbox" id="wa-save" checked> ${L("এই নম্বরটি কাস্টমারের WhatsApp নম্বর হিসেবে সেভ করুন (পরের বার নিজে থেকে আসবে)", "Save as the customer's WhatsApp number")}</label>
      </div>
      <div class="field"><label>${L("মেসেজ", "Message")}</label><textarea class="input" id="wa-text" rows="7">${esc(text)}</textarea></div>
      <div class="hint">${L("WhatsApp খুলবে, মেসেজ বসানো থাকবে — শুধু Send চাপুন।", "WhatsApp opens with the message ready — just tap Send.")}</div>`,
    footer: `${makePdf ? `<button class="btn btn-ghost" id="wa-pdf">📎 ${L("PDF ফাইল শেয়ার", "Share PDF file")}</button>` : ""}
      <button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button>
      <button class="btn btn-wa" id="wa-go">🟢 ${L("WhatsApp খুলুন", "Open WhatsApp")}</button>`,
  });
  $$("[name=wan]", m.el).forEach((r) => (r.onchange = () => $("#other-box", m.el).classList.toggle("hide", r.value !== "other" || !r.checked)));

  const pickNumber = async () => {
    const mode = $("[name=wan]:checked", m.el)?.value;
    if (mode === "saved") return saved;
    const raw = $("#wa-other", m.el).value;
    const n = normalizeBDMobile(raw);
    if (!n) { toast(L("সঠিক বাংলাদেশি মোবাইল নম্বর দিন (০১XXXXXXXXX)", "Enter a valid BD mobile (01XXXXXXXXX)"), "err"); return null; }
    if ($("#wa-save", m.el).checked) {
      try { await updateDoc(doc(db, "customers", customerId), { whatsapp: n, whatsappUpdatedAt: serverTimestamp() }); audit("customer.whatsapp", customerId, { whatsapp: n }); toast(L("WhatsApp নম্বর সেভ হয়েছে", "WhatsApp number saved")); }
      catch (e) { toast(errMsg(e), "err"); }
    }
    return n;
  };

  $("#wa-go", m.el).onclick = async () => {
    const n = await pickNumber(); if (!n) return;
    const url = `https://wa.me/${toWaNumber(n)}?text=${encodeURIComponent($("#wa-text", m.el).value)}`;
    window.open(url, "_blank", "noopener");
    onSent && onSent(n);
    m.close();
  };
  const pdfBtn = $("#wa-pdf", m.el);
  if (pdfBtn) pdfBtn.onclick = async () => {
    pdfBtn.disabled = true; pdfBtn.innerHTML = `<span class="spinner dark"></span>`;
    try {
      const { blob, name } = await makePdf();
      const file = new File([blob], name, { type: "application/pdf" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], text: $("#wa-text", m.el).value });
        onSent && onSent("share");
      } else {
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
        toast(L("এই ব্রাউজারে সরাসরি ফাইল শেয়ার হয় না — PDF ডাউনলোড হয়েছে, WhatsApp-এ সংযুক্ত করুন", "File sharing not supported — PDF downloaded"), "warn");
      }
    } catch (e) { if (e.name !== "AbortError") toast(errMsg(e), "err"); }
    finally { pdfBtn.disabled = false; pdfBtn.innerHTML = `📎 ${L("PDF ফাইল শেয়ার", "Share PDF file")}`; }
  };
}
