// ==================== Two-Level Transaction Exclusions & Reorderable Settings Layout ====================

const DEFAULT_SETTINGS_LAYOUT = [
  { id: 'accounts', label: 'Rekening & Sumber Dana' },
  { id: 'categories', label: 'Kategori & Subkategori Kustom' },
  { id: 'recurring', label: 'Pengingat Tagihan (Reminder)' },
  { id: 'custom_params', label: 'Parameter Kustom (Panduan Catatan)' },
  { id: 'goals', label: 'Target Tabungan (Sinking Funds)' },
  { id: 'investments', label: 'Aset Investasi & Non-Likuid' },
  { id: 'templates', label: 'Template Transaksi Cepat' },
  { id: 'tx_prefs', label: 'Preferensi Default Form Transaksi Baru' },
  { id: 'payday', label: 'Jadwal Gajian & Siklus Tutup Buku Kustom' },
  { id: 'exclusions', label: 'Pengecualian Transaksi (Global)' },
  { id: 'applock', label: 'Kunci Layar Aplikasi (PIN AppLock)' },
  { id: 'backup', label: 'Cadangan & Pemulihan Data (Backup & Restore)' },
  { id: 'manual', label: 'Buku Panduan Aplikasi (Manual Book)' },
  { id: 'android_native', label: 'Aplikasi Android Native, Widget & Pembaruan APK' },
  { id: 'windows_desktop', label: 'Aplikasi Windows Desktop (Tauri) & Pembaruan' },
  { id: 'changelog_history', label: 'Tentang & Log Perubahan Aplikasi' }
];

const EXCLUSION_PAGE_SIZE = 25;

const exclusionManagerState = {
  global: {
    tab: 'cat',
    catSearch: '',
    txQuery: '',
    txYear: 'all',
    txMonth: 'all',
    txType: 'all',
    txAccount: 'all',
    txCategory: 'all',
    txSubcategory: 'all',
    txOnlyExcluded: false,
    visibleLimit: EXCLUSION_PAGE_SIZE
  },
  local: {
    tab: 'cat',
    catSearch: '',
    txQuery: '',
    txYear: 'all',
    txMonth: 'all',
    txType: 'all',
    txAccount: 'all',
    txCategory: 'all',
    txSubcategory: 'all',
    txOnlyExcluded: false,
    visibleLimit: EXCLUSION_PAGE_SIZE
  }
};

function buildSubcatExclusionKey(catId, subName) {
  const c = String(catId || '').trim();
  const s = String(subName || '').trim().toLowerCase();
  if (!c || !s) return '';
  return `${c}::${s}`;
}

function uniqueStringList(arr) {
  const seen = new Set();
  const out = [];
  (Array.isArray(arr) ? arr : []).forEach((v) => {
    const clean = String(v || '').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  });
  return out;
}

function normalizeExclusionRuleSet(raw, defaultEnabled) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  return {
    enabled: src.enabled !== undefined ? Boolean(src.enabled) : Boolean(defaultEnabled),
    txIds: uniqueStringList(src.txIds),
    categoryIds: uniqueStringList(src.categoryIds),
    subcategoryKeys: uniqueStringList(src.subcategoryKeys).map(k => {
      const idx = k.indexOf('::');
      if (idx === -1) return k.toLowerCase();
      return `${k.slice(0, idx).trim()}::${k.slice(idx + 2).trim().toLowerCase()}`;
    }).filter(Boolean)
  };
}

function normalizeExclusionConfig(raw) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  return {
    global: normalizeExclusionRuleSet(src.global, true),
    analysisLocal: normalizeExclusionRuleSet(src.analysisLocal, false)
  };
}

function ensureExclusionConfigInitialized() {
  if (typeof exclusionConfig === 'undefined' || !exclusionConfig || typeof exclusionConfig !== 'object') {
    window.exclusionConfig = normalizeExclusionConfig(null);
    return window.exclusionConfig;
  }
  exclusionConfig = normalizeExclusionConfig(exclusionConfig);
  return exclusionConfig;
}

function getExclusionRuleSet(scope) {
  const cfg = ensureExclusionConfigInitialized();
  return scope === 'local' ? cfg.analysisLocal : cfg.global;
}

function getExclusionRuleCounts(scope) {
  const rs = getExclusionRuleSet(scope);
  const txCount = rs.txIds.length;
  const catCount = rs.categoryIds.length;
  const subCount = rs.subcategoryKeys.length;
  return {
    enabled: Boolean(rs.enabled),
    txCount,
    catCount,
    subCount,
    total: txCount + catCount + subCount
  };
}

function isSplitTransaction(tx) {
  if (!tx || !Array.isArray(tx.splits) || tx.splits.length === 0) return false;
  return Boolean(tx.isSplit || tx.splits.length >= 2);
}

function cleanupExclusionsForDeletedCategory(categoryId) {
  const cleanCatId = String(categoryId || '').trim();
  if (!cleanCatId) return false;
  const cfg = ensureExclusionConfigInitialized();
  const subPrefix = `${cleanCatId}::`;
  let changed = false;
  ['global', 'analysisLocal'].forEach((scope) => {
    const rs = cfg[scope];
    if (!rs) return;
    const nextCats = (Array.isArray(rs.categoryIds) ? rs.categoryIds : []).filter(id => String(id) !== cleanCatId);
    const nextSubs = (Array.isArray(rs.subcategoryKeys) ? rs.subcategoryKeys : []).filter(k => !String(k || '').startsWith(subPrefix));
    if (nextCats.length !== (rs.categoryIds || []).length || nextSubs.length !== (rs.subcategoryKeys || []).length) {
      rs.categoryIds = nextCats;
      rs.subcategoryKeys = nextSubs;
      changed = true;
    }
  });
  if (changed) {
    exclusionConfig = normalizeExclusionConfig(cfg);
  }
  return changed;
}

function cleanupExclusionsForDeletedTxIds(txIds) {
  const idList = Array.isArray(txIds) ? txIds : [txIds];
  const deadIdSet = new Set(idList.map(id => String(id || '').trim()).filter(Boolean));
  if (deadIdSet.size === 0) return false;
  const cfg = ensureExclusionConfigInitialized();
  let changed = false;
  ['global', 'analysisLocal'].forEach((scope) => {
    const rs = cfg[scope];
    if (!rs || !Array.isArray(rs.txIds) || rs.txIds.length === 0) return;
    const nextIds = rs.txIds.filter(id => !deadIdSet.has(String(id || '').trim()));
    if (nextIds.length !== rs.txIds.length) {
      rs.txIds = nextIds;
      changed = true;
    }
  });
  if (changed) {
    exclusionConfig = normalizeExclusionConfig(cfg);
  }
  return changed;
}

function matchesExclusionRuleSet(tx, ruleSet) {
  if (!tx || !ruleSet || !ruleSet.enabled) return false;
  const hasRules = ruleSet.txIds.length > 0 || ruleSet.categoryIds.length > 0 || ruleSet.subcategoryKeys.length > 0;
  if (!hasRules) return false;

  const txId = tx.id !== undefined && tx.id !== null ? String(tx.id) : '';
  if (txId && ruleSet.txIds.includes(txId)) return true;

  if (isSplitTransaction(tx)) {
    return tx.splits.every(leg => {
      const lCat = String(leg?.categoryId || '').trim();
      const lSubKey = buildSubcatExclusionKey(lCat, leg?.subcategory || '');
      return (lCat && ruleSet.categoryIds.includes(lCat)) || (lSubKey && ruleSet.subcategoryKeys.includes(lSubKey));
    });
  }

  const catId = String(tx.categoryId || '').trim();
  if (catId && ruleSet.categoryIds.includes(catId)) return true;
  const subKey = buildSubcatExclusionKey(catId, tx.subcategory || '');
  if (subKey && ruleSet.subcategoryKeys.includes(subKey)) return true;
  return false;
}

function filterSplitTransactionByRuleSets(tx, ruleSets) {
  if (!isSplitTransaction(tx)) return tx;
  const activeSets = ruleSets.filter(rs => rs && rs.enabled && (rs.txIds.length || rs.categoryIds.length || rs.subcategoryKeys.length));
  if (activeSets.length === 0) return tx;

  const txId = tx.id !== undefined && tx.id !== null ? String(tx.id) : '';
  if (txId && activeSets.some(rs => rs.txIds.includes(txId))) return null;

  const keptSplits = tx.splits.filter(leg => {
    const lCat = String(leg?.categoryId || '').trim();
    const lSubKey = buildSubcatExclusionKey(lCat, leg?.subcategory || '');
    return !activeSets.some(rs =>
      (lCat && rs.categoryIds.includes(lCat)) || (lSubKey && rs.subcategoryKeys.includes(lSubKey))
    );
  });

  if (keptSplits.length === tx.splits.length) return tx;
  if (keptSplits.length === 0) return null;

  const keptSum = keptSplits.reduce((sum, leg) => sum + (parseFloat(leg.amount) || 0), 0);
  return Object.assign({}, tx, {
    amount: keptSum,
    splits: keptSplits
  });
}

function getTxGlobalExclusionState(tx) {
  if (!tx) return 'none';
  const cfg = ensureExclusionConfigInitialized();
  const rs = cfg.global;
  if (!rs || !rs.enabled || (!rs.txIds.length && !rs.categoryIds.length && !rs.subcategoryKeys.length)) {
    return 'none';
  }
  const txId = tx.id !== undefined && tx.id !== null ? String(tx.id) : '';
  if (txId && rs.txIds.includes(txId)) return 'full';

  if (isSplitTransaction(tx)) {
    let excludedLegs = 0;
    tx.splits.forEach(leg => {
      const lCat = String(leg?.categoryId || '').trim();
      const lSubKey = buildSubcatExclusionKey(lCat, leg?.subcategory || '');
      if ((lCat && rs.categoryIds.includes(lCat)) || (lSubKey && rs.subcategoryKeys.includes(lSubKey))) {
        excludedLegs++;
      }
    });
    if (excludedLegs === tx.splits.length) return 'full';
    if (excludedLegs > 0) return 'partial';
    return 'none';
  }

  return matchesExclusionRuleSet(tx, rs) ? 'full' : 'none';
}

function isTxExcludedGlobal(tx) {
  const cfg = ensureExclusionConfigInitialized();
  return matchesExclusionRuleSet(tx, cfg.global);
}

function isTxExcludedForAnalysis(tx) {
  const cfg = ensureExclusionConfigInitialized();
  return matchesExclusionRuleSet(tx, cfg.global) || matchesExclusionRuleSet(tx, cfg.analysisLocal);
}

function getEffectiveTransactions(mode = 'global', sourceList = null) {
  const base = Array.isArray(sourceList)
    ? sourceList
    : (typeof transactions !== 'undefined' && Array.isArray(transactions) ? transactions : []);
  if (base.length === 0) return [];

  const cfg = ensureExclusionConfigInitialized();
  const ruleSets = mode === 'analysis' ? [cfg.global, cfg.analysisLocal] : [cfg.global];
  const anyActive = ruleSets.some(rs =>
    rs && rs.enabled && (rs.txIds.length > 0 || rs.categoryIds.length > 0 || rs.subcategoryKeys.length > 0)
  );
  if (!anyActive) return base;

  const out = [];
  for (let i = 0; i < base.length; i++) {
    const tx = base[i];
    if (!tx) continue;
    if (isSplitTransaction(tx)) {
      const filteredSplit = filterSplitTransactionByRuleSets(tx, ruleSets);
      if (filteredSplit) out.push(filteredSplit);
      continue;
    }
    let excluded = false;
    for (let j = 0; j < ruleSets.length; j++) {
      if (matchesExclusionRuleSet(tx, ruleSets[j])) {
        excluded = true;
        break;
      }
    }
    if (!excluded) out.push(tx);
  }
  return out;
}

function isAnyGlobalExclusionActive() {
  const c = getExclusionRuleCounts('global');
  return c.enabled && c.total > 0;
}

function isAnyLocalExclusionActive() {
  const c = getExclusionRuleCounts('local');
  return c.enabled && c.total > 0;
}

function persistExclusionChanges(scope) {
  if (typeof persistState === 'function') {
    persistState(true);
  } else {
    try { localStorage.setItem('vf_exclusion_config', JSON.stringify(ensureExclusionConfigInitialized())); } catch (_) {}
  }

  if (scope === 'global') {
    if (typeof renderAll === 'function') renderAll({ forceAll: true });
    if (typeof NativeBridge !== 'undefined' && typeof NativeBridge.syncWidgetSnapshotNow === 'function') {
      NativeBridge.syncWidgetSnapshotNow();
    }
    if (typeof NativeBridge !== 'undefined' && typeof NativeBridge.scheduleNotificationSync === 'function') {
      NativeBridge.scheduleNotificationSync();
    }
  } else {
    updateAnalysisExclusionControlsUI();
    if (typeof renderAnalysisView === 'function') renderAnalysisView();
  }
}

// ==================== SETTINGS CARD ORDER & FIXED NUMBERING ====================

function normalizeSettingsLayoutIds(raw) {
  const arr = Array.isArray(raw) ? raw : [];
  const validIds = new Set(DEFAULT_SETTINGS_LAYOUT.map(d => d.id));
  const seen = new Set();
  const out = [];
  arr.forEach(item => {
    const id = typeof item === 'string' ? item : (item && item.id ? String(item.id) : '');
    if (id && validIds.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  });
  DEFAULT_SETTINGS_LAYOUT.forEach(def => {
    if (!seen.has(def.id)) out.push(def.id);
  });
  return out;
}

function applySettingsLayout() {
  const root = document.getElementById('settings-sections-root');
  if (!root || typeof uiPrefs === 'undefined') return;

  const orderIds = normalizeSettingsLayoutIds(uiPrefs.settingsLayout);
  uiPrefs.settingsLayout = orderIds;

  let visibleIndex = 0;
  orderIds.forEach((id, idx) => {
    const el = root.querySelector(`[data-setting-card="${id}"]`);
    if (!el) return;
    el.style.order = String(idx + 1);

    const isHidden = el.classList.contains('hidden');
    if (!isHidden) {
      visibleIndex++;
      const titleEl = el.querySelector('.setting-card-header h3');
      if (titleEl) {
        if (!titleEl.dataset.baseTitle) {
          titleEl.dataset.baseTitle = String(titleEl.textContent || '').replace(/^\d+\.\s*/, '').trim();
        }
        titleEl.textContent = `${visibleIndex}. ${titleEl.dataset.baseTitle}`;
      }
      const badge = el.querySelector('.setting-order-num');
      if (badge) badge.textContent = String(visibleIndex);
    }
  });
}

function openSettingsLayoutModal() {
  renderSettingsLayoutModalList();
  openModal('settings-layout-modal');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function renderSettingsLayoutModalList() {
  const listEl = document.getElementById('settings-layout-list');
  if (!listEl || typeof uiPrefs === 'undefined') return;
  const root = document.getElementById('settings-sections-root');
  const orderIds = normalizeSettingsLayoutIds(uiPrefs.settingsLayout);
  const labelMap = Object.fromEntries(DEFAULT_SETTINGS_LAYOUT.map(d => [d.id, d.label]));

  let visibleRank = 0;
  listEl.innerHTML = orderIds.map((id, idx) => {
    const cardEl = root ? root.querySelector(`[data-setting-card="${id}"]`) : null;
    const isCardHidden = Boolean(cardEl && cardEl.classList.contains('hidden'));
    const displayNum = isCardHidden ? '–' : String(++visibleRank);
    const isFirst = idx === 0;
    const isLast = idx === orderIds.length - 1;
    return `
      <div class="p-2.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2 ${isCardHidden ? 'opacity-60' : ''}">
        <div class="flex items-center gap-2.5 min-w-0 flex-1">
          <span class="font-bold text-slate-500 text-xs w-5 text-right shrink-0">${isCardHidden ? '–' : displayNum + '.'}</span>
          <span class="font-semibold text-slate-800 text-xs truncate">${escapeHtml(labelMap[id] || id)}</span>
          ${isCardHidden ? '<span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-500 font-semibold shrink-0">Khusus APK</span>' : ''}
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" ${isFirst ? 'disabled' : ''} onclick="moveSettingsSection(${idx}, -1)" aria-label="Naikkan menu" class="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 transition">
            <i data-lucide="chevron-up" class="w-3.5 h-3.5"></i>
          </button>
          <button type="button" ${isLast ? 'disabled' : ''} onclick="moveSettingsSection(${idx}, 1)" aria-label="Turunkan menu" class="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 transition">
            <i data-lucide="chevron-down" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function moveSettingsSection(idx, delta) {
  if (typeof uiPrefs === 'undefined') return;
  const arr = normalizeSettingsLayoutIds(uiPrefs.settingsLayout);
  const targetIdx = idx + delta;
  if (targetIdx < 0 || targetIdx >= arr.length) return;
  const [moved] = arr.splice(idx, 1);
  arr.splice(targetIdx, 0, moved);
  uiPrefs.settingsLayout = arr;
  if (typeof persistState === 'function') persistState(true);
  applySettingsLayout();
  renderSettingsLayoutModalList();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function resetSettingsLayout() {
  if (typeof uiPrefs === 'undefined') return;
  uiPrefs.settingsLayout = DEFAULT_SETTINGS_LAYOUT.map(d => d.id);
  if (typeof persistState === 'function') persistState(true);
  applySettingsLayout();
  renderSettingsLayoutModalList();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

let isSettingExclusionsCollapsed = false;
try {
  isSettingExclusionsCollapsed = JSON.parse(localStorage.getItem('vf_setting_exclusions_collapsed') || 'false');
} catch (_) {}

function toggleSettingExclusionsCollapse() {
  isSettingExclusionsCollapsed = !isSettingExclusionsCollapsed;
  try { localStorage.setItem('vf_setting_exclusions_collapsed', JSON.stringify(isSettingExclusionsCollapsed)); } catch (_) {}
  applySettingExclusionsCollapseUI();
}

function applySettingExclusionsCollapseUI() {
  if (typeof syncSettingCardCollapseState === 'function') {
    syncSettingCardCollapseState('setting-exclusions-body', 'icon-chevron-exclusions-setting', 'header-exclusions-setting', isSettingExclusionsCollapsed);
  }
}

// ==================== EXCLUSION MANAGER UI (PICK & ADD + SHARED PICKER MODAL) ====================

let activeExclusionPickerScope = 'global';

function getActiveAnalysisGlobalPeriodTxs() {
  const scope = (typeof analysisScope !== 'undefined' && analysisScope === 'year') ? 'year' : 'month';
  let filterPrefix = '';
  if (scope === 'month') {
    filterPrefix = document.getElementById('analysis-month-picker')?.value
      || (typeof dashboardSelectedMonth !== 'undefined' ? dashboardSelectedMonth : '');
  } else {
    filterPrefix = document.getElementById('analysis-year-picker')?.value
      || (typeof curYear !== 'undefined' ? String(curYear) : String(new Date().getFullYear()));
  }
  if (!filterPrefix) return [];
  const paydaySpec = typeof getCustomPaydaySpec === 'function' ? getCustomPaydaySpec() : null;
  const globalTxs = getEffectiveTransactions('global');
  return globalTxs.filter(t => t && t.date && (typeof isDateInReportingPeriod === 'function'
    ? isDateInReportingPeriod(t.date, filterPrefix, paydaySpec)
    : String(t.date).startsWith(filterPrefix)));
}

function ruleMatchesAnyTx(kind, keyVal, txList) {
  if (!Array.isArray(txList) || txList.length === 0) return false;
  if (kind === 'tx') {
    const id = String(keyVal);
    return txList.some(tx => tx && String(tx.id) === id);
  }
  if (kind === 'cat') {
    const cid = String(keyVal);
    return txList.some(tx => {
      if (!tx) return false;
      if (isSplitTransaction(tx)) {
        return tx.splits.some(l => String(l?.categoryId || '').trim() === cid);
      }
      return String(tx.categoryId || '').trim() === cid;
    });
  }
  if (kind === 'sub') {
    const target = String(keyVal).toLowerCase();
    return txList.some(tx => {
      if (!tx) return false;
      if (isSplitTransaction(tx)) {
        return tx.splits.some(l => buildSubcatExclusionKey(l?.categoryId, l?.subcategory) === target);
      }
      return buildSubcatExclusionKey(tx.categoryId, tx.subcategory) === target;
    });
  }
  return false;
}

function computeExclusionActiveRatio(scope, periodTxs = null) {
  const rs = getExclusionRuleSet(scope);
  const txs = Array.isArray(periodTxs) ? periodTxs : (scope === 'local' ? getActiveAnalysisGlobalPeriodTxs() : []);
  const totalRules = rs.categoryIds.length + rs.subcategoryKeys.length + rs.txIds.length;
  if (totalRules === 0) {
    return { activeRules: 0, totalRules: 0, enabled: Boolean(rs.enabled) };
  }
  let activeRules = 0;
  rs.categoryIds.forEach(id => { if (ruleMatchesAnyTx('cat', id, txs)) activeRules++; });
  rs.subcategoryKeys.forEach(k => { if (ruleMatchesAnyTx('sub', k, txs)) activeRules++; });
  rs.txIds.forEach(id => { if (ruleMatchesAnyTx('tx', id, txs)) activeRules++; });
  return { activeRules, totalRules, enabled: Boolean(rs.enabled) };
}

function renderSelectedExclusionRulesList(scope, periodTxs = null) {
  const prefix = scope === 'local' ? 'ana-excl' : 'set-excl';
  const container = document.getElementById(`${prefix}-selected-list`);
  const clearBtn = document.getElementById(`${prefix}-clear-all-btn`);
  const countPill = document.getElementById(`${prefix}-count-pill`);
  const counts = getExclusionRuleCounts(scope);
  const rs = getExclusionRuleSet(scope);

  if (clearBtn) clearBtn.classList.toggle('hidden', counts.total === 0);
  if (countPill) {
    countPill.textContent = `${counts.catCount} Kat • ${counts.subCount} Sub • ${counts.txCount} Tx`;
  }
  if (!container) return;

  if (counts.total === 0) {
    const addHint = scope === 'local'
      ? 'Klik tombol <strong>Tambah</strong> untuk memilih kategori, subkategori, atau transaksi untuk disimulasikan keluar dari tab Analisa.'
      : 'Klik tombol <strong>Tambah</strong> untuk memilih kategori, subkategori, atau transaksi yang dikecualikan secara global.';
    container.innerHTML = `
      <div class="py-7 px-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-center space-y-1.5">
        <p class="text-xs font-semibold text-slate-600">Belum ada aturan pengecualian dipilih</p>
        <p class="text-[11px] text-slate-400 leading-relaxed max-w-md mx-auto">${addHint}</p>
      </div>
    `;
    return;
  }

  const checkPeriod = scope === 'local';
  const refPeriodTxs = checkPeriod ? (Array.isArray(periodTxs) ? periodTxs : getActiveAnalysisGlobalPeriodTxs()) : [];
  const cats = (typeof categories !== 'undefined' && Array.isArray(categories)) ? categories : [];
  const accs = (typeof accounts !== 'undefined' && Array.isArray(accounts)) ? accounts : [];
  const allTxs = (typeof transactions !== 'undefined' && Array.isArray(transactions)) ? transactions : [];
  const catMap = new Map(cats.map(c => [String(c.id), c]));
  const accMap = new Map(accs.map(a => [String(a.id), a.name]));
  const txMap = new Map(allTxs.map(t => [String(t.id), t]));
  const globalRs = getExclusionRuleSet('global');

  const rows = [];

  // 1. Kategori
  rs.categoryIds.forEach(catId => {
    const cat = catMap.get(String(catId));
    const name = cat ? cat.name : `Kategori (${catId})`;
    const inPeriod = !checkPeriod || ruleMatchesAnyTx('cat', catId, refPeriodTxs);
    const isGlobal = scope === 'local' && globalRs.enabled && globalRs.categoryIds.includes(catId);
    const rowTone = inPeriod ? 'bg-white border-slate-200' : 'bg-slate-50/80 border-slate-200/80 opacity-75';
    rows.push(`
      <div class="flex items-center justify-between gap-2.5 p-2.5 rounded-xl border ${rowTone}">
        <div class="min-w-0 flex-1 space-y-0.5">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 shrink-0">Kategori</span>
            <span class="text-xs font-bold text-slate-800 truncate">${escapeHtml(name)}</span>
            ${isGlobal ? '<span class="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 shrink-0">Global</span>' : ''}
            ${!inPeriod ? '<span class="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-500 shrink-0">Tidak ada di periode</span>' : ''}
          </div>
          <p class="text-[10.5px] text-slate-500">${cat ? (cat.type === 'income' ? 'Pemasukan' : 'Pengeluaran') : 'Kategori tidak ditemukan'}</p>
        </div>
        <button type="button" onclick="toggleExclusionCategory('${scope}', this.getAttribute('data-cat'), false)" data-cat="${escapeHtml(catId)}" data-tooltip="Hapus dari daftar" aria-label="Hapus kategori dari pengecualian" class="w-8 h-8 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 inline-flex items-center justify-center shrink-0 transition">
          <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
        </button>
      </div>
    `);
  });

  // 2. Subkategori
  rs.subcategoryKeys.forEach(key => {
    const sep = key.indexOf('::');
    const catId = sep >= 0 ? key.slice(0, sep) : '';
    const subLower = sep >= 0 ? key.slice(sep + 2) : key;
    const cat = catMap.get(String(catId));
    const displaySub = (cat && Array.isArray(cat.subcategories))
      ? (cat.subcategories.find(s => String(s || '').trim().toLowerCase() === subLower) || subLower)
      : subLower;
    const catName = cat ? cat.name : (catId || 'Kategori');
    const inPeriod = !checkPeriod || ruleMatchesAnyTx('sub', key, refPeriodTxs);
    const isGlobal = scope === 'local' && globalRs.enabled && globalRs.subcategoryKeys.includes(key);
    const rowTone = inPeriod ? 'bg-white border-slate-200' : 'bg-slate-50/80 border-slate-200/80 opacity-75';
    rows.push(`
      <div class="flex items-center justify-between gap-2.5 p-2.5 rounded-xl border ${rowTone}">
        <div class="min-w-0 flex-1 space-y-0.5">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-200 shrink-0">Subkategori</span>
            <span class="text-xs font-bold text-slate-800 truncate">${escapeHtml(catName)} &rsaquo; ${escapeHtml(displaySub)}</span>
            ${isGlobal ? '<span class="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 shrink-0">Global</span>' : ''}
            ${!inPeriod ? '<span class="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-500 shrink-0">Tidak ada di periode</span>' : ''}
          </div>
        </div>
        <button type="button" onclick="toggleExclusionSubcategory('${scope}', this.getAttribute('data-cat'), this.getAttribute('data-sub'), false)" data-cat="${escapeHtml(catId)}" data-sub="${escapeHtml(displaySub)}" data-tooltip="Hapus dari daftar" aria-label="Hapus subkategori dari pengecualian" class="w-8 h-8 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 inline-flex items-center justify-center shrink-0 transition">
          <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
        </button>
      </div>
    `);
  });

  // 3. Transaksi spesifik
  const txRows = rs.txIds.map(id => ({ id, tx: txMap.get(String(id)) || null }))
    .sort((a, b) => String(b.tx?.date || '').localeCompare(String(a.tx?.date || '')));

  txRows.forEach(({ id, tx }) => {
    const inPeriod = !checkPeriod || ruleMatchesAnyTx('tx', id, refPeriodTxs);
    const isGlobal = scope === 'local' && globalRs.enabled && globalRs.txIds.includes(id);
    const rowTone = inPeriod ? 'bg-white border-slate-200' : 'bg-slate-50/80 border-slate-200/80 opacity-75';

    if (!tx) {
      rows.push(`
        <div class="flex items-center justify-between gap-2.5 p-2.5 rounded-xl border ${rowTone}">
          <div class="min-w-0 flex-1 space-y-0.5">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 shrink-0">Transaksi</span>
              <span class="text-xs font-semibold text-slate-500 italic">Transaksi sudah tidak ditemukan (${escapeHtml(id.slice(0, 12))})</span>
              ${!inPeriod ? '<span class="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-500 shrink-0">Tidak ada di periode</span>' : ''}
            </div>
          </div>
          <button type="button" onclick="toggleExclusionTx('${scope}', this.getAttribute('data-tx-id'), false)" data-tx-id="${escapeHtml(id)}" data-tooltip="Hapus dari daftar" aria-label="Hapus transaksi dari pengecualian" class="w-8 h-8 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 inline-flex items-center justify-center shrink-0 transition">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      `);
      return;
    }

    const catName = tx.type === 'transfer' ? 'Transfer' : (isSplitTransaction(tx) ? 'Split Transaksi' : (catMap.get(String(tx.categoryId || ''))?.name || 'Kategori'));
    const accName = accMap.get(String(tx.accountId || '')) || 'Rekening';
    const amtColor = tx.type === 'income' ? 'text-emerald-600' : (tx.type === 'transfer' ? 'text-blue-600' : 'text-rose-600');
    const sign = tx.type === 'income' ? '+' : (tx.type === 'expense' ? '-' : '');
    const amtText = `${sign}${typeof formatCurrency === 'function' ? formatCurrency(tx.amount) : tx.amount}`;

    rows.push(`
      <div class="flex items-center justify-between gap-2.5 p-2.5 rounded-xl border ${rowTone}">
        <div class="min-w-0 flex-1 space-y-0.5">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">Transaksi</span>
            <span class="text-xs font-bold text-slate-800 truncate">${escapeHtml(tx.note || catName)}</span>
            ${isGlobal ? '<span class="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 shrink-0">Global</span>' : ''}
            ${!inPeriod ? '<span class="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-500 shrink-0">Tidak ada di periode</span>' : ''}
          </div>
          <div class="text-[10.5px] text-slate-500 flex items-center gap-1 flex-wrap">
            <span>${escapeHtml(tx.date || '')}</span>
            <span>•</span>
            <span>${escapeHtml(catName)}</span>
            ${tx.subcategory ? `<span>•</span><span class="bg-slate-100 px-1 rounded text-slate-600">${escapeHtml(tx.subcategory)}</span>` : ''}
            <span>•</span>
            <span>${escapeHtml(accName)}</span>
            <span>•</span>
            <span class="font-bold ${amtColor}">${amtText}</span>
          </div>
        </div>
        <button type="button" onclick="toggleExclusionTx('${scope}', this.getAttribute('data-tx-id'), false)" data-tx-id="${escapeHtml(id)}" data-tooltip="Hapus dari daftar" aria-label="Hapus transaksi dari pengecualian" class="w-8 h-8 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 inline-flex items-center justify-center shrink-0 transition">
          <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
        </button>
      </div>
    `);
  });

  container.innerHTML = rows.join('');
}

function renderGlobalExclusionSettingsUI() {
  const cfg = ensureExclusionConfigInitialized();
  const counts = getExclusionRuleCounts('global');
  const chk = document.getElementById('set-excl-enabled-toggle');
  const badge = document.getElementById('set-excl-status-badge');
  const summary = document.getElementById('set-excl-summary-text');

  if (chk) chk.checked = Boolean(cfg.global.enabled);
  if (badge) {
    if (counts.enabled && counts.total > 0) {
      badge.textContent = `Aktif • ${counts.total} Aturan`;
      badge.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200/80 whitespace-nowrap shrink-0';
    } else if (counts.enabled) {
      badge.textContent = 'Siap • 0 Aturan';
      badge.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 whitespace-nowrap shrink-0';
    } else {
      badge.textContent = 'Nonaktif';
      badge.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200/80 whitespace-nowrap shrink-0';
    }
  }
  if (summary) {
    if (counts.total === 0) {
      summary.textContent = 'Belum ada kategori, subkategori, atau transaksi yang dikecualikan.';
    } else {
      const parts = [];
      if (counts.catCount > 0) parts.push(`${counts.catCount} kategori`);
      if (counts.subCount > 0) parts.push(`${counts.subCount} subkategori`);
      if (counts.txCount > 0) parts.push(`${counts.txCount} transaksi`);
      summary.textContent = (counts.enabled ? 'Aktif: ' : 'Disimpan (sedang nonaktif): ') + parts.join(' • ');
    }
  }

  renderSelectedExclusionRulesList('global');
  if (activeExclusionPickerScope === 'global' && isExclusionPickerOpen()) {
    renderExclusionPickerPanel('global');
  }
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function updateAnalysisExclusionControlsUI(periodTxs = null) {
  const ratio = computeExclusionActiveRatio('local', periodTxs);
  const chk = document.getElementById('ana-local-excl-toggle');
  const countBadge = document.getElementById('ana-local-excl-count-badge');
  const wrapCard = document.getElementById('ana-excl-container');
  if (chk) chk.checked = Boolean(ratio.enabled);
  if (countBadge) {
    if (ratio.totalRules > 0) {
      countBadge.textContent = `${ratio.activeRules}/${ratio.totalRules}`;
      countBadge.classList.remove('hidden');
      if (!ratio.enabled) {
        countBadge.className = 'min-w-[26px] h-[18px] px-1.5 rounded-full bg-slate-200 text-slate-500 border border-slate-300 text-[10px] font-extrabold inline-flex items-center justify-center';
        countBadge.setAttribute('data-tooltip', `Nonaktif (${ratio.activeRules} dari ${ratio.totalRules} aturan cocok di periode ini jika diaktifkan)`);
      } else if (ratio.activeRules > 0) {
        countBadge.className = 'min-w-[26px] h-[18px] px-1.5 rounded-full bg-indigo-600 text-white border border-indigo-600 text-[10px] font-extrabold inline-flex items-center justify-center';
        countBadge.setAttribute('data-tooltip', `${ratio.activeRules} dari ${ratio.totalRules} aturan aktif pada periode ini`);
      } else {
        countBadge.className = 'min-w-[26px] h-[18px] px-1.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-extrabold inline-flex items-center justify-center';
        countBadge.setAttribute('data-tooltip', `0 dari ${ratio.totalRules} aturan cocok pada periode ini`);
      }
    } else {
      countBadge.classList.add('hidden');
      countBadge.removeAttribute('data-tooltip');
    }
  }
  if (wrapCard) {
    wrapCard.classList.toggle('border-indigo-200', ratio.enabled && ratio.activeRules > 0);
    wrapCard.classList.toggle('border-slate-200', !(ratio.enabled && ratio.activeRules > 0));
  }
  if (typeof updateAnalysisSettingsSummaryMeta === 'function') {
    updateAnalysisSettingsSummaryMeta();
  }
}

function toggleGlobalExclusionEnabled(checked) {
  const cfg = ensureExclusionConfigInitialized();
  cfg.global.enabled = Boolean(checked);
  if (typeof recordSettingsLog === 'function') {
    recordSettingsLog('Pengecualian', 'edit', 'Pengecualian Global', [cfg.global.enabled ? 'Status diubah menjadi Aktif' : 'Status diubah menjadi Nonaktif']);
  }
  renderGlobalExclusionSettingsUI();
  persistExclusionChanges('global');
}

function toggleAnalysisLocalExclusionEnabled(checked) {
  const cfg = ensureExclusionConfigInitialized();
  cfg.analysisLocal.enabled = Boolean(checked);
  if (typeof recordSettingsLog === 'function') {
    recordSettingsLog('Pengecualian', 'edit', 'Pengecualian Analisa', [cfg.analysisLocal.enabled ? 'Simulasi analisa diaktifkan' : 'Simulasi analisa dinonaktifkan']);
  }
  persistExclusionChanges('local');
}

function openAnalysisExclusionModal() {
  const periodTxs = getActiveAnalysisGlobalPeriodTxs();
  updateAnalysisExclusionControlsUI(periodTxs);
  renderSelectedExclusionRulesList('local', periodTxs);
  openModal('analysis-exclusion-modal');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function isExclusionPickerOpen() {
  const el = document.getElementById('exclusion-picker-modal');
  return Boolean(el && !el.classList.contains('hidden'));
}

function openExclusionPickerModal(scope) {
  activeExclusionPickerScope = scope === 'local' ? 'local' : 'global';
  const titleEl = document.getElementById('excl-picker-title');
  const subEl = document.getElementById('excl-picker-subtitle');
  const iconWrap = document.getElementById('excl-picker-icon-wrap');
  const doneBtn = document.getElementById('excl-picker-done-btn');
  const isLocal = activeExclusionPickerScope === 'local';

  if (titleEl) titleEl.textContent = isLocal ? 'Tambah Pengecualian Analisa' : 'Tambah Pengecualian Global';
  if (subEl) subEl.textContent = isLocal
    ? 'Centang kategori, subkategori, atau transaksi untuk disimulasikan keluar dari tab Analisa.'
    : 'Centang kategori, subkategori, atau transaksi yang dikecualikan dari saldo, anggaran, tren & analisa.';
  if (iconWrap) iconWrap.className = `p-2 rounded-xl shrink-0 ${isLocal ? 'bg-indigo-50 text-indigo-600' : 'bg-amber-50 text-amber-600'}`;
  if (doneBtn) doneBtn.className = `px-4 py-2 text-xs font-bold text-white rounded-xl transition ${isLocal ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-amber-600 hover:bg-amber-700'}`;

  renderExclusionPickerPanel(activeExclusionPickerScope);
  openModal('exclusion-picker-modal');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function switchExclusionPickerTab(tab) {
  const scope = activeExclusionPickerScope;
  exclusionManagerState[scope].tab = tab === 'tx' ? 'tx' : 'cat';
  renderExclusionPickerPanel(scope);
}

function updateExclusionPickerCatSearch(val) {
  const scope = activeExclusionPickerScope;
  exclusionManagerState[scope].catSearch = String(val || '');
  renderExclusionCategoryList(scope);
}

function updateExclusionPickerTxFilter(key, val) {
  const scope = activeExclusionPickerScope;
  const st = exclusionManagerState[scope];
  if (key === 'txOnlyExcluded') {
    st.txOnlyExcluded = Boolean(val);
  } else {
    st[key] = String(val ?? '');
  }
  if (key === 'txCategory') {
    st.txSubcategory = 'all';
    populateExclusionSubcategoryFilter();
  }
  st.visibleLimit = EXCLUSION_PAGE_SIZE;
  renderExclusionTxList(scope);
}

function resetExclusionPickerTxFilters() {
  const scope = activeExclusionPickerScope;
  const st = exclusionManagerState[scope];
  st.txQuery = '';
  st.txYear = 'all';
  st.txMonth = 'all';
  st.txType = 'all';
  st.txAccount = 'all';
  st.txCategory = 'all';
  st.txSubcategory = 'all';
  st.txOnlyExcluded = false;
  st.visibleLimit = EXCLUSION_PAGE_SIZE;
  renderExclusionPickerPanel(scope);
}

function loadMoreExclusionPickerTx() {
  const scope = activeExclusionPickerScope;
  exclusionManagerState[scope].visibleLimit += EXCLUSION_PAGE_SIZE;
  renderExclusionTxList(scope);
}

function toggleExclusionCategory(scope, catId, checked) {
  const rs = getExclusionRuleSet(scope);
  const id = String(catId || '').trim();
  if (!id) return;
  if (checked) {
    if (!rs.categoryIds.includes(id)) rs.categoryIds.push(id);
  } else {
    rs.categoryIds = rs.categoryIds.filter(x => x !== id);
  }
  if (typeof recordSettingsLog === 'function') {
    const cat = Array.isArray(categories) ? categories.find(c => c.id === id) : null;
    recordSettingsLog('Pengecualian', checked ? 'add' : 'delete', scope === 'local' ? 'Pengecualian Analisa' : 'Pengecualian Global', [
      `${checked ? 'Menambahkan' : 'Menghapus'} kategori "${cat ? cat.name : id}"`
    ]);
  }
  afterExclusionRuleMutated(scope);
}

function toggleExclusionSubcategory(scope, catId, subName, checked) {
  const rs = getExclusionRuleSet(scope);
  const key = buildSubcatExclusionKey(catId, subName);
  if (!key) return;
  if (checked) {
    if (!rs.subcategoryKeys.includes(key)) rs.subcategoryKeys.push(key);
  } else {
    rs.subcategoryKeys = rs.subcategoryKeys.filter(x => x !== key);
  }
  if (typeof recordSettingsLog === 'function') {
    const cat = Array.isArray(categories) ? categories.find(c => c.id === catId) : null;
    recordSettingsLog('Pengecualian', checked ? 'add' : 'delete', scope === 'local' ? 'Pengecualian Analisa' : 'Pengecualian Global', [
      `${checked ? 'Menambahkan' : 'Menghapus'} subkategori "${cat ? `${cat.name} • ` : ''}${subName}"`
    ]);
  }
  afterExclusionRuleMutated(scope);
}

function toggleExclusionTx(scope, txId, checked) {
  const rs = getExclusionRuleSet(scope);
  const id = String(txId || '').trim();
  if (!id) return;
  if (checked) {
    if (!rs.txIds.includes(id)) rs.txIds.push(id);
  } else {
    rs.txIds = rs.txIds.filter(x => x !== id);
  }
  if (typeof recordSettingsLog === 'function') {
    const tx = Array.isArray(transactions) ? transactions.find(t => String(t.id) === id) : null;
    const desc = tx ? `${tx.note || tx.subcategory || tx.type} (${formatCurrency(tx.amount || 0)})` : id;
    recordSettingsLog('Pengecualian', checked ? 'add' : 'delete', scope === 'local' ? 'Pengecualian Analisa' : 'Pengecualian Global', [
      `${checked ? 'Menambahkan' : 'Menghapus'} transaksi "${desc}"`
    ]);
  }
  afterExclusionRuleMutated(scope);
}

function afterExclusionRuleMutated(scope) {
  if (scope === 'global') {
    renderGlobalExclusionSettingsUI();
  } else {
    const periodTxs = getActiveAnalysisGlobalPeriodTxs();
    renderSelectedExclusionRulesList('local', periodTxs);
    updateAnalysisExclusionControlsUI(periodTxs);
    if (activeExclusionPickerScope === 'local' && isExclusionPickerOpen()) {
      renderExclusionPickerPanel('local');
    }
  }
  persistExclusionChanges(scope);
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

async function clearAllExclusionRules(scope) {
  const rs = getExclusionRuleSet(scope);
  const total = rs.txIds.length + rs.categoryIds.length + rs.subcategoryKeys.length;
  if (total === 0) return;
  const label = scope === 'local' ? 'Pengecualian Analisa' : 'Global';
  if (typeof showAppConfirm === 'function') {
    const ok = await showAppConfirm(
      `Hapus seluruh ${total} aturan pengecualian ${label}?`,
      `Reset Pengecualian ${label}`
    );
    if (!ok) return;
  }
  rs.txIds = [];
  rs.categoryIds = [];
  rs.subcategoryKeys = [];
  if (typeof recordSettingsLog === 'function') {
    recordSettingsLog('Pengecualian', 'delete', scope === 'local' ? 'Pengecualian Analisa' : 'Pengecualian Global', [`Membersihkan ${total} aturan pengecualian`]);
  }
  afterExclusionRuleMutated(scope);
}

function renderExclusionPickerPanel(scope) {
  const st = exclusionManagerState[scope];
  const counts = getExclusionRuleCounts(scope);

  const tabCatBtn = document.getElementById('excl-picker-tab-cat');
  const tabTxBtn = document.getElementById('excl-picker-tab-tx');
  const panelCat = document.getElementById('excl-picker-panel-cat');
  const panelTx = document.getElementById('excl-picker-panel-tx');
  const countPill = document.getElementById('excl-picker-count-pill');
  const moreBtn = document.getElementById('excl-picker-more-btn');
  const onlyChk = document.getElementById('excl-picker-tx-only-excl');

  const isCat = st.tab === 'cat';
  const activeTabCls = scope === 'local'
    ? 'bg-indigo-600 text-white shadow-xs'
    : 'bg-amber-600 text-white shadow-xs';
  const idleTabCls = 'text-slate-600 hover:bg-slate-200/70';

  if (tabCatBtn) tabCatBtn.className = `flex-1 py-1.5 px-3 text-xs font-bold rounded-lg transition ${isCat ? activeTabCls : idleTabCls}`;
  if (tabTxBtn) tabTxBtn.className = `flex-1 py-1.5 px-3 text-xs font-bold rounded-lg transition ${!isCat ? activeTabCls : idleTabCls}`;
  if (panelCat) panelCat.classList.toggle('hidden', !isCat);
  if (panelTx) panelTx.classList.toggle('hidden', isCat);
  if (countPill) {
    countPill.textContent = `${counts.catCount} Kat • ${counts.subCount} Sub • ${counts.txCount} Tx`;
    countPill.className = `text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-white border whitespace-nowrap ${scope === 'local' ? 'border-indigo-200 text-indigo-800' : 'border-amber-200 text-amber-800'}`;
  }
  if (onlyChk) onlyChk.className = `h-4 w-4 rounded ${scope === 'local' ? 'accent-indigo-600' : 'accent-amber-600'}`;
  if (moreBtn) moreBtn.className = `h-9 px-4 rounded-xl border text-xs font-bold transition ${scope === 'local' ? 'border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-800' : 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800'}`;

  if (isCat) {
    const searchEl = document.getElementById('excl-picker-cat-search');
    if (searchEl && searchEl.value !== st.catSearch) searchEl.value = st.catSearch;
    renderExclusionCategoryList(scope);
  } else {
    populateExclusionTxFilterDropdowns(scope);
    renderExclusionTxList(scope);
  }
}

function renderExclusionCategoryList(scope) {
  const container = document.getElementById('excl-picker-cat-list');
  if (!container) return;

  const rs = getExclusionRuleSet(scope);
  const globalRs = getExclusionRuleSet('global');
  const q = (exclusionManagerState[scope].catSearch || '').trim().toLowerCase();
  const list = (typeof categories !== 'undefined' && Array.isArray(categories) ? categories : [])
    .slice()
    .sort((a, b) => {
      if ((a.type || 'expense') !== (b.type || 'expense')) return (a.type || 'expense').localeCompare(b.type || 'expense');
      return String(a.name || '').localeCompare(String(b.name || ''), 'id');
    });

  const filtered = list.filter(cat => {
    if (!q) return true;
    const catName = String(cat.name || '').toLowerCase();
    const subs = Array.isArray(cat.subcategories) ? cat.subcategories : [];
    return catName.includes(q) || subs.some(s => String(s || '').toLowerCase().includes(q));
  });

  if (filtered.length === 0) {
    container.innerHTML = `<div class="py-6 text-center text-xs text-slate-400 italic">Kategori atau subkategori tidak ditemukan.</div>`;
    return;
  }

  const checkAccent = scope === 'local' ? 'accent-indigo-600' : 'accent-amber-600';
  container.innerHTML = filtered.map(cat => {
    const catId = String(cat.id);
    const catChecked = rs.categoryIds.includes(catId);
    const isAlsoGlobalCat = scope === 'local' && globalRs.enabled && globalRs.categoryIds.includes(catId);
    const typeLabel = cat.type === 'income' ? 'Pemasukan' : 'Pengeluaran';
    const typeCls = cat.type === 'income'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : 'bg-rose-50 text-rose-700 border-rose-200';
    const subs = Array.isArray(cat.subcategories) ? cat.subcategories.filter(Boolean) : [];

    const subsHtml = subs.length > 0
      ? `<div class="flex flex-wrap gap-1.5 mt-2 pl-6">${subs.map(sub => {
          const sKey = buildSubcatExclusionKey(catId, sub);
          const sChecked = rs.subcategoryKeys.includes(sKey);
          const isAlsoGlobalSub = scope === 'local' && globalRs.enabled && globalRs.subcategoryKeys.includes(sKey);
          const activeChip = sChecked
            ? (scope === 'local' ? 'bg-indigo-100 border-indigo-300 text-indigo-800' : 'bg-amber-100 border-amber-300 text-amber-800')
            : (isAlsoGlobalSub ? 'bg-slate-100 border-slate-300 text-slate-500' : 'bg-white border-slate-200 text-slate-600');
          return `
            <label class="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer select-none transition ${activeChip}">
              <input type="checkbox" ${sChecked ? 'checked' : ''} onchange="toggleExclusionSubcategory('${scope}', this.getAttribute('data-cat'), this.getAttribute('data-sub'), this.checked)" data-cat="${escapeHtml(catId)}" data-sub="${escapeHtml(sub)}" class="h-3.5 w-3.5 ${checkAccent}" />
              <span>${escapeHtml(sub)}</span>
              ${isAlsoGlobalSub ? '<span class="text-[9px] font-bold text-amber-700">(G)</span>' : ''}
            </label>
          `;
        }).join('')}</div>`
      : '';

    return `
      <div class="p-2.5 rounded-xl border ${catChecked ? (scope === 'local' ? 'border-indigo-300 bg-indigo-50/50' : 'border-amber-300 bg-amber-50/50') : 'border-slate-200 bg-slate-50/60'}">
        <div class="flex items-center justify-between gap-2">
          <label class="flex items-center gap-2 min-w-0 flex-1 cursor-pointer select-none">
            <input type="checkbox" ${catChecked ? 'checked' : ''} onchange="toggleExclusionCategory('${scope}', this.getAttribute('data-cat'), this.checked)" data-cat="${escapeHtml(catId)}" class="h-4 w-4 shrink-0 ${checkAccent}" />
            <span class="text-xs font-bold text-slate-800 truncate">${escapeHtml(cat.name || 'Kategori')}</span>
            ${isAlsoGlobalCat ? '<span class="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 shrink-0">Global</span>' : ''}
          </label>
          <span class="text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${typeCls}">${typeLabel}</span>
        </div>
        ${subsHtml}
      </div>
    `;
  }).join('');
}

function populateExclusionTxFilterDropdowns(scope) {
  const st = exclusionManagerState[scope];

  const qEl = document.getElementById('excl-picker-tx-query');
  if (qEl && qEl.value !== st.txQuery) qEl.value = st.txQuery;

  const onlyEl = document.getElementById('excl-picker-tx-only-excl');
  if (onlyEl) onlyEl.checked = Boolean(st.txOnlyExcluded);

  const typeEl = document.getElementById('excl-picker-tx-type');
  if (typeEl) typeEl.value = st.txType || 'all';

  const yearEl = document.getElementById('excl-picker-tx-year');
  if (yearEl) {
    const years = new Set();
    (typeof transactions !== 'undefined' && Array.isArray(transactions) ? transactions : []).forEach(t => {
      if (t?.date && /^\d{4}/.test(String(t.date))) years.add(String(t.date).slice(0, 4));
    });
    const sortedYears = Array.from(years).sort((a, b) => b.localeCompare(a));
    yearEl.innerHTML = `<option value="all">Semua Tahun</option>` +
      sortedYears.map(y => `<option value="${y}">${y}</option>`).join('');
    if (st.txYear !== 'all' && !years.has(st.txYear)) st.txYear = 'all';
    yearEl.value = st.txYear;
  }

  const monthEl = document.getElementById('excl-picker-tx-month');
  if (monthEl) {
    const months = typeof monthNamesID !== 'undefined' ? monthNamesID : ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
    monthEl.innerHTML = `<option value="all">Semua Bulan</option>` +
      months.map((m, i) => `<option value="${String(i + 1).padStart(2, '0')}">${m}</option>`).join('');
    monthEl.value = st.txMonth;
  }

  const accEl = document.getElementById('excl-picker-tx-account');
  if (accEl) {
    const accs = typeof accounts !== 'undefined' && Array.isArray(accounts) ? accounts : [];
    accEl.innerHTML = `<option value="all">Semua Rekening</option>` +
      accs.map(a => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.name)}</option>`).join('');
    accEl.value = st.txAccount;
  }

  const catEl = document.getElementById('excl-picker-tx-category');
  if (catEl) {
    const cats = typeof categories !== 'undefined' && Array.isArray(categories) ? categories : [];
    catEl.innerHTML = `<option value="all">Semua Kategori</option>` +
      cats.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)} (${c.type === 'income' ? 'Masuk' : 'Keluar'})</option>`).join('');
    catEl.value = st.txCategory;
  }

  populateExclusionSubcategoryFilter();
}

function populateExclusionSubcategoryFilter() {
  const scope = activeExclusionPickerScope;
  const st = exclusionManagerState[scope];
  const subEl = document.getElementById('excl-picker-tx-subcategory');
  if (!subEl) return;

  const subs = new Set();
  const cats = typeof categories !== 'undefined' && Array.isArray(categories) ? categories : [];
  if (st.txCategory && st.txCategory !== 'all') {
    const c = cats.find(x => String(x.id) === String(st.txCategory));
    if (c && Array.isArray(c.subcategories)) c.subcategories.forEach(s => { if (s) subs.add(s); });
  } else {
    cats.forEach(c => {
      if (Array.isArray(c.subcategories)) c.subcategories.forEach(s => { if (s) subs.add(s); });
    });
  }
  const sorted = Array.from(subs).sort((a, b) => a.localeCompare(b, 'id'));
  subEl.innerHTML = `<option value="all">Semua Subkategori</option>` +
    sorted.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
  if (st.txSubcategory !== 'all' && !subs.has(st.txSubcategory)) st.txSubcategory = 'all';
  subEl.value = st.txSubcategory;
}

function getFilteredTransactionsForExclusion(scope) {
  const st = exclusionManagerState[scope];
  const rs = getExclusionRuleSet(scope);
  const q = (st.txQuery || '').trim().toLowerCase();
  const all = typeof transactions !== 'undefined' && Array.isArray(transactions) ? transactions : [];
  const accMap = new Map((typeof accounts !== 'undefined' && Array.isArray(accounts) ? accounts : []).map(a => [String(a.id), a.name]));
  const catMap = new Map((typeof categories !== 'undefined' && Array.isArray(categories) ? categories : []).map(c => [String(c.id), c.name]));

  return all
    .filter(tx => {
      if (!tx || !tx.id) return false;
      const dateStr = String(tx.date || '');
      if (st.txYear !== 'all' && dateStr.slice(0, 4) !== st.txYear) return false;
      if (st.txMonth !== 'all' && dateStr.slice(5, 7) !== st.txMonth) return false;
      if (st.txType !== 'all' && tx.type !== st.txType) return false;
      if (st.txAccount !== 'all' && String(tx.accountId || '') !== st.txAccount && String(tx.toAccountId || '') !== st.txAccount) return false;
      if (st.txCategory !== 'all') {
        const directMatch = String(tx.categoryId || '') === st.txCategory;
        const splitMatch = isSplitTransaction(tx) && tx.splits.some(l => String(l.categoryId || '') === st.txCategory);
        if (!directMatch && !splitMatch) return false;
      }
      if (st.txSubcategory !== 'all') {
        const want = st.txSubcategory.toLowerCase();
        const directMatch = String(tx.subcategory || '').toLowerCase() === want;
        const splitMatch = isSplitTransaction(tx) && tx.splits.some(l => String(l.subcategory || '').toLowerCase() === want);
        if (!directMatch && !splitMatch) return false;
      }
      if (st.txOnlyExcluded) {
        const byId = rs.txIds.includes(String(tx.id));
        const byRule = matchesExclusionRuleSet(tx, Object.assign({}, rs, { enabled: true }));
        if (!byId && !byRule) return false;
      }
      if (q) {
        const hay = [
          tx.note || '',
          tx.subcategory || '',
          catMap.get(String(tx.categoryId || '')) || '',
          accMap.get(String(tx.accountId || '')) || '',
          String(tx.amount || ''),
          Array.isArray(tx.tags) ? tx.tags.join(' ') : ''
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const cmp = String(b.date || '').localeCompare(String(a.date || ''));
      if (cmp !== 0) return cmp;
      return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
    });
}

function renderExclusionTxList(scope) {
  const container = document.getElementById('excl-picker-tx-list');
  const metaEl = document.getElementById('excl-picker-tx-meta');
  const moreWrap = document.getElementById('excl-picker-tx-more-wrap');
  const moreBtn = document.getElementById('excl-picker-more-btn');
  if (!container) return;

  const st = exclusionManagerState[scope];
  const rs = getExclusionRuleSet(scope);
  const globalRs = getExclusionRuleSet('global');
  const filtered = getFilteredTransactionsForExclusion(scope);
  const shown = filtered.slice(0, st.visibleLimit);
  const accMap = new Map((typeof accounts !== 'undefined' && Array.isArray(accounts) ? accounts : []).map(a => [String(a.id), a.name]));
  const catMap = new Map((typeof categories !== 'undefined' && Array.isArray(categories) ? categories : []).map(c => [String(c.id), c.name]));
  const checkAccent = scope === 'local' ? 'accent-indigo-600' : 'accent-amber-600';

  if (metaEl) {
    metaEl.textContent = filtered.length === 0
      ? '0 transaksi ditemukan'
      : `Menampilkan ${shown.length} dari ${filtered.length} transaksi`;
  }

  if (shown.length === 0) {
    container.innerHTML = `<div class="py-6 text-center text-xs text-slate-400 italic">Tidak ada transaksi yang cocok dengan filter.</div>`;
    if (moreWrap) moreWrap.classList.add('hidden');
    return;
  }

  container.innerHTML = shown.map(tx => {
    const id = String(tx.id);
    const isChecked = rs.txIds.includes(id);
    const byOwnCatRule = !isChecked && matchesExclusionRuleSet(tx, { enabled: true, txIds: [], categoryIds: rs.categoryIds, subcategoryKeys: rs.subcategoryKeys });
    const byGlobal = scope === 'local' && globalRs.enabled && matchesExclusionRuleSet(tx, globalRs);
    const catName = tx.type === 'transfer' ? 'Transfer' : (isSplitTransaction(tx) ? 'Split Transaksi' : (catMap.get(String(tx.categoryId || '')) || 'Kategori'));
    const accName = accMap.get(String(tx.accountId || '')) || 'Rekening';
    const amtColor = tx.type === 'income' ? 'text-emerald-600' : (tx.type === 'transfer' ? 'text-blue-600' : 'text-rose-600');
    const sign = tx.type === 'income' ? '+' : (tx.type === 'expense' ? '-' : '');
    const rowBg = isChecked
      ? (scope === 'local' ? 'border-indigo-300 bg-indigo-50/60' : 'border-amber-300 bg-amber-50/60')
      : (byOwnCatRule || byGlobal ? 'border-slate-200 bg-slate-100/80' : 'border-slate-200 bg-white');

    return `
      <label class="flex items-start justify-between gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${rowBg}">
        <div class="flex items-start gap-2 min-w-0 flex-1">
          <input type="checkbox" ${isChecked ? 'checked' : ''} onchange="toggleExclusionTx('${scope}', this.getAttribute('data-tx-id'), this.checked)" data-tx-id="${escapeHtml(id)}" class="mt-0.5 h-4 w-4 shrink-0 ${checkAccent}" />
          <div class="min-w-0 flex-1 space-y-0.5">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="text-xs font-bold text-slate-800 truncate">${escapeHtml(tx.note || catName)}</span>
              ${byOwnCatRule ? '<span class="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">Via Kategori</span>' : ''}
              ${byGlobal ? '<span class="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200">Global</span>' : ''}
            </div>
            <div class="text-[10.5px] text-slate-500 flex items-center gap-1 flex-wrap">
              <span>${escapeHtml(tx.date || '')}</span>
              <span>•</span>
              <span>${escapeHtml(catName)}</span>
              ${tx.subcategory ? `<span>•</span><span class="bg-slate-100 px-1 rounded text-slate-600">${escapeHtml(tx.subcategory)}</span>` : ''}
              <span>•</span>
              <span>${escapeHtml(accName)}</span>
            </div>
          </div>
        </div>
        <span class="text-xs font-extrabold whitespace-nowrap shrink-0 ${amtColor}">${sign}${typeof formatCurrency === 'function' ? formatCurrency(tx.amount) : tx.amount}</span>
      </label>
    `;
  }).join('');

  if (moreWrap) {
    const remaining = filtered.length - shown.length;
    if (remaining > 0) {
      moreWrap.classList.remove('hidden');
      if (moreBtn) moreBtn.textContent = `Muat ${Math.min(EXCLUSION_PAGE_SIZE, remaining)} Transaksi Berikutnya (${remaining} tersisa)`;
    } else {
      moreWrap.classList.add('hidden');
    }
  }
}

function renderAnalysisExclusionImpactBanner(rawGlobalTxs, effectiveTxs) {
  const banner = document.getElementById('ana-excl-impact-banner');
  if (!banner) return;

  const localCounts = getExclusionRuleCounts('local');
  if (!localCounts.enabled || localCounts.total === 0) {
    banner.classList.add('hidden');
    banner.innerHTML = '';
    return;
  }

  const sumFlows = (list) => {
    let inc = 0, exp = 0;
    list.forEach(t => {
      const a = parseFloat(t.amount) || 0;
      if (t.type === 'income') inc += a;
      else if (t.type === 'expense') exp += a;
    });
    return { inc, exp, sav: inc - exp };
  };

  const before = sumFlows(rawGlobalTxs || []);
  const after = sumFlows(effectiveTxs || []);
  const removedCount = Math.max(0, (rawGlobalTxs?.length || 0) - (effectiveTxs?.length || 0));
  const diffSav = after.sav - before.sav;
  const diffFmt = (diffSav >= 0 ? '+' : '') + (typeof formatCurrency === 'function' ? formatCurrency(diffSav) : String(diffSav));
  const diffCls = diffSav > 0 ? 'text-emerald-700' : (diffSav < 0 ? 'text-rose-700' : 'text-indigo-800');

  banner.classList.remove('hidden');
  banner.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
      <div class="flex items-center gap-2 min-w-0">
        <i data-lucide="flask-conical" class="w-4 h-4 text-indigo-600 shrink-0"></i>
        <span class="font-bold text-indigo-950">${removedCount} transaksi dikecualikan pada periode ini</span>
      </div>
      <div class="flex items-center gap-3">
        <span class="text-[11px] text-indigo-900">Selisih Tabungan: <strong class="${diffCls}">${diffFmt}</strong></span>
        <button type="button" onclick="openAnalysisExclusionModal()" class="text-[11px] font-bold text-indigo-700 hover:text-indigo-900 underline">Ubah</button>
      </div>
    </div>
  `;
}
