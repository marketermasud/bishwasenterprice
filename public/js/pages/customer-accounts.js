import { L, esc, $, $$, toast, errMsg, openModal, fmtDate, money, normalizeBDMobile, confirmBox } from "../utils.js";
import { pageHead, empty, skeleton, withBusy, opt, avatar } from "../ui.js";
import {
  getAreas, createCustomer, createCustomerInvite, getCustomerInvites, setInviteActive,
  getPendingCustomers, getCustomerUsers, getDirectCustomers, approveCustomerAccount, rejectCustomerAccount,
} from "../data.js";

export default function render({ el, setTitle, go }) {
  setTitle(L("কাস্টমার অ্যাকাউন্ট", "Customer accounts"));
  let tab = "pending";
  let pending = [], accounts = [], invites = [], direct = [], dmap = {};

  el.innerHTML = pageHead(L("কাস্টমার অ্যাকাউন্ট", "Customer accounts"),
    L("আপনার নিজের (ডাইরেক্ট) কাস্টমারদের লগইন — SR-রা এদের দেখে না", "Your own (direct) customers' logins — hidden from SRs"),
    `<button class="btn btn-primary" id="new">＋ ${L("নতুন কাস্টমার + কোড", "New customer + code")}</button>`) + `
    <div class="tabs" id="tabs">
      <button class="tab on" data-tb="pending">${L("অনুমোদন", "Approvals")} <span class="pill" id="pc"></span></button>
      <button class="tab" data-tb="accounts">${L("অ্যাকাউন্ট", "Accounts")}</button>
      <button class="tab" data-tb="codes">${L("অ্যাক্সেস কোড", "Access codes")}</button>
    </div>
    <div id="body">${skeleton(4)}</div>`;

  $("#new", el).onclick = () => newCustomerModal();
  $$("[data-tb]", el).forEach((b) => b.onclick = () => { tab = b.dataset.tb; $$("[data-tb]", el).forEach((x) => x.classList.toggle("on", x === b)); paint(); });

  async function load() {
    try {
      [pending, accounts, invites, direct] = await Promise.all([getPendingCustomers(), getCustomerUsers(), getCustomerInvites(), getDirectCustomers()]);
      accounts = accounts.filter((u) => u.status === "active");
      dmap = Object.fromEntries(direct.map((c) => [c.id, c]));
      const pc = $("#pc", el); if (pc) { pc.textContent = pending.length || ""; pc.classList.toggle("hide", !pending.length); }
      paint();
    } catch (e) { $("#body", el).innerHTML = `<div class="notice notice-red">⚠ ${esc(errMsg(e))}</div>`; }
  }

  function paint() {
    const box = $("#body", el); if (!box) return;
    if (tab === "pending") {
      box.innerHTML = pending.length ? `<div class="list">${pending.map((u) => `<div class="li">
        ${avatar(u)}<div class="li-main"><div class="li-t">${esc(u.name)}</div><div class="li-s">${esc(u.phone || "")} · ${esc(u.email || "")} · ${fmtDate(u.createdAt)}</div></div>
        <div class="row"><button class="btn btn-primary btn-sm" data-ap="${u.id}">${L("লিংক ও অনুমোদন", "Link & approve")}</button>
        <button class="btn btn-ghost btn-sm" data-rj="${u.id}">${L("বাতিল", "Reject")}</button></div></div>`).join("")}</div>`
        : empty(L("অনুমোদনের অপেক্ষায় কোনো কাস্টমার নেই", "No customers awaiting approval"), "✅");
      $$("[data-ap]", box).forEach((b) => b.onclick = () => approveModal(pending.find((u) => u.id === b.dataset.ap)));
      $$("[data-rj]", box).forEach((b) => b.onclick = async () => {
        const r = await confirmBox(L("এই আবেদন বাতিল করবেন?", "Reject this request?"), { danger: true, input: L("কারণ (ঐচ্ছিক)", "Reason (optional)") });
        if (r === false) return;
        try { await rejectCustomerAccount(b.dataset.rj, r || ""); toast(L("বাতিল করা হয়েছে", "Rejected")); load(); } catch (e) { toast(errMsg(e), "err"); }
      });
    } else if (tab === "accounts") {
      box.innerHTML = accounts.length ? `<div class="list">${accounts.map((u) => { const c = dmap[u.customerId]; return `<div class="li">
        ${avatar(u)}<div class="li-main"><div class="li-t">${esc(u.name)}</div><div class="li-s">${esc(u.phone || "")} · ${c ? `🏪 ${esc(c.shopName)}` : `<span style="color:var(--amber)">${L("দোকান লিংক নেই", "no shop linked")}</span>`}</div></div>
        ${c ? `<a class="btn btn-ghost btn-sm" href="#/customers/${esc(c.id)}">${L("অ্যাকাউন্ট দেখুন", "View")} →</a>` : `<button class="btn btn-primary btn-sm" data-ap="${u.id}">${L("দোকান লিংক", "Link shop")}</button>`}</div>`; }).join("")}</div>`
        : empty(L("এখনও কোনো সক্রিয় কাস্টমার অ্যাকাউন্ট নেই", "No active customer accounts yet"), "👤");
      $$("[data-ap]", box).forEach((b) => b.onclick = () => approveModal(accounts.find((u) => u.id === b.dataset.ap)));
    } else {
      box.innerHTML = invites.length ? `<div class="list">${invites.map((iv) => { const c = dmap[iv.customerId]; return `<div class="li">
        <span class="avatar" style="background:var(--brand-50);color:var(--brand);font-family:monospace;font-weight:700">${esc(iv.code.slice(0, 2))}</span>
        <div class="li-main"><div class="li-t" style="font-family:monospace;letter-spacing:2px">${esc(iv.code)}</div><div class="li-s">${c ? `🏪 ${esc(c.shopName)}` : esc(iv.customerId)} · ${fmtDate(iv.createdAt)}${iv.note ? " · " + esc(iv.note) : ""}</div></div>
        <label class="check pill" style="padding:6px 10px"><input type="checkbox" data-code="${esc(iv.code)}" ${iv.active !== false ? "checked" : ""}> ${L("সক্রিয়", "Active")}</label></div>`; }).join("")}</div>`
        : empty(L("এখনও কোনো অ্যাক্সেস কোড নেই", "No access codes yet"), "🔑");
      $$("[data-code]", box).forEach((c) => c.onchange = async () => {
        try { await setInviteActive(c.dataset.code, c.checked); toast(c.checked ? L("কোড সক্রিয়", "Code active") : L("কোড বন্ধ", "Code disabled")); } catch (e) { toast(errMsg(e), "err"); c.checked = !c.checked; }
      });
    }
  }

  // একটি pending/accounts ইউজারকে দোকানে লিংক করে active করা
  async function approveModal(u) {
    if (!u) return;
    const m = openModal({
      title: `${L("দোকানে লিংক", "Link to shop")} — ${esc(u.name)}`, size: "sm",
      body: `<p class="small muted">${L("এই কাস্টমারকে আপনার একটি ডাইরেক্ট দোকানে যুক্ত করুন, অথবা নতুন দোকান বানান।", "Link this customer to one of your direct shops, or create a new shop.")}</p>
        ${direct.length ? `<div class="field"><label>${L("দোকান বেছে নিন", "Choose shop")}</label><select class="input" id="ap-shop">${opt("", L("— বেছে নিন —", "— choose —"))}${direct.map((c) => opt(c.id, `${c.shopName} · ${c.mobile || ""}`)).join("")}</select></div>` : `<div class="notice notice-amber small">${L("কোনো ডাইরেক্ট দোকান নেই — আগে নতুন দোকান বানান।", "No direct shops yet — create one first.")}</div>`}
        <button class="btn btn-ghost btn-block" id="ap-new">＋ ${L("নতুন ডাইরেক্ট দোকান বানান", "Create new direct shop")}</button>`,
      footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="ap-ok">${L("লিংক ও অনুমোদন", "Link & approve")}</button>`,
    });
    $("#ap-new", m.el).onclick = () => { m.close(); newCustomerModal({ linkUser: u }); };
    $("#ap-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
      const cid = $("#ap-shop", m.el)?.value;
      if (!cid) return toast(L("দোকান বেছে নিন", "Choose a shop"), "err");
      try { await approveCustomerAccount(u.id, cid, u.name); toast(L("অনুমোদিত ও লিংক হয়েছে", "Approved & linked")); m.close(); load(); } catch (er) { toast(errMsg(er), "err"); }
    });
  }

  // নতুন ডাইরেক্ট দোকান (+ কোড), চাইলে একটি pending ইউজারকে সাথে সাথে লিংক
  async function newCustomerModal({ linkUser } = {}) {
    const areas = await getAreas();
    const m = openModal({
      title: linkUser ? `${L("নতুন দোকান ও লিংক", "New shop & link")} — ${esc(linkUser.name)}` : L("নতুন ডাইরেক্ট কাস্টমার", "New direct customer"), size: "md",
      body: `
        <div class="field"><label class="req">${L("দোকানের নাম", "Shop name")}</label><input class="input" id="n-shop"></div>
        <div class="grid g2">
          <div class="field"><label>${L("মালিকের নাম", "Owner name")}</label><input class="input" id="n-owner"></div>
          <div class="field"><label class="req">${L("মোবাইল", "Mobile")}</label><input class="input" id="n-mobile" type="tel" placeholder="01XXXXXXXXX"></div>
          <div class="field"><label>${L("এলাকা", "Area")}</label><select class="input" id="n-area">${opt("", "—")}${areas.map((a) => opt(a.id, a.name)).join("")}</select></div>
          <div class="field"><label>${L("আগের বকেয়া (ওপেনিং)", "Opening balance")}</label><input class="input" id="n-open" type="number" step="0.01" value="0"></div>
        </div>
        <div class="field"><label>${L("ঠিকানা", "Address")}</label><input class="input" id="n-addr"></div>
        <label class="check mb"><input type="checkbox" id="n-code" checked> ${L("একটি অ্যাক্সেস কোড বানান (কাস্টমার এটি দিয়ে রেজিস্টার করলে সরাসরি যুক্ত হবে)", "Create an access code (customer registers with it to auto-link)")}</label>
        <div class="notice notice-blue small">ℹ ${L("এই কাস্টমার কোনো SR-এর সাথে যুক্ত হবে না — শুধু আপনি দেখবেন।", "This customer won't be tied to any SR — only you see them.")}</div>`,
      footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="n-ok">${L("তৈরি করুন", "Create")}</button>`,
    });
    $("#n-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
      const shopName = $("#n-shop", m.el).value.trim();
      const mobile = normalizeBDMobile($("#n-mobile", m.el).value);
      if (!shopName) return toast(L("দোকানের নাম দিন", "Enter shop name"), "err");
      if (!mobile) return toast(L("সঠিক মোবাইল দিন", "Enter a valid mobile"), "err");
      const areaSel = $("#n-area", m.el);
      try {
        const cid = await createCustomer({
          shopName, ownerName: $("#n-owner", m.el).value, mobile, whatsapp: null, address: $("#n-addr", m.el).value,
          areaId: areaSel.value || "", areaName: areaSel.value ? areaSel.options[areaSel.selectedIndex].text : "",
          assignedSrId: null, assignedSrName: "", type: "retailer", creditLimit: 0,
          openingBalance: Number($("#n-open", m.el).value) || 0, notes: "", lat: null, lng: null,
        });
        let code = "";
        if ($("#n-code", m.el).checked) code = await createCustomerInvite(cid, shopName);
        if (linkUser) { await approveCustomerAccount(linkUser.id, cid, linkUser.name); }
        m.close();
        if (code) codeModal(code, shopName);
        else toast(L("কাস্টমার তৈরি হয়েছে", "Customer created"));
        load();
      } catch (er) { toast(errMsg(er), "err"); }
    });
  }

  function codeModal(code, shopName) {
    const m = openModal({
      title: L("অ্যাক্সেস কোড তৈরি হয়েছে", "Access code created"), size: "sm",
      body: `<p class="small muted">${esc(shopName)}</p>
        <div class="center" style="font-family:monospace;font-size:2rem;font-weight:800;letter-spacing:6px;background:var(--brand-50);color:var(--brand);padding:14px;border-radius:12px;margin:10px 0">${esc(code)}</div>
        <p class="small">${L("এই কোডটি কাস্টমারকে দিন। সে কাস্টমার অ্যাকাউন্ট তৈরির সময় কোডটি দিলে সরাসরি এই দোকানে যুক্ত হয়ে যাবে — আলাদা অনুমোদন লাগবে না।", "Give this code to the customer. When they create a customer account with it, they're linked to this shop instantly — no separate approval needed.")}</p>`,
      footer: `<button class="btn btn-ghost" id="cp">${L("কপি", "Copy")}</button><button class="btn btn-primary" data-close>${L("ঠিক আছে", "Done")}</button>`,
    });
    $("#cp", m.el).onclick = async () => { try { await navigator.clipboard.writeText(code); toast(L("কপি হয়েছে", "Copied")); } catch { toast(code); } };
  }

  load();
}
