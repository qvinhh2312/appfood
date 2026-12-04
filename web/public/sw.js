// Chỉ làm một việc: mất mạng lúc mở trang thì hiện lời báo thay vì lỗi của trình duyệt.
// Không giữ lại dữ liệu quán hay câu trả lời của máy chủ: số liệu cũ dễ bị tưởng là mới.
const CACHE = "ngo-ngon-offline-v1";
const PAGE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(PAGE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(() => caches.match(PAGE)));
});
