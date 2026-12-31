// v6 (16 Dec 2026): a new name drops every copy the older versions kept (their start page included).
const CACHE = "porch-shell-v6";

self.addEventListener("install", (event) => {
  // Keep the app icon for the offline page.
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(["/app-icon-180.png?v=6", "/"]))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith("porch-shell-") && key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

function cacheable(request) {
  if (request.method !== "GET") return false;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;
  if (url.pathname === "/sw.js") return false;
  if (url.pathname.startsWith("/api/")) return false;
  return true;
}

function isAsset(url) {
  return url.pathname.startsWith("/assets/") || /\.(?:js|css|woff2?|png|jpe?g|webp|gif|svg|ico|mp3|m4a|wav|webm)$/i.test(url.pathname);
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await fetch(request);
    // Only whole answers can be kept (a 206 piece of a file cannot).
    if (fresh.status === 200) await cache.put(request, fresh.clone()).catch(() => undefined);
    return fresh;
  } catch {
    const saved = await cache.match(request);
    if (saved) return saved;
    throw new Error("offline");
  }
}

// Brand sweep (8 Dec 2026): the offline page in the Porchbook brand (olive, cream, the circle of people).
// Fonts are the phone's own here: with no signal, web fonts can't load.
const OFFLINE_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#576C31"><title>Porchbook is offline</title>
<style>:root{--bg:#f7f5ee;--card:#fff;--ink:#1f2416;--quiet:#5c6452;--main:#576c31;--on:#fff;--line:#e2e5d6}@media (prefers-color-scheme:dark){:root{--bg:#121510;--card:#1b2017;--ink:#eef0e6;--quiet:#a9b09b;--main:#a3b86c;--on:#1a220e;--line:#2a3122}}
html,body{margin:0;min-height:100%;background:var(--bg);color:var(--ink);font:17px/1.5 "Source Sans 3","Segoe UI",system-ui,sans-serif}main{min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center}
img{width:76px;height:76px;border-radius:18px}h1{margin:6px 0 0;font:500 24px/1.25 Fredoka,"Source Sans 3",system-ui,sans-serif}p{margin:0;color:var(--quiet);max-width:300px}button{margin-top:8px;border:0;border-radius:999px;background:var(--main);color:var(--on);font:600 16px "Source Sans 3",system-ui,sans-serif;padding:12px 26px}</style></head>
<body><main><img src="/app-icon-180.png?v=6" alt="Porchbook"><h1>You're offline</h1><p>Porchbook needs a signal to open this page. Your saved Bible and notes still work once you're back in.</p><button onclick="location.reload()">Try again</button></main></body></html>`;

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await fetch(request);
    // 13 Dec 2026: only the start page is kept (one copy, the same for everybody on this phone).
    if (fresh.ok && new URL(request.url).pathname === "/") await cache.put("/", fresh.clone());
    return fresh;
  } catch {
    const saved = await cache.match("/");
    if (saved) return saved;
    return new Response(OFFLINE_PAGE, {
      status: 503,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
}

self.addEventListener("fetch", (event) => {
  if (!cacheable(event.request)) return;
  // 10 Dec 2026: sound and video are fetched in pieces (Range requests). Leave those to the browser:
  // answering them from here broke the prayer music in the background player.
  if (event.request.headers.has("range")) return;
  const url = new URL(event.request.url);
  if (isAsset(url) || url.pathname.startsWith("/bible/")) {
    event.respondWith(cacheFirst(event.request));
    return;
  }
  if (event.request.mode === "navigate") event.respondWith(networkFirst(event.request));
});

const ICON = new URL("/icon-192.png?v=6", self.location.origin).href;
const BADGE = new URL("/badge-icon.png?v=6", self.location.origin).href;

self.addEventListener("push", (event) => {
  let payload = { title: "Porchbook", body: "New private message", url: "/messages", call: false, tag: "", renotify: false, from: "", video: false, callOver: false };
  try {
    const data = event.data ? event.data.json() : null;
    if (data && typeof data.title === "string") payload.title = data.title.slice(0, 80);
    if (data && typeof data.body === "string") payload.body = data.body.slice(0, 140);
    if (data && typeof data.url === "string" && data.url.startsWith("/")) payload.url = data.url;
    if (data && data.call === true) payload.call = true;
    if (data && typeof data.tag === "string") payload.tag = data.tag.slice(0, 80);
    if (data && data.renotify === true) payload.renotify = true;
    if (data && typeof data.from === "string") payload.from = data.from.slice(0, 120);
    if (data && data.video === true) payload.video = true;
    if (data && data.callOver === true) payload.callOver = true;
  } catch {
    // Keep the default alert.
  }
  const options = {
    body: payload.body,
    icon: ICON,
    badge: BADGE,
    data: { url: payload.url },
    tag: payload.tag || (payload.call ? "porch-call" : "porch"),
    renotify: payload.call || payload.renotify,
    requireInteraction: payload.call,
    vibrate: payload.call ? [200, 120, 200, 120, 200] : undefined,
  };
  if (payload.call) {
    options.actions = [
      { action: "answer", title: "Answer" },
      { action: "decline", title: "Decline" },
    ];
  }
  // Porchbook is open on screen: no pop-up (the page shows it), so phones and Chrome don't see a stream of alerts.
  // R7 (18 Dec 2026): a call is passed straight to every open Porchbook, which joins the call line and
  // rings on screen within a second or two. The alert still shows when Porchbook isn't on screen (closed,
  // locked, another app in front), and always on iPhones and Macs (Safari stops alerts for a site that
  // receives them without showing them).
  // 31 Dec 2026: the call was answered or declined on another screen (or the caller stopped): the call
  // alert goes, and a quiet one takes its place only where Porchbook isn't on screen.
  if (payload.callOver) {
    options.silent = true;
    options.renotify = false;
    options.requireInteraction = false;
    delete options.vibrate;
    event.waitUntil(
      self.registration
        .getNotifications({ tag: payload.tag })
        .then((old) => old.forEach((note) => note.close()))
        .catch(() => undefined)
        .then(() => self.clients.matchAll({ type: "window", includeUncontrolled: true }))
        .then((list) => {
          const watching = list.some((client) => client.visibilityState === "visible" && client.focused);
          const appleHere = /iPhone|iPad|Macintosh/.test(self.navigator.userAgent || "") && !/Chrome|Android/.test(self.navigator.userAgent || "");
          if (watching && !appleHere) return undefined;
          return self.registration.showNotification(payload.title, options);
        })
        .catch(() => undefined),
    );
    return;
  }
  const apple = /iPhone|iPad|Macintosh/.test(self.navigator.userAgent || "") && !/Chrome|Android/.test(self.navigator.userAgent || "");
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((list) => {
        if (payload.call) for (const client of list) client.postMessage({ type: "porch-ring", from: payload.from, video: payload.video });
        const watching = list.some((client) => client.visibilityState === "visible" && client.focused);
        if (watching && (!payload.call || !apple)) return undefined;
        return self.registration.showNotification(payload.title, options);
      })
      .catch(() => self.registration.showNotification(payload.title, options)),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  if (event.action === "decline" || event.action === "later") {
    const target = event.notification.data && event.notification.data.url ? String(event.notification.data.url) : "";
    const caller = target.match(/[?&]answer=([A-Za-z0-9]+)/);
    const tell = caller
      ? fetch("/api/line-decline?caller=" + encodeURIComponent(caller[1]), { method: "POST", credentials: "include" })
      : Promise.resolve();
    event.waitUntil(
      Promise.all([tell.catch(() => undefined), fetch("/api/ring?dismiss=1", { credentials: "include" }).catch(() => undefined)]),
    );
    return;
  }
  const url = event.notification.data && event.notification.data.url ? event.notification.data.url : "/messages";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const windowClient of windows) {
      if ("navigate" in windowClient && "focus" in windowClient) {
        return windowClient.navigate(url).then(() => windowClient.focus());
      }
      if ("focus" in windowClient) return windowClient.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
