// UBAH NOMOR VERSI INI SETIAP KALI ANDA MEMPERBARUI KODE UNTUK MEMICU NOTIFIKASI UPDATE
const APP_VERSION = 'v1.5.13';
const ASSET_VERSION = APP_VERSION.replace(/^v/i, '');
const CACHE_NAME = `fintrack-${APP_VERSION}`;

// DAFTAR LENGKAP BERKAS INTI & PUSTAKA CDN YANG DIKUNCI KE PENYIMPANAN OFFLINE
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './badge-96.png',
  // Modul JavaScript Aplikasi (disinkronkan dengan query string ?v= di index.html)
  `./js/core-helpers.js?v=${ASSET_VERSION}`,
  `./js/exclusions.js?v=${ASSET_VERSION}`,
  `./js/state-storage.js?v=${ASSET_VERSION}`,
  `./js/dashboard.js?v=${ASSET_VERSION}`,
  `./js/transactions.js?v=${ASSET_VERSION}`,
  `./js/analysis.js?v=${ASSET_VERSION}`,
  `./js/import-export.js?v=${ASSET_VERSION}`,
  `./js/budgets.js?v=${ASSET_VERSION}`,
  `./js/trends.js?v=${ASSET_VERSION}`,
  `./js/settings-accounts.js?v=${ASSET_VERSION}`,
  `./js/reminders.js?v=${ASSET_VERSION}`,
  `./js/custom-params.js?v=${ASSET_VERSION}`,
  `./js/goals-assets.js?v=${ASSET_VERSION}`,
  `./js/backup-restore.js?v=${ASSET_VERSION}`,
  `./js/navigation-ui.js?v=${ASSET_VERSION}`,
  `./js/cloud-sync.js?v=${ASSET_VERSION}`,
  `./js/applock-fs.js?v=${ASSET_VERSION}`,
  `./js/desktop-bridge.js?v=${ASSET_VERSION}`,
  `./js/pwa-numpad.js?v=${ASSET_VERSION}`,
  `./js/manual-diagrams.js?v=${ASSET_VERSION}`,
  `./js/manual-tour.js?v=${ASSET_VERSION}`,
  `./js/manual-book.js?v=${ASSET_VERSION}`,
  `./js/changelog.js?v=${ASSET_VERSION}`,
  `./js/native-bridge.js?v=${ASSET_VERSION}`,
  `./js/app-init.js?v=${ASSET_VERSION}`,
  // Pustaka Tampilan & Desain
  'https://cdn.tailwindcss.com',
  // Mesin Grafik & Tren
  'https://cdn.jsdelivr.net/npm/chart.js@4.6.3/dist/chart.umd.min.js',
  // Mesin Impor & Ekspor Excel (dengan Styling)
  'https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js',
  // Mesin Pembuat PDF & Tabel PDF + Pratinjau PDF
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  // Ikon Aplikasi
  'https://unpkg.com/lucide@1.94.0/dist/umd/lucide.min.js'
];

// 1. TAHAP INSTALASI: Unduh semua file secara paralel dan simpan ke cache memori lokal
self.addEventListener('install', (event) => {
  // Tunggu konfirmasi pengguna melalui banner pembaruan (pesan skipWaiting) sebelum mengganti worker aktif
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        ASSETS_TO_CACHE.map(async (asset) => {
          try {
            await cache.add(new Request(asset, { mode: 'cors' }));
          } catch (err) {
            console.warn('Gagal caching offline untuk:', asset, err);
          }
        })
      );
    })
  );
});

// 2. TAHAP AKTIVASI: Bersihkan cache versi lama saat update diterapkan
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// 3. TAHAP FETCH: Network-First untuk file aplikasi lokal agar update langsung masuk saat online,
//    dan Cache-First untuk pustaka eksternal (CDN) agar hemat kuota & cepat offline
self.addEventListener('fetch', (event) => {
  const requestUrl = new URL(event.request.url);

  // Jangan cegat lalu lintas API Google Drive maupun pengecekan file sw.js sendiri
  if (
    requestUrl.origin.includes('googleapis.com') ||
    requestUrl.origin.includes('accounts.google.com') ||
    requestUrl.pathname.endsWith('/sw.js')
  ) {
    return;
  }

  const isSameOrigin = requestUrl.origin === self.location.origin;

  if (isSameOrigin && event.request.method === 'GET') {
    event.respondWith(
      fetch(event.request, { cache: 'no-cache' })
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache);
            });
          }
          return networkResponse;
        })
        .catch(() => {
          return caches.match(event.request, { ignoreSearch: true }).then((cached) => {
            if (cached) return cached;
            if (event.request.mode === 'navigate') {
              return caches.match('./index.html', { ignoreSearch: true });
            }
          });
        })
    );
    return;
  }

  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }

      return fetch(event.request).then((networkResponse) => {
        if (!networkResponse || networkResponse.status !== 200) {
          return networkResponse;
        }

        const responseToCache = networkResponse.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(event.request, responseToCache);
        });

        return networkResponse;
      }).catch(() => {
        if (event.request.mode === 'navigate') {
          return caches.match('./index.html', { ignoreSearch: true });
        }
      });
    })
  );
});

// 4. KLIK NOTIFIKASI: Fokuskan jendela FinTrack yang terbuka atau buka aplikasi
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('./index.html');
      }
    })
  );
});

// 5. TERIMA PERINTAH UPDATE DARI TOMBOL APLIKASI
self.addEventListener('message', (event) => {
  if (event.data && (event.data.action === 'skipWaiting' || event.data === 'skipWaiting')) {
    self.skipWaiting();
  }

  if (event.data && event.data.action === 'getVersion') {
    const payload = { version: APP_VERSION };
    if (event.ports && event.ports[0]) {
      event.ports[0].postMessage(payload);
    } else if (event.source) {
      event.source.postMessage(payload);
    }
  }
});
