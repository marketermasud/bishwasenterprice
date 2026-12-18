// ডাটাবেসের সব গুরুত্বপূর্ণ কাজ (স্টক, ইনভয়েস, লেজার, কালেকশন) এখানে —
// প্রতিটি Firestore transaction-এ হয়, তাই একসাথে দুইজন কাজ করলেও হিসাব ভুল হয় না।
import {
  auth, db, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, collection, query, where, orderBy, limit,
  serverTimestamp, runTransaction, writeBatch, Timestamp,
} from "./firebase.js";
import { store, isAdmin } from "./store.js";
import { L, round2, randomId, normalizeBDMobile } from "./utils.js";

const me = () => auth.currentUser?.uid || store.user?.uid;
const myName = () => store.profile?.name || "";

// ===== নোটিফিকেশন ও অডিট =====
export async function notify(to, title, body = "", link = "") {
  try {
    await addDoc(collection(db, "notifications"), { to, title, body, link, read: false, from: me(), createdAt: serverTimestamp() });
  } catch (e) { console.warn("notify", e); }
}
export async function audit(action, target, details = {}) {
  try {
    await addDoc(collection(db, "audit_logs"), { action, target, details, by: me(), byName: myName(), at: serverTimestamp() });
  } catch (e) { console.warn("audit", e); }
}

// ===== তালিকা (ক্যাশসহ) =====
let _areas = null;
export async function getAreas(force = false) {
  if (_areas && !force) return _areas;
  const s = await getDocs(query(collection(db, "areas"), orderBy("name")));
  _areas = s.docs.map((d) => ({ id: d.id, ...d.data() }));
  return _areas;
}
export async function getActiveSRs() {
  const s = await getDocs(query(collection(db, "users"), where("role", "==", "sr"), where("status", "==", "active")));
  return s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.name || "").localeCompare(b.name || ""));
}
export async function getProducts({ activeOnly = true } = {}) {
  const s = await getDocs(collection(db, "products"));
  let list = s.docs.map((d) => ({ id: d.id, ...d.data() }));
  if (activeOnly) list = list.filter((p) => p.active !== false);
  return list.sort((a, b) => (a.category || "").localeCompare(b.category || "") || (a.name || "").localeCompare(b.name || "") || (a.sortKey || 0) - (b.sortKey || 0));
}
export async function getMyCustomers(srId) {
  const qy = srId ? query(collection(db, "customers"), where("assignedSrId", "==", srId)) : collection(db, "customers");
  const s = await getDocs(qy);
  return s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.shopName || "").localeCompare(b.shopName || ""));
}
export const available = (p) => Math.max(0, (Number(p.stock) || 0) - (Number(p.reserved) || 0));
// চার্জ/ইনভয়েস দাম = রিটেইলার দাম (dealerPrice ফিল্ডে রাখা — আমরা দোকানদারকে এই দামে দিই)।
// retailPrice = খুচরা দাম, শুধু SR-এর রেফারেন্স, চার্জ হয় না। walkin হলে walkinPrice (না থাকলে রিটেইলার দাম)।
export const priceFor = (p, ctype) => Number(ctype === "walkin" ? (p.walkinPrice ?? p.dealerPrice ?? p.retailPrice) : (p.dealerPrice ?? p.retailPrice)) || 0;

// ===== কাস্টমার তৈরি (একই মোবাইলে দুইবার নয়) =====
export async function createCustomer(data) {
  const mobile = normalizeBDMobile(data.mobile);
  if (!mobile) throw new Error(L("সঠিক মোবাইল নম্বর দিন (০১XXXXXXXXX)", "Enter a valid mobile (01XXXXXXXXX)"));
  const phoneRef = doc(db, "customer_phones", mobile);
  const existing = await getDoc(phoneRef);
  if (existing.exists()) throw new Error(L("এই মোবাইল নম্বরে আগেই একটি কাস্টমার আছে", "A customer with this mobile already exists") + (existing.data().srName ? ` (SR: ${existing.data().srName})` : ""));
  const ref = doc(collection(db, "customers"));
  const opening = round2(data.openingBalance || 0);
  const b = writeBatch(db);
  b.set(phoneRef, { customerId: ref.id, srId: data.assignedSrId, srName: data.assignedSrName || "", createdAt: serverTimestamp() });
  b.set(ref, {
    shopName: data.shopName.trim(), ownerName: (data.ownerName || "").trim(), mobile,
    whatsapp: data.whatsapp ? normalizeBDMobile(data.whatsapp) : null,
    address: (data.address || "").trim(), areaId: data.areaId || "", areaName: data.areaName || "",
    assignedSrId: data.assignedSrId, assignedSrName: data.assignedSrName || "",
    type: data.type || "retailer", creditLimit: round2(data.creditLimit || 0),
    openingBalance: opening, balance: opening, totalSales: 0, totalPaid: 0,
    notes: (data.notes || "").trim(), status: "active",
    lat: data.lat ?? null, lng: data.lng ?? null,
    createdBy: me(), createdAt: serverTimestamp(),
  });
  await b.commit();
  return ref.id;
}

// ===== অর্ডার =====
/** অর্ডারের id ক্লায়েন্টে তৈরি — দুইবার চাপলেও একটাই অর্ডার হয় (idempotent) */
export function newOrderId() { return "ORD-" + Date.now().toString(36).toUpperCase() + "-" + randomId(5); }

// ছাড় তিন স্তরে মেলে: (১) প্রতি-লাইন % (it.discPct), (২) মোট %-এ (discountPct), (৩) মোট ৳ (discount)।
// ক্রম: আগে লাইন %, তারপর বাকির উপর মোট %, তারপর মোট ৳। সব মিলিয়ে মোট ছাড় = discount রিটার্নে।
const clampPct = (x) => Math.min(Math.max(Number(x) || 0, 0), 100);
const lineNetOf = (it) => round2(it.qty * it.price * (1 - clampPct(it.discPct) / 100));
export function calcTotals(items, discount = 0, delivery = 0, vatMode = false, vatRate = 15, discountPct = 0) {
  const gross = round2(items.reduce((s, it) => s + round2(it.qty * it.price), 0));      // উপমোট (ছাড়ের আগে)
  const lineNet = round2(items.reduce((s, it) => s + lineNetOf(it), 0));                // প্রতি-লাইন ছাড়ের পর
  const lineDisc = round2(gross - lineNet);
  const pctRate = clampPct(discountPct);
  const pctDisc = round2(lineNet * pctRate / 100);                                      // মোট %-এ ছাড়
  const afterPct = round2(lineNet - pctDisc);
  const flatDisc = round2(Math.min(Math.max(discount || 0, 0), afterPct));              // মোট ৳ ছাড়
  const disc = round2(lineDisc + pctDisc + flatDisc);
  const taxable = round2(gross - disc);
  const vat = vatMode ? round2(taxable * (Number(vatRate) || 0) / 100) : 0;
  const total = round2(taxable + vat + round2(delivery || 0));
  return { subtotal: gross, lineDisc, discountPct: pctRate, pctDisc, flatDiscount: flatDisc, discount: disc, delivery: round2(delivery || 0), vat, total };
}

export async function approveOrder(orderId) {
  const res = await runTransaction(db, async (tx) => {
    const oRef = doc(db, "orders", orderId);
    const o = await tx.get(oRef);
    if (!o.exists()) throw new Error(L("অর্ডার পাওয়া যায়নি", "Order not found"));
    const od = o.data();
    if (!["pending", "confirmed"].includes(od.status)) throw new Error(L("এই অর্ডার আর অনুমোদনযোগ্য নয়", "Order can no longer be approved"));
    const pSnaps = await Promise.all(od.items.map((it) => tx.get(doc(db, "products", it.productId))));
    const need = {};
    od.items.forEach((it) => { need[it.productId] = (need[it.productId] || 0) + Number(it.qty); });
    for (const ps of pSnaps) {
      if (!ps.exists()) throw new Error(L("একটি প্রোডাক্ট মুছে গেছে", "A product no longer exists"));
    }
    const seen = new Set();
    for (const ps of pSnaps) {
      if (seen.has(ps.id)) continue; seen.add(ps.id);
      const p = ps.data(); const avail = (p.stock || 0) - (p.reserved || 0);
      if (avail < need[ps.id]) throw new Error(L(`স্টক কম: ${p.name} ${p.size || ""} — আছে ${avail}, লাগবে ${need[ps.id]}`, `Low stock: ${p.name} — have ${avail}, need ${need[ps.id]}`));
      tx.update(ps.ref, { reserved: round2((p.reserved || 0) + need[ps.id]), updatedAt: serverTimestamp() });
    }
    tx.update(oRef, { status: "approved", approvedBy: me(), approvedByName: myName(), approvedAt: serverTimestamp() });
    return od;
  });
  notify(res.srId, L("অর্ডার অনুমোদিত", "Order approved"), `${res.customerName} — ${orderId}`, `#/orders/${orderId}`);
  audit("order.approve", orderId);
}

export async function rejectOrder(orderId, reason) {
  const o = await getDoc(doc(db, "orders", orderId));
  if (!o.exists() || !["pending", "confirmed"].includes(o.data().status)) throw new Error(L("এই অর্ডার আর বাতিল করা যাবে না", "This order can no longer be rejected"));
  await updateDoc(doc(db, "orders", orderId), { status: "rejected", rejectReason: reason || "", rejectedBy: me(), rejectedAt: serverTimestamp() });
  notify(o.data().srId, L("অর্ডার বাতিল হয়েছে", "Order rejected"), `${o.data().customerName}: ${reason || ""}`, `#/orders/${orderId}`);
  audit("order.reject", orderId, { reason });
}

export async function cancelApprovedOrder(orderId, reason) {
  const od = await runTransaction(db, async (tx) => {
    const oRef = doc(db, "orders", orderId);
    const o = await tx.get(oRef); const od = o.data();
    if (od.status !== "approved") throw new Error(L("শুধু অনুমোদিত (ইনভয়েস হয়নি) অর্ডার বাতিল করা যায়", "Only approved, un-invoiced orders can be cancelled"));
    const need = {}; od.items.forEach((it) => { need[it.productId] = (need[it.productId] || 0) + Number(it.qty); });
    const ids = Object.keys(need);
    const ps = await Promise.all(ids.map((id) => tx.get(doc(db, "products", id))));
    ps.forEach((p) => { if (p.exists()) tx.update(p.ref, { reserved: Math.max(0, round2((p.data().reserved || 0) - need[p.id])) }); });
    tx.update(oRef, { status: "cancelled", cancelReason: reason || "", cancelledBy: me(), cancelledAt: serverTimestamp() });
    return od;
  });
  notify(od.srId, L("অর্ডার বাতিল", "Order cancelled"), `${od.customerName}: ${reason || ""}`, `#/orders/${orderId}`);
  audit("order.cancel", orderId, { reason });
}

/** অর্ডার থেকে ইনভয়েস: স্টক কমে, লেজারে ওঠে, কাস্টমারের বকেয়া বাড়ে, পাবলিক লিংক তৈরি হয়।
 *  opts = { discount, delivery, paidNow, payMethod, payRef } — অ্যাডমিন চাইলে বদলাতে পারেন */
export async function invoiceOrder(orderId, opts = {}) {
  const s = store.settings;
  const result = await runTransaction(db, async (tx) => {
    const oRef = doc(db, "orders", orderId);
    const o = await tx.get(oRef);
    if (!o.exists()) throw new Error(L("অর্ডার পাওয়া যায়নি", "Order not found"));
    const od = o.data();
    if (!["pending", "approved", "confirmed"].includes(od.status)) throw new Error(L("এই অর্ডারের ইনভয়েস আগেই হয়েছে বা বাতিল", "Already invoiced or cancelled"));
    const wasReserved = od.status === "approved";
    // অ্যাডমিন ডেলিভারির সময় আইটেম বদলাতে পারে (opts.items) — শুধু রিজার্ভ-না-করা অর্ডারে নিরাপদ
    const items = (opts.items && opts.items.length && !wasReserved) ? opts.items.map((it) => ({
      productId: it.productId, name: it.name, size: it.size || "", spec: it.spec || "", brand: it.brand || "",
      unit: it.unit || "pcs", qty: round2(it.qty), price: round2(it.price), discPct: Number(it.discPct) || 0,
    })).filter((it) => it.productId && it.qty > 0) : od.items;
    if (!items.length) throw new Error(L("অন্তত একটি পণ্য দরকার", "At least one item required"));
    const cRef = doc(db, "customers", od.customerId);
    const counterRef = doc(db, "counters", "invoice");
    const need = {}; items.forEach((it) => { need[it.productId] = (need[it.productId] || 0) + Number(it.qty); });
    const ids = Object.keys(need);
    const [c, counter, ...ps] = await Promise.all([tx.get(cRef), tx.get(counterRef), ...ids.map((id) => tx.get(doc(db, "products", id)))]);
    if (!c.exists()) throw new Error(L("কাস্টমার পাওয়া যায়নি", "Customer not found"));
    const cd = c.data();
    for (const p of ps) {
      if (!p.exists()) throw new Error(L("একটি প্রোডাক্ট মুছে গেছে", "A product no longer exists"));
      const pd = p.data();
      const avail = wasReserved ? (pd.stock || 0) : (pd.stock || 0) - (pd.reserved || 0);
      if (avail < need[p.id]) throw new Error(L(`স্টক কম: ${pd.name} ${pd.size || ""} — আছে ${avail}`, `Low stock: ${pd.name} — have ${avail}`));
    }
    // ইনপুটগুলো আলাদাভাবে পড়ি (মোট ছাড় নয়): flat ৳, মোট %, এবং আইটেমে per-line %।
    // পুরোনো অর্ডারে discountFlat না থাকলে od.discount-কেই flat ধরি (তখন শুধু flat ছাড় ছিল)।
    const discountFlat = opts.discount != null ? Number(opts.discount) : (od.discountFlat != null ? od.discountFlat : (od.discount || 0));
    const discountPct = opts.discountPct != null ? Number(opts.discountPct) : (od.discountPct || 0);
    const delivery = opts.delivery != null ? Number(opts.delivery) : (od.delivery || 0);
    const t = calcTotals(items, discountFlat, delivery, !!s.vatMode, s.vatRate, discountPct);
    const paidNow = Math.min(round2(opts.paidNow || 0), t.total);
    const seq = (counter.exists() ? counter.data().seq || 0 : 0) + 1;
    const year = new Date().getFullYear();
    const no = `${(s.invoicePrefix || "BE").replace(/[^A-Za-z0-9]/g, "") || "BE"}-${year}-${String(seq).padStart(5, "0")}`;
    const token = randomId(24);
    const prevDue = round2(cd.balance || 0);
    const dueAfterInvoice = round2(prevDue + t.total);
    const dueAfter = round2(dueAfterInvoice - paidNow);
    const biz = {
      nameBn: s.nameBn, nameEn: s.nameEn, tagline: s.tagline, address: s.address, phone: s.phone, phone2: s.phone2,
      email: s.email, website: s.website, bin: s.bin, vatMode: !!s.vatMode, vatRate: s.vatRate, invoiceFooter: s.invoiceFooter, paymentInfo: s.paymentInfo,
    };
    const customerSnap = { shopName: cd.shopName, ownerName: cd.ownerName || "", mobile: cd.mobile, address: cd.address || "", areaName: cd.areaName || "", bin: cd.bin || "" };
    const inv = {
      no, seq, orderId, customerId: od.customerId, customer: customerSnap, srId: od.srId, srName: od.srName,
      items, ...t, paidNow, payMethod: paidNow ? (opts.payMethod || "cash") : null,
      prevDue, dueAfter, token, biz, status: "issued",
      createdBy: me(), createdByName: myName(), createdAt: serverTimestamp(), shareCount: 0,
    };
    // স্টক
    ps.forEach((p) => {
      const pd = p.data();
      const upd = { stock: round2((pd.stock || 0) - need[p.id]), updatedAt: serverTimestamp() };
      if (wasReserved) upd.reserved = Math.max(0, round2((pd.reserved || 0) - need[p.id]));
      tx.update(p.ref, upd);
    });
    const invRef = doc(db, "invoices", no);
    tx.set(invRef, inv);
    tx.set(doc(db, "public_invoices", token), { ...inv, srId: null, createdBy: null, invoiceId: no });
    tx.set(counterRef, { seq, updatedAt: serverTimestamp() }, { merge: true });
    // লেজার
    tx.set(doc(collection(db, "ledger")), {
      customerId: od.customerId, srId: od.srId, type: "invoice", ref: no, debit: t.total, credit: 0,
      balanceAfter: dueAfterInvoice, note: "", by: me(), at: serverTimestamp(),
    });
    let payId = null;
    if (paidNow > 0) {
      payId = "PAY-" + no;
      tx.set(doc(db, "payments", payId), {
        customerId: od.customerId, customerName: cd.shopName, srId: od.srId, srName: od.srName,
        amount: paidNow, method: opts.payMethod || "cash", ref: opts.payRef || "", note: L("ইনভয়েসের সময় জমা", "Paid at invoice"),
        invoiceNo: no, status: "verified", receivedBy: "admin", receivedByUid: me(), receivedByName: myName(),
        createdBy: me(), createdAt: serverTimestamp(), verifiedBy: me(), verifiedAt: serverTimestamp(),
      });
      tx.set(doc(collection(db, "ledger")), {
        customerId: od.customerId, srId: od.srId, type: "payment", ref: payId, debit: 0, credit: paidNow,
        balanceAfter: dueAfter, note: opts.payMethod || "cash", by: me(), at: serverTimestamp(),
      });
    }
    tx.update(cRef, {
      balance: dueAfter, totalSales: round2((cd.totalSales || 0) + t.total), totalPaid: round2((cd.totalPaid || 0) + paidNow),
      lastInvoiceAt: serverTimestamp(),
    });
    tx.update(oRef, {
      status: "dispatched", invoiceNo: no, items, discount: t.discount, discountPct: t.discountPct, discountFlat: t.flatDiscount, delivery: t.delivery, subtotal: t.subtotal, vat: t.vat, total: t.total,
      dispatchedBy: me(), dispatchedAt: serverTimestamp(), ...(wasReserved ? {} : { approvedBy: me(), approvedAt: serverTimestamp() }),
    });
    return { no, srId: od.srId, customerName: cd.shopName, total: t.total };
  });
  notify(result.srId, L("ইনভয়েস তৈরি হয়েছে", "Invoice created"), `${result.no} — ${result.customerName}`, `#/invoices/${result.no}`);
  audit("invoice.create", result.no, { orderId, total: result.total });
  return result.no;
}

// ===== কালেকশন =====
export async function submitPayment(p) {
  const id = p.id || ("PAY-" + Date.now().toString(36).toUpperCase() + "-" + randomId(5));
  const admin = isAdmin();
  const data = {
    customerId: p.customerId, customerName: p.customerName, srId: p.srId, srName: p.srName,
    amount: round2(p.amount), method: p.method, ref: p.ref || "", note: p.note || "",
    chequeNo: p.chequeNo || "", chequeBank: p.chequeBank || "", chequeDate: p.chequeDate || "",
    status: "pending", receivedBy: admin ? "admin" : "sr", receivedByUid: me(), receivedByName: myName(),
    createdBy: me(), createdAt: serverTimestamp(),
  };
  // কালেকশন এখন সাথে সাথেই কার্যকর — SR করুক বা অ্যাডমিন, আলাদা অনুমোদন লাগে না।
  await setDoc(doc(db, "payments", id), data);
  await verifyPayment(id);
  if (!admin) notify("admin", L("নতুন কালেকশন", "New collection"), `${p.customerName} — ৳${data.amount} (${myName()})`, "#/payments");
  return id;
}

export async function verifyPayment(payId) {
  const r = await runTransaction(db, async (tx) => {
    const pRef = doc(db, "payments", payId);
    const p = await tx.get(pRef);
    if (!p.exists()) throw new Error("not found");
    const pd = p.data();
    if (pd.status !== "pending") throw new Error(L("এই কালেকশন আগেই যাচাই/বাতিল হয়েছে", "Already processed"));
    const cRef = doc(db, "customers", pd.customerId);
    const srRef = pd.srId ? doc(db, "users", pd.srId) : null;
    const [c, sr] = await Promise.all([tx.get(cRef), (srRef && pd.receivedBy === "sr") ? tx.get(srRef) : Promise.resolve(null)]);
    const cd = c.data();
    const newBal = round2((cd.balance || 0) - pd.amount);
    tx.update(cRef, { balance: newBal, totalPaid: round2((cd.totalPaid || 0) + pd.amount), lastPaymentAt: serverTimestamp() });
    tx.set(doc(collection(db, "ledger")), {
      customerId: pd.customerId, srId: pd.srId, type: "payment", ref: payId, debit: 0, credit: pd.amount,
      balanceAfter: newBal, note: pd.method, by: me(), at: serverTimestamp(),
    });
    // SR নিজে হাতে নগদ নিলে তার "হাতে নগদ" বাড়ে, কোম্পানিতে জমা দিলে কমে
    if (sr && sr.exists() && pd.method === "cash") {
      tx.update(srRef, { cashInHand: round2((sr.data().cashInHand || 0) + pd.amount) });
    }
    tx.update(pRef, { status: "verified", verifiedBy: me(), verifiedByName: myName(), verifiedAt: serverTimestamp(), balanceAfter: newBal });
    return { ...pd, newBal, mobile: cd.mobile, whatsapp: cd.whatsapp };
  });
  // অ্যাডমিন কোনো দোকান থেকে কালেকশন নিলে সেই দোকানের SR-কে জানানো হয় (SR তার হিসাবেও দেখবে)
  if (r.receivedBy === "admin" && r.srId && r.srId !== me()) notify(r.srId, L("অফিস আপনার দোকান থেকে কালেকশন নিয়েছে", "Office collected from your shop"), `${r.customerName} — ৳${r.amount}`, "#/payments");
  audit("payment.verify", payId, { amount: r.amount });
  return r;
}

export async function rejectPayment(payId, reason) {
  const p = await getDoc(doc(db, "payments", payId));
  if (!p.exists() || p.data().status !== "pending") throw new Error(L("এই কালেকশন আর অপেক্ষমাণ নেই", "Not pending"));
  await updateDoc(doc(db, "payments", payId), { status: "rejected", rejectReason: reason || "", verifiedBy: me(), verifiedAt: serverTimestamp() });
  notify(p.data().srId, L("কালেকশন বাতিল", "Collection rejected"), `${p.data().customerName}: ${reason || ""}`, "#/payments");
  audit("payment.reject", payId, { reason });
}

// ===== SR-এর ক্যাশ জমা =====
export async function recordDeposit(srId, amount, method, note) {
  amount = round2(amount);
  await runTransaction(db, async (tx) => {
    const uRef = doc(db, "users", srId);
    const u = await tx.get(uRef);
    const cih = u.data().cashInHand || 0;
    if (amount <= 0) throw new Error(L("টাকার পরিমাণ দিন", "Enter amount"));
    if (amount > cih + 0.001) throw new Error(L(`SR-এর হাতে আছে মাত্র ৳${cih}`, `SR holds only ৳${cih}`));
    tx.update(uRef, { cashInHand: round2(cih - amount) });
    tx.set(doc(collection(db, "deposits")), { srId, srName: u.data().name, amount, method: method || "cash", note: note || "", by: me(), byName: myName(), at: serverTimestamp() });
  });
  notify(srId, L("ক্যাশ জমা গ্রহণ করা হয়েছে", "Cash deposit received"), `৳${amount}`, "#/profile");
  audit("deposit.record", srId, { amount });
}

// ===== স্টক সমন্বয় =====
export async function adjustStock(productId, delta, reason) {
  delta = round2(delta);
  await runTransaction(db, async (tx) => {
    const ref = doc(db, "products", productId);
    const p = await tx.get(ref); const pd = p.data();
    const ns = round2((pd.stock || 0) + delta);
    if (ns < 0) throw new Error(L("স্টক মাইনাস হতে পারবে না", "Stock cannot go negative"));
    if (ns < (pd.reserved || 0)) throw new Error(L(`অনুমোদিত অর্ডারের জন্য ${pd.reserved} রিজার্ভ আছে`, `${pd.reserved} is reserved for approved orders`));
    tx.update(ref, { stock: ns, updatedAt: serverTimestamp() });
    tx.set(doc(collection(db, "stock_moves")), { productId, productName: `${pd.name} ${pd.size || ""}`.trim(), delta, stockAfter: ns, reason: reason || "", by: me(), byName: myName(), at: serverTimestamp() });
  });
  audit("stock.adjust", productId, { delta, reason });
}

// ===== কাস্টমার ব্যালান্স সমন্বয় (রিটার্ন/ছাড়/ভুল সংশোধন) — মুছে নয়, এন্ট্রি দিয়ে =====
export async function adjustCustomer(customerId, amount, kind, note) {
  // kind: "debit" (বকেয়া বাড়ে) | "credit" (বকেয়া কমে: রিটার্ন, ছাড়)
  amount = round2(Math.abs(amount));
  await runTransaction(db, async (tx) => {
    const cRef = doc(db, "customers", customerId);
    const c = await tx.get(cRef); const cd = c.data();
    const nb = round2((cd.balance || 0) + (kind === "debit" ? amount : -amount));
    tx.update(cRef, { balance: nb });
    tx.set(doc(collection(db, "ledger")), {
      customerId, srId: cd.assignedSrId, type: kind === "debit" ? "debit_note" : "credit_note", ref: "ADJ-" + randomId(6),
      debit: kind === "debit" ? amount : 0, credit: kind === "debit" ? 0 : amount, balanceAfter: nb, note: note || "", by: me(), at: serverTimestamp(),
    });
  });
  audit("customer.adjust", customerId, { amount, kind, note });
}

// ===== পণ্য ফেরত (SR তোলে, Super Admin রিসিভ/অনুমোদন করলে তবেই কাস্টমারের বকেয়া কমে) =====
// pending অবস্থায় কাস্টমারের ব্যালান্সে কিছুই হয় না; Super Admin "রিসিভ" করলে ক্রেডিট নোট হিসেবে লেজারে ওঠে।
export async function createReturn({ customerId, customerName, srId, srName, amount, note }) {
  amount = round2(amount);
  if (amount <= 0) throw new Error(L("টাকার পরিমাণ দিন", "Enter an amount"));
  const id = "RET-" + Date.now().toString(36).toUpperCase() + "-" + randomId(5);
  await setDoc(doc(db, "returns", id), {
    customerId, customerName: customerName || "", srId: srId || null, srName: srName || "",
    amount, note: (note || "").trim(), status: "pending",
    createdBy: me(), createdByName: myName(), createdByRole: isAdmin() ? "admin" : "sr", createdAt: serverTimestamp(),
  });
  if (!isAdmin()) await notify("admin", L("নতুন পণ্য ফেরত — রিসিভের অপেক্ষায়", "New product return — awaiting receipt"), `${customerName} — ৳${amount}`, `#/customers/${customerId}`);
  audit("return.create", id, { customerId, amount });
  return id;
}

export async function receiveReturn(returnId) {
  const r = await runTransaction(db, async (tx) => {
    const rRef = doc(db, "returns", returnId);
    const rs = await tx.get(rRef);
    if (!rs.exists()) throw new Error(L("ফেরত পাওয়া যায়নি", "Return not found"));
    const rd = rs.data();
    if (rd.status !== "pending") throw new Error(L("এই ফেরত আগেই প্রসেস হয়েছে", "Already processed"));
    const cRef = doc(db, "customers", rd.customerId);
    const c = await tx.get(cRef);
    if (!c.exists()) throw new Error(L("কাস্টমার পাওয়া যায়নি", "Customer not found"));
    const cd = c.data();
    const nb = round2((cd.balance || 0) - rd.amount);
    tx.update(cRef, { balance: nb });
    tx.set(doc(collection(db, "ledger")), {
      customerId: rd.customerId, srId: rd.srId || cd.assignedSrId || null, type: "credit_note", ref: returnId,
      debit: 0, credit: rd.amount, balanceAfter: nb, note: L("পণ্য ফেরত", "Product return") + (rd.note ? " — " + rd.note : ""), by: me(), at: serverTimestamp(),
    });
    tx.update(rRef, { status: "received", balanceAfter: nb, receivedBy: me(), receivedByName: myName(), receivedAt: serverTimestamp() });
    return { ...rd, nb };
  });
  if (r.srId && r.srId !== me()) notify(r.srId, L("পণ্য ফেরত অনুমোদিত হয়েছে", "Product return approved"), `${r.customerName} — ৳${r.amount}`, `#/customers/${r.customerId}`);
  audit("return.receive", returnId, { amount: r.amount });
  return r;
}

export async function rejectReturn(returnId, reason) {
  const rs = await getDoc(doc(db, "returns", returnId));
  if (!rs.exists() || rs.data().status !== "pending") throw new Error(L("এই ফেরত আর অপেক্ষমাণ নেই", "Not pending"));
  await updateDoc(doc(db, "returns", returnId), { status: "rejected", rejectReason: reason || "", rejectedBy: me(), rejectedByName: myName(), rejectedAt: serverTimestamp() });
  if (rs.data().srId && rs.data().srId !== me()) notify(rs.data().srId, L("পণ্য ফেরত বাতিল", "Return rejected"), `${rs.data().customerName}: ${reason || ""}`, `#/customers/${rs.data().customerId}`);
  audit("return.reject", returnId, { reason });
}

export async function getReturns(customerId) {
  // শুধু customerId equality (auto index) — সাজানো client-side, তাই আলাদা composite index লাগে না
  const s = await getDocs(query(collection(db, "returns"), where("customerId", "==", customerId), limit(200)));
  return s.docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => ((b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)));
}

export async function logInvoiceShare(invoiceNo, toNumber) {
  try {
    const ref = doc(db, "invoices", invoiceNo);
    const s = await getDoc(ref);
    await updateDoc(ref, { shareCount: (s.data()?.shareCount || 0) + 1, lastSharedTo: toNumber, lastSharedAt: serverTimestamp(), lastSharedBy: me() });
  } catch (e) { console.warn(e); }
}

// ===== SR হিসাব: কোন SR কত টাকার মাল নিয়েছে, কত আদায়/জমা দিয়েছে, কত বাকি =====
// (সব পড়া — Super Admin সব দেখতে পারে, SR শুধু নিজেরটা)
export async function srAccount(srId) {
  const [invSnap, paySnap, depSnap, custSnap] = await Promise.all([
    getDocs(query(collection(db, "invoices"), where("srId", "==", srId), orderBy("createdAt", "desc"), limit(1000))),
    getDocs(query(collection(db, "payments"), where("srId", "==", srId), where("status", "==", "verified"), limit(1000))),
    getDocs(query(collection(db, "deposits"), where("srId", "==", srId), orderBy("at", "desc"), limit(1000))),
    getDocs(query(collection(db, "customers"), where("assignedSrId", "==", srId))),
  ]);
  const invoices = invSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const payments = paySnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const deposits = depSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const customers = custSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.balance || 0) - (a.balance || 0));
  const goods = round2(invoices.reduce((s, i) => s + (i.total || 0), 0));       // মাল নিয়েছে (মোট বিক্রি)
  const collected = round2(payments.reduce((s, p) => s + (p.amount || 0), 0));   // বাজার থেকে আদায়
  const deposited = round2(deposits.reduce((s, d) => s + (d.amount || 0), 0));   // কোম্পানিতে জমা
  const marketDue = round2(customers.reduce((s, c) => s + (c.balance || 0), 0)); // বাজারে বকেয়া
  // পণ্যভিত্তিক হিসাব (কোন মাল কত নিয়েছে)
  const byProduct = {};
  invoices.forEach((inv) => (inv.items || []).forEach((it) => {
    const k = it.productId || `${it.name}|${it.size || ""}`;
    byProduct[k] ??= { name: it.name, size: it.size || "", unit: it.unit || "", qty: 0, value: 0 };
    byProduct[k].qty = round2(byProduct[k].qty + Number(it.qty || 0));
    byProduct[k].value = round2(byProduct[k].value + Number(it.qty || 0) * Number(it.price || 0));
  }));
  const products = Object.values(byProduct).sort((a, b) => b.value - a.value);
  return { invoices, payments, deposits, customers, goods, collected, deposited, marketDue, products };
}

// ===== কমিশন হিসাব =====
// কমিশন বিক্রি, কালেকশন বা দুটোর উপরেই হতে পারে (basis)। "both" হলে বিক্রি + কালেকশন দুটোতেই যুক্ত হয়।
export function commissionFor(profile, sales = 0, collected = 0) {
  const rate = Number(profile?.commissionRate) || 0;
  if (!rate) return 0;
  const basis = profile?.commissionBasis || "both";
  const base = basis === "sales" ? sales : basis === "collection" ? collected : (sales + collected);
  return round2(base * rate / 100);
}
// চলতি মাসে এই SR-কে যত বেতন/পারিশ্রমিক পরিশোধ হয়েছে (forMonth = "YYYY-MM")
export async function salaryPaidForMonth(srId, monthKey) {
  const sals = await getSalaries(srId);
  return round2(sals.filter((s) => (s.forMonth || "") === monthKey).reduce((a, s) => a + (s.amount || 0), 0));
}

// ===== SR-এর বেতন / পারিশ্রমিক পরিশোধ (salaries কালেকশন — rules-এ যোগ করতে হবে) =====
export async function recordSalary({ srId, srName, amount, forMonth, method, note }) {
  amount = round2(amount);
  if (amount <= 0) throw new Error(L("টাকার পরিমাণ দিন", "Enter an amount"));
  await addDoc(collection(db, "salaries"), {
    srId, srName: srName || "", amount, forMonth: forMonth || "", method: method || "cash",
    note: note || "", by: me(), byName: myName(), at: serverTimestamp(),
  });
  notify(srId, L("বেতন/পারিশ্রমিক পরিশোধ হয়েছে", "Salary paid"), `৳${amount}${forMonth ? " · " + forMonth : ""}`, "#/profile");
  audit("salary.pay", srId, { amount, forMonth });
}
export async function getSalaries(srId) {
  const s = await getDocs(query(collection(db, "salaries"), where("srId", "==", srId), orderBy("at", "desc"), limit(100)));
  return s.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// ===== ডিভাইস / সেশন (স্বচ্ছ — ইউজার নিজে ও Super Admin দেখে; গোপন ট্র্যাকিং নয়) =====
function deviceLabel() {
  const ua = navigator.userAgent || "";
  let os = "Unknown";
  if (/Android/i.test(ua)) os = "Android"; else if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
  else if (/Windows/i.test(ua)) os = "Windows"; else if (/Macintosh|Mac OS/i.test(ua)) os = "Mac";
  else if (/Linux/i.test(ua)) os = "Linux";
  let br = "Browser";
  if (/Edg/i.test(ua)) br = "Edge"; else if (/OPR|Opera/i.test(ua)) br = "Opera";
  else if (/Chrome|CriOS/i.test(ua)) br = "Chrome"; else if (/Firefox|FxiOS/i.test(ua)) br = "Firefox";
  else if (/Safari/i.test(ua)) br = "Safari";
  return `${os} · ${br}`;
}
function sessionId() {
  let s = localStorage.getItem("be_sid");
  if (!s) { s = "dev-" + Date.now().toString(36) + "-" + randomId(8); localStorage.setItem("be_sid", s); }
  return s;
}
/** লগইনের পর ডিভাইসের একটা রেকর্ড রাখে (একই ডিভাইস = একই রেকর্ড, শুধু lastSeen আপডেট) */
export async function recordSession() {
  const u = me(); if (!u) return;
  try {
    const ref = doc(db, "users", u, "sessions", sessionId());
    const conn = navigator.connection || {};
    const net = conn.type || conn.effectiveType || "";
    const base = { ua: (navigator.userAgent || "").slice(0, 300), platform: deviceLabel(), net: String(net), label: deviceLabel(), lastSeen: serverTimestamp() };
    const snap = await getDoc(ref).catch(() => null);
    if (snap && snap.exists()) await setDoc(ref, base, { merge: true });
    else await setDoc(ref, { ...base, createdAt: serverTimestamp() }, { merge: true });
  } catch (e) { console.warn("session", e); }
}
export async function getSessions(userId) {
  const s = await getDocs(query(collection(db, "users", userId, "sessions"), orderBy("lastSeen", "desc")));
  return s.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// ===== কাস্টমার অ্যাক্সেস-কোড (Super Admin তৈরি করে, কাস্টমার রেজিস্ট্রেশনে ব্যবহার করে) =====
function genCode() {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // বিভ্রান্তিকর 0/O/1/I বাদ
  let s = ""; for (let i = 0; i < 7; i++) s += A[Math.floor(Math.random() * A.length)];
  return s;
}
export async function validateInvite(code) {
  if (!code) return null;
  const s = await getDoc(doc(db, "customer_invites", code.trim().toUpperCase()));
  if (!s.exists()) return null;
  const d = s.data();
  if (d.active === false) return null;
  return { code: code.trim().toUpperCase(), ...d };
}
export async function createCustomerInvite(customerId, note = "") {
  let code = genCode();
  await setDoc(doc(db, "customer_invites", code), { customerId, note: note || "", active: true, createdBy: me(), byName: myName(), createdAt: serverTimestamp() });
  audit("invite.create", code, { customerId });
  return code;
}
export async function getCustomerInvites() {
  const s = await getDocs(query(collection(db, "customer_invites"), orderBy("createdAt", "desc"), limit(300)));
  return s.docs.map((d) => ({ code: d.id, ...d.data() }));
}
export async function setInviteActive(code, active) {
  await updateDoc(doc(db, "customer_invites", code), { active: !!active });
}

// ===== কাস্টমার অ্যাকাউন্ট (Super Admin পাশ) =====
export async function getPendingCustomers() {
  const s = await getDocs(query(collection(db, "users"), where("role", "==", "customer"), where("status", "==", "pending")));
  return s.docs.map((d) => ({ id: d.id, ...d.data() }));
}
export async function getCustomerUsers() {
  const s = await getDocs(query(collection(db, "users"), where("role", "==", "customer")));
  return s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.name || "").localeCompare(b.name || ""));
}
/** ওনার-ডাইরেক্ট কাস্টমার (কোনো SR নেই — কাস্টমার পোর্টালের জন্য; SR-রা দেখে না) */
export async function getDirectCustomers() {
  const s = await getDocs(query(collection(db, "customers"), where("assignedSrId", "==", null)));
  return s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.shopName || "").localeCompare(b.shopName || ""));
}
/** pending কাস্টমার ইউজারকে একটি দোকানে লিংক করে active করে */
export async function approveCustomerAccount(userId, customerId, userName = "") {
  await updateDoc(doc(db, "users", userId), { status: "active", customerId, approvedBy: me(), approvedByName: myName(), approvedAt: serverTimestamp() });
  await notify(userId, L("আপনার অ্যাকাউন্ট অনুমোদিত হয়েছে 🎉", "Your account is approved 🎉"), L("এখন নিজের ইনভয়েস, বকেয়া ও অর্ডার দেখতে পারবেন।", "You can now see your invoices, dues and orders."), "#/dashboard");
  audit("customer.approve", userId, { customerId, userName });
}
export async function rejectCustomerAccount(userId, reason) {
  await updateDoc(doc(db, "users", userId), { status: "rejected", statusNote: reason || "" });
  audit("customer.reject", userId, { reason });
}

// ===== কাস্টমার পোর্টাল: নিজের দোকানের হিসাব =====
export async function myCustomerAccount(customerId) {
  const [c, invS, payS] = await Promise.all([
    getDoc(doc(db, "customers", customerId)),
    getDocs(query(collection(db, "invoices"), where("customerId", "==", customerId), orderBy("createdAt", "desc"), limit(300))),
    getDocs(query(collection(db, "payments"), where("customerId", "==", customerId), orderBy("createdAt", "desc"), limit(300))),
  ]);
  const shop = c.exists() ? { id: c.id, ...c.data() } : null;
  const invoices = invS.docs.map((d) => ({ id: d.id, ...d.data() }));
  const payments = payS.docs.map((d) => ({ id: d.id, ...d.data() }));
  return { shop, invoices, payments, balance: shop?.balance || 0 };
}
export async function myLedger(customerId) {
  const s = await getDocs(query(collection(db, "ledger"), where("customerId", "==", customerId), orderBy("at", "asc"), limit(500)));
  return s.docs.map((d) => ({ id: d.id, ...d.data() })).reverse();
}
export async function myOrders(customerId) {
  const s = await getDocs(query(collection(db, "orders"), where("customerId", "==", customerId), orderBy("createdAt", "desc"), limit(100)));
  return s.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// ===== কাস্টমার নিজে অর্ডার দেয় (SR ছাড়া — Super Admin অনুমোদন করে) =====
export async function customerPlaceOrder({ customerId, customer, items, note }) {
  if (!items || !items.length) throw new Error(L("অন্তত একটি পণ্য নিন", "Add at least one item"));
  const t = calcTotals(items, 0, 0, false, 0);
  const id = newOrderId();
  await setDoc(doc(db, "orders", id), {
    srId: null, srName: "",
    customerId, customerName: customer.shopName, customerMobile: customer.mobile || "", customerType: customer.type || "retailer", areaName: customer.areaName || "",
    items, ...t, note: (note || "").trim(), status: "pending", placedBy: "customer", overLimit: false,
    createdBy: me(), createdByName: myName(), createdByRole: "customer", createdAt: serverTimestamp(),
  });
  await notify("admin", L("কাস্টমার নতুন অর্ডার দিয়েছে", "Customer placed an order"), `${customer.shopName} — ৳${round2(t.total)}`, `#/orders/${id}`);
  audit("order.customer_place", id, { customerId, total: t.total });
  return id;
}

// ===== কাস্টমার নিজে পেমেন্ট জানায় (bKash/Nagad) — pending, Super Admin যাচাই করে =====
export async function customerReportPayment({ customerId, customerName, amount, method, ref, note }) {
  amount = round2(amount);
  if (amount <= 0) throw new Error(L("টাকার পরিমাণ দিন", "Enter amount"));
  const id = "PAY-" + Date.now().toString(36).toUpperCase() + "-" + randomId(5);
  await setDoc(doc(db, "payments", id), {
    customerId, customerName: customerName || "", srId: null, srName: "",
    amount, method: method || "bkash", ref: (ref || "").trim(), note: (note || "").trim(),
    status: "pending", receivedBy: "customer", receivedByUid: me(), receivedByName: myName(),
    createdBy: me(), createdAt: serverTimestamp(),
  });
  await notify("admin", L("কাস্টমার পেমেন্ট জানিয়েছে", "Customer reported a payment"), `${customerName} — ৳${amount} (${method})`, "#/payments");
  audit("payment.customer_report", id, { customerId, amount, method });
  return id;
}

// ===== সিস্টেম রিসেট / ডেটা মুছে ফেলা (শুধু Super Admin — PIN দিয়ে) =====
// টেস্ট ডেটা মুছে লাইভে যাওয়ার জন্য। স্বাভাবিক অবস্থায় ইনভয়েস/লেজার মোছা বন্ধ;
// শুধু Super Admin PIN দিয়ে wipeArmed চালু করলে rules সাময়িকভাবে মুছতে দেয়, শেষে আবার বন্ধ হয়।
const CTRL = () => doc(db, "system", "control");
const WIPE_COLLECTIONS = ["orders", "invoices", "public_invoices", "payments", "ledger", "deposits", "salaries", "visits", "returns", "notifications", "notices", "stock_moves", "customer_phones", "customers", "customer_invites", "audit_logs", "counters"];
const WIPE_MASTER = ["products", "areas"];

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export async function getControl() {
  const s = await getDoc(CTRL());
  return s.exists() ? s.data() : {};
}
export async function hasResetPin() {
  return !!(await getControl()).pinHash;
}
export async function setResetPin(pin) {
  if (!/^\d{4,8}$/.test(pin)) throw new Error(L("৪–৮ অঙ্কের PIN দিন", "Enter a 4–8 digit PIN"));
  const salt = randomId(16);
  const pinHash = await sha256Hex(salt + ":" + pin);
  await setDoc(CTRL(), { pinHash, pinSalt: salt, wipeArmed: false, pinSetAt: serverTimestamp(), pinSetBy: me() }, { merge: true });
  audit("system.pin_set", "control");
}
export async function verifyResetPin(pin) {
  const d = await getControl();
  if (!d.pinHash) throw new Error(L("আগে একটি রিসেট PIN সেট করুন", "Set a reset PIN first"));
  return (await sha256Hex((d.pinSalt || "") + ":" + pin)) === d.pinHash;
}

async function batchedDelete(refs) {
  for (let i = 0; i < refs.length; i += 400) {
    const b = writeBatch(db);
    refs.slice(i, i + 400).forEach((r) => b.delete(r));
    await b.commit();
  }
}
async function deleteCollection(col) {
  while (true) {
    const snap = await getDocs(query(collection(db, col), limit(400)));
    if (snap.empty) break;
    await batchedDelete(snap.docs.map((d) => d.ref));
    if (snap.size < 400) break;
  }
}

/** সব ব্যবসায়িক ডেটা মুছে ফেলে (সেটিংস, লোগো ও Super Admin রাখে)। PIN সঠিক হলেই চলে। */
export async function factoryReset({ pin, includeMaster = false, onProgress } = {}) {
  if (!me()) throw new Error(L("লগইন নেই", "Not signed in"));
  if (!(await verifyResetPin(pin))) throw new Error(L("PIN ভুল হয়েছে", "Wrong PIN"));
  await setDoc(CTRL(), { wipeArmed: true, wipeArmedAt: serverTimestamp(), wipeBy: me() }, { merge: true });
  try {
    const cols = [...WIPE_COLLECTIONS, ...(includeMaster ? WIPE_MASTER : [])];
    for (const c of cols) { onProgress && onProgress(c); await deleteCollection(c); }
    // SR ও কাস্টমার ইউজার ডক মুছি (Super Admin ডক রেখে দিই)
    onProgress && onProgress("users");
    const us = await getDocs(query(collection(db, "users"), where("role", "in", ["sr", "customer"]), limit(500)));
    await batchedDelete(us.docs.map((d) => d.ref));
  } finally {
    await setDoc(CTRL(), { wipeArmed: false, wipeFinishedAt: serverTimestamp() }, { merge: true });
  }
  audit("system.factory_reset", "all", { includeMaster }); // audit_logs মুছে গেছে — এটি নতুন শুরুর চিহ্ন
}

// JSON ব্যাকআপে Timestamp {seconds, nanoseconds} ম্যাপ হয়ে যায় — রিস্টোরের সময় আবার আসল Timestamp-এ ফেরাই
function reviveTimestamps(v) {
  if (Array.isArray(v)) return v.map(reviveTimestamps);
  if (v && typeof v === "object") {
    const s = v.seconds ?? v._seconds, n = v.nanoseconds ?? v._nanoseconds;
    const keys = Object.keys(v);
    if (typeof s === "number" && typeof n === "number" && keys.every((k) => ["seconds", "nanoseconds", "_seconds", "_nanoseconds", "type"].includes(k))) {
      try { return new Timestamp(s, n); } catch { return v; }
    }
    const out = {};
    for (const k of keys) out[k] = reviveTimestamps(v[k]);
    return out;
  }
  return v;
}

/** আগে ডাউনলোড করা JSON ব্যাকআপ থেকে ডেটা ফিরিয়ে লেখে (একই আইডিতে overwrite)। PIN সঠিক হলেই চলে। */
export async function restoreFromBackup({ pin, data, onProgress } = {}) {
  if (!me()) throw new Error(L("লগইন নেই", "Not signed in"));
  if (!(await verifyResetPin(pin))) throw new Error(L("PIN ভুল হয়েছে", "Wrong PIN"));
  if (!data || !data.collections || typeof data.collections !== "object") throw new Error(L("ব্যাকআপ ফাইল সঠিক নয়", "Invalid backup file"));
  await setDoc(CTRL(), { restoreArmed: true, restoreArmedAt: serverTimestamp(), restoreBy: me() }, { merge: true });
  let total = 0;
  try {
    for (const [col, docs] of Object.entries(data.collections)) {
      if (!Array.isArray(docs) || col === "system") continue;
      onProgress && onProgress(col, docs.length);
      for (let i = 0; i < docs.length; i += 300) {
        const b = writeBatch(db);
        docs.slice(i, i + 300).forEach((d) => {
          const { _id, ...rest } = d || {};
          if (!_id) return;
          b.set(doc(db, col, String(_id)), reviveTimestamps(rest));
        });
        await b.commit();
        total += Math.min(300, docs.length - i);
      }
    }
  } finally {
    await setDoc(CTRL(), { restoreArmed: false, restoreFinishedAt: serverTimestamp() }, { merge: true });
  }
  audit("system.restore", "all", { total });
  return total;
}

export function appBaseUrl() {
  const u = (store.settings.appUrl || "").trim().replace(/\/+$/, "");
  return u || location.origin;
}
export const publicInvoiceUrl = (token) => `${appBaseUrl()}/invoice.html?t=${token}`;
export { Timestamp };
