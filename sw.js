/* معرض كولكشن — service worker
   الهدف: (1) كل ريفريش وهو أونلاين يجيب آخر نسخة من السيرفر
           (2) بعد أول فتح، البرنامج يفتح ويشتغل أوفلاين بالكامل
   الطريقة: التنقل (فتح الصفحة) network-first بفالباك من الكاش،
            والأصول (أيقونات/مانيفست) cache-first بتحديث في الخلفية. */

const CACHE = "maarad-pos-2026-12-13-c";

const CORE = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon.svg"
];

const NAV_TIMEOUT = 4000;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // كل ملف لوحده: لو واحد فشل ما نكسرش التثبيت كله
      await Promise.all(
        CORE.map((url) =>
          cache.add(new Request(url, { cache: "reload" })).catch((err) => {
            console.warn("[sw] precache failed:", url, err);
          })
        )
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

function isSameOrigin(url) {
  return url.origin === self.location.origin;
}

async function putInCache(request, response) {
  try {
    const cache = await caches.open(CACHE);
    await cache.put(request, response.clone());
  } catch (err) {
    console.warn("[sw] cache put failed", err);
  }
}

/* فتح الصفحة: نجرب الشبكة الأول (من غير كاش المتصفح) ولو اتأخرنا أو فشلنا نرجع للكاش */
async function networkFirstNavigation(request) {
  const cache = await caches.open(CACHE);
  try {
    const network = fetch(request, { cache: "no-store" });
    const timeout = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("nav timeout")), NAV_TIMEOUT)
    );
    const response = await Promise.race([network, timeout]);
    if (response && response.ok) {
      putInCache(request, response);
      putInCache("./index.html", response);
      return response;
    }
    throw new Error("bad nav response " + (response && response.status));
  } catch (err) {
    const cached =
      (await cache.match(request, { ignoreSearch: true })) ||
      (await cache.match("./index.html")) ||
      (await cache.match("./"));
    if (cached) return cached;
    return new Response(
      "<!DOCTYPE html><html lang='ar' dir='rtl'><meta charset='utf-8'><title>مفيش نت</title><body style='font-family:sans-serif;padding:40px;text-align:center'><h2>مفيش اتصال</h2><p>افتح البرنامج أول مرة وأنت متوصل بالإنترنت عشان يشتغل بعد كده أوفلاين.</p></body></html>",
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }
}

/* أصول: الكاش الأول وبعدين تحديث في الخلفية */
async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request, { ignoreSearch: true });
  const network = fetch(request)
    .then((response) => {
      if (response && response.ok) putInCache(request, response);
      return response;
    })
    .catch(() => null);
  if (cached) {
    network.catch(() => {});
    return cached;
  }
  const fresh = await network;
  if (fresh) return fresh;
  return new Response("", { status: 504, statusText: "offline" });
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (!isSameOrigin(url)) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirstNavigation(request));
    return;
  }
  event.respondWith(staleWhileRevalidate(request));
});

/* لما الصفحة تطلب تحديث فوري */
self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") self.skipWaiting();
});
