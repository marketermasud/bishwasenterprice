import { store } from "../store.js";
import { L, esc, $, money, fmtDate, errMsg } from "../utils.js";
import { pageHead, empty, skeleton } from "../ui.js";
import { myLedger } from "../data.js";

const typeLabel = (t) => ({ invoice: L("ইনভয়েস (বাকি)", "Invoice"), payment: L("পেমেন্ট", "Payment"), credit_note: L("ছাড়/রিটার্ন", "Credit note"), debit_note: L("সংশোধন (বকেয়া+)", "Debit note") }[t] || t);

export default async function render({ el, setTitle }) {
  setTitle(L("লেজার (লেনদেন)", "Ledger"));
  const p = store.profile;
  el.innerHTML = pageHead(L("আমার লেজার", "My ledger"), L("প্রতিটি কেনা ও পরিশোধের হিসাব", "Every bill and payment, in order")) + `<div id="w">${skeleton(5)}</div>`;
  if (!p.customerId) { $("#w", el).innerHTML = `<div class="card"><div class="notice notice-amber">${L("আপনার অ্যাকাউন্ট এখনো কোনো দোকানে যুক্ত হয়নি।", "Your account isn't linked to a shop yet.")}</div></div>`; return; }
  try {
    const rows = await myLedger(p.customerId);
    $("#w", el).innerHTML = rows.length ? `
      <div class="card"><div class="table-wrap"><table class="tbl stack"><thead><tr>
        <th>${L("তারিখ", "Date")}</th><th>${L("বিবরণ", "Details")}</th><th class="r">${L("বাকি (ডেবিট)", "Debit")}</th><th class="r">${L("জমা (ক্রেডিট)", "Credit")}</th><th class="r">${L("ব্যালান্স", "Balance")}</th>
      </tr></thead><tbody>
        ${rows.map((r) => `<tr>
          <td data-l="${L("তারিখ", "Date")}">${fmtDate(r.at, true)}</td>
          <td data-l="${L("বিবরণ", "Details")}"><b>${typeLabel(r.type)}</b>${r.ref ? ` <span class="pill">${esc(r.ref)}</span>` : ""}${r.note ? `<div class="tiny muted">${esc(r.note)}</div>` : ""}</td>
          <td class="r" data-l="${L("ডেবিট", "Debit")}">${r.debit ? money(r.debit) : "—"}</td>
          <td class="r" data-l="${L("ক্রেডিট", "Credit")}" style="color:var(--green)">${r.credit ? money(r.credit) : "—"}</td>
          <td class="r" data-l="${L("ব্যালান্স", "Balance")}"><b>${money(r.balanceAfter || 0)}</b></td>
        </tr>`).join("")}
      </tbody></table></div></div>
      <p class="hint mt">${L("ডেবিট = আপনার বকেয়া বেড়েছে (নতুন কেনা)। ক্রেডিট = পরিশোধ/ছাড়ে বকেয়া কমেছে।", "Debit = your due went up (new purchase). Credit = payment/discount lowered it.")}</p>`
      : empty(L("এখনও কোনো লেনদেন নেই", "No transactions yet"), "📒");
  } catch (e) { $("#w", el).innerHTML = `<div class="notice notice-red">⚠ ${esc(errMsg(e))}</div>`; }
}
