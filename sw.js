/*
 * sw.js — PWA Service Worker（安全側のキャッシュ戦略）
 *
 * 方針:
 * - インストール成立と「オフライン時に真っ白にしない」ためだけに置く。
 * - 同一オリジンの GET はすべてネットワーク優先。成功した crowdx/（アプリ本体）の
 *   コピーだけをオフライン用に保持し、それ以外はキャッシュしない
 *   （古い画面・古いデータを掴ませない）。
 * - HL API など他オリジンへのリクエストには一切介入しない。
 * - VERSION を上げると古いキャッシュは破棄され、新 SW が即時引き継ぐ。
 */
"use strict";

var VERSION = "hiraki-pwa-v3";
var SHELL_URL = new URL("crowdx/", self.registration.scope).href;

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches
      .open(VERSION)
      .then(function (cache) {
        // オフライン初回などで失敗してもインストール自体は止めない
        return cache.add(SHELL_URL).catch(function () {});
      })
      .then(function () {
        return self.skipWaiting();
      })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(
          keys
            .filter(function (k) {
              return k !== VERSION;
            })
            .map(function (k) {
              return caches.delete(k);
            })
        );
      })
      .then(function () {
        return self.clients.claim();
      })
  );
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }
  if (url.origin !== self.location.origin) return; // 他オリジンは素通し

  event.respondWith(
    fetch(req)
      .then(function (res) {
        // アプリ本体（crowdx/）の最新コピーだけをオフライン用に保持する
        if (res && res.ok && (url.pathname.endsWith("/crowdx/") || url.pathname.endsWith("/crowdx/index.html"))) {
          var copy = res.clone();
          caches.open(VERSION).then(function (cache) {
            cache.put(SHELL_URL, copy);
          });
        }
        return res;
      })
      .catch(function (err) {
        // ネットワーク失敗時: 画面遷移とアプリ本体だけ保持コピーで最低限表示
        if (req.mode === "navigate" || url.pathname.endsWith("/crowdx/") || url.pathname.endsWith("/crowdx/index.html")) {
          return caches.match(SHELL_URL, { ignoreSearch: true }).then(function (cached) {
            if (cached) return cached;
            throw err;
          });
        }
        throw err;
      })
  );
});
