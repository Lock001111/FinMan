// ==================== E2EE Encryption & Google Drive Cloud Sync / Conflict Resolution ====================

	// ==================== E2EE & GOOGLE DRIVE CLOUD SYNC ====================
let gdriveAccessToken = null;
let gdriveTokenClient = null;
let gdriveTokenClientConfigKey = '';
let activeGdriveTokenCallback = null;
let activeGdriveTokenErrorCallback = null;
let autoSyncPushTimer = null;
let cachedCloudFileId = null;
let pendingConflictPayload = null;
const CLOUD_PUSH_DEBOUNCE_MS = 2500;
let isCloudPushInFlight = false;
let isAutoPullInFlight = false;
let activeAutoPullPromise = null;
let queuedUserAutoPull = false;
let lastAutoPullCheckAt = 0;
let pendingTokenRefreshPromise = null;
let pendingTokenRefreshHasGesture = false;
let tokenRefreshAttemptSeq = 0;
let gdriveNeedsGestureRefresh = false;
let nextAutoGestureRefreshRetryAt = 0;
let lastAppReturnSyncAt = 0;
let prewarmGsiPromise = null;
let pendingCloudPushPin = null;
let pendingCloudPushForce = false;

let currentSyncBadgeStatus = 'offline';
let currentSyncBadgeText = 'Offline';
const SYNC_QUEUE_BASELINE_KEY = 'vf_synced_queue_baseline';
const CLOUD_SNAPSHOT_PREFIX = 'katalog_keuangan_snapshot_';
const CLOUD_SNAPSHOT_MAX = 5;
let cachedCloudSnapshots = [];
let isLoadingCloudSnapshots = false;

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
    customPaydayMode: norm.customPaydayMode === 'eom' ? 'eom' : 'date',
    customPaydayDate: Number(norm.customPaydayDate || 1),
    customPaydayEomOffset: Number(norm.customPaydayEomOffset ?? 1),
    dismissedTemplateSuggestions: Array.isArray(norm.dismissedTemplateSuggestions) ? norm.dismissedTemplateSuggestions : [],
    dashboardLayout: Array.isArray(norm.dashboardLayout) ? norm.dashboardLayout : [],
    settingsLayout: Array.isArray(norm.settingsLayout) ? norm.settingsLayout : []
  };
}

function normalizeCustomParamForSyncCompare(cp) {
  if (!cp || typeof cp !== 'object') return null;
  const params = (Array.isArray(cp.parameters) ? cp.parameters : []).map(p => {
    if (typeof p === 'string') return { name: p.trim(), unit: '' };
    return {
      name: String(p?.name || '').trim(),
      unit: String(p?.unit || '').trim(),
      type: String(p?.type || 'text').trim().toLowerCase()
    };
  }).filter(p => p.name !== '');
  return {
    id: String(cp.id || '').trim(),
    categoryId: String(cp.categoryId || '').trim(),
    subcategory: String(cp.subcategory || '').trim(),
    parameters: params
  };
}

function normalizeTemplateForSyncCompare(tpl) {
  if (!tpl || typeof tpl !== 'object') return null;
  const tType = (tpl.type === 'income' || tpl.type === 'expense' || tpl.type === 'transfer') ? tpl.type : 'expense';
  const tags = Array.isArray(tpl.tags)
    ? tpl.tags.map(t => String(t || '').trim().replace(/^#+/, '')).filter(Boolean)
    : [];
  const splits = (tType !== 'transfer' && Array.isArray(tpl.splits))
    ? tpl.splits.map(s => ({
        categoryId: String(s?.categoryId || '').trim(),
        subcategory: String(s?.subcategory || '').trim(),
        amount: Math.max(0, Number(s?.amount) || 0),
        note: String(s?.note || '').trim()
      })).filter(s => s.amount > 0)
    : [];
  return {
    id: String(tpl.id || '').trim(),
    name: String(tpl.name || '').trim(),
    type: tType,
    accountId: String(tpl.accountId || '').trim(),
    toAccountId: tType === 'transfer' ? String(tpl.toAccountId || '').trim() : '',
    categoryId: tType === 'transfer' ? '' : String(tpl.categoryId || '').trim(),
    subcategory: tType === 'transfer' ? '' : String(tpl.subcategory || '').trim(),
    amount: Math.max(0, Number(tpl.amount) || 0),
    adminFee: tType === 'transfer' ? Math.max(0, Number(tpl.adminFee) || 0) : 0,
    tags,
    note: String(tpl.note || '').trim(),
    promptCustomParam: tpl.promptCustomParam !== false,
    splits: splits.length >= 2 ? splits : []
  };
}

function buildCloudDataFingerprint(payload) {
  const d = payload?.data || {};
  const normParams = Array.isArray(d.customParameters)
    ? d.customParameters.map(normalizeCustomParamForSyncCompare).filter(Boolean)
    : [];
  const normTpls = Array.isArray(d.txTemplates)
    ? d.txTemplates.map(normalizeTemplateForSyncCompare).filter(Boolean)
    : [];
  const normalized = {
    accounts: d.accounts || [],
    categories: d.categories || [],
    transactions: d.transactions || [],
    budgets: d.budgets || {},
    budgetHistory: d.budgetHistory || [],
    recurringBills: d.recurringBills || [],
    customParameters: normParams,
    backupConfig: getComparableBackupConfig(d.backupConfig),
    isNetWorthHidden: Boolean(d.isNetWorthHidden),
    isBillsHidden: Boolean(d.isBillsHidden),
    dashPrivacy: Object.assign({ income: true, expense: false, savings: true }, d.dashPrivacy || {}),
    txPreferences: Object.assign({}, defaultTxPreferences, d.txPreferences || {}),
    savingsGoals: Array.isArray(d.savingsGoals) ? d.savingsGoals : [],
    txTemplates: normTpls,
    investmentAssets: Array.isArray(d.investmentAssets) ? d.investmentAssets : [],
    deletedTransactions: Array.isArray(d.deletedTransactions) ? d.deletedTransactions : [],
    reconcileLogs: Array.isArray(d.reconcileLogs) ? d.reconcileLogs : [],
    txEditLogs: Array.isArray(d.txEditLogs) ? d.txEditLogs : [],
    settingsLogs: Array.isArray(d.settingsLogs) ? d.settingsLogs : [],
    exclusionConfig: typeof normalizeExclusionConfig === 'function'
      ? normalizeExclusionConfig(d.exclusionConfig)
      : (d.exclusionConfig || { global: { enabled: true, txIds: [], categoryIds: [], subcategoryKeys: [] }, analysisLocal: { enabled: false, txIds: [], categoryIds: [], subcategoryKeys: [] } }),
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

function getRecentWidgetTxIdSet() {
  try {
    const raw = JSON.parse(localStorage.getItem('vf_recent_widget_tx_ids') || '[]');
    if (!Array.isArray(raw)) return new Set();
    return new Set(raw.map(id => String(id || '').trim()).filter(Boolean));
  } catch (_) {
    return new Set();
  }
}

function isWidgetOriginatedTx(tx, recentWidgetIds) {
  if (!tx || typeof tx !== 'object') return false;
  const wId = String(tx.widgetTxId || '').trim();
  if (wId) return true;
  const txId = String(tx.id || '').trim();
  return Boolean(txId && recentWidgetIds && recentWidgetIds.has(txId));
}

function stripBillScheduleAdvanceFields(bill) {
  if (!bill || typeof bill !== 'object') return bill;
  const copy = Object.assign({}, bill);
  delete copy.lastPaidDate;
  delete copy.lastPaidDueDate;
  delete copy.lastPaidAt;
  delete copy.lastPaidAmount;
  delete copy.lastPaidAccountId;
  delete copy.customDueDate;
  delete copy.dueDate;
  return copy;
}

function resolveSafeWidgetRecurringBillsMerge(localBillsRaw, cloudBillsRaw, hasCloudWidgetExpense, hasLocalWidgetExpense) {
  const localBills = Array.isArray(localBillsRaw) ? localBillsRaw : [];
  const cloudBills = Array.isArray(cloudBillsRaw) ? cloudBillsRaw : [];
  const localMap = new Map(localBills.map(b => [String(b?.id || ''), b]));
  const cloudMap = new Map(cloudBills.map(b => [String(b?.id || ''), b]));
  const allIds = new Set([...localMap.keys(), ...cloudMap.keys()].filter(Boolean));

  const mergedBills = [];
  let billNeedsPush = false;

  for (const id of allIds) {
    const lBill = localMap.get(id) || null;
    const cBill = cloudMap.get(id) || null;

    if (lBill && !cBill) {
      // Tagihan 1x bayar dihapus di Cloud saat widget membayar tagihan
      if (lBill.cycleType === 'once' && hasCloudWidgetExpense) continue;
      return null;
    }
    if (!lBill && cBill) {
      // Tagihan 1x bayar dihapus di Lokal saat widget membayar tagihan
      if (cBill.cycleType === 'once' && hasLocalWidgetExpense) {
        billNeedsPush = true;
        continue;
      }
      return null;
    }

    if (stableSerializeForSync(lBill) === stableSerializeForSync(cBill)) {
      mergedBills.push(cBill);
      continue;
    }

    // Hanya izinkan perbedaan jika murni field kemajuan jadwal bayar tagihan
    if (stableSerializeForSync(stripBillScheduleAdvanceFields(lBill)) !== stableSerializeForSync(stripBillScheduleAdvanceFields(cBill))) {
      return null;
    }
    if (!hasCloudWidgetExpense && !hasLocalWidgetExpense) {
      return null;
    }

    const lPaidDate = String(lBill.lastPaidDate || '');
    const cPaidDate = String(cBill.lastPaidDate || '');
    const lPaidAt = Number(lBill.lastPaidAt || 0);
    const cPaidAt = Number(cBill.lastPaidAt || 0);

    let winner = cBill;
    if (lPaidDate > cPaidDate || (lPaidDate === cPaidDate && lPaidAt > cPaidAt)) {
      winner = lBill;
      if (stableSerializeForSync(winner) !== stableSerializeForSync(cBill)) {
        billNeedsPush = true;
      }
    }
    mergedBills.push(winner);
  }

  // Pertahankan urutan Cloud untuk item yang tetap ada
  const mergedById = new Map(mergedBills.map(b => [String(b?.id || ''), b]));
  const ordered = [];
  cloudBills.forEach(cb => {
    const id = String(cb?.id || '');
    if (mergedById.has(id)) {
      ordered.push(mergedById.get(id));
      mergedById.delete(id);
    }
  });
  mergedById.forEach(b => ordered.push(b));

  return { mergedBills: ordered, billNeedsPush };
}

function tryAutoMergeWidgetOnlyConflict(cloudPayload, cloudModifiedTime) {
  if (!cloudPayload || !cloudPayload.data) return null;
  if (localStorage.getItem('vf_data_restored_offline') === 'true') return null;

  const cd = cloudPayload.data;
  const localTxList = Array.isArray(transactions) ? transactions : [];
  const cloudTxList = Array.isArray(cd.transactions) ? cd.transactions : [];
  const localDeleted = Array.isArray(deletedTransactions) ? deletedTransactions : [];
  const cloudDeleted = Array.isArray(cd.deletedTransactions) ? cd.deletedTransactions : [];
  const localDeletedIds = new Set(localDeleted.map(d => String(d?.id || '')).filter(Boolean));
  const cloudDeletedIds = new Set(cloudDeleted.map(d => String(d?.id || '')).filter(Boolean));
  const recentWidgetIds = getRecentWidgetTxIdSet();

  const localTxMap = new Map();
  const cloudTxMap = new Map();
  for (const t of localTxList) {
    if (!t || !t.id) return null;
    localTxMap.set(String(t.id), t);
  }
  for (const t of cloudTxList) {
    if (!t || !t.id) return null;
    cloudTxMap.set(String(t.id), t);
  }

  // Jika ada transaksi yang sama-sama ada di Lokal & Cloud namun isinya diubah -> konflik nyata
  for (const [id, lTx] of localTxMap.entries()) {
    const cTx = cloudTxMap.get(id);
    if (cTx && stableSerializeForSync(lTx) !== stableSerializeForSync(cTx)) {
      return null;
    }
  }

  const localOnlyTxs = [];
  for (const [id, lTx] of localTxMap.entries()) {
    if (cloudTxMap.has(id)) continue;
    if (cloudDeletedIds.has(id)) return null;
    if (!isWidgetOriginatedTx(lTx, recentWidgetIds)) return null;
    localOnlyTxs.push(lTx);
  }

  const cloudOnlyTxs = [];
  for (const [id, cTx] of cloudTxMap.entries()) {
    if (localTxMap.has(id)) continue;
    if (localDeletedIds.has(id)) return null;
    if (!isWidgetOriginatedTx(cTx, recentWidgetIds)) return null;
    cloudOnlyTxs.push(cTx);
  }

  const nonTxDiffs = computeNonTxConflicts(cloudPayload);
  let safeBillMerge = null;
  if (nonTxDiffs.length > 0) {
    const onlyRecurringBills = nonTxDiffs.length === 1 && nonTxDiffs[0].key === 'recurringBills';
    if (!onlyRecurringBills) return null;
    const hasCloudWidgetExpense = cloudOnlyTxs.some(t => t.type === 'expense')
      || cloudTxList.some(t => isWidgetOriginatedTx(t, recentWidgetIds) && t.type === 'expense');
    const hasLocalWidgetExpense = localOnlyTxs.some(t => t.type === 'expense')
      || localTxList.some(t => isWidgetOriginatedTx(t, recentWidgetIds) && t.type === 'expense');
    safeBillMerge = resolveSafeWidgetRecurringBillsMerge(
      recurringBills,
      cd.recurringBills,
      hasCloudWidgetExpense,
      hasLocalWidgetExpense
    );
    if (!safeBillMerge) return null;
  }

  // Izinkan juga kasus tanpa tx baru hanya jika ada penyesuaian jadwal tagihan widget
  // atau urutan array transaksi berbeda tanpa perbedaan isi (mis. karena worker & app jalan bersamaan).
  const hasOrderOnlyDiff = localOnlyTxs.length === 0
    && cloudOnlyTxs.length === 0
    && nonTxDiffs.length === 0
    && (localTxList.some(t => isWidgetOriginatedTx(t, recentWidgetIds))
      || cloudTxList.some(t => isWidgetOriginatedTx(t, recentWidgetIds)))
    && stableSerializeForSync(localTxList) !== stableSerializeForSync(cloudTxList);

  if (localOnlyTxs.length === 0 && cloudOnlyTxs.length === 0 && !safeBillMerge && !hasOrderOnlyDiff) {
    return null;
  }

  const mergedPayload = JSON.parse(JSON.stringify(cloudPayload));
  const seenIds = new Set();
  const seenWidgetIds = new Set();
  const mergedTransactions = [];

  const pushUnique = (tx) => {
    const id = String(tx?.id || '');
    const wid = String(tx?.widgetTxId || '').trim();
    if (!id || seenIds.has(id) || (wid && seenWidgetIds.has(wid))) return;
    seenIds.add(id);
    if (wid) seenWidgetIds.add(wid);
    mergedTransactions.push(tx);
  };

  // Taruh transaksi widget lokal terbaru di atas agar tetap rapi dan langsung terlihat
  localOnlyTxs.forEach(pushUnique);
  cloudTxList.forEach(pushUnique);

  mergedPayload.data.transactions = mergedTransactions;
  if (safeBillMerge) {
    mergedPayload.data.recurringBills = safeBillMerge.mergedBills;
  }

  const needsPush = localOnlyTxs.length > 0 || Boolean(safeBillMerge && safeBillMerge.billNeedsPush);
  return {
    payload: mergedPayload,
    needsPush,
    cloudFp: buildCloudDataFingerprint(cloudPayload),
    localOnlyCount: localOnlyTxs.length,
    cloudOnlyCount: cloudOnlyTxs.length,
    cloudModifiedTime: cloudModifiedTime || Date.now()
  };
}

function computeNonTxConflicts(cloudPayload) {
  const cd = cloudPayload?.data || {};
  const diffs = [];

  const summarizeArrayDiff = (key, label, localArrRaw, cloudArrRaw, idFn, nameFn, formatDiffFn, pairDetailFn) => {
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
    const details = [];

    localMap.forEach((lItem, id) => {
      if (!cloudMap.has(id)) {
        const nm = nameFn(lItem);
        added.push(nm);
        details.push({
          item: nm,
          local: pairDetailFn ? pairDetailFn(lItem, null).local : 'Ada di HP ini',
          cloud: 'Tidak ada di Cloud'
        });
      } else {
        const cItem = cloudMap.get(id);
        if (stableSerializeForSync(lItem) !== stableSerializeForSync(cItem)) {
          const nm = nameFn(lItem);
          const modDesc = formatDiffFn ? formatDiffFn(lItem, cItem) : '';
          modified.push(modDesc ? `${nm} (${modDesc})` : nm);
          if (pairDetailFn) {
            const pd = pairDetailFn(lItem, cItem);
            details.push({ item: nm, local: pd.local, cloud: pd.cloud });
          } else {
            details.push({
              item: nm,
              local: modDesc ? `Lokal: ${modDesc}` : 'Versi berbeda di HP ini',
              cloud: modDesc ? 'Lihat versi terbaru di Drive' : 'Versi berbeda di Cloud'
            });
          }
        }
      }
    });
    cloudMap.forEach((cItem, id) => {
      if (!localMap.has(id)) {
        const nm = nameFn(cItem);
        removed.push(nm);
        details.push({
          item: nm,
          local: 'Tidak ada di HP ini',
          cloud: pairDetailFn ? pairDetailFn(null, cItem).cloud : 'Ada di Cloud'
        });
      }
    });

    if (details.length === 0) {
      details.push({
        item: 'Urutan / Struktur',
        local: `${localArr.length} item (urutan lokal)`,
        cloud: `${cloudArr.length} item (urutan Cloud)`
      });
    }

    const parts = [];
    const formatList = (prefix, list) => {
      if (list.length === 0) return '';
      const shown = list.slice(0, 3).join(', ');
      const extra = list.length > 3 ? ` +${list.length - 3} lainnya` : '';
      return `${prefix}: ${shown}${extra}`;
    };
    if (added.length) parts.push(formatList('Lokal', added));
    if (removed.length) parts.push(formatList('Cloud', removed));
    if (modified.length) parts.push(formatList('Diubah', modified));

    diffs.push({
      key,
      label,
      detail: parts.length > 0
        ? parts.join(' • ')
        : `Urutan berbeda (Lokal: ${localArr.length} • Cloud: ${cloudArr.length})`,
      details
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

  const normLocalParams = (Array.isArray(customParameters) ? customParameters : []).map(normalizeCustomParamForSyncCompare).filter(Boolean);
  const normCloudParams = (Array.isArray(cd.customParameters) ? cd.customParameters : []).map(normalizeCustomParamForSyncCompare).filter(Boolean);
  summarizeArrayDiff(
    'customParameters',
    'Parameter Custom Transaksi',
    normLocalParams,
    normCloudParams,
    (p, idx) => p?.id || `${p?.categoryId}:${p?.subcategory}` || idx,
    (p) => p?.subcategory || 'Parameter',
    (l, c) => {
      const lp = (l?.parameters || []).map(x => `${x.name}${x.unit ? ` (${x.unit})` : ''}`).join(', ');
      const cp = (c?.parameters || []).map(x => `${x.name}${x.unit ? ` (${x.unit})` : ''}`).join(', ');
      return lp !== cp ? 'Isi field berbeda' : 'Kategori/subkategori berbeda';
    },
    (l, c) => ({
      local: l ? ((l.parameters || []).map(x => `${x.name}${x.unit ? ` (${x.unit})` : ''}`).join(', ') || 'Tanpa parameter') : 'Tidak ada',
      cloud: c ? ((c.parameters || []).map(x => `${x.name}${x.unit ? ` (${x.unit})` : ''}`).join(', ') || 'Tanpa parameter') : 'Tidak ada'
    })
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

  const normLocalTpls = (Array.isArray(txTemplates) ? txTemplates : []).map(normalizeTemplateForSyncCompare).filter(Boolean);
  const normCloudTpls = (Array.isArray(cd.txTemplates) ? cd.txTemplates : []).map(normalizeTemplateForSyncCompare).filter(Boolean);
  summarizeArrayDiff(
    'txTemplates',
    'Template Transaksi Cepat',
    normLocalTpls,
    normCloudTpls,
    (t, idx) => t?.id || idx,
    (t) => t?.name || 'Template',
    (l, c) => {
      const ch = [];
      if (Number(l.amount || 0) !== Number(c.amount || 0)) ch.push(`${formatCurrency(l.amount || 0)} vs ${formatCurrency(c.amount || 0)}`);
      if (Boolean(l.promptCustomParam) !== Boolean(c.promptCustomParam)) ch.push('Pop-up Param');
      if ((l.note || '') !== (c.note || '')) ch.push('Catatan');
      if ((l.subcategory || '') !== (c.subcategory || '')) ch.push('Subkategori');
      return ch.join(', ');
    },
    (l, c) => {
      const fmt = (it) => {
        if (!it) return 'Tidak ada';
        const parts = [formatCurrency(it.amount || 0)];
        if (it.subcategory) parts.push(it.subcategory);
        if (it.note) parts.push(`"${it.note.slice(0, 28)}"`);
        parts.push(it.promptCustomParam ? 'Pop-up Param: Ya' : 'Pop-up Param: Tidak');
        return parts.join(' • ');
      };
      return { local: fmt(l), cloud: fmt(c) };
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
      const ch = [];
      if (Number(l.currentValue || 0) !== Number(c.currentValue || 0)) {
        ch.push(`Nilai ${formatCurrency(l.currentValue || 0)} vs ${formatCurrency(c.currentValue || 0)}`);
      }
      const lHistLen = Array.isArray(l.history) ? l.history.length : 0;
      const cHistLen = Array.isArray(c.history) ? c.history.length : 0;
      if (lHistLen !== cHistLen) {
        ch.push(`Riwayat ${lHistLen} vs ${cHistLen} titik`);
      }
      return ch.join(', ');
    }
  );

  summarizeArrayDiff(
    'deletedTransactions',
    'Tempat Sampah Transaksi (30 Hari)',
    deletedTransactions,
    Array.isArray(cd.deletedTransactions) ? cd.deletedTransactions : [],
    (t, idx) => t?.id || idx,
    (t) => `${t?.note || t?.subcategory || 'Transaksi'} (${t?.date || '-'})`
  );

  summarizeArrayDiff(
    'reconcileLogs',
    'Riwayat Log Rekonsiliasi',
    reconcileLogs,
    Array.isArray(cd.reconcileLogs) ? cd.reconcileLogs : [],
    (r, idx) => r?.id || idx,
    (r) => `${r?.accountName || 'Rekening'} (${r?.date || '-'})`
  );

  summarizeArrayDiff(
    'txEditLogs',
    'Log Edit & Konflik Transaksi',
    typeof txEditLogs !== 'undefined' ? txEditLogs : [],
    Array.isArray(cd.txEditLogs) ? cd.txEditLogs : [],
    (l, idx) => l?.id || idx,
    (l) => `${l?.txLabel || 'Transaksi'} (${l?.txDate || '-'})`
  );

  summarizeArrayDiff(
    'settingsLogs',
    'Log Perubahan & Konflik Pengaturan',
    typeof settingsLogs !== 'undefined' ? settingsLogs : [],
    Array.isArray(cd.settingsLogs) ? cd.settingsLogs : [],
    (l, idx) => l?.id || idx,
    (l) => `${l?.section || 'Pengaturan'}: ${l?.label || '-'}`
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
      ch.push(`Rekening Pengeluaran: ${findAccName(localPrefs.defaultAccountId)} vs ${findAccName(cloudPrefs.defaultAccountId)}`);
    }
    if ((localPrefs.defaultCategoryId || '') !== (cloudPrefs.defaultCategoryId || '')) {
      ch.push(`Kategori Pengeluaran: ${findCatName(localPrefs.defaultCategoryId)} vs ${findCatName(cloudPrefs.defaultCategoryId)}`);
    }
    if ((localPrefs.defaultIncomeAccountId || '') !== (cloudPrefs.defaultIncomeAccountId || '')) {
      ch.push(`Rekening Pemasukan: ${findAccName(localPrefs.defaultIncomeAccountId)} vs ${findAccName(cloudPrefs.defaultIncomeAccountId)}`);
    }
    if ((localPrefs.defaultIncomeCategoryId || '') !== (cloudPrefs.defaultIncomeCategoryId || '')) {
      ch.push(`Kategori Pemasukan: ${findCatName(localPrefs.defaultIncomeCategoryId)} vs ${findCatName(cloudPrefs.defaultIncomeCategoryId)}`);
    }
    if ((localPrefs.defaultTransferFromAccountId || '') !== (cloudPrefs.defaultTransferFromAccountId || '')) {
      ch.push(`Rekening Asal Transfer: ${findAccName(localPrefs.defaultTransferFromAccountId)} vs ${findAccName(cloudPrefs.defaultTransferFromAccountId)}`);
    }
    if ((localPrefs.defaultTransferToAccountId || '') !== (cloudPrefs.defaultTransferToAccountId || '')) {
      ch.push(`Rekening Tujuan Transfer: ${findAccName(localPrefs.defaultTransferToAccountId)} vs ${findAccName(cloudPrefs.defaultTransferToAccountId)}`);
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
    const localPaydayLabel = typeof getCustomPaydaySpec === 'function'
      ? getCustomPaydaySpec(localUi).shortLabel
      : `Tgl ${localUi.customPaydayDate || 1}`;
    const cloudPaydayLabel = typeof getCustomPaydaySpec === 'function'
      ? getCustomPaydaySpec(cloudUi).shortLabel
      : `Tgl ${cloudUi.customPaydayDate || 1}`;
    if (localPaydayLabel !== cloudPaydayLabel) {
      ch.push(`Jadwal Gajian: ${localPaydayLabel} vs ${cloudPaydayLabel}`);
    }
    if (stableSerializeForSync(localUi.dashboardLayout) !== stableSerializeForSync(cloudUi.dashboardLayout)) {
      ch.push('Urutan / Visibilitas Kartu Dashboard');
    }
    if (stableSerializeForSync(localUi.settingsLayout) !== stableSerializeForSync(cloudUi.settingsLayout)) {
      ch.push('Urutan Menu Pengaturan');
    }
    if (stableSerializeForSync(localUi.dismissedTemplateSuggestions || []) !== stableSerializeForSync(cloudUi.dismissedTemplateSuggestions || [])) {
      ch.push('Daftar Saran Template Diabaikan');
    }
    const uiDetails = [];
    if (localUi.dashboardPieMode !== cloudUi.dashboardPieMode) {
      uiDetails.push({ item: 'Grafik Pengeluaran', local: localUi.dashboardPieMode, cloud: cloudUi.dashboardPieMode });
    }
    if (localPaydayLabel !== cloudPaydayLabel) {
      uiDetails.push({ item: 'Jadwal Gajian', local: localPaydayLabel, cloud: cloudPaydayLabel });
    }
    if (stableSerializeForSync(localUi.dashboardLayout) !== stableSerializeForSync(cloudUi.dashboardLayout)) {
      uiDetails.push({ item: 'Tata Letak Dashboard', local: 'Urutan/visibilitas lokal', cloud: 'Urutan/visibilitas Cloud' });
    }
    if (stableSerializeForSync(localUi.settingsLayout) !== stableSerializeForSync(cloudUi.settingsLayout)) {
      uiDetails.push({ item: 'Urutan Menu Pengaturan', local: 'Susunan lokal', cloud: 'Susunan Cloud' });
    }
    if (stableSerializeForSync(localUi.dismissedTemplateSuggestions || []) !== stableSerializeForSync(cloudUi.dismissedTemplateSuggestions || [])) {
      uiDetails.push({
        item: 'Saran Template Diabaikan',
        local: `${(localUi.dismissedTemplateSuggestions || []).length} item`,
        cloud: `${(cloudUi.dismissedTemplateSuggestions || []).length} item`
      });
    }
    diffs.push({
      key: 'uiPrefs',
      label: 'Tampilan & Tata Letak Aplikasi',
      detail: ch.join(' • ') || 'Perbedaan konfigurasi tampilan/tata letak',
      details: uiDetails
    });
  }

  const localExcl = typeof normalizeExclusionConfig === 'function'
    ? normalizeExclusionConfig(typeof exclusionConfig !== 'undefined' ? exclusionConfig : null)
    : null;
  const cloudExcl = typeof normalizeExclusionConfig === 'function'
    ? normalizeExclusionConfig(cd.exclusionConfig)
    : null;
  if (localExcl && cloudExcl && stableSerializeForSync(localExcl) !== stableSerializeForSync(cloudExcl)) {
    const gL = localExcl.global.txIds.length + localExcl.global.categoryIds.length + localExcl.global.subcategoryKeys.length;
    const gC = cloudExcl.global.txIds.length + cloudExcl.global.categoryIds.length + cloudExcl.global.subcategoryKeys.length;
    const aL = localExcl.analysisLocal.txIds.length + localExcl.analysisLocal.categoryIds.length + localExcl.analysisLocal.subcategoryKeys.length;
    const aC = cloudExcl.analysisLocal.txIds.length + cloudExcl.analysisLocal.categoryIds.length + cloudExcl.analysisLocal.subcategoryKeys.length;
    diffs.push({
      key: 'exclusionConfig',
      label: 'Aturan Pengecualian Transaksi',
      detail: `Global: ${gL} vs ${gC} • Analisa: ${aL} vs ${aC}`,
      details: [
        {
          item: 'Pengecualian Global',
          local: `${localExcl.global.enabled ? 'Aktif' : 'Nonaktif'} (${localExcl.global.txIds.length} trx, ${localExcl.global.categoryIds.length} kat, ${localExcl.global.subcategoryKeys.length} sub)`,
          cloud: `${cloudExcl.global.enabled ? 'Aktif' : 'Nonaktif'} (${cloudExcl.global.txIds.length} trx, ${cloudExcl.global.categoryIds.length} kat, ${cloudExcl.global.subcategoryKeys.length} sub)`
        },
        {
          item: 'Pengecualian Analisa',
          local: `${localExcl.analysisLocal.enabled ? 'Aktif' : 'Nonaktif'} (${localExcl.analysisLocal.txIds.length} trx, ${localExcl.analysisLocal.categoryIds.length} kat, ${localExcl.analysisLocal.subcategoryKeys.length} sub)`,
          cloud: `${cloudExcl.analysisLocal.enabled ? 'Aktif' : 'Nonaktif'} (${cloudExcl.analysisLocal.txIds.length} trx, ${cloudExcl.analysisLocal.categoryIds.length} kat, ${cloudExcl.analysisLocal.subcategoryKeys.length} sub)`
        }
      ]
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
    } else if ((localAppLock.hashAlgo || '') !== (cloudAppLock.hashAlgo || '')) {
      ch.push('Format Pengaman PIN Diperbarui');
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
  if (Array.isArray(d.deletedTransactions)) deletedTransactions = d.deletedTransactions;
  if (Array.isArray(d.reconcileLogs)) reconcileLogs = d.reconcileLogs;
  if (Array.isArray(d.txEditLogs) && typeof txEditLogs !== 'undefined') txEditLogs = d.txEditLogs;
  if (Array.isArray(d.settingsLogs) && typeof settingsLogs !== 'undefined') settingsLogs = d.settingsLogs;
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
  if (d.exclusionConfig !== undefined && typeof exclusionConfig !== 'undefined') {
    exclusionConfig = typeof normalizeExclusionConfig === 'function'
      ? normalizeExclusionConfig(d.exclusionConfig)
      : d.exclusionConfig;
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
  saveSyncQueueBaseline();

  const labelEl = document.getElementById('gdrive-last-sync-label');
  if (labelEl) {
    const formattedSyncTime = new Date(cloudSyncIso).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' });
    setText('gdrive-last-sync-label', `Sinkronisasi Cloud: ${formattedSyncTime}`);
  }

  if (typeof initPickers === 'function') initPickers();
  if (typeof renderAppLockSettingsUI === 'function') renderAppLockSettingsUI();
  if (typeof applyThemeSettings === 'function') applyThemeSettings();
  renderAll();
  if (typeof NativeBridge !== 'undefined' && typeof NativeBridge.syncWidgetSnapshotNow === 'function') {
    NativeBridge.syncWidgetSnapshotNow();
  }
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
    'Perlu Refresh Sesi': 'Perlu Refresh',
    'Perlu Refresh': 'Perlu Refresh',
    'Memeriksa Cloud...': 'Cek Cloud...',
    'Menyinkronkan...': 'Menyinkron...',
    'Mengunggah ke Cloud...': 'Mengunggah...',
    'Data Baru Dimuat': 'Data Baru',
    'PIN Cloud Kosong': 'PIN Kosong',
    'Konflik Data (Terkunci)': 'Konflik Data',
    'Konflik Data': 'Konflik Data',
    'Sesi Berakhir (48 Jam)': 'Sesi Berakhir',
    'Sesi Berakhir (7 Hari)': 'Sesi Berakhir',
    'Sesi Berakhir': 'Sesi Berakhir',
    'Login Gagal': 'Login Gagal',
    'Perlu Login Ulang': 'Perlu Login',
    'Perlu Login': 'Perlu Login',
    'Gagal Auto-Pull': 'Gagal Pull',
    'Gagal Auto-Push': 'Gagal Push'
  };
  if (compactMap[txt]) return compactMap[txt];
  if (status === 'refresh') return 'Perlu Refresh';
  if (status === 'synced') return 'Tersinkron';
  if (status === 'downloaded') return 'Data Baru';
  if (status === 'offline') return 'Offline';
  return txt;
}

function hashSyncItemForQueue(val) {
  const str = stableSerializeForSync(val);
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

function buildSyncQueueBaseline(payload = null) {
  const src = payload && payload.data
    ? payload.data
    : {
        accounts: typeof accounts !== 'undefined' ? accounts : [],
        categories: typeof categories !== 'undefined' ? categories : [],
        transactions: typeof transactions !== 'undefined' ? transactions : [],
        budgets: typeof budgets !== 'undefined' ? budgets : {},
        budgetHistory: typeof budgetHistory !== 'undefined' ? budgetHistory : [],
        recurringBills: typeof recurringBills !== 'undefined' ? recurringBills : [],
        customParameters: typeof customParameters !== 'undefined' ? customParameters : [],
        backupConfig: typeof backupConfig !== 'undefined' ? backupConfig : defaultBackupConfig,
        isNetWorthHidden: typeof isNetWorthHidden !== 'undefined' ? isNetWorthHidden : true,
        isBillsHidden: typeof isBillsHidden !== 'undefined' ? isBillsHidden : false,
        dashPrivacy: typeof dashPrivacy !== 'undefined' ? dashPrivacy : { income: true, expense: false, savings: true },
        txPreferences: typeof txPreferences !== 'undefined' ? txPreferences : defaultTxPreferences,
        savingsGoals: typeof savingsGoals !== 'undefined' ? savingsGoals : [],
        txTemplates: typeof txTemplates !== 'undefined' ? txTemplates : [],
        investmentAssets: typeof investmentAssets !== 'undefined' ? investmentAssets : [],
        deletedTransactions: typeof deletedTransactions !== 'undefined' ? deletedTransactions : [],
        reconcileLogs: typeof reconcileLogs !== 'undefined' ? reconcileLogs : [],
        txEditLogs: typeof txEditLogs !== 'undefined' ? txEditLogs : [],
        settingsLogs: typeof settingsLogs !== 'undefined' ? settingsLogs : [],
        uiPrefs: typeof uiPrefs !== 'undefined' ? uiPrefs : {},
        exclusionConfig: typeof exclusionConfig !== 'undefined' ? exclusionConfig : {},
        appLockConfig: typeof appLockConfig !== 'undefined' ? appLockConfig : {},
        settingPrefs: typeof getCurrentSettingPrefsSnapshot === 'function' ? getCurrentSettingPrefsSnapshot() : {}
      };

  const txHashes = {};
  (Array.isArray(src.transactions) ? src.transactions : []).forEach((tx, idx) => {
    const id = String(tx?.id || idx);
    txHashes[id] = hashSyncItemForQueue(tx);
  });

  const normParams = (Array.isArray(src.customParameters) ? src.customParameters : []).map(normalizeCustomParamForSyncCompare).filter(Boolean);
  const normTpls = (Array.isArray(src.txTemplates) ? src.txTemplates : []).map(normalizeTemplateForSyncCompare).filter(Boolean);

  return {
    tx: txHashes,
    accounts: hashSyncItemForQueue(src.accounts || []),
    categories: hashSyncItemForQueue(src.categories || []),
    budgets: hashSyncItemForQueue({ budgets: src.budgets || {}, budgetHistory: src.budgetHistory || [] }),
    recurringBills: hashSyncItemForQueue(src.recurringBills || []),
    customParameters: hashSyncItemForQueue(normParams),
    savingsGoals: hashSyncItemForQueue(src.savingsGoals || []),
    txTemplates: hashSyncItemForQueue(normTpls),
    investmentAssets: hashSyncItemForQueue(src.investmentAssets || []),
    deletedTransactions: hashSyncItemForQueue(src.deletedTransactions || []),
    reconcileLogs: hashSyncItemForQueue(src.reconcileLogs || []),
    txEditLogs: hashSyncItemForQueue(src.txEditLogs || []),
    settingsLogs: hashSyncItemForQueue(src.settingsLogs || []),
    settings: hashSyncItemForQueue({
      backupConfig: getComparableBackupConfig(src.backupConfig),
      isNetWorthHidden: Boolean(src.isNetWorthHidden),
      isBillsHidden: Boolean(src.isBillsHidden),
      dashPrivacy: Object.assign({ income: true, expense: false, savings: true }, src.dashPrivacy || {}),
      txPreferences: Object.assign({}, defaultTxPreferences, src.txPreferences || {}),
      exclusionConfig: typeof normalizeExclusionConfig === 'function' ? normalizeExclusionConfig(src.exclusionConfig) : (src.exclusionConfig || {}),
      uiPrefs: getComparableUiPrefs(src.uiPrefs),
      settingPrefs: getComparableSettingPrefs(src.settingPrefs),
      appLockConfig: typeof normalizeAppLockConfig === 'function'
        ? normalizeAppLockConfig(src.appLockConfig)
        : (src.appLockConfig || {})
    })
  };
}

function saveSyncQueueBaseline(payload = null) {
  try {
    const baseline = buildSyncQueueBaseline(payload);
    localStorage.setItem(SYNC_QUEUE_BASELINE_KEY, JSON.stringify(baseline));
  } catch (err) {
    console.warn('Gagal menyimpan baseline antrean sync:', err);
  }
}

function getPendingCloudSyncQueueDetails() {
  let baseline = null;
  try {
    const raw = localStorage.getItem(SYNC_QUEUE_BASELINE_KEY);
    if (raw) baseline = JSON.parse(raw);
  } catch (_) {
    baseline = null;
  }

  const hasPendingFlag = typeof hasPendingCloudChanges === 'function' ? hasPendingCloudChanges() : false;
  const isRestoredOffline = localStorage.getItem('vf_data_restored_offline') === 'true';
  const curBaseline = buildSyncQueueBaseline();

  if (!baseline || typeof baseline !== 'object' || !baseline.tx) {
    return {
      hasBaseline: false,
      hasPending: hasPendingFlag || isRestoredOffline,
      isRestoredOffline,
      txAdded: 0,
      txModified: 0,
      txDeleted: 0,
      configSections: [],
      summaryLines: hasPendingFlag || isRestoredOffline
        ? ['Seluruh data lokal (hasil pemulihan/edit offline) siap diunggah ke Cloud']
        : [],
      txPreviews: [],
      totalItems: hasPendingFlag || isRestoredOffline ? 1 : 0
    };
  }

  const prevTxMap = baseline.tx || {};
  const localTxs = Array.isArray(transactions) ? transactions : [];
  const localTxIds = new Set();

  let txAdded = 0;
  let txModified = 0;
  let txDeleted = 0;
  const txPreviews = [];

  localTxs.forEach(tx => {
    const id = String(tx?.id || '');
    if (!id) return;
    localTxIds.add(id);
    const curHash = curBaseline.tx[id];
    const label = tx.note || tx.subcategory || (tx.type === 'transfer' ? 'Transfer Dana' : 'Transaksi');
    if (!prevTxMap[id]) {
      txAdded += 1;
      if (txPreviews.length < 4) {
        txPreviews.push({ action: 'Baru', label, date: tx.date || '', amount: tx.amount || 0, type: tx.type });
      }
    } else if (prevTxMap[id] !== curHash) {
      txModified += 1;
      if (txPreviews.length < 4) {
        txPreviews.push({ action: 'Diubah', label, date: tx.date || '', amount: tx.amount || 0, type: tx.type });
      }
    }
  });

  Object.keys(prevTxMap).forEach(id => {
    if (!localTxIds.has(id)) {
      txDeleted += 1;
    }
  });

  const sectionLabels = [
    ['accounts', 'Rekening & Saldo Awal'],
    ['categories', 'Kategori & Subkategori'],
    ['budgets', 'Anggaran Bulanan'],
    ['recurringBills', 'Tagihan Berulang'],
    ['customParameters', 'Parameter Kustom'],
    ['savingsGoals', 'Target Tabungan'],
    ['txTemplates', 'Template Transaksi Cepat'],
    ['investmentAssets', 'Portofolio Investasi'],
    ['deletedTransactions', 'Tempat Sampah 30 Hari'],
    ['reconcileLogs', 'Log Rekonsiliasi'],
    ['txEditLogs', 'Log Edit Transaksi'],
    ['settingsLogs', 'Log Pengaturan'],
    ['settings', 'Pengaturan Aplikasi & Privasi']
  ];

  const configSections = [];
  sectionLabels.forEach(([key, lbl]) => {
    if (baseline[key] && curBaseline[key] && baseline[key] !== curBaseline[key]) {
      configSections.push(lbl);
    }
  });

  const summaryLines = [];
  if (txAdded > 0) summaryLines.push(`${txAdded} transaksi baru`);
  if (txModified > 0) summaryLines.push(`${txModified} transaksi diubah`);
  if (txDeleted > 0) summaryLines.push(`${txDeleted} transaksi dihapus / masuk sampah`);
  if (configSections.length > 0) summaryLines.push(`${configSections.join(', ')}`);

  const totalItems = txAdded + txModified + txDeleted + configSections.length;

  return {
    hasBaseline: true,
    hasPending: hasPendingFlag || isRestoredOffline || totalItems > 0,
    isRestoredOffline,
    txAdded,
    txModified,
    txDeleted,
    configSections,
    summaryLines,
    txPreviews,
    totalItems
  };
}

function renderSyncQueueLiveBox() {
  const box = document.getElementById('sync-queue-live-box');
  if (!box) return;

  const details = getPendingCloudSyncQueueDetails();
  const sessionActive = isCloudAuthSessionActive();
  const hasSavedToken = Boolean(getStoredGdriveAccessToken());
  const tokenValid = isGdriveTokenValid(30000);
  const canSilentRefresh = isNativeSilentCloudAuth();
  const clientId = getGdriveClientId();
  const ownerEmail = getGdriveOwnerEmail();
  const pin = getGdrivePin();
  const hasPin = Boolean(pin);
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  const lastSyncIso = localStorage.getItem('vf_gdrive_last_sync');
  const lastSyncStr = lastSyncIso ? new Date(lastSyncIso).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' }) : 'Belum pernah';
  const needsReconnect = !sessionActive || (!canSilentRefresh && (!hasSavedToken || !tokenValid)) || gdriveNeedsGestureRefresh || currentSyncBadgeStatus === 'refresh' || currentSyncBadgeStatus === 'error';

  const statusBannerCls = currentSyncBadgeStatus === 'synced'
    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
    : (currentSyncBadgeStatus === 'waiting' || currentSyncBadgeStatus === 'refresh'
        ? 'bg-amber-50 border-amber-200 text-amber-900'
        : (currentSyncBadgeStatus === 'syncing'
            ? 'bg-blue-50 border-blue-200 text-blue-900'
            : (currentSyncBadgeStatus === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-slate-50 border-slate-200 text-slate-800')));

  let reconnectBoxHtml = '';
  if (isOnline && hasGdriveClientConfig() && hasPin && !isSyncConflictLocked && needsReconnect && (sessionActive || ownerEmail || localStorage.getItem('vf_gdrive_last_sync'))) {
    const isSessionActiveRefresh = sessionActive && (gdriveNeedsGestureRefresh || !tokenValid);
    const ctaTitle = isSessionActiveRefresh
      ? 'Token Sesi Google Perlu Diperbarui'
      : 'Sesi Google Drive Terputus / Kedaluwarsa';
    const ctaDesc = isSessionActiveRefresh
      ? (isAndroidNativeCloudAuth()
          ? 'Klik tombol di bawah untuk memperbarui token Google Android & menyinkronkan data.'
          : (isDesktopNativeCloudAuth()
              ? 'Klik tombol di bawah untuk memperbarui token Google Desktop & menyinkronkan data.'
              : 'Browser memblokir pembaruan token otomatis di latar belakang. Klik tombol di bawah untuk memperbarui token & sinkronkan data dalam 1 klik.'))
      : 'Klik tombol di bawah untuk login kembali ke akun Google dan menyinkronkan data tanpa perlu membuka Pengaturan.';
    const ctaBtnText = isSessionActiveRefresh
      ? 'Perbarui Sesi & Sinkronkan'
      : 'Login Google & Sinkronkan';
    reconnectBoxHtml = `
      <div class="p-3 rounded-xl bg-blue-50 border border-blue-200 space-y-2">
        <div class="flex items-start gap-2">
          <i data-lucide="refresh-cw" class="w-4 h-4 text-blue-600 shrink-0 mt-0.5"></i>
          <div class="min-w-0 flex-1">
            <span class="font-bold text-blue-950 block">${escapeHtml(ctaTitle)}</span>
            <p class="text-[11px] text-blue-800 mt-0.5 leading-snug">${escapeHtml(ctaDesc)}</p>
          </div>
        </div>
        <div class="flex justify-end">
          <button type="button" onclick="refreshGdriveSessionAndSync()" class="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold inline-flex items-center gap-1.5 shadow-2xs transition">
            <i data-lucide="log-in" class="w-3.5 h-3.5"></i> ${escapeHtml(ctaBtnText)}
          </button>
        </div>
      </div>
    `;
  }

  let queueBodyHtml = '';
  if (isSyncConflictLocked) {
    queueBodyHtml = `
      <div class="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center justify-between gap-2">
        <span>Terdapat konflik versi Cloud vs Lokal yang belum diselesaikan.</span>
        <button type="button" onclick="closeModal('sync-badge-modal'); openModal('sync-conflict-modal');" class="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] shrink-0">Tinjau Konflik</button>
      </div>
    `;
  } else if (details.hasPending) {
    const previewHtml = details.txPreviews.length > 0 ? `
      <div class="space-y-1 pt-1.5 border-t border-amber-200/70">
        ${details.txPreviews.map(p => `
          <div class="flex items-center justify-between gap-2 text-[11px]">
            <span class="truncate text-amber-950"><span class="font-bold">[${escapeHtml(p.action)}]</span> ${escapeHtml(p.label)}</span>
            <span class="font-bold tabular-nums shrink-0 text-amber-900">${formatCurrency(p.amount)}</span>
          </div>
        `).join('')}
      </div>
    ` : '';

    queueBodyHtml = `
      <div class="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
        <div class="flex items-center justify-between gap-2">
          <span class="font-bold text-amber-950 flex items-center gap-1.5">
            <i data-lucide="upload-cloud" class="w-4 h-4 text-amber-600 shrink-0"></i>
            <span>Antrean Perubahan Lokal</span>
          </span>
          ${details.totalItems > 0 ? `<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-bold">${details.totalItems} item</span>` : ''}
        </div>
        <div class="text-[11px] text-amber-900 font-medium">
          ${details.summaryLines.length > 0 ? details.summaryLines.map(s => escapeHtml(s)).join(' • ') : 'Perubahan lokal menunggu jadwal unggah otomatis ke Cloud.'}
        </div>
        ${previewHtml}
        ${sessionActive && hasPin && isOnline ? `
          <div class="pt-1 flex justify-end">
            <button type="button" onclick="triggerManualFlushFromSyncModal()" class="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1.5 shadow-2xs transition">
              <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i> Sinkronkan Sekarang
            </button>
          </div>
        ` : `
          <div class="pt-1 flex items-center justify-between gap-2 text-[11px] text-amber-800">
            <span>${!isOnline ? 'Perangkat sedang offline.' : (!hasGdriveClientConfig() ? 'Atur Google OAuth Client ID di Pengaturan.' : (!hasPin ? 'Masukkan PIN enkripsi Google Drive di Pengaturan.' : 'Klik tombol Login/Perbarui Sesi di atas untuk sinkronisasi.'))}</span>
            ${isOnline && (!hasGdriveClientConfig() || !hasPin) ? `<button type="button" onclick="closeModal('sync-badge-modal'); switchTab('settings'); setTimeout(() => document.getElementById('setting-backup-body')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150);" class="px-2 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-bold shrink-0">Pengaturan</button>` : ''}
          </div>
        `}
      </div>
    `;
  } else {
    queueBodyHtml = `
      <div class="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-emerald-800 flex items-center justify-between gap-2 text-[11px]">
        <div class="flex items-center gap-2 min-w-0">
          <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-600 shrink-0"></i>
          <span>Tidak ada antrean perubahan tertunda. Data lokal sudah bersih.</span>
        </div>
        ${sessionActive && hasPin && isOnline && tokenValid && !gdriveNeedsGestureRefresh ? `
          <button type="button" onclick="refreshGdriveSessionAndSync()" class="h-7 px-2.5 rounded-lg bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold text-[10px] shrink-0 transition">Cek Cloud</button>
        ` : ''}
      </div>
    `;
  }

  box.innerHTML = `
    <div class="p-3 rounded-xl border ${statusBannerCls} flex items-center justify-between gap-2">
      <div class="min-w-0">
        <span class="text-[10px] font-bold uppercase opacity-75 block">Status Saat Ini</span>
        <span class="text-xs sm:text-sm font-extrabold block truncate">${escapeHtml(currentSyncBadgeText)}</span>
        ${ownerEmail ? `<span class="text-[10px] opacity-80 block truncate">${escapeHtml(ownerEmail)}</span>` : ''}
      </div>
      <div class="text-right text-[10px] opacity-80 shrink-0">
        <span class="block">Sync Terakhir:</span>
        <strong class="font-semibold">${escapeHtml(lastSyncStr)}</strong>
      </div>
    </div>
    ${reconnectBoxHtml}
    ${queueBodyHtml}
  `;

  if (typeof lucide !== 'undefined') lucide.createIcons();
}

async function triggerManualFlushFromSyncModal() {
  const pin = getGdrivePin();
  if (!pin) {
    showAppAlert('Harap masukkan PIN Enkripsi Google Drive di Pengaturan terlebih dahulu.');
    return;
  }
  if (!hasGdriveClientConfig()) {
    showAppAlert('Harap masukkan Google OAuth Client ID di Pengaturan terlebih dahulu.');
    return;
  }
  try {
    setSyncBadge('syncing', 'Mengunggah ke Cloud...');
    renderSyncQueueLiveBox();
    let token = await ensureValidGdriveToken(false);
    if (!token) {
      loginGdrive(async () => {
        renderSyncQueueLiveBox();
        if (typeof showAppToast === 'function') {
          showAppToast('Sinkronisasi Selesai', 'Sesi diperbarui dan perubahan lokal berhasil disinkronkan.', { tone: 'emerald', duration: 3500 });
        }
      });
      return;
    }
    const ok = await executeCloudPush(pin);
    renderSyncQueueLiveBox();
    if (ok && typeof showAppToast === 'function') {
      showAppToast('Sinkronisasi Selesai', 'Semua perubahan lokal berhasil diunggah dan dienkripsi ke Google Drive.', { tone: 'emerald', duration: 3500 });
    }
  } catch (err) {
    renderSyncQueueLiveBox();
    showAppAlert('Gagal menyinkronkan ke Cloud: ' + (err.message || err));
  }
}

async function refreshGdriveSessionAndSync() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    showAppAlert('Perangkat sedang offline. Hubungkan internet terlebih dahulu.');
    return;
  }
  if (!hasGdriveClientConfig()) {
    closeModal('sync-badge-modal');
    if (typeof switchTab === 'function') switchTab('settings');
    setTimeout(() => document.getElementById('gdrive-client-id')?.focus(), 180);
    showAppAlert('Harap isi Google OAuth Client ID di menu Pengaturan terlebih dahulu.');
    return;
  }
  const pin = getGdrivePin();
  if (!pin) {
    closeModal('sync-badge-modal');
    if (typeof switchTab === 'function') switchTab('settings');
    setTimeout(() => document.getElementById('gdrive-encryption-pin')?.focus(), 180);
    showAppAlert('Harap isi PIN Enkripsi Google Drive di menu Pengaturan terlebih dahulu.');
    return;
  }

  const isTauriWin = typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.isTauriDesktopRuntime === 'function' && DesktopBridge.isTauriDesktopRuntime();
  const typedSecret = String(document.getElementById('gdrive-client-secret')?.value || '').trim();
  const desktopSt = (isTauriWin && typeof DesktopBridge.getDesktopOAuthStatus === 'function') ? DesktopBridge.getDesktopOAuthStatus() : null;
  if (isTauriWin && isCloudAuthSessionActive() && !isNativeSilentCloudAuth() && (typedSecret || desktopSt?.hasClientSecret)) {
    await activateDesktopNativeOAuth();
    return;
  }

  if (isCloudAuthSessionActive() && isGdriveTokenValid(60000) && !gdriveNeedsGestureRefresh) {
    setSyncBadge('syncing', 'Menyinkronkan...');
    renderSyncQueueLiveBox();
    await autoPullFromCloud(false);
    if (!isSyncConflictLocked && hasPendingCloudChanges()) {
      await flushPendingCloudPush();
    }
    renderSyncQueueLiveBox();
    return;
  }

  if (isCloudAuthSessionActive() && isNativeSilentCloudAuth()) {
    setSyncBadge('syncing', 'Memperbarui Sesi...');
    renderSyncQueueLiveBox();
    const refreshedTok = await ensureValidGdriveToken(true, { fromUserGesture: true });
    if (refreshedTok) {
      await autoPullFromCloud(false);
      if (!isSyncConflictLocked && hasPendingCloudChanges()) {
        await flushPendingCloudPush();
      }
      renderSyncQueueLiveBox();
      if (typeof showAppToast === 'function') {
        showAppToast('Sinkronisasi Cloud Aktif', 'Sesi Google Drive diperbarui dan data telah disinkronkan.', { tone: 'emerald', duration: 3000, dedupeKey: 'gdrive-refresh' });
      }
      return;
    }
  }

  // Jalankan refresh / login langsung dari klik pengguna (synchronous user gesture)
  loginGdrive(async () => {
    renderSyncQueueLiveBox();
    if (typeof showAppToast === 'function') {
      showAppToast('Sinkronisasi Cloud Aktif', 'Sesi Google Drive diperbarui dan data telah disinkronkan.', { tone: 'emerald', duration: 3000, dedupeKey: 'gdrive-refresh' });
    }
  });
}

function setSyncBadge(status, customText = '') {
  const btn = document.getElementById('sync-status-badge-btn');
  const dot = document.getElementById('sync-badge-dot');
  const text = document.getElementById('sync-badge-text');

  const styles = {
    synced: { dot: 'bg-emerald-500', btn: 'bg-emerald-50 border-emerald-200 text-emerald-800', label: 'Tersinkron' },
    waiting: { dot: 'bg-amber-500 animate-ping', btn: 'bg-amber-50 border-amber-200 text-amber-800', label: customText || 'Siap Sync...' },
    refresh: { dot: 'bg-amber-500', btn: 'bg-amber-50 border-amber-200 text-amber-800', label: customText || 'Perlu Refresh' },
    syncing: { dot: 'bg-blue-500 animate-pulse', btn: 'bg-blue-50 border-blue-200 text-blue-800', label: customText || 'Menyinkron...' },
    downloaded: { dot: 'bg-purple-500', btn: 'bg-purple-50 border-purple-200 text-purple-800', label: 'Data Baru Dimuat' },
    error: { dot: 'bg-rose-500', btn: 'bg-rose-50 border-rose-200 text-rose-800', label: customText || 'Perlu Login' },
    offline: { dot: 'bg-slate-400', btn: 'bg-slate-50 border-slate-200 text-slate-500', label: 'Offline' }
  };

  const cur = styles[status] || styles.offline;
  const fullLabel = cur.label;
  currentSyncBadgeStatus = status;
  currentSyncBadgeText = fullLabel;

  if (btn && dot && text) {
    const compactLabel = getCompactSyncBadgeLabel(status, fullLabel);
    const tooltipLabel = status === 'refresh'
      ? `${fullLabel} — klik untuk perbarui sesi & sinkronkan`
      : fullLabel;
    dot.className = `w-2.5 h-2.5 rounded-full shrink-0 ${cur.dot}`;
    btn.className = `h-9 w-9 sm:w-[136px] shrink-0 overflow-hidden flex items-center justify-center gap-1.5 px-0 sm:px-2.5 rounded-lg border text-xs font-bold transition shadow-sm ${cur.btn}`;
    btn.removeAttribute('title');
    btn.setAttribute('data-tooltip', tooltipLabel);
    text.textContent = compactLabel;
  }

  const modalEl = document.getElementById('sync-badge-modal');
  if (modalEl && !modalEl.classList.contains('hidden')) {
    renderSyncQueueLiveBox();
  }

  if (typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.isTauriDesktopRuntime === 'function' && DesktopBridge.isTauriDesktopRuntime() && !isTrayPopupContext()) {
    if (status === 'synced' && typeof DesktopBridge.clearDesktopCloudSyncFailureStreak === 'function') {
      DesktopBridge.clearDesktopCloudSyncFailureStreak();
    } else if (status === 'error' && typeof DesktopBridge.notifyDesktopCloudSyncIssueIfNeeded === 'function') {
      if (['Sesi Berakhir', 'Perlu Login Ulang', 'Perlu Login'].includes(fullLabel)) {
        DesktopBridge.notifyDesktopCloudSyncIssueIfNeeded('auth', fullLabel);
      } else if (fullLabel === 'Gagal Auto-Pull' || /gagal/i.test(fullLabel)) {
        DesktopBridge.notifyDesktopCloudSyncIssueIfNeeded('error', fullLabel);
      }
    }
  }
}

function openSyncBadgeModal() {
  renderSyncQueueLiveBox();
  openModal('sync-badge-modal');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

let gdrivePrefsNativeSyncTimer = null;

function saveGdrivePrefs(options = {}) {
  const { fromInput = false, fromUserBlur = false } = options || {};
  const isExplicitFieldEdit = Boolean(fromInput || fromUserBlur);
  const prevClientId = (localStorage.getItem('vf_gdrive_client_id') || '').trim();
  const prevPin = (localStorage.getItem('vf_gdrive_pin_persistent') || '').trim();
  const clientEl = document.getElementById('gdrive-client-id');
  const pinEl = document.getElementById('gdrive-encryption-pin');
  const rawClientVal = clientEl ? String(clientEl.value || '').trim() : prevClientId;
  const rawPinVal = pinEl ? String(pinEl.value || '').trim() : prevPin;

  const clientId = (!rawClientVal && prevClientId && !isExplicitFieldEdit) ? prevClientId : rawClientVal;
  // Jangan timpa PIN tersimpan dengan string kosong kecuali user benar-benar menghapus isi input PIN
  const pin = (!rawPinVal && prevPin && !isExplicitFieldEdit) ? prevPin : rawPinVal;
  if (pin && pinEl && !pinEl.value) {
    pinEl.value = pin;
  }

  const changed = clientId !== prevClientId || pin !== prevPin;
  if (changed) {
    localStorage.setItem('vf_gdrive_client_id', clientId);
    localStorage.setItem('vf_gdrive_pin_persistent', pin);
    if (pin) {
      localStorage.removeItem('vf_gdrive_pin_explicitly_cleared');
      try { sessionStorage.setItem('vf_gdrive_pin', pin); } catch (_) {}
    } else {
      if (isExplicitFieldEdit) {
        localStorage.setItem('vf_gdrive_pin_explicitly_cleared', 'true');
      }
      try { sessionStorage.removeItem('vf_gdrive_pin'); } catch (_) {}
    }
  }

  const explicitPinClear = Boolean(!pin && isExplicitFieldEdit);
  if (typeof NativeBridge !== 'undefined' && typeof NativeBridge.syncCloudConfigNow === 'function') {
    if (fromInput) {
      if (gdrivePrefsNativeSyncTimer) clearTimeout(gdrivePrefsNativeSyncTimer);
      gdrivePrefsNativeSyncTimer = setTimeout(() => {
        gdrivePrefsNativeSyncTimer = null;
        NativeBridge.syncCloudConfigNow({ explicitClear: explicitPinClear });
      }, 450);
    } else if (changed || explicitPinClear) {
      if (gdrivePrefsNativeSyncTimer) {
        clearTimeout(gdrivePrefsNativeSyncTimer);
        gdrivePrefsNativeSyncTimer = null;
      }
      NativeBridge.syncCloudConfigNow({ explicitClear: explicitPinClear });
    }
  }
  if (isExplicitFieldEdit && typeof updateGdriveStatusUI === 'function') {
    updateGdriveStatusUI(isCloudAuthSessionActive());
  }

  if (!changed) return;

  if (clientId !== prevClientId) {
    gdriveTokenClient = null;
    gdriveTokenClientConfigKey = '';
  }
  if (!fromInput && isCloudAuthSessionActive()) {
    if (!pin) {
      setSyncBadge('error', 'PIN Cloud Kosong');
    } else if (typeof navigator !== 'undefined' && navigator.onLine) {
      triggerInitialCloudAutoSync();
    }
  } else if (fromInput && isCloudAuthSessionActive() && !pin) {
    setSyncBadge('error', 'PIN Cloud Kosong');
  }
}
	
	// ==================== STATE PENGUNCIAN KONFLIK SINKRONISASI ====================
let isSyncConflictLocked = false;
let cachedCloudConflictPayload = null;
let cachedCloudConflictModifiedTime = 0;

// Batalkan sinkronisasi (Zero Overwrite) saat user memilih "Batal / Tinjau Nanti"
function cancelSyncConflict() {
  closeModal('sync-conflict-modal');
  isSyncConflictLocked = true;
  setSyncBadge('error', 'Konflik Data (Terkunci)');
}

// Menghitung komparasi data lokal vs data cloud secara mendalam
async function showConflictComparisonModal(cloudFileMeta, cloudDecryptedPayload) {
  cachedCloudConflictPayload = cloudDecryptedPayload;
  cachedCloudConflictModifiedTime = cloudFileMeta?.modifiedTime
    ? new Date(cloudFileMeta.modifiedTime).getTime()
    : Date.now();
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
  const localEffTxs = typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global', transactions) : transactions;
  localEffTxs.forEach(tx => {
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
  const cloudGlobalExcl = (typeof normalizeExclusionConfig === 'function' && cloudDecryptedPayload?.data?.exclusionConfig)
    ? normalizeExclusionConfig(cloudDecryptedPayload.data.exclusionConfig).global
    : null;
  const cloudEffTxs = (cloudGlobalExcl && cloudGlobalExcl.enabled && typeof filterSplitTransactionByRuleSets === 'function' && typeof matchesExclusionRuleSet === 'function')
    ? cloudTxs.reduce((acc, tx) => {
        if (!tx) return acc;
        const isSplitRec = typeof isSplitTransaction === 'function'
          ? isSplitTransaction(tx)
          : (tx.isSplit && Array.isArray(tx.splits) && tx.splits.length > 0);
        if (isSplitRec) {
          const kept = filterSplitTransactionByRuleSets(tx, [cloudGlobalExcl]);
          if (kept) acc.push(kept);
        } else if (!matchesExclusionRuleSet(tx, cloudGlobalExcl)) {
          acc.push(tx);
        }
        return acc;
      }, [])
    : cloudTxs;
  cloudEffTxs.forEach(tx => {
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

  // Tampilkan badge jumlah perbedaan (selalu rapi 1 baris di HP)
  const diffBadge = document.getElementById('conflict-diff-badge');
  if (diffBadge) {
    if (diffItems.length > 0 && nonTxDiffs.length > 0) {
      diffBadge.textContent = `${diffItems.length} Trx • ${nonTxDiffs.length} Atur`;
    } else if (nonTxDiffs.length > 0) {
      diffBadge.textContent = `${nonTxDiffs.length} Pengaturan`;
    } else {
      diffBadge.textContent = `${diffItems.length} Transaksi`;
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
          ? 'Diubah'
          : (isLocal ? 'Lokal saja' : 'Cloud saja');
        const t = item.tx;
        const amtStr = (t.type === 'expense' ? '-' : '+') + formatCurrency(t.amount);
        const amtColor = (t.type === 'expense' ? 'text-rose-600' : 'text-emerald-600');

        return `
          <div class="p-2 rounded-xl bg-white border border-slate-200/80 flex items-start justify-between gap-2">
            <div class="space-y-0.5 flex-1 min-w-0">
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="text-[9px] font-bold px-1.5 py-0.5 rounded-md whitespace-nowrap shrink-0 ${badgeClass}">${originText}</span>
                <span class="font-bold text-slate-800 truncate text-[11px]">${escapeHtml(t.note || item.catName)}</span>
              </div>
              <div class="text-[10px] text-slate-400 flex items-center gap-1 flex-wrap">
                <span class="tabular-nums">${escapeHtml(t.date)}</span>
                <span>•</span>
                <span class="text-slate-500 font-medium">${escapeHtml(item.accName)}</span>
                ${t.subcategory ? `<span>•</span><span class="bg-slate-100 px-1 rounded text-slate-600">${escapeHtml(t.subcategory)}</span>` : ''}
                ${isMod && item.cloudTx ? `<span class="text-purple-600 font-semibold">(Cloud: ${formatCurrency(item.cloudTx.amount)})</span>` : ''}
              </div>
            </div>
            <div class="text-right shrink-0">
              <span class="font-extrabold text-[11px] whitespace-nowrap tabular-nums ${amtColor}">${amtStr}</span>
            </div>
          </div>
        `;
      }).join('');

      const nonTxHtml = nonTxDiffs.map((nd, idx) => {
        const detailRows = (Array.isArray(nd.details) && nd.details.length > 0)
          ? nd.details
          : [{ item: nd.label, local: nd.detail || 'Berbeda dengan Cloud', cloud: 'Lihat data terbaru di Drive' }];
        const detailsHtml = detailRows.map(row => `
          <div class="p-2 rounded-lg bg-slate-50 border border-slate-200/75 space-y-1 text-[10px]">
            <div class="font-bold text-slate-700">${escapeHtml(row.item || 'Perbedaan')}</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <div class="px-2 py-1 rounded bg-emerald-50/80 border border-emerald-200/70 text-emerald-900">
                <span class="font-bold block text-[9px] uppercase text-emerald-700">Lokal (HP Ini)</span>
                <span class="break-words">${escapeHtml(row.local || '-')}</span>
              </div>
              <div class="px-2 py-1 rounded bg-blue-50/80 border border-blue-200/70 text-blue-900">
                <span class="font-bold block text-[9px] uppercase text-blue-700">Cloud (Drive)</span>
                <span class="break-words">${escapeHtml(row.cloud || '-')}</span>
              </div>
            </div>
          </div>
        `).join('');

        return `
          <div class="rounded-xl bg-white border border-amber-200/80 overflow-hidden">
            <button type="button" onclick="toggleConflictSettingAccordion('conflict-set-acc-${idx}', this)" class="w-full p-2 text-left flex items-start justify-between gap-2 hover:bg-amber-50/40 transition">
              <div class="space-y-0.5 flex-1 min-w-0">
                <div class="flex items-center gap-1.5 min-w-0">
                  <span class="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 whitespace-nowrap shrink-0">Pengaturan</span>
                  <span class="font-bold text-slate-800 truncate text-[11px]">${escapeHtml(nd.label)}</span>
                </div>
                <div class="text-[10px] text-slate-500 leading-snug line-clamp-2">${escapeHtml(nd.detail)}</div>
              </div>
              <span class="inline-flex items-center gap-1 text-[9px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded whitespace-nowrap shrink-0 mt-0.5">
                <span>Bandingkan</span>
                <i data-lucide="chevron-down" class="w-3 h-3 transition-transform duration-200 conflict-acc-chev"></i>
              </span>
            </button>
            <div id="conflict-set-acc-${idx}" class="hidden px-2 pb-2 pt-1 space-y-1.5 border-t border-amber-100 bg-amber-50/20">
              ${detailsHtml}
            </div>
          </div>
        `;
      }).join('');

      // Prioritaskan perbedaan Transaksi di bagian paling atas, diikuti Parameter & Pengaturan lainnya
      listContainer.innerHTML = txHtml + nonTxHtml;
    }
  }

  if (typeof updateConflictSmartMergePreview === 'function') {
    const policySelect = document.getElementById('conflict-merge-policy');
    if (policySelect) policySelect.value = 'latest';
    updateConflictSmartMergePreview();
  }

  openModal('sync-conflict-modal');
  lucide.createIcons();
}

	// ==================== SESI GOOGLE 7 HARI & INSTANT SYNC ====================
const GDRIVE_SESSION_MAX_IDLE = 7 * 24 * 60 * 60 * 1000; // 7 Hari dalam milidetik

function isAndroidNativeCloudAuth() {
  return typeof NativeBridge !== 'undefined' && typeof NativeBridge.isAndroidNative === 'function' && NativeBridge.isAndroidNative();
}

function isDesktopNativeCloudAuth() {
  return typeof DesktopBridge !== 'undefined'
    && typeof DesktopBridge.isTauriDesktopRuntime === 'function'
    && DesktopBridge.isTauriDesktopRuntime()
    && typeof DesktopBridge.hasDesktopNativeOAuth === 'function'
    && DesktopBridge.hasDesktopNativeOAuth();
}

function isNativeSilentCloudAuth() {
  return isAndroidNativeCloudAuth() || isDesktopNativeCloudAuth();
}

async function ensureDesktopOAuthReadyIfTauri() {
  if (typeof DesktopBridge !== 'undefined'
    && typeof DesktopBridge.isTauriDesktopRuntime === 'function'
    && DesktopBridge.isTauriDesktopRuntime()
    && typeof DesktopBridge.ensureDesktopOAuthStatusReady === 'function') {
    try {
      await DesktopBridge.ensureDesktopOAuthStatusReady();
    } catch (_) {}
  }
}

function isDesktopNativeCredentialsConfigured() {
  if (typeof DesktopBridge === 'undefined'
    || typeof DesktopBridge.isTauriDesktopRuntime !== 'function'
    || !DesktopBridge.isTauriDesktopRuntime()) {
    return false;
  }
  if (isDesktopNativeCloudAuth()) return true;
  const oauthSt = typeof DesktopBridge.getDesktopOAuthStatus === 'function'
    ? DesktopBridge.getDesktopOAuthStatus()
    : null;
  const typedSecret = typeof document !== 'undefined'
    ? String(document.getElementById('gdrive-client-secret')?.value || '').trim()
    : '';
  return Boolean(
    typedSecret
    || oauthSt?.hasClientSecret
    || oauthSt?.hasCredentials
    || oauthSt?.hasRefreshToken
  );
}

function getGdriveClientId() {
  const desktopId = (typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.getDesktopOAuthStatus === 'function')
    ? String(DesktopBridge.getDesktopOAuthStatus()?.clientId || '').trim()
    : '';
  return (document.getElementById('gdrive-client-id')?.value || localStorage.getItem('vf_gdrive_client_id') || desktopId || '').trim();
}

function hasGdriveClientConfig() {
  return isNativeSilentCloudAuth() || Boolean(getGdriveClientId());
}

function getGdrivePin() {
  return (document.getElementById('gdrive-encryption-pin')?.value || localStorage.getItem('vf_gdrive_pin_persistent') || sessionStorage.getItem('vf_gdrive_pin') || '').trim();
}

function getGdriveOwnerEmail() {
  return (localStorage.getItem('vf_gdrive_owner_email') || '').trim().toLowerCase();
}

function hasBrowserUserActivation() {
  return typeof navigator !== 'undefined' && navigator.userActivation
    ? Boolean(navigator.userActivation.isActive)
    : false;
}

function getStoredGdriveAccessToken() {
  if (gdriveAccessToken) return gdriveAccessToken;
  try {
    const sessTok = sessionStorage.getItem('vf_gdrive_access_token');
    if (sessTok) return sessTok;
  } catch (_) {}
  // One-time migration: pindahkan token lama dari localStorage ke sessionStorage lalu hapus dari disk
  try {
    const legacyTok = localStorage.getItem('vf_gdrive_access_token');
    if (legacyTok) {
      try { sessionStorage.setItem('vf_gdrive_access_token', legacyTok); } catch (_) {}
      localStorage.removeItem('vf_gdrive_access_token');
      return legacyTok;
    }
  } catch (_) {}
  return null;
}

function setStoredGdriveAccessToken(token) {
  gdriveAccessToken = token || null;
  try {
    if (gdriveAccessToken) {
      sessionStorage.setItem('vf_gdrive_access_token', gdriveAccessToken);
    } else {
      sessionStorage.removeItem('vf_gdrive_access_token');
    }
  } catch (_) {}
  try { localStorage.removeItem('vf_gdrive_access_token'); } catch (_) {}
}

function clearStoredGdriveAccessToken() {
  gdriveAccessToken = null;
  try { sessionStorage.removeItem('vf_gdrive_access_token'); } catch (_) {}
  try { localStorage.removeItem('vf_gdrive_access_token'); } catch (_) {}
}

function isGdriveTokenValid(bufferMs = 60000) {
  const savedToken = getStoredGdriveAccessToken();
  const tokenExpiresAt = parseInt(localStorage.getItem('vf_gdrive_token_expires') || '0', 10);
  return Boolean(savedToken && tokenExpiresAt && Date.now() < (tokenExpiresAt - bufferMs));
}

function isGdriveSessionActive() {
  const lastActive = parseInt(localStorage.getItem('vf_gdrive_session_last_active') || '0', 10);
  if (!lastActive) return false;
  return (Date.now() - lastActive) <= GDRIVE_SESSION_MAX_IDLE;
}

function isCloudAuthSessionActive() {
  return isGdriveSessionActive()
    || (isDesktopNativeCloudAuth() && localStorage.getItem('vf_gdrive_manual_logout') !== 'true');
}

function updateGdriveSessionActivity() {
  localStorage.setItem('vf_gdrive_session_last_active', String(Date.now()));
}

function updateSyncBadgeForRefreshNeeded() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setSyncBadge('offline');
    return;
  }
  if (isSyncConflictLocked) return;
  if (!getGdrivePin()) {
    setSyncBadge('error', 'PIN Cloud Kosong');
    return;
  }
  gdriveNeedsGestureRefresh = true;
  setSyncBadge('refresh', hasPendingCloudChanges() ? 'Perlu Refresh' : 'Perlu Refresh');
  updateGdriveStatusUI(true);
}

function applyReceivedGdriveAccessToken(token, expiresInSec = 3300, nativeEmail = '') {
  setStoredGdriveAccessToken(token);
  const expSec = parseInt(expiresInSec, 10) || 3300;
  localStorage.setItem('vf_gdrive_token_expires', String(Date.now() + (expSec * 1000) - 30000));
  localStorage.removeItem('vf_gdrive_manual_logout');
  if (nativeEmail) {
    localStorage.setItem('vf_gdrive_owner_email', String(nativeEmail).trim().toLowerCase());
  }
  gdriveNeedsGestureRefresh = false;

  updateGdriveSessionActivity();
  updateGdriveStatusUI(true);
  if (!isSyncConflictLocked) {
    setSyncBadge(hasPendingCloudChanges() ? 'waiting' : 'synced');
  }
  saveGdrivePrefs();
  if (typeof NativeBridge !== 'undefined' && typeof NativeBridge.syncCloudConfigNow === 'function') {
    NativeBridge.syncCloudConfigNow();
  }

  fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,permissionId)', {
    headers: { Authorization: `Bearer ${gdriveAccessToken}` }
  }).then(r => r.ok ? r.json() : null).then(info => {
    if (info && info.user) {
      if (info.user.permissionId) localStorage.setItem('vf_gdrive_owner_pid', String(info.user.permissionId));
      if (info.user.emailAddress) {
        localStorage.setItem('vf_gdrive_owner_email', String(info.user.emailAddress).toLowerCase());
        updateGdriveStatusUI(true);
        if (typeof NativeBridge !== 'undefined' && typeof NativeBridge.syncCloudConfigNow === 'function') {
          NativeBridge.syncCloudConfigNow();
        }
      }
    }
  }).catch(() => {});
}

function prewarmGdriveAuthClient() {
  if (isTrayPopupContext() || isNativeSilentCloudAuth() || isDesktopNativeCredentialsConfigured()) {
    return Promise.resolve(true);
  }
  if (typeof DesktopBridge !== 'undefined'
    && typeof DesktopBridge.isTauriDesktopRuntime === 'function'
    && DesktopBridge.isTauriDesktopRuntime()
    && typeof DesktopBridge.isDesktopOAuthStatusResolved === 'function'
    && !DesktopBridge.isDesktopOAuthStatusResolved()) {
    return ensureDesktopOAuthReadyIfTauri().then(() => {
      if (isNativeSilentCloudAuth() || isDesktopNativeCredentialsConfigured()) return true;
      return prewarmGdriveAuthClient();
    });
  }
  if (!isGdriveSessionActive() || !getGdriveClientId()) return Promise.resolve(false);
  if (typeof google !== 'undefined' && google.accounts && google.accounts.oauth2) {
    return Promise.resolve(initGdriveAuth());
  }
  if (prewarmGsiPromise) return prewarmGsiPromise;
  prewarmGsiPromise = waitForGoogleGsiClient(8000).then((loaded) => {
    prewarmGsiPromise = null;
    if (loaded && !isTrayPopupContext() && !isNativeSilentCloudAuth() && !isDesktopNativeCredentialsConfigured() && isGdriveSessionActive() && getGdriveClientId()) {
      return initGdriveAuth();
    }
    return false;
  }).catch(() => {
    prewarmGsiPromise = null;
    return false;
  });
  return prewarmGsiPromise;
}

// Memastikan token Google selalu valid selama sesi aktif
async function ensureValidGdriveToken(forceRefresh = false, options = {}) {
  const { allowBackgroundPopup = false, interactiveOnFail = false, fromUserGesture = false } = options;
  if (isTrayPopupContext()) return null;
  await ensureDesktopOAuthReadyIfTauri();
  const savedToken = getStoredGdriveAccessToken();

  // Jika sudah melebihi batas idle sesi, tandai sesi berakhir tanpa menghapus Client ID / PIN / Email
  // Pengecualian: Windows Desktop Native OAuth dengan refresh token DPAPI tetap diperbarui diam-diam selama tidak logout manual.
  if (!isCloudAuthSessionActive()) {
    gdriveNeedsGestureRefresh = false;
    if (savedToken) {
      clearStoredGdriveAccessToken();
      localStorage.removeItem('vf_gdrive_token_expires');
      localStorage.removeItem('vf_gdrive_session_last_active');
      updateGdriveStatusUI(false);
      setSyncBadge('error', 'Sesi Berakhir');
    }
    return null;
  }

  // Jika token masih berlaku dan tidak dipaksa refresh
  if (!forceRefresh && isGdriveTokenValid(60000)) {
    gdriveAccessToken = savedToken;
    gdriveNeedsGestureRefresh = false;
    updateGdriveSessionActivity();
    return savedToken;
  }

  // Jalur Android Native (Play Services OAuth - tanpa pop-up WebView)
  if (isAndroidNativeCloudAuth()) {
    if (pendingTokenRefreshPromise) return pendingTokenRefreshPromise;
    pendingTokenRefreshPromise = (async () => {
      try {
        const res = await NativeBridge.nativeGoogleGetAccessToken({
          interactive: Boolean(interactiveOnFail || fromUserGesture || allowBackgroundPopup),
          forceRefresh: Boolean(forceRefresh || (savedToken && !isGdriveTokenValid(60000))),
          oldToken: savedToken || ''
        });
        if (res && res.accessToken) {
          applyReceivedGdriveAccessToken(res.accessToken, res.expiresInSec || 3300, res.email || '');
          return res.accessToken;
        }
        updateSyncBadgeForRefreshNeeded();
        return null;
      } catch (err) {
        console.warn('Native Android token refresh gagal:', err);
        updateSyncBadgeForRefreshNeeded();
        return null;
      } finally {
        pendingTokenRefreshPromise = null;
      }
    })();
    return pendingTokenRefreshPromise;
  }

  // Jalur Windows Desktop Native (OAuth PKCE + Refresh Token terenkripsi DPAPI - senyap di System Tray)
  if (isDesktopNativeCloudAuth()) {
    if (pendingTokenRefreshPromise) return pendingTokenRefreshPromise;
    pendingTokenRefreshPromise = (async () => {
      try {
        const res = await DesktopBridge.desktopOAuthGetAccessToken(Boolean(forceRefresh));
        if (res && res.accessToken) {
          applyReceivedGdriveAccessToken(res.accessToken, res.expiresInSec || 3500, res.email || '');
          return res.accessToken;
        }
        if (res && res.needsReauth) {
          clearStoredGdriveAccessToken();
          localStorage.removeItem('vf_gdrive_token_expires');
          setSyncBadge('error', 'Perlu Login Ulang');
          updateGdriveStatusUI(false);
          return null;
        }
        updateSyncBadgeForRefreshNeeded();
        return null;
      } catch (err) {
        console.warn('Native Windows token refresh gagal:', err);
        updateSyncBadgeForRefreshNeeded();
        return null;
      } finally {
        pendingTokenRefreshPromise = null;
      }
    })();
    return pendingTokenRefreshPromise;
  }

  // Kredensial Windows Desktop app tidak memiliki Authorized JavaScript origins — jangan pernah fallback ke pop-up WebView GSI.
  if (isDesktopNativeCredentialsConfigured()) {
    gdriveNeedsGestureRefresh = true;
    setSyncBadge('error', 'Perlu Login Ulang');
    updateGdriveStatusUI(isCloudAuthSessionActive());
    return null;
  }

  const hasGesture = Boolean(fromUserGesture) || hasBrowserUserActivation() || interactiveOnFail;

  // Jangan paksa membuka popup di latar belakang bila tidak ada klik/interaksi pengguna
  if (!hasGesture && !allowBackgroundPopup) {
    prewarmGdriveAuthClient();
    updateSyncBadgeForRefreshNeeded();
    return null;
  }

  // Jika ada refresh dengan gesture yang sedang berjalan (atau background refresh jika tanpa gesture), gunakan promise yang sama
  if (pendingTokenRefreshPromise && (pendingTokenRefreshHasGesture || !hasGesture)) {
    return pendingTokenRefreshPromise;
  }

  const attemptId = ++tokenRefreshAttemptSeq;
  pendingTokenRefreshHasGesture = hasGesture;

  pendingTokenRefreshPromise = new Promise((resolve) => {
    let settled = false;
    const finish = (tok) => {
      if (settled) return;
      settled = true;
      if (attemptId === tokenRefreshAttemptSeq) {
        pendingTokenRefreshPromise = null;
        pendingTokenRefreshHasGesture = false;
      }
      resolve(tok || null);
    };

    const clientId = getGdriveClientId();
    if (!clientId || typeof google === 'undefined' || !google.accounts || !google.accounts.oauth2) {
      prewarmGdriveAuthClient();
      finish(null);
      return;
    }

    if (!initGdriveAuth()) {
      finish(null);
      return;
    }

    const timeoutMs = interactiveOnFail ? 15000 : 7000;
    const timeoutTimer = setTimeout(() => {
      activeGdriveTokenCallback = null;
      activeGdriveTokenErrorCallback = null;
      if (!interactiveOnFail) nextAutoGestureRefreshRetryAt = Date.now() + 6000;
      updateSyncBadgeForRefreshNeeded();
      finish(null);
    }, timeoutMs);

    activeGdriveTokenCallback = (tokenResponse) => {
      clearTimeout(timeoutTimer);
      activeGdriveTokenCallback = null;
      activeGdriveTokenErrorCallback = null;
      if (tokenResponse && tokenResponse.access_token) {
        gdriveNeedsGestureRefresh = false;
        nextAutoGestureRefreshRetryAt = 0;
        updateGdriveStatusUI(true);
        finish(gdriveAccessToken);
      } else {
        finish(null);
      }
    };

    activeGdriveTokenErrorCallback = (err) => {
      clearTimeout(timeoutTimer);
      activeGdriveTokenCallback = null;
      activeGdriveTokenErrorCallback = null;
      const errType = String(err?.type || err?.error || '');
      if (errType === 'popup_failed_to_open' || errType === 'popup_closed') {
        nextAutoGestureRefreshRetryAt = Date.now() + 6000;
        updateSyncBadgeForRefreshNeeded();
      } else if (errType) {
        nextAutoGestureRefreshRetryAt = Date.now() + 12000;
        setSyncBadge('error', 'Perlu Login Ulang');
      }
      finish(null);
    };

    try {
      const ownerEmail = getGdriveOwnerEmail();
      const reqOpts = { prompt: '' };
      if (ownerEmail) reqOpts.hint = ownerEmail;
      gdriveTokenClient.requestAccessToken(reqOpts);
    } catch (err) {
      clearTimeout(timeoutTimer);
      activeGdriveTokenCallback = null;
      activeGdriveTokenErrorCallback = null;
      nextAutoGestureRefreshRetryAt = Date.now() + 6000;
      updateSyncBadgeForRefreshNeeded();
      finish(null);
    }
  });

  return pendingTokenRefreshPromise;
}

// Cek apakah ada perubahan data lokal yang belum sempat terunggah ke Cloud
function hasPendingCloudChanges() {
  // Jika status konflik terkunci, batalkan auto-sync untuk mencegah overwrite
  if (isSyncConflictLocked) return false;

  const lastSync = parseInt(localStorage.getItem('vf_last_sync_timestamp') || '0', 10);
  const localMod = parseInt(localStorage.getItem('vf_local_modified_timestamp') || '0', 10);
  return (localMod > lastSync) || (autoSyncPushTimer !== null);
}

// Eksekusi unggah instan saat berpindah menu, selesai simpan transaksi, atau keluar aplikasi
async function flushPendingCloudPush() {
  // KUNCI PENGAMAN: Batalkan pengunggahan jika konflik belum diselesaikan user
  if (isSyncConflictLocked) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  if (!isCloudAuthSessionActive()) return false;
  if (!hasPendingCloudChanges()) return false;

  const pin = getGdrivePin();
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
  const clientId = localStorage.getItem('vf_gdrive_client_id') || getGdriveClientId() || '';
  const pin = getGdrivePin();
  if (pin) {
    if ((localStorage.getItem('vf_gdrive_pin_persistent') || '').trim() !== pin) {
      localStorage.setItem('vf_gdrive_pin_persistent', pin);
    }
    localStorage.removeItem('vf_gdrive_pin_explicitly_cleared');
    try { sessionStorage.setItem('vf_gdrive_pin', pin); } catch (_) {}
  }
  setVal('gdrive-client-id', clientId);
  setVal('gdrive-encryption-pin', pin);

  const savedToken = getStoredGdriveAccessToken();
  const sessionActive = isCloudAuthSessionActive();
  const desktopSilentReady = isDesktopNativeCloudAuth() && localStorage.getItem('vf_gdrive_manual_logout') !== 'true';

  if (savedToken && sessionActive) {
    gdriveAccessToken = savedToken;
    const tokenStillValid = isGdriveTokenValid(60000);
    gdriveNeedsGestureRefresh = !tokenStillValid && !isNativeSilentCloudAuth();
    updateGdriveStatusUI(true);
    if (!pin) {
      setSyncBadge('error', 'PIN Cloud Kosong');
    } else if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncBadge('offline');
    } else if (!isSyncConflictLocked) {
      if (!tokenStillValid && !isNativeSilentCloudAuth()) {
        setSyncBadge('refresh', 'Perlu Refresh');
      } else {
        // Jangan langsung menandai 'synced' sebelum verifikasi Cloud selesai
        setSyncBadge('waiting', hasPendingCloudChanges() ? 'Menunggu Sinkron' : 'Memeriksa Cloud...');
      }
    }
  } else if (desktopSilentReady) {
    gdriveAccessToken = null;
    gdriveNeedsGestureRefresh = false;
    updateGdriveStatusUI(true);
    if (!pin) {
      setSyncBadge('error', 'PIN Cloud Kosong');
    } else if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncBadge('offline');
    } else if (!isSyncConflictLocked) {
      setSyncBadge('waiting', hasPendingCloudChanges() ? 'Menunggu Sinkron' : 'Memeriksa Cloud...');
    }
  } else if (savedToken) {
    gdriveNeedsGestureRefresh = false;
    setSyncBadge('error', 'Sesi Berakhir');
    updateGdriveStatusUI(false);
  } else {
    gdriveNeedsGestureRefresh = false;
    setSyncBadge('offline');
    updateGdriveStatusUI(false);
  }

  const lastSync = localStorage.getItem('vf_gdrive_last_sync');
  if (lastSync) {
    const t = new Date(lastSync).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' });
    setText('gdrive-last-sync-label', `Sinkronisasi Cloud: ${t}`);
  }

  if (!localStorage.getItem(SYNC_QUEUE_BASELINE_KEY) && !hasPendingCloudChanges() && sessionActive) {
    saveSyncQueueBaseline();
  }
  if ((sessionActive || pin) && typeof NativeBridge !== 'undefined' && typeof NativeBridge.syncCloudConfigNow === 'function') {
    NativeBridge.syncCloudConfigNow();
  }
}

function initGdriveAuth(callback) {
  const clientId = getGdriveClientId();
  if (!clientId) {
    showAppAlert("Harap masukkan Google OAuth Client ID terlebih dahulu di form Pengaturan!");
    return false;
  }
  if (typeof google === 'undefined' || !google.accounts || !google.accounts.oauth2) {
    showAppAlert("Pustaka Google API belum termuat. Periksa koneksi internet Anda.");
    return false;
  }

  if (typeof callback === 'function') {
    activeGdriveTokenCallback = callback;
  }

  const ownerEmail = getGdriveOwnerEmail();
  const nextConfigKey = `${clientId}|${ownerEmail}`;

  if (!gdriveTokenClient || gdriveTokenClientConfigKey !== nextConfigKey) {
    const clientCfg = {
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/drive.appdata',
      callback: (tokenResponse) => {
        if (!tokenResponse || tokenResponse.error) {
          console.error(tokenResponse);
          const customErrCb = activeGdriveTokenErrorCallback;
          activeGdriveTokenCallback = null;
          activeGdriveTokenErrorCallback = null;
          if (customErrCb) {
            customErrCb(tokenResponse || { error: 'auth_failed' });
          } else {
            setSyncBadge('error', 'Login Gagal');
            const rawErr = String(tokenResponse?.error || 'Tidak diketahui');
            const isTauriWin = typeof DesktopBridge !== 'undefined' && DesktopBridge.isTauriDesktopRuntime();
            const originHint = (isTauriWin && /origin|unauthorized|invalid_client|mismatch|access_denied/i.test(rawErr))
              ? '\n\nUntuk Windows Desktop:\n• Jika memakai Client ID tipe Desktop app: isi kolom "Google OAuth Client Secret" (GOCSPX-...) lalu klik "Aktifkan Auto-Sync Tray" atau "Login Akun Google".\n• Jika memakai Client ID tipe Web application: tambahkan http://localhost:14200 ke "Authorized JavaScript origins" di Google Cloud Console.'
              : '';
            showAppAlert("Gagal autentikasi Google: " + rawErr + originHint);
          }
          return;
        }
        setStoredGdriveAccessToken(tokenResponse.access_token);
        const expiresInSec = tokenResponse.expires_in ? parseInt(tokenResponse.expires_in, 10) : 3600;
        localStorage.setItem('vf_gdrive_token_expires', String(Date.now() + (expiresInSec * 1000) - 30000));
        localStorage.removeItem('vf_gdrive_manual_logout');
        gdriveNeedsGestureRefresh = false;

        updateGdriveSessionActivity();
        updateGdriveStatusUI(true);
        if (!isSyncConflictLocked) {
          setSyncBadge(hasPendingCloudChanges() ? 'waiting' : 'synced');
        }
        saveGdrivePrefs();

        // Simpan identitas pemilik Drive untuk hint auto-refresh & validasi reset PIN AppLock
        fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,permissionId)', {
          headers: { Authorization: `Bearer ${gdriveAccessToken}` }
        }).then(r => r.ok ? r.json() : null).then(info => {
          if (info && info.user) {
            if (info.user.permissionId) localStorage.setItem('vf_gdrive_owner_pid', String(info.user.permissionId));
            if (info.user.emailAddress) {
              localStorage.setItem('vf_gdrive_owner_email', String(info.user.emailAddress).toLowerCase());
              updateGdriveStatusUI(true);
            }
          }
        }).catch(() => {});

        const cb = activeGdriveTokenCallback;
        activeGdriveTokenCallback = null;
        activeGdriveTokenErrorCallback = null;
        if (typeof cb === 'function') cb(tokenResponse);
      },
      error_callback: (err) => {
        const customErrCb = activeGdriveTokenErrorCallback;
        activeGdriveTokenCallback = null;
        activeGdriveTokenErrorCallback = null;
        if (customErrCb) {
          customErrCb(err);
        } else if (err && (err.type === 'popup_failed_to_open' || err.type === 'popup_closed')) {
          if (isCloudAuthSessionActive()) {
            updateSyncBadgeForRefreshNeeded();
          } else {
            setSyncBadge('error', 'Perlu Login');
          }
        }
      }
    };
    if (ownerEmail && localStorage.getItem('vf_gdrive_manual_logout') !== 'true') {
      clientCfg.hint = ownerEmail;
    }
    gdriveTokenClient = google.accounts.oauth2.initTokenClient(clientCfg);
    gdriveTokenClientConfigKey = nextConfigKey;
  }
  return true;
}

async function disconnectGdrive(showAlert = true) {
  const prevTok = gdriveAccessToken;
  if (isAndroidNativeCloudAuth()) {
    try { await NativeBridge.nativeGoogleSignOut(prevTok || ''); } catch (_) {}
  } else if (typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.isTauriDesktopRuntime === 'function' && DesktopBridge.isTauriDesktopRuntime()) {
    try { await DesktopBridge.desktopOAuthSignOut(false); } catch (_) {}
    if (prevTok && typeof google !== 'undefined') {
      try { google.accounts.oauth2.revoke(prevTok, () => {}); } catch (e) {}
    }
  } else if (prevTok && typeof google !== 'undefined') {
    try { google.accounts.oauth2.revoke(prevTok, () => {}); } catch (e) {}
  }
  clearStoredGdriveAccessToken();
  gdriveNeedsGestureRefresh = false;
  localStorage.removeItem('vf_gdrive_token_expires');
  localStorage.removeItem('vf_gdrive_session_last_active');
  if (showAlert) {
    localStorage.setItem('vf_gdrive_manual_logout', 'true');
    gdriveTokenClient = null;
    gdriveTokenClientConfigKey = '';
  }
  updateGdriveStatusUI(false);
  setSyncBadge('offline');
  if (typeof NativeBridge !== 'undefined' && typeof NativeBridge.syncCloudConfigNow === 'function') {
    NativeBridge.syncCloudConfigNow({ explicitClear: Boolean(showAlert) });
  }
  if (showAlert) showAppAlert("Koneksi Google Drive diputuskan.");
}

function validateDesktopOAuthCredentials(clientId, clientSecret) {
  const id = String(clientId || '').trim();
  const secret = String(clientSecret || '').trim();
  if (id && /^GOCSPX-/i.test(id)) {
    return {
      ok: false,
      title: 'Client ID Tertukar dengan Client Secret',
      message: 'Kolom "Google OAuth Client ID" berisi Client Secret (GOCSPX-...). Masukkan Client ID yang berakhiran .apps.googleusercontent.com di kolom Client ID.'
    };
  }
  if (secret && (/\.apps\.googleusercontent\.com$/i.test(secret) || (id && secret === id))) {
    return {
      ok: false,
      title: 'Client Secret Keliru Diisi Client ID',
      message: 'Jangan menyalin Client ID ke kolom "Google OAuth Client Secret". Buka OAuth Client "FinTrack Windows Desktop" (tipe Desktop app) di Google Cloud Console lalu salin bagian Client secret (biasanya diawali GOCSPX-...).'
    };
  }
  return { ok: true };
}

function onGdriveDesktopSecretInput() {
  if (typeof updateGdriveStatusUI === 'function') {
    updateGdriveStatusUI(isCloudAuthSessionActive());
  }
}

async function activateDesktopNativeOAuth() {
  saveGdrivePrefs({ fromUserBlur: true });
  const clientIdVal = getGdriveClientId();
  const secretEl = document.getElementById('gdrive-client-secret');
  const typedSecret = secretEl ? String(secretEl.value || '').trim() : '';
  const isTauriWin = typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.isTauriDesktopRuntime === 'function' && DesktopBridge.isTauriDesktopRuntime();
  const desktopSt = (isTauriWin && typeof DesktopBridge.getDesktopOAuthStatus === 'function') ? DesktopBridge.getDesktopOAuthStatus() : null;

  const credValidation = validateDesktopOAuthCredentials(clientIdVal, typedSecret);
  if (!credValidation.ok) {
    showAppAlert(credValidation.message, credValidation.title);
    return;
  }
  if (!clientIdVal) {
    document.getElementById('gdrive-client-id')?.focus();
    showAppAlert('Harap masukkan Google OAuth Client ID (bertipe Desktop app) terlebih dahulu.');
    return;
  }
  if (!typedSecret && !desktopSt?.hasClientSecret) {
    document.getElementById('gdrive-client-secret')?.focus();
    showAppAlert('Harap masukkan Google OAuth Client Secret (awalan GOCSPX-...) dari OAuth Client bertipe Desktop app Anda terlebih dahulu.');
    return;
  }

  await loginGdrive(async () => {
    updateGdriveStatusUI(isCloudAuthSessionActive());
    if (isDesktopNativeCloudAuth() && typeof showAppToast === 'function') {
      showAppToast('Auto-Sync Tray Aktif', 'Refresh token tersimpan aman lewat Windows DPAPI dan siap menyinkronkan otomatis di latar belakang.', { tone: 'emerald', duration: 5000 });
    }
  }, false);
}

async function loginGdrive(onAfterLogin = null, forceSelectAccount = false) {
  saveGdrivePrefs();
  const isManualLogout = localStorage.getItem('vf_gdrive_manual_logout') === 'true';
  const ownerEmail = getGdriveOwnerEmail();
  const shouldForceAccountChooser = Boolean(forceSelectAccount || isManualLogout || !ownerEmail);

  // Jalur Android Native (Google Play Services Account Picker & OAuth2 Drive scope)
  if (isAndroidNativeCloudAuth()) {
    try {
      setSyncBadge('syncing', 'Menghubungkan Google...');
      const res = await NativeBridge.nativeGoogleSignIn(shouldForceAccountChooser);
      if (!res || !res.accessToken) {
        throw new Error('Token akses Google Drive tidak diterima.');
      }
      applyReceivedGdriveAccessToken(res.accessToken, res.expiresInSec || 3300, res.email || '');
      await autoPullFromCloud(true);
      if (!isSyncConflictLocked && hasPendingCloudChanges()) {
        await flushPendingCloudPush();
      }
      if (typeof onAfterLogin === 'function') {
        await onAfterLogin();
      }
    } catch (err) {
      const msg = String(err?.message || err || '');
      if (msg.toLowerCase().includes('batal')) {
        if (isCloudAuthSessionActive()) updateSyncBadgeForRefreshNeeded();
        else setSyncBadge('offline');
        return;
      }
      setSyncBadge('error', 'Login Gagal');
      showAppAlert('Gagal login Google Android: ' + msg);
    }
    return;
  }

  // Jalur Windows Desktop Native (OAuth PKCE + browser sistem + Refresh Token DPAPI)
  const isTauriWin = typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.isTauriDesktopRuntime === 'function' && DesktopBridge.isTauriDesktopRuntime();
  if (isTauriWin && typeof DesktopBridge.desktopOAuthSignIn === 'function') {
    await ensureDesktopOAuthReadyIfTauri();
    const secretEl = document.getElementById('gdrive-client-secret');
    const typedSecret = secretEl ? String(secretEl.value || '').trim() : '';
    const clientIdVal = getGdriveClientId();
    const credValidation = validateDesktopOAuthCredentials(clientIdVal, typedSecret);
    if (!credValidation.ok) {
      showAppAlert(credValidation.message, credValidation.title);
      return;
    }
    const oauthSt = typeof DesktopBridge.getDesktopOAuthStatus === 'function' ? DesktopBridge.getDesktopOAuthStatus() : {};
    const useDesktopNative = Boolean(typedSecret) || Boolean(oauthSt?.hasClientSecret) || Boolean(oauthSt?.hasCredentials) || Boolean(oauthSt?.hasRefreshToken);
    if (useDesktopNative) {
      if (!clientIdVal) {
        showAppAlert('Harap masukkan Google OAuth Client ID (tipe Desktop app) terlebih dahulu.');
        return;
      }
      try {
        setSyncBadge('syncing', 'Membuka Browser...');
        const res = await DesktopBridge.desktopOAuthSignIn({
          clientId: clientIdVal,
          clientSecret: typedSecret,
          forceSelectAccount: shouldForceAccountChooser
        });
        if (secretEl) secretEl.value = '';
        if (!res || !res.accessToken) {
          throw new Error('Token akses Google Drive tidak diterima.');
        }
        applyReceivedGdriveAccessToken(res.accessToken, res.expiresInSec || 3500, res.email || '');
        await autoPullFromCloud(true);
        if (!isSyncConflictLocked && hasPendingCloudChanges()) {
          await flushPendingCloudPush();
        }
        if (typeof onAfterLogin === 'function') {
          await onAfterLogin();
        }
      } catch (err) {
        const msg = String(err?.message || err || '');
        if (msg.toLowerCase().includes('dibatalkan')) {
          if (isCloudAuthSessionActive()) updateSyncBadgeForRefreshNeeded();
          else setSyncBadge('offline');
          return;
        }
        setSyncBadge('error', 'Login Gagal');
        showAppAlert('Gagal login Google Desktop: ' + msg);
      }
      return;
    }
  }

  const ok = initGdriveAuth(async () => {
    await autoPullFromCloud(true);
    if (!isSyncConflictLocked && hasPendingCloudChanges()) {
      await flushPendingCloudPush();
    }
    if (typeof onAfterLogin === 'function') {
      await onAfterLogin();
    }
  });
  if (!ok) return;

  activeGdriveTokenErrorCallback = (err) => {
    const errType = String(err?.type || err?.error || '');
    const isTauriWin = typeof DesktopBridge !== 'undefined' && DesktopBridge.isTauriDesktopRuntime();
    if (errType === 'popup_failed_to_open') {
      showAppAlert(
        isTauriWin
          ? 'Pop-up login WebView2 tidak dapat dibuka. Untuk Client ID Desktop app, isi kolom Client Secret (GOCSPX-...) agar login memakai browser Windows; atau untuk Client ID Web, tambahkan http://localhost:14200 ke Authorized JavaScript origins di Google Cloud Console.'
          : 'Pop-up login Google diblokir oleh browser. Izinkan pop-up untuk situs ini atau klik ulang tombol Login.'
      );
    } else if (errType !== 'popup_closed') {
      setSyncBadge('error', 'Login Gagal');
      if (isTauriWin) {
        showAppAlert(`Gagal login Google di Windows Desktop (${errType || 'auth_failed'}).\n\n• Jika memakai Client ID tipe Desktop app: isi kolom "Google OAuth Client Secret" (GOCSPX-...) lalu Login ulang lewat browser.\n• Jika memakai Client ID tipe Web: pastikan http://localhost:14200 terdaftar di "Authorized JavaScript origins" Google Cloud Console.`);
      }
    }
    if (isCloudAuthSessionActive()) {
      updateSyncBadgeForRefreshNeeded();
    }
  };

  const reqOpts = { prompt: shouldForceAccountChooser ? 'select_account' : '' };
  if (!shouldForceAccountChooser && ownerEmail) {
    reqOpts.hint = ownerEmail;
  }
  gdriveTokenClient.requestAccessToken(reqOpts);
}

function updateGdriveStatusUI(isLoggedIn) {
  const badge = document.getElementById('gdrive-status-badge');
  const accountLbl = document.getElementById('gdrive-account-email-label');
  const btnLogin = document.getElementById('btn-gdrive-login');
  const btnDesktopActivate = document.getElementById('btn-gdrive-desktop-activate');
  const btnRefresh = document.getElementById('btn-gdrive-refresh');
  const btnLogout = document.getElementById('btn-gdrive-logout');
  const btnUpload = document.getElementById('btn-gdrive-upload');
  const btnDownload = document.getElementById('btn-gdrive-download');
  const snapPanel = document.getElementById('gdrive-snapshots-panel');
  const clientIdWrap = document.getElementById('gdrive-client-id-wrap');
  const clientSecretWrap = document.getElementById('gdrive-client-secret-wrap');
  const clientSecretHint = document.getElementById('gdrive-client-secret-saved-hint');
  const nativeAuthNote = document.getElementById('gdrive-native-auth-note');
  const desktopAuthNote = document.getElementById('gdrive-desktop-auth-note');
  const desktopAuthTitle = document.getElementById('gdrive-desktop-auth-title');
  const desktopAuthBadge = document.getElementById('gdrive-desktop-auth-badge');
  const desktopAuthDesc = document.getElementById('gdrive-desktop-auth-desc');
  const ownerEmail = getGdriveOwnerEmail();
  const isNativeAndroid = isAndroidNativeCloudAuth();
  const isTauriWin = typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.isTauriDesktopRuntime === 'function' && DesktopBridge.isTauriDesktopRuntime();
  const isNativeDesktop = isDesktopNativeCloudAuth();
  const desktopSt = (isTauriWin && typeof DesktopBridge.getDesktopOAuthStatus === 'function') ? DesktopBridge.getDesktopOAuthStatus() : null;
  const typedSecret = String(document.getElementById('gdrive-client-secret')?.value || '').trim();
  const currentClientId = getGdriveClientId();
  const credValidation = validateDesktopOAuthCredentials(currentClientId, typedSecret);
  const hasDesktopCredsReady = Boolean(credValidation.ok && currentClientId && (typedSecret || desktopSt?.hasClientSecret));

  if (clientIdWrap) clientIdWrap.classList.toggle('hidden', isNativeAndroid);
  if (nativeAuthNote) nativeAuthNote.classList.toggle('hidden', !isNativeAndroid);
  if (clientSecretWrap) clientSecretWrap.classList.toggle('hidden', !isTauriWin);
  if (clientSecretHint) clientSecretHint.classList.toggle('hidden', !(isTauriWin && desktopSt?.hasClientSecret));
  if (desktopAuthNote) desktopAuthNote.classList.toggle('hidden', !isTauriWin);
  if (isTauriWin) {
    if (isLoggedIn && isNativeDesktop) {
      if (desktopAuthTitle) desktopAuthTitle.textContent = 'Sinkronisasi Latar Belakang System Tray Aktif';
      if (desktopAuthBadge) {
        desktopAuthBadge.textContent = 'Terkoneksi · DPAPI Tray Aktif';
        desktopAuthBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 whitespace-nowrap shrink-0';
      }
      if (desktopAuthDesc) {
        const dpapiEmail = desktopSt?.email || ownerEmail;
        desktopAuthDesc.textContent = `Client Secret & Refresh Token tersimpan terenkripsi lewat Windows DPAPI${dpapiEmail ? ` (${dpapiEmail})` : ''}. FinTrack otomatis memperbarui token & data saat PC menyala dari Sleep/Hibernate atau di System Tray.`;
      }
    } else if (!credValidation.ok) {
      if (desktopAuthTitle) desktopAuthTitle.textContent = credValidation.title || 'Format Kredensial Desktop Keliru';
      if (desktopAuthBadge) {
        desktopAuthBadge.textContent = 'Keliru · Cek Client ID/Secret';
        desktopAuthBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300 whitespace-nowrap shrink-0';
      }
      if (desktopAuthDesc) {
        desktopAuthDesc.textContent = credValidation.message;
      }
    } else if (isLoggedIn) {
      if (hasDesktopCredsReady) {
        if (desktopAuthTitle) desktopAuthTitle.textContent = 'Siap Mengaktifkan Auto-Refresh System Tray';
        if (desktopAuthBadge) {
          desktopAuthBadge.textContent = 'Siap Dihubungkan · Klik Aktifkan';
          desktopAuthBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-300 whitespace-nowrap shrink-0';
        }
        if (desktopAuthDesc) {
          desktopAuthDesc.textContent = 'Client ID & Client Secret sudah terisi. Klik tombol "Aktifkan Auto-Sync Tray" di bawah untuk login lewat browser sekali dan menyimpan Refresh Token terenkripsi di Windows DPAPI.';
        }
      } else {
        if (desktopAuthTitle) desktopAuthTitle.textContent = 'Login Mode Web View (Belum Memakai Auto-Refresh Tray)';
        if (desktopAuthBadge) {
          desktopAuthBadge.textContent = 'Mode Web · Perlu Client Secret';
          desktopAuthBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 whitespace-nowrap shrink-0';
        }
        if (desktopAuthDesc) {
          desktopAuthDesc.textContent = 'Anda saat ini login tanpa Client Secret Desktop app. Isi Client ID + Client Secret (GOCSPX-...) bertipe Desktop app di atas lalu klik "Aktifkan Auto-Sync Tray" di bawah agar token bisa diperbarui diam-diam di System Tray.';
        }
      }
    } else if (hasDesktopCredsReady) {
      if (desktopAuthTitle) desktopAuthTitle.textContent = desktopSt?.hasClientSecret ? 'Kredensial Desktop Tersimpan (Siap Login)' : 'Kredensial Desktop Terisi (Siap Login)';
      if (desktopAuthBadge) {
        desktopAuthBadge.textContent = desktopSt?.hasClientSecret ? 'DPAPI Siap · Silakan Login' : 'Siap Login Desktop';
        desktopAuthBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-300 whitespace-nowrap shrink-0';
      }
      if (desktopAuthDesc) {
        desktopAuthDesc.textContent = 'Klik "Login Akun Google" di bawah untuk membuka browser dan mengaktifkan penyimpanan Refresh Token otomatis di Windows DPAPI.';
      }
    } else {
      if (desktopAuthTitle) desktopAuthTitle.textContent = 'Mode Windows Desktop (Auto-Refresh Latar Belakang)';
      if (desktopAuthBadge) {
        desktopAuthBadge.textContent = 'Belum Dikonfigurasi';
        desktopAuthBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap shrink-0';
      }
      if (desktopAuthDesc) {
        desktopAuthDesc.innerHTML = 'Salin <strong>Client ID</strong> (<code class="font-mono text-[10px]">...apps.googleusercontent.com</code>) ke kolom Client ID dan <strong>Client secret</strong> (<code class="font-mono text-[10px]">GOCSPX-...</code>) dari OAuth Client bertipe <strong>Desktop app</strong> di Google Cloud Console ke kolom Client Secret agar refresh token disimpan aman lewat Windows DPAPI. Jika memakai tipe Web, tambahkan <code class="font-mono text-[10px] bg-slate-100 px-1 rounded">http://localhost:14200</code> ke Authorized JavaScript origins.';
      }
    }
  }

  if (accountLbl) {
    if (ownerEmail && isLoggedIn) {
      accountLbl.textContent = `Akun terhubung: ${ownerEmail}`;
      accountLbl.classList.remove('hidden');
    } else if (ownerEmail) {
      accountLbl.textContent = `Akun terakhir: ${ownerEmail}`;
      accountLbl.classList.remove('hidden');
    } else {
      accountLbl.textContent = '';
      accountLbl.classList.add('hidden');
    }
  }

  if (isLoggedIn) {
    const needsRefresh = Boolean(gdriveNeedsGestureRefresh || !isGdriveTokenValid(60000));
    if (badge) {
      if (needsRefresh) {
        badge.textContent = 'Perlu Refresh Sesi';
        badge.className = 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300 shrink-0';
      } else if (isNativeDesktop) {
        badge.textContent = 'Terhubung · Tray Auto-Sync';
        badge.className = 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 shrink-0';
      } else {
        badge.textContent = 'Terhubung & Aktif';
        badge.className = 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800 border border-blue-300 shrink-0';
      }
    }
    if (btnLogin) btnLogin.classList.add('hidden');
    if (btnDesktopActivate) btnDesktopActivate.classList.toggle('hidden', !(isTauriWin && !isNativeDesktop));
    if (btnRefresh) btnRefresh.classList.toggle('hidden', !needsRefresh);
    if (btnLogout) btnLogout.classList.remove('hidden');
    if (btnUpload) btnUpload.classList.remove('hidden');
    if (btnDownload) btnDownload.classList.remove('hidden');
    if (snapPanel) {
      snapPanel.classList.remove('hidden');
      if (!needsRefresh) refreshGdriveSnapshotsUI(true);
    }
  } else {
    if (badge) {
      badge.textContent = 'Belum Login';
      badge.className = 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-white text-slate-500 border border-slate-300 shrink-0';
    }
    if (btnLogin) btnLogin.classList.remove('hidden');
    if (btnDesktopActivate) btnDesktopActivate.classList.add('hidden');
    if (btnRefresh) btnRefresh.classList.add('hidden');
    if (btnLogout) btnLogout.classList.add('hidden');
    if (btnUpload) btnUpload.classList.add('hidden');
    if (btnDownload) btnDownload.classList.add('hidden');
    if (snapPanel) snapPanel.classList.add('hidden');
  }
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

async function findGdriveBackupFile(tokenOverride = null) {
  const token = tokenOverride || gdriveAccessToken;
  if (!token) return null;
  const q = "name = 'katalog_keuangan_secure.backup' and 'appDataFolder' in parents and trashed = false";
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${encodeURIComponent(q)}&fields=files(id,name,modifiedTime)`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  if (data.files && data.files.length > 0) {
    cachedCloudFileId = data.files[0].id;
    return data.files[0];
  }
  return null;
}

let lastAutoPullOutcome = 'idle'; // 'synced' | 'offline' | 'network_error' | 'auth_gesture' | 'auth_error' | 'conflict' | 'pin_error' | 'busy' | 'no_session'

async function autoPullFromCloud(isInitial = false, retryCount = 0, options = {}) {
  const isSilent = Boolean(options && options.silent);
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    lastAutoPullOutcome = 'offline';
    setSyncBadge('offline');
    return false;
  }
  if (!isCloudAuthSessionActive()) {
    lastAutoPullOutcome = 'no_session';
    const hadToken = Boolean(getStoredGdriveAccessToken());
    setSyncBadge(hadToken ? 'error' : 'offline', hadToken ? 'Sesi Berakhir' : '');
    return false;
  }

  const hasGesture = hasBrowserUserActivation();
  if (isAutoPullInFlight) {
    lastAutoPullOutcome = 'busy';
    if (hasGesture) {
      queuedUserAutoPull = true;
    }
    if (activeAutoPullPromise) {
      try { await activeAutoPullPromise; } catch (_) {}
    }
    return false;
  }

  isAutoPullInFlight = true;
  activeAutoPullPromise = (async () => {
    try {
      const token = await ensureValidGdriveToken(retryCount > 0);
      if (!token) {
        if (gdriveNeedsGestureRefresh && isCloudAuthSessionActive()) {
          lastAutoPullOutcome = 'auth_gesture';
          updateSyncBadgeForRefreshNeeded();
        } else if (isCloudAuthSessionActive()) {
          lastAutoPullOutcome = (typeof navigator !== 'undefined' && !navigator.onLine) ? 'offline' : 'auth_error';
          setSyncBadge('error', 'Perlu Login Ulang');
        } else {
          lastAutoPullOutcome = 'no_session';
        }
        return false;
      }

      const pin = getGdrivePin();
      if (!pin) {
        lastAutoPullOutcome = 'pin_error';
        setSyncBadge('error', 'PIN Cloud Kosong');
        return false;
      }

      if (!isSilent) {
        setSyncBadge('syncing', 'Memeriksa Cloud...');
      }
      lastAutoPullCheckAt = Date.now();

      let cloudFile = null;
      try {
        cloudFile = await findGdriveBackupFile(token);
      } catch (findErr) {
        if (findErr && findErr.status === 401 && retryCount === 0) {
          clearStoredGdriveAccessToken();
          localStorage.removeItem('vf_gdrive_token_expires');
          isAutoPullInFlight = false;
          activeAutoPullPromise = null;
          return autoPullFromCloud(isInitial, 1, options);
        }
        throw findErr;
      }

      if (!cloudFile) {
        lastAutoPullOutcome = 'synced';
        if (hasPendingCloudChanges()) {
          setSyncBadge('waiting', 'Menunggu Sinkron');
        } else {
          setSyncBadge('synced');
        }
        return true;
      }

      const cloudModifiedTime = new Date(cloudFile.modifiedTime).getTime();
      const lastSyncTime = parseInt(localStorage.getItem('vf_last_sync_timestamp') || '0', 10);
      const lastCloudFileMod = parseInt(localStorage.getItem('vf_last_cloud_file_modified_at') || '0', 10);
      const isRestoredOffline = localStorage.getItem('vf_data_restored_offline') === 'true';

      // Periksa Cloud jika timestamp Cloud lebih baru/berubah, belum pernah sync, atau habis restore offline
      if (cloudModifiedTime > lastSyncTime || cloudModifiedTime !== lastCloudFileMod || lastSyncTime === 0 || isRestoredOffline) {
        if (isSilent) {
          setSyncBadge('syncing', 'Menyinkronkan...');
        }
        const res = await fetch(`https://www.googleapis.com/drive/v3/files/${cloudFile.id}?alt=media`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!res.ok) {
          if (res.status === 401) {
            if (retryCount === 0) {
              clearStoredGdriveAccessToken();
              localStorage.removeItem('vf_gdrive_token_expires');
              isAutoPullInFlight = false;
              activeAutoPullPromise = null;
              return autoPullFromCloud(isInitial, 1, options);
            }
            if (gdriveNeedsGestureRefresh) updateSyncBadgeForRefreshNeeded();
            else setSyncBadge('error', 'Perlu Login Ulang');
            return false;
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
            saveSyncQueueBaseline();
            updateGdriveSessionActivity();
            lastAutoPullOutcome = 'synced';
            setSyncBadge('synced');
            return true;
          }

          // Konflik sejati hanya terjadi jika perangkat INI memiliki perubahan lokal yang belum tersinkron (atau habis restore offline)
          if (hasLocalUnsyncedChanges()) {
            const widgetMerge = tryAutoMergeWidgetOnlyConflict(decryptedPayload, cloudModifiedTime);
            if (widgetMerge) {
              applyCloudPayloadState(widgetMerge.payload, cloudModifiedTime);
              if (widgetMerge.needsPush) {
                // Pertahankan fingerprint Cloud & tanda modifikasi lokal agar transaksi widget lokal ikut terunggah ke Cloud
                localStorage.setItem('vf_last_synced_fingerprint', widgetMerge.cloudFp);
                localStorage.setItem('vf_local_modified_timestamp', String(Math.max(Date.now(), cloudModifiedTime + 1)));
                setSyncBadge('waiting', 'Menyinkronkan Widget...');
                setTimeout(() => {
                  if (!isSyncConflictLocked) {
                    const activePin = getGdrivePin();
                    if (activePin) executeCloudPush(activePin, false).catch(() => {});
                  }
                }, 0);
              } else {
                setSyncBadge('downloaded');
                setTimeout(() => {
                  if (!isSyncConflictLocked) setSyncBadge('synced');
                }, 3500);
              }
              lastAutoPullOutcome = 'synced';
              return true;
            }
            lastAutoPullOutcome = 'conflict';
            pendingConflictPayload = cloudFile;
            await showConflictComparisonModal(cloudFile, decryptedPayload);
            return false;
          }

          // Perangkat ini tidak memiliki perubahan lokal yang tertinggal -> langsung terapkan pembaruan dari Cloud
          applyCloudPayloadState(decryptedPayload, cloudModifiedTime);
          lastAutoPullOutcome = 'synced';
          setSyncBadge('downloaded');
          setTimeout(() => {
            if (!isSyncConflictLocked) setSyncBadge('synced');
          }, 3500);
          return true;
        } else {
          lastAutoPullOutcome = 'pin_error';
          setSyncBadge('error', 'PIN Salah / Data Rusak');
          return false;
        }
      } else {
        if (isSyncConflictLocked && pendingConflictPayload && cachedCloudConflictPayload) {
          lastAutoPullOutcome = 'conflict';
          openModal('sync-conflict-modal');
          return false;
        }
        lastAutoPullOutcome = 'synced';
        if (!isSyncConflictLocked) {
          if (hasPendingCloudChanges()) {
            setSyncBadge('waiting', 'Menunggu Sinkron');
          } else {
            setSyncBadge('synced');
          }
        }
        return true;
      }
    } catch (err) {
      console.warn("Auto pull error:", err);
      lastAutoPullOutcome = 'network_error';
      setSyncBadge('error', 'Gagal Auto-Pull');
      return false;
    } finally {
      isAutoPullInFlight = false;
      activeAutoPullPromise = null;
      if (queuedUserAutoPull) {
        queuedUserAutoPull = false;
        setTimeout(() => {
          autoPullFromCloud(false);
        }, 50);
      }
    }
  })();

  return activeAutoPullPromise;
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

async function triggerGdriveAutoRefreshAndSync(options = {}) {
  const { fromUserGesture = false } = options || {};
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  if (!isCloudAuthSessionActive() || !getGdrivePin() || !hasGdriveClientConfig()) return false;
  if (isSyncConflictLocked) return false;

  const tok = await ensureValidGdriveToken(false, { fromUserGesture });
  if (!tok) return false;

  if (!isSyncConflictLocked && hasPendingCloudChanges()) {
    await flushPendingCloudPush();
  }
  await autoPullFromCloud(false);
  const modalEl = document.getElementById('sync-badge-modal');
  if (modalEl && !modalEl.classList.contains('hidden')) {
    renderSyncQueueLiveBox();
  }
  return true;
}

async function maybeTriggerGdriveRefreshOnUserGesture(targetEl = null) {
  if (isTrayPopupContext()) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (isSyncConflictLocked) return;
  await ensureDesktopOAuthReadyIfTauri();
  if (!isCloudAuthSessionActive() || !getGdrivePin() || !hasGdriveClientConfig()) return;
  if (!gdriveNeedsGestureRefresh && isGdriveTokenValid(180000)) return;
  if (pendingTokenRefreshPromise && pendingTokenRefreshHasGesture) return;
  if (Date.now() < nextAutoGestureRefreshRetryAt) return;

  // Abaikan bila user mengklik tombol login/refresh eksplisit agar tidak memanggil popup dua kali
  if (targetEl && typeof targetEl.closest === 'function') {
    if (targetEl.closest('#btn-gdrive-refresh, #btn-gdrive-login, #btn-gdrive-desktop-activate')) return;
  }

  // Jangan pernah membuka pop-up WebView GSI otomatis jika kredensial Desktop app aktif
  if (!isNativeSilentCloudAuth() && isDesktopNativeCredentialsConfigured()) {
    gdriveNeedsGestureRefresh = true;
    setSyncBadge('error', 'Perlu Login Ulang');
    updateGdriveStatusUI(isCloudAuthSessionActive());
    return;
  }

  if (!isNativeSilentCloudAuth() && (typeof google === 'undefined' || !google.accounts || !google.accounts.oauth2)) {
    prewarmGdriveAuthClient();
    return;
  }

  triggerGdriveAutoRefreshAndSync({ fromUserGesture: true }).catch(() => {});
}

let isInitialCloudSyncRunning = false;

async function triggerInitialCloudAutoSync() {
  if (isTrayPopupContext()) return false;
  if (isInitialCloudSyncRunning) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    setSyncBadge('offline');
    return false;
  }
  await ensureDesktopOAuthReadyIfTauri();
  if (!isCloudAuthSessionActive()) return false;

  const pin = getGdrivePin();
  if (!pin) return false;

  isInitialCloudSyncRunning = true;
  try {
    nextAutoGestureRefreshRetryAt = 0;
    const needsRefresh = !isGdriveTokenValid(60000);
    if (needsRefresh) {
      if (isNativeSilentCloudAuth()) {
        return await triggerGdriveAutoRefreshAndSync();
      }
      if (isDesktopNativeCredentialsConfigured()) {
        gdriveNeedsGestureRefresh = true;
        setSyncBadge('error', 'Perlu Login Ulang');
        updateGdriveStatusUI(isCloudAuthSessionActive());
        return false;
      }
      // Pre-warm client di latar belakang agar siap pada interaksi pertama (tanpa menunda user gesture)
      prewarmGdriveAuthClient();
      if (hasBrowserUserActivation() && typeof google !== 'undefined' && google.accounts && google.accounts.oauth2) {
        return await triggerGdriveAutoRefreshAndSync();
      }
      await waitForGoogleGsiClient(6000);
      if (isCloudAuthSessionActive() && getGdriveClientId()) initGdriveAuth();
      if (!hasBrowserUserActivation()) {
        updateSyncBadgeForRefreshNeeded();
        return false;
      }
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

async function handleAppReturnCloudSync(source = 'visibility') {
  if (isTrayPopupContext()) return false;
  const now = Date.now();
  if (now - lastAppReturnSyncAt < 1200) return false;
  lastAppReturnSyncAt = now;
  nextAutoGestureRefreshRetryAt = 0;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setSyncBadge('offline');
    return false;
  }
  await ensureDesktopOAuthReadyIfTauri();
  if (!isCloudAuthSessionActive() || !getGdrivePin()) return false;

  prewarmGdriveAuthClient();

  if (gdriveNeedsGestureRefresh || !isGdriveTokenValid(60000)) {
    if (isNativeSilentCloudAuth()) {
      return await triggerGdriveAutoRefreshAndSync();
    }
    if (isDesktopNativeCredentialsConfigured()) {
      gdriveNeedsGestureRefresh = true;
      setSyncBadge('error', 'Perlu Login Ulang');
      updateGdriveStatusUI(isCloudAuthSessionActive());
      return false;
    }
    if (hasBrowserUserActivation() && typeof google !== 'undefined' && google.accounts && google.accounts.oauth2) {
      return await triggerGdriveAutoRefreshAndSync();
    }
    updateSyncBadgeForRefreshNeeded();
    return false;
  }

  if (!isSyncConflictLocked && hasPendingCloudChanges()) {
    await flushPendingCloudPush();
  }
  return await autoPullFromCloud(false);
}

async function onTabSwitchCloudSync(tabName) {
  if (isTrayPopupContext()) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  await ensureDesktopOAuthReadyIfTauri();
  if (!isCloudAuthSessionActive()) return;
  if (!getGdrivePin()) return;

  const needsTokenRefresh = gdriveNeedsGestureRefresh || !isGdriveTokenValid(300000);
  if (needsTokenRefresh && (isNativeSilentCloudAuth() || hasBrowserUserActivation() || (pendingTokenRefreshPromise && pendingTokenRefreshHasGesture))) {
    const tok = await ensureValidGdriveToken(false);
    if (!tok) return;
  }

  if (!isSyncConflictLocked && hasPendingCloudChanges()) {
    await flushPendingCloudPush();
  }

  const shouldPull = tabName === 'transactions'
    || tabName === 'dashboard'
    || needsTokenRefresh
    || (Date.now() - lastAutoPullCheckAt > 45000);

  if (shouldPull) {
    await autoPullFromCloud(false);
  }
}

// ==================== GERBANG SINKRONISASI WAJIB PERTAMA HARI INI ====================
const DAILY_SYNC_DATE_KEY = 'vf_last_daily_sync_date';
const DAILY_SYNC_PENDING_KEY = 'vf_daily_sync_pending';
const DAILY_SYNC_MAX_RETRIES = 5;
const DAILY_SYNC_RETRY_DELAY_MS = 5000;

const dailySyncState = {
  status: 'idle', // idle | syncing | retrying | waiting_for_network | needs_oauth_gesture | offline_fallback | done
  dateStr: '',
  attempt: 0,
  maxAttempts: DAILY_SYNC_MAX_RETRIES,
  countdownSec: 0,
  message: '',
  lastError: '',
  silentBackground: false,
  startedAt: 0
};

let activeDailySyncPromise = null;
let dailySyncAbortedByUser = false;
let dailySyncSkipWaitFn = null;
let dailySyncHasCompletedNotificationsForDate = '';
let desktopMainWindowVisible = true;
let lastDailyHeartbeatMs = Date.now();
let lastDailyHeartbeatDate = (typeof getLocalDateStr === 'function') ? getLocalDateStr() : '';
let dailyHeartbeatInstalled = false;
let trayNetworkSyncRetryTimer = null;
let trayNetworkSyncRetryCount = 0;
let postWakeTraySyncPending = false;

function getTodayDateStrSafe() {
  if (typeof getLocalDateStr === 'function') return getLocalDateStr();
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function isTrayPopupContext() {
  try {
    return Boolean(
      typeof DesktopBridge !== 'undefined' &&
      typeof DesktopBridge.getTrayPopupMode === 'function' &&
      DesktopBridge.getTrayPopupMode()
    );
  } catch (_) {
    return false;
  }
}

function isCloudSyncConfiguredForDailyGate() {
  try {
    return isCloudAuthSessionActive() && Boolean(getGdrivePin());
  } catch (_) {
    return false;
  }
}

function isTodayDailySyncDone(todayStr = getTodayDateStrSafe()) {
  try {
    return localStorage.getItem(DAILY_SYNC_DATE_KEY) === todayStr;
  } catch (_) {
    return false;
  }
}

function isDailySyncPending() {
  try {
    return localStorage.getItem(DAILY_SYNC_PENDING_KEY) === 'true';
  } catch (_) {
    return false;
  }
}

function clearTrayNetworkSyncRetry() {
  if (trayNetworkSyncRetryTimer) {
    clearTimeout(trayNetworkSyncRetryTimer);
    trayNetworkSyncRetryTimer = null;
  }
  trayNetworkSyncRetryCount = 0;
}

function setDesktopMainWindowVisible(visible) {
  desktopMainWindowVisible = Boolean(visible);
  if (desktopMainWindowVisible) {
    if (['syncing', 'retrying', 'needs_oauth_gesture'].includes(dailySyncState.status)) {
      dailySyncState.silentBackground = false;
    }
    if (dailySyncState.status === 'waiting_for_network') {
      clearTrayNetworkSyncRetry();
      ensureDailySyncBeforeReady({ reason: 'window_opened', silentIfFallbackAlreadyShown: false });
      return;
    }
    if (postWakeTraySyncPending) {
      postWakeTraySyncPending = false;
      clearTrayNetworkSyncRetry();
    }
  }
  updateDailySyncOverlayUI();
}

function isAppVisiblyOpenForDailySync() {
  try {
    if (typeof isTauriDesktopRuntime === 'function' && isTauriDesktopRuntime()) {
      return Boolean(desktopMainWindowVisible);
    }
    if (typeof document !== 'undefined' && document.visibilityState) {
      return document.visibilityState === 'visible';
    }
  } catch (_) {}
  return true;
}

function isDailySyncBlockedForNotifications() {
  if (isTrayPopupContext()) return false;
  if (!isCloudSyncConfiguredForDailyGate()) return false;
  if (postWakeTraySyncPending && !isAppVisiblyOpenForDailySync()) return true;
  const todayStr = getTodayDateStrSafe();
  if (isTodayDailySyncDone(todayStr)) return false;
  if (!isAppVisiblyOpenForDailySync() && dailySyncState.status === 'waiting_for_network') return true;
  if (dailySyncHasCompletedNotificationsForDate === todayStr) return false;
  return Boolean(
    activeDailySyncPromise ||
    dailySyncState.status === 'syncing' ||
    dailySyncState.status === 'retrying' ||
    dailySyncState.status === 'waiting_for_network' ||
    dailySyncState.status === 'needs_oauth_gesture'
  );
}

function getDailySyncStateSnapshot() {
  return { ...dailySyncState };
}

function broadcastDailySyncStateSafe() {
  try {
    if (typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.broadcastDailySyncState === 'function') {
      DesktopBridge.broadcastDailySyncState(getDailySyncStateSnapshot());
    }
  } catch (_) {}
}

function updateDailySyncOverlayUI() {
  const overlay = document.getElementById('daily-sync-overlay');
  if (!overlay) return;

  const isActivePhase = ['syncing', 'retrying', 'needs_oauth_gesture'].includes(dailySyncState.status);
  const shouldShow = !isTrayPopupContext()
    && isActivePhase
    && !dailySyncState.silentBackground
    && isAppVisiblyOpenForDailySync();

  if (!shouldShow) {
    overlay.classList.add('hidden');
    overlay.classList.remove('flex');
    return;
  }

  overlay.classList.remove('hidden');
  overlay.classList.add('flex');

  const titleEl = document.getElementById('daily-sync-title');
  const msgEl = document.getElementById('daily-sync-message');
  const metaEl = document.getElementById('daily-sync-meta');
  const barWrap = document.getElementById('daily-sync-progress-wrap');
  const barEl = document.getElementById('daily-sync-progress-bar');
  const btnOffline = document.getElementById('btn-daily-sync-offline');
  const btnReconnect = document.getElementById('btn-daily-sync-reconnect');
  const btnRetryNow = document.getElementById('btn-daily-sync-retry-now');
  const spinnerEl = document.getElementById('daily-sync-spinner');

  if (dailySyncState.status === 'syncing') {
    if (titleEl) titleEl.textContent = 'Menyelaraskan Data Hari Ini';
    if (msgEl) msgEl.textContent = dailySyncState.message || 'Menghubungi Google Drive untuk mengambil data terbaru sebelum aplikasi dibuka.';
    if (metaEl) metaEl.textContent = dailySyncState.attempt > 0
      ? `Percobaan ulang ${dailySyncState.attempt} dari ${dailySyncState.maxAttempts}`
      : 'Memeriksa perubahan cloud...';
    if (barWrap) barWrap.classList.remove('hidden');
    if (barEl) {
      const pct = dailySyncState.attempt > 0
        ? Math.min(92, Math.round((dailySyncState.attempt / dailySyncState.maxAttempts) * 85) + 10)
        : 35;
      barEl.style.width = `${pct}%`;
    }
    if (spinnerEl) spinnerEl.classList.remove('hidden');
    if (btnReconnect) btnReconnect.classList.add('hidden');
    if (btnRetryNow) btnRetryNow.classList.add('hidden');
    if (btnOffline) btnOffline.classList.add('hidden');
  } else if (dailySyncState.status === 'retrying') {
    if (titleEl) titleEl.textContent = 'Menunggu Koneksi Internet';
    if (msgEl) msgEl.textContent = dailySyncState.message || 'Koneksi internet belum tersedia. Mencoba menyinkronkan ulang secara otomatis.';
    if (metaEl) metaEl.textContent = `Percobaan ${dailySyncState.attempt}/${dailySyncState.maxAttempts} · Ulang dalam ${dailySyncState.countdownSec} dtk`;
    if (barWrap) barWrap.classList.remove('hidden');
    if (barEl) {
      const pct = Math.min(96, Math.round((dailySyncState.attempt / dailySyncState.maxAttempts) * 90));
      barEl.style.width = `${pct}%`;
    }
    if (spinnerEl) spinnerEl.classList.remove('hidden');
    if (btnReconnect) btnReconnect.classList.add('hidden');
    if (btnRetryNow) btnRetryNow.classList.remove('hidden');
    if (btnOffline) btnOffline.classList.remove('hidden');
  } else if (dailySyncState.status === 'needs_oauth_gesture') {
    if (titleEl) titleEl.textContent = 'Perlu Hubungkan Ulang Google Drive';
    if (msgEl) msgEl.textContent = 'Sesi akses Google Drive perlu disegarkan agar sinkronisasi pertama hari ini bisa berjalan.';
    if (metaEl) metaEl.textContent = 'Klik tombol di bawah untuk menyinkronkan, atau lanjutkan memakai data lokal.';
    if (barWrap) barWrap.classList.add('hidden');
    if (spinnerEl) spinnerEl.classList.add('hidden');
    if (btnReconnect) btnReconnect.classList.remove('hidden');
    if (btnRetryNow) btnRetryNow.classList.add('hidden');
    if (btnOffline) btnOffline.classList.remove('hidden');
  }

  if (typeof lucide !== 'undefined' && typeof lucide.createIcons === 'function') {
    lucide.createIcons({ root: overlay });
  }
}

async function runPostDailySyncNotifications(mode = 'synced') {
  if (isTrayPopupContext()) return;
  const todayStr = getTodayDateStrSafe();
  dailySyncHasCompletedNotificationsForDate = todayStr;
  try {
    if (typeof checkDueRecurringNotifications === 'function') {
      await checkDueRecurringNotifications({ skipDailyGate: true });
    }
    if (typeof checkWeeklyReconcileNotification === 'function') {
      await checkWeeklyReconcileNotification({ skipDailyGate: true });
    }
    if (typeof NativeBridge !== 'undefined' && typeof NativeBridge.isAndroidNative === 'function' && NativeBridge.isAndroidNative()) {
      NativeBridge.scheduleNotificationSync(300);
    }
  } catch (err) {
    console.warn('Gagal menjalankan notifikasi pasca-sinkronisasi:', err);
  }
}

function waitWithCountdown(totalMs, onTick) {
  return new Promise((resolve) => {
    const start = Date.now();
    let lastSec = Math.ceil(totalMs / 1000);
    onTick(lastSec);

    const interval = setInterval(() => {
      if (dailySyncAbortedByUser) {
        clearInterval(interval);
        dailySyncSkipWaitFn = null;
        resolve('aborted');
        return;
      }
      const remMs = totalMs - (Date.now() - start);
      if (remMs <= 0) {
        clearInterval(interval);
        dailySyncSkipWaitFn = null;
        resolve('done');
        return;
      }
      const sec = Math.max(1, Math.ceil(remMs / 1000));
      if (sec !== lastSec) {
        lastSec = sec;
        onTick(sec);
      }
    }, 250);

    dailySyncSkipWaitFn = (reason = 'skipped') => {
      clearInterval(interval);
      dailySyncSkipWaitFn = null;
      resolve(reason);
    };
  });
}

async function attemptSingleDailySync(options = {}) {
  const fromUserGesture = Boolean(options && options.fromUserGesture);
  if (isTrayPopupContext()) {
    return { ok: true, mode: 'tray_popup' };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setSyncBadge('offline');
    return { ok: false, reason: 'offline', error: 'Perangkat sedang offline.' };
  }
  await ensureDesktopOAuthReadyIfTauri();
  if (!isCloudSyncConfiguredForDailyGate()) {
    return { ok: true, mode: 'no_cloud' };
  }

  try {
    nextAutoGestureRefreshRetryAt = 0;
    const needsRefresh = !isGdriveTokenValid(60000);
    if (needsRefresh) {
      if (isNativeSilentCloudAuth()) {
        const refreshed = await triggerGdriveAutoRefreshAndSync();
        if (refreshed) return { ok: true, mode: 'synced' };
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          return { ok: false, reason: 'offline', error: 'Koneksi internet terputus.' };
        }
        return { ok: false, reason: lastAutoPullOutcome === 'auth_error' ? 'auth_error' : 'network_error', error: 'Gagal menyegarkan sesi Google Drive.' };
      }

      if (isDesktopNativeCredentialsConfigured()) {
        gdriveNeedsGestureRefresh = true;
        setSyncBadge('error', 'Perlu Login Ulang');
        updateGdriveStatusUI(isCloudAuthSessionActive());
        return { ok: false, reason: 'needs_oauth_gesture', error: 'Sesi Google Desktop perlu diaktifkan atau login ulang.' };
      }

      prewarmGdriveAuthClient();
      if (fromUserGesture || (hasBrowserUserActivation() && typeof google !== 'undefined' && google.accounts && google.accounts.oauth2)) {
        const refreshed = await triggerGdriveAutoRefreshAndSync({ fromUserGesture });
        if (refreshed) return { ok: true, mode: 'synced' };
        if (lastAutoPullOutcome === 'conflict' || isSyncConflictLocked) return { ok: true, mode: 'conflict' };
        if (lastAutoPullOutcome === 'pin_error') return { ok: false, reason: 'pin_error', error: 'PIN Cloud salah atau kosong.' };
        if (gdriveNeedsGestureRefresh) return { ok: false, reason: 'needs_oauth_gesture', error: 'Perlu konfirmasi ulang Google Drive.' };
        return { ok: false, reason: 'network_error', error: 'Gagal menghubungi Google Drive.' };
      }

      await waitForGoogleGsiClient(3500);
      if (isGdriveSessionActive() && getGdriveClientId()) initGdriveAuth();
      if (!hasBrowserUserActivation()) {
        updateSyncBadgeForRefreshNeeded();
        return { ok: false, reason: 'needs_oauth_gesture', error: 'Token Google Drive perlu disegarkan.' };
      }
    }

    const pulled = await autoPullFromCloud(true, 0, { dailyGate: true });
    if (isSyncConflictLocked || lastAutoPullOutcome === 'conflict') {
      return { ok: true, mode: 'conflict' };
    }
    if (pulled) {
      if (!isSyncConflictLocked && hasPendingCloudChanges()) {
        await flushPendingCloudPush();
      }
      return { ok: true, mode: 'synced' };
    }
    if (lastAutoPullOutcome === 'auth_gesture' || gdriveNeedsGestureRefresh) {
      return { ok: false, reason: 'needs_oauth_gesture', error: 'Sesi Google Drive memerlukan autentikasi ulang.' };
    }
    if (lastAutoPullOutcome === 'offline') {
      return { ok: false, reason: 'offline', error: 'Tidak ada koneksi internet.' };
    }
    if (lastAutoPullOutcome === 'pin_error') {
      return { ok: false, reason: 'pin_error', error: 'PIN enkripsi cloud tidak cocok.' };
    }
    if (lastAutoPullOutcome === 'auth_error') {
      return { ok: false, reason: 'auth_error', error: 'Sesi Google Drive berakhir.' };
    }
    return { ok: false, reason: 'network_error', error: 'Tidak dapat menjangkau server cloud.' };
  } catch (err) {
    console.warn('Daily sync attempt error:', err);
    return { ok: false, reason: 'network_error', error: String(err?.message || err || 'Gagal terhubung ke cloud.') };
  }
}

function finalizeDailySyncSuccess(todayStr, mode = 'synced') {
  clearTrayNetworkSyncRetry();
  postWakeTraySyncPending = false;
  try {
    localStorage.setItem(DAILY_SYNC_DATE_KEY, todayStr);
    localStorage.removeItem(DAILY_SYNC_PENDING_KEY);
  } catch (_) {}
  dailySyncState.status = 'done';
  dailySyncState.dateStr = todayStr;
  dailySyncState.attempt = 0;
  dailySyncState.countdownSec = 0;
  dailySyncState.message = '';
  dailySyncState.lastError = '';
  dailySyncState.silentBackground = false;
  updateDailySyncOverlayUI();
  broadcastDailySyncStateSafe();

  if (typeof renderAll === 'function') renderAll();
  if (typeof NativeBridge !== 'undefined' && typeof NativeBridge.scheduleWidgetSync === 'function') {
    NativeBridge.scheduleWidgetSync(200);
  }
  if (typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.notifyDataChanged === 'function') {
    DesktopBridge.notifyDataChanged();
  }
  runPostDailySyncNotifications(mode);
}

function scheduleTrayNetworkSyncRetry() {
  if (isTrayPopupContext()) return;
  if (!isCloudSyncConfiguredForDailyGate()) {
    clearTrayNetworkSyncRetry();
    postWakeTraySyncPending = false;
    return;
  }
  if (isAppVisiblyOpenForDailySync()) return;
  if (trayNetworkSyncRetryTimer) return;

  const delayMs = trayNetworkSyncRetryCount < 8
    ? 15000
    : (trayNetworkSyncRetryCount < 20 ? 30000 : 60000);

  trayNetworkSyncRetryTimer = setTimeout(async () => {
    trayNetworkSyncRetryTimer = null;
    if (isTrayPopupContext() || !isCloudSyncConfiguredForDailyGate()) {
      postWakeTraySyncPending = false;
      clearTrayNetworkSyncRetry();
      return;
    }
    if (isAppVisiblyOpenForDailySync()) {
      if (dailySyncState.status === 'waiting_for_network') {
        ensureDailySyncBeforeReady({ reason: 'window_opened', silentIfFallbackAlreadyShown: false });
      }
      return;
    }

    const todayStr = getTodayDateStrSafe();
    const needsDaily = !isTodayDailySyncDone(todayStr) || isDailySyncPending();
    if (!needsDaily && !postWakeTraySyncPending) {
      clearTrayNetworkSyncRetry();
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      trayNetworkSyncRetryCount++;
      scheduleTrayNetworkSyncRetry();
      return;
    }

    if (activeDailySyncPromise) {
      scheduleTrayNetworkSyncRetry();
      return;
    }

    if (needsDaily) {
      const attemptRes = await attemptSingleDailySync({ fromUserGesture: false });
      if (attemptRes.ok) {
        finalizeDailySyncSuccess(todayStr, attemptRes.mode || 'synced');
        return;
      }
      if (attemptRes.reason === 'needs_oauth_gesture') {
        dailySyncState.status = 'needs_oauth_gesture';
        dailySyncState.lastError = attemptRes.error || '';
        updateDailySyncOverlayUI();
        broadcastDailySyncStateSafe();
        clearTrayNetworkSyncRetry();
        return;
      }
      if (attemptRes.reason === 'pin_error' || attemptRes.reason === 'auth_error') {
        postWakeTraySyncPending = false;
        clearTrayNetworkSyncRetry();
        return;
      }
      trayNetworkSyncRetryCount++;
      scheduleTrayNetworkSyncRetry();
      return;
    }

    if (postWakeTraySyncPending) {
      if (isSyncConflictLocked || hasPendingCloudChanges()) {
        postWakeTraySyncPending = false;
        clearTrayNetworkSyncRetry();
        return;
      }
      const pulled = await autoPullFromCloud(false, 0, { silent: true });
      if (pulled) {
        postWakeTraySyncPending = false;
        clearTrayNetworkSyncRetry();
        await runPostDailySyncNotifications('wake_synced');
        return;
      }
      if (isSyncConflictLocked || ['conflict', 'pin_error', 'auth_error', 'no_session'].includes(lastAutoPullOutcome)) {
        postWakeTraySyncPending = false;
        clearTrayNetworkSyncRetry();
        return;
      }
      trayNetworkSyncRetryCount++;
      scheduleTrayNetworkSyncRetry();
    }
  }, delayMs);
}

function enterTrayWaitForNetworkDailySync(todayStr, reasonMsg = '') {
  try {
    localStorage.setItem(DAILY_SYNC_PENDING_KEY, 'true');
  } catch (_) {}
  dailySyncState.status = 'waiting_for_network';
  dailySyncState.dateStr = todayStr;
  dailySyncState.countdownSec = 0;
  dailySyncState.lastError = String(reasonMsg || 'Menunggu koneksi internet...');
  dailySyncState.silentBackground = true;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setSyncBadge('offline');
  } else {
    setSyncBadge('waiting', 'Menunggu Internet...');
  }
  updateDailySyncOverlayUI();
  broadcastDailySyncStateSafe();
  scheduleTrayNetworkSyncRetry();
}

function finalizeDailySyncOfflineFallback(todayStr, reasonMsg = '', options = {}) {
  clearTrayNetworkSyncRetry();
  postWakeTraySyncPending = false;
  const silent = Boolean(options.silent) || !isAppVisiblyOpenForDailySync();
  try {
    localStorage.setItem(DAILY_SYNC_PENDING_KEY, 'true');
  } catch (_) {}
  dailySyncState.status = 'offline_fallback';
  dailySyncState.dateStr = todayStr;
  dailySyncState.countdownSec = 0;
  dailySyncState.lastError = String(reasonMsg || 'Koneksi internet tidak tersedia.');
  dailySyncState.silentBackground = false;
  updateDailySyncOverlayUI();
  broadcastDailySyncStateSafe();

  if (!silent && !options.suppressToast && typeof showAppToast === 'function') {
    showAppToast(
      'Mode Offline Aktif',
      'Menggunakan data lokal sementara. FinTrack akan otomatis menyinkronkan saat internet kembali terhubung.',
      { tone: 'amber', duration: 5000, dedupeKey: `daily-sync-offline-${todayStr}` }
    );
  }
  runPostDailySyncNotifications('offline_fallback');
}

async function ensureDailySyncBeforeReady(options = {}) {
  if (isTrayPopupContext()) return { ok: true, mode: 'tray_popup' };
  clearTrayNetworkSyncRetry();

  const todayStr = getTodayDateStrSafe();
  const force = Boolean(options.force);
  const silentBackground = Boolean(options.silentIfFallbackAlreadyShown);
  const fromUserGesture = Boolean(options.fromUserGesture);

  if (!isCloudSyncConfiguredForDailyGate()) {
    dailySyncState.status = 'done';
    dailySyncState.dateStr = todayStr;
    updateDailySyncOverlayUI();
    await runPostDailySyncNotifications('no_cloud');
    return { ok: true, mode: 'no_cloud' };
  }

  if (!force && isTodayDailySyncDone(todayStr)) {
    if (isDailySyncPending() && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
      triggerInitialCloudAutoSync();
    }
    dailySyncState.status = 'done';
    dailySyncState.dateStr = todayStr;
    updateDailySyncOverlayUI();
    await runPostDailySyncNotifications('already_synced');
    return { ok: true, mode: 'already_synced' };
  }

  if (activeDailySyncPromise) {
    // Jika jendela baru dibuka saat sinkronisasi senyap sedang jalan, langsung tampilkan loading overlay!
    if (!silentBackground && isAppVisiblyOpenForDailySync()) {
      dailySyncState.silentBackground = false;
      updateDailySyncOverlayUI();
    }
    return activeDailySyncPromise;
  }

  dailySyncAbortedByUser = false;
  dailySyncState.status = 'syncing';
  dailySyncState.dateStr = todayStr;
  dailySyncState.attempt = 0;
  dailySyncState.maxAttempts = DAILY_SYNC_MAX_RETRIES;
  dailySyncState.countdownSec = 0;
  dailySyncState.message = 'Menyinkronkan data terbaru dari Google Drive...';
  dailySyncState.lastError = '';
  dailySyncState.silentBackground = silentBackground;
  dailySyncState.startedAt = Date.now();
  updateDailySyncOverlayUI();
  broadcastDailySyncStateSafe();

  activeDailySyncPromise = (async () => {
    try {
      let attemptRes = await attemptSingleDailySync({ fromUserGesture });
      if (attemptRes.ok) {
        finalizeDailySyncSuccess(todayStr, attemptRes.mode || 'synced');
        return attemptRes;
      }

      if (attemptRes.reason === 'needs_oauth_gesture') {
        dailySyncState.status = 'needs_oauth_gesture';
        dailySyncState.lastError = attemptRes.error || '';
        updateDailySyncOverlayUI();
        broadcastDailySyncStateSafe();
        try { localStorage.setItem(DAILY_SYNC_PENDING_KEY, 'true'); } catch (_) {}
        // Jika hanya idle di System Tray, jangan mencuri fokus dan tetap jalankan pengingat berbasis data lokal
        if (!isAppVisiblyOpenForDailySync() || silentBackground) {
          runPostDailySyncNotifications('offline_fallback');
        }
        return attemptRes;
      }

      if (attemptRes.reason === 'pin_error' || attemptRes.reason === 'auth_error') {
        finalizeDailySyncOfflineFallback(todayStr, attemptRes.error, { silent: silentBackground, suppressToast: true });
        return attemptRes;
      }

      // Retry maksimal 5 kali dengan jeda 5 detik (total maks. ~25 detik)
      for (let retryIdx = 1; retryIdx <= DAILY_SYNC_MAX_RETRIES; retryIdx++) {
        if (dailySyncAbortedByUser) break;

        dailySyncState.status = 'retrying';
        dailySyncState.attempt = retryIdx;
        dailySyncState.maxAttempts = DAILY_SYNC_MAX_RETRIES;
        dailySyncState.message = attemptRes.reason === 'offline'
          ? 'Koneksi internet belum terhubung. Mencoba menyambung ulang...'
          : 'Server cloud belum merespons. Mencoba menyinkronkan ulang...';
        dailySyncState.lastError = attemptRes.error || '';
        updateDailySyncOverlayUI();
        broadcastDailySyncStateSafe();

        const waitRes = await waitWithCountdown(DAILY_SYNC_RETRY_DELAY_MS, (sec) => {
          dailySyncState.countdownSec = sec;
          updateDailySyncOverlayUI();
          broadcastDailySyncStateSafe();
        });
        if (waitRes === 'aborted' || dailySyncAbortedByUser) break;

        dailySyncState.status = 'syncing';
        dailySyncState.attempt = retryIdx;
        dailySyncState.countdownSec = 0;
        dailySyncState.message = `Mencoba menyinkronkan data (${retryIdx}/${DAILY_SYNC_MAX_RETRIES})...`;
        updateDailySyncOverlayUI();
        broadcastDailySyncStateSafe();

        attemptRes = await attemptSingleDailySync({ fromUserGesture: false });
        if (attemptRes.ok) {
          finalizeDailySyncSuccess(todayStr, attemptRes.mode || 'synced');
          return attemptRes;
        }
        if (attemptRes.reason === 'needs_oauth_gesture') {
          dailySyncState.status = 'needs_oauth_gesture';
          dailySyncState.lastError = attemptRes.error || '';
          updateDailySyncOverlayUI();
          broadcastDailySyncStateSafe();
          try { localStorage.setItem(DAILY_SYNC_PENDING_KEY, 'true'); } catch (_) {}
          if (!isAppVisiblyOpenForDailySync() || silentBackground) {
            runPostDailySyncNotifications('offline_fallback');
          }
          return attemptRes;
        }
        if (attemptRes.reason === 'pin_error' || attemptRes.reason === 'auth_error') {
          break;
        }
      }

      if (!isAppVisiblyOpenForDailySync()
        && isCloudSyncConfiguredForDailyGate()
        && (attemptRes.reason === 'offline' || attemptRes.reason === 'network_error')) {
        enterTrayWaitForNetworkDailySync(todayStr, attemptRes.error || 'Menunggu koneksi internet...');
        return { ok: false, mode: 'waiting_for_network', reason: attemptRes.reason || 'offline' };
      }

      finalizeDailySyncOfflineFallback(todayStr, attemptRes.error || 'Koneksi internet tidak tersedia.', {
        silent: silentBackground
      });
      return { ok: false, mode: 'offline_fallback', reason: attemptRes.reason || 'offline' };
    } finally {
      activeDailySyncPromise = null;
      dailySyncSkipWaitFn = null;
    }
  })();

  return activeDailySyncPromise;
}

function continueOfflineFromDailySync() {
  dailySyncAbortedByUser = true;
  if (typeof dailySyncSkipWaitFn === 'function') {
    dailySyncSkipWaitFn('aborted');
  }
  const todayStr = getTodayDateStrSafe();
  finalizeDailySyncOfflineFallback(todayStr, 'Pengguna melanjutkan menggunakan data lokal.', { suppressToast: true });
}

function retryNowFromDailySync() {
  if (typeof dailySyncSkipWaitFn === 'function') {
    dailySyncSkipWaitFn('skipped');
  } else if (!activeDailySyncPromise) {
    ensureDailySyncBeforeReady({ reason: 'manual_retry', force: false });
  }
}

async function retryDailySyncWithGesture() {
  await ensureDesktopOAuthReadyIfTauri();
  if (!isCloudSyncConfiguredForDailyGate()) {
    continueOfflineFromDailySync();
    return;
  }
  if (!isNativeSilentCloudAuth() && isDesktopNativeCredentialsConfigured()) {
    dailySyncState.status = 'syncing';
    dailySyncState.silentBackground = false;
    dailySyncState.message = 'Membuka browser untuk menghubungkan ulang Google Drive...';
    updateDailySyncOverlayUI();
    broadcastDailySyncStateSafe();
    await loginGdrive(async () => {
      const todayStr = getTodayDateStrSafe();
      finalizeDailySyncSuccess(todayStr, 'synced');
    }, false);
    if (!isDesktopNativeCloudAuth() && !isGdriveTokenValid(60000)) {
      dailySyncState.status = 'needs_oauth_gesture';
      updateDailySyncOverlayUI();
      broadcastDailySyncStateSafe();
    }
    return;
  }
  dailySyncState.status = 'syncing';
  dailySyncState.silentBackground = false;
  dailySyncState.message = 'Menghubungkan ulang Google Drive dan menyinkronkan data...';
  updateDailySyncOverlayUI();
  broadcastDailySyncStateSafe();

  const res = await attemptSingleDailySync({ fromUserGesture: true });
  const todayStr = getTodayDateStrSafe();
  if (res.ok) {
    finalizeDailySyncSuccess(todayStr, res.mode || 'synced');
  } else if (res.reason === 'needs_oauth_gesture') {
    dailySyncState.status = 'needs_oauth_gesture';
    dailySyncState.lastError = res.error || '';
    updateDailySyncOverlayUI();
    broadcastDailySyncStateSafe();
  } else {
    activeDailySyncPromise = null;
    await ensureDailySyncBeforeReady({ reason: 'gesture_retry', force: true, fromUserGesture: false });
  }
}

async function handleSystemWakeOrDayRollover(reason = 'wake') {
  if (isTrayPopupContext()) return;
  await ensureDesktopOAuthReadyIfTauri();
  const todayStr = getTodayDateStrSafe();
  if (!isCloudSyncConfiguredForDailyGate()) return;

  if (!isTodayDailySyncDone(todayStr) || isDailySyncPending()) {
    const isVisible = isAppVisiblyOpenForDailySync();
    ensureDailySyncBeforeReady({
      reason,
      silentIfFallbackAlreadyShown: !isVisible
    });
    return;
  }

  // Pada Windows Desktop Native OAuth, setiap PC bangun dari sleep/hibernate atau pergantian jam
  // tarik data terbaru secara senyap dan tunda notifikasi bila berada di System Tray hingga internet siap.
  if (isDesktopNativeCloudAuth()
    && (typeof isSyncConflictLocked === 'undefined' || !isSyncConflictLocked)
    && (typeof hasPendingCloudChanges !== 'function' || !hasPendingCloudChanges())) {
    const inTray = !isAppVisiblyOpenForDailySync();
    if (inTray) {
      postWakeTraySyncPending = true;
      clearTrayNetworkSyncRetry();
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (inTray) {
          scheduleTrayNetworkSyncRetry();
        }
        return;
      }
      const pulled = await autoPullFromCloud(false, 0, { silent: true });
      if (pulled) {
        postWakeTraySyncPending = false;
        clearTrayNetworkSyncRetry();
        if (typeof checkDueRecurringNotifications === 'function') checkDueRecurringNotifications();
        if (typeof checkWeeklyReconcileNotification === 'function') checkWeeklyReconcileNotification();
      } else if (inTray && (lastAutoPullOutcome === 'offline' || lastAutoPullOutcome === 'network_error' || lastAutoPullOutcome === 'busy')) {
        postWakeTraySyncPending = true;
        scheduleTrayNetworkSyncRetry();
      } else {
        postWakeTraySyncPending = false;
      }
    } catch (_) {
      if (inTray) {
        postWakeTraySyncPending = true;
        scheduleTrayNetworkSyncRetry();
      }
    }
  }
}

function installDailyWakeHeartbeat() {
  if (dailyHeartbeatInstalled || typeof window === 'undefined' || isTrayPopupContext()) return;
  dailyHeartbeatInstalled = true;
  lastDailyHeartbeatMs = Date.now();
  lastDailyHeartbeatDate = getTodayDateStrSafe();

  setInterval(() => {
    const nowMs = Date.now();
    const nowDate = getTodayDateStrSafe();
    const elapsedMs = nowMs - lastDailyHeartbeatMs;
    const dateChanged = nowDate !== lastDailyHeartbeatDate;
    const wokeFromSleep = elapsedMs > 30000;

    lastDailyHeartbeatMs = nowMs;
    lastDailyHeartbeatDate = nowDate;

    if (dateChanged || wokeFromSleep) {
      handleSystemWakeOrDayRollover(dateChanged ? 'day_rollover' : 'sleep_resume_heartbeat');
    }
  }, 15000);
}

installDailyWakeHeartbeat();

if (typeof window !== 'undefined') {
  window.addEventListener('online', async () => {
    if (isTrayPopupContext()) return;
    nextAutoGestureRefreshRetryAt = 0;
    clearTrayNetworkSyncRetry();
    await ensureDesktopOAuthReadyIfTauri();
    if (isCloudSyncConfiguredForDailyGate() && (isDailySyncPending() || !isTodayDailySyncDone())) {
      ensureDailySyncBeforeReady({
        reason: 'online_reconnect',
        silentIfFallbackAlreadyShown: dailySyncState.status === 'offline_fallback' || !isAppVisiblyOpenForDailySync()
      });
    } else if (postWakeTraySyncPending) {
      handleSystemWakeOrDayRollover('online_reconnect');
    } else {
      triggerInitialCloudAutoSync();
    }
  });
  window.addEventListener('focus', async () => {
    if (isTrayPopupContext()) return;
    if (document.visibilityState === 'visible') {
      await ensureDesktopOAuthReadyIfTauri();
      if (isCloudSyncConfiguredForDailyGate() && !isTodayDailySyncDone()) {
        handleSystemWakeOrDayRollover('focus');
      } else {
        handleAppReturnCloudSync('focus');
      }
    }
  });
  window.addEventListener('pageshow', async (e) => {
    if (isTrayPopupContext()) return;
    if (e && e.persisted) {
      await ensureDesktopOAuthReadyIfTauri();
      if (isCloudSyncConfiguredForDailyGate() && !isTodayDailySyncDone()) {
        handleSystemWakeOrDayRollover('pageshow');
      } else {
        handleAppReturnCloudSync('pageshow');
      }
    }
  });
}

if (typeof document !== 'undefined') {
  ['click', 'keydown', 'touchend'].forEach((evtName) => {
    document.addEventListener(evtName, (e) => {
      if (isTrayPopupContext()) return;
      maybeTriggerGdriveRefreshOnUserGesture(e?.target || null);
    }, { capture: true, passive: true });
  });
}

function scheduleCloudAutoPush() {
  // Catat stempel waktu modifikasi lokal sebelum cek token agar edit offline sebelum login tetap terdeteksi
  const nowTs = Date.now();
  localStorage.setItem('vf_local_modified_timestamp', String(nowTs));

  if (isSyncConflictLocked) return; // Jangan jadwalkan jika dalam status konflik
  if (!isCloudAuthSessionActive()) return;
  const pin = getGdrivePin();
  if (!pin) {
    setSyncBadge('error', 'PIN Cloud Kosong');
    return;
  }

  // Jika user baru saja menekan Simpan (user gesture aktif) dan token sudah kedaluwarsa / hampir habis,
  // perbarui token SEKARANG sebelum jeda 2.5 detik agar tidak diblokir popup blocker browser!
  if ((typeof navigator === 'undefined' || navigator.onLine !== false)
    && hasBrowserUserActivation()
    && (gdriveNeedsGestureRefresh || !isGdriveTokenValid(300000))) {
    ensureValidGdriveToken(false).catch(() => {});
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
    if (gdriveNeedsGestureRefresh && isCloudAuthSessionActive()) {
      updateSyncBadgeForRefreshNeeded();
    } else if (isCloudAuthSessionActive()) {
      setSyncBadge('error', 'Perlu Login Ulang');
    }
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
    let rawPayload = buildBackupPayload();
    let localFp = buildCloudDataFingerprint(rawPayload);
    const lastSyncTime = parseInt(localStorage.getItem('vf_last_sync_timestamp') || '0', 10);
    const lastSyncedFp = localStorage.getItem('vf_last_synced_fingerprint') || '';
    const isRestoredOffline = localStorage.getItem('vf_data_restored_offline') === 'true';

    setSyncBadge('syncing', 'Menyinkronkan...');
    let existingFile = null;
    try {
      existingFile = await findGdriveBackupFile(token);
    } catch (findErr) {
      if (findErr && findErr.status === 401) {
        const newToken = await ensureValidGdriveToken(true);
        if (newToken) {
          isCloudPushInFlight = false;
          return executeCloudPush(pin, forcePush);
        }
        if (gdriveNeedsGestureRefresh && isCloudAuthSessionActive()) {
          updateSyncBadgeForRefreshNeeded();
        } else {
          setSyncBadge('error', 'Perlu Login Ulang');
        }
        return false;
      }
      throw findErr;
    }

    if (existingFile && !forcePush) {
      const cloudModifiedTime = new Date(existingFile.modifiedTime).getTime();

      // Lewati enkripsi & unggah jika Cloud belum berubah dan payload lokal identik dengan snapshot sinkronisasi terakhir
      if (lastSyncTime > 0 && cloudModifiedTime <= lastSyncTime && !isRestoredOffline && lastSyncedFp && localFp === lastSyncedFp) {
        localStorage.setItem('vf_local_modified_timestamp', String(lastSyncTime));
        localStorage.setItem('vf_last_cloud_file_modified_at', String(cloudModifiedTime));
        saveSyncQueueBaseline();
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
          saveSyncQueueBaseline();
          updateGdriveSessionActivity();
          setSyncBadge('synced');
          return true;
        }

        if (hasLocalUnsyncedChanges()) {
          const widgetMerge = tryAutoMergeWidgetOnlyConflict(cloudPayload, cloudModifiedTime);
          if (widgetMerge) {
            applyCloudPayloadState(widgetMerge.payload, cloudModifiedTime);
            if (!widgetMerge.needsPush) {
              setSyncBadge('downloaded');
              setTimeout(() => {
                if (!isSyncConflictLocked) setSyncBadge('synced');
              }, 3500);
              return true;
            }
            localStorage.setItem('vf_last_synced_fingerprint', widgetMerge.cloudFp);
            localStorage.setItem('vf_local_modified_timestamp', String(Math.max(Date.now(), cloudModifiedTime + 1)));
            rawPayload = buildBackupPayload();
            localFp = buildCloudDataFingerprint(rawPayload);
          } else {
            // STOP! Konflik sejati terdeteksi -> kunci sinkron & tampilkan perbandingan
            isSyncConflictLocked = true;
            pendingConflictPayload = existingFile;
            await showConflictComparisonModal(existingFile, cloudPayload);
            return false;
          }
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
        if (gdriveNeedsGestureRefresh && isCloudAuthSessionActive()) {
          updateSyncBadgeForRefreshNeeded();
          return false;
        }
        setSyncBadge('error', 'Perlu Login Ulang');
        throw new Error('Sesi Google perlu login ulang.');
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
    saveSyncQueueBaseline(rawPayload);
    updateGdriveSessionActivity();

    const prevSnapshotFp = localStorage.getItem('vf_last_cloud_snapshot_fp') || '';
    if (localFp !== prevSnapshotFp) {
      uploadGdriveCloudSnapshot(rawPayload, pin, encryptedBody)
        .then(ok => {
          if (ok) {
            localStorage.setItem('vf_last_cloud_snapshot_fp', localFp);
            refreshGdriveSnapshotsUI(true);
          }
        })
        .catch(snapErr => console.warn('Auto Cloud Snapshot gagal:', snapErr));
    }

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

function getSyncItemTimestamp(item, fallbackTs = 0) {
  if (!item || typeof item !== 'object') return fallbackTs;
  const candidates = [
    item.updatedAt,
    item.editedAt,
    item.modifiedAt,
    item.deletedAt,
    item.timestamp,
    item.createdAt,
    item.date
  ];
  for (let i = 0; i < candidates.length; i++) {
    const val = candidates[i];
    if (val === undefined || val === null || val === '') continue;
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    const parsed = Date.parse(String(val));
    if (!Number.isNaN(parsed)) return parsed;
  }
  return fallbackTs;
}

function getSyncItemMergeKey(item, idx, prefix = 'item') {
  if (item && item.id !== undefined && item.id !== null && String(item.id) !== '') {
    return `id:${String(item.id)}`;
  }
  if (item && item.key !== undefined && item.key !== null && String(item.key) !== '') {
    return `key:${String(item.key)}`;
  }
  if (item && item.name && item.type) {
    return `nt:${String(item.type)}:${String(item.name).toLowerCase()}`;
  }
  return `hash:${prefix}:${idx}:${hashSyncItemForQueue(item)}`;
}

function mergeEntityArrayById(localArr, cloudArr, policy, localFallbackTs, cloudFallbackTs, prefix = 'item') {
  const safeLocal = Array.isArray(localArr) ? localArr : [];
  const safeCloud = Array.isArray(cloudArr) ? cloudArr : [];
  const mergedMap = new Map();
  const order = [];
  let addedFromLocal = 0;
  let addedFromCloud = 0;
  let collisions = 0;

  safeLocal.forEach((item, idx) => {
    const key = getSyncItemMergeKey(item, idx, prefix);
    if (!mergedMap.has(key)) {
      mergedMap.set(key, { local: item, cloud: null });
      order.push(key);
    } else {
      mergedMap.get(key).local = item;
    }
  });

  safeCloud.forEach((item, idx) => {
    const key = getSyncItemMergeKey(item, idx, prefix);
    if (!mergedMap.has(key)) {
      mergedMap.set(key, { local: null, cloud: item });
      order.push(key);
    } else {
      mergedMap.get(key).cloud = item;
    }
  });

  const merged = [];
  order.forEach((key) => {
    const pair = mergedMap.get(key);
    if (pair.local && !pair.cloud) {
      merged.push(pair.local);
      addedFromLocal++;
    } else if (!pair.local && pair.cloud) {
      merged.push(pair.cloud);
      addedFromCloud++;
    } else if (pair.local && pair.cloud) {
      if (stableSerializeForSync(pair.local) === stableSerializeForSync(pair.cloud)) {
        merged.push(pair.local);
      } else {
        collisions++;
        if (policy === 'local') {
          merged.push(pair.local);
        } else if (policy === 'cloud') {
          merged.push(pair.cloud);
        } else {
          const lTs = getSyncItemTimestamp(pair.local, localFallbackTs);
          const cTs = getSyncItemTimestamp(pair.cloud, cloudFallbackTs);
          merged.push(cTs > lTs ? pair.cloud : pair.local);
        }
      }
    }
  });

  return { merged, addedFromLocal, addedFromCloud, collisions };
}

function mergeSmartBudgets(localBudgets, cloudBudgets, winnerIsCloud) {
  const lObj = (localBudgets && typeof localBudgets === 'object' && !Array.isArray(localBudgets)) ? localBudgets : {};
  const cObj = (cloudBudgets && typeof cloudBudgets === 'object' && !Array.isArray(cloudBudgets)) ? cloudBudgets : {};
  const result = {};
  const keys = new Set([...Object.keys(lObj), ...Object.keys(cObj)]);
  keys.forEach((k) => {
    const hasL = Object.prototype.hasOwnProperty.call(lObj, k);
    const hasC = Object.prototype.hasOwnProperty.call(cObj, k);
    if (hasL && !hasC) result[k] = lObj[k];
    else if (!hasL && hasC) result[k] = cObj[k];
    else result[k] = winnerIsCloud ? cObj[k] : lObj[k];
  });
  return result;
}

function computeSmartMergePlan(cloudPayload, policy = 'latest', cloudModifiedTime = 0) {
  const cd = (cloudPayload && cloudPayload.data && typeof cloudPayload.data === 'object') ? cloudPayload.data : {};
  const localModTime = parseInt(localStorage.getItem('vf_local_modified_timestamp') || '0', 10) || 0;
  const cloudModTime = cloudModifiedTime || cachedCloudConflictModifiedTime || 0;
  const winnerIsCloud = policy === 'cloud' ? true : (policy === 'local' ? false : cloudModTime > localModTime);

  const localDeleted = Array.isArray(deletedTransactions) ? deletedTransactions : [];
  const cloudDeleted = Array.isArray(cd.deletedTransactions) ? cd.deletedTransactions : [];
  const localDeletedIds = new Set(localDeleted.map(d => String(d?.id || '')).filter(Boolean));
  const cloudDeletedIds = new Set(cloudDeleted.map(d => String(d?.id || '')).filter(Boolean));

  const deletedRes = mergeEntityArrayById(localDeleted, cloudDeleted, policy, localModTime, cloudModTime, 'del');
  const mergedDeletedMap = new Map();
  deletedRes.merged.forEach((d) => {
    const id = String(d?.id || '');
    if (!id) return;
    const ts = getSyncItemTimestamp(d, 0);
    if (!mergedDeletedMap.has(id) || ts > mergedDeletedMap.get(id)) {
      mergedDeletedMap.set(id, ts);
    }
  });

  const localTxList = Array.isArray(transactions) ? transactions : [];
  const cloudTxList = Array.isArray(cd.transactions) ? cd.transactions : [];
  const localTxMap = new Map(localTxList.map(t => [String(t?.id || ''), t]));
  const cloudTxMap = new Map(cloudTxList.map(t => [String(t?.id || ''), t]));
  const allTxIds = new Set([...localTxMap.keys(), ...cloudTxMap.keys()].filter(Boolean));

  const mergedTransactions = [];
  let addedFromLocal = 0;
  let addedFromCloud = 0;
  let txCollisions = 0;
  let deletedRespected = 0;

  allTxIds.forEach((id) => {
    const lTx = localTxMap.get(id) || null;
    const cTx = cloudTxMap.get(id) || null;

    if (lTx && !cTx) {
      const delTs = mergedDeletedMap.get(id);
      const lOwnTs = getSyncItemTimestamp(lTx, 0);
      if (policy === 'cloud' && cloudDeletedIds.has(id)) {
        deletedRespected++;
        return;
      }
      if (policy === 'latest' && cloudDeletedIds.has(id) && delTs !== undefined && (lOwnTs === 0 || delTs >= lOwnTs)) {
        deletedRespected++;
        return;
      }
      mergedTransactions.push(lTx);
      addedFromLocal++;
    } else if (!lTx && cTx) {
      const delTs = mergedDeletedMap.get(id);
      const cOwnTs = getSyncItemTimestamp(cTx, 0);
      if (policy === 'local' && localDeletedIds.has(id)) {
        deletedRespected++;
        return;
      }
      if (policy === 'latest' && localDeletedIds.has(id) && delTs !== undefined && (cOwnTs === 0 || delTs >= cOwnTs)) {
        deletedRespected++;
        return;
      }
      mergedTransactions.push(cTx);
      addedFromCloud++;
    } else if (lTx && cTx) {
      if (stableSerializeForSync(lTx) === stableSerializeForSync(cTx)) {
        mergedTransactions.push(lTx);
      } else {
        txCollisions++;
        if (policy === 'local') {
          mergedTransactions.push(lTx);
        } else if (policy === 'cloud') {
          mergedTransactions.push(cTx);
        } else {
          const lTs = getSyncItemTimestamp(lTx, localModTime);
          const cTs = getSyncItemTimestamp(cTx, cloudModTime);
          mergedTransactions.push(cTs > lTs ? cTx : lTx);
        }
      }
    }
  });

  // Pertahankan transaksi lokal/cloud tanpa ID jika ada (jaga-jaga data lama)
  localTxList.filter(t => !t?.id).forEach(t => mergedTransactions.push(t));
  cloudTxList.filter(t => !t?.id).forEach(t => {
    const sig = stableSerializeForSync(t);
    if (!localTxList.some(lt => !lt?.id && stableSerializeForSync(lt) === sig)) {
      mergedTransactions.push(t);
      addedFromCloud++;
    }
  });

  const accRes = mergeEntityArrayById(accounts, cd.accounts, policy, localModTime, cloudModTime, 'acc');
  const catRes = mergeEntityArrayById(categories, cd.categories, policy, localModTime, cloudModTime, 'cat');
  const billRes = mergeEntityArrayById(recurringBills, cd.recurringBills, policy, localModTime, cloudModTime, 'bill');
  const paramRes = mergeEntityArrayById(customParameters, cd.customParameters, policy, localModTime, cloudModTime, 'param');
  const goalRes = mergeEntityArrayById(savingsGoals, cd.savingsGoals, policy, localModTime, cloudModTime, 'goal');
  const tplRes = mergeEntityArrayById(txTemplates, cd.txTemplates, policy, localModTime, cloudModTime, 'tpl');
  const invRes = mergeEntityArrayById(investmentAssets, cd.investmentAssets, policy, localModTime, cloudModTime, 'inv');
  const bhRes = mergeEntityArrayById(budgetHistory, cd.budgetHistory, policy, localModTime, cloudModTime, 'bh');
  const recLogRes = mergeEntityArrayById(reconcileLogs, cd.reconcileLogs, policy, localModTime, cloudModTime, 'rec');
  const editLogRes = mergeEntityArrayById(
    typeof txEditLogs !== 'undefined' ? txEditLogs : [],
    cd.txEditLogs,
    policy,
    localModTime,
    cloudModTime,
    'edit'
  );
  const settingsLogRes = mergeEntityArrayById(
    typeof settingsLogs !== 'undefined' ? settingsLogs : [],
    cd.settingsLogs,
    policy,
    localModTime,
    cloudModTime,
    'setlog'
  );

  const otherAdded = accRes.addedFromCloud + catRes.addedFromCloud + billRes.addedFromCloud +
    paramRes.addedFromCloud + goalRes.addedFromCloud + tplRes.addedFromCloud + invRes.addedFromCloud;
  const nonTxDiffs = computeNonTxConflicts(cloudPayload);

  const pickSetting = (localVal, cloudVal) => {
    if (cloudVal === undefined) return localVal;
    if (localVal === undefined) return cloudVal;
    return winnerIsCloud ? cloudVal : localVal;
  };

  const localUiSnapshot = typeof normalizeUiPrefs === 'function' ? normalizeUiPrefs(uiPrefs) : (uiPrefs || {});
  const cloudUiSnapshot = cd.uiPrefs !== undefined && typeof normalizeUiPrefs === 'function'
    ? normalizeUiPrefs(cd.uiPrefs)
    : cd.uiPrefs;
  const chosenUi = pickSetting(localUiSnapshot, cloudUiSnapshot);
  const mergedUi = chosenUi && typeof chosenUi === 'object'
    ? Object.assign({}, chosenUi, {
        darkMode: Boolean(uiPrefs?.darkMode),
        globalPrivacyMasked: Boolean(uiPrefs?.globalPrivacyMasked)
      })
    : chosenUi;

  const localLock = typeof normalizeAppLockConfig === 'function'
    ? normalizeAppLockConfig(typeof appLockConfig !== 'undefined' ? appLockConfig : null)
    : appLockConfig;
  const cloudLock = cd.appLockConfig !== undefined && typeof normalizeAppLockConfig === 'function'
    ? normalizeAppLockConfig(cd.appLockConfig)
    : cd.appLockConfig;
  let mergedAppLock = pickSetting(localLock, cloudLock);
  if (
    policy === 'latest' &&
    localLock && cloudLock &&
    localLock.enabled === cloudLock.enabled &&
    Number(localLock.idleMinutes || 2) === Number(cloudLock.idleMinutes || 2) &&
    localLock.hashAlgo !== cloudLock.hashAlgo
  ) {
    mergedAppLock = localLock.hashAlgo === 'pbkdf2-v1' ? localLock : cloudLock;
  }

  const localExclNorm = typeof normalizeExclusionConfig === 'function'
    ? normalizeExclusionConfig(typeof exclusionConfig !== 'undefined' ? exclusionConfig : null)
    : { global: { enabled: true, txIds: [], categoryIds: [], subcategoryKeys: [] }, analysisLocal: { enabled: false, txIds: [], categoryIds: [], subcategoryKeys: [] } };
  const cloudExclNorm = typeof normalizeExclusionConfig === 'function'
    ? normalizeExclusionConfig(cd.exclusionConfig)
    : localExclNorm;
  const mergeRuleSet = (lRs, cRs, isWinnerCloud) => {
    const mergeUnique = (a, b) => Array.from(new Set([...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]));
    return {
      enabled: isWinnerCloud ? Boolean(cRs.enabled) : Boolean(lRs.enabled),
      txIds: policy === 'local' ? lRs.txIds.slice() : (policy === 'cloud' ? cRs.txIds.slice() : mergeUnique(lRs.txIds, cRs.txIds)),
      categoryIds: policy === 'local' ? lRs.categoryIds.slice() : (policy === 'cloud' ? cRs.categoryIds.slice() : mergeUnique(lRs.categoryIds, cRs.categoryIds)),
      subcategoryKeys: policy === 'local' ? lRs.subcategoryKeys.slice() : (policy === 'cloud' ? cRs.subcategoryKeys.slice() : mergeUnique(lRs.subcategoryKeys, cRs.subcategoryKeys))
    };
  };
  const mergedExclusionConfig = {
    global: mergeRuleSet(localExclNorm.global, cloudExclNorm.global, winnerIsCloud),
    analysisLocal: mergeRuleSet(localExclNorm.analysisLocal, cloudExclNorm.analysisLocal, winnerIsCloud)
  };

  const localSettingSnap = typeof getCurrentSettingPrefsSnapshot === 'function' ? getCurrentSettingPrefsSnapshot() : undefined;
  const mergedPayload = {
    version: (typeof APP_VERSION !== 'undefined' && APP_VERSION ? String(APP_VERSION).trim().replace(/^v/i, '') : (cloudPayload?.version || '1.5.13')),
    timestamp: new Date().toISOString(),
    data: {
      accounts: accRes.merged,
      categories: catRes.merged,
      transactions: mergedTransactions,
      budgets: mergeSmartBudgets(budgets, cd.budgets, winnerIsCloud),
      budgetHistory: bhRes.merged,
      recurringBills: billRes.merged,
      customParameters: paramRes.merged,
      savingsGoals: goalRes.merged,
      txTemplates: tplRes.merged,
      investmentAssets: invRes.merged,
      deletedTransactions: deletedRes.merged,
      reconcileLogs: recLogRes.merged,
      txEditLogs: editLogRes.merged,
      settingsLogs: settingsLogRes.merged,
      exclusionConfig: mergedExclusionConfig,
      backupConfig: pickSetting(backupConfig, cd.backupConfig),
      isNetWorthHidden: pickSetting(isNetWorthHidden, cd.isNetWorthHidden),
      isBillsHidden: pickSetting(isBillsHidden, cd.isBillsHidden),
      dashPrivacy: pickSetting(dashPrivacy, cd.dashPrivacy),
      txPreferences: pickSetting(txPreferences, cd.txPreferences),
      uiPrefs: mergedUi,
      appLockConfig: mergedAppLock,
      settingPrefs: pickSetting(localSettingSnap, cd.settingPrefs)
    }
  };

  const hasCollisions = txCollisions > 0 || accRes.collisions > 0 || catRes.collisions > 0 ||
    billRes.collisions > 0 || paramRes.collisions > 0 || goalRes.collisions > 0 ||
    tplRes.collisions > 0 || invRes.collisions > 0 || nonTxDiffs.length > 0;

  return {
    payload: mergedPayload,
    stats: {
      totalTx: mergedTransactions.length,
      addedFromLocal,
      addedFromCloud,
      txCollisions,
      deletedRespected,
      otherAdded,
      settingCollisions: nonTxDiffs.length,
      hasCollisions,
      winnerIsCloud
    }
  };
}

function updateConflictSmartMergePreview() {
  const summaryEl = document.getElementById('conflict-smart-merge-summary');
  const tieWrap = document.getElementById('conflict-tiebreaker-wrap');
  const policy = document.getElementById('conflict-merge-policy')?.value || 'latest';
  if (!summaryEl) return;

  if (!cachedCloudConflictPayload || !cachedCloudConflictPayload.data) {
    summaryEl.textContent = 'Menyimpan catatan unik dari kedua perangkat tanpa menghapus data salah satu sisi.';
    if (tieWrap) tieWrap.classList.add('hidden');
    return;
  }

  const plan = computeSmartMergePlan(cachedCloudConflictPayload, policy, cachedCloudConflictModifiedTime);
  const s = plan.stats;
  const parts = [`Hasil: ${s.totalTx} transaksi`];
  if (s.addedFromCloud > 0) parts.push(`+${s.addedFromCloud} dari Cloud`);
  if (s.addedFromLocal > 0) parts.push(`+${s.addedFromLocal} lokal unik`);
  if (s.otherAdded > 0) parts.push(`+${s.otherAdded} item akun/tagihan/tujuan`);
  if (s.deletedRespected > 0) parts.push(`${s.deletedRespected} penghapusan dipertahankan`);
  if (s.txCollisions > 0) parts.push(`${s.txCollisions} bentrok item`);

  summaryEl.textContent = parts.join(' • ') + '. Snapshot cadangan lokal dibuat otomatis sebelum digabung.';
  if (tieWrap) {
    if (s.hasCollisions) tieWrap.classList.remove('hidden');
    else tieWrap.classList.add('hidden');
  }
}

function onConflictMergePolicyChange() {
  updateConflictSmartMergePreview();
}

function toggleConflictSettingAccordion(panelId, btnEl) {
  const panel = document.getElementById(panelId);
  if (!panel) return;
  const isHidden = panel.classList.contains('hidden');
  panel.classList.toggle('hidden', !isHidden);
  const chev = btnEl ? btnEl.querySelector('.conflict-acc-chev') : null;
  if (chev) chev.classList.toggle('rotate-180', isHidden);
}

function logSyncConflictResolution(modeLabel, cloudPayload, summaryLines = []) {
  try {
    const nonTxDiffs = cloudPayload ? computeNonTxConflicts(cloudPayload) : [];
    const setChanges = [`Resolusi: ${modeLabel}`, ...summaryLines];
    nonTxDiffs.forEach(d => setChanges.push(`${d.label}: ${d.detail}`));
    if (typeof recordSettingsLog === 'function' && (nonTxDiffs.length > 0 || summaryLines.length > 0)) {
      recordSettingsLog('Sinkronisasi Cloud', 'conflict', modeLabel, setChanges.slice(0, 12));
    }

    if (cloudPayload && cloudPayload.data && typeof recordTxConflictLog === 'function') {
      const cTxs = Array.isArray(cloudPayload.data.transactions) ? cloudPayload.data.transactions : [];
      const cMap = new Map(cTxs.map(t => [String(t?.id || ''), t]));
      let logged = 0;
      (Array.isArray(transactions) ? transactions : []).forEach(lTx => {
        if (logged >= 15) return;
        const cTx = cMap.get(String(lTx?.id || ''));
        if (!cTx) return;
        if (stableSerializeForSync(lTx) !== stableSerializeForSync(cTx)) {
          const ch = [`Keputusan: ${modeLabel}`];
          if (Number(lTx.amount || 0) !== Number(cTx.amount || 0)) {
            ch.push(`Nominal Lokal ${formatCurrency(lTx.amount || 0)} vs Cloud ${formatCurrency(cTx.amount || 0)}`);
          } else {
            ch.push(`Detail transaksi berbeda antara Lokal dan Cloud.`);
          }
          recordTxConflictLog(lTx, lTx.note || lTx.subcategory || 'Transaksi Konflik', ch);
          logged++;
        }
      });
    }
  } catch (_) {}
}

function formatSmartMergeStatsDetail(stats) {
  const parts = [];
  if (stats.addedFromCloud > 0) parts.push(`+${stats.addedFromCloud} dari Cloud`);
  if (stats.addedFromLocal > 0) parts.push(`+${stats.addedFromLocal} lokal unik`);
  if (stats.txCollisions > 0) parts.push(`${stats.txCollisions} bentrok transaksi diselesaikan`);
  if (stats.settingCollisions > 0) parts.push(`${stats.settingCollisions} pengaturan disesuaikan`);
  if (stats.otherAdded > 0) parts.push(`+${stats.otherAdded} item akun/tagihan/template`);
  if (parts.length === 0) return 'Tidak ada transaksi yang berubah; total seluruh data tetap utuh';
  return parts.join(', ');
}

async function resolveConflictSmartMerge() {
  const pin = (document.getElementById('gdrive-encryption-pin')?.value || localStorage.getItem('vf_gdrive_pin_persistent') || sessionStorage.getItem('vf_gdrive_pin') || '').trim();
  if (!pin) {
    showAppAlert('Harap masukkan PIN / Kata Sandi Enkripsi Google Drive terlebih dahulu sebelum menggabungkan data.');
    return;
  }

  let cloudPayload = cachedCloudConflictPayload;
  const cloudModTime = cachedCloudConflictModifiedTime ||
    (pendingConflictPayload?.modifiedTime ? new Date(pendingConflictPayload.modifiedTime).getTime() : Date.now());

  if (!cloudPayload && !pendingConflictPayload) {
    showAppAlert('Data konflik Cloud tidak ditemukan. Silakan lakukan sinkronisasi ulang dari menu Pengaturan.');
    return;
  }

  const policy = document.getElementById('conflict-merge-policy')?.value || 'latest';
  closeModal('sync-conflict-modal');
  isSyncConflictLocked = false;

  try {
    if (!cloudPayload && pendingConflictPayload) {
      const token = await ensureValidGdriveToken();
      if (!token) throw new Error('Sesi Google Drive tidak aktif.');
      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${pendingConflictPayload.id}?alt=media`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const encryptedContent = await res.text();
      cloudPayload = await decryptE2EE(encryptedContent, pin);
    }

    if (!cloudPayload || !cloudPayload.data) {
      throw new Error('Isi cadangan Cloud tidak valid.');
    }

    if (typeof createSnapshot === 'function') {
      createSnapshot('Sebelum Gabung Konflik Cloud', false);
    }

    const plan = computeSmartMergePlan(cloudPayload, policy, cloudModTime);
    const mergeDetailStr = formatSmartMergeStatsDetail(plan.stats);
    const policyText = policy === 'local' ? 'Utamakan Lokal' : (policy === 'cloud' ? 'Utamakan Cloud' : 'Ambil Terbaru');
    logSyncConflictResolution(`Gabung Cerdas (${policyText})`, cloudPayload, [mergeDetailStr]);
    if (typeof txEditLogs !== 'undefined' && Array.isArray(plan.payload.data.txEditLogs)) {
      plan.payload.data.txEditLogs = txEditLogs.slice(0, 150);
    }
    if (typeof settingsLogs !== 'undefined' && Array.isArray(plan.payload.data.settingsLogs)) {
      plan.payload.data.settingsLogs = settingsLogs.slice(0, 150);
    }

    const mergedNow = Date.now();
    applyCloudPayloadState(plan.payload, mergedNow);

    cachedCloudConflictPayload = null;
    cachedCloudConflictModifiedTime = 0;
    pendingConflictPayload = null;

    const pushed = await executeCloudPush(pin, true);
    if (pushed) {
      localStorage.removeItem('vf_data_restored_offline');
      showAppAlert(
        `Gabung selesai (${mergeDetailStr}). Total database saat ini: ${plan.stats.totalTx} transaksi dan telah disinkronkan ke Google Drive. Snapshot cadangan tetap aman di menu Pengaturan.`,
        'Gabung Cerdas Berhasil'
      );
    } else {
      showAppAlert(
        `Gabung selesai di perangkat ini (${mergeDetailStr}). Total database saat ini: ${plan.stats.totalTx} transaksi. Pengunggahan ke Cloud tertunda hingga koneksi stabil.`,
        'Tersimpan di Perangkat'
      );
    }
  } catch (e) {
    isSyncConflictLocked = true;
    setSyncBadge('error', 'Konflik Data');
    showAppAlert('Gagal menggabungkan data konflik: ' + (e.message || e));
  }
}

async function resolveConflictKeepLocal() {
  const pin = (document.getElementById('gdrive-encryption-pin')?.value || localStorage.getItem('vf_gdrive_pin_persistent') || sessionStorage.getItem('vf_gdrive_pin') || '').trim();
  if (!pin) {
    showAppAlert('Harap masukkan PIN / Kata Sandi Enkripsi Google Drive terlebih dahulu sebelum mengunggah data lokal.');
    return;
  }

  const prevCloudPayload = cachedCloudConflictPayload;
  logSyncConflictResolution('Gunakan Data HP Ini (Lokal)', prevCloudPayload, ['Data perangkat ini dipilih untuk menimpa Google Drive.']);
  persistState(false);

  closeModal('sync-conflict-modal');
  isSyncConflictLocked = false;
  cachedCloudConflictPayload = null;
  cachedCloudConflictModifiedTime = 0;
  pendingConflictPayload = null;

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
      logSyncConflictResolution('Gunakan Data Cloud (Drive)', payload, ['Data Google Drive dipilih untuk menggantikan data perangkat ini.']);
      const cloudTime = pendingConflictPayload?.modifiedTime ? new Date(pendingConflictPayload.modifiedTime).getTime() : Date.now();
      const mergedEditLogs = typeof txEditLogs !== 'undefined' ? txEditLogs.slice(0, 150) : [];
      const mergedSetLogs = typeof settingsLogs !== 'undefined' ? settingsLogs.slice(0, 150) : [];
      applyCloudPayloadState(payload, cloudTime);
      if (typeof txEditLogs !== 'undefined') txEditLogs = mergedEditLogs;
      if (typeof settingsLogs !== 'undefined') settingsLogs = mergedSetLogs;
      persistState(false);
      const cloudFp = buildCloudDataFingerprint(payload);
      localStorage.setItem('vf_last_synced_fingerprint', cloudFp);
      saveSyncQueueBaseline(payload);
      const localFpAfterLogs = buildCloudDataFingerprint(buildBackupPayload());

      cachedCloudConflictPayload = null;
      cachedCloudConflictModifiedTime = 0;
      pendingConflictPayload = null;
      if (localFpAfterLogs !== cloudFp && typeof scheduleCloudAutoPush === 'function') {
        scheduleCloudAutoPush();
      } else {
        setSyncBadge('synced');
      }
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
  const pin = getGdrivePin();
  if (!pin) {
    showAppAlert("Harap masukkan PIN / Kata Sandi Enkripsi terlebih dahulu!");
    return;
  }
  saveGdrivePrefs({ fromUserBlur: true });
  const token = await ensureValidGdriveToken();
  if (!token) {
    loginGdrive(async () => {
      try {
        setSyncBadge('syncing', 'Mengunggah ke Cloud...');
        const uploaded = await executeCloudPush(pin);
        if (uploaded) {
          showAppAlert("Berhasil! Seluruh data hasil pemulihan telah dienkripsi dan tersimpan di Google Drive.");
        }
      } catch (err) {
        showAppAlert("Gagal mengunggah ke Cloud: " + (err.message || "Periksa koneksi internet atau PIN enkripsi Anda."));
      }
    });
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
  const pin = getGdrivePin();
  if (!pin) {
    showAppAlert("Harap masukkan PIN / Kata Sandi Enkripsi Anda untuk membuka data!");
    return;
  }
  saveGdrivePrefs({ fromUserBlur: true });
  const token = await ensureValidGdriveToken();
  if (!token) {
    loginGdrive(async () => {
      await syncDownloadFromGdrive();
    });
    return;
  }

  try {
    const file = await findGdriveBackupFile(token);
    if (!file) {
      showAppAlert("Tidak ditemukan berkas cadangan di Google Drive akun ini.");
      return;
    }

    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const encryptedContent = await res.text();
    const decryptedPayload = await decryptE2EE(encryptedContent, pin);
    if (!decryptedPayload || !decryptedPayload.data) {
      showAppAlert("PIN Enkripsi salah atau format data cadangan Cloud tidak valid.");
      return;
    }

    const syncTime = file.modifiedTime ? new Date(file.modifiedTime).toISOString() : new Date().toISOString();
    promptRestoreConfirmation(decryptedPayload, { source: 'cloud', cloudSyncTime: syncTime });
  } catch (err) {
    console.error(err);
    showAppAlert("Gagal mengunduh atau mendekripsi dari Google Drive. Pastikan PIN benar!");
  }
}

// ==================== RIWAYAT SNAPSHOT CLOUD (MAKS. 5 VERSI ROLLBACK) ====================
function formatCloudSnapshotTimestamp(d = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function parseCloudSnapshotLabel(file) {
  const name = String(file?.name || '');
  const m = name.match(/(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/);
  if (m) {
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]));
    if (!isNaN(dt.getTime())) {
      return dt.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
    }
  }
  if (file?.modifiedTime) {
    return new Date(file.modifiedTime).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
  }
  return name || 'Snapshot Cloud';
}

function formatSnapshotFileSize(bytesRaw) {
  const b = parseInt(bytesRaw || '0', 10);
  if (!b || isNaN(b)) return '';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

async function listGdriveCloudSnapshots() {
  const token = await ensureValidGdriveToken();
  if (!token) return [];
  const q = `name contains '${CLOUD_SNAPSHOT_PREFIX}' and 'appDataFolder' in parents and trashed = false`;
  const url = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${encodeURIComponent(q)}&orderBy=modifiedTime desc&pageSize=20&fields=files(id,name,modifiedTime,size)`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const files = Array.isArray(data.files) ? data.files : [];
  files.sort((a, b) => String(b.modifiedTime || '').localeCompare(String(a.modifiedTime || '')));
  cachedCloudSnapshots = files;
  return files;
}

async function uploadGdriveCloudSnapshot(rawPayload, pin, encryptedBodyOverride = null) {
  const token = await ensureValidGdriveToken();
  if (!token || !pin) return false;

  const encryptedBody = encryptedBodyOverride || await encryptE2EE(rawPayload || buildBackupPayload(), pin);
  const fileName = `${CLOUD_SNAPSHOT_PREFIX}${formatCloudSnapshotTimestamp(new Date())}.backup`;
  const metadata = { name: fileName, parents: ['appDataFolder'] };
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', new Blob([encryptedBody], { type: 'application/octet-stream' }));

  const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,size', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  // Pertahankan maksimal 5 snapshot terbaru
  const allSnaps = await listGdriveCloudSnapshots();
  if (allSnaps.length > CLOUD_SNAPSHOT_MAX) {
    const toDelete = allSnaps.slice(CLOUD_SNAPSHOT_MAX);
    await Promise.all(toDelete.map(f =>
      fetch(`https://www.googleapis.com/drive/v3/files/${f.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      }).catch(() => {})
    ));
    cachedCloudSnapshots = allSnaps.slice(0, CLOUD_SNAPSHOT_MAX);
  }
  return true;
}

function renderGdriveSnapshotsList() {
  const listEl = document.getElementById('gdrive-snapshots-list');
  if (!listEl) return;

  if (isLoadingCloudSnapshots) {
    listEl.innerHTML = `<div class="py-3 text-center text-[11px] text-blue-700 italic">Memuat daftar snapshot dari Google Drive...</div>`;
    return;
  }

  if (!Array.isArray(cachedCloudSnapshots) || cachedCloudSnapshots.length === 0) {
    listEl.innerHTML = `<div class="py-3 px-3 rounded-lg bg-white/80 border border-blue-200/70 text-[11px] text-slate-500 text-center">Belum ada snapshot versi di Cloud. Snapshot dibuat otomatis saat data berubah atau lewat tombol "Buat Snapshot".</div>`;
    return;
  }

  listEl.innerHTML = cachedCloudSnapshots.map((snap, idx) => {
    const label = parseCloudSnapshotLabel(snap);
    const sizeLabel = formatSnapshotFileSize(snap.size);
    return `
      <div class="p-2.5 rounded-lg bg-white border border-blue-200/80 flex items-center justify-between gap-2 text-xs">
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="font-bold text-slate-800 truncate">${escapeHtml(label)}</span>
            ${idx === 0 ? '<span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-blue-50 text-blue-700 border border-blue-200">Terbaru</span>' : ''}
            ${sizeLabel ? `<span class="text-[10px] text-slate-400 tabular-nums">${escapeHtml(sizeLabel)}</span>` : ''}
          </div>
          <span class="text-[10px] font-mono text-slate-400 block truncate">${escapeHtml(snap.name || '')}</span>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" onclick="restoreGdriveCloudSnapshot('${escapeHtml(snap.id)}')" class="h-7 px-2.5 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold transition whitespace-nowrap">Pulihkan</button>
          <button type="button" onclick="deleteGdriveCloudSnapshot('${escapeHtml(snap.id)}')" data-tooltip="Hapus snapshot" aria-label="Hapus snapshot" class="w-7 h-7 rounded-md bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 border border-slate-200 inline-flex items-center justify-center transition shrink-0">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>
    `;
  }).join('');

  if (typeof lucide !== 'undefined') lucide.createIcons();
}

async function refreshGdriveSnapshotsUI(silent = true) {
  const listEl = document.getElementById('gdrive-snapshots-list');
  if (!listEl) return;
  if (!isCloudAuthSessionActive() || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    cachedCloudSnapshots = [];
    renderGdriveSnapshotsList();
    return;
  }

  isLoadingCloudSnapshots = true;
  renderGdriveSnapshotsList();
  try {
    await listGdriveCloudSnapshots();
  } catch (err) {
    if (!silent) showAppAlert('Gagal memuat daftar snapshot Cloud: ' + (err.message || err));
  } finally {
    isLoadingCloudSnapshots = false;
    renderGdriveSnapshotsList();
  }
}

async function createManualCloudSnapshot() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    showAppAlert('Koneksi internet diperlukan untuk membuat snapshot Cloud.');
    return;
  }
  if (!isCloudAuthSessionActive()) {
    loginGdrive();
    return;
  }
  const pin = (document.getElementById('gdrive-encryption-pin')?.value || localStorage.getItem('vf_gdrive_pin_persistent') || sessionStorage.getItem('vf_gdrive_pin') || '').trim();
  if (!pin) {
    showAppAlert('Harap masukkan PIN / Kata Sandi Enkripsi Google Drive terlebih dahulu.');
    return;
  }

  try {
    setSyncBadge('syncing', 'Menyimpan Snapshot...');
    const payload = buildBackupPayload();
    const fp = buildCloudDataFingerprint(payload);
    await uploadGdriveCloudSnapshot(payload, pin);
    localStorage.setItem('vf_last_cloud_snapshot_fp', fp);
    setSyncBadge(hasPendingCloudChanges() ? 'waiting' : 'synced');
    renderGdriveSnapshotsList();
    if (typeof showAppToast === 'function') {
      showAppToast('Snapshot Cloud Tersimpan', 'Versi cadangan terbaru berhasil disimpan di Google Drive (maks. 5 versi).', { tone: 'emerald', duration: 3500 });
    }
  } catch (err) {
    setSyncBadge('error', 'Gagal Snapshot');
    showAppAlert('Gagal menyimpan snapshot Cloud: ' + (err.message || err));
  }
}

async function restoreGdriveCloudSnapshot(fileId) {
  if (!fileId) return;
  const pin = (document.getElementById('gdrive-encryption-pin')?.value || localStorage.getItem('vf_gdrive_pin_persistent') || sessionStorage.getItem('vf_gdrive_pin') || '').trim();
  if (!pin) {
    showAppAlert('Harap masukkan PIN / Kata Sandi Enkripsi untuk mendekripsi snapshot.');
    return;
  }
  const token = await ensureValidGdriveToken();
  if (!token) {
    showAppAlert('Sesi Google Drive tidak aktif. Silakan login ulang.');
    return;
  }

  try {
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const encryptedContent = await res.text();
    const decryptedPayload = await decryptE2EE(encryptedContent, pin);
    promptRestoreConfirmation(decryptedPayload);
  } catch (err) {
    showAppAlert('Gagal memulihkan snapshot Cloud. Pastikan PIN enkripsi benar. (' + (err.message || err) + ')');
  }
}

async function deleteGdriveCloudSnapshot(fileId) {
  if (!fileId) return;
  if (!(await showAppConfirm('Hapus versi snapshot Cloud ini secara permanen dari Google Drive?', 'Hapus Snapshot Cloud'))) return;
  const token = await ensureValidGdriveToken();
  if (!token) return;

  try {
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status}`);
    cachedCloudSnapshots = cachedCloudSnapshots.filter(s => s.id !== fileId);
    renderGdriveSnapshotsList();
  } catch (err) {
    showAppAlert('Gagal menghapus snapshot Cloud: ' + (err.message || err));
  }
}

