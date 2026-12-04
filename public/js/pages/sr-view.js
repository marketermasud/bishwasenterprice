import { db, doc, onSnapshot, updateDoc, serverTimestamp, collection, query, where, getAggregateFromServer, sum, getCountFromServer, Timestamp } from "../firebase.js";
import { store } from "../store.js";
import { L, esc, $, $$, fmtDate, statusBadge, money, num, toast, errMsg, openModal, confirmBox, startOfMonth, normalizeBDMobile } from "../utils.js";
import { pageHead, kv, avatar, stat, withBusy, opt } from "../ui.js";
import { getAreas, audit, notify } from "../data.js";

export default function render({ el, params, setTitle }) {
  setTitle(L("SR প্রোফাইল", "SR profile"));
  const id = params.id;
  let u = null;
  const unsub = onSnapshot(doc(db, "users", id), (s) => { u = s.exists() ? { id: s.id, ...s.data() } : null; paint(); });

  async function loadStats() {
    const box = $("#sr-stats", el); if (!box) return;
    try {
      const m0 = Timestamp.fromDate(startOfMonth());
      const [inv, pay, cust] = await Promise.all([
        getAggregateFromServer(query(collection(db, "invoices"), where("srId", "==", id), where("createdAt", ">=", m0)), { t: sum("total") }),
        getAggregateFromServer(query(collection(db, "payments"), where("srId", "==", id), where("status", "==", "verified"), where("verifiedAt", ">=", m0)), { t: sum("amount") }),
        getCountFromServer(query(collection(db, "customers"), where("assignedSrId", "==", id))),
      ]);
      const coll = pay.data().t || 0;
      const comm = (u.commissionBasis === "sales" ? (inv.data().t || 0) : coll) * (Number(u.commissionRate) || 0) / 100;
      box.innerHTML = `<div class="grid g4 keep2">
        ${stat(L("এই মাসে বিক্রি", "Sales this month"), money(inv.data().t || 0), "", "🧾", "blue")}
        ${stat(L("এই মাসে যাচাইকৃত কালেকশন", "Verified collection"), money(coll), "", "💳", "green")}
        ${stat(L("হাতে নগদ", "Cash in hand"), money(u.cashInHand || 0), L("কোম্পানিতে জমা বাকি", "Not yet deposited"), "💰", "amber")}
        ${stat(L("আনুমানিক কমিশন", "Est. commission"), money(comm), `${num(u.commissionRate || 0)}% · ${num(cust.data().count)} ${L("কাস্টমার", "customers")}`, "★", "green")}
      </div>`;
    } catch (e) { box.innerHTML = `<div class="notice notice-amber small">${esc(errMsg(e))}</div>`; }
  }

  function paint() {
    if (!u) { el.innerHTML = `<div class="card">${L("পাওয়া যায়নি", "Not found")}</div>`; return; }
    const st = u.status;
    const actions = [];
    if (st === "pending" || st === "needs_info") {
      actions.push(`<button class="btn btn-primary" id="a-approve">✓ ${L("অনুমোদন", "Approve")}</button>`,
        `<button class="btn btn-ghost" id="a-info">${L("আরও তথ্য চান", "Request info")}</button>`,
        `<button class="btn btn-danger" id="a-reject">${L("বাতিল", "Reject")}</button>`);
    } else if (st === "active") {
      actions.push(`<button class="btn btn-primary" id="a-assign">${L("এলাকা / বেতন / কমিশন", "Territory / pay")}</button>`,
        `<button class="btn btn-danger" id="a-suspend">${L("স্থগিত করুন", "Suspend")}</button>`);
    } else if (st === "suspended") actions.push(`<button class="btn btn-primary" id="a-reactivate">${L("আবার সক্রিয় করুন", "Reactivate")}</button>`);
    else if (st === "rejected") actions.push(`<button class="btn btn-ghost" id="a-reopen">${L("আবার বিবেচনা", "Reconsider")}</button>`);
    actions.push(`<button class="btn btn-ghost" id="a-edit">✎ ${L("তথ্য সংশোধন", "Edit info")}</button>`);

    el.innerHTML = pageHead(esc(u.name), `<a href="#/srs">← ${L("সব SR", "All SRs")}</a>`, "") + `
      <div class="grid" style="grid-template-columns:minmax(0,320px) minmax(0,1fr)" id="sr-grid">
        <div class="card center">
          ${avatar(u, "lg")}
          <h2 style="margin-top:10px">${esc(u.name)}</h2>
          <div>${statusBadge(st)}</div>
          ${u.statusNote ? `<div class="notice notice-amber small mt">${esc(u.statusNote)}</div>` : ""}
          <div class="row mt" style="justify-content:center">
            ${u.phone ? `<a class="btn btn-ghost btn-sm" href="tel:${esc(u.phone)}">📞 ${L("কল", "Call")}</a><a class="btn btn-wa btn-sm" target="_blank" rel="noopener" href="https://wa.me/88${esc(u.phone)}">WhatsApp</a>` : ""}
          </div>
          <div class="divider"></div>
          <div class="grid" style="gap:8px">${actions.join("")}</div>
        </div>
        <div class="grid">
          ${st === "active" ? `<div id="sr-stats"></div>` : ""}
          <div class="card"><div class="card-head"><h3>${L("ব্যক্তিগত তথ্য", "Personal")}</h3></div>${kv([
            [L("মোবাইল", "Mobile"), esc(u.phone)], [L("ইমেইল", "Email"), esc(u.email)], [L("পিতার নাম", "Father"), esc(u.fatherName)],
            [L("জন্ম তারিখ", "DOB"), esc(u.dob)], ["NID", esc(u.nid)], [L("বর্তমান ঠিকানা", "Present address"), esc(u.presentAddress)],
            [L("স্থায়ী ঠিকানা", "Permanent address"), esc(u.permanentAddress)], [L("অভিজ্ঞতা", "Experience"), esc(u.experience)],
            [L("জরুরি যোগাযোগ", "Emergency"), esc([u.emergencyName, u.emergencyPhone].filter(Boolean).join(" · "))],
            [L("আবেদনের তারিখ", "Applied"), fmtDate(u.createdAt, true)],
          ])}</div>
          <div class="card"><div class="card-head"><h3>${L("কাজ ও পারিশ্রমিক", "Work & pay")}</h3></div>${kv([
            [L("পছন্দের এলাকা", "Preferred areas"), esc((u.prefAreas || []).join(", "))],
            [L("নির্ধারিত এলাকা", "Assigned areas"), esc((u.areaNames || []).join(", ")) || "—"],
            [L("বেতনের ধরন", "Salary type"), { fixed: L("নির্দিষ্ট বেতন", "Fixed"), commission: L("শুধু কমিশন", "Commission only"), both: L("বেতন + কমিশন", "Salary + commission") }[u.salaryType] || "—"],
            [L("মাসিক বেতন", "Monthly salary"), u.salary ? money(u.salary) : "—"],
            [L("কমিশন", "Commission"), u.commissionRate ? `${num(u.commissionRate)}% ${u.commissionBasis === "sales" ? L("বিক্রির উপর", "of sales") : L("যাচাইকৃত কালেকশনের উপর", "of verified collections")}` : "—"],
            [L("মাসিক টার্গেট", "Monthly target"), u.target ? money(u.target) : "—"],
            [L("অনুমোদন", "Approved"), u.approvedAt ? `${fmtDate(u.approvedAt)} · ${esc(u.approvedByName || "")}` : "—"],
            [L("শেষ লোকেশন", "Last location"), u.lastLocation ? `<a target="_blank" rel="noopener" href="https://maps.google.com/?q=${u.lastLocation.lat},${u.lastLocation.lng}">${L("ম্যাপে দেখুন", "View on map")}</a> · ${fmtDate(u.lastLocation.at, true)}` : "—"],
          ])}</div>
        </div>
      </div>`;
    if (window.innerWidth < 860) $("#sr-grid", el).style.gridTemplateColumns = "1fr";
    bind();
    if (st === "active") loadStats();
  }

  async function setStatus(status, note, extra = {}) {
    await updateDoc(doc(db, "users", id), { status, statusNote: note || "", statusChangedAt: serverTimestamp(), statusChangedBy: store.user.uid, ...extra });
    await audit("sr.status", id, { status, note });
  }

  async function assignModal(isApprove) {
    const areas = await getAreas(true);
    const sel = new Set(u.areaIds || []);
    const m = openModal({
      title: isApprove ? L("SR অনুমোদন", "Approve SR") : L("এলাকা, বেতন ও কমিশন", "Territory & pay"), size: "md",
      body: `
        <div class="field"><label class="req">${L("কাজের এলাকা", "Working areas")}</label>
          ${areas.length ? `<div class="row">${areas.filter((a) => a.active !== false).map((a) => `<label class="check pill" style="padding:6px 10px"><input type="checkbox" value="${a.id}" data-n="${esc(a.name)}" ${sel.has(a.id) ? "checked" : ""}> ${esc(a.name)}</label>`).join("")}</div>`
            : `<div class="notice notice-amber">${L("আগে <a href='#/areas'>এলাকা</a> তৈরি করুন", "Create <a href='#/areas'>areas</a> first")}</div>`}
          <div class="hint">${L("SR-এর পছন্দ: ", "SR preference: ")}${esc((u.prefAreas || []).join(", ") || "—")}</div></div>
        <div class="grid g2">
          <div class="field"><label>${L("বেতনের ধরন", "Salary type")}</label><select class="input" id="m-st">
            ${opt("both", L("বেতন + কমিশন", "Salary + commission"), u.salaryType === "both" || !u.salaryType)}${opt("fixed", L("নির্দিষ্ট বেতন", "Fixed salary"), u.salaryType === "fixed")}${opt("commission", L("শুধু কমিশন", "Commission only"), u.salaryType === "commission")}</select></div>
          <div class="field"><label>${L("মাসিক বেতন (৳)", "Monthly salary (৳)")}</label><input class="input" id="m-sal" type="number" min="0" value="${u.salary || 0}"></div>
          <div class="field"><label>${L("কমিশন %", "Commission %")}</label><input class="input" id="m-cr" type="number" min="0" max="100" step="0.1" value="${u.commissionRate ?? 1}"></div>
          <div class="field"><label>${L("কমিশনের ভিত্তি", "Commission basis")}</label><select class="input" id="m-cb">
            ${opt("collection", L("যাচাইকৃত কালেকশন (প্রস্তাবিত)", "Verified collections (recommended)"), u.commissionBasis !== "sales")}${opt("sales", L("বিক্রি", "Sales"), u.commissionBasis === "sales")}</select></div>
          <div class="field"><label>${L("মাসিক বিক্রির টার্গেট (৳)", "Monthly sales target (৳)")}</label><input class="input" id="m-tg" type="number" min="0" value="${u.target || 0}"></div>
        </div>`,
      footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="m-ok">${isApprove ? L("অনুমোদন দিন", "Approve") : L("সংরক্ষণ", "Save")}</button>`,
    });
    $("#m-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
      const checked = $$("input[type=checkbox]:checked", m.el);
      if (!checked.length) return toast(L("কমপক্ষে একটি এলাকা দিন", "Select at least one area"), "err");
      const payload = {
        areaIds: checked.map((c) => c.value), areaNames: checked.map((c) => c.dataset.n),
        salaryType: $("#m-st", m.el).value, salary: Number($("#m-sal", m.el).value) || 0,
        commissionRate: Number($("#m-cr", m.el).value) || 0, commissionBasis: $("#m-cb", m.el).value, target: Number($("#m-tg", m.el).value) || 0,
      };
      try {
        if (isApprove) {
          await setStatus("active", "", { ...payload, approvedAt: serverTimestamp(), approvedBy: store.user.uid, approvedByName: store.profile.name, cashInHand: u.cashInHand || 0 });
          await notify(id, L("আপনার অ্যাকাউন্ট অনুমোদিত হয়েছে 🎉", "Your account is approved 🎉"), L("এলাকা: ", "Areas: ") + payload.areaNames.join(", "), "#/dashboard");
          toast(L("SR অনুমোদিত হয়েছে", "SR approved"));
        } else {
          await updateDoc(doc(db, "users", id), payload); await audit("sr.assign", id, payload);
          toast(L("সংরক্ষিত", "Saved"));
        }
        m.close();
      } catch (e) { toast(errMsg(e), "err"); }
    });
  }

  function editModal() {
    const fields = [["name", L("নাম", "Name")], ["phone", L("মোবাইল", "Mobile")], ["fatherName", L("পিতার নাম", "Father")], ["nid", "NID"], ["presentAddress", L("বর্তমান ঠিকানা", "Present address")], ["permanentAddress", L("স্থায়ী ঠিকানা", "Permanent address")], ["experience", L("অভিজ্ঞতা", "Experience")], ["emergencyName", L("জরুরি (নাম)", "Emergency name")], ["emergencyPhone", L("জরুরি (মোবাইল)", "Emergency phone")]];
    const m = openModal({
      title: L("তথ্য সংশোধন", "Edit info"),
      body: `<div class="grid g2">${fields.map(([k, t]) => `<div class="field"><label>${t}</label><input class="input" data-k="${k}" value="${esc(u[k] || "")}"></div>`).join("")}</div>`,
      footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="m-ok">${L("সংরক্ষণ", "Save")}</button>`,
    });
    $("#m-ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
      const upd = {}; $$("[data-k]", m.el).forEach((i) => (upd[i.dataset.k] = i.value.trim()));
      if (upd.phone && !normalizeBDMobile(upd.phone)) return toast(L("মোবাইল সঠিক নয়", "Invalid mobile"), "err");
      if (upd.phone) upd.phone = normalizeBDMobile(upd.phone);
      try { await updateDoc(doc(db, "users", id), upd); await audit("sr.edit", id, upd); toast(L("সংরক্ষিত", "Saved")); m.close(); } catch (e) { toast(errMsg(e), "err"); }
    });
  }

  function bind() {
    const on = (sel, fn) => { const b = $(sel, el); if (b) b.onclick = fn; };
    on("#a-approve", () => assignModal(true));
    on("#a-assign", () => assignModal(false));
    on("#a-edit", editModal);
    on("#a-reject", async () => { const r = await confirmBox(L("আবেদন বাতিল করবেন?", "Reject this application?"), { danger: true, input: L("কারণ লিখুন", "Reason") }); if (r === false) return; try { await setStatus("rejected", r); toast(L("বাতিল করা হয়েছে", "Rejected")); } catch (e) { toast(errMsg(e), "err"); } });
    on("#a-info", async () => { const r = await confirmBox(L("SR-এর কাছে কী তথ্য চান?", "What information is needed?"), { input: L("যেমন: NID-এর ছবি দিন", "e.g. Provide NID") }); if (!r) return; try { await setStatus("needs_info", r); await notify(id, L("আরও তথ্য প্রয়োজন", "More info needed"), r, "#/pending"); toast(L("পাঠানো হয়েছে", "Sent")); } catch (e) { toast(errMsg(e), "err"); } });
    on("#a-suspend", async () => { const r = await confirmBox(L("এই SR-কে স্থগিত করলে সাথে সাথে সব কাজ বন্ধ হয়ে যাবে।", "Suspending blocks all access immediately."), { danger: true, okText: L("স্থগিত", "Suspend"), input: L("কারণ", "Reason") }); if (r === false) return; try { await setStatus("suspended", r, { onDuty: false }); toast(L("স্থগিত করা হয়েছে", "Suspended")); } catch (e) { toast(errMsg(e), "err"); } });
    on("#a-reactivate", async () => { if (!(await confirmBox(L("আবার সক্রিয় করবেন?", "Reactivate?")))) return; try { await setStatus("active", ""); await notify(id, L("অ্যাকাউন্ট আবার সক্রিয়", "Account reactivated"), "", "#/dashboard"); } catch (e) { toast(errMsg(e), "err"); } });
    on("#a-reopen", async () => { try { await setStatus("pending", ""); } catch (e) { toast(errMsg(e), "err"); } });
  }
  return unsub;
}
