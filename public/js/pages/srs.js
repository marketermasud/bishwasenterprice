import { db, collection, query, where, onSnapshot } from "../firebase.js";
import { L, esc, fmtDate, statusBadge, money, num } from "../utils.js";
import { pageHead, empty, skeleton, avatar } from "../ui.js";

export default function render({ el, setTitle, qs }) {
  setTitle(L("SR ব্যবস্থাপনা", "Sales reps"));
  let tab = qs().get("tab") || "pending";
  let all = [];
  el.innerHTML = pageHead(L("SR ব্যবস্থাপনা", "Sales representatives"), L("আবেদন অনুমোদন, এলাকা, বেতন ও কমিশন", "Applications, territories, pay & commission")) +
    `<div class="tabs" id="tabs"></div><div id="list">${skeleton(4)}</div>`;
  const paint = () => {
    const groups = {
      pending: all.filter((u) => u.status === "pending" || u.status === "needs_info"),
      active: all.filter((u) => u.status === "active"),
      other: all.filter((u) => u.status === "suspended" || u.status === "rejected"),
      deleted: all.filter((u) => u.status === "deleted"),
    };
    el.querySelector("#tabs").innerHTML = [
      ["pending", L("অপেক্ষমাণ আবেদন", "Pending applications")], ["active", L("সক্রিয় SR", "Active SRs")], ["other", L("স্থগিত / বাতিল", "Suspended / rejected")], ["deleted", L("ডিলিটেড ইউজার", "Deleted users")],
    ].map(([k, t]) => `<button class="tab ${tab === k ? "on" : ""}" data-t="${k}">${t} (${num(groups[k].length)})</button>`).join("");
    el.querySelectorAll("[data-t]").forEach((b) => (b.onclick = () => { tab = b.dataset.t; paint(); }));
    const list = groups[tab];
    el.querySelector("#list").innerHTML = list.length ? `<div class="list">${list.map((u) => `
      <a class="li click" href="#/srs/${u.id}">
        ${avatar(u)}
        <div class="li-main"><div class="li-t">${esc(u.name)}</div>
          <div class="li-s">${esc(u.phone || "")} · ${(u.areaNames?.length ? u.areaNames : u.prefAreas || []).map(esc).join(", ") || L("এলাকা নেই", "No area")}</div></div>
        <div class="right">${statusBadge(u.status)}<div class="tiny muted mt" style="margin-top:4px">${u.status === "active" ? L("হাতে নগদ ", "Cash ") + money(u.cashInHand || 0) : fmtDate(u.createdAt)}</div></div>
      </a>`).join("")}</div>` : empty(tab === "pending" ? L("কোনো অপেক্ষমাণ আবেদন নেই", "No pending applications") : L("কিছু নেই", "Nothing here"), "👥");
  };
  const unsub = onSnapshot(query(collection(db, "users"), where("role", "==", "sr")), (s) => {
    all = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    paint();
  }, (e) => { el.querySelector("#list").innerHTML = `<div class="notice notice-red">${esc(e.message)}</div>`; });
  return unsub;
}
