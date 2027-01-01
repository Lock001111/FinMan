// ==================== FinTrack Windows Desktop Bridge (Tauri v2) ====================
// Jembatan runtime aman untuk aplikasi Windows Desktop berbasis Tauri v2:
// System Tray, Single Instance, Autostart, Minimize to Tray, Native Windows Toast,
// OAuth Popup Allowlist, serta Auto-Updater GitHub Releases tahan-banting (Schannel + UAC).

(function (global) {
  'use strict';

  const DESKTOP_REPO_KEY = 'vf_desktop_github_repo';
  const ANDROID_REPO_FALLBACK_KEY = 'vf_android_github_repo';
  const AUTO_CHECK_DESKTOP_KEY = 'vf_desktop_auto_check_update';

  let desktopListenersInitialized = false;
  let lastDesktopCheckAt = 0;
  let cachedDesktopRelease = null;
  let lastInstallerPath = '';
  let activeTrayMode = '';
  let latestTrayDailySyncState = { status: 'idle', attempt: 0, maxAttempts: 5, countdownSec: 0 };
  let lastUpdateState = {
    status: 'idle', // idle | checking | available | up_to_date | no_asset | downloading | launching | done | error
    progressPct: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    message: '',
    error: '',
    filePath: ''
  };
  const progressSubscribers = new Set();

  function isTauriDesktopRuntime() {
    try {
      if (typeof window === 'undefined') return false;
      return Boolean(
        window.__TAURI_INTERNALS__ ||
        (window.__TAURI__ && (window.__TAURI__.core || window.__TAURI__.invoke))
      );
    } catch (_) {
      return false;
    }
  }

  function getTauriInvoke() {
    if (!isTauriDesktopRuntime()) return null;
    try {
      if (window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === 'function') {
        return window.__TAURI__.core.invoke.bind(window.__TAURI__.core);
      }
      if (window.__TAURI__ && typeof window.__TAURI__.invoke === 'function') {
        return window.__TAURI__.invoke.bind(window.__TAURI__);
      }
      if (window.__TAURI_INTERNALS__ && typeof window.__TAURI_INTERNALS__.invoke === 'function') {
        return window.__TAURI_INTERNALS__.invoke.bind(window.__TAURI_INTERNALS__);
      }
    } catch (_) {}
    return null;
  }

  function getTauriListen() {
    if (!isTauriDesktopRuntime()) return null;
    try {
      if (window.__TAURI__ && window.__TAURI__.event && typeof window.__TAURI__.event.listen === 'function') {
        return window.__TAURI__.event.listen.bind(window.__TAURI__.event);
      }
    } catch (_) {}
    return null;
  }

  async function invokeDesktop(cmd, args) {
    const invoke = getTauriInvoke();
    if (!invoke) {
      throw new Error('Perintah desktop hanya tersedia pada aplikasi Windows FinTrack (Tauri).');
    }
    return await invoke(cmd, args || {});
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return '0 B';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  function parseSemver(verStr) {
    const m = String(verStr || '').trim().match(/(\d+)\.(\d+)(?:\.(\d+))?/);
    if (!m) return null;
    return [parseInt(m[1], 10) || 0, parseInt(m[2], 10) || 0, parseInt(m[3] || '0', 10) || 0];
  }

  function compareDesktopSemver(a, b) {
    if (typeof compareSemver === 'function') return compareSemver(a, b);
    const pa = parseSemver(a);
    const pb = parseSemver(b);
    if (!pa || !pb) return String(a || '').localeCompare(String(b || ''));
    for (let i = 0; i < 3; i++) {
      if (pa[i] > pb[i]) return 1;
      if (pa[i] < pb[i]) return -1;
    }
    return 0;
  }

  function getInstalledVersionFallback() {
    const raw = (typeof APP_VERSION !== 'undefined' && APP_VERSION)
      ? String(APP_VERSION).trim()
      : ((typeof ChangelogEngine !== 'undefined' && typeof ChangelogEngine.getLatestVersion === 'function')
        ? String(ChangelogEngine.getLatestVersion()).trim()
        : 'v1.5.13');
    return raw.startsWith('v') ? raw : `v${raw}`;
  }

  function normalizeRepoSlug(slug) {
    let clean = String(slug || '')
      .trim()
      .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
      .replace(/\.git$/i, '')
      .replace(/^\/+|\/+$/g, '');
    const parts = clean.split('/').filter(Boolean);
    if (parts.length >= 2) clean = `${parts[0]}/${parts[1]}`;
    return clean;
  }

  function getDesktopRepoSlug() {
    try {
      const own = (localStorage.getItem(DESKTOP_REPO_KEY) || '').trim();
      if (own) return own;
      return (localStorage.getItem(ANDROID_REPO_FALLBACK_KEY) || '').trim();
    } catch (_) {
      return '';
    }
  }

  function setDesktopRepoSlug(slug) {
    const clean = normalizeRepoSlug(slug);
    try {
      if (clean) localStorage.setItem(DESKTOP_REPO_KEY, clean);
      else localStorage.removeItem(DESKTOP_REPO_KEY);
    } catch (_) {}
    renderDesktopSettingsUI();
    return clean;
  }

  function isAutoDesktopUpdateCheckEnabled() {
    try {
      return localStorage.getItem(AUTO_CHECK_DESKTOP_KEY) !== 'false';
    } catch (_) {
      return true;
    }
  }

  function setAutoDesktopUpdateCheckEnabled(enabled) {
    try {
      localStorage.setItem(AUTO_CHECK_DESKTOP_KEY, enabled ? 'true' : 'false');
    } catch (_) {}
    renderDesktopSettingsUI();
    return Boolean(enabled);
  }

  // ==================== EXPORTED CORE TAURI API ====================
  async function getDesktopInfo() {
    if (!isTauriDesktopRuntime()) {
      return {
        isTauri: false,
        os: 'web',
        arch: 'web',
        version: getInstalledVersionFallback().replace(/^v/, ''),
        appName: 'FinTrack',
        identifier: 'com.fintrack.finance',
        autostartEnabled: false,
        minimizeToTray: false,
        startedHidden: false
      };
    }
    try {
      return await invokeDesktop('get_desktop_info');
    } catch (_) {
      return {
        isTauri: true,
        os: 'windows',
        arch: 'unknown',
        version: getInstalledVersionFallback().replace(/^v/, ''),
        appName: 'FinTrack',
        identifier: 'com.fintrack.finance',
        autostartEnabled: false,
        minimizeToTray: true,
        startedHidden: false
      };
    }
  }

  async function getAutostartEnabled() {
    if (!isTauriDesktopRuntime()) return false;
    try {
      return Boolean(await invokeDesktop('get_autostart_enabled'));
    } catch (_) {
      return false;
    }
  }

  async function setAutostartEnabled(enabled) {
    if (!isTauriDesktopRuntime()) return false;
    return Boolean(await invokeDesktop('set_autostart_enabled', { enabled: Boolean(enabled) }));
  }

  async function getMinimizeToTray() {
    if (!isTauriDesktopRuntime()) return false;
    try {
      return Boolean(await invokeDesktop('get_minimize_to_tray'));
    } catch (_) {
      return true;
    }
  }

  async function setMinimizeToTray(enabled) {
    if (!isTauriDesktopRuntime()) return false;
    return Boolean(await invokeDesktop('set_minimize_to_tray', { enabled: Boolean(enabled) }));
  }

  function getTrayPopupMode() {
    try {
      if (typeof window === 'undefined' || !window.location || !window.location.search) return '';
      const params = new URLSearchParams(window.location.search);
      const mode = String(params.get('tray-mode') || '').trim().toLowerCase();
      return ['standby', 'quick-add', 'balances', 'bills'].includes(mode) ? mode : '';
    } catch (_) {
      return '';
    }
  }

  function getActiveTrayMode() {
    return activeTrayMode || getTrayPopupMode();
  }

  async function syncWindowTheme(isDark) {
    if (!isTauriDesktopRuntime()) return false;
    try {
      return Boolean(await invokeDesktop('set_window_theme', { dark: Boolean(isDark) }));
    } catch (_) {
      return false;
    }
  }

  async function openTrayPopup(kind) {
    if (!isTauriDesktopRuntime()) return false;
    try {
      await invokeDesktop('open_tray_popup', { kind: String(kind || '') });
      return true;
    } catch (err) {
      console.warn('Gagal membuka jendela pop-up tray:', err);
      return false;
    }
  }

  async function closeCurrentWindow() {
    if (!isTauriDesktopRuntime()) return false;
    try {
      await invokeDesktop('close_current_window');
      if (getTrayPopupMode()) {
        showTrayView('standby');
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  let lastSelfNotifyDataMs = 0;

  async function notifyDataChanged() {
    if (!isTauriDesktopRuntime()) return false;
    try {
      if (!getTrayPopupMode()) {
        lastSelfNotifyDataMs = Date.now();
      }
      await invokeDesktop('notify_main_data_changed');
      return true;
    } catch (_) {
      return false;
    }
  }

  async function showMainWindow(tab) {
    if (!isTauriDesktopRuntime()) return false;
    try {
      await invokeDesktop('show_main_window', { tab: tab ? String(tab) : null });
      return true;
    } catch (_) {
      return false;
    }
  }

  async function sendDesktopNotification(title, body) {
    if (!isTauriDesktopRuntime()) return false;
    try {
      return Boolean(await invokeDesktop('send_desktop_notification', {
        title: String(title || 'FinTrack'),
        body: String(body || '')
      }));
    } catch (err) {
      console.warn('Gagal menampilkan Windows Toast:', err);
      return false;
    }
  }

  const DESKTOP_SYNC_FAIL_COUNT_KEY = 'vf_desktop_sync_fail_count';
  const DESKTOP_SYNC_LAST_NOTIF_DAY_KEY = 'vf_desktop_sync_last_notif_day';
  const DESKTOP_SYNC_LAST_AUTH_DAY_KEY = 'vf_desktop_sync_last_auth_notif_day';

  function getDesktopTodayDateStr() {
    if (typeof getLocalDateStr === 'function') return getLocalDateStr();
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function clearDesktopCloudSyncFailureStreak() {
    try {
      localStorage.setItem(DESKTOP_SYNC_FAIL_COUNT_KEY, '0');
    } catch (_) {}
  }

  async function notifyDesktopCloudSyncIssueIfNeeded(kind = 'auth', detailText = '') {
    if (!isTauriDesktopRuntime()) return false;
    if (getTrayPopupMode()) return false;
    try {
      if (localStorage.getItem('vf_gdrive_manual_logout') === 'true') return false;
      const hasEverConfigured = Boolean(
        (localStorage.getItem('vf_gdrive_owner_email') || '').trim() ||
        (localStorage.getItem('vf_gdrive_client_id') || '').trim()
      );
      if (!hasEverConfigured) return false;

      const todayStr = getDesktopTodayDateStr();
      const isAuthIssue = kind === 'auth';

      if (isAuthIssue) {
        if (localStorage.getItem(DESKTOP_SYNC_LAST_AUTH_DAY_KEY) === todayStr) return false;
        localStorage.setItem(DESKTOP_SYNC_LAST_AUTH_DAY_KEY, todayStr);
        const label = detailText ? ` (${detailText})` : '';
        return await sendDesktopNotification(
          'FinTrack: Login Google Drive Diperlukan',
          `Sesi Google Drive terputus${label}. Buka FinTrack untuk login ulang agar sinkronisasi kembali berjalan.`
        );
      }

      const prevCount = Math.max(0, parseInt(localStorage.getItem(DESKTOP_SYNC_FAIL_COUNT_KEY) || '0', 10) || 0);
      const nextCount = prevCount + 1;
      localStorage.setItem(DESKTOP_SYNC_FAIL_COUNT_KEY, String(nextCount));
      if (nextCount < 3) return false;
      if (localStorage.getItem(DESKTOP_SYNC_LAST_NOTIF_DAY_KEY) === todayStr) return false;
      localStorage.setItem(DESKTOP_SYNC_LAST_NOTIF_DAY_KEY, todayStr);
      return await sendDesktopNotification(
        'FinTrack: Sinkronisasi Cloud Tertunda',
        'Sinkronisasi Google Drive gagal beberapa kali berturut-turut. Buka FinTrack untuk memeriksa koneksi atau konflik data.'
      );
    } catch (_) {
      return false;
    }
  }

  async function testDesktopNotification() {
    if (!isTauriDesktopRuntime()) {
      if (typeof showAppToast === 'function') {
        showAppToast('Khusus Windows Desktop', 'Tes Windows Toast hanya berjalan pada aplikasi desktop FinTrack.', { tone: 'amber', duration: 3500 });
      }
      return false;
    }
    try {
      await invokeDesktop('send_desktop_notification', {
        title: 'FinTrack Windows',
        body: 'Notifikasi Toast native Windows aktif dan berjalan normal.'
      });
      if (typeof showAppToast === 'function') {
        showAppToast('Notifikasi Terkirim', 'Cek banner/Action Center Windows Anda.', { tone: 'emerald', duration: 3500 });
      }
      return true;
    } catch (err) {
      const msg = String(err?.message || err || 'Gagal mengirim notifikasi Windows.');
      if (typeof showAppAlert === 'function') {
        showAppAlert(msg, 'Gagal Tes Notifikasi');
      }
      return false;
    }
  }

  async function openDesktopExternalUrl(url) {
    const clean = String(url || '').trim();
    if (!clean) return false;
    if (isTauriDesktopRuntime()) {
      try {
        await invokeDesktop('open_external_url', { url: clean });
        return true;
      } catch (err) {
        console.warn('Gagal membuka URL via opener Tauri:', err);
      }
    }
    try {
      window.open(clean, '_blank', 'noopener,noreferrer');
      return true;
    } catch (_) {
      return false;
    }
  }

  async function openDesktopInstallerFolder(filePath) {
    if (!isTauriDesktopRuntime()) return { ok: false, error: 'Hanya tersedia di aplikasi Windows Desktop.' };
    const target = String(filePath || lastInstallerPath || '').trim();
    try {
      const openedPath = await invokeDesktop('open_installer_folder', { filePath: target || null });
      return { ok: true, filePath: String(openedPath || target) };
    } catch (err) {
      return { ok: false, error: String(err?.message || err || 'Gagal membuka folder installer.') };
    }
  }

  async function restartDesktopAsAdmin() {
    if (!isTauriDesktopRuntime()) {
      return { ok: false, error: 'Fitur Mulai Ulang sebagai Admin hanya tersedia pada aplikasi Windows Desktop.' };
    }
    try {
      await invokeDesktop('restart_desktop_as_admin');
      return { ok: true };
    } catch (err) {
      return { ok: false, error: String(err?.message || err || 'Elevasi Administrator (UAC) dibatalkan atau gagal.') };
    }
  }

  function notifyProgressSubscribers(payload) {
    progressSubscribers.forEach(fn => {
      try { fn(payload); } catch (_) {}
    });
  }

  function subscribeDesktopUpdateProgress(callback) {
    if (typeof callback !== 'function') return () => {};
    progressSubscribers.add(callback);
    return () => {
      progressSubscribers.delete(callback);
    };
  }

  function updateLocalProgressState(next) {
    lastUpdateState = { ...lastUpdateState, ...next };
    if (next && next.filePath) {
      lastInstallerPath = String(next.filePath);
    }
    notifyProgressSubscribers(lastUpdateState);
    renderDesktopUpdateModalUI();
    renderDesktopStatusLine();
  }

  async function checkDesktopGithubRelease(repoInput, options = {}) {
    const repo = normalizeRepoSlug(repoInput || getDesktopRepoSlug());
    const silent = Boolean(options && options.silent);
    const fromTray = Boolean(options && options.fromTray);
    const bypassCooldown = Boolean(options && options.bypassCooldown);

    if (!isTauriDesktopRuntime()) {
      const profile = typeof getFinTrackRuntimeProfile === 'function'
        ? getFinTrackRuntimeProfile()
        : { label: 'perangkat ini' };
      const msg = `Pembaruan installer Windows (.exe/.msi) dinonaktifkan karena Anda membuka dari ${profile.label}.`;
      updateLocalProgressState({ status: 'idle', message: msg, error: '' });
      if (!silent && typeof showAppAlert === 'function') {
        showAppAlert(msg, 'Khusus Windows Desktop');
      }
      return null;
    }

    if (!repo || !repo.includes('/')) {
      const errMsg = 'Isi nama repositori GitHub dengan format owner/nama-repo terlebih dahulu.';
      updateLocalProgressState({ status: 'error', message: '', error: errMsg });
      if (fromTray && isTauriDesktopRuntime()) {
        sendDesktopNotification('Cek Update FinTrack', errMsg);
      } else if (!silent && typeof showAppAlert === 'function') {
        showAppAlert(errMsg, 'Repositori Belum Diisi');
      }
      return null;
    }

    const now = Date.now();
    if (silent && !bypassCooldown && lastDesktopCheckAt > 0 && now - lastDesktopCheckAt < 5 * 60 * 1000) {
      return cachedDesktopRelease;
    }
    lastDesktopCheckAt = now;

    updateLocalProgressState({
      status: 'checking',
      progressPct: 0,
      message: `Memeriksa rilis terbaru di ${repo}...`,
      error: ''
    });

    try {
      let info;
      if (isTauriDesktopRuntime()) {
        info = await invokeDesktop('check_github_release', { repo });
      } else {
        const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=10`, {
          headers: { Accept: 'application/vnd.github+json' }
        });
        if (!res.ok) throw new Error(`HTTP ${res.status} dari GitHub API`);
        const list = await res.json();
        const chosen = Array.isArray(list) ? list.find(r => r && !r.draft && r.tag_name) : null;
        if (!chosen) throw new Error('Belum ada GitHub Release publik pada repositori ini.');
        const assets = Array.isArray(chosen.assets) ? chosen.assets : [];
        const exeAsset = assets.find(a => /\.exe$/i.test(a?.name || ''));
        const msiAsset = assets.find(a => /\.msi$/i.test(a?.name || ''));
        const picked = exeAsset || msiAsset || null;
        info = {
          repo,
          tagName: String(chosen.tag_name || ''),
          version: String(chosen.tag_name || '').replace(/^v/i, ''),
          releaseName: String(chosen.name || chosen.tag_name || ''),
          body: String(chosen.body || ''),
          htmlUrl: String(chosen.html_url || ''),
          publishedAt: String(chosen.published_at || ''),
          prerelease: Boolean(chosen.prerelease),
          asset: picked ? {
            name: String(picked.name || ''),
            downloadUrl: String(picked.browser_download_url || ''),
            size: Number(picked.size) || 0,
            kind: /\.msi$/i.test(picked.name || '') ? 'msi' : 'nsis',
            sha256: (() => {
              const raw = String(picked.digest || '').trim().replace(/^sha256:/i, '');
              return /^[a-f0-9]{64}$/i.test(raw) ? raw.toLowerCase() : null;
            })()
          } : null
        };
      }

      const desktopInfo = await getDesktopInfo();
      const installedVer = `v${String(desktopInfo.version || '').replace(/^v/i, '') || getInstalledVersionFallback().replace(/^v/i, '')}`;
      const isNewer = compareDesktopSemver(info.tagName || info.version, installedVer) > 0;
      cachedDesktopRelease = { ...info, installedVer, isNewer };
      if (typeof ChangelogEngine !== 'undefined' && typeof ChangelogEngine.upsertGithubReleaseCache === 'function') {
        ChangelogEngine.upsertGithubReleaseCache([info]);
      }

      if (isNewer) {
        if (info.asset) {
          updateLocalProgressState({
            status: 'available',
            message: `Tersedia versi baru ${info.tagName} (${formatBytes(info.asset.size)}). Terpasang: ${installedVer}.`,
            error: ''
          });
          if (fromTray && isTauriDesktopRuntime()) {
            savePendingDesktopUpdate(cachedDesktopRelease, lastUpdateState);
            const opened = await openTrayPopup('update');
            if (!opened) {
              sendDesktopNotification(
                `FinTrack ${info.tagName} Tersedia`,
                `Pembaruan Windows Desktop siap dipasang (versi Anda: ${installedVer}).`
              );
            }
          } else if (silent && isTauriDesktopRuntime()) {
            sendDesktopNotification(
              `FinTrack ${info.tagName} Tersedia`,
              `Pembaruan Windows Desktop siap dipasang (versi Anda: ${installedVer}).`
            );
          } else if (!silent) {
            openDesktopUpdateModal();
          }
        } else {
          updateLocalProgressState({
            status: 'no_asset',
            message: `Versi ${info.tagName} ditemukan, namun aset installer (.exe/.msi) belum tersedia di rilis ini.`,
            error: ''
          });
          if (fromTray && isTauriDesktopRuntime()) {
            savePendingDesktopUpdate(cachedDesktopRelease, lastUpdateState);
            const opened = await openTrayPopup('update');
            if (!opened) {
              sendDesktopNotification(
                `FinTrack ${info.tagName} Ditemukan`,
                `Aset installer Windows (.exe/.msi) belum tersedia di rilis ini.`
              );
            }
          } else if (!silent) {
            openDesktopUpdateModal();
          }
        }
      } else {
        updateLocalProgressState({
          status: 'up_to_date',
          message: `FinTrack ${installedVer} sudah merupakan versi terbaru.`,
          error: ''
        });
        if (fromTray && isTauriDesktopRuntime()) {
          sendDesktopNotification('FinTrack Sudah Terbaru', `Versi terpasang ${installedVer} adalah versi paling baru.`);
        } else if (!silent && typeof showAppToast === 'function') {
          showAppToast('Versi Sudah Terbaru', `FinTrack ${installedVer} sudah paling baru.`, { tone: 'emerald', duration: 3500 });
        }
      }
      return cachedDesktopRelease;
    } catch (err) {
      const msg = String(err?.message || err || 'Gagal memeriksa GitHub Releases.');
      updateLocalProgressState({
        status: 'error',
        message: '',
        error: msg
      });
      if (fromTray && isTauriDesktopRuntime()) {
        sendDesktopNotification('Gagal Cek Update', msg);
      } else if (!silent) {
        openDesktopUpdateModal();
      }
      return null;
    }
  }

  async function downloadAndInstallDesktopUpdate(releaseInfo) {
    const rel = releaseInfo || cachedDesktopRelease;
    if (!rel || !rel.asset || !rel.asset.downloadUrl) {
      const msg = 'Aset installer Windows (.exe/.msi) belum tersedia pada rilis ini.';
      updateLocalProgressState({ status: 'no_asset', message: msg, error: '' });
      return { ok: false, error: msg };
    }
    if (!isTauriDesktopRuntime()) {
      await openDesktopExternalUrl(rel.asset.downloadUrl || rel.htmlUrl);
      return { ok: true, external: true };
    }

    updateLocalProgressState({
      status: 'downloading',
      progressPct: 0,
      downloadedBytes: 0,
      totalBytes: Number(rel.asset.size) || 0,
      message: 'Menyiapkan unduhan installer Windows...',
      error: ''
    });

    try {
      const res = await invokeDesktop('download_and_install_update', {
        downloadUrl: rel.asset.downloadUrl,
        version: rel.version || rel.tagName || '0.0.0',
        kind: rel.asset.kind || 'nsis',
        expectedSize: Number(rel.asset.size) || 0,
        expectedSha256: rel.asset.sha256 || null
      });
      if (res && res.filePath) {
        lastInstallerPath = String(res.filePath);
      }
      updateLocalProgressState({
        status: 'done',
        progressPct: 100,
        message: res?.message || 'Installer dijalankan. Aplikasi akan ditutup untuk pembaruan.',
        error: '',
        filePath: res?.filePath || lastInstallerPath
      });
      return { ok: true, ...res };
    } catch (err) {
      const errMsg = String(err?.message || err || 'Gagal mengunduh atau menjalankan installer.');
      updateLocalProgressState({
        status: 'error',
        message: '',
        error: errMsg,
        filePath: lastInstallerPath
      });
      return { ok: false, error: errMsg };
    }
  }

  // ==================== UI SETTINGS & UPDATE MODAL ====================
  function renderDesktopStatusLine() {
    const statusEl = document.getElementById('desktop-update-status-text');
    if (!statusEl) return;
    if (!isTauriDesktopRuntime()) {
      const profile = typeof getFinTrackRuntimeProfile === 'function'
        ? getFinTrackRuntimeProfile()
        : { label: 'Web App / Browser' };
      statusEl.className = 'text-[11px] font-medium text-slate-500 leading-relaxed min-w-0 flex-1 break-words [overflow-wrap:anywhere]';
      statusEl.textContent = `Fitur Windows Desktop & pembaruan installer (.exe/.msi) dinonaktifkan karena Anda membuka dari ${profile.label}.`;
      return;
    }
    const st = lastUpdateState;
    if (st.status === 'error' && st.error) {
      statusEl.className = 'text-[11px] font-medium text-rose-700 leading-relaxed min-w-0 flex-1 break-words [overflow-wrap:anywhere]';
      statusEl.textContent = st.error;
    } else if (st.status === 'available') {
      statusEl.className = 'text-[11px] font-semibold text-emerald-700 leading-relaxed min-w-0 flex-1 break-words [overflow-wrap:anywhere]';
      statusEl.textContent = st.message;
    } else if (st.status === 'no_asset') {
      statusEl.className = 'text-[11px] font-semibold text-amber-700 leading-relaxed min-w-0 flex-1 break-words [overflow-wrap:anywhere]';
      statusEl.textContent = st.message;
    } else if (st.message) {
      statusEl.className = 'text-[11px] font-medium text-slate-600 leading-relaxed min-w-0 flex-1 break-words [overflow-wrap:anywhere]';
      statusEl.textContent = st.message;
    } else {
      statusEl.className = 'text-[11px] font-medium text-slate-500 leading-relaxed min-w-0 flex-1 break-words [overflow-wrap:anywhere]';
      statusEl.textContent = 'Isi repositori GitHub untuk memeriksa rilis installer Windows (.exe/.msi).';
    }
  }

  async function renderDesktopSettingsUI() {
    const card = document.getElementById('setting-desktop-card');
    if (!card) return;

    const isDesktop = isTauriDesktopRuntime();
    const profile = typeof getFinTrackRuntimeProfile === 'function'
      ? getFinTrackRuntimeProfile()
      : { label: 'Web App / Browser', shortLabel: 'Web / Browser' };
    const envBadge = document.getElementById('desktop-env-badge');
    const verBadge = document.getElementById('desktop-version-label');
    const autoStartChk = document.getElementById('desktop-autostart-chk');
    const minTrayChk = document.getElementById('desktop-minimize-tray-chk');
    const autoCheckChk = document.getElementById('desktop-auto-check-update-chk');
    const repoInp = document.getElementById('desktop-github-repo-input');
    const btnCheckUpdate = document.getElementById('btn-desktop-check-update');
    const runAdminBtn = document.getElementById('btn-desktop-settings-admin');
    const testToastBtn = document.getElementById('btn-desktop-test-toast');
    const gdriveDesktopNote = document.getElementById('gdrive-desktop-auth-note');
    const labelAutostart = document.getElementById('label-desktop-autostart');
    const labelMinTray = document.getElementById('label-desktop-minimize-tray');
    const labelAutoCheck = document.getElementById('label-desktop-auto-check-update');

    if (repoInp && document.activeElement !== repoInp) {
      repoInp.value = getDesktopRepoSlug();
    }
    if (autoCheckChk) {
      autoCheckChk.checked = isAutoDesktopUpdateCheckEnabled();
    }
    if (gdriveDesktopNote) {
      gdriveDesktopNote.classList.toggle('hidden', !isDesktop);
    }

    if (envBadge) {
      envBadge.textContent = isDesktop
        ? 'Windows Desktop Aktif'
        : `Khusus Windows Desktop · Aktif: ${profile.shortLabel}`;
      envBadge.className = isDesktop
        ? 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 whitespace-nowrap shrink-0'
        : 'text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap shrink-0';
    }

    [repoInp, btnCheckUpdate, autoCheckChk, runAdminBtn, testToastBtn].forEach((el) => {
      if (el) el.disabled = !isDesktop;
    });
    [labelAutostart, labelMinTray, labelAutoCheck].forEach((lbl) => {
      if (!lbl) return;
      lbl.classList.toggle('opacity-60', !isDesktop);
      lbl.classList.toggle('cursor-not-allowed', !isDesktop);
      lbl.classList.toggle('cursor-pointer', isDesktop);
    });

    if (isDesktop) {
      const info = await getDesktopInfo();
      if (verBadge) verBadge.textContent = `v${String(info.version || '').replace(/^v/i, '')}`;
      if (autoStartChk) {
        autoStartChk.disabled = false;
        autoStartChk.checked = Boolean(info.autostartEnabled);
      }
      if (minTrayChk) {
        minTrayChk.disabled = false;
        minTrayChk.checked = Boolean(info.minimizeToTray);
      }
    } else {
      if (verBadge) verBadge.textContent = getInstalledVersionFallback();
      if (autoStartChk) {
        autoStartChk.checked = false;
        autoStartChk.disabled = true;
      }
      if (minTrayChk) {
        minTrayChk.checked = false;
        minTrayChk.disabled = true;
      }
    }

    renderDesktopStatusLine();
    if (typeof renderSettingsDeviceIndicator === 'function') {
      renderSettingsDeviceIndicator();
    }
  }

  function escapeReleaseHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatInlineReleaseMarkdown(escapedLine) {
    let out = String(escapedLine || '');
    out = out.replace(/`([^`]+)`/g, '<code class="px-1 py-0.5 rounded bg-slate-200/80 text-slate-800 font-mono text-[10px]">$1</code>');
    out = out.replace(/\*\*([^*]+?)\*\*/g, '<strong class="font-bold text-slate-900">$1</strong>');
    out = out.replace(/__([^_]+?)__/g, '<strong class="font-bold text-slate-900">$1</strong>');
    out = out.replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=$|[\s).,;:!?])/g, '$1<em>$2</em>');
    out = out.replace(/\*\*/g, '');
    return out;
  }

  function formatReleaseNotesHtml(rawText) {
    const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
    const blocks = [];
    let bulletItems = [];
    let orderedItems = [];

    const flushLists = () => {
      if (bulletItems.length > 0) {
        blocks.push(`<ul class="list-disc pl-4 space-y-1">${bulletItems.join('')}</ul>`);
        bulletItems = [];
      }
      if (orderedItems.length > 0) {
        blocks.push(`<ol class="list-decimal pl-4 space-y-1">${orderedItems.join('')}</ol>`);
        orderedItems = [];
      }
    };

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        flushLists();
        continue;
      }

      const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
      if (headingMatch) {
        flushLists();
        const headingText = formatInlineReleaseMarkdown(escapeReleaseHtml(headingMatch[1].trim()));
        blocks.push(`<div class="font-bold text-slate-900 text-xs pt-1 first:pt-0">${headingText}</div>`);
        continue;
      }

      const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
      if (bulletMatch) {
        if (orderedItems.length > 0) flushLists();
        const itemHtml = formatInlineReleaseMarkdown(escapeReleaseHtml(bulletMatch[1].trim()));
        bulletItems.push(`<li class="leading-relaxed">${itemHtml}</li>`);
        continue;
      }

      const orderedMatch = trimmed.match(/^\d+\.\s+(.+)$/);
      if (orderedMatch) {
        if (bulletItems.length > 0) flushLists();
        const itemHtml = formatInlineReleaseMarkdown(escapeReleaseHtml(orderedMatch[1].trim()));
        orderedItems.push(`<li class="leading-relaxed">${itemHtml}</li>`);
        continue;
      }

      flushLists();
      const paraHtml = formatInlineReleaseMarkdown(escapeReleaseHtml(trimmed));
      blocks.push(`<p class="leading-relaxed">${paraHtml}</p>`);
    }

    flushLists();
    return blocks.join('');
  }

  function renderDesktopUpdateModalUI() {
    const modal = document.getElementById('desktop-update-modal');
    if (!modal) return;

    const rel = cachedDesktopRelease;
    const st = lastUpdateState;
    const titleEl = document.getElementById('desktop-update-modal-title');
    const subEl = document.getElementById('desktop-update-modal-subtitle');
    const uacInfoEl = document.getElementById('desktop-update-uac-info');
    const statusBox = document.getElementById('desktop-update-status-box');
    const statusText = document.getElementById('desktop-update-modal-status-text');
    const errorBox = document.getElementById('desktop-update-error-box');
    const errorText = document.getElementById('desktop-update-modal-error-text');
    const notesWrap = document.getElementById('desktop-update-notes-wrap');
    const notesText = document.getElementById('desktop-update-notes-text');
    const progressWrap = document.getElementById('desktop-update-progress-wrap');
    const progressBar = document.getElementById('desktop-update-progress-bar');
    const progressDetail = document.getElementById('desktop-update-progress-detail');
    const progressPct = document.getElementById('desktop-update-progress-pct');
    const noAssetWarn = document.getElementById('desktop-update-no-asset-warn');

    const btnInstall = document.getElementById('btn-desktop-update-install');
    const btnFolder = document.getElementById('btn-desktop-update-open-folder');
    const btnAdmin = document.getElementById('btn-desktop-update-run-admin');
    const btnBrowser = document.getElementById('btn-desktop-update-browser');

    if (titleEl) {
      titleEl.textContent = rel && rel.isNewer
        ? `Pembaruan Tersedia: ${rel.tagName}`
        : 'Pembaruan Aplikasi Windows';
    }
    if (subEl) {
      if (rel) {
        subEl.textContent = `Terpasang: ${rel.installedVer || getInstalledVersionFallback()} · Rilis GitHub: ${rel.tagName || '-'}${rel.asset ? ` · ${rel.asset.name}` : ''}`;
      } else {
        subEl.textContent = `Versi terpasang: ${getInstalledVersionFallback()}`;
      }
    }

    const isError = st.status === 'error' && Boolean(st.error);
    const isBusy = st.status === 'checking' || st.status === 'downloading' || st.status === 'launching';
    const isNoAsset = st.status === 'no_asset' || Boolean(rel && rel.isNewer && !rel.asset);
    const hasInstallableAsset = Boolean(rel && rel.isNewer && rel.asset);
    const showUacInfo = hasInstallableAsset || st.status === 'downloading' || st.status === 'launching' || st.status === 'done';

    if (uacInfoEl) {
      uacInfoEl.classList.toggle('hidden', !showUacInfo);
    }
    if (statusBox && statusText) {
      statusBox.classList.toggle('hidden', isError || isNoAsset || (!st.message && st.status === 'idle'));
      statusText.textContent = st.message || '';
    }
    if (errorBox && errorText) {
      errorBox.classList.toggle('hidden', !isError);
      errorText.textContent = st.error || '';
    }
    if (noAssetWarn) {
      noAssetWarn.classList.toggle('hidden', !isNoAsset || isError);
    }

    if (notesWrap && notesText) {
      const rawBody = String(rel?.body || '').trim();
      const body = (typeof ChangelogEngine !== 'undefined' && typeof ChangelogEngine.stripBoilerplateFromReleaseNotes === 'function')
        ? ChangelogEngine.stripBoilerplateFromReleaseNotes(rawBody)
        : rawBody;
      notesWrap.classList.toggle('hidden', !body);
      notesText.innerHTML = body ? formatReleaseNotesHtml(body) : '';
    }

    if (progressWrap && progressBar && progressDetail && progressPct) {
      const showProg = st.status === 'downloading' || st.status === 'launching' || st.status === 'done';
      progressWrap.classList.toggle('hidden', !showProg);
      const pct = Math.max(0, Math.min(100, Number(st.progressPct) || 0));
      progressBar.style.width = `${pct}%`;
      progressPct.textContent = `${pct}%`;
      if (st.totalBytes > 0) {
        progressDetail.textContent = `${formatBytes(st.downloadedBytes)} / ${formatBytes(st.totalBytes)}`;
      } else if (st.downloadedBytes > 0) {
        progressDetail.textContent = `${formatBytes(st.downloadedBytes)} diunduh`;
      } else {
        progressDetail.textContent = st.status === 'launching' ? 'Menjalankan pembaruan senyap...' : 'Menyiapkan unduhan...';
      }
    }

    if (btnInstall) {
      const canInstall = Boolean(rel && rel.isNewer && rel.asset && !isBusy);
      btnInstall.classList.toggle('hidden', !(rel && rel.isNewer && rel.asset));
      btnInstall.disabled = !canInstall;
      btnInstall.textContent = st.status === 'downloading'
        ? 'Mengunduh...'
        : (st.status === 'launching' ? 'Memasang...' : (isError ? 'Coba Lagi' : 'Update'));
    }

    const hasInstallerFile = Boolean(st.filePath || lastInstallerPath);
    if (btnFolder) {
      btnFolder.classList.toggle('hidden', !(isError && isTauriDesktopRuntime()) && !hasInstallerFile);
    }
    if (btnAdmin) {
      btnAdmin.classList.toggle('hidden', !(isError && isTauriDesktopRuntime()));
    }
    if (btnBrowser) {
      const hasUrl = Boolean(rel && (rel.asset?.downloadUrl || rel.htmlUrl));
      btnBrowser.classList.toggle('hidden', !hasUrl);
    }
  }

  function openDesktopUpdateModal() {
    renderDesktopUpdateModalUI();
    if (typeof openModal === 'function') openModal('desktop-update-modal');
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }

  async function handleDesktopAutostartToggle(checked) {
    if (!isTauriDesktopRuntime()) return;
    try {
      const result = await setAutostartEnabled(Boolean(checked));
      if (typeof showAppToast === 'function') {
        showAppToast(
          result ? 'Autostart Windows Aktif' : 'Autostart Windows Nonaktif',
          result ? 'FinTrack akan otomatis berjalan di System Tray saat Windows dinyalakan.' : 'FinTrack tidak akan berjalan otomatis saat startup.',
          { tone: result ? 'emerald' : 'slate', duration: 3500 }
        );
      }
    } catch (err) {
      if (typeof showAppAlert === 'function') {
        showAppAlert(String(err?.message || err || 'Gagal mengubah pengaturan Autostart Windows.'));
      }
    }
    renderDesktopSettingsUI();
  }

  async function handleDesktopMinimizeToTrayToggle(checked) {
    if (!isTauriDesktopRuntime()) return;
    try {
      const result = await setMinimizeToTray(Boolean(checked));
      if (typeof showAppToast === 'function') {
        showAppToast(
          result ? 'Minimize to Tray Aktif' : 'Minimize to Tray Nonaktif',
          result ? 'Menekan tombol tutup (X) akan menyembunyikan FinTrack ke System Tray.' : 'Menekan tombol tutup (X) akan menutup aplikasi sepenuhnya.',
          { tone: result ? 'emerald' : 'slate', duration: 3500 }
        );
      }
    } catch (err) {
      if (typeof showAppAlert === 'function') {
        showAppAlert(String(err?.message || err || 'Gagal mengubah pengaturan Minimize to Tray.'));
      }
    }
    renderDesktopSettingsUI();
  }

  async function handleDesktopRunAsAdmin(fromSettings = false) {
    const res = await restartDesktopAsAdmin();
    if (!res.ok) {
      const msg = res.error || 'Permintaan izin Administrator (UAC) dibatalkan atau gagal.';
      if (fromSettings) {
        updateLocalProgressState({ status: 'error', message: '', error: msg });
        if (typeof showAppAlert === 'function') {
          showAppAlert(msg, 'Gagal Mulai Ulang sebagai Admin');
        }
      } else {
        updateLocalProgressState({ status: 'error', message: '', error: msg });
      }
    }
    return res;
  }

  async function handleDesktopOpenFolder() {
    const res = await openDesktopInstallerFolder(lastInstallerPath);
    if (!res.ok) {
      updateLocalProgressState({
        status: 'error',
        message: '',
        error: res.error || 'Gagal membuka lokasi file installer.'
      });
    }
  }

  async function handleDesktopOpenBrowser() {
    const url = cachedDesktopRelease?.asset?.downloadUrl || cachedDesktopRelease?.htmlUrl || '';
    if (!url) return;
    await openDesktopExternalUrl(url);
  }

  let notifyDataTimer = null;
  function scheduleNotifyDataChanged(delayMs = 180) {
    if (!isTauriDesktopRuntime()) return;
    if (notifyDataTimer) clearTimeout(notifyDataTimer);
    notifyDataTimer = setTimeout(() => {
      notifyDataTimer = null;
      notifyDataChanged();
    }, Math.max(40, Number(delayMs) || 180));
  }

  async function winMinimize() {
    if (!isTauriDesktopRuntime()) return;
    try { await invokeDesktop('win_minimize'); } catch (_) {}
  }

  async function winToggleMaximize() {
    if (!isTauriDesktopRuntime()) return false;
    try {
      return Boolean(await invokeDesktop('win_toggle_maximize'));
    } catch (_) {
      return false;
    }
  }

  async function winIsMaximized() {
    if (!isTauriDesktopRuntime()) return false;
    try { return Boolean(await invokeDesktop('win_is_maximized')); } catch (_) { return false; }
  }

  async function winClose() {
    if (!isTauriDesktopRuntime()) return;
    try { await invokeDesktop('win_close'); } catch (_) {}
  }

  function reloadCoreStateFromLocalStorage() {
    const parseStored = (raw) => {
      if (raw === null) return { ok: false, val: null };
      try {
        return { ok: true, val: JSON.parse(raw) };
      } catch (_) {
        return { ok: false, val: null };
      }
    };

    try {
      const accRes = parseStored(localStorage.getItem('vf_idr_accounts'));
      if (accRes.ok && Array.isArray(accRes.val) && typeof accounts !== 'undefined') accounts = accRes.val;

      const catRes = parseStored(localStorage.getItem('vf_idr_categories'));
      if (catRes.ok && Array.isArray(catRes.val) && typeof categories !== 'undefined') categories = catRes.val;

      const txRes = parseStored(localStorage.getItem('vf_idr_transactions'));
      if (txRes.ok && Array.isArray(txRes.val) && typeof transactions !== 'undefined') transactions = txRes.val;

      const recRes = parseStored(localStorage.getItem('vf_recurring_bills'));
      if (recRes.ok && Array.isArray(recRes.val) && typeof recurringBills !== 'undefined') recurringBills = recRes.val;

      const logRes = parseStored(localStorage.getItem('vf_reconcile_logs'));
      if (logRes.ok && Array.isArray(logRes.val) && typeof reconcileLogs !== 'undefined') reconcileLogs = logRes.val;

      const budRes = parseStored(localStorage.getItem('vf_idr_budgets'));
      if (budRes.ok && budRes.val && typeof budRes.val === 'object' && typeof budgets !== 'undefined') budgets = budRes.val;

      const bhRes = parseStored(localStorage.getItem('vf_budget_history'));
      if (bhRes.ok && Array.isArray(bhRes.val) && typeof budgetHistory !== 'undefined') budgetHistory = bhRes.val;

      const cpRes = parseStored(localStorage.getItem('vf_custom_parameters'));
      if (cpRes.ok && Array.isArray(cpRes.val) && typeof customParameters !== 'undefined') customParameters = cpRes.val;

      const goalRes = parseStored(localStorage.getItem('vf_savings_goals'));
      if (goalRes.ok && Array.isArray(goalRes.val) && typeof savingsGoals !== 'undefined') savingsGoals = goalRes.val;

      const tplRes = parseStored(localStorage.getItem('vf_tx_templates'));
      if (tplRes.ok && Array.isArray(tplRes.val) && typeof txTemplates !== 'undefined') txTemplates = tplRes.val;

      const invRes = parseStored(localStorage.getItem('vf_investment_assets'));
      if (invRes.ok && Array.isArray(invRes.val) && typeof investmentAssets !== 'undefined') investmentAssets = invRes.val;

      const delRes = parseStored(localStorage.getItem('vf_deleted_transactions'));
      if (delRes.ok && Array.isArray(delRes.val) && typeof deletedTransactions !== 'undefined') deletedTransactions = delRes.val;

      const editLogRes = parseStored(localStorage.getItem('vf_tx_edit_logs'));
      if (editLogRes.ok && Array.isArray(editLogRes.val) && typeof txEditLogs !== 'undefined') txEditLogs = editLogRes.val;

      const setLogRes = parseStored(localStorage.getItem('vf_settings_logs'));
      if (setLogRes.ok && Array.isArray(setLogRes.val) && typeof settingsLogs !== 'undefined') settingsLogs = setLogRes.val;

      const exclRes = parseStored(localStorage.getItem('vf_exclusion_config'));
      if (exclRes.ok && exclRes.val && typeof exclusionConfig !== 'undefined') {
        exclusionConfig = typeof normalizeExclusionConfig === 'function'
          ? normalizeExclusionConfig(exclRes.val)
          : exclRes.val;
      }

      const nwRes = parseStored(localStorage.getItem('vf_nw_hidden'));
      if (nwRes.ok && typeof isNetWorthHidden !== 'undefined') {
        isNetWorthHidden = Boolean(nwRes.val);
      }

      const billsRes = parseStored(localStorage.getItem('vf_bills_hidden'));
      if (billsRes.ok && typeof isBillsHidden !== 'undefined') {
        isBillsHidden = Boolean(billsRes.val);
      }

      const dashPrivRes = parseStored(localStorage.getItem('vf_dash_privacy'));
      if (dashPrivRes.ok && dashPrivRes.val && typeof dashPrivRes.val === 'object' && typeof dashPrivacy !== 'undefined') {
        dashPrivacy = Object.assign({ income: true, expense: false, savings: true }, dashPrivRes.val);
      }

      const txPrefsRes = parseStored(localStorage.getItem('vf_tx_prefs'));
      if (txPrefsRes.ok && txPrefsRes.val && typeof txPrefsRes.val === 'object' && typeof txPreferences !== 'undefined') {
        const baseTxPrefs = typeof defaultTxPreferences !== 'undefined' ? defaultTxPreferences : {};
        txPreferences = Object.assign({}, baseTxPrefs, txPrefsRes.val);
      }

      const bkpCfgRes = parseStored(localStorage.getItem('vf_backup_config'));
      if (bkpCfgRes.ok && bkpCfgRes.val && typeof bkpCfgRes.val === 'object' && typeof backupConfig !== 'undefined') {
        const baseBkpCfg = typeof defaultBackupConfig !== 'undefined' ? defaultBackupConfig : {};
        backupConfig = Object.assign({}, baseBkpCfg, bkpCfgRes.val);
      }

      const fsCfgRes = parseStored(localStorage.getItem('vf_fs_backup_config'));
      if (fsCfgRes.ok && fsCfgRes.val && typeof fsCfgRes.val === 'object' && typeof fsBackupConfig !== 'undefined') {
        const baseFsCfg = typeof defaultFsBackupConfig !== 'undefined' ? defaultFsBackupConfig : {};
        fsBackupConfig = Object.assign({}, baseFsCfg, fsCfgRes.val);
      }

      const prefsRes = parseStored(localStorage.getItem('vf_ui_prefs'));
      if (prefsRes.ok && prefsRes.val && typeof prefsRes.val === 'object' && typeof uiPrefs !== 'undefined') {
        uiPrefs = typeof normalizeUiPrefs === 'function' ? normalizeUiPrefs(prefsRes.val) : { ...uiPrefs, ...prefsRes.val };
      }

      if (typeof syncPersistedJsonCacheFromStorage === 'function') {
        syncPersistedJsonCacheFromStorage();
      }
      if (typeof window !== 'undefined') {
        window.__ftDataEpoch = (window.__ftDataEpoch || 0) + 1;
      }
    } catch (_) {}
  }

  let trayBalancesShowAll = false;

  function renderTrayBalancesPopup() {
    const listEl = document.getElementById('tray-balances-list');
    const totalLiquidEl = document.getElementById('tray-balances-total-liquid');
    const totalNwEl = document.getElementById('tray-balances-total-nw');
    const toggleAllBtn = document.getElementById('btn-tray-balances-toggle-all');
    if (!listEl) return;

    reloadCoreStateFromLocalStorage();
    const accList = (typeof accounts !== 'undefined' && Array.isArray(accounts)) ? accounts : [];
    const txList = typeof getEffectiveTransactions === 'function'
      ? getEffectiveTransactions('global')
      : ((typeof transactions !== 'undefined' && Array.isArray(transactions)) ? transactions : []);

    const balMap = {};
    accList.forEach(a => { balMap[a.id] = parseFloat(a.initialBalance || 0) || 0; });
    txList.forEach(tx => {
      const amt = parseFloat(tx.amount) || 0;
      if (tx.type === 'income') {
        if (balMap[tx.accountId] !== undefined) balMap[tx.accountId] += amt;
      } else if (tx.type === 'expense') {
        if (balMap[tx.accountId] !== undefined) balMap[tx.accountId] -= amt;
      } else if (tx.type === 'transfer') {
        const fee = parseFloat(tx.adminFee) || 0;
        if (balMap[tx.accountId] !== undefined) balMap[tx.accountId] -= (amt + fee);
        if (balMap[tx.toAccountId] !== undefined) balMap[tx.toAccountId] += amt;
      }
    });

    const totalLiquid = Object.values(balMap).reduce((s, v) => s + v, 0);
    const totalInv = typeof getTotalInvestmentAssetsValue === 'function' ? getTotalInvestmentAssetsValue() : 0;
    const totalNw = totalLiquid + totalInv;
    const fmt = (n) => (typeof formatCurrency === 'function' ? formatCurrency(n) : `Rp ${Math.round(n).toLocaleString('id-ID')}`);
    const esc = (s) => (typeof escapeHtml === 'function' ? escapeHtml(String(s || '')) : String(s || ''));
    const nwHiddenFlag = typeof isNetWorthHidden !== 'undefined' ? Boolean(isNetWorthHidden) : true;
    const nwMasked = typeof isMaskActive === 'function' ? isMaskActive(nwHiddenFlag) : nwHiddenFlag;

    if (totalLiquidEl) totalLiquidEl.textContent = nwMasked ? 'Rp ••••••' : fmt(totalLiquid);
    if (totalNwEl) totalNwEl.textContent = nwMasked ? 'Kekayaan Bersih: Rp ••••••' : `Kekayaan Bersih: ${fmt(totalNw)}`;
    if (toggleAllBtn) toggleAllBtn.textContent = trayBalancesShowAll ? 'Dashboard Saja' : 'Semua Aktif';

    const visibleAccs = accList.filter(a => !a.isArchived && (trayBalancesShowAll || (a.showOnDashboard ?? true)));
    if (visibleAccs.length === 0) {
      listEl.innerHTML = `<div class="py-6 text-center text-xs text-slate-400">Tidak ada sumber dana aktif yang dipilih untuk tampil di dashboard. Aktifkan melalui menu Pengaturan.</div>`;
    } else {
      listEl.innerHTML = visibleAccs.map(a => {
        const bal = balMap[a.id] || 0;
        const accHidden = a.isHidden ?? true;
        const balanceDisplay = typeof formatMoneyDisplay === 'function'
          ? formatMoneyDisplay(bal, accHidden)
          : (accHidden ? 'Rp ••••••' : fmt(bal));
        return `
          <div class="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-100">
            <div class="min-w-0">
              <div class="text-sm font-semibold text-slate-800 truncate">${esc(a.name)}</div>
              <div class="text-xs text-slate-400">${esc(a.type)}</div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <div class="text-sm font-bold ${bal >= 0 ? 'text-slate-800' : 'text-rose-600'}">
                ${balanceDisplay}
              </div>
              <button type="button" onclick="openReconcileModal('${esc(a.id)}')" data-tooltip="Rekonsiliasi saldo" aria-label="Rekonsiliasi saldo" class="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 transition shrink-0">
                <i data-lucide="scale" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          </div>
        `;
      }).join('');
    }
    if (typeof lucide !== 'undefined') lucide.createIcons({ root: document.getElementById('tray-balances-panel') });
  }

  function renderTrayBillsPopup() {
    const listEl = document.getElementById('tray-bills-list');
    const totalEl = document.getElementById('tray-bills-total-due');
    const subEl = document.getElementById('tray-bills-count-sub');
    if (!listEl) return;

    reloadCoreStateFromLocalStorage();
    const recList = (typeof recurringBills !== 'undefined' && Array.isArray(recurringBills)) ? recurringBills : [];
    const catList = (typeof categories !== 'undefined' && Array.isArray(categories)) ? categories : [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const activeMonthStr = typeof getCurrentReportingMonthStr === 'function'
      ? getCurrentReportingMonthStr()
      : `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    const fmt = (n) => (typeof formatCurrency === 'function' ? formatCurrency(n) : `Rp ${Math.round(n).toLocaleString('id-ID')}`);
    const esc = (s) => (typeof escapeHtml === 'function' ? escapeHtml(String(s || '')) : String(s || ''));
    const parseDt = (s) => (typeof parseLocalDate === 'function' ? parseLocalDate(s) : new Date(`${s}T00:00:00`));
    const billsHiddenFlag = typeof isBillsHidden !== 'undefined' && Boolean(isBillsHidden);
    const billsMasked = typeof isMaskActive === 'function' ? isMaskActive(billsHiddenFlag) : billsHiddenFlag;

    let items = recList.map(item => {
      const resolved = typeof resolveRecurringCycleInfo === 'function'
        ? resolveRecurringCycleInfo(item)
        : {
            validityDays: Number(item.validityDays) || 28,
            cycleType: item.cycleType || 'monthly',
            dueDay: Number(item.dueDay) || 1,
            cycleInterval: Number(item.cycleInterval) || 1,
            dueMonth: Number(item.dueMonth) || 1
          };
      const dueDateStr = item.customDueDate || (typeof calcDueDateStr === 'function'
        ? calcDueDateStr(item.lastPaidDate, resolved.validityDays, resolved.cycleType, resolved.dueDay, resolved.cycleInterval, resolved.dueMonth)
        : '');
      const dueDate = parseDt(dueDateStr || new Date().toISOString().slice(0, 10));
      const diffDays = Math.round((dueDate.getTime() - today.getTime()) / 86400000);
      const catName = catList.find(c => c.id === item.categoryId)?.name || 'Kategori';
      return {
        ...item,
        ...resolved,
        dueDate,
        dueDateStr,
        diffDays,
        catName
      };
    });

    // Tampilkan tagihan terlambat (belum dibayar) + yang jatuh tempo pada periode bulan berjalan
    items = items.filter(it => {
      if (it.diffDays < 0) return true;
      if (typeof isDateInReportingPeriod === 'function' && it.dueDateStr) {
        return isDateInReportingPeriod(it.dueDateStr, activeMonthStr);
      }
      return String(it.dueDateStr || '').startsWith(activeMonthStr);
    }).sort((a, b) => a.diffDays - b.diffDays);

    const totalDue = items.reduce((s, it) => s + (parseFloat(it.amount) || 0), 0);
    if (totalEl) totalEl.textContent = billsMasked ? 'Rp ••••••' : fmt(totalDue);
    if (subEl) subEl.textContent = `${items.length} tagihan belum terbayar periode ini`;

    if (items.length === 0) {
      listEl.innerHTML = `
        <div class="py-10 px-4 text-center space-y-2 border border-dashed border-slate-200 rounded-xl bg-slate-50/70">
          <div class="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mx-auto">
            <i data-lucide="check-circle-2" class="w-5 h-5"></i>
          </div>
          <div class="text-sm font-bold text-slate-800">Semua tagihan bulan ini lunas</div>
          <div class="text-xs text-slate-500">Tidak ada tagihan terlambat atau jatuh tempo pada periode ini.</div>
        </div>
      `;
    } else {
      const mShortList = (typeof monthShortID !== 'undefined' && Array.isArray(monthShortID))
        ? monthShortID
        : ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

      listEl.innerHTML = items.map(item => {
        let badgeClass = 'bg-slate-100 text-slate-700 border-slate-200';
        let statusText = `Sisa ${item.diffDays} Hari`;
        if (item.diffDays < 0) {
          badgeClass = 'bg-rose-100 text-rose-800 border-rose-300 animate-pulse font-extrabold';
          statusText = `Lewat ${Math.abs(item.diffDays)} Hari!`;
        } else if (item.diffDays === 0) {
          badgeClass = 'bg-rose-100 text-rose-800 border-rose-300 font-extrabold';
          statusText = 'Jatuh Tempo Hari Ini!';
        } else if (item.diffDays <= 3) {
          badgeClass = 'bg-amber-100 text-amber-800 border-amber-300 font-bold';
          statusText = `Segera! Sisa ${item.diffDays} Hari`;
        }

        let cycleBadgeHtml = '';
        if (item.cycleType === 'once') {
          cycleBadgeHtml = `<span class="bg-sky-50 text-sky-800 border border-sky-200 px-2 py-0.5 rounded-md font-bold text-[10px] inline-flex items-center gap-1"><i data-lucide="calendar-check-2" class="w-2.5 h-2.5 text-sky-600"></i><span>1 Kali Saja</span></span>`;
        } else if (item.cycleType === 'yearly') {
          const mShort = mShortList[(item.dueMonth || 1) - 1] || 'Jan';
          const yearlyText = item.cycleInterval > 1
            ? `Setiap ${item.cycleInterval} Tahun: ${item.dueDay} ${mShort}`
            : `Tahunan: Setiap ${item.dueDay} ${mShort}`;
          cycleBadgeHtml = `<span class="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-md font-bold text-[10px] inline-flex items-center gap-1"><i data-lucide="calendar-check" class="w-2.5 h-2.5 text-emerald-600"></i><span>${yearlyText}</span></span>`;
        } else if (item.cycleType === 'monthly') {
          const monthlyText = item.cycleInterval > 1
            ? `Setiap ${item.cycleInterval} Bulan: Tgl ${item.dueDay}`
            : `Bulanan: Setiap Tgl ${item.dueDay}`;
          cycleBadgeHtml = `<span class="bg-indigo-50 text-indigo-800 border border-indigo-200 px-2 py-0.5 rounded-md font-bold text-[10px] inline-flex items-center gap-1"><i data-lucide="calendar" class="w-2.5 h-2.5 text-indigo-600"></i><span>${monthlyText}</span></span>`;
        } else {
          cycleBadgeHtml = `<span class="bg-amber-50 text-amber-900 border border-amber-200 px-2 py-0.5 rounded-md font-bold text-[10px] inline-flex items-center gap-1"><i data-lucide="clock" class="w-2.5 h-2.5 text-amber-600"></i><span>Siklus: ${item.validityDays || 28} Hari</span></span>`;
        }

        const daysSinceLastPaid = item.lastPaidDate
          ? Math.round((today.getTime() - parseDt(item.lastPaidDate).getTime()) / 86400000)
          : null;
        const isRecentlyPaidCycle = daysSinceLastPaid !== null && daysSinceLastPaid >= 0 && daysSinceLastPaid <= 7 && item.diffDays > 0 && item.lastPaidDueDate !== item.dueDateStr;
        const lastPaidFormatted = item.lastPaidDate
          ? parseDt(item.lastPaidDate).toLocaleDateString('id-ID', { dateStyle: 'medium' })
          : '';
        const amountText = typeof formatMoneyDisplay === 'function'
          ? formatMoneyDisplay(item.amount, billsHiddenFlag)
          : (billsMasked ? 'Rp ••••••' : fmt(item.amount));
        const cardToneCls = isRecentlyPaidCycle
          ? 'bg-emerald-50/70 border-emerald-300'
          : (item.diffDays <= 0
              ? 'bg-rose-50/80 border-rose-300'
              : (item.diffDays <= 3
                  ? 'bg-amber-50/80 border-amber-300'
                  : 'bg-slate-50 border-slate-200'));

        return `
          <div class="p-4 ${cardToneCls} border rounded-xl flex flex-col justify-between space-y-3">
            <div>
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0 flex-1">
                  <h4 class="font-bold text-slate-900 text-sm truncate">${esc(item.name)}</h4>
                  <div class="text-[11px] text-slate-500 flex items-center gap-1.5 mt-1 flex-wrap">
                    <span class="font-semibold text-slate-700">${esc(item.catName)}</span>
                    <span class="text-slate-300">•</span>
                    <span class="bg-white text-emerald-800 border border-slate-200 px-1.5 py-0.5 rounded-md font-semibold text-[10px] inline-flex items-center gap-1">
                      <i data-lucide="tag" class="w-3 h-3 text-emerald-600"></i>
                      <span>${esc(item.subcategory || 'Tanpa Subkategori')}</span>
                    </span>
                    <span class="text-slate-300">•</span>
                    ${cycleBadgeHtml}
                  </div>
                </div>
                <div class="flex flex-col items-end gap-1 shrink-0">
                  ${isRecentlyPaidCycle ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-emerald-100 text-emerald-800 border-emerald-300 inline-flex items-center gap-1"><i data-lucide="check-circle-2" class="w-3 h-3 text-emerald-700"></i><span>Terbayar</span></span>` : ''}
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeClass}">${statusText}</span>
                </div>
              </div>
              <div class="flex justify-between items-baseline mt-2.5 text-xs gap-2 flex-wrap">
                <span class="font-extrabold text-slate-900 text-sm">${amountText}</span>
                <span class="text-[11px] text-slate-500 font-medium">Jatuh Tempo: <strong>${item.dueDate.toLocaleDateString('id-ID', { dateStyle: 'medium' })}</strong></span>
              </div>
              ${item.lastPaidDate ? `
                <div class="mt-1.5 text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
                  <i data-lucide="calendar-check" class="w-3.5 h-3.5 shrink-0"></i>
                  <span>Terakhir dibayar: ${esc(lastPaidFormatted)}${daysSinceLastPaid === 0 ? ' (Diperbarui ke siklus berikutnya)' : ''}</span>
                </div>
              ` : ''}
            </div>
            <div class="flex items-center justify-between pt-2.5 border-t border-slate-200/70 text-xs">
              <div class="flex items-center gap-1.5">
                <button type="button" onclick="toggleRecurringNotification('${esc(item.id)}', event); DesktopBridge?.renderTrayBillsPopup()" data-tooltip="${item.notify ? 'Nonaktifkan notifikasi pengingat' : 'Aktifkan notifikasi pengingat'}" aria-label="${item.notify ? 'Notifikasi Aktif' : 'Notifikasi Nonaktif'}" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border transition shrink-0 ${
                  item.notify
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    : 'border-slate-200 bg-white text-slate-400 hover:bg-slate-100 hover:text-slate-600'
                }">
                  <i data-lucide="${item.notify ? 'bell' : 'bell-off'}" class="w-4 h-4"></i>
                </button>
                <button type="button" onclick="openRecurringModal('${esc(item.id)}')" data-tooltip="Ubah pengingat tagihan" aria-label="Ubah pengingat tagihan" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 transition shrink-0">
                  <i data-lucide="edit-3" class="w-4 h-4"></i>
                </button>
                <button type="button" onclick="deleteRecurringBill('${esc(item.id)}')" data-tooltip="Hapus pengingat tagihan" aria-label="Hapus pengingat tagihan" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition shrink-0">
                  <i data-lucide="trash-2" class="w-4 h-4"></i>
                </button>
              </div>
              <button type="button" onclick="payRecurringBillQuick('${esc(item.id)}')" class="h-8 px-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg font-semibold text-[11px] transition shadow-2xs inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0">
                <i data-lucide="check" class="w-3.5 h-3.5"></i>
                <span>Bayar</span>
              </button>
            </div>
          </div>
        `;
      }).join('');
    }
    if (typeof lucide !== 'undefined') lucide.createIcons({ root: document.getElementById('tray-bills-panel') });
  }

  function notifyTrayPopupReady(seq) {
    if (!isTauriDesktopRuntime()) return;
    const args = typeof seq === 'number' && seq > 0 ? { seq } : {};
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          invokeDesktop('tray_popup_ready', args).catch(() => {});
        });
      });
    } else {
      invokeDesktop('tray_popup_ready', args).catch(() => {});
    }
  }

  function setTraySplashVisible(visible, statusText = '') {
    const splashEl = document.getElementById('tray-popup-splash');
    const splashSub = document.getElementById('tray-popup-splash-status');
    if (splashEl) {
      splashEl.classList.toggle('hidden', !visible);
      splashEl.classList.toggle('flex', Boolean(visible));
    }
    if (splashSub) {
      if (statusText) {
        splashSub.textContent = statusText;
        splashSub.classList.remove('hidden');
      } else {
        splashSub.classList.add('hidden');
      }
    }
  }

  const PENDING_UPDATE_STORAGE_KEY = 'vf_pending_desktop_update';

  function savePendingDesktopUpdate(release, state) {
    try {
      localStorage.setItem(PENDING_UPDATE_STORAGE_KEY, JSON.stringify({
        release: release || null,
        state: state || null,
        savedAt: Date.now()
      }));
    } catch (_) {}
  }

  function loadPendingDesktopUpdate() {
    try {
      const raw = JSON.parse(localStorage.getItem(PENDING_UPDATE_STORAGE_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return null;
      return raw;
    } catch (_) {
      return null;
    }
  }

  function showTrayView(mode, darkMode, seq) {
    const cleanMode = ['quick-add', 'balances', 'bills', 'update'].includes(mode) ? mode : 'standby';
    activeTrayMode = cleanMode;

    if (typeof closeAllOpenModals === 'function') closeAllOpenModals();
    if (typeof closeInAppNumpad === 'function') closeInAppNumpad();

    const modeClasses = ['ft-tray-standby', 'ft-tray-quick-add', 'ft-tray-balances', 'ft-tray-bills', 'ft-tray-update'];
    document.documentElement.classList.add('ft-tray-popup');
    document.documentElement.classList.remove(...modeClasses);
    document.documentElement.classList.add(`ft-tray-${cleanMode}`);
    if (document.body) {
      document.body.classList.add('ft-tray-popup');
      document.body.classList.remove(...modeClasses);
      document.body.classList.add(`ft-tray-${cleanMode}`);
    }
    if (typeof darkMode === 'boolean') {
      document.documentElement.classList.toggle('dark', darkMode);
    }

    if (cleanMode === 'standby') {
      // Biarkan CSS html.ft-tray-standby #tray-popup-splash yang mengatur tampilan logo standby
      setTraySplashVisible(false, '');
      if (typeof lucide !== 'undefined') lucide.createIcons({ root: document.getElementById('tray-popup-splash') });
      return;
    }

    try {
      reloadCoreStateFromLocalStorage();
      if (typeof populateDropdowns === 'function') populateDropdowns();

      if (cleanMode === 'quick-add') {
        if (typeof openTransactionModal === 'function') openTransactionModal();
        const txBody = document.getElementById('tx-modal-body');
        if (txBody) txBody.scrollTop = 0;
        if (typeof lucide !== 'undefined') lucide.createIcons({ root: document.getElementById('transaction-modal') });
      } else if (cleanMode === 'balances') {
        renderTrayBalancesPopup();
      } else if (cleanMode === 'bills') {
        renderTrayBillsPopup();
      } else if (cleanMode === 'update') {
        const pending = loadPendingDesktopUpdate();
        if (pending && pending.release) {
          cachedDesktopRelease = pending.release;
          if (pending.state && typeof pending.state === 'object') {
            lastUpdateState = { ...lastUpdateState, ...pending.state };
          }
          if (typeof ChangelogEngine !== 'undefined' && typeof ChangelogEngine.upsertGithubReleaseCache === 'function') {
            ChangelogEngine.upsertGithubReleaseCache([pending.release]);
          }
        }
        openDesktopUpdateModal();
        if (!pending || !pending.release) {
          checkDesktopGithubRelease(getDesktopRepoSlug(), { bypassCooldown: true });
        }
        if (typeof lucide !== 'undefined') lucide.createIcons({ root: document.getElementById('desktop-update-modal') });
      }
    } catch (err) {
      console.warn('Gagal merender pop-up tray:', err);
    } finally {
      // Selalu sembunyikan overlay splash agar pop-up tidak pernah tertutup logo saja
      setTraySplashVisible(false, '');
      notifyTrayPopupReady(seq);
    }
  }

  function toggleTrayBalancesShowAll() {
    trayBalancesShowAll = !trayBalancesShowAll;
    renderTrayBalancesPopup();
  }

  let cachedDesktopOAuthStatus = {
    hasCredentials: false,
    hasClientSecret: false,
    hasRefreshToken: false,
    clientId: '',
    email: ''
  };
  let desktopOAuthStatusResolved = false;
  let desktopOAuthStatusPromise = null;

  async function desktopOAuthStatus() {
    if (!isTauriDesktopRuntime()) {
      desktopOAuthStatusResolved = true;
      return cachedDesktopOAuthStatus;
    }
    if (desktopOAuthStatusPromise) {
      return desktopOAuthStatusPromise;
    }
    desktopOAuthStatusPromise = (async () => {
      try {
        const res = await invokeDesktop('desktop_oauth_status');
        if (res && typeof res === 'object') {
          cachedDesktopOAuthStatus = {
            hasCredentials: Boolean(res.hasCredentials),
            hasClientSecret: Boolean(res.hasClientSecret),
            hasRefreshToken: Boolean(res.hasRefreshToken),
            clientId: String(res.clientId || ''),
            email: String(res.email || '')
          };
        }
      } catch (_) {}
      desktopOAuthStatusResolved = true;
      return cachedDesktopOAuthStatus;
    })();
    try {
      return await desktopOAuthStatusPromise;
    } finally {
      desktopOAuthStatusPromise = null;
    }
  }

  async function ensureDesktopOAuthStatusReady() {
    if (!isTauriDesktopRuntime()) {
      desktopOAuthStatusResolved = true;
      return cachedDesktopOAuthStatus;
    }
    if (desktopOAuthStatusResolved) return cachedDesktopOAuthStatus;
    return await desktopOAuthStatus();
  }

  function isDesktopOAuthStatusResolved() {
    return !isTauriDesktopRuntime() || desktopOAuthStatusResolved;
  }

  function getDesktopOAuthStatus() {
    return cachedDesktopOAuthStatus;
  }

  function hasDesktopNativeOAuth() {
    return isTauriDesktopRuntime() && Boolean(cachedDesktopOAuthStatus && cachedDesktopOAuthStatus.hasRefreshToken);
  }

  async function desktopOAuthSignIn({ clientId, clientSecret = '', forceSelectAccount = false } = {}) {
    if (!isTauriDesktopRuntime()) {
      throw new Error('Login OAuth native desktop hanya tersedia pada aplikasi Windows Desktop.');
    }
    const cleanId = String(clientId || '').trim();
    const cleanSecret = String(clientSecret || '').trim();
    const res = await invokeDesktop('desktop_oauth_sign_in', {
      clientId: cleanId,
      clientSecret: cleanSecret || null,
      forceSelectAccount: Boolean(forceSelectAccount)
    });
    if (res && res.accessToken) {
      cachedDesktopOAuthStatus = {
        hasCredentials: true,
        hasClientSecret: Boolean(cleanSecret) || Boolean(cachedDesktopOAuthStatus.hasClientSecret),
        hasRefreshToken: !res.needsReauth,
        clientId: cleanId || cachedDesktopOAuthStatus.clientId,
        email: String(res.email || cachedDesktopOAuthStatus.email || '')
      };
    }
    await desktopOAuthStatus();
    return res;
  }

  async function desktopOAuthGetAccessToken(forceRefresh = false) {
    if (!isTauriDesktopRuntime()) {
      return { accessToken: '', expiresInSec: 0, email: '', needsReauth: true };
    }
    const res = await invokeDesktop('desktop_oauth_get_access_token', {
      forceRefresh: Boolean(forceRefresh)
    });
    if (res && res.needsReauth) {
      cachedDesktopOAuthStatus = Object.assign({}, cachedDesktopOAuthStatus, {
        hasRefreshToken: false
      });
    } else if (res && res.email && !cachedDesktopOAuthStatus.email) {
      cachedDesktopOAuthStatus = Object.assign({}, cachedDesktopOAuthStatus, {
        email: String(res.email)
      });
    }
    return res;
  }

  async function desktopOAuthSignOut(clearCredentials = false) {
    if (!isTauriDesktopRuntime()) return false;
    try {
      await invokeDesktop('desktop_oauth_sign_out', {
        clearCredentials: Boolean(clearCredentials)
      });
    } finally {
      await desktopOAuthStatus();
    }
    return true;
  }

  async function init() {
    const trayMode = getTrayPopupMode();
    activeTrayMode = trayMode;
    if (!isTauriDesktopRuntime()) {
      renderDesktopSettingsUI();
      return;
    }
    try {
      document.documentElement.classList.add('ft-desktop-tauri');
      if (document.body) document.body.classList.add('ft-desktop-tauri');
      if (trayMode) {
        document.documentElement.classList.add('ft-tray-popup', `ft-tray-${trayMode}`);
        if (document.body) document.body.classList.add('ft-tray-popup', `ft-tray-${trayMode}`);
        if (trayMode === 'standby' && typeof lucide !== 'undefined') {
          lucide.createIcons({ root: document.getElementById('tray-popup-splash') });
        }
      }
    } catch (_) {}

    // Sinkronkan warna title bar Windows sesuai tema aktif aplikasi
    const isDarkNow = Boolean(typeof uiPrefs !== 'undefined' ? uiPrefs?.darkMode : document.documentElement.classList.contains('dark'));
    syncWindowTheme(isDarkNow);
    if (!trayMode) {
      const visPromise = invokeDesktop('get_main_window_visible')
        .then((visible) => {
          if (typeof setDesktopMainWindowVisible === 'function') {
            setDesktopMainWindowVisible(Boolean(visible));
          }
        })
        .catch(() => {});
      await Promise.allSettled([visPromise, desktopOAuthStatus()]);
    }

    if (!desktopListenersInitialized) {
      desktopListenersInitialized = true;
      const listen = getTauriListen();
      if (listen) {
        try {
          await listen('desktop-update-progress', (event) => {
            const p = event && event.payload ? event.payload : null;
            if (!p) return;
            updateLocalProgressState({
              status: String(p.status || 'downloading'),
              progressPct: Number(p.progressPct) || 0,
              downloadedBytes: Number(p.downloadedBytes) || 0,
              totalBytes: Number(p.totalBytes) || 0,
              message: String(p.message || ''),
              error: p.status === 'error' ? String(p.message || 'Gagal memperbarui aplikasi.') : '',
              filePath: p.filePath ? String(p.filePath) : lastInstallerPath
            });
          });
        } catch (_) {}
        try {
          await listen('fintrack-tray-show-view', (event) => {
            if (!trayMode) return;
            const p = event?.payload || {};
            showTrayView(String(p.mode || 'standby'), p.darkMode, Number(p.seq) || 0);
          });
        } catch (_) {}
        try {
          await listen('fintrack-open-update-modal', () => {
            if (trayMode) return;
            openDesktopUpdateModal();
            checkDesktopGithubRelease(getDesktopRepoSlug(), { bypassCooldown: true });
          });
        } catch (_) {}
        try {
          await listen('fintrack-tray-open-settings', () => {
            if (trayMode) return;
            if (typeof closeAllOpenModals === 'function') closeAllOpenModals();
            if (typeof switchTab === 'function') {
              switchTab('settings', false);
            }
          });
        } catch (_) {}
        try {
          await listen('fintrack-switch-tab', (event) => {
            if (trayMode) return;
            const targetTab = String(event?.payload || '').trim();
            if (targetTab && typeof switchTab === 'function') {
              switchTab(targetTab, false);
            }
          });
        } catch (_) {}
        try {
          await listen('fintrack-tray-check-update', () => {
            if (trayMode) return;
            checkDesktopGithubRelease(getDesktopRepoSlug(), { fromTray: true, bypassCooldown: true });
          });
        } catch (_) {}
        try {
          await listen('fintrack-data-changed', () => {
            if (!trayMode && lastSelfNotifyDataMs > 0 && (Date.now() - lastSelfNotifyDataMs) < 1200) {
              return;
            }
            reloadCoreStateFromLocalStorage();
            const curTray = getActiveTrayMode();
            if (curTray === 'balances') {
              renderTrayBalancesPopup();
            } else if (curTray === 'bills') {
              renderTrayBillsPopup();
            } else if (!trayMode) {
              if (typeof renderAll === 'function') renderAll();
              if (typeof scheduleCloudAutoPush === 'function') scheduleCloudAutoPush();
            }
          });
        } catch (_) {}
        try {
          await listen('fintrack-theme-changed', (event) => {
            if (typeof event?.payload?.darkMode === 'boolean') {
              document.documentElement.classList.toggle('dark', event.payload.darkMode);
            }
          });
        } catch (_) {}
        try {
          await listen('fintrack-main-visibility', (event) => {
            if (trayMode) return;
            const visible = Boolean(event?.payload?.visible);
            if (typeof setDesktopMainWindowVisible === 'function') {
              setDesktopMainWindowVisible(visible);
            }
          });
        } catch (_) {}
        try {
          await listen('fintrack-system-wake', (event) => {
            if (trayMode) return;
            const reason = String(event?.payload?.reason || 'system_wake');
            if (typeof handleSystemWakeOrDayRollover === 'function') {
              handleSystemWakeOrDayRollover(reason);
            }
          });
        } catch (_) {}
        try {
          await listen('fintrack-daily-sync-state', (event) => {
            if (!trayMode) return;
            const st = event?.payload || {};
            latestTrayDailySyncState = {
              status: String(st.status || 'idle'),
              attempt: Number(st.attempt) || 0,
              maxAttempts: Number(st.maxAttempts) || 5,
              countdownSec: Number(st.countdownSec) || 0
            };
            const isSyncActive = latestTrayDailySyncState.status === 'syncing' || latestTrayDailySyncState.status === 'retrying';
            if (isSyncActive) {
              // Hanya perbarui teks status standby tanpa melepas kelas hidden agar tidak menutupi pop-up aktif
              const sub = document.getElementById('tray-popup-splash-status');
              if (sub && getActiveTrayMode() === 'standby') {
                sub.textContent = latestTrayDailySyncState.status === 'retrying'
                  ? `Menunggu koneksi (${latestTrayDailySyncState.attempt}/${latestTrayDailySyncState.maxAttempts}) · ${latestTrayDailySyncState.countdownSec} dtk...`
                  : 'Menyelaraskan data hari ini...';
                sub.classList.remove('hidden');
              }
            } else {
              setTraySplashVisible(false, '');
              if (getActiveTrayMode() !== 'standby') {
                reloadCoreStateFromLocalStorage();
                const curTray = getActiveTrayMode();
                if (curTray === 'balances') renderTrayBalancesPopup();
                else if (curTray === 'bills') renderTrayBillsPopup();
              }
            }
          });
        } catch (_) {}
      }
    }

    if (trayMode) {
      if (trayMode !== 'standby') {
        showTrayView(trayMode, isDarkNow);
      }
      return;
    }

    renderDesktopSettingsUI();
    if (typeof updateGdriveStatusUI === 'function' && typeof isCloudAuthSessionActive === 'function') {
      updateGdriveStatusUI(isCloudAuthSessionActive());
    }

    if (isAutoDesktopUpdateCheckEnabled() && getDesktopRepoSlug()) {
      setTimeout(() => {
        checkDesktopGithubRelease(getDesktopRepoSlug(), { silent: true, bypassCooldown: true });
      }, 5000);
    }
  }

  const api = {
    isTauriDesktopRuntime,
    getTrayPopupMode,
    getActiveTrayMode,
    showTrayView,
    getDesktopInfo,
    getAutostartEnabled,
    setAutostartEnabled,
    getMinimizeToTray,
    setMinimizeToTray,
    syncWindowTheme,
    openTrayPopup,
    closeCurrentWindow,
    winMinimize,
    winToggleMaximize,
    winIsMaximized,
    winClose,
    notifyDataChanged,
    scheduleNotifyDataChanged,
    showMainWindow,
    checkDesktopGithubRelease,
    downloadAndInstallDesktopUpdate,
    subscribeDesktopUpdateProgress,
    openDesktopInstallerFolder,
    restartDesktopAsAdmin,
    sendDesktopNotification,
    clearDesktopCloudSyncFailureStreak,
    notifyDesktopCloudSyncIssueIfNeeded,
    testDesktopNotification,
    openDesktopExternalUrl,
    getDesktopRepoSlug,
    setDesktopRepoSlug,
    isAutoDesktopUpdateCheckEnabled,
    setAutoDesktopUpdateCheckEnabled,
    formatReleaseNotesHtml,
    openDesktopUpdateModal,
    renderDesktopSettingsUI,
    renderTrayBalancesPopup,
    renderTrayBillsPopup,
    toggleTrayBalancesShowAll,
    handleDesktopAutostartToggle,
    handleDesktopMinimizeToTrayToggle,
    handleDesktopRunAsAdmin,
    handleDesktopOpenFolder,
    handleDesktopOpenBrowser,
    getMainWindowVisible: async () => {
      if (!isTauriDesktopRuntime()) return true;
      try { return Boolean(await invokeDesktop('get_main_window_visible')); } catch (_) { return false; }
    },
    broadcastDailySyncState: (payload) => {
      if (!isTauriDesktopRuntime()) return;
      invokeDesktop('broadcast_daily_sync_state', { payload: payload || {} }).catch(() => {});
    },
    desktopOAuthStatus,
    ensureDesktopOAuthStatusReady,
    isDesktopOAuthStatusResolved,
    getDesktopOAuthStatus,
    hasDesktopNativeOAuth,
    desktopOAuthSignIn,
    desktopOAuthGetAccessToken,
    desktopOAuthSignOut,
    init
  };

  global.isTauriDesktopRuntime = isTauriDesktopRuntime;
  global.DesktopBridge = api;
  global.saveDesktopRepoSetting = function () {
    const inp = document.getElementById('desktop-github-repo-input');
    const val = inp ? inp.value.trim() : '';
    setDesktopRepoSlug(val);
  };
  global.toggleDesktopAutoCheckUpdateSetting = function (checked) {
    setAutoDesktopUpdateCheckEnabled(Boolean(checked));
  };
})(typeof window !== 'undefined' ? window : globalThis);
