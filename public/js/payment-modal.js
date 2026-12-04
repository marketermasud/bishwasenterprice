import { store, isAdmin } from "./store.js";
import { L, esc, $, toast, errMsg, openModal, money, PAY_METHODS, round2 } from "./utils.js";
import { withBusy, opt } from "./ui.js";
import { submitPayment } from "./data.js";
import { openWhatsApp } from "./wa-send.js";

/** কালেকশন জমা: SR জমা দিলে "যাচাইয়ের অপেক্ষায়", অ্যাডমিন জমা নিলে সাথে সাথে যাচাইকৃত */
export function openPaymentModal(customer, { onDone } = {}) {
  const admin = isAdmin();
  const methods = PAY_METHODS();
  const m = openModal({
    title: `${L("কালেকশন", "Collection")} — ${esc(customer.shopName)}`, size: "md",
    body: `
      <div class="notice notice-blue mb">${L("বর্তমান বকেয়া", "Current due")}: <b>${money(customer.balance || 0)}</b></div>
      <div class="grid g2">
        <div class="field"><label class="req">${L("টাকার পরিমাণ", "Amount")} (৳)</label><input class="input" id="pm-amt" type="number" min="1" step="0.01" inputmode="decimal"></div>
        <div class="field"><label>${L("মাধ্যম", "Method")}</label><select class="input" id="pm-method">${Object.entries(methods).map(([k, v]) => opt(k, v, k === "cash")).join("")}</select></div>
      </div>
      <div class="field" id="pm-ref-box"><label>${L("ট্রানজেকশন আইডি / রেফারেন্স", "Transaction ID / reference")}</label><input class="input" id="pm-ref"></div>
      <div class="grid g3 hide" id="pm-cheque">
        <div class="field"><label>${L("চেক নং", "Cheque no.")}</label><input class="input" id="pm-cno"></div>
        <div class="field"><label>${L("ব্যাংক", "Bank")}</label><input class="input" id="pm-cbank"></div>
        <div class="field"><label>${L("চেকের তারিখ", "Cheque date")}</label><input class="input" id="pm-cdate" type="date"></div>
      </div>
      <div class="field"><label>${L("নোট", "Note")}</label><input class="input" id="pm-note"></div>
      <div class="hint">${admin
        ? L("টাকা নিলেই সাথে সাথে বকেয়া কমবে ও রেকর্ড হবে। বিক্রির কৃতিত্ব থাকবে কাস্টমারের SR-এর, এবং SR তার হিসাবেও এটা দেখতে পাবে।", "Receiving reduces the due immediately and is recorded. Attribution stays with the customer's SR, who will also see it.")
        : L("টাকা নিলেই সাথে সাথে দোকানের বকেয়া কমবে ও রেকর্ড হবে। নগদ নিলে আপনার \"হাতে নগদ\"-এ যোগ হবে — পরে অফিসে জমা দেবেন।", "Receiving reduces the shop's due immediately and is recorded. Cash adds to your 'cash in hand' — deposit it at the office later.")}</div>`,
    footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="pm-ok">${L("জমা নিন", "Receive")}</button>`,
  });
  const meth = $("#pm-method", m.el);
  meth.onchange = () => { $("#pm-cheque", m.el).classList.toggle("hide", meth.value !== "cheque"); $("#pm-ref-box", m.el).classList.toggle("hide", meth.value === "cash"); };
  meth.onchange();
  $("#pm-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
    const amount = round2($("#pm-amt", m.el).value);
    if (!(amount > 0)) return toast(L("টাকার পরিমাণ দিন", "Enter amount"), "err");
    if (["bkash", "nagad", "bank"].includes(meth.value) && !$("#pm-ref", m.el).value.trim()) return toast(L("ট্রানজেকশন আইডি দিন", "Enter transaction ID"), "err");
    try {
      const id = await submitPayment({
        customerId: customer.id, customerName: customer.shopName, srId: customer.assignedSrId, srName: customer.assignedSrName,
        amount, method: meth.value, ref: $("#pm-ref", m.el).value.trim(), note: $("#pm-note", m.el).value.trim(),
        chequeNo: $("#pm-cno", m.el).value.trim(), chequeBank: $("#pm-cbank", m.el).value.trim(), chequeDate: $("#pm-cdate", m.el).value,
      });
      m.close();
      toast(L("কালেকশন রেকর্ড হয়েছে — বকেয়া কমেছে", "Collection recorded — due reduced"));
      onDone && onDone(id);
      offerReceipt(customer, amount, round2((customer.balance || 0) - amount));
    } catch (err) { toast(errMsg(err), "err"); }
  });
}

export function receiptText(shopName, amount, newBal) {
  const s = store.settings;
  return L(
    `আসসালামু আলাইকুম, ${shopName}।\n${s.nameBn} — আপনার ${money(amount)} জমা গ্রহণ করা হয়েছে।\nবর্তমান বকেয়া: ${money(newBal)}\nধন্যবাদ।`,
    `Assalamu Alaikum, ${shopName}.\n${s.nameEn} — we have received ${money(amount)}.\nCurrent due: ${money(newBal)}\nThank you.`);
}
export function offerReceipt(customer, amount, newBal) {
  openWhatsApp({ customerId: customer.id, title: L("রসিদ WhatsApp-এ পাঠান", "Send receipt on WhatsApp"), text: receiptText(customer.shopName, amount, newBal) });
}
