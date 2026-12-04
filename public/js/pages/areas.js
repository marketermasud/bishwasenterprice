import { db, collection, onSnapshot, addDoc, updateDoc, doc, serverTimestamp, query, orderBy, getDocs, where } from "../firebase.js";
import { L, esc, $, toast, errMsg, openModal, num } from "../utils.js";
import { pageHead, empty, skeleton, withBusy } from "../ui.js";
import { audit, getAreas } from "../data.js";

const SAMPLE = ["ঈশ্বরদী", "পাবনা সদর", "আটঘরিয়া", "চাটমোহর", "ভাঙ্গুড়া"];

export default function render({ el, setTitle }) {
  setTitle(L("এলাকা", "Areas"));
  el.innerHTML = pageHead(L("এলাকা / টেরিটরি", "Areas / territories"), L("SR ও কাস্টমার এলাকাভিত্তিক ভাগ করা হয়", "SRs and customers are grouped by area"),
    `<button class="btn btn-primary" id="add">＋ ${L("নতুন এলাকা", "New area")}</button>`) + `<div id="list">${skeleton(3)}</div>`;
  let areas = [];
  const editModal = (a = null) => {
    const m = openModal({
      title: a ? L("এলাকা সম্পাদনা", "Edit area") : L("নতুন এলাকা", "New area"), size: "sm",
      body: `<div class="field"><label class="req">${L("এলাকার নাম", "Area name")}</label><input class="input" id="an" value="${esc(a?.name || "")}"></div>
             <div class="field"><label>${L("জেলা / বিবরণ", "District / note")}</label><input class="input" id="ad" value="${esc(a?.district || "")}"></div>
             ${a ? `<label class="check"><input type="checkbox" id="aa" ${a.active !== false ? "checked" : ""}> ${L("সক্রিয়", "Active")}</label>` : ""}`,
      footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="ok">${L("সংরক্ষণ", "Save")}</button>`,
    });
    $("#ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
      const name = $("#an", m.el).value.trim();
      if (!name) return toast(L("নাম লিখুন", "Enter a name"), "err");
      if (areas.some((x) => x.name === name && x.id !== a?.id)) return toast(L("এই নামে এলাকা আছে", "Area already exists"), "err");
      try {
        if (a) { await updateDoc(doc(db, "areas", a.id), { name, district: $("#ad", m.el).value.trim(), active: $("#aa", m.el).checked }); await audit("area.edit", a.id, { name }); }
        else { const r = await addDoc(collection(db, "areas"), { name, district: $("#ad", m.el).value.trim(), active: true, createdAt: serverTimestamp() }); await audit("area.create", r.id, { name }); }
        getAreas(true); m.close(); toast(L("সংরক্ষিত", "Saved"));
      } catch (err) { toast(errMsg(err), "err"); }
    });
  };
  $("#add", el).onclick = () => editModal();
  const unsub = onSnapshot(query(collection(db, "areas"), orderBy("name")), async (s) => {
    areas = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (!areas.length) {
      $("#list", el).innerHTML = `<div class="card">${empty(L("এখনও কোনো এলাকা নেই", "No areas yet"), "📍")}
        <div class="center"><button class="btn btn-ghost" id="seed">${L("উদাহরণ এলাকা যোগ করুন: ", "Add sample areas: ")}${SAMPLE.join(", ")}</button></div></div>`;
      $("#seed", el).onclick = (e) => withBusy(e.currentTarget, async () => { for (const n of SAMPLE) await addDoc(collection(db, "areas"), { name: n, district: "পাবনা", active: true, createdAt: serverTimestamp() }); getAreas(true); });
      return;
    }
    // প্রতিটি এলাকায় কাস্টমার সংখ্যা
    let counts = {};
    try { (await getDocs(collection(db, "customers"))).forEach((d) => { const a = d.data().areaId; counts[a] = (counts[a] || 0) + 1; }); } catch {}
    $("#list", el).innerHTML = `<div class="list">${areas.map((a) => `
      <div class="li click" data-id="${a.id}">
        <span class="avatar" style="background:var(--accent-50);color:var(--amber)">📍</span>
        <div class="li-main"><div class="li-t">${esc(a.name)}</div><div class="li-s">${esc(a.district || "")} · ${num(counts[a.id] || 0)} ${L("কাস্টমার", "customers")}</div></div>
        ${a.active === false ? `<span class="badge badge-gray">${L("নিষ্ক্রিয়", "Inactive")}</span>` : `<span class="badge badge-green">${L("সক্রিয়", "Active")}</span>`}
      </div>`).join("")}</div>
      <p class="small muted mt">${L("কাস্টমার এক SR থেকে অন্য SR-এ সরাতে কাস্টমারের পাতায় \"SR বদল\" ব্যবহার করুন।", "To move customers between SRs, use 'Change SR' on the customer page.")}</p>`;
    el.querySelectorAll("[data-id]").forEach((n) => (n.onclick = () => editModal(areas.find((x) => x.id === n.dataset.id))));
  });
  return unsub;
}
