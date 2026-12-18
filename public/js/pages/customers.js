import { db, collection, query, where, onSnapshot } from "../firebase.js";
import { store, isAdmin } from "../store.js";
import { L, esc, $, $$, toast, errMsg, openModal, money, num, debounce, normalizeBDMobile } from "../utils.js";
import { pageHead, empty, skeleton, withBusy, opt, typeLabel } from "../ui.js";
import { createCustomer, getAreas, getActiveSRs, audit } from "../data.js";

export async function customerFormModal({ onCreated } = {}) {
  const admin = isAdmin();
  const p = store.profile;
  const allAreas = await getAreas();
  const srs = admin ? await getActiveSRs() : [];
  const myAreas = admin ? allAreas : allAreas.filter((a) => (p.areaIds || []).includes(a.id));
  const m = openModal({
    title: L("নতুন কাস্টমার / দোকান", "New customer / shop"), size: "md",
    body: `
      <div class="field"><label class="req">${L("দোকানের নাম", "Shop name")}</label><input class="input" id="c-shop"></div>
      <div class="grid g2">
        <div class="field"><label>${L("মালিকের নাম", "Owner name")}</label><input class="input" id="c-owner"></div>
        <div class="field"><label class="req">${L("মোবাইল", "Mobile")}</label><input class="input" id="c-mobile" type="tel" inputmode="tel" placeholder="01XXXXXXXXX"></div>
      </div>
      <label class="check mb"><input type="checkbox" id="c-wa-same" checked> ${L("এই নম্বরেই WhatsApp আছে", "WhatsApp is on this number")}</label>
      <div class="field hide" id="c-wa-box"><label>${L("WhatsApp নম্বর", "WhatsApp number")}</label><input class="input" id="c-wa" type="tel" inputmode="tel" placeholder="01XXXXXXXXX"></div>
      <div class="field"><label>${L("ঠিকানা", "Address")}</label><input class="input" id="c-addr" placeholder="${L("বাজার / রোড / গ্রাম", "Market / road / village")}"></div>
      <div class="grid g2">
        ${admin ? `<div class="field"><label class="req">${L("দায়িত্বপ্রাপ্ত SR", "Assigned SR")}</label><select class="input" id="c-sr">${opt("", L("— বেছে নিন —", "— choose —"))}${opt("__admin__", L("🏢 সুপার অ্যাডমিন (শুধু আমি, SR ছাড়া)", "🏢 Super Admin only (no SR)"))}${srs.map((s) => opt(s.id, s.name)).join("")}</select>
          <div class="hint">${L("“সুপার অ্যাডমিন” দিলে কাস্টমারটি শুধু আপনিই দেখবেন — কোনো SR দেখবে না।", "“Super Admin” makes this customer visible only to you — no SR can see it.")}</div></div>` : ""}
        <div class="field"><label class="req">${L("এলাকা", "Area")}</label><select class="input" id="c-area">${myAreas.map((a) => opt(a.id, a.name)).join("")}</select></div>
        <div class="field"><label>${L("ধরন", "Type")}</label><select class="input" id="c-type">${opt("retailer", typeLabel("retailer"), true)}${opt("dealer", typeLabel("dealer"))}${opt("walkin", typeLabel("walkin"))}</select></div>
        <div class="field"><label>${L("বাকির সীমা (৳)", "Credit limit (৳)")}</label><input class="input" id="c-limit" type="number" min="0" value="0"><div class="hint">${L("০ = সীমা নেই", "0 = no limit")}</div></div>
        ${admin ? `<div class="field"><label>${L("আগের বকেয়া (ওপেনিং ব্যালান্স)", "Opening balance")}</label><input class="input" id="c-open" type="number" step="0.01" value="0"></div>` : ""}
      </div>
      <div class="field"><label>${L("নোট", "Notes")}</label><input class="input" id="c-notes"></div>
      <label class="check"><input type="checkbox" id="c-gps"> 📍 ${L("আমি এখন দোকানে আছি — দোকানের লোকেশন সেভ করুন", "I'm at the shop — save its location")}</label>
      ${!myAreas.length ? `<div class="notice notice-amber mt">${admin ? L("আগে এলাকা তৈরি করুন", "Create areas first") : L("আপনাকে এখনও কোনো এলাকা দেওয়া হয়নি — অফিসে যোগাযোগ করুন", "No area assigned to you yet")}</div>` : ""}`,
    footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="c-ok">${L("সংরক্ষণ", "Save")}</button>`,
  });
  $("#c-wa-same", m.el).onchange = (e) => $("#c-wa-box", m.el).classList.toggle("hide", e.target.checked);
  $("#c-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
    const shopName = $("#c-shop", m.el).value.trim();
    const mobile = normalizeBDMobile($("#c-mobile", m.el).value);
    if (!shopName) return toast(L("দোকানের নাম দিন", "Enter shop name"), "err");
    if (!mobile) return toast(L("সঠিক মোবাইল নম্বর দিন", "Enter a valid mobile"), "err");
    const same = $("#c-wa-same", m.el).checked;
    const wa = same ? null : normalizeBDMobile($("#c-wa", m.el).value);
    if (!same && $("#c-wa", m.el).value && !wa) return toast(L("WhatsApp নম্বর সঠিক নয়", "Invalid WhatsApp number"), "err");
    const areaSel = $("#c-area", m.el);
    if (!areaSel.value) return toast(L("এলাকা বেছে নিন", "Choose area"), "err");
    let srId = store.user.uid, srName = p.name;
    if (admin) {
      const sel = $("#c-sr", m.el); if (!sel.value) return toast(L("SR বেছে নিন", "Choose SR"), "err");
      if (sel.value === "__admin__") { srId = store.user.uid; srName = L("সুপার অ্যাডমিন", "Super Admin"); }
      else { srId = sel.value; srName = sel.options[sel.selectedIndex].text; }
    }
    let lat = null, lng = null;
    if ($("#c-gps", m.el).checked && navigator.geolocation) {
      try { const pos = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 15000 })); lat = pos.coords.latitude; lng = pos.coords.longitude; }
      catch { toast(L("লোকেশন পাওয়া যায়নি — লোকেশন ছাড়াই সেভ হচ্ছে", "Location unavailable — saving without it"), "warn"); }
    }
    try {
      const id = await createCustomer({
        shopName, ownerName: $("#c-owner", m.el).value, mobile, whatsapp: wa, address: $("#c-addr", m.el).value,
        areaId: areaSel.value, areaName: areaSel.options[areaSel.selectedIndex].text, assignedSrId: srId, assignedSrName: srName,
        type: $("#c-type", m.el).value, creditLimit: Number($("#c-limit", m.el).value) || 0,
        openingBalance: admin ? Number($("#c-open", m.el).value) || 0 : 0, notes: $("#c-notes", m.el).value, lat, lng,
      });
      audit("customer.create", id, { shopName });
      toast(L("কাস্টমার যোগ হয়েছে", "Customer added")); m.close();
      onCreated && onCreated(id);
    } catch (err) { toast(errMsg(err), "err"); }
  });
}

export default function render({ el, setTitle, go, qs }) {
  const admin = isAdmin();
  setTitle(admin ? L("কাস্টমার", "Customers") : L("আমার কাস্টমার", "My customers"));
  let all = [], q = "", sort = "name", srFilter = qs().get("sr") || "all";
  el.innerHTML = pageHead(admin ? L("কাস্টমার ও লেজার", "Customers & ledgers") : L("আমার কাস্টমার", "My customers"), "",
    `<button class="btn btn-primary" id="add">＋ ${L("নতুন কাস্টমার", "New customer")}</button>`) + `
    <div class="row mb"><div class="search grow"><input class="input" id="q" placeholder="${L("দোকান, মালিক বা মোবাইল দিয়ে খুঁজুন", "Search shop, owner or mobile")}"></div>
      ${admin ? `<select class="input" id="srf" style="max-width:200px"></select>` : ""}
      <select class="input" id="sort" style="max-width:190px">${opt("name", L("নাম অনুযায়ী", "By name"))}${opt("due", L("বেশি বকেয়া আগে", "Highest due first"))}${opt("over", L("সীমা পার হয়েছে", "Over credit limit"))}</select></div>
    <div id="sum" class="mb"></div><div id="list">${skeleton(5)}</div>`;
  $("#add", el).onclick = () => customerFormModal({ onCreated: (id) => go(`/customers/${id}`) });
  $("#q", el).oninput = debounce((e) => { q = e.target.value.trim().toLowerCase(); paint(); }, 200);
  $("#sort", el).onchange = (e) => { sort = e.target.value; paint(); };

  function paint() {
    if (admin) {
      const srs = [...new Map(all.map((c) => [c.assignedSrId, c.assignedSrName])).entries()];
      $("#srf", el).innerHTML = opt("all", L("সব SR", "All SRs"), srFilter === "all") + srs.map(([id, n]) => opt(id, n, srFilter === id)).join("");
      $("#srf", el).onchange = (e) => { srFilter = e.target.value; paint(); };
    }
    let list = all.filter((c) => srFilter === "all" || c.assignedSrId === srFilter);
    if (q) list = list.filter((c) => `${c.shopName} ${c.ownerName} ${c.mobile} ${c.areaName}`.toLowerCase().includes(q));
    if (sort === "due") list = [...list].sort((a, b) => (b.balance || 0) - (a.balance || 0));
    if (sort === "over") list = list.filter((c) => c.creditLimit > 0 && (c.balance || 0) > c.creditLimit);
    const totalDue = list.reduce((s, c) => s + (c.balance > 0 ? c.balance : 0), 0);
    $("#sum", el).innerHTML = `<span class="pill">${num(list.length)} ${L("টি দোকান", "shops")}</span> <span class="pill">${L("মোট বকেয়া", "Total due")}: <b>${money(totalDue)}</b></span>`;
    $("#list", el).innerHTML = list.length ? `<div class="list">${list.map((c) => {
      const over = c.creditLimit > 0 && (c.balance || 0) > c.creditLimit;
      return `<a class="li click" href="#/customers/${c.id}">
        <span class="avatar" style="background:var(--brand-50);color:var(--brand)">🏪</span>
        <div class="li-main"><div class="li-t">${esc(c.shopName)} ${c.type === "dealer" ? `<span class="pill">${typeLabel("dealer")}</span>` : ""}</div>
          <div class="li-s">${esc(c.ownerName || "")} · ${esc(c.mobile)} · ${esc(c.areaName || "")}${admin ? " · SR: " + esc(c.assignedSrName || "") : ""}</div></div>
        <div class="right"><b style="color:${(c.balance || 0) > 0 ? (over ? "var(--red)" : "var(--amber)") : "var(--green)"}">${money(c.balance || 0)}</b>
          <div class="tiny muted">${over ? L("সীমা পার!", "Over limit!") : L("বকেয়া", "due")}</div></div>
      </a>`; }).join("")}</div>` : `<div class="card">${empty(all.length ? L("কিছু পাওয়া যায়নি", "No match") : L("এখনও কোনো কাস্টমার নেই", "No customers yet"), "🏪")}</div>`;
  }
  const qy = admin ? collection(db, "customers") : query(collection(db, "customers"), where("assignedSrId", "==", store.user.uid));
  return onSnapshot(qy, (s) => {
    all = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.shopName || "").localeCompare(b.shopName || ""));
    paint();
  }, (e) => { $("#list", el).innerHTML = `<div class="notice notice-red">${esc(errMsg(e))}</div>`; });
}
