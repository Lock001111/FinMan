// ==================== PIN AppLock & File System Access Auto-Backup ====================

// ==================== APP LOCK (PIN) ====================
let appLockConfig = JSON.parse(localStorage.getItem('vf_app_lock_config')) || {
  enabled: false,
  pinHash: '',
  salt: '',
  idleMinutes: 2
};

const APPLOCK_HASH_ALGO_PBKDF2 = 'pbkdf2-v1';
const APPLOCK_PBKDF2_ITERATIONS = 100000;
const APPLOCK_GUARD_KEY = 'vf_applock_guard';
const APPLOCK_MAX_FAILS = 5;
const APPLOCK_BASE_COOLDOWN_MS = 30 * 1000;
const APPLOCK_MAX_COOLDOWN_MS = 5 * 60 * 1000;

let lastUserActionTimestamp = Date.now();
let isAppCurrentlyLocked = false;
let appLockCooldownTimer = null;

function timingSafeEqualStr(a, b) {
  const strA = String(a || '');
  const strB = String(b || '');
  if (strA.length !== strB.length) return false;
  let diff = 0;
  for (let i = 0; i < strA.length; i++) {
    diff |= strA.charCodeAt(i) ^ strB.charCodeAt(i);
  }
  return diff === 0;
}

function getAppLockGuard() {
  try {
    const raw = JSON.parse(localStorage.getItem(APPLOCK_GUARD_KEY) || '{}');
    return {
      fails: Math.max(0, parseInt(raw.fails, 10) || 0),
      lockUntil: Math.max(0, parseInt(raw.lockUntil, 10) || 0)
    };
  } catch (_) {
    return { fails: 0, lockUntil: 0 };
  }
}

function saveAppLockGuard(guard) {
  try {
    localStorage.setItem(APPLOCK_GUARD_KEY, JSON.stringify({
      fails: Math.max(0, guard?.fails || 0),
      lockUntil: Math.max(0, guard?.lockUntil || 0)
    }));
  } catch (_) {}
}

function clearAppLockGuard() {
  try { localStorage.removeItem(APPLOCK_GUARD_KEY); } catch (_) {}
  if (appLockCooldownTimer) {
    clearInterval(appLockCooldownTimer);
    appLockCooldownTimer = null;
  }
  setAppLockFeedback('', false);
}

function setAppLockFeedback(message, disableInputs) {
  const errEl = document.getElementById('applock-error-msg');
  const pinInput = document.getElementById('applock-input-pin');
  const unlockBtn = document.getElementById('applock-unlock-btn');
  if (errEl) {
    if (message) {
      errEl.textContent = message;
      errEl.classList.remove('hidden');
    } else {
      errEl.textContent = '';
      errEl.classList.add('hidden');
    }
  }
  if (pinInput) pinInput.disabled = Boolean(disableInputs);
  if (unlockBtn) unlockBtn.disabled = Boolean(disableInputs);
}

function refreshAppLockCooldownUI() {
  if (appLockCooldownTimer) {
    clearInterval(appLockCooldownTimer);
    appLockCooldownTimer = null;
  }
  const update = () => {
    const guard = getAppLockGuard();
    const remainMs = guard.lockUntil - Date.now();
    if (remainMs > 0) {
      const secs = Math.ceil(remainMs / 1000);
      setAppLockFeedback(`Terlalu banyak percobaan salah. Coba lagi dalam ${secs} detik.`, true);
      return true;
    }
    if (guard.lockUntil > 0) {
      saveAppLockGuard({ fails: guard.fails, lockUntil: 0 });
    }
    setAppLockFeedback('', false);
    const pinInput = document.getElementById('applock-input-pin');
    if (pinInput && isAppCurrentlyLocked) pinInput.focus();
    return false;
  };
  if (update()) {
    appLockCooldownTimer = setInterval(() => {
      if (!update()) {
        clearInterval(appLockCooldownTimer);
        appLockCooldownTimer = null;
      }
    }, 1000);
  }
}

async function hashPinLegacySha256(pin, salt) {
  const enc = new TextEncoder();
  const data = enc.encode(salt + pin);
  const hashBuf = await crypto.subtle.digest("SHA-256", data);
  return btoa(String.fromCharCode(...new Uint8Array(hashBuf)));
}

async function hashPin(pin, salt) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(String(pin)),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: enc.encode(String(salt)),
      iterations: APPLOCK_PBKDF2_ITERATIONS,
      hash: "SHA-256"
    },
    keyMaterial,
    256
  );
  return btoa(String.fromCharCode(...new Uint8Array(derivedBits)));
}

async function verifyStoredAppLockPin(pin, config) {
  if (!config || !config.pinHash) return { valid: false, needsUpgrade: false };
  if (config.hashAlgo === APPLOCK_HASH_ALGO_PBKDF2) {
    const derived = await hashPin(pin, config.salt);
    return { valid: timingSafeEqualStr(derived, config.pinHash), needsUpgrade: false };
  }
  const legacyHash = await hashPinLegacySha256(pin, config.salt);
  const matched = timingSafeEqualStr(legacyHash, config.pinHash);
  return { valid: matched, needsUpgrade: matched };
}

function checkAppLockOnStartup() {
  if (appLockConfig.enabled && appLockConfig.pinHash) {
    lockApp();
  }
  initInactivityListeners();
  renderAppLockSettingsUI();
}

function lockApp() {
  isAppCurrentlyLocked = true;
  if (typeof closeInAppNumpad === 'function') {
    closeInAppNumpad(false, false);
  }
  const overlay = document.getElementById('app-lock-overlay');
  const pinInput = document.getElementById('applock-input-pin');
  if (overlay) overlay.classList.remove('hidden');
  refreshAppLockCooldownUI();
  if (pinInput && !pinInput.disabled) {
    pinInput.value = '';
    setTimeout(() => pinInput.focus(), 100);
  }
  lucide.createIcons();
}

async function verifyUnlockPin() {
  const guard = getAppLockGuard();
  if (guard.lockUntil > Date.now()) {
    refreshAppLockCooldownUI();
    return;
  }

  const input = document.getElementById('applock-input-pin')?.value.trim();
  if (!input) return;

  const unlockBtn = document.getElementById('applock-unlock-btn');
  if (unlockBtn) unlockBtn.disabled = true;

  try {
    const result = await verifyStoredAppLockPin(input, appLockConfig);
    if (result.valid) {
      clearAppLockGuard();
      if (result.needsUpgrade) {
        const newSalt = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
        const upgradedHash = await hashPin(input, newSalt);
        appLockConfig.salt = newSalt;
        appLockConfig.pinHash = upgradedHash;
        appLockConfig.hashAlgo = APPLOCK_HASH_ALGO_PBKDF2;
        localStorage.setItem('vf_app_lock_config', JSON.stringify(appLockConfig));
        if (typeof persistState === 'function') persistState(true);
      }
      isAppCurrentlyLocked = false;
      document.getElementById('app-lock-overlay')?.classList.add('hidden');
      lastUserActionTimestamp = Date.now();
    } else {
      const nextFails = guard.fails + 1;
      if (nextFails >= APPLOCK_MAX_FAILS) {
        const exponent = nextFails - APPLOCK_MAX_FAILS;
        const cooldownMs = Math.min(APPLOCK_MAX_COOLDOWN_MS, APPLOCK_BASE_COOLDOWN_MS * Math.pow(2, exponent));
        saveAppLockGuard({ fails: nextFails, lockUntil: Date.now() + cooldownMs });
        refreshAppLockCooldownUI();
      } else {
        saveAppLockGuard({ fails: nextFails, lockUntil: 0 });
        const remaining = APPLOCK_MAX_FAILS - nextFails;
        setAppLockFeedback(`PIN salah. Sisa ${remaining} percobaan sebelum jeda pengaman.`, false);
      }
      const pinInput = document.getElementById('applock-input-pin');
      if (pinInput) {
        pinInput.value = '';
        if (!pinInput.disabled) pinInput.focus();
      }
    }
  } finally {
    if (unlockBtn && getAppLockGuard().lockUntil <= Date.now()) {
      unlockBtn.disabled = false;
    }
  }
}

function initInactivityListeners() {
  const resetIdle = () => { lastUserActionTimestamp = Date.now(); };
  ['mousedown', 'mousemove', 'keydown', 'touchstart', 'scroll', 'click'].forEach(evt => {
    window.addEventListener(evt, resetIdle, { passive: true });
  });

  setInterval(() => {
    if (appLockConfig.enabled && appLockConfig.pinHash && !isAppCurrentlyLocked) {
      const timeoutMs = (appLockConfig.idleMinutes || 2) * 60 * 1000;
      if (Date.now() - lastUserActionTimestamp >= timeoutMs) {
        lockApp();
      }
    }
  }, 5000);
}

async function verifyGoogleAccountForPinReset(accessToken) {
  if (!accessToken) {
    showAppAlert("Autentikasi akun Google gagal.");
    return;
  }
  try {
    const expectedPid = localStorage.getItem('vf_gdrive_owner_pid') || '';
    const expectedEmail = (localStorage.getItem('vf_gdrive_owner_email') || '').toLowerCase();

    const aboutRes = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,permissionId)', {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    const aboutData = aboutRes.ok ? await aboutRes.json() : null;
    const curPid = aboutData?.user?.permissionId ? String(aboutData.user.permissionId) : '';
    const curEmail = aboutData?.user?.emailAddress ? String(aboutData.user.emailAddress).toLowerCase() : '';

    if (expectedPid && curPid && curPid !== expectedPid) {
      showAppAlert("Akun Google yang dipilih tidak cocok dengan pemilik sinkronisasi Cloud di perangkat ini.");
      return;
    }
    if (!expectedPid && expectedEmail && curEmail && curEmail !== expectedEmail) {
      showAppAlert("Email Google yang dipilih tidak cocok dengan akun sinkronisasi Cloud di perangkat ini.");
      return;
    }
    if (!expectedPid && !expectedEmail) {
      // Belum ada cache identitas pemilik lokal -> pastikan akun Google ini memiliki file cadangan FinTrack
      const q = encodeURIComponent("(name='katalog_keuangan_secure.backup' or name='fintrack_encrypted_backup.json') and 'appDataFolder' in parents and trashed=false");
      const filesRes = await fetch(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id)`, {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      const filesData = filesRes.ok ? await filesRes.json() : null;
      if (!filesData || !Array.isArray(filesData.files) || filesData.files.length === 0) {
        showAppAlert("Akun Google ini tidak memiliki cadangan FinTrack maupun catatan kepemilikan di perangkat ini.");
        return;
      }
      if (curPid) localStorage.setItem('vf_gdrive_owner_pid', curPid);
      if (curEmail) localStorage.setItem('vf_gdrive_owner_email', curEmail);
    }

    openModal('applock-reset-modal');
    lucide.createIcons();
  } catch (_) {
    showAppAlert("Gagal memverifikasi kepemilikan akun Google.");
  }
}

async function forgotPinViaGoogle() {
  if (typeof NativeBridge !== 'undefined' && NativeBridge.isAndroidNative()) {
    try {
      const res = await NativeBridge.nativeGoogleSignIn(true);
      await verifyGoogleAccountForPinReset(res?.accessToken || '');
    } catch (err) {
      const msg = String(err?.message || err || '');
      if (!msg.toLowerCase().includes('batal')) {
        showAppAlert("Autentikasi akun Google Android gagal: " + msg);
      }
    }
    return;
  }

  const isTauriWin = typeof DesktopBridge !== 'undefined'
    && typeof DesktopBridge.isTauriDesktopRuntime === 'function'
    && DesktopBridge.isTauriDesktopRuntime();
  if (isTauriWin) {
    if (typeof DesktopBridge.ensureDesktopOAuthStatusReady === 'function') {
      try { await DesktopBridge.ensureDesktopOAuthStatusReady(); } catch (_) {}
    }
    const oauthSt = typeof DesktopBridge.getDesktopOAuthStatus === 'function'
      ? DesktopBridge.getDesktopOAuthStatus()
      : null;
    const desktopClientId = String(localStorage.getItem('vf_gdrive_client_id') || oauthSt?.clientId || '').trim();
    if (!desktopClientId) {
      showAppAlert("Aplikasi belum terhubung dengan Google Client ID di Pengaturan.");
      return;
    }
    const canUseDesktopNative = typeof DesktopBridge.desktopOAuthSignIn === 'function'
      && Boolean(oauthSt?.hasClientSecret || oauthSt?.hasCredentials || oauthSt?.hasRefreshToken);
    if (canUseDesktopNative) {
      try {
        const res = await DesktopBridge.desktopOAuthSignIn({
          clientId: desktopClientId,
          forceSelectAccount: true
        });
        await verifyGoogleAccountForPinReset(res?.accessToken || '');
      } catch (err) {
        const msg = String(err?.message || err || '');
        if (!msg.toLowerCase().includes('dibatalkan')) {
          showAppAlert("Verifikasi akun Google Desktop gagal: " + msg);
        }
      }
      return;
    }
  }

  const clientId = localStorage.getItem('vf_gdrive_client_id');
  if (!clientId) {
    showAppAlert("Aplikasi belum terhubung dengan Google Client ID di Pengaturan.");
    return;
  }

  if (typeof google === 'undefined' || !google.accounts || !google.accounts.oauth2) {
    showAppAlert("Pustaka Google API belum termuat. Periksa koneksi internet Anda.");
    return;
  }

  const tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: 'https://www.googleapis.com/auth/drive.appdata',
    callback: async (res) => {
      if (res && res.error) {
        showAppAlert(
          `Verifikasi Google gagal (${res.error}).` +
          (isTauriWin ? '\n\nUntuk Windows Desktop: isi Client Secret Desktop app (GOCSPX-...) di Pengaturan, atau pastikan http://localhost:14200 terdaftar di Authorized JavaScript origins pada Google Cloud Console.' : '')
        );
        return;
      }
      await verifyGoogleAccountForPinReset(res?.access_token || '');
    },
    error_callback: (err) => {
      const t = String(err?.type || 'auth_failed');
      if (t !== 'popup_closed') {
        showAppAlert(
          `Pop-up verifikasi Google gagal (${t}).` +
          (isTauriWin ? '\n\nUntuk Windows Desktop: isi Client Secret Desktop app (GOCSPX-...) di Pengaturan, atau pastikan http://localhost:14200 terdaftar di Authorized JavaScript origins pada Google Cloud Console.' : '')
        );
      }
    }
  });
  tokenClient.requestAccessToken({ prompt: 'select_account' });
}

async function submitResetNewPin() {
  const newPin = document.getElementById('reset-new-pin-val')?.value.trim();
  if (!newPin || newPin.length < 4) {
    showAppAlert("PIN minimal 4 angka.");
    return;
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const saltB64 = btoa(String.fromCharCode(...salt));
  const hashed = await hashPin(newPin, saltB64);

  appLockConfig.enabled = true;
  appLockConfig.salt = saltB64;
  appLockConfig.pinHash = hashed;
  appLockConfig.hashAlgo = APPLOCK_HASH_ALGO_PBKDF2;
  clearAppLockGuard();
  localStorage.setItem('vf_app_lock_config', JSON.stringify(appLockConfig));
  if (typeof persistState === 'function') persistState(true);

  closeModal('applock-reset-modal');
  document.getElementById('app-lock-overlay')?.classList.add('hidden');
  isAppCurrentlyLocked = false;
  renderAppLockSettingsUI();
  showAppAlert("PIN berhasil direset! Aplikasi telah terbuka.");
}

function renderAppLockSettingsUI() {
  const chk = document.getElementById('applock-toggle');
  const badge = document.getElementById('applock-status-badge');
  const detail = document.getElementById('applock-settings-detail');
  const disabledInfo = document.getElementById('applock-disabled-info');
  const select = document.getElementById('applock-timeout-select');

  if (chk) chk.checked = appLockConfig.enabled;
  if (select) select.value = String(appLockConfig.idleMinutes || 2);

  if (appLockConfig.enabled) {
    if (badge) {
      badge.textContent = 'Aktif';
      badge.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200/80 whitespace-nowrap shrink-0';
    }
    if (detail) detail.classList.remove('hidden');
    if (disabledInfo) disabledInfo.classList.add('hidden');
  } else {
    if (badge) {
      badge.textContent = 'Nonaktif';
      badge.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200/80 whitespace-nowrap shrink-0';
    }
    if (detail) detail.classList.add('hidden');
    if (disabledInfo) disabledInfo.classList.remove('hidden');
  }
}

async function toggleAppLockEnable() {
  const isChecked = document.getElementById('applock-toggle')?.checked;
  if (isChecked && !appLockConfig.pinHash) {
    const pin = await showAppPrompt("Buat 4-6 angka PIN pengaman aplikasi:", {
      title: 'Pasang PIN AppLock',
      inputType: 'password',
      maxLength: 6,
      placeholder: '••••••'
    });
    if (pin === null) {
      document.getElementById('applock-toggle').checked = false;
      return;
    }
    if (pin.trim().length < 4) {
      showAppAlert("PIN minimal 4 angka.");
      document.getElementById('applock-toggle').checked = false;
      return;
    }
    const salt = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
    appLockConfig.pinHash = await hashPin(pin.trim(), salt);
    appLockConfig.salt = salt;
    appLockConfig.hashAlgo = APPLOCK_HASH_ALGO_PBKDF2;
  }
  appLockConfig.enabled = isChecked;
  localStorage.setItem('vf_app_lock_config', JSON.stringify(appLockConfig));
  renderAppLockSettingsUI();
  if (typeof persistState === 'function') persistState(true);
}

async function saveAppLockPin() {
  const pin = document.getElementById('applock-new-pin')?.value.trim();
  if (!pin || pin.length < 4) {
    showAppAlert("PIN minimal 4 angka.");
    return;
  }
  const salt = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  appLockConfig.pinHash = await hashPin(pin, salt);
  appLockConfig.salt = salt;
  appLockConfig.hashAlgo = APPLOCK_HASH_ALGO_PBKDF2;
  appLockConfig.enabled = true;
  clearAppLockGuard();
  localStorage.setItem('vf_app_lock_config', JSON.stringify(appLockConfig));
  setVal('applock-new-pin', '');
  renderAppLockSettingsUI();
  if (typeof persistState === 'function') persistState(true);
  showAppAlert("PIN pengunci aplikasi berhasil diperbarui!", 'PIN Diperbarui');
}

function updateAppLockTimeout() {
  const mins = parseInt(document.getElementById('applock-timeout-select')?.value) || 2;
  appLockConfig.idleMinutes = mins;
  localStorage.setItem('vf_app_lock_config', JSON.stringify(appLockConfig));
  if (typeof persistState === 'function') persistState(true);
}

// ==================== FILE SYSTEM ACCESS (AUTO BACKUP LOKAL) ====================
let fsFileHandle = null;
let fsDebounceTimer = null;
let isFsFirstRun = true;

const IDB_NAME = 'VF_FS_STORE';
const IDB_TABLE = 'handles';

function openIDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_TABLE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveIDBHandle(handle) {
  try {
    const db = await openIDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_TABLE, 'readwrite');
      tx.objectStore(IDB_TABLE).put(handle, 'fsAutoBackup');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch(e) { console.warn('IDB Save failed', e); }
}

async function getIDBHandle() {
  try {
    const db = await openIDB();
    return new Promise((resolve) => {
      const tx = db.transaction(IDB_TABLE, 'readonly');
      const req = tx.objectStore(IDB_TABLE).get('fsAutoBackup');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
  } catch(e) { return null; }
}

async function deleteIDBHandle() {
  try {
    const db = await openIDB();
    return new Promise((resolve) => {
      const tx = db.transaction(IDB_TABLE, 'readwrite');
      tx.objectStore(IDB_TABLE).delete('fsAutoBackup');
      tx.oncomplete = () => resolve();
    });
  } catch(e) {}
}

async function verifyFsPermission(handle, withPrompt = false) {
  if (!handle) return false;
  const opts = { mode: 'readwrite' };
  if ((await handle.queryPermission(opts)) === 'granted') return true;
  if (withPrompt) {
    if ((await handle.requestPermission(opts)) === 'granted') return true;
  }
  return false;
}

async function initFsAutoBackup() {
  if (typeof NativeBridge !== 'undefined' && NativeBridge.isAndroidNative()) {
    if (fsBackupConfig.enabled) {
      setText('fs-target-display', fsBackupConfig.fileName || 'Documents/FinTrack/autobackup_keuangan.backup');
      updateFsStatusUI(true);
    } else {
      updateFsStatusUI(false);
    }
    return;
  }

  if (!('showSaveFilePicker' in window)) {
    setText('fs-status-badge', 'Tidak Didukung Browser');
    const badge = document.getElementById('fs-status-badge');
    if (badge) badge.className = 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-500 border border-slate-300 shrink-0';
    return;
  }

  fsFileHandle = await getIDBHandle();
  if (fsFileHandle && fsBackupConfig.enabled) {
    setText('fs-target-display', fsBackupConfig.fileName || fsFileHandle.name || 'autobackup_keuangan.backup');
    const hasPerm = await verifyFsPermission(fsFileHandle, false);
    updateFsStatusUI(hasPerm);
  } else {
    updateFsStatusUI(false);
  }
}

function updateFsStatusUI(isGranted) {
  const badge = document.getElementById('fs-status-badge');
  const btnDisconnect = document.getElementById('btn-fs-disconnect');
  const btnConnect = document.getElementById('btn-fs-connect');
  const delaySelect = document.getElementById('fs-delay-select');
  const targetDisp = document.getElementById('fs-target-display');
  const syncLabel = document.getElementById('fs-last-sync-label');

  const isNative = typeof NativeBridge !== 'undefined' && NativeBridge.isAndroidNative();
  const isFsSupported = isNative || (typeof window !== 'undefined' && 'showSaveFilePicker' in window);
  const targetName = fsFileHandle?.name || fsBackupConfig.fileName || (isNative ? 'Documents/FinTrack/autobackup_keuangan.backup' : 'autobackup_keuangan.backup');

  if (btnConnect) btnConnect.disabled = !isFsSupported;
  if (delaySelect) delaySelect.disabled = !isFsSupported;

  if (!isFsSupported) {
    if (targetDisp) {
      targetDisp.textContent = '(Browser ini tidak mendukung File System Access API)';
      targetDisp.classList.add('text-slate-400');
      targetDisp.classList.remove('text-emerald-700', 'font-bold');
    }
    if (badge) {
      badge.textContent = 'Tidak Didukung Browser Ini';
      badge.className = 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-500 border border-slate-300 shrink-0';
    }
    if (btnDisconnect) btnDisconnect.classList.add('hidden');
    if (btnConnect) {
      btnConnect.innerHTML = `<i data-lucide="folder-open" class="w-4 h-4"></i> Tidak Didukung di Browser Ini`;
    }
  } else if ((isNative || fsFileHandle) && fsBackupConfig.enabled) {
    if (targetDisp) {
      targetDisp.textContent = isNative ? `📱 ${targetName}` : `📁 File Explorer: ${targetName}`;
      targetDisp.classList.remove('text-slate-400');
      targetDisp.classList.add('text-emerald-700', 'font-bold');
    }

    if (btnDisconnect) btnDisconnect.classList.remove('hidden');
    if (btnConnect) btnConnect.innerHTML = isNative
      ? `<i data-lucide="refresh-cw" class="w-4 h-4"></i> Simpan Ulang ke Documents/FinTrack`
      : `<i data-lucide="refresh-cw" class="w-4 h-4"></i> Ganti Berkas File Explorer`;

    if (isGranted) {
      if (badge) {
        badge.textContent = 'Terhubung & Aktif';
        badge.className = 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 shrink-0';
      }
    } else {
      if (badge) {
        badge.textContent = 'Perlu Izin Buka';
        badge.className = 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300 shrink-0';
      }
    }
  } else {
    if (targetDisp) {
      targetDisp.textContent = '(Belum ada file dipilih)';
      targetDisp.classList.add('text-slate-400');
      targetDisp.classList.remove('text-emerald-700', 'font-bold');
    }
    if (badge) {
      badge.textContent = 'Belum Terhubung';
      badge.className = 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-white text-slate-500 border border-slate-300 shrink-0';
    }
    if (btnDisconnect) btnDisconnect.classList.add('hidden');
    if (btnConnect) btnConnect.innerHTML = isNative
      ? `<i data-lucide="folder-open" class="w-4 h-4"></i> Aktifkan Auto-Backup Documents/FinTrack`
      : `<i data-lucide="folder-open" class="w-4 h-4"></i> Hubungkan Berkas di File Explorer`;
  }

  if (syncLabel) {
    if (fsBackupConfig.lastSynced) {
      const t = new Date(fsBackupConfig.lastSynced).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' });
      syncLabel.textContent = `Sinkronisasi Terakhir: ${t}`;
    } else {
      syncLabel.textContent = 'Sinkronisasi Terakhir: Belum pernah';
    }
  }
  lucide.createIcons();
}

async function connectFsTarget() {
  if (typeof NativeBridge !== 'undefined' && NativeBridge.isAndroidNative()) {
    try {
      fsBackupConfig.enabled = true;
      fsBackupConfig.fileName = 'Documents/FinTrack/autobackup_keuangan.backup';
      isFsFirstRun = false;
      await writeFsAutoBackupFile();
      persistState(false);
      updateFsStatusUI(true);
      showAppAlert('Auto-Backup otomatis aktif di folder Documents/FinTrack/autobackup_keuangan.backup pada perangkat Android Anda.', 'Auto-Backup Android Aktif');
    } catch (err) {
      console.error(err);
      showAppAlert('Gagal menulis cadangan otomatis ke penyimpanan Android.');
    }
    return;
  }

  if (!('showSaveFilePicker' in window)) {
    showAppAlert('Fitur File System Access API memerlukan browser Chromium (Chrome, Edge, Opera, Brave).');
    return;
  }
  try {
    const handle = await window.showSaveFilePicker({
      suggestedName: 'autobackup_keuangan.backup',
      types: [{
        description: 'Backup File (*.backup)',
        accept: { 'application/octet-stream': ['.backup'] }
      }]
    });

    fsFileHandle = handle;
    fsBackupConfig.enabled = true;
    fsBackupConfig.fileName = handle.name;
    await saveIDBHandle(handle);
    isFsFirstRun = false;

    await writeFsAutoBackupFile();
    persistState(false);
    updateFsStatusUI(true);
    showAppAlert(`Berhasil terhubung ke "${handle.name}".`, 'Auto-Backup Terhubung');
  } catch(err) {
    if (err.name !== 'AbortError') {
      console.error(err);
      showAppAlert('Gagal menghubungkan file di File Explorer.');
    }
  }
}

async function disconnectFsTarget() {
  if (await showAppConfirm('Putuskan sinkronisasi otomatis ke penyimpanan perangkat? Berkas cadangan Anda tidak akan dihapus.', 'Putuskan Auto-Backup')) {
    fsFileHandle = null;
    fsBackupConfig.enabled = false;
    fsBackupConfig.fileName = '';
    await deleteIDBHandle();
    persistState(false);
    updateFsStatusUI(false);
  }
}

function updateFsConfig() {
  const sel = document.getElementById('fs-delay-select');
  if (sel) {
    fsBackupConfig.delaySeconds = parseInt(sel.value) || 60;
    persistState(true);
  }
}

async function writeFsAutoBackupFile() {
  if (!fsBackupConfig.enabled) return;

  if (typeof NativeBridge !== 'undefined' && NativeBridge.isAndroidNative()) {
    try {
      const payload = buildBackupPayload();
      await NativeBridge.writeNativeAutoBackup(payload);
      fsBackupConfig.lastSynced = new Date().toISOString();
      isFsFirstRun = false;
      updateFsStatusUI(true);
    } catch (err) {
      console.warn('Gagal menulis auto-backup Android:', err);
      updateFsStatusUI(false);
    }
    return;
  }

  if (!fsFileHandle) return;
  try {
    const hasPerm = await verifyFsPermission(fsFileHandle, isFsFirstRun);
    if (!hasPerm) {
      updateFsStatusUI(false);
      return;
    }

    const payload = buildBackupPayload();
    const writable = await fsFileHandle.createWritable();
    await writable.write(JSON.stringify(payload, null, 2));
    await writable.close();

    fsBackupConfig.lastSynced = new Date().toISOString();
    isFsFirstRun = false;
    updateFsStatusUI(true);
  } catch(err) {
    console.warn('Gagal menulis berkas auto-backup ke File Explorer:', err);
    updateFsStatusUI(false);
  }
}

function scheduleFsAutoBackup() {
  const isNative = typeof NativeBridge !== 'undefined' && NativeBridge.isAndroidNative();
  if ((!isNative && !fsFileHandle) || !fsBackupConfig.enabled) return;
  if (fsDebounceTimer) clearTimeout(fsDebounceTimer);
  const delayMs = isFsFirstRun ? 5000 : (fsBackupConfig.delaySeconds || 60) * 1000;

  fsDebounceTimer = setTimeout(async () => {
    await writeFsAutoBackupFile();
  }, delayMs);
}
