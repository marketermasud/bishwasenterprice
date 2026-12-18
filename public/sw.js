// সার্ভিস ওয়ার্কার: অ্যাপের ফাইল ফোনে রেখে দেয় যাতে দুর্বল নেটেও দ্রুত খোলে।
// টাকা-পয়সার কোনো ডাটা এখানে ক্যাশ হয় না — সেগুলো সবসময় Firebase সার্ভার নিশ্চিত করে।
const VERSION = "be-v1.0.13";
const SHELL = [
  "/", "/index.html", "/invoice.html", "/manifest.json",
  "/css/fonts.css", "/css/app.css", "/css/invoice.css",
  "/js/app.js", "/js/firebase.js", "/js/firebase-config.js", "/js/store.js", "/js/utils.js", "/js/ui.js", "/js/data.js",
  "/js/invoice-render.js", "/js/wa-send.js", "/js/payment-modal.js", "/js/public-invoice.js",
  "/icons/icon-192.png", "/icons/icon-512.png",
  "/fonts/hind-siliguri-bengali-400-normal.woff2", "/fonts/hind-siliguri-bengali-600-normal.woff2", "/fonts/hind-siliguri-bengali-700-normal.woff2",
  "/fonts/hind-siliguri-latin-400-normal.woff2", "/fonts/hind-siliguri-latin-600-normal.woff2", "/fonts/hind-siliguri-latin-700-normal.woff2",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // শুধু নিজের ডোমেইন ও Firebase SDK ফাইল ক্যাশ; Firestore/Auth API কখনো নয়
  const isSdk = url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/");
  if (url.origin !== self.location.origin && !isSdk) return;
  if (url.pathname.startsWith("/__/")) return;
  // HTML ও JS: আগে নেটওয়ার্ক (সবসময় নতুন ভার্সন), না পেলে ক্যাশ
  const networkFirst = req.mode === "navigate" || url.pathname.endsWith(".js") || url.pathname.endsWith(".html") || url.pathname.endsWith(".css");
  if (networkFirst && !isSdk) {
    // HTTP ক্যাশ বাইপাস করে সবসময় সার্ভার থেকে নতুন ফাইল আনে (deploy-এর পর বাসি কোড আটকায়)
    e.respondWith(fetch(req, { cache: "no-store" }).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((r) => r || (req.mode === "navigate" ? caches.match("/index.html") : Response.error()))));
    return;
  }
  // ফন্ট, আইকন, লাইব্রেরি, SDK: আগে ক্যাশ
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
    return res;
  })));
});
