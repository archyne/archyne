/**
 * Archyne's service worker: the app keeps working with no network.
 *
 * Not bundled: `vite.config.ts` copies this file to `dist/sw.js` and fills in
 * the two placeholders below — the build's version and the files to fetch at
 * install. Only a production build on https registers it (`register.ts`).
 *
 * Three rules, each for a reason:
 *
 *   - **The page is network-first.** A deploy must reach people on their next
 *     reload, not on the reload after; the cached copy answers only when the
 *     network does not, or takes longer than `PAGE_TIMEOUT_MS`.
 *   - **Everything else in scope is cache-first.** The build's file names
 *     carry a content hash, so a cached copy can never be stale: a changed
 *     file is a different name. What was not fetched at install (the icon
 *     packs, the local model's runtime) is kept the first time it is used, and
 *     works offline from then on.
 *   - **Nothing outside the app's own scope is touched.** Icon links, model
 *     weights and local model servers go to the network exactly as they would
 *     without a worker, under the page's CSP.
 *
 * No `skipWaiting()`: a tab still running the previous build keeps the worker
 * — and the cache — that build's lazy chunks are in. The new one takes over
 * once those tabs are closed, and clears the old cache then.
 */

const VERSION = "__ARCHYNE_SW_VERSION__";
/** Paths relative to the scope; replaced at build time. */
const PRECACHE = /* __ARCHYNE_PRECACHE__ */ [];
const CACHE = `archyne-${VERSION}`;
const PAGE_TIMEOUT_MS = 4000;

/**
 * `ignoreVary`, because a server that answers `Vary: Origin` — `vite preview`
 * does, and so does most CORS middleware a self-hosted copy sits behind —
 * otherwise makes every module script miss: the browser requests those with
 * an `Origin` header the install's requests did not carry, so the cached copy
 * "varies" and the app cannot start offline. The page loads, the scripts do
 * not. Safe here: each URL in scope is one file whatever the request.
 */
const MATCH = { ignoreVary: true };

const scope = new URL(self.registration.scope);
const pageKey = scope.href;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((p) => new URL(p, scope).href))),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("archyne-") && k !== CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  if (url.pathname.endsWith("/sw.js")) return;

  if (request.mode === "navigate") {
    event.respondWith(page(request, url));
  } else {
    event.respondWith(asset(request));
  }
});

/** Whether a navigation is to the app itself, rather than to another page in scope. */
function isApp(url) {
  return url.pathname === scope.pathname || url.pathname === `${scope.pathname}index.html`;
}

async function page(request, url) {
  const cache = await caches.open(CACHE);
  try {
    const response = await withTimeout(fetch(request), PAGE_TIMEOUT_MS);
    // Kept under one key whatever the query (`?embed=1`, a legacy `?code=`):
    // they are all the same page.
    if (response.ok && isApp(url)) await cache.put(pageKey, response.clone());
    return response;
  } catch {
    const cached = isApp(url)
      ? await cache.match(pageKey, MATCH)
      : await cache.match(request, MATCH);
    return cached ?? Response.error();
  }
}

async function asset(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request, { ...MATCH, ignoreSearch: true });
  if (cached) return cached;
  const response = await fetch(request);
  // 200 only: a partial (206) or opaque answer cannot stand in for the file.
  if (response.status === 200 && response.type === "basic") {
    await cache.put(request, response.clone());
  }
  return response;
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}
