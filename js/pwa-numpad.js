// ==================== PWA Install/Update Engine, Lifecycle Sync & Mobile In-App Numpad ====================

// ==================== PWA INSTALLATION & UPDATE ENGINE ====================
const APP_VERSION = 'v1.5.13';

let deferredInstallPrompt = null;
let pwaWaitingWorker = null;
let userTriggeredUpdate = false; // Kunci pengaman: hanya reload jika user menekan tombol
let updateCountdownTimer = null;
let pendingNewVersion = null; // Menyimpan versi baru yang terdeteksi di server
let lastSwVersionCheckAt = 0;
let activeSwVersionCheckPromise = null;
let isExecutingUpdateReload = false;

function parseSemverTuple(verStr) {
  const m = String(verStr || '').match(/(\d+)\.(\d+)(?:\.(\d+))?/);
  if (!m) return null;
  return [parseInt(m[1], 10) || 0, parseInt(m[2], 10) || 0, parseInt(m[3] || '0', 10) || 0];
}

function compareSemver(a, b) {
  const pa = parseSemverTuple(a);
  const pb = parseSemverTuple(b);
  if (!pa || !pb) return String(a || '').localeCompare(String(b || ''));
  for (let i = 0; i < 3; i++) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

function isNewerVersion(candidate, baseline) {
  const pa = parseSemverTuple(candidate);
  const pb = parseSemverTuple(baseline);
  if (!pa || !pb) return false;
  return compareSemver(candidate, baseline) > 0;
}

function getEffectiveInstalledVersion() {
  const stored = localStorage.getItem('vf_installed_version') || '';
  if (!stored || isNewerVersion(APP_VERSION, stored)) {
    try { localStorage.setItem('vf_installed_version', APP_VERSION); } catch (_) {}
    return APP_VERSION;
  }
  return stored;
}

function isWithinPostUpdateReloadCooldown() {
  try {
    const raw = parseInt(sessionStorage.getItem('vf_update_reloaded_at') || '0', 10);
    return raw > 0 && (Date.now() - raw) < 15000;
  } catch (_) {
    return false;
  }
}

function getServiceWorkerVersion(worker, timeoutMs = 1200) {
  return new Promise((resolve) => {
    if (!worker || typeof worker.postMessage !== 'function') {
      resolve(null);
      return;
    }
    let settled = false;
    const finish = (ver) => {
      if (settled) return;
      settled = true;
      resolve(ver || null);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    try {
      const channel = new MessageChannel();
      channel.port1.onmessage = (evt) => {
        clearTimeout(timer);
        finish(evt?.data?.version || null);
      };
      worker.postMessage({ action: 'getVersion' }, [channel.port2]);
    } catch (_) {
      clearTimeout(timer);
      finish(null);
    }
  });
}

async function handleDetectedServiceWorkerUpdate(worker) {
  if (!worker) return;
  const installedVer = getEffectiveInstalledVersion();
  const workerVer = await getServiceWorkerVersion(worker);

  // Jika versi worker sudah sama/lebih lama dari versi aplikasi aktif, aktifkan senyap tanpa popup berulang
  if (workerVer && !isNewerVersion(workerVer, installedVer)) {
    try { worker.postMessage({ action: 'skipWaiting' }); } catch (_) {}
    dismissUpdateBanner();
    return;
  }

  // Jika workerVer tidak terbaca atau sedang dalam jeda pasca-reload update, verifikasi versi server terlebih dahulu
  if (!workerVer || isWithinPostUpdateReloadCooldown()) {
    const serverVer = await fetchAppVersionFromSW({ silentBanner: true });
    if (!serverVer || !isNewerVersion(serverVer, installedVer)) {
      try { worker.postMessage({ action: 'skipWaiting' }); } catch (_) {}
      dismissUpdateBanner();
      return;
    }
  }

  pwaWaitingWorker = worker;
  if (workerVer && isNewerVersion(workerVer, installedVer)) {
    pendingNewVersion = workerVer;
  }
  showUpdateBanner();
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
});

function triggerPwaInstall() {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    deferredInstallPrompt.userChoice.then(() => {
      deferredInstallPrompt = null;
    });
  }
}

function safeSwUpdate(reg) {
  if (!reg || typeof reg.update !== 'function') return Promise.resolve();
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve();
  try {
    return Promise.resolve(reg.update()).catch(() => {});
  } catch (_) {
    return Promise.resolve();
  }
}

const isRunningNativeAndroid = () => (typeof NativeBridge !== 'undefined' && typeof NativeBridge.isAndroidNative === 'function' && NativeBridge.isAndroidNative());
const isRunningTauriDesktop = () => (typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.isTauriDesktopRuntime === 'function' && DesktopBridge.isTauriDesktopRuntime());

if ('serviceWorker' in navigator && !isRunningNativeAndroid() && !isRunningTauriDesktop()) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((registration) => {
      fetchAppVersionFromSW();

      // Jika ada update yang sudah siap/menunggu, verifikasi versinya sebelum menampilkan banner
      if (registration.waiting) {
        handleDetectedServiceWorkerUpdate(registration.waiting);
      }

      setInterval(() => {
        safeSwUpdate(registration);
      }, 30 * 60 * 1000);

      registration.addEventListener('updatefound', () => {
        const installingWorker = registration.installing;
        if (!installingWorker) return;

        installingWorker.addEventListener('statechange', () => {
          // Service Worker baru selesai diunduh, verifikasi versinya & tampilkan banner jika memang lebih baru
          if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
            handleDetectedServiceWorkerUpdate(installingWorker);
          }
        });
      });
    }).catch((err) => {
      console.warn('PWA registration failed:', err);
    });

    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // PENGAMAN: HANYA reload halaman jika pengguna SUDAH menekan tombol update & belum sedang reload
      if (!refreshing && userTriggeredUpdate && !isExecutingUpdateReload) {
        refreshing = true;
        const cleanUrl = window.location.origin + window.location.pathname;
        window.location.replace(cleanUrl + '?updated=' + Date.now() + '#app');
      }
    });
  });
}

function showUpdateBanner() {
  const banner = document.getElementById('pwa-update-banner');
  if (banner) banner.classList.remove('hidden');
}

function dismissUpdateBanner() {
  // Pengguna memilih BATAL / NANTI: Sembunyikan banner
  const banner = document.getElementById('pwa-update-banner');
  if (banner) banner.classList.add('hidden');
  // JANGAN ubah vf_installed_version. Versi aplikasi tetap pada versi lama!
}

function applyAppUpdate() {
  // Pengguna resmi menyetujui pembaruan
  userTriggeredUpdate = true;
  dismissUpdateBanner();

  const successModal = document.getElementById('pwa-update-success-modal');
  if (successModal) {
    successModal.classList.remove('hidden');
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  let secondsLeft = 3;
  const countdownEl = document.getElementById('update-countdown-text');
  if (countdownEl) countdownEl.textContent = `(${secondsLeft}s)`;

  if (updateCountdownTimer) clearInterval(updateCountdownTimer);
  updateCountdownTimer = setInterval(() => {
    secondsLeft--;
    if (countdownEl) countdownEl.textContent = `(${secondsLeft}s)`;
    if (secondsLeft <= 0) {
      clearInterval(updateCountdownTimer);
      updateCountdownTimer = null;
      executeReloadForUpdate();
    }
  }, 1000);
}

async function executeReloadForUpdate() {
  if (isExecutingUpdateReload) return;
  isExecutingUpdateReload = true;
  if (updateCountdownTimer) {
    clearInterval(updateCountdownTimer);
    updateCountdownTimer = null;
  }
  userTriggeredUpdate = true;
  localStorage.setItem('vf_just_updated', 'true');
  try { sessionStorage.setItem('vf_update_reloaded_at', String(Date.now())); } catch (_) {}

  // SAHKAN VERSI BARU HANYA KETIKA TOMBOL INI DIJALANKAN
  if (pendingNewVersion) {
    localStorage.setItem('vf_installed_version', pendingNewVersion);
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        // Jika worker baru masih installing (sering terjadi di PC saat langsung klik Muat Ulang Sekarang),
        // tunggu sebentar agar instalasi cache selesai sebelum skipWaiting & reload
        const installing = reg.installing;
        if (installing && installing.state === 'installing') {
          await new Promise((resolve) => {
            const done = () => resolve();
            const timer = setTimeout(done, 2500);
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' || installing.state === 'activated' || installing.state === 'redundant') {
                clearTimeout(timer);
                done();
              }
            });
          });
        }

        const waiting = reg.waiting || pwaWaitingWorker;
        if (waiting) {
          const controllerChanged = new Promise((resolve) => {
            const timer = setTimeout(resolve, 1500);
            navigator.serviceWorker.addEventListener('controllerchange', () => {
              clearTimeout(timer);
              resolve();
            }, { once: true });
          });
          waiting.postMessage({ action: 'skipWaiting' });
          await controllerChanged;
        }
      } else if (pwaWaitingWorker) {
        pwaWaitingWorker.postMessage({ action: 'skipWaiting' });
      }
    }
  } catch (err) {
    console.warn('Gagal kirim skipWaiting:', err);
  }

  const cleanUrl = window.location.origin + window.location.pathname;
  window.location.replace(cleanUrl + '?updated=' + Date.now() + '#app');
}

function checkPostUpdateNotice() {
  if (localStorage.getItem('vf_just_updated') === 'true') {
    localStorage.removeItem('vf_just_updated');

    const toast = document.getElementById('toast-update-success');
    const toastText = document.getElementById('toast-update-text');
    const currentVer = getEffectiveInstalledVersion() || 'terbaru';

    if (toast && toastText) {
      toastText.textContent = `🎉 FinTrack berhasil diperbarui ke ${currentVer}!`;
      toast.classList.remove('hidden');

      setTimeout(() => {
        toast.classList.add('opacity-0');
        setTimeout(() => {
          toast.classList.add('hidden');
          toast.classList.remove('opacity-0');
        }, 500);
      }, 4000);
    }
  }
}

let lastBackPressedTime = 0;

async function fetchAppVersionFromSW(options = {}) {
  const silentBanner = Boolean(options && options.silentBanner);

  // 1. Tampilkan versi yang SAH terpasang saat ini (otomatis selaras jika kode aktif sudah lebih baru)
  const installedVer = getEffectiveInstalledVersion();
  setText('app-installed-version', installedVer);
  setText('android-version-label', installedVer);

  // Di APK Android Native tidak memakai sw.js web; pembaruan APK dicek via GitHub Releases
  if (isRunningNativeAndroid()) {
    try {
      if (typeof NativeBridge !== 'undefined' && typeof NativeBridge.resolveInstalledAndroidVersion === 'function') {
        const nativeVer = await NativeBridge.resolveInstalledAndroidVersion();
        if (nativeVer) {
          setText('app-installed-version', nativeVer);
          setText('android-version-label', nativeVer);
          return nativeVer;
        }
      }
    } catch (_) {}
    return installedVer;
  }

  // Di Windows Desktop (Tauri) tidak memakai sw.js web; pembaruan installer (.exe/.msi) dicek via GitHub Releases
  if (isRunningTauriDesktop()) {
    try {
      if (typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.getDesktopInfo === 'function') {
        const dInfo = await DesktopBridge.getDesktopInfo();
        const dVer = dInfo?.version ? `v${String(dInfo.version).replace(/^v/i, '')}` : '';
        if (dVer) {
          setText('app-installed-version', dVer);
          setText('desktop-version-label', dVer);
          return dVer;
        }
      }
    } catch (_) {}
    return installedVer;
  }

  if (activeSwVersionCheckPromise) {
    return activeSwVersionCheckPromise;
  }

  // 2. Cek apakah ada file sw.js dengan versi yang benar-benar lebih baru di server
  activeSwVersionCheckPromise = (async () => {
    try {
      const response = await fetch('./sw.js?nocache=' + Date.now(), {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate' }
      });

      if (response.ok) {
        const contentType = String(response.headers?.get('content-type') || '').toLowerCase();
        if (contentType.includes('text/html')) {
          return null;
        }
        const content = await response.text();
        if (/^\s*<!doctype|^\s*<html/i.test(content)) {
          return null;
        }
        const matchVar = content.match(/(?:CACHE_NAME|VERSION|APP_VERSION|CACHE_VERSION|CACHE_KEY)\s*=\s*['"`](.*?)['"`]/i);
        const rawString = matchVar ? matchVar[1] : content;
        const verMatch = rawString.match(/v?\d+\.\d+(?:\.\d+)?/i);

        if (verMatch) {
          let serverVersion = verMatch[0];
          if (!serverVersion.toLowerCase().startsWith('v')) {
            serverVersion = 'v' + serverVersion;
          }

          if (isNewerVersion(serverVersion, installedVer)) {
            pendingNewVersion = serverVersion;
            if (!silentBanner) {
              showUpdateBanner();
            }
          } else {
            pendingNewVersion = null;
            dismissUpdateBanner();
          }
          return serverVersion;
        }
      }
    } catch (err) {
      console.warn('Gagal cek pembaruan sw.js:', err);
    } finally {
      activeSwVersionCheckPromise = null;
    }
    return null;
  })();

  return activeSwVersionCheckPromise;
}
	
function showExitConfirmModal() {
  const el = document.getElementById('exit-confirm-modal');
  if (el) {
    el.classList.remove('hidden');
    if (typeof syncBackgroundScrollLock === 'function') syncBackgroundScrollLock();
    lucide.createIcons();
  }
}

function closeExitConfirmModal() {
  const el = document.getElementById('exit-confirm-modal');
  if (el) {
    el.classList.add('hidden');
    if (typeof syncBackgroundScrollLock === 'function') syncBackgroundScrollLock();
  }
}

async function confirmExitApp() {
  // 1. Eksekusi upload instan jika masih ada data yang tertunda sebelum aplikasi ditutup
  await flushPendingCloudPush();

  isExitingApplication = true;
  closeExitConfirmModal();

  const capAppPlugin = (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins)
    ? window.Capacitor.Plugins.App
    : null;
  if (capAppPlugin && typeof capAppPlugin.exitApp === 'function') {
    capAppPlugin.exitApp();
    return;
  }

  if (window.navigator && window.navigator.app && window.navigator.app.exitApp) {
    window.navigator.app.exitApp();
    return;
  }

  window.close();
  setTimeout(() => {
    history.go(-2);
  }, 100);
}

function isDesktopTrayPopupWindow() {
  try {
    return Boolean(
      typeof DesktopBridge !== 'undefined'
      && typeof DesktopBridge.getTrayPopupMode === 'function'
      && DesktopBridge.getTrayPopupMode()
    );
  } catch (_) {
    return false;
  }
}

// Pemicu saat aplikasi diminimalkan / layar dimatikan / tab dibuka kembali (HP & PC)
document.addEventListener('visibilitychange', async () => {
  if (isDesktopTrayPopupWindow()) return;
  if (document.visibilityState === 'hidden') {
    // Saat aplikasi ditinggalkan/ditutup ke latar belakang: langsung unggah jika ada pending
    flushPendingCloudPush();
  } else if (document.visibilityState === 'visible') {
    // Saat aplikasi dibuka kembali: jika sinkronisasi wajib hari ini belum selesai, jalankan gerbang terlebih dahulu
    const needsDailyGate = (typeof isCloudSyncConfiguredForDailyGate === 'function'
      && isCloudSyncConfiguredForDailyGate()
      && typeof isTodayDailySyncDone === 'function'
      && !isTodayDailySyncDone()
      && typeof ensureDailySyncBeforeReady === 'function');
    if (needsDailyGate) {
      ensureDailySyncBeforeReady({ reason: 'visibility' });
      return;
    }
    if (navigator.onLine) {
      if (typeof handleAppReturnCloudSync === 'function') {
        try { await handleAppReturnCloudSync('visibility'); } catch (_) {}
      } else if (typeof isCloudAuthSessionActive === 'function' ? isCloudAuthSessionActive() : isGdriveSessionActive()) {
        try { await autoPullFromCloud(); } catch (_) {}
      }
      if (!isRunningNativeAndroid() && !isRunningTauriDesktop()) {
        const nowMs = Date.now();
        if (nowMs - lastSwVersionCheckAt > 60 * 1000) {
          lastSwVersionCheckAt = nowMs;
          fetchAppVersionFromSW().then((ver) => {
            if (ver && 'serviceWorker' in navigator) {
              navigator.serviceWorker.getRegistration().then((reg) => {
                return safeSwUpdate(reg);
              }).catch(() => {});
            }
          }).catch(() => {});
        }
      }
    }
    if (typeof checkDueRecurringNotifications === 'function'
      && (typeof isDailySyncBlockedForNotifications !== 'function' || !isDailySyncBlockedForNotifications())) {
      checkDueRecurringNotifications();
    }
  }
});

// Pemicu saat jendela browser ditutup (PC/HP) atau tab dibekukan
window.addEventListener('pagehide', () => {
  if (isDesktopTrayPopupWindow()) return;
  if (typeof flushPendingSnapshotWrite === 'function') flushPendingSnapshotWrite();
  flushPendingCloudPush();
});

window.addEventListener('beforeunload', () => {
  if (isDesktopTrayPopupWindow()) return;
  if (typeof flushPendingSnapshotWrite === 'function') flushPendingSnapshotWrite();
  flushPendingCloudPush();
});

document.addEventListener('freeze', () => {
  if (isDesktopTrayPopupWindow()) return;
  flushPendingCloudPush();
});

// Pengecekan rutin otomatis setiap 10 menit saat aplikasi sedang aktif menyala
setInterval(() => {
  if (isDesktopTrayPopupWindow()) return;
  const sessionOk = typeof isCloudAuthSessionActive === 'function' ? isCloudAuthSessionActive() : isGdriveSessionActive();
  if (navigator.onLine && sessionOk) {
    autoPullFromCloud();
  }
}, 10 * 60 * 1000);
	
	// ==================== MESIN GLOBAL IN-APP NUMPAD (TERINTEGRASI BACK & KURSOR) ====================
let activeNumpadTarget = null;
let isNumpadHistoryPushed = false;

function isMobileDevice() {
  try {
    if (typeof isTauriDesktopRuntime === 'function' && isTauriDesktopRuntime()) return false;
    if (typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.isTauriDesktopRuntime === 'function' && DesktopBridge.isTauriDesktopRuntime()) return false;
    if (typeof document !== 'undefined' && document.documentElement && document.documentElement.classList.contains('ft-desktop-tauri')) return false;
  } catch (_) {}
  return window.innerWidth < 768;
}

function setupMobileMoneyInput(el, label = 'Nominal Uang') {
  if (!el) return;
  if (isMobileDevice()) {
    el.setAttribute('readonly', 'true');
    el.setAttribute('inputmode', 'none');
  } else {
    el.removeAttribute('readonly');
    el.setAttribute('inputmode', 'numeric');
  }
  el.onpointerdown = null;
  el.onclick = () => {
    if (isMobileDevice()) openInAppNumpad(el, label);
  };
}

function setupMoneyInputsForNumpad() {
  const moneyInputs = [
    { id: 'tx-amount', label: 'Nominal Transaksi' },
    { id: 'tx-admin-fee', label: 'Biaya Admin Transfer' },
    { id: 'budget-amount', label: 'Batas Limit Anggaran' },
    { id: 'acc-balance', label: 'Saldo Awal Rekening' },
    { id: 'filter-amount-val', label: 'Filter Nominal' },
    { id: 'goal-target-amount', label: 'Target Tabungan' },
    { id: 'goal-current-amount', label: 'Saldo Terkumpul Awal' },
    { id: 'goal-action-amount', label: 'Nominal Setor / Tarik' },
    { id: 'inv-initial-value', label: 'Modal / Nilai Beli Aset' },
    { id: 'inv-current-value', label: 'Nilai Aset Saat Ini' },
    { id: 'tpl-amount', label: 'Nominal Template' },
    { id: 'tpl-admin-fee', label: 'Biaya Admin Template' },
    { id: 'rec-amount', label: 'Nominal Tagihan (Rp)' },
    { id: 'reconcile-actual-balance', label: 'Saldo Aktual Rekening' }
  ];

  moneyInputs.forEach(item => {
    const el = document.getElementById(item.id);
    if (el) setupMobileMoneyInput(el, item.label);
  });
}

function openInAppNumpad(targetEl, label) {
  if (!isMobileDevice() || !targetEl) return;

  const numpad = document.getElementById('global-inapp-numpad');
  const wasSameOpen = activeNumpadTarget === targetEl && numpad && !numpad.classList.contains('hidden');
  activeNumpadTarget = targetEl;
  const labelEl = document.getElementById('numpad-target-label');
  if (labelEl) labelEl.textContent = label || 'Nominal Uang';

  if (numpad && numpad.classList.contains('hidden')) {
    numpad.classList.remove('hidden');
    lucide.createIcons();

    // Dorong state riwayat agar Back HP menutup numpad terlebih dahulu
    if (!isNumpadHistoryPushed) {
      history.pushState({ numpadOpen: true }, '', window.location.hash);
      isNumpadHistoryPushed = true;
    }
  }

  // Bersihkan nilai acuan / default 0 jika pertama kali disentuh
  if (activeNumpadTarget.dataset && activeNumpadTarget.dataset.isRef === 'true') {
    activeNumpadTarget.placeholder = activeNumpadTarget.value || '0';
    activeNumpadTarget.value = '';
    activeNumpadTarget.classList.remove('text-slate-400', 'italic');
    activeNumpadTarget.classList.add('text-slate-900', 'font-bold');
    activeNumpadTarget.dataset.isRef = 'false';
  } else if (activeNumpadTarget.value === '0') {
    activeNumpadTarget.value = '';
  }

  // Highlight visual input aktif
  document.querySelectorAll('.numpad-active-ring').forEach(i => i.classList.remove('numpad-active-ring', 'ring-2', 'ring-emerald-500'));
  activeNumpadTarget.classList.add('numpad-active-ring', 'ring-2', 'ring-emerald-500');

  // Shrink active modal viewport to stay above the in-app numpad BEFORE scrolling the field into view
  syncViewportKeyboardInset();

  // Posisikan kursor di akhir angka
  if (!wasSameOpen) {
    const len = activeNumpadTarget.value.length;
    try { activeNumpadTarget.setSelectionRange(len, len); } catch (_) {}

    const targetToScroll = activeNumpadTarget;
    requestAnimationFrame(() => {
      syncViewportKeyboardInset();
      setTimeout(() => {
        if (activeNumpadTarget === targetToScroll && targetToScroll) {
          ensureElementVisibleInModal(targetToScroll, 'center');
        }
      }, 80);
    });
  }
}

let ftKeyboardInsetTimers = [];

function getActiveNumpadHeight() {
  if (!isMobileDevice()) return 0;
  const numpad = document.getElementById('global-inapp-numpad');
  if (!numpad || numpad.classList.contains('hidden')) return 0;
  const rect = numpad.getBoundingClientRect();
  return Math.max(0, Math.round(rect.height || numpad.offsetHeight || 0));
}

function getSoftKeyboardOverlayInset() {
  if (!isMobileDevice() || !window.visualViewport) return 0;
  const vv = window.visualViewport;
  // On adjustResize WebViews, innerHeight shrinks alongside vv.height -> diff ~0 (no double counting).
  // On overlay-keyboard browsers, innerHeight stays full while vv.height shrinks -> diff = keyboard height.
  const diff = Math.round(window.innerHeight - vv.height - vv.offsetTop);
  return diff > 60 ? diff : 0;
}

let ftBaselineViewportHeight = 0;
let ftLastViewportWidth = 0;

function isAnySoftInputFocused() {
  const active = document.activeElement;
  if (!active || !isMobileDevice()) return false;
  const tag = String(active.tagName || '').toUpperCase();
  if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') return false;
  if (tag === 'INPUT') {
    const t = String(active.type || 'text').toLowerCase();
    if (['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color', 'hidden'].includes(t)) return false;
  }
  if (active.readOnly || active.disabled || active.getAttribute('inputmode') === 'none') return false;
  return true;
}

function isAnySoftInputFocusedInModal() {
  if (!isAnySoftInputFocused()) return false;
  const active = document.activeElement;
  return Boolean(active && active.closest && active.closest('[id$="-modal"]:not(.hidden)'));
}

let ftKeyboardFocusoutTimer = null;

function findModalScrollParent(el) {
  if (!el) return null;
  const modal = el.closest && el.closest('[id$="-modal"]:not(.hidden)');
  if (!modal) return null;
  let cur = el.parentElement;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    if (cur === modal) break;
    const cs = typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
      ? window.getComputedStyle(cur)
      : null;
    const ovY = cs ? (cs.overflowY || cs.overflow || '') : '';
    const isScrollableStyle = /(auto|scroll)/.test(ovY);
    if (isScrollableStyle && cur.scrollHeight > cur.clientHeight + 2) {
      return cur;
    }
    if (cur.classList && (cur.classList.contains('overflow-y-auto') || cur.classList.contains('overflow-auto'))) {
      if (cur.scrollHeight > cur.clientHeight + 2) return cur;
    }
    cur = cur.parentElement;
  }
  return el.closest && el.closest('[id$="-modal"] .overflow-y-auto, [id$="-modal"] .overflow-auto');
}

function syncViewportKeyboardInset() {
  const root = document.documentElement;
  if (!root) return;
  if (!isMobileDevice()) {
    root.style.setProperty('--ft-overlay-top', '0px');
    root.style.setProperty('--ft-overlay-bottom', '0px');
    root.classList.remove('ft-kb-open');
    return;
  }

  const numpadH = getActiveNumpadHeight();
  const kbInset = getSoftKeyboardOverlayInset();
  const curW = Math.round(window.innerWidth || 0);
  const vv = window.visualViewport;
  const vvTop = vv ? Math.max(0, Math.round(vv.offsetTop || 0)) : 0;
  const vvH = vv ? Math.round(vv.height) : window.innerHeight;
  const winH = Math.round(window.innerHeight || vvH);

  // Reset baseline on orientation change / width change
  if (!ftLastViewportWidth || Math.abs(curW - ftLastViewportWidth) > 80) {
    ftLastViewportWidth = curW;
    ftBaselineViewportHeight = Math.max(winH, vvH);
  } else if (!isAnySoftInputFocused() && numpadH === 0 && window.__ftNativeImeOpen !== true) {
    ftBaselineViewportHeight = Math.max(ftBaselineViewportHeight, winH, vvH);
  } else if (Math.max(winH, vvH) > ftBaselineViewportHeight) {
    ftBaselineViewportHeight = Math.max(winH, vvH);
  }

  const shrunkFromBaseline = ftBaselineViewportHeight > 0 && (ftBaselineViewportHeight - Math.min(winH, vvH)) > 110;
  const nativeImeFlag = window.__ftNativeImeOpen === true;
  const overlayBottom = Math.max(numpadH, kbInset);
  const nativeKbLikelyOpen = nativeImeFlag || kbInset > 60 || (isAnySoftInputFocused() && shrunkFromBaseline);
  const shouldShiftUp = overlayBottom > 0 || nativeKbLikelyOpen;
  const overlayTop = shouldShiftUp ? vvTop : 0;

  root.style.setProperty('--ft-overlay-top', overlayTop + 'px');
  root.style.setProperty('--ft-overlay-bottom', overlayBottom + 'px');
  root.style.setProperty('--ft-vvh', Math.max(240, vvH) + 'px');
  root.classList.toggle('ft-kb-open', shouldShiftUp);

  if (typeof repositionAllOpenTxDropdowns === 'function') {
    repositionAllOpenTxDropdowns();
  }
  if (typeof repositionAllOpenSearchableSelectDropdowns === 'function') {
    repositionAllOpenSearchableSelectDropdowns();
  }
}

function scheduleViewportKeyboardSync(scrollTarget = null) {
  ftKeyboardInsetTimers.forEach(t => clearTimeout(t));
  ftKeyboardInsetTimers = [];
  if (ftKeyboardFocusoutTimer) {
    clearTimeout(ftKeyboardFocusoutTimer);
    ftKeyboardFocusoutTimer = null;
  }
  syncViewportKeyboardInset();
  [50, 140, 260, 420, 620].forEach(delay => {
    const t = setTimeout(() => {
      syncViewportKeyboardInset();
      if (scrollTarget && document.activeElement === scrollTarget) {
        if (typeof isTxComboDropdownOpenForInput === 'function' && isTxComboDropdownOpenForInput(scrollTarget)) {
          repositionAllOpenTxDropdowns();
        } else {
          ensureElementVisibleInModal(scrollTarget, 'center');
        }
      }
    }, delay);
    ftKeyboardInsetTimers.push(t);
  });
}

function ensureElementVisibleInModal(el, blockMode = 'center') {
  if (!el || typeof el.getBoundingClientRect !== 'function') return;
  const scrollParent = findModalScrollParent(el);
  if (!scrollParent) {
    if (typeof el.scrollIntoView === 'function') {
      try { el.scrollIntoView({ behavior: 'smooth', block: blockMode }); } catch (_) {}
    }
    return;
  }

  const spRect = scrollParent.getBoundingClientRect();
  const vv = typeof window !== 'undefined' ? window.visualViewport : null;
  const vvTop = vv ? Math.max(0, vv.offsetTop || 0) : 0;
  const vvBottom = vv ? ((vv.offsetTop || 0) + vv.height) : (typeof window !== 'undefined' ? window.innerHeight : 800);
  const numpadH = typeof getActiveNumpadHeight === 'function' ? getActiveNumpadHeight() : 0;
  const safeVvBottom = numpadH > 0 ? Math.min(vvBottom, (typeof window !== 'undefined' ? window.innerHeight : vvBottom) - numpadH) : vvBottom;

  const visibleTop = Math.max(spRect.top, vvTop);
  const visibleBottom = Math.min(spRect.bottom, safeVvBottom);
  const visibleH = Math.max(80, visibleBottom - visibleTop);

  const focusRect = el.getBoundingClientRect();
  let topTarget = focusRect.top;
  const prevEl = el.previousElementSibling;
  if (prevEl && prevEl.tagName === 'LABEL') {
    const lr = prevEl.getBoundingClientRect();
    if (lr.height > 0 && lr.height < 40 && (focusRect.top - lr.top) < 60) {
      topTarget = lr.top;
    }
  } else if (el.parentElement) {
    const parentLabel = el.parentElement.querySelector(':scope > label');
    if (parentLabel && parentLabel !== el) {
      const lr = parentLabel.getBoundingClientRect();
      if (lr.height > 0 && lr.height < 40 && (focusRect.top - lr.top) < 60) {
        topTarget = Math.min(topTarget, lr.top);
      }
    }
  }

  const isTextarea = String(el.tagName || '').toUpperCase() === 'TEXTAREA';
  const topPad = 14;
  const bottomPad = isTextarea ? 32 : 24;

  if (topTarget < visibleTop + topPad) {
    scrollParent.scrollTop -= (visibleTop + topPad - topTarget);
  } else if (focusRect.bottom > visibleBottom - bottomPad) {
    const minScrollNeeded = focusRect.bottom - (visibleBottom - bottomPad);
    const totalFocusH = focusRect.bottom - topTarget;
    let desiredScroll = minScrollNeeded;
    if (blockMode === 'center' && totalFocusH + topPad + bottomPad < visibleH) {
      const idealTop = visibleTop + Math.max(topPad, (visibleH - totalFocusH) * 0.42);
      const centerScroll = topTarget - idealTop;
      desiredScroll = Math.max(minScrollNeeded, centerScroll);
    }
    scrollParent.scrollTop += desiredScroll;
  }
}

if (typeof window !== 'undefined') {
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      syncViewportKeyboardInset();
      if (activeNumpadTarget && isMobileDevice()) {
        ensureElementVisibleInModal(activeNumpadTarget, 'center');
      } else if (document.activeElement && isAnySoftInputFocusedInModal()) {
        if (typeof isTxComboDropdownOpenForInput === 'function' && isTxComboDropdownOpenForInput(document.activeElement)) {
          if (typeof repositionAllOpenTxDropdowns === 'function') repositionAllOpenTxDropdowns();
        } else {
          ensureElementVisibleInModal(document.activeElement, 'center');
        }
      }
    });
    window.visualViewport.addEventListener('scroll', () => {
      syncViewportKeyboardInset();
      if (document.activeElement && isAnySoftInputFocusedInModal()) {
        if (typeof isTxComboDropdownOpenForInput === 'function' && isTxComboDropdownOpenForInput(document.activeElement)) {
          if (typeof repositionAllOpenTxDropdowns === 'function') repositionAllOpenTxDropdowns();
        } else {
          ensureElementVisibleInModal(document.activeElement, 'center');
        }
      }
    });
  }
  window.addEventListener('resize', syncViewportKeyboardInset);
  document.addEventListener('focusin', (e) => {
    const tgt = e.target;
    if (!tgt || !isMobileDevice()) return;
    if (ftKeyboardFocusoutTimer) {
      clearTimeout(ftKeyboardFocusoutTimer);
      ftKeyboardFocusoutTimer = null;
    }
    if (tgt.closest && tgt.closest('[id$="-modal"]:not(.hidden)')) {
      scheduleViewportKeyboardSync(tgt);
    } else if (isAnySoftInputFocused()) {
      scheduleViewportKeyboardSync(null);
    }
  });
  document.addEventListener('focusout', () => {
    if (ftKeyboardFocusoutTimer) clearTimeout(ftKeyboardFocusoutTimer);
    ftKeyboardFocusoutTimer = setTimeout(() => {
      ftKeyboardFocusoutTimer = null;
      syncViewportKeyboardInset();
    }, 180);
  });
}

function focusCategoryAfterTxAmountNumpad() {
  const txModal = document.getElementById('transaction-modal');
  if (!txModal || txModal.classList.contains('hidden')) return;
  if (typeof shouldAutoAdvanceNewTx === 'function' && !shouldAutoAdvanceNewTx()) return;
  const txType = document.querySelector('input[name="tx-type"]:checked')?.value || 'expense';
  const isSplit = Boolean(document.getElementById('tx-is-split-chk')?.checked);
  if (txType === 'transfer' || isSplit) return;

  const catWrap = document.getElementById('tx-cat-subcat-wrap');
  const catSearch = document.getElementById('tx-category-search');
  if (catSearch && (!catWrap || !catWrap.classList.contains('hidden'))) {
    setTimeout(() => {
      try {
        catSearch.focus();
        if (typeof openTxCatSubcatDropdown === 'function') {
          openTxCatSubcatDropdown('category');
        }
        if (typeof repositionAllOpenTxDropdowns === 'function') {
          setTimeout(repositionAllOpenTxDropdowns, 140);
          setTimeout(repositionAllOpenTxDropdowns, 300);
        }
      } catch (_) {}
    }, 45);
  }
}

function closeInAppNumpad(triggerHistoryBack = true, moveNextFocus = false) {
  numpadZeroPointerCancel();
  const numpad = document.getElementById('global-inapp-numpad');
  if (numpad) numpad.classList.add('hidden');
  syncViewportKeyboardInset();

  // Jika ditutup lewat tombol (Centang/X/Klik luar), sinkronkan riwayat browser
  if (triggerHistoryBack && isNumpadHistoryPushed) {
    isNumpadHistoryPushed = false;
    if (history.state && history.state.numpadOpen) {
      suppressNextPopstate = true;
      history.back();
    }
  } else {
    isNumpadHistoryPushed = false;
  }

  const finishedTarget = activeNumpadTarget;
  if (activeNumpadTarget) {
    activeNumpadTarget.classList.remove('numpad-active-ring', 'ring-2', 'ring-emerald-500');

    // Kembalikan nilai default jika kosong
    if (!activeNumpadTarget.value || !activeNumpadTarget.value.trim()) {
      if (activeNumpadTarget.id === 'budget-amount' && typeof handleBudgetAmountBlur === 'function') {
        handleBudgetAmountBlur(activeNumpadTarget);
      } else if (activeNumpadTarget.id === 'acc-balance' && typeof handleBalanceBlur === 'function') {
        handleBalanceBlur(activeNumpadTarget);
      } else if (activeNumpadTarget.id === 'tx-admin-fee') {
        activeNumpadTarget.value = '0';
      }
    }

    if (activeNumpadTarget.id === 'filter-amount-val' && typeof renderTransactions === 'function') {
      renderTransactions();
    }

    activeNumpadTarget = null;
  }

  if (moveNextFocus && finishedTarget && finishedTarget.id === 'tx-amount') {
    focusCategoryAfterTxAmountNumpad();
  }
}

// Fungsi Menggeser Kursor ke Kiri atau Kanan untuk Edit Posisi Tertentu
function numpadMoveCursor(direction) {
  if (!activeNumpadTarget) return;
  const val = activeNumpadTarget.value;
  let pos = activeNumpadTarget.selectionStart ?? val.length;

  if (direction === 'left') {
    pos = Math.max(0, pos - 1);
    // Lompat jika melewati titik pemisah ribuan
    if (pos > 0 && val[pos - 1] === '.') {
      pos = Math.max(0, pos - 1);
    }
  } else if (direction === 'right') {
    pos = Math.min(val.length, pos + 1);
    // Lompat jika melewati titik pemisah ribuan
    if (pos < val.length && val[pos] === '.') {
      pos = Math.min(val.length, pos + 1);
    }
  }
  activeNumpadTarget.setSelectionRange(pos, pos);
}

// Input Angka pada Posisi Kursor Aktif
function numpadInputDigit(digitStr) {
  if (!activeNumpadTarget) return;

  const val = activeNumpadTarget.value;
  const start = activeNumpadTarget.selectionStart ?? val.length;
  const end = activeNumpadTarget.selectionEnd ?? val.length;

  const textBefore = val.slice(0, start).replace(/\D/g, '');
  const textAfter = val.slice(end).replace(/\D/g, '');

  // Jangan izinkan awalan 00 atau 000 saat kolom masih kosong
  if (!textBefore && !textAfter && (digitStr === '0' || digitStr === '00' || digitStr === '000')) {
    return;
  }

  const newRawDigits = textBefore + digitStr + textAfter;
  if (newRawDigits.length > 14) return;

  const formatted = formatNumberWithDots(newRawDigits);
  activeNumpadTarget.value = formatted;

  // Hitung posisi kursor yang presisi setelah penambahan titik ribuan
  const targetDigitIndex = textBefore.length + digitStr.length;
  let newCursorPos = formatted.length;
  let digitCount = 0;
  for (let i = 0; i < formatted.length; i++) {
    if (/\d/.test(formatted[i])) digitCount++;
    if (digitCount === targetDigitIndex) {
      newCursorPos = i + 1;
      break;
    }
  }

  activeNumpadTarget.setSelectionRange(newCursorPos, newCursorPos);
  activeNumpadTarget.dispatchEvent(new Event('input', { bubbles: true }));
}

// Dukungan Long-Press pada tombol 00 / 000:
// Ketuk biasa = tambah nol tanpa tutup; Tekan & tahan (~350ms) = tambah nol & lanjut ke Kategori (khusus Catat Transaksi Baru)
let numpadZeroHoldTimer = null;
let numpadZeroLongPressed = false;
let numpadZeroSuppressClickUntil = 0;

function numpadZeroPointerDown(digitStr, event) {
  numpadZeroPointerCancel();
  if (event && event.button && event.button !== 0) return;
  numpadZeroLongPressed = false;
  numpadZeroHoldTimer = setTimeout(() => {
    numpadZeroHoldTimer = null;
    numpadZeroLongPressed = true;
    numpadZeroSuppressClickUntil = Date.now() + 450;
    numpadInputDigit(digitStr);
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(25);
      }
    } catch (_) {}
    const shouldMove = typeof shouldAutoAdvanceNewTx === 'function' ? shouldAutoAdvanceNewTx() : true;
    closeInAppNumpad(true, shouldMove);
  }, 350);
}

function numpadZeroPointerUp(digitStr, event) {
  if (numpadZeroHoldTimer) {
    clearTimeout(numpadZeroHoldTimer);
    numpadZeroHoldTimer = null;
  }
}

function numpadZeroPointerCancel() {
  if (numpadZeroHoldTimer) {
    clearTimeout(numpadZeroHoldTimer);
    numpadZeroHoldTimer = null;
  }
}

function numpadZeroClick(digitStr) {
  if (numpadZeroLongPressed || Date.now() < numpadZeroSuppressClickUntil) {
    numpadZeroLongPressed = false;
    return;
  }
  numpadInputDigit(digitStr);
}

// Hapus Angka pada Posisi Kursor Aktif
function numpadBackspace() {
  if (!activeNumpadTarget) return;

  const val = activeNumpadTarget.value;
  let start = activeNumpadTarget.selectionStart ?? val.length;
  let end = activeNumpadTarget.selectionEnd ?? val.length;

  if (start === 0 && end === 0) return;

  let textBefore, textAfter, targetDigitIndex;

  if (start !== end) {
    textBefore = val.slice(0, start).replace(/\D/g, '');
    textAfter = val.slice(end).replace(/\D/g, '');
    targetDigitIndex = textBefore.length;
  } else {
    if (val[start - 1] === '.') start--;
    textBefore = val.slice(0, Math.max(0, start - 1)).replace(/\D/g, '');
    textAfter = val.slice(end).replace(/\D/g, '');
    targetDigitIndex = textBefore.length;
  }

  const newRawDigits = textBefore + textAfter;
  const formatted = newRawDigits ? formatNumberWithDots(newRawDigits) : '';
  activeNumpadTarget.value = formatted;

  let newCursorPos = 0;
  let digitCount = 0;
  for (let i = 0; i < formatted.length; i++) {
    if (/\d/.test(formatted[i])) digitCount++;
    if (digitCount === targetDigitIndex) {
      newCursorPos = i + 1;
      break;
    }
  }

  activeNumpadTarget.setSelectionRange(newCursorPos, newCursorPos);
  activeNumpadTarget.dispatchEvent(new Event('input', { bubbles: true }));
}

function numpadClear() {
  if (!activeNumpadTarget) return;
  activeNumpadTarget.value = '';
  activeNumpadTarget.setSelectionRange(0, 0);
  activeNumpadTarget.dispatchEvent(new Event('input', { bubbles: true }));
}

// Tutup numpad otomatis jika user mengklik area luar
document.addEventListener('pointerdown', (e) => {
  const numpad = document.getElementById('global-inapp-numpad');
  if (!numpad || numpad.classList.contains('hidden')) return;

  if (!numpad.contains(e.target) && activeNumpadTarget && !activeNumpadTarget.contains(e.target)) {
    closeInAppNumpad();
  }
});
	
	function formatNumberWithDots(val) {
  if (!val && val !== 0) return '';
  const clean = String(val).replace(/\D/g, '');
  if (!clean) return '';
  return clean.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function parseDotsNumber(val) {
  if (!val) return 0;
  const clean = String(val).replace(/\./g, '').trim();
  return parseFloat(clean) || 0;
}

	function getElapsedMonthsCount(year) {
  const today = new Date();
  const currentFullYear = today.getFullYear();
  const currentMonthNum = today.getMonth() + 1; // 1 s.d. 12
  const targetYearNum = parseInt(year);

  if (targetYearNum < currentFullYear) return 12;
  if (targetYearNum > currentFullYear) return 0;
  return currentMonthNum;
}

function formatTxAmountInput(el) {
  const cursor = el.selectionStart;
  const oldLen = el.value.length;
  const clean = el.value.replace(/\D/g, '');
  el.value = clean ? formatNumberWithDots(clean) : '';
  const newLen = el.value.length;
  const diff = newLen - oldLen;
  el.setSelectionRange(cursor + diff, cursor + diff);
}
	
	function handleBalanceFocus(el) {
  if (el.value === '0') {
    el.value = '';
  } else {
    setTimeout(() => el.select(), 50);
  }
}

	function setBudgetAmountField(amount, isReference = false, rawRefVal = 0) {
  const input = document.getElementById('budget-amount');
  const badge = document.getElementById('budget-amount-ref-badge');
  const hint = document.getElementById('budget-amount-hint');
  if (!input) return;

  if (isReference && amount > 0) {
    input.value = formatNumberWithDots(amount);
    input.placeholder = formatNumberWithDots(amount);
    input.dataset.isRef = "true";
    input.dataset.rawRef = String(amount);
    // Tampilan teks dibuat samar (blur/abu-abu pudar) sebagai acuan referensi
    input.classList.add('text-slate-400', 'italic');
    input.classList.remove('text-slate-900');
    if (badge) badge.classList.remove('hidden');
    if (hint) hint.classList.remove('hidden');
  } else {
    input.value = amount > 0 ? formatNumberWithDots(amount) : '';
    input.placeholder = '0';
    input.dataset.isRef = "false";
    input.dataset.rawRef = String(rawRefVal || 0);
    // Tampilan teks normal tegas (bold hitam)
    input.classList.remove('text-slate-400', 'italic');
    input.classList.add('text-slate-900', 'font-bold');
    if (badge) badge.classList.add('hidden');
    if (hint) hint.classList.add('hidden');
  }
}

function handleBudgetAmountFocus(el) {
  if (el.dataset.isRef === "true") {
    // Saat diklik, nilai acuan dialihkan ke placeholder latar belakang dan nilai input dikosongkan agar user langsung mengetik
    el.placeholder = el.value || '0';
    el.value = '';
    el.classList.remove('text-slate-400', 'italic');
    el.classList.add('text-slate-900', 'font-bold');
  } else {
    setTimeout(() => el.select(), 50);
  }
}

function handleBudgetAmountBlur(el) {
  // Jika user keluar dari field dan tidak mengetikkan apapun, kembalikan nilai acuan rata-rata
  if (!el.value || el.value.trim() === '') {
    if (el.dataset.rawRef && el.dataset.rawRef !== '0') {
      el.value = formatNumberWithDots(el.dataset.rawRef);
      el.dataset.isRef = "true";
      el.classList.add('text-slate-400', 'italic');
      el.classList.remove('text-slate-900');
      const badge = document.getElementById('budget-amount-ref-badge');
      if (badge) badge.classList.remove('hidden');
      const hint = document.getElementById('budget-amount-hint');
      if (hint) hint.classList.remove('hidden');
    } else {
      el.value = '0';
      el.dataset.isRef = "false";
    }
  }
}

function handleBudgetAmountInput(el) {
  // Saat user mulai mengetik nominal baru, matikan status referensi
  el.dataset.isRef = "false";
  el.classList.remove('text-slate-400', 'italic');
  el.classList.add('text-slate-900', 'font-bold');
  const badge = document.getElementById('budget-amount-ref-badge');
  if (badge) badge.classList.add('hidden');
  const hint = document.getElementById('budget-amount-hint');
  if (hint) hint.classList.add('hidden');
  formatTxAmountInput(el);
}

function handleBalanceBlur(el) {
  if (!el.value || el.value.trim() === '') {
    el.value = '0';
  }
}
	
