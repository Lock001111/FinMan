// ==================== E2EE Encryption & Google Drive Cloud Sync / Conflict Resolution ====================

	// ==================== E2EE & GOOGLE DRIVE CLOUD SYNC ====================
let gdriveAccessToken = null;
let gdriveTokenClient = null;
let autoSyncPushTimer = null;
let cachedCloudFileId = null;
let pendingConflictPayload = null;
const CLOUD_PUSH_DEBOUNCE_MS = 2500;
let isCloudPushInFlight = false;
let isAutoPullInFlight = false;
let pendingTokenRefreshPromise = null;
let pendingCloudPushPin = null;
let pendingCloudPushForce = false;

function stableSerializeForSync(val) {
  if (val === null || val === undefined) return 'null';
  if (typeof val !== 'object') return JSON.stringify(val);
  if (Array.isArray(val)) return '[' + val.map(v => stableSerializeForSync(v)).join(',') + ']';
  const keys = Object.keys(val).sort();
  return '{' + keys.map(k => JSON.stringify(k) + ':' + stableSerializeForSync(val[k])).join(',') + '}';
}

function getComparableBackupConfig(cfg) {
  const c = Object.assign({}, defaultBackupConfig, cfg || {});
  return {
    frequency: c.frequency,
    retention: c.retention,
    retentionLimit: c.retentionLimit
  };
}

function getComparableSettingPrefs(raw) {
  const norm = typeof normalizeSettingPrefs === 'function'
    ? normalizeSettingPrefs(raw)
    : (raw || {});
  return {
    fsBackupDelaySeconds: Number(norm.fsBackupDelaySeconds || 60)
  };
}

function getComparableUiPrefs(raw) {
  const norm = typeof normalizeUiPrefs === 'function'
    ? normalizeUiPrefs(raw)
    : (raw || {});
  return {
    accentTheme: norm.accentTheme || 'emerald',
    dashboardPieMode: norm.dashboardPieMode === 'compare_bar' ? 'compare_bar' : 'donut',
    customPaydayDate: Number(norm.customPaydayDate || 1),
    dismissedTemplateSuggestions: Array.isArray(norm.dismissedTemplateSuggestions) ? norm.dismissedTemplateSuggestions : [],
    dashboardLayout: Array.isArray(norm.dashboardLayout) ? norm.dashboardLayout : []
  };
}

function buildCloudDataFingerprint(payload) {
  const d = payload?.data || {};
  const normalized = {
    accounts: d.accounts || [],
    categories: d.categories || [],
    transactions: d.transactions || [],
    budgets: d.budgets || {},
    budgetHistory: d.budgetHistory || [],
    recurringBills: d.recurringBills || [],
    customParameters: d.customParameters || [],
    backupConfig: getComparableBackupConfig(d.backupConfig),
    isNetWorthHidden: Boolean(d.isNetWorthHidden),
    isBillsHidden: Boolean(d.isBillsHidden),
    dashPrivacy: Object.assign({ income: true, expense: false, savings: true }, d.dashPrivacy || {}),
    txPreferences: Object.assign({}, defaultTxPreferences, d.txPreferences || {}),
    savingsGoals: Array.isArray(d.savingsGoals) ? d.savingsGoals : [],
    txTemplates: Array.isArray(d.txTemplates) ? d.txTemplates : [],
    investmentAssets: Array.isArray(d.investmentAssets) ? d.investmentAssets : [],
    uiPrefs: getComparableUiPrefs(d.uiPrefs),
    appLockConfig: typeof normalizeAppLockConfig === 'function'
      ? normalizeAppLockConfig(d.appLockConfig)
      : (d.appLockConfig || { enabled: false, pinHash: '', salt: '', idleMinutes: 2 }),
    settingPrefs: getComparableSettingPrefs(d.settingPrefs)
  };
  const str = stableSerializeForSync(normalized);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (ch + i) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${str.length}:${h1.toString(16)}:${h2.toString(16)}`;
}

function hasLocalUnsyncedChanges() {
  if (localStorage.getItem('vf_data_restored_offline') === 'true') return true;
  const lastSyncTime = parseInt(localStorage.getItem('vf_last_sync_timestamp') || '0', 10);
  const localModifiedTime = parseInt(localStorage.getItem('vf_local_modified_timestamp') || '0', 10);
  if (lastSyncTime > 0) return localModifiedTime > lastSyncTime;
  return localModifiedTime > 0;
}

function computeNonTxConflicts(cloudPayload) {
  const cd = cloudPayload?.data || {};
  const diffs = [];

  const summarizeArrayDiff = (key, label, localArrRaw, cloudArrRaw, idFn, nameFn, formatDiffFn) => {
    const localArr = Array.isArray(localArrRaw) ? localArrRaw : [];
    const cloudArr = Array.isArray(cloudArrRaw) ? cloudArrRaw : [];
    if (stableSerializeForSync(localArr) === stableSerializeForSync(cloudArr)) return;

    const localMap = new Map();
    const cloudMap = new Map();
    localArr.forEach((item, idx) => localMap.set(String(idFn(item, idx)), item));
    cloudArr.forEach((item, idx) => cloudMap.set(String(idFn(item, idx)), item));

    const added = [];
    const removed = [];
    const modified = [];

    localMap.forEach((lItem, id) => {
      if (!cloudMap.has(id)) {
        added.push(nameFn(lItem));
      } else {
        const cItem = cloudMap.get(id);
        if (stableSerializeForSync(lItem) !== stableSerializeForSync(cItem)) {
          const modDesc = formatDiffFn ? formatDiffFn(lItem, cItem) : '';
          modified.push(modDesc ? `${nameFn(lItem)} (${modDesc})` : nameFn(lItem));
        }
      }
    });
    cloudMap.forEach((cItem, id) => {
      if (!localMap.has(id)) {
        removed.push(nameFn(cItem));
      }
    });

    const parts = [];
    const formatList = (prefix, list) => {
      if (list.length === 0) return '';
      const shown = list.slice(0, 3).join(', ');
      const extra = list.length > 3 ? ` +${list.length - 3} lainnya` : '';
      return `${prefix}: ${shown}${extra}`;
    };
    if (added.length) parts.push(formatList('Hanya di Lokal', added));
    if (removed.length) parts.push(formatList('Hanya di Cloud', removed));
    if (modified.length) parts.push(formatList('Diubah', modified));

    diffs.push({
      key,
      label,
      detail: parts.length > 0
        ? parts.join(' • ')
        : `Urutan/struktur berbeda (Lokal: ${localArr.length} • Cloud: ${cloudArr.length})`
    });
  };

  summarizeArrayDiff(
    'accounts',
    'Rekening & Saldo Awal',
    accounts,
    cd.accounts || [],
    (a, idx) => a?.id || idx,
    (a) => a?.name || 'Rekening',
    (l, c) => {
      const ch = [];
      if (Number(l.initialBalance || 0) !== Number(c.initialBalance || 0)) {
        ch.push(`Saldo Awal ${formatCurrency(l.initialBalance || 0)} vs ${formatCurrency(c.initialBalance || 0)}`);
      }
      if (Boolean(l.isArchived) !== Boolean(c.isArchived)) {
        ch.push(l.isArchived ? 'Diarsipkan di Lokal' : 'Aktif di Lokal');
      }
      if (Boolean(l.isHidden) !== Boolean(c.isHidden)) ch.push('Privasi Saldo');
      if (l.showOnDashboard !== c.showOnDashboard) ch.push('Tampil Dashboard');
      if (l.type !== c.type) ch.push(`Tipe ${l.type} vs ${c.type}`);
      return ch.join(', ');
    }
  );

  summarizeArrayDiff(
    'categories',
    'Kategori & Subkategori',
    categories,
    cd.categories || [],
    (c, idx) => c?.id || idx,
    (c) => c?.name || 'Kategori',
    (l, c) => {
      const ch = [];
      if (stableSerializeForSync(l.subcategories || []) !== stableSerializeForSync(c.subcategories || [])) {
        ch.push(`Subkategori ${(l.subcategories || []).length} vs ${(c.subcategories || []).length}`);
      }
      if (l.expenseClass !== c.expenseClass) ch.push(`Klasifikasi ${l.expenseClass || '-'} vs ${c.expenseClass || '-'}`);
      if (l.type !== c.type) ch.push(`Tipe ${l.type} vs ${c.type}`);
      return ch.join(', ');
    }
  );

  // Anggaran & Riwayat Anggaran
  const localBudgets = budgets || {};
  const cloudBudgets = cd.budgets || {};
  const localHist = Array.isArray(budgetHistory) ? budgetHistory : [];
  const cloudHist = Array.isArray(cd.budgetHistory) ? cd.budgetHistory : [];
  if (stableSerializeForSync(localBudgets) !== stableSerializeForSync(cloudBudgets) || stableSerializeForSync(localHist) !== stableSerializeForSync(cloudHist)) {
    const allBKeys = new Set([...Object.keys(localBudgets), ...Object.keys(cloudBudgets)]);
    const bChanges = [];
    allBKeys.forEach(k => {
      if (stableSerializeForSync(localBudgets[k]) !== stableSerializeForSync(cloudBudgets[k])) {
        const catObj = categories.find(c => c.id === k) || (cd.categories || []).find(c => c.id === k);
        bChanges.push(catObj ? catObj.name : k);
      }
    });
    const parts = [];
    if (bChanges.length > 0) parts.push(`Limit Anggaran: ${bChanges.slice(0, 3).join(', ')}${bChanges.length > 3 ? ` +${bChanges.length - 3} lainnya` : ''}`);
    if (stableSerializeForSync(localHist) !== stableSerializeForSync(cloudHist)) parts.push(`Riwayat Anggaran (Lokal: ${localHist.length} • Cloud: ${cloudHist.length})`);
    diffs.push({
      key: 'budgets',
      label: 'Anggaran & Riwayat',
      detail: parts.join(' • ') || `Lokal: ${Object.keys(localBudgets).length} • Cloud: ${Object.keys(cloudBudgets).length}`
    });
  }

  summarizeArrayDiff(
    'recurringBills',
    'Tagihan & Reminder',
    recurringBills,
    cd.recurringBills || [],
    (r, idx) => r?.id || idx,
    (r) => r?.name || 'Reminder',
    (l, c) => {
      const ch = [];
      if (Number(l.amount || 0) !== Number(c.amount || 0)) ch.push(`${formatCurrency(l.amount || 0)} vs ${formatCurrency(c.amount || 0)}`);
      if ((l.customDueDate || '') !== (c.customDueDate || '')) ch.push(`Jatuh Tempo ${l.customDueDate || '-'} vs ${c.customDueDate || '-'}`);
      if (l.cycleType !== c.cycleType) ch.push(`Siklus ${l.cycleType} vs ${c.cycleType}`);
      if (Boolean(l.notify) !== Boolean(c.notify)) ch.push('Status Notif');
      return ch.join(', ');
    }
  );

  summarizeArrayDiff(
    'customParameters',
    'Parameter Custom Transaksi',
    customParameters,
    cd.customParameters || [],
    (p, idx) => p?.id || `${p?.categoryId}:${p?.subcategory}` || idx,
    (p) => p?.subcategory || 'Parameter'
  );

  summarizeArrayDiff(
    'savingsGoals',
    'Target Tabungan (Sinking Funds)',
    savingsGoals,
    Array.isArray(cd.savingsGoals) ? cd.savingsGoals : [],
    (g, idx) => g?.id || idx,
    (g) => g?.name || 'Target',
    (l, c) => {
      const ch = [];
      if (Number(l.currentAmount || 0) !== Number(c.currentAmount || 0)) {
        ch.push(`Terkumpul ${formatCurrency(l.currentAmount || 0)} vs ${formatCurrency(c.currentAmount || 0)}`);
      }
      if (Number(l.targetAmount || 0) !== Number(c.targetAmount || 0)) {
        ch.push(`Target ${formatCurrency(l.targetAmount || 0)} vs ${formatCurrency(c.targetAmount || 0)}`);
      }
      return ch.join(', ');
    }
  );

  summarizeArrayDiff(
    'txTemplates',
    'Template Transaksi Cepat',
    txTemplates,
    Array.isArray(cd.txTemplates) ? cd.txTemplates : [],
    (t, idx) => t?.id || idx,
    (t) => t?.name || 'Template',
    (l, c) => {
      const ch = [];
      if (Number(l.amount || 0) !== Number(c.amount || 0)) ch.push(`${formatCurrency(l.amount || 0)} vs ${formatCurrency(c.amount || 0)}`);
      if (Boolean(l.promptCustomParam !== false) !== Boolean(c.promptCustomParam !== false)) ch.push('Pop-up Param');
      return ch.join(', ');
    }
  );

  summarizeArrayDiff(
    'investmentAssets',
    'Portofolio Aset Non-Likuid',
    investmentAssets,
    Array.isArray(cd.investmentAssets) ? cd.investmentAssets : [],
    (a, idx) => a?.id || idx,
    (a) => a?.name || 'Aset',
    (l, c) => {
      if (Number(l.currentValue || 0) !== Number(c.currentValue || 0)) {
        return `Nilai ${formatCurrency(l.currentValue || 0)} vs ${formatCurrency(c.currentValue || 0)}`;
      }
      return '';
    }
  );

  // Gunakan default yang PERSIS SAMA dengan buildCloudDataFingerprint() agar tidak pernah terjadi mismatch tanpa detail
  const localPrefs = Object.assign({}, defaultTxPreferences, txPreferences || {});
  const cloudPrefs = Object.assign({}, defaultTxPreferences, cd.txPreferences || {});
  if (stableSerializeForSync(localPrefs) !== stableSerializeForSync(cloudPrefs)) {
    const ch = [];
    const findAccName = (id) => {
      if (!id) return 'Tidak Dipilih';
      return (accounts.find(a => a.id === id) || (cd.accounts || []).find(a => a.id === id))?.name || id;
    };
    const findCatName = (id) => {
      if (!id) return 'Tidak Dipilih';
      return (categories.find(c => c.id === id) || (cd.categories || []).find(c => c.id === id))?.name || id;
    };
    if ((localPrefs.defaultAccountId || '') !== (cloudPrefs.defaultAccountId || '')) {
      ch.push(`Rekening Default: ${findAccName(localPrefs.defaultAccountId)} vs ${findAccName(cloudPrefs.defaultAccountId)}`);
    }
    if ((localPrefs.defaultCategoryId || '') !== (cloudPrefs.defaultCategoryId || '')) {
      ch.push(`Kategori Default: ${findCatName(localPrefs.defaultCategoryId)} vs ${findCatName(cloudPrefs.defaultCategoryId)}`);
    }
    if (Boolean(localPrefs.promptCustomParamOnQuickTpl !== false) !== Boolean(cloudPrefs.promptCustomParamOnQuickTpl !== false)) {
      ch.push('Pop-up Param Template Default');
    }
    diffs.push({
      key: 'txPreferences',
      label: 'Preferensi Default Form Transaksi',
      detail: ch.join(' • ') || 'Perbedaan pengaturan form transaksi default'
    });
  }

  const localNetHidden = Boolean(isNetWorthHidden);
  const cloudNetHidden = Boolean(cd.isNetWorthHidden);
  const localBillsHid = Boolean(typeof isBillsHidden !== 'undefined' ? isBillsHidden : false);
  const cloudBillsHid = Boolean(cd.isBillsHidden);
  const localDashPriv = Object.assign({ income: true, expense: false, savings: true }, dashPrivacy || {});
  const cloudDashPriv = Object.assign({ income: true, expense: false, savings: true }, cd.dashPrivacy || {});

  if (localNetHidden !== cloudNetHidden || localBillsHid !== cloudBillsHid || stableSerializeForSync(localDashPriv) !== stableSerializeForSync(cloudDashPriv)) {
    const ch = [];
    if (localNetHidden !== cloudNetHidden) ch.push(`Kekayaan Bersih (${localNetHidden ? 'Tersembunyi' : 'Tampil'} vs ${cloudNetHidden ? 'Tersembunyi' : 'Tampil'})`);
    if (localBillsHid !== cloudBillsHid) ch.push(`Tagihan (${localBillsHid ? 'Tersembunyi' : 'Tampil'} vs ${cloudBillsHid ? 'Tersembunyi' : 'Tampil'})`);
    if (Boolean(localDashPriv.income) !== Boolean(cloudDashPriv.income)) ch.push('Privasi Pemasukan');
    if (Boolean(localDashPriv.expense) !== Boolean(cloudDashPriv.expense)) ch.push('Privasi Pengeluaran');
    if (Boolean(localDashPriv.savings) !== Boolean(cloudDashPriv.savings)) ch.push('Privasi Tabungan');
    diffs.push({
      key: 'privacy',
      label: 'Pengaturan Privasi Nominal',
      detail: ch.join(' • ')
    });
  }

  const localUi = getComparableUiPrefs(uiPrefs);
  const cloudUi = getComparableUiPrefs(cd.uiPrefs);
  if (stableSerializeForSync(localUi) !== stableSerializeForSync(cloudUi)) {
    const ch = [];
    if (localUi.dashboardPieMode !== cloudUi.dashboardPieMode) {
      ch.push(`Grafik Pengeluaran: ${localUi.dashboardPieMode} vs ${cloudUi.dashboardPieMode}`);
    }
    if (Number(localUi.customPaydayDate || 1) !== Number(cloudUi.customPaydayDate || 1)) {
      ch.push(`Tgl Gajian: Tgl ${localUi.customPaydayDate || 1} vs Tgl ${cloudUi.customPaydayDate || 1}`);
    }
    if (stableSerializeForSync(localUi.dashboardLayout) !== stableSerializeForSync(cloudUi.dashboardLayout)) {
      ch.push('Urutan / Visibilitas Kartu Dashboard');
    }
    if (stableSerializeForSync(localUi.dismissedTemplateSuggestions || []) !== stableSerializeForSync(cloudUi.dismissedTemplateSuggestions || [])) {
      ch.push('Daftar Saran Template Diabaikan');
    }
    diffs.push({
      key: 'uiPrefs',
      label: 'Tampilan & Tata Letak Aplikasi',
      detail: ch.join(' • ') || 'Perbedaan konfigurasi tampilan/tata letak'
    });
  }

  const localAppLock = typeof normalizeAppLockConfig === 'function'
    ? normalizeAppLockConfig(typeof appLockConfig !== 'undefined' ? appLockConfig : null)
    : { enabled: false, pinHash: '', salt: '', idleMinutes: 2 };
  const cloudAppLock = typeof normalizeAppLockConfig === 'function'
    ? normalizeAppLockConfig(cd.appLockConfig)
    : { enabled: false, pinHash: '', salt: '', idleMinutes: 2 };
  if (stableSerializeForSync(localAppLock) !== stableSerializeForSync(cloudAppLock)) {
    const ch = [];
    if (Boolean(localAppLock.enabled) !== Boolean(cloudAppLock.enabled)) {
      ch.push(`Status: ${localAppLock.enabled ? 'Aktif' : 'Nonaktif'} vs ${cloudAppLock.enabled ? 'Aktif' : 'Nonaktif'}`);
    }
    if (Number(localAppLock.idleMinutes || 2) !== Number(cloudAppLock.idleMinutes || 2)) {
      ch.push(`Idle Lock: ${localAppLock.idleMinutes} mnt vs ${cloudAppLock.idleMinutes} mnt`);
    }
    if (localAppLock.pinHash !== cloudAppLock.pinHash) {
      ch.push('PIN Pengunci Berbeda');
    }
    diffs.push({
      key: 'appLockConfig',
      label: 'Kunci Layar Aplikasi (PIN AppLock)',
      detail: ch.join(' • ') || 'Perbedaan konfigurasi PIN AppLock'
    });
  }

  const localSettingPrefs = getComparableSettingPrefs(
    typeof getCurrentSettingPrefsSnapshot === 'function' ? getCurrentSettingPrefsSnapshot() : {}
  );
  const cloudSettingPrefs = getComparableSettingPrefs(cd.settingPrefs);
  if (stableSerializeForSync(localSettingPrefs) !== stableSerializeForSync(cloudSettingPrefs)) {
    const ch = [];
    if (Number(localSettingPrefs.fsBackupDelaySeconds || 60) !== Number(cloudSettingPrefs.fsBackupDelaySeconds || 60)) {
      ch.push(`Jeda Auto-Save Lokal: ${localSettingPrefs.fsBackupDelaySeconds}s vs ${cloudSettingPrefs.fsBackupDelaySeconds}s`);
    }
    diffs.push({
      key: 'settingPrefs',
      label: 'Preferensi Tampilan Pengaturan',
      detail: ch.join(' • ') || 'Perbedaan preferensi panel Pengaturan'
    });
  }

  const localBk = getComparableBackupConfig(backupConfig);
  const cloudBk = getComparableBackupConfig(cd.backupConfig);
  if (stableSerializeForSync(localBk) !== stableSerializeForSync(cloudBk)) {
    const ch = [];
    if (localBk.frequency !== cloudBk.frequency) ch.push(`Frekuensi: ${localBk.frequency} vs ${cloudBk.frequency}`);
    if (localBk.retention !== cloudBk.retention) ch.push(`Retensi: ${localBk.retention} vs ${cloudBk.retention}`);
    if (Number(localBk.retentionLimit) !== Number(cloudBk.retentionLimit)) ch.push(`Batas: ${localBk.retentionLimit} vs ${cloudBk.retentionLimit}`);
    diffs.push({
      key: 'backupConfig',
      label: 'Pengaturan Cadangan Otomatis Lokal',
      detail: ch.join(' • ') || 'Perbedaan jadwal cadangan lokal'
    });
  }

  return diffs;
}

function applyCloudPayloadState(payload, cloudModifiedTime) {
  if (!payload || !payload.data) return;
  const d = payload.data;

  accounts = Array.isArray(d.accounts) ? d.accounts : (d.accounts || accounts);
  categories = Array.isArray(d.categories) ? d.categories : (d.categories || categories);
  transactions = Array.isArray(d.transactions) ? d.transactions : (d.transactions || transactions);
  budgets = (d.budgets && typeof d.budgets === 'object') ? d.budgets : budgets;
  budgetHistory = Array.isArray(d.budgetHistory) ? d.budgetHistory : (d.budgetHistory || budgetHistory);
  recurringBills = Array.isArray(d.recurringBills) ? d.recurringBills : (d.recurringBills || recurringBills);
  customParameters = Array.isArray(d.customParameters) ? d.customParameters : (d.customParameters || customParameters);
  if (Array.isArray(d.savingsGoals)) savingsGoals = d.savingsGoals;
  if (Array.isArray(d.txTemplates)) txTemplates = d.txTemplates;
  if (Array.isArray(d.investmentAssets)) investmentAssets = d.investmentAssets;
  if (d.backupConfig) {
    backupConfig = Object.assign({}, defaultBackupConfig, d.backupConfig);
  }
  if (d.isNetWorthHidden !== undefined) {
    isNetWorthHidden = Boolean(d.isNetWorthHidden);
  }
  if (d.isBillsHidden !== undefined) {
    isBillsHidden = Boolean(d.isBillsHidden);
  }
  if (d.dashPrivacy !== undefined) {
    dashPrivacy = Object.assign({ income: true, expense: false, savings: true }, d.dashPrivacy);
  }
  if (d.txPreferences !== undefined) {
    txPreferences = Object.assign({}, defaultTxPreferences, d.txPreferences);
  }
  if (d.uiPrefs !== undefined) {
    const prevLocalDark = Boolean(uiPrefs?.darkMode);
    const prevLocalMasked = Boolean(uiPrefs?.globalPrivacyMasked);
    const nextUi = normalizeUiPrefs(d.uiPrefs);
    nextUi.darkMode = prevLocalDark;
    nextUi.globalPrivacyMasked = prevLocalMasked;
    uiPrefs = nextUi;
  }
  if (d.appLockConfig !== undefined && typeof appLockConfig !== 'undefined') {
    appLockConfig = typeof normalizeAppLockConfig === 'function'
      ? normalizeAppLockConfig(d.appLockConfig)
      : d.appLockConfig;
    try { localStorage.setItem('vf_app_lock_config', JSON.stringify(appLockConfig)); } catch (_) {}
  }
  if (d.settingPrefs !== undefined && typeof applySettingPrefs === 'function') {
    applySettingPrefs(d.settingPrefs);
  }

  // Simpan data Cloud ke localStorage terlebih dahulu sebelum sanitizeState(),
  // karena sanitizeState() membaca ulang state dari localStorage.
  persistState(false);
  sanitizeState();
  persistState(false);

  const syncTs = cloudModifiedTime || Date.now();
  const cloudSyncIso = new Date(syncTs).toISOString();
  localStorage.setItem('vf_last_sync_timestamp', String(syncTs));
  localStorage.setItem('vf_last_cloud_file_modified_at', String(syncTs));
  localStorage.setItem('vf_local_modified_timestamp', String(syncTs));
  localStorage.setItem('vf_gdrive_last_sync', cloudSyncIso);
  localStorage.removeItem('vf_data_restored_offline');
  updateGdriveSessionActivity();
  loadGdrivePrefs();

  const syncedFp = buildCloudDataFingerprint(buildBackupPayload());
  localStorage.setItem('vf_last_synced_fingerprint', syncedFp);

  const labelEl = document.getElementById('gdrive-last-sync-label');
  if (labelEl) {
    const formattedSyncTime = new Date(cloudSyncIso).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' });
    setText('gdrive-last-sync-label', `Sinkronisasi Cloud: ${formattedSyncTime}`);
  }

  if (typeof initPickers === 'function') initPickers();
  if (typeof renderAppLockSettingsUI === 'function') renderAppLockSettingsUI();
  if (typeof applyThemeSettings === 'function') applyThemeSettings();
  renderAll();
}

async function deriveAesKey(password, salt) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt, iterations: 100000, hash: "SHA-256" },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

// Fungsi konversi Base64 anti-overflow (mampu menangani data ribuan transaksi)
function bufToB64(buf) {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const len = bytes.byteLength;
  const chunkSize = 0x8000; // Pecah per 32KB agar aman dari batas memori browser
  for (let i = 0; i < len; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function b64ToBuf(b64) {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function encryptE2EE(dataObj, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt);
  const encoded = new TextEncoder().encode(JSON.stringify(dataObj));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded);

  return JSON.stringify({
    encrypted: true,
    cipher: "AES-GCM-256",
    salt: bufToB64(salt),
    iv: bufToB64(iv),
    data: bufToB64(ciphertext) // Sekarang aman untuk data berukuran besar
  });
}

async function decryptE2EE(encryptedJsonStr, password) {
  const pkg = JSON.parse(encryptedJsonStr);
  if (!pkg.encrypted || !pkg.salt || !pkg.iv || !pkg.data) {
    throw new Error("Berkas tidak valid atau tidak terenkripsi.");
  }

  const salt = b64ToBuf(pkg.salt);
  const iv = b64ToBuf(pkg.iv);
  const ciphertext = b64ToBuf(pkg.data);

  const key = await deriveAesKey(password, salt);
  const decryptedBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  return JSON.parse(new TextDecoder().decode(decryptedBuf));
}

function getCompactSyncBadgeLabel(status, rawLabel) {
  const txt = String(rawLabel || '').trim();
  const compactMap = {
    'Menunggu Sinkron': 'Siap Sync...',
    'Siap Sinkron...': 'Siap Sync...',
    'Memeriksa Cloud...': 'Cek Cloud...',
    'Menyinkronkan...': 'Menyinkron...',
    'Mengunggah ke Cloud...': 'Mengunggah...',
    'Data Baru Dimuat': 'Data Baru',
    'PIN Cloud Kosong': 'PIN Kosong',
    'Konflik Data (Terkunci)': 'Konflik Data',
    'Konflik Data': 'Konflik Data',
    'Sesi Berakhir (48 Jam)': 'Sesi Berakhir',
    'Login Gagal': 'Login Gagal',
    'Perlu Login Ulang': 'Perlu Login',
    'Perlu Login': 'Perlu Login',
    'Gagal Auto-Pull': 'Gagal Pull',
    'Gagal Auto-Push': 'Gagal Push'
  };
  if (compactMap[txt]) return compactMap[txt];
  if (status === 'synced') return 'Tersinkron';
  if (status === 'downloaded') return 'Data Baru';
  if (status === 'offline') return 'Offline';
  return txt;
}

function setSyncBadge(status, customText = '') {
  const btn = document.getElementById('sync-status-badge-btn');
  const dot = document.getElementById('sync-badge-dot');
  const text = document.getElementById('sync-badge-text');
  if (!btn || !dot || !text) return;

  const styles = {
    synced: { dot: 'bg-emerald-500', btn: 'bg-emerald-50 border-emerald-200 text-emerald-800', label: 'Tersinkron' },
    waiting: { dot: 'bg-amber-500 animate-ping', btn: 'bg-amber-50 border-amber-200 text-amber-800', label: customText || 'Siap Sync...' },
    syncing: { dot: 'bg-blue-500 animate-pulse', btn: 'bg-blue-50 border-blue-200 text-blue-800', label: customText || 'Menyinkron...' },
    downloaded: { dot: 'bg-purple-500', btn: 'bg-purple-50 border-purple-200 text-purple-800', label: 'Data Baru Dimuat' },
    error: { dot: 'bg-rose-500', btn: 'bg-rose-50 border-rose-200 text-rose-800', label: customText || 'Perlu Login' },
    offline: { dot: 'bg-slate-400', btn: 'bg-slate-50 border-slate-200 text-slate-500', label: 'Offline' }
  };

  const cur = styles[status] || styles.offline;
  const fullLabel = cur.label;
  const compactLabel = getCompactSyncBadgeLabel(status, fullLabel);
  dot.className = `w-2.5 h-2.5 rounded-full shrink-0 ${cur.dot}`;
  btn.className = `h-9 w-9 sm:w-[136px] shrink-0 overflow-hidden flex items-center justify-center gap-1.5 px-0 sm:px-2.5 rounded-lg border text-xs font-bold transition shadow-sm ${cur.btn}`;
  btn.title = fullLabel;
  btn.setAttribute('data-tooltip', fullLabel);
  text.textContent = compactLabel;
}

function openSyncBadgeModal() {
  openModal('sync-badge-modal');
}

function saveGdrivePrefs() {
  const prevClientId = (localStorage.getItem('vf_gdrive_client_id') || '').trim();
  const prevPin = (localStorage.getItem('vf_gdrive_pin_persistent') || '').trim();
  const clientId = document.getElementById('gdrive-client-id')?.value.trim() || '';
  const pin = document.getElementById('gdrive-encryption-pin')?.value.trim() || '';
  if (clientId === prevClientId && pin === prevPin) return;
  localStorage.setItem('vf_gdrive_client_id', clientId);
  localStorage.setItem('vf_gdrive_pin_persistent', pin);
  if (isGdriveSessionActive()) {
    if (!pin) {
      setSyncBadge('error', 'PIN Cloud Kosong');
    } else if (typeof navigator !== 'undefined' && navigator.onLine) {
      triggerInitialCloudAutoSync();
    }
  }
}
	
	// ==================== STATE PENGUNCIAN KONFLIK SINKRONISASI ====================
let isSyncConflictLocked = false;
let cachedCloudConflictPayload = null;

// Batalkan sinkronisasi (Zero Overwrite) saat user memilih "Batal / Tinjau Nanti"
function cancelSyncConflict() {
  closeModal('sync-conflict-modal');
  isSyncConflictLocked = true;
  setSyncBadge('error', 'Konflik Data (Terkunci)');
}

// Menghitung komparasi data lokal vs data cloud secara mendalam
async function showConflictComparisonModal(cloudFileMeta, cloudDecryptedPayload) {
  cachedCloudConflictPayload = cloudDecryptedPayload;
  isSyncConflictLocked = true;
  setSyncBadge('error', 'Konflik Data');

  // 1. Data Ringkasan Lokal
  const localModTime = parseInt(localStorage.getItem('vf_local_modified_timestamp') || '0');
  const localModStr = localModTime ? new Date(localModTime).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' }) : 'Baru saja';
  setText('conflict-local-time', localModStr);
  setText('conflict-local-count', `${transactions.length} Transaksi`);

  let localNetWorth = 0;
  const accBalances = {};
  accounts.forEach(a => accBalances[a.id] = parseFloat(a.initialBalance || 0));
  transactions.forEach(tx => {
    const amt = parseFloat(tx.amount) || 0;
    const fee = parseFloat(tx.adminFee) || 0;
    if (tx.type === 'income' && accBalances[tx.accountId] !== undefined) accBalances[tx.accountId] += amt;
    else if (tx.type === 'expense' && accBalances[tx.accountId] !== undefined) accBalances[tx.accountId] -= amt;
    else if (tx.type === 'transfer') {
      if (accBalances[tx.accountId] !== undefined) accBalances[tx.accountId] -= (amt + fee);
      if (accBalances[tx.toAccountId] !== undefined) accBalances[tx.toAccountId] += amt;
    }
  });
  const localInvValue = getTotalInvestmentAssetsValue();
  localNetWorth = Object.values(accBalances).reduce((a, b) => a + b, 0) + localInvValue;
  setText('conflict-local-balance', formatCurrency(localNetWorth));

  // 2. Data Ringkasan Cloud
  const cloudModTime = cloudFileMeta.modifiedTime ? new Date(cloudFileMeta.modifiedTime).getTime() : Date.now();
  const cloudModStr = new Date(cloudModTime).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' });
  setText('conflict-cloud-time', cloudModStr);

  const cloudTxs = cloudDecryptedPayload?.data?.transactions || [];
  const cloudAccs = cloudDecryptedPayload?.data?.accounts || [];
  const cloudInvs = cloudDecryptedPayload?.data?.investmentAssets || [];
  setText('conflict-cloud-count', `${cloudTxs.length} Transaksi`);

  let cloudNetWorth = 0;
  const cAccBalances = {};
  cloudAccs.forEach(a => cAccBalances[a.id] = parseFloat(a.initialBalance || 0));
  cloudTxs.forEach(tx => {
    const amt = parseFloat(tx.amount) || 0;
    const fee = parseFloat(tx.adminFee) || 0;
    if (tx.type === 'income' && cAccBalances[tx.accountId] !== undefined) cAccBalances[tx.accountId] += amt;
    else if (tx.type === 'expense' && cAccBalances[tx.accountId] !== undefined) cAccBalances[tx.accountId] -= amt;
    else if (tx.type === 'transfer') {
      if (cAccBalances[tx.accountId] !== undefined) cAccBalances[tx.accountId] -= (amt + fee);
      if (cAccBalances[tx.toAccountId] !== undefined) cAccBalances[tx.toAccountId] += amt;
    }
  });
  const cloudInvValue = Array.isArray(cloudInvs)
    ? cloudInvs.reduce((s, inv) => s + (parseFloat(inv.currentValue) || 0), 0)
    : 0;
  cloudNetWorth = Object.values(cAccBalances).reduce((a, b) => a + b, 0) + cloudInvValue;
  setText('conflict-cloud-balance', formatCurrency(cloudNetWorth));

  // 3. Cari Transaksi & Pengaturan/Non-Transaksi yang Berbeda (Diff Analysis)
  const cloudTxMap = new Map();
  cloudTxs.forEach(t => cloudTxMap.set(t.id, t));

  const localTxMap = new Map();
  transactions.forEach(t => localTxMap.set(t.id, t));

  const diffItems = [];
  const cloudCats = cloudDecryptedPayload?.data?.categories || categories;

  // Transaksi yang HANYA ADA DI LOKAL atau DIUBAH
  transactions.forEach(t => {
    const cMatch = cloudTxMap.get(t.id);
    if (!cMatch) {
      diffItems.push({
        origin: 'local',
        tx: t,
        accName: accounts.find(a => a.id === t.accountId)?.name || 'Sumber Dana',
        catName: categories.find(c => c.id === t.categoryId)?.name || (t.type === 'transfer' ? 'Transfer' : 'Kategori')
      });
    } else if (stableSerializeForSync(t) !== stableSerializeForSync(cMatch)) {
      diffItems.push({
        origin: 'modified',
        tx: t,
        cloudTx: cMatch,
        accName: accounts.find(a => a.id === t.accountId)?.name || 'Sumber Dana',
        catName: categories.find(c => c.id === t.categoryId)?.name || (t.type === 'transfer' ? 'Transfer' : 'Kategori')
      });
    }
  });

  // Transaksi yang HANYA ADA DI CLOUD
  cloudTxs.forEach(t => {
    if (!localTxMap.has(t.id)) {
      diffItems.push({
        origin: 'cloud',
        tx: t,
        accName: cloudAccs.find(a => a.id === t.accountId)?.name || 'Sumber Dana',
        catName: cloudCats.find(c => c.id === t.categoryId)?.name || (t.type === 'transfer' ? 'Transfer' : 'Kategori')
      });
    }
  });

  const nonTxDiffs = computeNonTxConflicts(cloudDecryptedPayload);
  const totalDiffCount = diffItems.length + nonTxDiffs.length;

  // Tampilkan badge jumlah perbedaan
  const diffBadge = document.getElementById('conflict-diff-badge');
  if (diffBadge) {
    if (diffItems.length > 0 && nonTxDiffs.length > 0) {
      diffBadge.textContent = `${diffItems.length} Transaksi • ${nonTxDiffs.length} Pengaturan`;
    } else if (nonTxDiffs.length > 0) {
      diffBadge.textContent = `${nonTxDiffs.length} Perbedaan Pengaturan`;
    } else {
      diffBadge.textContent = `${diffItems.length} Perbedaan Transaksi`;
    }
  }

  // Render daftar perbedaan
  const listContainer = document.getElementById('conflict-diff-list');
  if (listContainer) {
    if (totalDiffCount === 0) {
      listContainer.innerHTML = `<div class="py-6 text-center text-slate-400 italic text-xs">Tidak ada perbedaan signifikan antara data lokal dan Cloud.</div>`;
    } else {
      const txHtml = diffItems.map(item => {
        const isLocal = item.origin === 'local';
        const isMod = item.origin === 'modified';
        const badgeClass = isMod
          ? 'bg-purple-100 text-purple-800'
          : (isLocal ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800');
        const originText = isMod
          ? 'Diubah (Lokal vs Cloud)'
          : (isLocal ? 'Hanya di HP Ini (Lokal)' : 'Hanya di Cloud (Drive)');
        const t = item.tx;
        const amtStr = (t.type === 'expense' ? '-' : '+') + formatCurrency(t.amount);
        const amtColor = (t.type === 'expense' ? 'text-rose-600' : 'text-emerald-600');

        return `
          <div class="pt-2 pb-1 flex items-start justify-between gap-2.5">
            <div class="space-y-0.5 flex-1 min-w-0">
              <div class="flex items-center gap-1.5">
                <span class="text-[9px] font-bold px-1.5 py-0.2 rounded-md ${badgeClass}">${originText}</span>
                <span class="font-bold text-slate-800 truncate">${escapeHtml(t.note || item.catName)}</span>
              </div>
              <div class="text-[11px] text-slate-400 flex items-center gap-1.5 flex-wrap">
                <span>${t.date}</span>
                <span>•</span>
                <span class="text-slate-500 font-medium">${escapeHtml(item.accName)}</span>
                ${t.subcategory ? `<span>•</span><span class="bg-slate-100 px-1 rounded text-slate-600 text-[10px]">${escapeHtml(t.subcategory)}</span>` : ''}
                ${isMod && item.cloudTx ? `<span class="text-purple-600 font-medium">(Cloud: ${formatCurrency(item.cloudTx.amount)})</span>` : ''}
              </div>
            </div>
            <div class="text-right shrink-0">
              <span class="font-extrabold ${amtColor}">${amtStr}</span>
            </div>
          </div>
        `;
      }).join('');

      const nonTxHtml = nonTxDiffs.map(nd => `
        <div class="pt-2 pb-1 flex items-start justify-between gap-2.5">
          <div class="space-y-0.5 flex-1 min-w-0">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="text-[9px] font-bold px-1.5 py-0.2 rounded-md bg-amber-100 text-amber-800">Parameter / Pengaturan</span>
              <span class="font-bold text-slate-800 truncate">${escapeHtml(nd.label)}</span>
            </div>
            <div class="text-[11px] text-slate-500 leading-snug">${escapeHtml(nd.detail)}</div>
          </div>
          <span class="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded shrink-0">Berbeda</span>
        </div>
      `).join('');

      // Prioritaskan perbedaan Transaksi di bagian paling atas, diikuti Parameter & Pengaturan lainnya
      listContainer.innerHTML = txHtml + nonTxHtml;
    }
  }

  openModal('sync-conflict-modal');
  lucide.createIcons();
}

	// ==================== SESI GOOGLE 48 JAM & INSTANT SYNC ====================
const GDRIVE_SESSION_MAX_IDLE = 48 * 60 * 60 * 1000; // 48 Jam dalam milidetik

function isGdriveSessionActive() {
  const lastActive = parseInt(localStorage.getItem('vf_gdrive_session_last_active') || '0');
  if (!lastActive) return false;
  return (Date.now() - lastActive) <= GDRIVE_SESSION_MAX_IDLE;
}

function updateGdriveSessionActivity() {
  localStorage.setItem('vf_gdrive_session_last_active', String(Date.now()));
}

// Memastikan token Google selalu valid selama sesi 48 jam masih aktif
async function ensureValidGdriveToken(forceRefresh = false) {
  const savedToken = localStorage.getItem('vf_gdrive_access_token');
  const tokenExpiresAt = parseInt(localStorage.getItem('vf_gdrive_token_expires') || '0');

  // Jika sudah melebihi 48 jam tidak aktif, putuskan sesi dan minta login ulang
  if (!isGdriveSessionActive()) {
    if (savedToken) {
      disconnectGdrive(false);
      setSyncBadge('error', 'Sesi Berakhir (48 Jam)');
    }
    return null;
  }

  // Jika token masih berlaku dan tidak dipaksa refresh
  if (!forceRefresh && savedToken && Date.now() < (tokenExpiresAt - 60000)) {
    gdriveAccessToken = savedToken;
    updateGdriveSessionActivity();
    return savedToken;
  }

  if (pendingTokenRefreshPromise) {
    return pendingTokenRefreshPromise;
  }

  // Lakukan silent refresh di latar belakang (dengan single-flight & timeout pengaman 7 detik)
  pendingTokenRefreshPromise = new Promise((resolve) => {
    let settled = false;
    const finish = (tok) => {
      if (settled) return;
      settled = true;
      pendingTokenRefreshPromise = null;
      resolve(tok || null);
    };

    const clientId = document.getElementById('gdrive-client-id')?.value.trim() || localStorage.getItem('vf_gdrive_client_id');
    if (!clientId || typeof google === 'undefined' || !google.accounts || !google.accounts.oauth2) {
      finish(null);
      return;
    }

    if (!gdriveTokenClient) {
      initGdriveAuth(() => {});
    }

    if (!gdriveTokenClient) {
      finish(null);
      return;
    }

    const timeoutTimer = setTimeout(() => {
      gdriveTokenClient.callback = originalCallback;
      finish(null);
    }, 7000);

    const originalCallback = gdriveTokenClient.callback;
    gdriveTokenClient.callback = (tokenResponse) => {
      clearTimeout(timeoutTimer);
      gdriveTokenClient.callback = originalCallback;
      if (tokenResponse && tokenResponse.access_token) {
        gdriveAccessToken = tokenResponse.access_token;
        const expiresInSec = tokenResponse.expires_in ? parseInt(tokenResponse.expires_in) : 3600;
        localStorage.setItem('vf_gdrive_access_token', gdriveAccessToken);
        localStorage.setItem('vf_gdrive_token_expires', String(Date.now() + (expiresInSec * 1000) - 30000));
        updateGdriveSessionActivity();
        updateGdriveStatusUI(true);
        finish(gdriveAccessToken);
      } else {
        finish(null);
      }
    };

    try {
      // Permintaan token senyap tanpa prompt
      gdriveTokenClient.requestAccessToken({ prompt: '' });
    } catch (err) {
      clearTimeout(timeoutTimer);
      gdriveTokenClient.callback = originalCallback;
      finish(null);
    }
  });

  return pendingTokenRefreshPromise;
}

// Cek apakah ada perubahan data lokal yang belum sempat terunggah ke Cloud
function hasPendingCloudChanges() {
  // Jika status konflik terkunci, batalkan auto-sync untuk mencegah overwrite
  if (isSyncConflictLocked) return false;

  const lastSync = parseInt(localStorage.getItem('vf_last_sync_timestamp') || '0');
  const localMod = parseInt(localStorage.getItem('vf_local_modified_timestamp') || '0');
  return (localMod > lastSync) || (autoSyncPushTimer !== null);
}

// Eksekusi unggah instan saat berpindah menu, selesai simpan transaksi, atau keluar aplikasi
async function flushPendingCloudPush() {
  // KUNCI PENGAMAN: Batalkan pengunggahan jika konflik belum diselesaikan user
  if (isSyncConflictLocked) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  if (!isGdriveSessionActive()) return false;
  if (!hasPendingCloudChanges()) return false;

  const pin = (document.getElementById('gdrive-encryption-pin')?.value || localStorage.getItem('vf_gdrive_pin_persistent') || sessionStorage.getItem('vf_gdrive_pin') || '').trim();
  if (!pin) return false;

  if (autoSyncPushTimer) {
    clearTimeout(autoSyncPushTimer);
    autoSyncPushTimer = null;
  }

  try {
    return await executeCloudPush(pin);
  } catch (err) {
    console.warn('Gagal eksekusi instant upload:', err);
    return false;
  }
}

function loadGdrivePrefs() {
  const clientId = localStorage.getItem('vf_gdrive_client_id') || '';
  const pin = (localStorage.getItem('vf_gdrive_pin_persistent') || sessionStorage.getItem('vf_gdrive_pin') || '').trim();
  setVal('gdrive-client-id', clientId);
  setVal('gdrive-encryption-pin', pin);

  const savedToken = localStorage.getItem('vf_gdrive_access_token');

  if (savedToken && isGdriveSessionActive()) {
    gdriveAccessToken = savedToken;
    updateGdriveStatusUI(true);
    if (!pin) {
      setSyncBadge('error', 'PIN Cloud Kosong');
    } else if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncBadge('offline');
    } else if (!isSyncConflictLocked) {
      // Jangan langsung menandai 'synced' sebelum verifikasi Cloud selesai
      setSyncBadge('waiting', hasPendingCloudChanges() ? 'Menunggu Sinkron' : 'Memeriksa Cloud...');
    }
  } else if (savedToken) {
    setSyncBadge('error', 'Sesi Berakhir (48 Jam)');
    updateGdriveStatusUI(false);
  } else {
    setSyncBadge('offline');
    updateGdriveStatusUI(false);
  }

  const lastSync = localStorage.getItem('vf_gdrive_last_sync');
  if (lastSync) {
    const t = new Date(lastSync).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' });
    setText('gdrive-last-sync-label', `Sinkronisasi Cloud: ${t}`);
  }
}

function initGdriveAuth(callback) {
  const clientId = document.getElementById('gdrive-client-id')?.value.trim() || localStorage.getItem('vf_gdrive_client_id');
  if (!clientId) {
    alert("Harap masukkan Google OAuth Client ID terlebih dahulu di form Pengaturan!");
    return false;
  }
  if (typeof google === 'undefined' || !google.accounts || !google.accounts.oauth2) {
    alert("Pustaka Google API belum termuat. Periksa koneksi internet Anda.");
    return false;
  }

  gdriveTokenClient = google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: 'https://www.googleapis.com/auth/drive.appdata',
    callback: (tokenResponse) => {
      if (tokenResponse.error) {
        console.error(tokenResponse);
        setSyncBadge('error', 'Login Gagal');
        alert("Gagal autentikasi Google: " + tokenResponse.error);
        return;
      }
      gdriveAccessToken = tokenResponse.access_token;
      const expiresInSec = tokenResponse.expires_in ? parseInt(tokenResponse.expires_in) : 3600;
      localStorage.setItem('vf_gdrive_access_token', gdriveAccessToken);
      localStorage.setItem('vf_gdrive_token_expires', String(Date.now() + (expiresInSec * 1000) - 30000));
      
      updateGdriveSessionActivity(); // Aktifkan sesi 48 jam
      updateGdriveStatusUI(true);
      setSyncBadge('synced');
      saveGdrivePrefs();
      if (callback) callback();
    }
  });
  return true;
}

function disconnectGdrive(showAlert = true) {
  if (gdriveAccessToken && typeof google !== 'undefined') {
    try { google.accounts.oauth2.revoke(gdriveAccessToken, () => {}); } catch(e) {}
  }
  gdriveAccessToken = null;
  localStorage.removeItem('vf_gdrive_access_token');
  localStorage.removeItem('vf_gdrive_token_expires');
  localStorage.removeItem('vf_gdrive_session_last_active');
  updateGdriveStatusUI(false);
  setSyncBadge('offline');
  if (showAlert) alert("Koneksi Google Drive diputuskan.");
}

function loginGdrive() {
  if (initGdriveAuth(async () => {
    await autoPullFromCloud(true);
  })) {
    gdriveTokenClient.requestAccessToken({ prompt: '' });
  }
}

function updateGdriveStatusUI(isLoggedIn) {
  const badge = document.getElementById('gdrive-status-badge');
  const btnLogin = document.getElementById('btn-gdrive-login');
  const btnLogout = document.getElementById('btn-gdrive-logout');
  const btnUpload = document.getElementById('btn-gdrive-upload');
  const btnDownload = document.getElementById('btn-gdrive-download');

  if (isLoggedIn) {
    if (badge) {
      badge.textContent = 'Terhubung & Aktif';
      badge.className = 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800 border border-blue-300 shrink-0';
    }
    if (btnLogin) btnLogin.classList.add('hidden');
    if (btnLogout) btnLogout.classList.remove('hidden');
    if (btnUpload) btnUpload.classList.remove('hidden');
    if (btnDownload) btnDownload.classList.remove('hidden');
  } else {
    if (badge) {
      badge.textContent = 'Belum Login';
      badge.className = 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-white text-slate-500 border border-slate-300 shrink-0';
    }
    if (btnLogin) btnLogin.classList.remove('hidden');
    if (btnLogout) btnLogout.classList.add('hidden');
    if (btnUpload) btnUpload.classList.add('hidden');
    if (btnDownload) btnDownload.classList.add('hidden');
  }
  lucide.createIcons();
}

async function findGdriveBackupFile() {
  if (!gdriveAccessToken) return null;
  try {
    const q = "name = 'katalog_keuangan_secure.backup' and 'appDataFolder' in parents and trashed = false";
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${encodeURIComponent(q)}&fields=files(id,name,modifiedTime)`, {
      headers: { Authorization: `Bearer ${gdriveAccessToken}` }
    });
    const data = await res.json();
    if (data.files && data.files.length > 0) {
      cachedCloudFileId = data.files[0].id;
      return data.files[0];
    }
  } catch (e) {
    console.warn("Gagal mengecek berkas cloud:", e);
  }
  return null;
}

async function autoPullFromCloud(isInitial = false) {
  if (!navigator.onLine) {
    setSyncBadge('offline');
    return;
  }
  if (!isGdriveSessionActive()) {
    const hadToken = Boolean(localStorage.getItem('vf_gdrive_access_token'));
    setSyncBadge(hadToken ? 'error' : 'offline', hadToken ? 'Sesi Berakhir (48 Jam)' : '');
    return;
  }
  if (isAutoPullInFlight) return;
  isAutoPullInFlight = true;

  try {
    const token = await ensureValidGdriveToken();
    if (!token) {
      setSyncBadge('error', 'Perlu Login Ulang');
      return;
    }

    const pin = (document.getElementById('gdrive-encryption-pin')?.value || localStorage.getItem('vf_gdrive_pin_persistent') || sessionStorage.getItem('vf_gdrive_pin') || '').trim();
    if (!pin) {
      setSyncBadge('error', 'PIN Cloud Kosong');
      return;
    }

    setSyncBadge('syncing', 'Memeriksa Cloud...');
    const cloudFile = await findGdriveBackupFile();
    if (!cloudFile) {
      if (hasPendingCloudChanges()) {
        setSyncBadge('waiting', 'Menunggu Sinkron');
      } else {
        setSyncBadge('synced');
      }
      return;
    }

    const cloudModifiedTime = new Date(cloudFile.modifiedTime).getTime();
    const lastSyncTime = parseInt(localStorage.getItem('vf_last_sync_timestamp') || '0', 10);
    const lastCloudFileMod = parseInt(localStorage.getItem('vf_last_cloud_file_modified_at') || '0', 10);
    const isRestoredOffline = localStorage.getItem('vf_data_restored_offline') === 'true';

    // Periksa Cloud jika timestamp Cloud lebih baru/berubah, belum pernah sync, atau habis restore offline
    if (cloudModifiedTime > lastSyncTime || cloudModifiedTime !== lastCloudFileMod || lastSyncTime === 0 || isRestoredOffline) {
      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${cloudFile.id}?alt=media`, {
        headers: { Authorization: `Bearer ${gdriveAccessToken}` }
      });
      if (!res.ok) {
        if (res.status === 401) {
          setSyncBadge('error', 'Perlu Login Ulang');
          return;
        }
        throw new Error(`HTTP ${res.status}`);
      }
      const encryptedContent = await res.text();
      const decryptedPayload = await decryptE2EE(encryptedContent, pin);

      if (decryptedPayload && decryptedPayload.data) {
        const localFp = buildCloudDataFingerprint(buildBackupPayload());
        const cloudFp = buildCloudDataFingerprint(decryptedPayload);

        // Data identik: sinkronkan timestamp tanpa memunculkan konflik
        if (localFp === cloudFp) {
          const syncTs = cloudModifiedTime || Date.now();
          localStorage.setItem('vf_last_sync_timestamp', String(syncTs));
          localStorage.setItem('vf_last_cloud_file_modified_at', String(syncTs));
          localStorage.setItem('vf_local_modified_timestamp', String(syncTs));
          localStorage.setItem('vf_gdrive_last_sync', new Date(syncTs).toISOString());
          localStorage.setItem('vf_last_synced_fingerprint', cloudFp);
          localStorage.removeItem('vf_data_restored_offline');
          updateGdriveSessionActivity();
          setSyncBadge('synced');
          return;
        }

        // Konflik sejati hanya terjadi jika perangkat INI memiliki perubahan lokal yang belum tersinkron (atau habis restore offline)
        if (hasLocalUnsyncedChanges()) {
          pendingConflictPayload = cloudFile;
          await showConflictComparisonModal(cloudFile, decryptedPayload);
          return;
        }

        // Perangkat ini tidak memiliki perubahan lokal yang tertinggal -> langsung terapkan pembaruan dari Cloud
        applyCloudPayloadState(decryptedPayload, cloudModifiedTime);
        setSyncBadge('downloaded');
        setTimeout(() => {
          if (!isSyncConflictLocked) setSyncBadge('synced');
        }, 3500);
      }
    } else {
      if (isSyncConflictLocked && pendingConflictPayload && cachedCloudConflictPayload) {
        openModal('sync-conflict-modal');
        return;
      }
      if (!isSyncConflictLocked) {
        if (hasPendingCloudChanges()) {
          setSyncBadge('waiting', 'Menunggu Sinkron');
        } else {
          setSyncBadge('synced');
        }
      }
    }
  } catch (err) {
    console.warn("Auto pull error:", err);
    setSyncBadge('error', 'Gagal Auto-Pull');
  } finally {
    isAutoPullInFlight = false;
  }
}

function waitForGoogleGsiClient(maxWaitMs = 6000) {
  return new Promise((resolve) => {
    if (typeof google !== 'undefined' && google.accounts && google.accounts.oauth2) {
      resolve(true);
      return;
    }
    const start = Date.now();
    const timer = setInterval(() => {
      if (typeof google !== 'undefined' && google.accounts && google.accounts.oauth2) {
        clearInterval(timer);
        resolve(true);
      } else if (Date.now() - start >= maxWaitMs) {
        clearInterval(timer);
        resolve(false);
      }
    }, 200);
  });
}

let isInitialCloudSyncRunning = false;

async function triggerInitialCloudAutoSync() {
  if (isInitialCloudSyncRunning) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    setSyncBadge('offline');
    return false;
  }
  if (!isGdriveSessionActive()) return false;

  const pin = (localStorage.getItem('vf_gdrive_pin_persistent') || sessionStorage.getItem('vf_gdrive_pin') || '').trim();
  if (!pin) return false;

  isInitialCloudSyncRunning = true;
  try {
    const savedToken = localStorage.getItem('vf_gdrive_access_token');
    const tokenExpiresAt = parseInt(localStorage.getItem('vf_gdrive_token_expires') || '0', 10);
    const needsRefresh = !savedToken || Date.now() >= (tokenExpiresAt - 60000);
    if (needsRefresh) {
      await waitForGoogleGsiClient(6000);
    }

    await autoPullFromCloud(true);
    if (!isSyncConflictLocked && hasPendingCloudChanges()) {
      await flushPendingCloudPush();
    }
    return true;
  } catch (err) {
    console.warn('Initial cloud auto-sync gagal:', err);
    return false;
  } finally {
    isInitialCloudSyncRunning = false;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    triggerInitialCloudAutoSync();
  });
}

function scheduleCloudAutoPush() {
  // Catat stempel waktu modifikasi lokal sebelum cek token agar edit offline sebelum login tetap terdeteksi
  const nowTs = Date.now();
  localStorage.setItem('vf_local_modified_timestamp', String(nowTs));

  if (isSyncConflictLocked) return; // Jangan jadwalkan jika dalam status konflik
  if (!isGdriveSessionActive()) return;
  const pin = (document.getElementById('gdrive-encryption-pin')?.value || localStorage.getItem('vf_gdrive_pin_persistent') || sessionStorage.getItem('vf_gdrive_pin') || '').trim();
  if (!pin) {
    setSyncBadge('error', 'PIN Cloud Kosong');
    return;
  }

  if (autoSyncPushTimer) clearTimeout(autoSyncPushTimer);
  setSyncBadge('waiting', 'Siap Sinkron...');

  // Coalesced debounce 2,5 detik: transaksi sudah tersimpan instan secara lokal, unggah digabung agar hemat data & tidak membebani Drive API
  autoSyncPushTimer = setTimeout(async () => {
    autoSyncPushTimer = null;
    if (!isSyncConflictLocked) {
      try {
        await executeCloudPush(pin);
      } catch (err) {
        console.warn('Coalesced auto push gagal:', err);
      }
    }
  }, CLOUD_PUSH_DEBOUNCE_MS);
}

async function executeCloudPush(pin, forcePush = false) {
  if (isSyncConflictLocked && !forcePush) return false;
  const token = await ensureValidGdriveToken();
  if (!token) {
    setSyncBadge('error', 'Perlu Login Ulang');
    return false;
  }

  // Single-flight guard: cegah request paralel ganda; antrekan 1 push berikutnya bila masih ada perubahan masuk
  if (isCloudPushInFlight) {
    pendingCloudPushPin = pin;
    pendingCloudPushForce = pendingCloudPushForce || forcePush;
    return false;
  }

  isCloudPushInFlight = true;
  try {
    const rawPayload = buildBackupPayload();
    const localFp = buildCloudDataFingerprint(rawPayload);
    const lastSyncTime = parseInt(localStorage.getItem('vf_last_sync_timestamp') || '0', 10);
    const lastSyncedFp = localStorage.getItem('vf_last_synced_fingerprint') || '';
    const isRestoredOffline = localStorage.getItem('vf_data_restored_offline') === 'true';

    setSyncBadge('syncing', 'Menyinkronkan...');
    const existingFile = await findGdriveBackupFile();

    if (existingFile && !forcePush) {
      const cloudModifiedTime = new Date(existingFile.modifiedTime).getTime();

      // Lewati enkripsi & unggah jika Cloud belum berubah dan payload lokal identik dengan snapshot sinkronisasi terakhir
      if (lastSyncTime > 0 && cloudModifiedTime <= lastSyncTime && !isRestoredOffline && lastSyncedFp && localFp === lastSyncedFp) {
        localStorage.setItem('vf_local_modified_timestamp', String(lastSyncTime));
        localStorage.setItem('vf_last_cloud_file_modified_at', String(cloudModifiedTime));
        updateGdriveSessionActivity();
        setSyncBadge('synced');
        return true;
      }

      // Unduh file Cloud untuk verifikasi konflik HANYA jika Cloud lebih baru, baru restore, atau belum pernah sync di perangkat ini
      if (cloudModifiedTime > lastSyncTime || isRestoredOffline || lastSyncTime === 0) {
        const checkRes = await fetch(`https://www.googleapis.com/drive/v3/files/${existingFile.id}?alt=media`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const encryptedCheck = await checkRes.text();
        const cloudPayload = await decryptE2EE(encryptedCheck, pin);
        const cloudFp = buildCloudDataFingerprint(cloudPayload);

        if (cloudFp === localFp) {
          const syncTs = cloudModifiedTime || Date.now();
          localStorage.removeItem('vf_data_restored_offline');
          localStorage.setItem('vf_last_sync_timestamp', String(syncTs));
          localStorage.setItem('vf_last_cloud_file_modified_at', String(syncTs));
          localStorage.setItem('vf_local_modified_timestamp', String(syncTs));
          localStorage.setItem('vf_gdrive_last_sync', new Date(syncTs).toISOString());
          localStorage.setItem('vf_last_synced_fingerprint', cloudFp);
          updateGdriveSessionActivity();
          setSyncBadge('synced');
          return true;
        }

        if (hasLocalUnsyncedChanges()) {
          // STOP! Konflik sejati terdeteksi -> kunci sinkron & tampilkan perbandingan
          isSyncConflictLocked = true;
          pendingConflictPayload = existingFile;
          await showConflictComparisonModal(existingFile, cloudPayload);
          return false;
        } else {
          // Tidak ada perubahan lokal yang belum tersimpan, jangan menimpa Cloud -> muat dari Cloud
          applyCloudPayloadState(cloudPayload, cloudModifiedTime);
          setSyncBadge('downloaded');
          setTimeout(() => {
            if (!isSyncConflictLocked) setSyncBadge('synced');
          }, 3500);
          return false;
        }
      }
    }

    const encryptedBody = await encryptE2EE(rawPayload, pin);
    const bodyBytes = (typeof TextEncoder !== 'undefined')
      ? new TextEncoder().encode(encryptedBody).length
      : String(encryptedBody || '').length;
    const canKeepAlive = bodyBytes <= 60000;

    let uploadRes;
    if (existingFile) {
      uploadRes = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${existingFile.id}?uploadType=media&fields=id,name,modifiedTime`, {
        method: 'PATCH',
        keepalive: canKeepAlive,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/octet-stream'
        },
        body: encryptedBody
      });
    } else {
      const metadata = { name: 'katalog_keuangan_secure.backup', parents: ['appDataFolder'] };
      const form = new FormData();
      form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
      form.append('file', new Blob([encryptedBody], { type: 'application/octet-stream' }));

      uploadRes = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form
      });
    }

    if (!uploadRes.ok) {
      if (uploadRes.status === 401) {
        const newToken = await ensureValidGdriveToken(true);
        if (newToken) {
          isCloudPushInFlight = false;
          return executeCloudPush(pin, forcePush);
        }
        setSyncBadge('error', 'Sesi Berakhir (48 Jam)');
        throw new Error('Sesi Google kedaluwarsa.');
      }
      const errRes = await uploadRes.json().catch(() => ({}));
      throw new Error(errRes.error?.message || `HTTP ${uploadRes.status}`);
    }

    const dataRes = await uploadRes.json();
    const serverModifiedTime = dataRes.modifiedTime ? new Date(dataRes.modifiedTime).getTime() : Date.now();
    const nowIso = new Date(serverModifiedTime).toISOString();

    localStorage.removeItem('vf_data_restored_offline');
    localStorage.setItem('vf_last_sync_timestamp', String(serverModifiedTime));
    localStorage.setItem('vf_last_cloud_file_modified_at', String(serverModifiedTime));
    localStorage.setItem('vf_local_modified_timestamp', String(serverModifiedTime));
    localStorage.setItem('vf_gdrive_last_sync', nowIso);
    localStorage.setItem('vf_last_synced_fingerprint', localFp);
    updateGdriveSessionActivity();

    const t = new Date(nowIso).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' });
    setText('gdrive-last-sync-label', `Sinkronisasi Cloud: ${t}`);

    setSyncBadge('synced');
    return true;
  } catch (err) {
    console.error("Auto push error:", err);
    setSyncBadge('error', 'Gagal Auto-Push');
    throw err;
  } finally {
    isCloudPushInFlight = false;
    if (pendingCloudPushPin && !isSyncConflictLocked) {
      const nextPin = pendingCloudPushPin;
      const nextForce = pendingCloudPushForce;
      pendingCloudPushPin = null;
      pendingCloudPushForce = false;
      const retryDelay = (typeof document !== 'undefined' && document.visibilityState === 'hidden') ? 0 : 120;
      setTimeout(() => {
        if (!isSyncConflictLocked) {
          executeCloudPush(nextPin, nextForce).catch(e => console.warn('Queued cloud push gagal:', e));
        }
      }, retryDelay);
    } else {
      pendingCloudPushPin = null;
      pendingCloudPushForce = false;
    }
  }
}

async function resolveConflictKeepLocal() {
  closeModal('sync-conflict-modal');
  isSyncConflictLocked = false;
  cachedCloudConflictPayload = null;
  pendingConflictPayload = null;

  const pin = (document.getElementById('gdrive-encryption-pin')?.value || localStorage.getItem('vf_gdrive_pin_persistent') || sessionStorage.getItem('vf_gdrive_pin') || '').trim();
  if (pin) {
    try {
      // Kirim parameter forcePush = true karena user secara sadar memilih menimpa Cloud
      const pushed = await executeCloudPush(pin, true);
      if (pushed) {
        localStorage.removeItem('vf_data_restored_offline');
        showAppAlert('Berhasil! Data perangkat ini telah diunggah dan memperbarui Google Drive.');
      }
    } catch (e) {
      showAppAlert('Gagal mengunggah data lokal ke cloud: ' + (e.message || e));
    }
  }
}

async function resolveConflictKeepCloud() {
  if (autoSyncPushTimer) {
    clearTimeout(autoSyncPushTimer);
    autoSyncPushTimer = null;
  }

  const pin = (document.getElementById('gdrive-encryption-pin')?.value || localStorage.getItem('vf_gdrive_pin_persistent') || sessionStorage.getItem('vf_gdrive_pin') || '').trim();
  let payload = cachedCloudConflictPayload;

  if (!payload && !pendingConflictPayload) {
    showAppAlert('Data konflik Cloud tidak ditemukan. Silakan gunakan tombol Pulihkan dari Cloud di menu Pengaturan.');
    return;
  }

  if (!payload && pendingConflictPayload && !pin) {
    showAppAlert('Harap masukkan PIN / Kata Sandi Enkripsi Google Drive terlebih dahulu.');
    return;
  }

  closeModal('sync-conflict-modal');
  isSyncConflictLocked = false; // Buka kunci pengaman

  try {
    // Jika belum ada di memori cache, unduh kembali dari cloud
    if (!payload && pendingConflictPayload) {
      const token = await ensureValidGdriveToken();
      if (!token) throw new Error('Sesi Google Drive tidak aktif.');
      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${pendingConflictPayload.id}?alt=media`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const encryptedContent = await res.text();
      payload = await decryptE2EE(encryptedContent, pin);
    }

    if (payload && payload.data) {
      const cloudTime = pendingConflictPayload?.modifiedTime ? new Date(pendingConflictPayload.modifiedTime).getTime() : Date.now();
      applyCloudPayloadState(payload, cloudTime);

      cachedCloudConflictPayload = null;
      pendingConflictPayload = null;
      setSyncBadge('synced');
      showAppAlert('Berhasil! Data perangkat ini telah diperbarui mengikuti data Google Drive.');
    } else {
      isSyncConflictLocked = true;
      showAppAlert('Data cadangan Google Drive tidak valid atau kosong.');
    }
  } catch (err) {
    isSyncConflictLocked = true;
    showAppAlert('Gagal memulihkan data dari cloud: ' + (err.message || err));
  }
}

async function syncUploadToGdrive() {
  const pin = (document.getElementById('gdrive-encryption-pin')?.value || localStorage.getItem('vf_gdrive_pin_persistent') || '').trim();
  if (!pin) {
    showAppAlert("Harap masukkan PIN / Kata Sandi Enkripsi terlebih dahulu!");
    return;
  }
  if (!gdriveAccessToken) {
    loginGdrive();
    return;
  }

  try {
    setSyncBadge('syncing', 'Mengunggah ke Cloud...');
    const uploaded = await executeCloudPush(pin);
    if (uploaded) {
      showAppAlert("Berhasil! Seluruh data hasil pemulihan telah dienkripsi dan tersimpan di Google Drive.");
    }
  } catch (err) {
    console.error("Gagal unggah manual:", err);
    showAppAlert("Gagal mengunggah ke Cloud: " + (err.message || "Periksa koneksi internet atau PIN enkripsi Anda."));
  }
}

async function syncDownloadFromGdrive() {
  const pin = (document.getElementById('gdrive-encryption-pin')?.value || localStorage.getItem('vf_gdrive_pin_persistent') || '').trim();
  if (!pin) {
    showAppAlert("Harap masukkan PIN / Kata Sandi Enkripsi Anda untuk membuka data!");
    return;
  }
  if (!gdriveAccessToken) {
    loginGdrive();
    return;
  }

  try {
    const file = await findGdriveBackupFile();
    if (!file) {
      showAppAlert("Tidak ditemukan berkas cadangan di Google Drive akun ini.");
      return;
    }

    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`, {
      headers: { Authorization: `Bearer ${gdriveAccessToken}` }
    });
    const encryptedContent = await res.text();
    const decryptedPayload = await decryptE2EE(encryptedContent, pin);

    const syncTime = file.modifiedTime ? new Date(file.modifiedTime).toISOString() : new Date().toISOString();
    localStorage.setItem('vf_gdrive_last_sync', syncTime);
    localStorage.setItem('vf_last_sync_timestamp', String(new Date(syncTime).getTime()));
    localStorage.setItem('vf_local_modified_timestamp', String(new Date(syncTime).getTime()));
    loadGdrivePrefs();

    promptRestoreConfirmation(decryptedPayload);
  } catch (err) {
    console.error(err);
    showAppAlert("Gagal mengunduh atau mendekripsi dari Google Drive. Pastikan PIN benar!");
  }
}
