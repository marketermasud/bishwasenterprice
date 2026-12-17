import { store } from "../store.js";
import { L, esc, $, money, toast, errMsg } from "../utils.js";
import { pageHead, opt, withBusy, skeleton } from "../ui.js";
import { myCustomerAccount, customerReportPayment } from "../data.js";

export default async function render({ el, setTitle, go }) {
  setTitle(L("পেমেন্ট জানান", "Report payment"));
  const p = store.profile;
  el.innerHTML = pageHead(L("পেমেন্ট জানান", "Report payment"), L("bKash/Nagad/ব্যাংকে পরিশোধ করে এখানে জানান — অফিস যাচাই করে বকেয়া থেকে বাদ দেবে", "Pay via bKash/Nagad/bank and report it here — the office verifies and deducts from your due")) + `<div id="w">${skeleton(3)}</div>`;
  if (!p.customerId) { $("#w", el).innerHTML = `<div class="card"><div class="notice notice-amber">${L("আপনার অ্যাকাউন্ট এখনো কোনো দোকানে যুক্ত হয়নি।", "Your account isn't linked to a shop yet.")}</div></div>`; return; }
  let shop = null;
  try { const a = await myCustomerAccount(p.customerId); shop = a.shop; } catch (e) { $("#w", el).innerHTML = `<div class="notice notice-red">⚠ ${esc(errMsg(e))}</div>`; return; }
  const due = shop?.balance || 0;
  const payInfo = store.settings.paymentInfo || "";
  $("#w", el).innerHTML = `
    <div class="card hero-due mb" style="background:linear-gradient(135deg,var(--brand),var(--brand-600));color:#fff">
      <div class="small" style="opacity:.85">${L("বর্তমান বকেয়া", "Current due")}</div>
      <div style="font-size:1.8rem;font-weight:800">${money(due)}</div>
    </div>
    ${payInfo ? `<div class="notice notice-blue mb"><b>${L("পরিশোধের তথ্য", "Payment info")}:</b><br>${esc(payInfo).replace(/\n/g, "<br>")}</div>` : ""}
    <div class="card">
      <div class="field"><label class="req">${L("কত টাকা দিয়েছেন", "Amount paid")}</label><input class="input" id="amt" type="number" min="1" step="0.01" inputmode="decimal"></div>
      <div class="field"><label class="req">${L("কীভাবে", "Method")}</label><select class="input" id="m">${opt("bkash", "bKash")}${opt("nagad", "Nagad")}${opt("bank", L("ব্যাংক", "Bank"))}${opt("cash", L("নগদ (সরাসরি অফিসে)", "Cash (at office)"))}</select></div>
      <div class="field"><label>${L("ট্রানজেকশন / রেফারেন্স নম্বর", "Transaction / reference no.")}</label><input class="input" id="ref" placeholder="${L("যেমন bKash TrxID", "e.g. bKash TrxID")}"></div>
      <div class="field"><label>${L("নোট (ঐচ্ছিক)", "Note (optional)")}</label><input class="input" id="note"></div>
      <button class="btn btn-primary btn-block" id="ok">${L("পেমেন্ট জানান", "Submit")}</button>
      <p class="hint mt">${L("জমা দিলে অফিস যাচাই করার পর আপনার বকেয়া থেকে বাদ যাবে। যাচাই হওয়া পর্যন্ত “অপেক্ষমাণ” দেখাবে।", "After you submit, the office verifies it and it's deducted from your due. It shows as “pending” until verified.")}</p>
    </div>`;
  $("#ok", el).onclick = (e) => withBusy(e.currentTarget, async () => {
    const amount = Number($("#amt", el).value);
    if (!amount || amount <= 0) return toast(L("টাকার পরিমাণ দিন", "Enter amount"), "err");
    try {
      await customerReportPayment({ customerId: p.customerId, customerName: shop?.shopName || p.name, amount, method: $("#m", el).value, ref: $("#ref", el).value, note: $("#note", el).value });
      toast(L("পেমেন্ট জানানো হয়েছে — অফিস যাচাই করবে", "Reported — the office will verify")); go("/my-account");
    } catch (er) { toast(errMsg(er), "err"); }
  });
}
