import { db, collection, query, where, orderBy, limit, onSnapshot, getDocs, Timestamp } from "../firebase.js";
import { L, esc, $, $$, fmtDate, num, loadScript, errMsg, startOfDay, toDate } from "../utils.js";
import { pageHead, empty, skeleton, avatar } from "../ui.js";

export default async function render({ el, setTitle }) {
  setTitle(L("SR লোকেশন ও ভিজিট", "SR tracking & visits"));
  el.innerHTML = pageHead(L("SR লোকেশন ও ভিজিট", "SR tracking & visits"), L("শুধু SR \"কাজ শুরু\" করলে লোকেশন আসে — স্বচ্ছ ও সম্মতিভিত্তিক", "Location only while SR is on duty — transparent and consent-based")) + `
    <div class="notice notice-blue mb small">ℹ ${L("ওয়েব অ্যাপ বন্ধ থাকলে বা ফোন লক থাকলে ফোন লোকেশন পাঠায় না (বিশেষ করে iPhone-এ)। তাই \"শেষ দেখা\" সময় দেখুন। ২৪ ঘণ্টা ট্র্যাকিং লাগলে পরে Android অ্যাপ বানাতে হবে।", "Browsers stop sending location when the app is closed or the phone is locked. Check 'last seen'.")}</div>
    <div class="map mb" id="map"></div>
    <div class="grid g2"><div class="card"><div class="card-head"><h3>${L("SR-দের অবস্থা", "SR status")}</h3></div><div id="srs">${skeleton(3)}</div></div>
    <div class="card"><div class="card-head"><h3>${L("আজকের ভিজিট", "Today's visits")}</h3></div><div id="visits">${skeleton(3)}</div></div></div>`;
  let map = null, layer = null;
  try {
    await loadScript("/vendor/leaflet/leaflet.js");
    if (!document.querySelector("link[href='/vendor/leaflet/leaflet.css']")) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/vendor/leaflet/leaflet.css"; document.head.appendChild(l); }
    const Lf = window.L;
    map = Lf.map($("#map", el)).setView([24.0, 89.25], 10); // পাবনা
    Lf.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
    layer = Lf.layerGroup().addTo(map);
  } catch (e) { $("#map", el).innerHTML = `<div class="empty">${L("ম্যাপ লোড হয়নি", "Map failed to load")}</div>`; }

  const pin = (color, label) => window.L.divIcon({ className: "", html: `<div style="background:${color};color:#fff;border-radius:14px;padding:3px 8px;font-size:12px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,.3);border:2px solid #fff">${esc(label)}</div>`, iconAnchor: [10, 10] });
  let visitsCache = [];
  const u1 = onSnapshot(query(collection(db, "users"), where("role", "==", "sr"), where("status", "==", "active")), (s) => {
    const srs = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    const fresh = (u) => u.lastLocation?.at && Date.now() - toDate(u.lastLocation.at).getTime() < 15 * 60 * 1000;
    $("#srs", el).innerHTML = srs.length ? `<div class="list">${srs.map((u) => `<div class="li">${avatar(u)}<div class="li-main"><div class="li-t">${esc(u.name)}</div>
      <div class="li-s">${u.lastLocation ? `${L("শেষ দেখা", "Last seen")} ${fmtDate(u.lastLocation.at, true)} · ±${num(u.lastLocation.acc || 0)}m` : L("এখনও লোকেশন নেই", "No location yet")} · ${esc((u.areaNames || []).join(", "))}</div></div>
      ${u.onDuty && fresh(u) ? `<span class="badge badge-green">${L("অনলাইন", "Online")}</span>` : `<span class="badge badge-gray">${L("অফলাইন", "Offline")}</span>`}
      ${u.lastLocation ? `<a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="https://maps.google.com/?q=${u.lastLocation.lat},${u.lastLocation.lng}">${L("ম্যাপ", "Map")}</a>` : ""}</div>`).join("")}</div>` : empty(L("সক্রিয় SR নেই", "No active SRs"));
    if (layer) {
      layer.clearLayers();
      const pts = [];
      srs.filter((u) => u.lastLocation).forEach((u) => { const ll = [u.lastLocation.lat, u.lastLocation.lng]; pts.push(ll); window.L.marker(ll, { icon: pin(u.onDuty && fresh(u) ? "#0b6e4f" : "#8a9892", u.name.split(" ")[0]) }).addTo(layer).bindPopup(`<b>${esc(u.name)}</b><br>${fmtDate(u.lastLocation.at, true)}`); });
      visitsCache.forEach((v) => { pts.push([v.lat, v.lng]); window.L.circleMarker([v.lat, v.lng], { radius: 6, color: "#e0a12e", fillOpacity: .8 }).addTo(layer).bindPopup(`🏪 ${esc(v.customerName)}<br>${esc(v.srName)} · ${fmtDate(v.at, true)}`); });
      if (pts.length) map.fitBounds(pts, { padding: [30, 30], maxZoom: 14 });
    }
  });
  try {
    const vs = await getDocs(query(collection(db, "visits"), where("at", ">=", Timestamp.fromDate(startOfDay())), orderBy("at", "desc"), limit(200)));
    visitsCache = vs.docs.map((d) => d.data());
    $("#visits", el).innerHTML = visitsCache.length ? `<div class="list">${visitsCache.map((v) => `<div class="li"><span>📍</span><div class="li-main"><div class="li-t">${esc(v.customerName)}</div><div class="li-s">${esc(v.srName)} · ${fmtDate(v.at, true)}${v.distance != null ? ` · ${L("দোকান থেকে", "from shop")} ${num(v.distance)}m` : ""}</div></div>${v.distance > 300 ? `<span class="badge badge-amber">${L("দূরে", "Far")}</span>` : ""}</div>`).join("")}</div>` : empty(L("আজ কোনো ভিজিট চেক-ইন নেই", "No check-ins today"), "📍");
  } catch (e) { $("#visits", el).innerHTML = esc(errMsg(e)); }
  return () => { u1(); if (map) map.remove(); };
}
