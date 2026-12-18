// নোটিশ বোর্ড — Super Admin নোটিশ দেয়, সব সক্রিয় SR-এর কাছে অটোমেটিক পৌঁছে যায়।
// কোন SR নোটিশটি দেখেছে তা Super Admin এখানে "সিন" হিসেবে দেখতে পায়।
import { db, collection, query, orderBy, limit, onSnapshot, addDoc, updateDoc, deleteDoc, doc, serverTimestamp, arrayUnion } from "../firebase.js";
import { store, isAdmin } from "../store.js";
import { L, esc, $, $$, fmtDate, toast, errMsg, openModal, confirmBox } from "../utils.js";
import { pageHead, empty, skeleton, withBusy } from "../ui.js";
import { getActiveSRs, audit } from "../data.js";

export default function render({ el, setTitle }) {
  const admin = isAdmin();
  const myUid = store.user.uid;
  setTitle(L("নোটিশ বোর্ড", "Notice board"));
  let rows = [], srCount = 0;

  el.innerHTML = pageHead(L("নোটিশ বোর্ড", "Notice board"),
    admin ? L("যে নোটিশ দেবেন তা সব সক্রিয় SR-এর কাছে পৌঁছে যাবে", "What you post reaches every active SR")
          : L("অফিসের নোটিশ", "Notices from the office"),
    admin ? `<button class="btn btn-primary" id="new">＋ ${L("নতুন নোটিশ", "New notice")}</button>` : "") + `<div id="list">${skeleton(4)}</div>`;

  if (admin) {
    getActiveSRs().then((s) => { srCount = s.length; paint(); }).catch(() => {});
    $("#new", el).onclick = newNotice;
  }

  const seenByMe = (n) => (n.seenBy || []).includes(myUid);

  function card(n) {
    const seen = n.seenBy || [];
    const names = n.seenNames || {};
    const adminSeen = admin
      ? `<div class="divider"></div><div class="small muted">👁 ${L("দেখেছে", "Seen by")} <b>${seen.length}</b>${srCount ? ` / ${srCount}` : ""} ${L("জন", "")}</div>
         ${seen.length ? `<div class="row mt" style="gap:6px">${seen.map((u) => `<span class="pill" style="background:var(--green-50);color:var(--green)">✓ ${esc(names[u]?.name || "SR")}</span>`).join("")}</div>` : `<div class="tiny muted mt">${L("এখনও কেউ দেখেনি", "Not seen yet")}</div>`}`
      : `<div class="tiny muted mt">${seenByMe(n) ? "✓ " + L("আপনি দেখেছেন", "Seen by you") : ""}</div>`;
    return `<div class="card" style="border-left:4px solid var(--brand)">
      <div class="row-between"><h3 style="margin:0">📢 ${esc(n.title)}</h3>
        ${admin ? `<button class="icon-btn" data-del="${esc(n.id)}" title="${L("মুছুন", "Delete")}">🗑</button>` : (!seenByMe(n) ? `<span class="badge badge-amber">${L("নতুন", "New")}</span>` : "")}</div>
      ${n.body ? `<p style="white-space:pre-wrap;margin:.5em 0 0">${esc(n.body)}</p>` : ""}
      <div class="tiny muted mt">${esc(n.byName || "")} · ${fmtDate(n.createdAt, true)}</div>
      ${adminSeen}</div>`;
  }

  function paint() {
    $("#list", el).innerHTML = rows.length ? `<div class="grid" style="gap:12px">${rows.map(card).join("")}</div>` : `<div class="card">${empty(L("কোনো নোটিশ নেই", "No notices"), "📢")}</div>`;
    if (admin) $$("[data-del]", el).forEach((b) => (b.onclick = async () => {
      if (!(await confirmBox(L("এই নোটিশটি মুছবেন?", "Delete this notice?"), { danger: true }))) return;
      try { await deleteDoc(doc(db, "notices", b.dataset.del)); audit("notice.delete", b.dataset.del); toast(L("মুছে ফেলা হয়েছে", "Deleted")); } catch (e) { toast(errMsg(e), "err"); }
    }));
  }

  function newNotice() {
    const m = openModal({
      title: L("নতুন নোটিশ", "New notice"), size: "sm",
      body: `<div class="field"><label class="req">${L("শিরোনাম", "Title")}</label><input class="input" id="n-title" maxlength="120"></div>
        <div class="field"><label>${L("বিস্তারিত", "Details")}</label><textarea class="input" id="n-body" rows="4"></textarea></div>
        <p class="hint">${L("এটি সব সক্রিয় SR-এর নোটিশ বোর্ডে দেখা যাবে।", "This appears on every active SR's notice board.")}</p>`,
      footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="n-ok">${L("নোটিশ দিন", "Post notice")}</button>`,
    });
    $("#n-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
      const title = $("#n-title", m.el).value.trim(), body = $("#n-body", m.el).value.trim();
      if (!title) return toast(L("শিরোনাম দিন", "Enter a title"), "err");
      try {
        const ref = await addDoc(collection(db, "notices"), {
          title, body, by: myUid, byName: store.profile.name || "", seenBy: [], seenNames: {}, createdAt: serverTimestamp(),
        });
        audit("notice.create", ref.id, { title });
        toast(L("নোটিশ দেওয়া হয়েছে", "Notice posted")); m.close();
      } catch (er) { toast(errMsg(er), "err"); }
    });
  }

  return onSnapshot(query(collection(db, "notices"), orderBy("createdAt", "desc"), limit(100)), (s) => {
    rows = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    paint();
    // SR অ্যাপে খুললেই অদেখা নোটিশ "সিন" হয়ে যায় (Super Admin কে দেখেছে তা দেখতে পায়)
    if (!admin) rows.filter((n) => !seenByMe(n)).forEach((n) => {
      updateDoc(doc(db, "notices", n.id), { seenBy: arrayUnion(myUid), [`seenNames.${myUid}`]: { name: store.profile.name || "", at: new Date().toISOString() } }).catch(() => {});
    });
  }, (e) => { $("#list", el).innerHTML = `<div class="notice notice-red">${esc(errMsg(e))}</div>`; });
}
