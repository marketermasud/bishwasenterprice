import { db, collection, onSnapshot, doc, setDoc, updateDoc, getDoc, getDocs, query, where, orderBy, limit, serverTimestamp, writeBatch } from "../firebase.js";
import { isAdmin } from "../store.js";
import { L, esc, $, $$, toast, errMsg, openModal, money, qtyFmt, num, compressImage, debounce, fmtDate, randomId, confirmBox } from "../utils.js";
import { pageHead, empty, skeleton, withBusy, opt } from "../ui.js";
import { adjustStock, audit, available } from "../data.js";

export const CATEGORIES = ["PVC Pipe", "UPVC Pipe", "Pipe Fittings", "Sanitary Accessories", "Polymer Adhesive", "Solvent Cement"];
export const UNITS = () => [["pcs", L("পিস", "pcs")], ["length", L("লেন্থ", "length")], ["bundle", L("বান্ডেল", "bundle")], ["ft", L("ফুট", "ft")], ["box", L("বক্স", "box")], ["kg", L("কেজি", "kg")], ["ltr", L("লিটার", "ltr")], ["can", L("কৌটা", "can")]];
export const unitName = (u) => (UNITS().find((x) => x[0] === u) || [u, u])[1];

export default function render({ el, setTitle }) {
  const admin = isAdmin();
  setTitle(admin ? L("প্রোডাক্ট ও স্টক", "Products & stock") : L("স্টক", "Stock"));
  let all = [], cat = "all", q = "";
  el.innerHTML = pageHead(admin ? L("প্রোডাক্ট ও স্টক", "Products & stock") : L("স্টক ও দাম", "Stock & prices"),
    admin ? L("পণ্য যোগ, দাম ও স্টক এখান থেকে নিয়ন্ত্রণ করুন", "Add products, set prices, control stock") : L("শুধু দেখার জন্য — দাম ও স্টক অফিস নিয়ন্ত্রণ করে", "View only"),
    admin ? `<button class="btn btn-primary" id="add">＋ ${L("নতুন প্রোডাক্ট", "New product")}</button>` : "") + `
    <div class="row mb"><div class="search grow"><input class="input" id="q" placeholder="${L("নাম, সাইজ বা কোড দিয়ে খুঁজুন", "Search name, size or code")}"></div>
    <select class="input" id="cat" style="max-width:220px"></select></div>
    <div id="sum" class="mb"></div><div id="list">${skeleton(6)}</div>`;

  const paint = () => {
    const cats = [...new Set(all.map((p) => p.category).filter(Boolean))].sort();
    $("#cat", el).innerHTML = opt("all", L("সব ক্যাটাগরি", "All categories"), cat === "all") + cats.map((c) => opt(c, c, cat === c)).join("");
    let list = all.filter((p) => (admin || p.active !== false) && (cat === "all" || p.category === cat));
    if (q) { const s = q.toLowerCase(); list = list.filter((p) => `${p.name} ${p.size} ${p.sku} ${p.brand} ${p.category}`.toLowerCase().includes(s)); }
    const low = all.filter((p) => p.active !== false && (p.minStock || 0) > 0 && available(p) <= p.minStock);
    $("#sum", el).innerHTML = admin && low.length ? `<div class="notice notice-amber">⚠ ${num(low.length)} ${L("টি প্রোডাক্টের স্টক সর্বনিম্ন সীমার নিচে: ", " products at/below minimum: ")}${low.slice(0, 6).map((p) => esc(`${p.name} ${p.size || ""}`)).join(", ")}${low.length > 6 ? "…" : ""}</div>` : "";
    if (!list.length) { $("#list", el).innerHTML = `<div class="card">${empty(all.length ? L("কিছু পাওয়া যায়নি", "No match") : (admin ? L("এখনও কোনো প্রোডাক্ট নেই — \"নতুন প্রোডাক্ট\" চাপুন", "No products yet — click 'New product'") : L("এখনও কোনো প্রোডাক্ট নেই", "No products yet")), "📦")}</div>`; return; }
    $("#list", el).innerHTML = `<div class="card" style="padding:0"><div class="table-wrap"><table class="tbl stack"><thead><tr>
      <th>${L("প্রোডাক্ট", "Product")}</th><th>${L("ক্যাটাগরি", "Category")}</th><th class="r">${L("রিটেইলার দাম", "Retailer")}</th><th class="r">${L("খুচরা দাম", "Retail")}</th>
      <th class="r">${L("স্টক", "Stock")}</th>${admin ? `<th class="r">${L("রিজার্ভ", "Reserved")}</th>` : ""}<th class="r">${L("বিক্রয়যোগ্য", "Available")}</th>${admin ? "<th></th>" : ""}</tr></thead><tbody>
      ${list.map((p) => { const av = available(p); const lowp = (p.minStock || 0) > 0 && av <= p.minStock; return `<tr>
        <td data-l="${L("প্রোডাক্ট", "Product")}" class="full"><div class="row" style="flex-wrap:nowrap">${p.thumb ? `<img src="${p.thumb}" style="width:38px;height:38px;border-radius:8px;object-fit:cover">` : ""}
          <div><b>${esc(p.name)}</b> ${p.size ? `<span class="pill">${esc(p.size)}</span>` : ""}${p.active === false ? ` <span class="badge badge-gray">${L("বন্ধ", "Off")}</span>` : ""}
          <div class="tiny muted">${esc([p.spec, p.brand, p.sku].filter(Boolean).join(" · "))}</div></div></div></td>
        <td data-l="${L("ক্যাটাগরি", "Category")}">${esc(p.category || "")}</td>
        <td data-l="${L("রিটেইলার দাম", "Retailer")}" class="r">${money(p.dealerPrice || 0)}<span class="tiny muted">/${unitName(p.unit)}</span></td>
        <td data-l="${L("খুচরা দাম", "Retail")}" class="r">${money(p.retailPrice || 0)}</td>
        <td data-l="${L("স্টক", "Stock")}" class="r">${qtyFmt(p.stock || 0)}</td>
        ${admin ? `<td data-l="${L("রিজার্ভ", "Reserved")}" class="r">${qtyFmt(p.reserved || 0)}</td>` : ""}
        <td data-l="${L("বিক্রয়যোগ্য", "Available")}" class="r"><b style="color:${lowp ? "var(--red)" : av ? "var(--green)" : "var(--muted)"}">${qtyFmt(av)}</b> <span class="tiny muted">${unitName(p.unit)}</span></td>
        ${admin ? `<td class="full right"><div class="row" style="justify-content:flex-end"><button class="btn btn-ghost btn-sm" data-stock="${p.id}">± ${L("স্টক", "Stock")}</button><button class="btn btn-ghost btn-sm" data-edit="${p.id}">✎</button><button class="btn btn-ghost btn-sm" data-hist="${p.id}">⟲</button><button class="btn btn-ghost btn-sm" data-del="${p.id}" title="${L("মুছুন", "Delete")}" style="color:var(--red)">🗑</button></div></td>` : ""}
      </tr>`; }).join("")}</tbody></table></div></div>`;
    $$("[data-edit]", el).forEach((b) => (b.onclick = () => editModal(all.find((p) => p.id === b.dataset.edit))));
    $$("[data-stock]", el).forEach((b) => (b.onclick = () => stockModal(all.find((p) => p.id === b.dataset.stock))));
    $$("[data-hist]", el).forEach((b) => (b.onclick = () => histModal(all.find((p) => p.id === b.dataset.hist))));
    $$("[data-del]", el).forEach((b) => (b.onclick = () => deleteProduct(all.find((p) => p.id === b.dataset.del))));
  };
  $("#q", el).oninput = debounce((e) => { q = e.target.value.trim(); paint(); }, 200);
  $("#cat", el).onchange = (e) => { cat = e.target.value; paint(); };
  if (admin) $("#add", el).onclick = () => editModal(null);

  const unsub = onSnapshot(collection(db, "products"), (s) => {
    all = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.category || "").localeCompare(b.category || "") || (a.name || "").localeCompare(b.name || "") || (a.sortKey || 0) - (b.sortKey || 0));
    paint();
  }, (e) => { $("#list", el).innerHTML = `<div class="notice notice-red">${esc(errMsg(e))}</div>`; });

  async function editModal(p) {
    let cost = null;
    if (p) { try { const c = await getDoc(doc(db, "product_costs", p.id)); cost = c.exists() ? c.data().purchasePrice : null; } catch {} }
    let thumb = p?.thumb || null;
    const cats = [...new Set([...CATEGORIES, ...all.map((x) => x.category).filter(Boolean)])];
    const row = (r = {}) => `<tr><td><input class="input" data-r="size" value="${esc(r.size || "")}" placeholder='½"'></td><td><input class="input" data-r="dealerPrice" type="number" min="0" step="0.01"></td><td><input class="input" data-r="retailPrice" type="number" min="0" step="0.01"></td><td><input class="input" data-r="stock" type="number" min="0" step="0.01" value="0"></td><td class="r"><button type="button" class="btn btn-ghost btn-sm" data-delrow title="${L("এই সারি মুছুন", "Remove row")}">✕</button></td></tr>`;
    const m = openModal({
      title: p ? L("প্রোডাক্ট সম্পাদনা", "Edit product") : L("নতুন প্রোডাক্ট", "New product"), size: "lg",
      body: `
        <div class="grid g2">
          <div class="field"><label class="req">${L("প্রোডাক্টের নাম", "Product name")}</label><input class="input" id="p-name" value="${esc(p?.name || "")}" placeholder="${L("যেমন: UPVC প্রেসার পাইপ", "e.g. UPVC Pressure Pipe")}"></div>
          <div class="field"><label class="req">${L("ক্যাটাগরি", "Category")}</label><input class="input" id="p-cat" list="cat-list" value="${esc(p?.category || "")}"><datalist id="cat-list">${cats.map((c) => `<option value="${esc(c)}">`).join("")}</datalist></div>
          <div class="field"><label>${L("স্পেসিফিকেশন (দৈর্ঘ্য/গ্রেড)", "Spec (length/grade)")}</label><input class="input" id="p-spec" value="${esc(p?.spec || "")}" placeholder="${L("যেমন: ২০ ফুট, Class-B", "e.g. 20 ft, Class-B")}"></div>
          <div class="field"><label>${L("ব্র্যান্ড", "Brand")}</label><input class="input" id="p-brand" value="${esc(p?.brand || "")}"></div>
          <div class="field"><label>${L("একক", "Unit")}</label><select class="input" id="p-unit">${UNITS().map(([v, t]) => opt(v, t, (p?.unit || "pcs") === v)).join("")}</select></div>
          <div class="field"><label>${L("সর্বনিম্ন স্টক (সতর্কতা)", "Minimum stock alert")}</label><input class="input" id="p-min" type="number" min="0" value="${p?.minStock ?? 0}"></div>
        </div>
        ${p ? `
        <div class="grid g3">
          <div class="field"><label>${L("সাইজ", "Size")}</label><input class="input" id="p-size" value="${esc(p.size || "")}"></div>
          <div class="field"><label>${L("কোড / SKU", "Code / SKU")}</label><input class="input" id="p-sku" value="${esc(p.sku || "")}"></div>
          <div class="field"><label>${L("ক্রয়মূল্য (শুধু আপনি দেখবেন)", "Purchase price (admin only)")}</label><input class="input" id="p-cost" type="number" min="0" step="0.01" value="${cost ?? ""}"></div>
          <div class="field"><label class="req">${L("রিটেইলার দাম", "Retailer price")}</label><input class="input" id="p-dp" type="number" min="0" step="0.01" value="${p.dealerPrice ?? ""}"><div class="hint">${L("দোকানদারকে এই দামে — ইনভয়েস এই দামেই হয়", "You charge shops this — invoice uses this")}</div></div>
          <div class="field"><label class="req">${L("খুচরা দাম", "Retail price")}</label><input class="input" id="p-rp" type="number" min="0" step="0.01" value="${p.retailPrice ?? ""}"><div class="hint">${L("দোকানদার কাস্টমারকে যে দামে বেচে — শুধু SR-এর রেফারেন্স", "Shop's price to customer — SR reference only")}</div></div>
          <div class="field"><label>${L("সাধারণ ক্রেতার দাম", "Walk-in price")}</label><input class="input" id="p-wp" type="number" min="0" step="0.01" value="${p.walkinPrice ?? ""}"></div>
        </div>
        <label class="check"><input type="checkbox" id="p-active" ${p.active !== false ? "checked" : ""}> ${L("বিক্রির জন্য চালু", "Active for sale")}</label>
        <div class="hint mt">${L("স্টক বদলাতে তালিকার \"± স্টক\" বোতাম ব্যবহার করুন — প্রতিটি পরিবর্তনের হিসাব থাকে।", "Use '± Stock' to change stock — every change is logged.")}</div>`
        : `<div class="label mb">${L("সাইজ ও দাম — একসাথে কয়েকটি সাইজ যোগ করতে পারবেন", "Sizes & prices — add several sizes at once")}</div>
        <div class="table-wrap"><table class="tbl" id="rows"><thead><tr><th>${L("সাইজ", "Size")}</th><th>${L("রিটেইলার দাম", "Retailer price")}</th><th>${L("খুচরা দাম (রেফ.)", "Retail (ref.)")}</th><th>${L("শুরুর স্টক", "Opening stock")}</th><th></th></tr></thead><tbody>${row()}</tbody></table></div>
        <button class="btn btn-ghost btn-sm mt" id="addrow">＋ ${L("আরেকটি সাইজ", "Another size")}</button>`}
        <div class="row mt"><label class="btn btn-ghost btn-sm" for="p-img">🖼 ${L("ছবি (ঐচ্ছিক)", "Image (optional)")}</label><input type="file" id="p-img" accept="image/*" hidden><span id="p-thumb">${thumb ? `<img src="${thumb}" style="width:44px;height:44px;border-radius:8px">` : ""}</span></div>`,
      footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="ok">${L("সংরক্ষণ", "Save")}</button>`,
    });
    const ar = $("#addrow", m.el); if (ar) ar.onclick = () => $("#rows tbody", m.el).insertAdjacentHTML("beforeend", row());
    const rowsBody = $("#rows tbody", m.el);
    if (rowsBody) rowsBody.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-delrow]"); if (!btn) return;
      if ($$("#rows tbody tr", m.el).length <= 1) { btn.closest("tr").querySelectorAll("input").forEach((i) => (i.value = i.dataset.r === "stock" ? "0" : "")); return; }
      btn.closest("tr").remove();
    });
    $("#p-img", m.el).onchange = async (e) => { try { thumb = await compressImage(e.target.files[0], { size: 96, maxKB: 12 }); $("#p-thumb", m.el).innerHTML = `<img src="${thumb}" style="width:44px;height:44px;border-radius:8px">`; } catch (er) { toast(er.message, "err"); } };
    $("#ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
      const base = {
        name: $("#p-name", m.el).value.trim(), category: $("#p-cat", m.el).value.trim(), spec: $("#p-spec", m.el).value.trim(),
        brand: $("#p-brand", m.el).value.trim(), unit: $("#p-unit", m.el).value, minStock: Number($("#p-min", m.el).value) || 0,
        thumb: thumb || null, updatedAt: serverTimestamp(),
      };
      if (!base.name || !base.category) return toast(L("নাম ও ক্যাটাগরি দিন", "Name and category required"), "err");
      try {
        if (p) {
          const dp = Number($("#p-dp", m.el).value), rp = Number($("#p-rp", m.el).value);
          if (!(dp > 0)) return toast(L("রিটেইলার দাম দিন", "Enter retailer price"), "err");
          const wpv = $("#p-wp", m.el).value;
          const upd = { ...base, size: $("#p-size", m.el).value.trim(), sku: $("#p-sku", m.el).value.trim(), dealerPrice: dp, retailPrice: rp > 0 ? rp : dp, walkinPrice: wpv === "" ? null : Number(wpv), active: $("#p-active", m.el).checked };
          const b = writeBatch(db);
          b.update(doc(db, "products", p.id), upd);
          const cv = $("#p-cost", m.el).value;
          b.set(doc(db, "product_costs", p.id), { purchasePrice: cv === "" ? null : Number(cv) }, { merge: true });
          await b.commit();
          await audit("product.edit", p.id, { dealerPrice: dp, retailPrice: rp });
        } else {
          const rows = $$("#rows tbody tr", m.el).map((tr) => Object.fromEntries($$("[data-r]", tr).map((i) => [i.dataset.r, i.value.trim()]))).filter((r) => r.size || r.dealerPrice);
          if (!rows.length) return toast(L("কমপক্ষে একটি সাইজ ও দাম দিন", "Add at least one size and price"), "err");
          for (const r of rows) if (!(Number(r.dealerPrice) > 0)) return toast(L("প্রতিটি সাইজের রিটেইলার দাম দিন", "Retailer price needed for each size"), "err");
          const b = writeBatch(db);
          rows.forEach((r, i) => {
            const ref = doc(collection(db, "products"));
            const stock = Number(r.stock) || 0;
            b.set(ref, { ...base, size: r.size, sortKey: i, sku: (base.category.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() || "PRD") + "-" + randomId(5).toUpperCase(),
              dealerPrice: Number(r.dealerPrice), retailPrice: Number(r.retailPrice) || Number(r.dealerPrice), walkinPrice: null,
              stock, reserved: 0, active: true, createdAt: serverTimestamp() });
            if (stock) b.set(doc(collection(db, "stock_moves")), { productId: ref.id, productName: `${base.name} ${r.size}`.trim(), delta: stock, stockAfter: stock, reason: L("শুরুর স্টক", "Opening stock"), at: serverTimestamp() });
          });
          await b.commit();
          await audit("product.create", base.name, { sizes: rows.length });
        }
        toast(L("সংরক্ষিত", "Saved")); m.close();
      } catch (err) { toast(errMsg(err), "err"); }
    });
  }

  function stockModal(p) {
    const m = openModal({
      title: `${L("স্টক বদল", "Adjust stock")} — ${esc(p.name)} ${esc(p.size || "")}`, size: "sm",
      body: `<p class="small muted">${L("বর্তমান স্টক", "Current stock")}: <b>${qtyFmt(p.stock || 0)}</b> · ${L("রিজার্ভ", "Reserved")}: ${qtyFmt(p.reserved || 0)}</p>
        <div class="seg"><button class="on" data-d="in">＋ ${L("স্টক যোগ", "Add")}</button><button data-d="out">－ ${L("স্টক কমান", "Remove")}</button></div>
        <div class="field"><label class="req">${L("পরিমাণ", "Quantity")} (${unitName(p.unit)})</label><input class="input" id="sq" type="number" min="0" step="0.01" inputmode="decimal"></div>
        <div class="field"><label>${L("কারণ", "Reason")}</label><select class="input" id="sr">
          ${[L("নতুন মাল এসেছে / ক্রয়", "Purchase / received"), L("উৎপাদন", "Production"), L("কাস্টমার ফেরত", "Customer return"), L("ক্ষতিগ্রস্ত / নষ্ট", "Damaged"), L("গণনা সংশোধন", "Count correction"), L("অন্যান্য", "Other")].map((t) => opt(t, t)).join("")}</select></div>
        <div class="field"><label>${L("নোট", "Note")}</label><input class="input" id="sn"></div>`,
      footer: `<button class="btn btn-ghost" data-close>${L("বাতিল", "Cancel")}</button><button class="btn btn-primary" id="ok">${L("সংরক্ষণ", "Save")}</button>`,
    });
    let dir = "in";
    $$("[data-d]", m.el).forEach((b) => (b.onclick = () => { dir = b.dataset.d; $$("[data-d]", m.el).forEach((x) => x.classList.toggle("on", x === b)); }));
    $("#ok", m.el).onclick = (e) => withBusy(e.currentTarget, async () => {
      const qv = Number($("#sq", m.el).value);
      if (!(qv > 0)) return toast(L("পরিমাণ দিন", "Enter quantity"), "err");
      try { await adjustStock(p.id, dir === "in" ? qv : -qv, `${$("#sr", m.el).value}${$("#sn", m.el).value ? " — " + $("#sn", m.el).value : ""}`); toast(L("স্টক আপডেট হয়েছে", "Stock updated")); m.close(); }
      catch (err) { toast(errMsg(err), "err"); }
    });
  }

  async function histModal(p) {
    const m = openModal({ title: `${L("স্টক ইতিহাস", "Stock history")} — ${esc(p.name)} ${esc(p.size || "")}`, body: skeleton(3) });
    try {
      const s = await getDocs(query(collection(db, "stock_moves"), where("productId", "==", p.id), orderBy("at", "desc"), limit(50)));
      m.body.innerHTML = s.empty ? empty(L("কোনো পরিবর্তন নেই", "No changes")) : `<div class="list">${s.docs.map((d) => { const x = d.data(); return `<div class="li"><div class="li-main"><div class="li-t">${esc(x.reason || "")}</div><div class="li-s">${fmtDate(x.at, true)} · ${esc(x.byName || "")}</div></div><div class="right"><b style="color:${x.delta > 0 ? "var(--green)" : "var(--red)"}">${x.delta > 0 ? "+" : ""}${qtyFmt(x.delta)}</b><div class="tiny muted">→ ${qtyFmt(x.stockAfter)}</div></div></div>`; }).join("")}</div>
        <p class="small muted mt">${L("অর্ডারের ইনভয়েস হলে স্টক নিজে থেকে কমে — সেটা ইনভয়েস তালিকায় দেখা যায়।", "Invoice deductions are shown in invoices.")}</p>`;
    } catch (e) { m.body.innerHTML = `<div class="notice notice-red">${esc(errMsg(e))}</div>`; }
  }

  // প্রোডাক্ট মুছে ফেলা (শুধু Super Admin) — ভুলভাবে যোগ করা প্রোডাক্টের জন্য।
  // চলমান অর্ডারে রিজার্ভ থাকলে মোছা যাবে না। পুরোনো ইনভয়েসে প্রোডাক্টের নাম/দাম আলাদা করে রাখা থাকে, তাই সেগুলো নষ্ট হয় না।
  async function deleteProduct(p) {
    if (!p) return;
    if ((Number(p.reserved) || 0) > 0)
      return toast(L("এই প্রোডাক্ট চলমান অর্ডারে রিজার্ভ আছে — আগে ওই অর্ডার/ইনভয়েস সম্পন্ন বা বাতিল করুন", "This product is reserved by a pending order — complete or cancel that order first"), "err");
    const label = `${esc(p.name)}${p.size ? " " + esc(p.size) : ""}`;
    const warn = (Number(p.stock) || 0) > 0
      ? `<br><span class="small" style="color:var(--red)">⚠ ${L(`স্টকে এখনো ${qtyFmt(p.stock)} ${unitName(p.unit)} আছে।`, `Still ${qtyFmt(p.stock)} ${unitName(p.unit)} in stock.`)}</span>` : "";
    const ok = await confirmBox(
      L(`“${label}” প্রোডাক্টটি মুছে ফেলবেন? এটি আর ফিরবে না।`, `Delete “${label}”? This cannot be undone.`) + warn,
      { danger: true, okText: L("মুছে ফেলুন", "Delete") });
    if (!ok) return;
    try {
      const b = writeBatch(db);
      b.delete(doc(db, "products", p.id));
      b.delete(doc(db, "product_costs", p.id));
      await b.commit();
      await audit("product.delete", p.id, { name: p.name, size: p.size || "" });
      toast(L("প্রোডাক্ট মুছে ফেলা হয়েছে", "Product deleted"));
    } catch (e) { toast(errMsg(e), "err"); }
  }
  return unsub;
}
