import { store } from "../store.js";
import { L, esc, $, $$, money, num, toast, errMsg, debounce, qtyFmt } from "../utils.js";
import { pageHead, empty, skeleton, withBusy } from "../ui.js";
import { getProducts, priceFor, available, calcTotals, customerPlaceOrder, myCustomerAccount } from "../data.js";

export default async function render({ el, setTitle, go }) {
  setTitle(L("অর্ডার দিন", "Place order"));
  const p = store.profile;
  el.innerHTML = pageHead(L("অর্ডার দিন", "Place order"), L("পণ্য বেছে পরিমাণ দিন — অফিস অনুমোদন করে ইনভয়েস করবে", "Pick items & quantities — the office approves and invoices")) +
    `<div class="row mb"><div class="search grow"><input class="input" id="q" placeholder="${L("পণ্য খুঁজুন", "Search products")}"></div></div>
     <div id="list">${skeleton(5)}</div>
     <div class="order-bar" id="bar" style="display:none">
       <div class="grow"><div class="tiny muted" id="bar-n"></div><div style="font-weight:800;font-size:1.1rem" id="bar-t"></div></div>
       <button class="btn btn-primary" id="submit">${L("অর্ডার জমা দিন", "Submit order")}</button>
     </div>`;
  if (!p.customerId) { $("#list", el).innerHTML = `<div class="card"><div class="notice notice-amber">${L("আপনার অ্যাকাউন্ট এখনো কোনো দোকানে যুক্ত হয়নি।", "Your account isn't linked to a shop yet.")}</div></div>`; return; }

  let products = [], shop = null, q = "";
  const cart = {}; // productId -> qty
  try {
    const [prods, acc] = await Promise.all([getProducts({ activeOnly: true }), myCustomerAccount(p.customerId)]);
    products = prods; shop = acc.shop;
  } catch (e) { $("#list", el).innerHTML = `<div class="notice notice-red">⚠ ${esc(errMsg(e))}</div>`; return; }
  const ctype = shop?.type || "retailer";
  const price = (pr) => priceFor(pr, ctype);

  const items = () => Object.entries(cart).filter(([, q]) => q > 0).map(([id, qn]) => {
    const pr = products.find((x) => x.id === id);
    return { productId: id, name: pr.name, size: pr.size || "", unit: pr.unit || "", qty: Number(qn), price: price(pr) };
  });
  const refreshBar = () => {
    const its = items();
    const t = calcTotals(its, 0, 0, false, 0);
    const bar = $("#bar", el);
    bar.style.display = its.length ? "flex" : "none";
    $("#bar-n", el).textContent = `${num(its.length)} ${L("পণ্য", "items")} · ${num(its.reduce((s, i) => s + i.qty, 0))} ${L("একক", "units")}`;
    $("#bar-t", el).textContent = money(t.total);
  };

  const paint = () => {
    const ql = q.toLowerCase();
    const list = products.filter((pr) => !ql || `${pr.name} ${pr.size || ""} ${pr.category || ""}`.toLowerCase().includes(ql));
    $("#list", el).innerHTML = list.length ? `<div class="list">${list.map((pr) => {
      const av = available(pr), qn = cart[pr.id] || 0, out = av <= 0;
      return `<div class="li"><div class="li-main"><div class="li-t">${esc(pr.name)} ${pr.size ? `<span class="pill">${esc(pr.size)}</span>` : ""}</div>
        <div class="li-s">${money(price(pr))} / ${esc(pr.unit || L("একক", "unit"))} · ${out ? `<span style="color:var(--red)">${L("স্টক নেই", "Out of stock")}</span>` : `${L("স্টক", "stock")} ${qtyFmt(av)}`}</div></div>
        <div class="qty-step" data-id="${pr.id}">
          <button class="qbtn" data-d="-1" ${qn <= 0 ? "disabled" : ""}>−</button>
          <input class="qinp" type="number" min="0" max="${av}" value="${qn || ""}" placeholder="0" ${out ? "disabled" : ""}>
          <button class="qbtn" data-d="1" ${out || qn >= av ? "disabled" : ""}>＋</button>
        </div></div>`;
    }).join("")}</div>` : empty(L("পণ্য পাওয়া যায়নি", "No products found"), "📦");

    $$(".qty-step", el).forEach((st) => {
      const id = st.dataset.id, pr = products.find((x) => x.id === id), av = available(pr);
      const inp = $(".qinp", st);
      st.querySelectorAll(".qbtn").forEach((b) => b.onclick = () => {
        let val = (cart[id] || 0) + Number(b.dataset.d);
        val = Math.max(0, Math.min(av, val)); cart[id] = val; inp.value = val || ""; syncRow(st, id, av); refreshBar();
      });
      inp.oninput = () => { let val = Math.max(0, Math.min(av, Math.floor(Number(inp.value) || 0))); cart[id] = val; syncRow(st, id, av); refreshBar(); };
    });
  };
  const syncRow = (st, id, av) => {
    const qn = cart[id] || 0;
    st.querySelector('[data-d="-1"]').disabled = qn <= 0;
    st.querySelector('[data-d="1"]').disabled = qn >= av;
  };

  $("#q", el).oninput = debounce((e) => { q = e.target.value.trim(); paint(); }, 200);
  $("#submit", el).onclick = (e) => withBusy(e.currentTarget, async () => {
    const its = items();
    if (!its.length) return toast(L("অন্তত একটি পণ্য নিন", "Add at least one item"), "err");
    try {
      await customerPlaceOrder({ customerId: p.customerId, customer: shop, items: its });
      toast(L("অর্ডার জমা হয়েছে — অফিস অনুমোদন করবে", "Order submitted — the office will approve")); go("/my-account");
    } catch (er) { toast(errMsg(er), "err"); }
  });
  paint();
}
