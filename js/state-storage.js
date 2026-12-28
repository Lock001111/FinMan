// ==================== Application State, Sanitization, Persistence, Privacy & History Guard ====================

const monthNamesID = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const monthShortID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

// --- DEFAULT INITIAL STATE ---
const defaultAccounts = [
  { id: 'acc-1', name: 'Bank BCA', type: 'Bank', initialBalance: 5000000, isHidden: true, showOnDashboard: true },
  { id: 'acc-2', name: 'GoPay / OVO', type: 'E-Wallet', initialBalance: 350000, isHidden: true, showOnDashboard: true },
  { id: 'acc-3', name: 'Uang Tunai (Dompet)', type: 'Cash', initialBalance: 200000, isHidden: true, showOnDashboard: true }
];

const defaultCategories = [
  { id: 'cat-1', name: 'Makanan & Minuman', type: 'expense', expenseClass: 'dynamic', subcategories: ['Groceries', 'Kopi & Snack', 'Makan Siang', 'Restoran'] },
  { id: 'cat-2', name: 'Tempat Tinggal & Utilitas', type: 'expense', expenseClass: 'fixed', subcategories: ['Air PDAM', 'Internet WiFi', 'Listrik PLN', 'Sewa Kos/Rumah'] },
  { id: 'cat-3', name: 'Transportasi', type: 'expense', expenseClass: 'dynamic', subcategories: ['Bensin', 'Ojek Online', 'Parkir & Tol', 'Servis Motor/Mobil'] },
  { id: 'cat-4', name: 'Hiburan & Langganan', type: 'expense', expenseClass: 'periodic', subcategories: ['Game', 'Langganan Streaming', 'Nonton Bioskop', 'Pakaian'] },
  { id: 'cat-5', name: 'Pemasukan Utama', type: 'income', expenseClass: 'fixed', subcategories: ['Bonus & THR', 'Gaji Pokok', 'Tunjangan'] },
  { id: 'cat-6', name: 'Pemasukan Lain', type: 'income', expenseClass: 'dynamic', subcategories: ['Dividen & Bunga', 'Freelance', 'Penjualan Barang'] }
];

const now = new Date();
const curYear = now.getFullYear();
const curMonth = String(now.getMonth() + 1).padStart(2, '0');
const prevMonth = String(now.getMonth() === 0 ? 12 : now.getMonth()).padStart(2, '0');
const prevYear = now.getMonth() === 0 ? curYear - 1 : curYear;

const defaultTransactions = [
  { id: 'tx-1', type: 'income', amount: 8500000, date: `${curYear}-${curMonth}-01`, accountId: 'acc-1', categoryId: 'cat-5', subcategory: 'Gaji Pokok', note: 'Gaji Bulanan' },
  { id: 'tx-2', type: 'expense', amount: 150000, date: `${curYear}-${curMonth}-02`, accountId: 'acc-2', categoryId: 'cat-1', subcategory: 'Restoran', note: 'Makan bersama tim' },
  { id: 'tx-3', type: 'expense', amount: 450000, date: `${curYear}-${curMonth}-04`, accountId: 'acc-1', categoryId: 'cat-2', subcategory: 'Internet WiFi', note: 'Tagihan WiFi rumah' },
  { id: 'tx-4', type: 'transfer', amount: 300000, adminFee: 1000, date: `${curYear}-${curMonth}-05`, accountId: 'acc-1', toAccountId: 'acc-2', categoryId: '', subcategory: '', note: 'Top up GoPay dari BCA' },
  { id: 'tx-5', type: 'expense', amount: 75000, date: `${curYear}-${curMonth}-06`, accountId: 'acc-3', categoryId: 'cat-3', subcategory: 'Bensin', note: 'Isi Pertalite mobil' },
  { id: 'tx-6', type: 'expense', amount: 180000, date: `${curYear}-${curMonth}-08`, accountId: 'acc-2', categoryId: 'cat-4', subcategory: 'Langganan Streaming', note: 'Netflix & Spotify' },
  { id: 'tx-7', type: 'income', amount: 8000000, date: `${prevYear}-${prevMonth}-01`, accountId: 'acc-1', categoryId: 'cat-5', subcategory: 'Gaji Pokok', note: 'Gaji Bulan Lalu' },
  { id: 'tx-8', type: 'expense', amount: 450000, date: `${prevYear}-${prevMonth}-04`, accountId: 'acc-1', categoryId: 'cat-2', subcategory: 'Internet WiFi', note: 'Tagihan WiFi rumah' }
];

const defaultBackupConfig = {
  frequency: 'on_change',
  retention: 'auto_remove',
  retentionLimit: 5,
  lastBackupTime: null
};

const defaultTxPreferences = {
  defaultAccountId: 'acc-3',
  defaultCategoryId: 'cat-1',
  defaultIncomeAccountId: '',
  defaultIncomeCategoryId: '',
  defaultTransferFromAccountId: '',
  defaultTransferToAccountId: '',
  promptCustomParamOnQuickTpl: true
};

const defaultFsBackupConfig = {
  enabled: false,
  fileName: '',
  delaySeconds: 60,
  lastSynced: null
};

// --- APPLICATION STATE WITH SCHEMA VALIDATION & SANITIZATION ---
let accounts, categories, transactions, budgets, backupConfig, backupSnapshots, isNetWorthHidden, isBillsHidden, txPreferences, fsBackupConfig;
let budgetHistory = [];
let savingsGoals = [];
let txTemplates = [];
let investmentAssets = [];
let deletedTransactions = [];
let reconcileLogs = [];
let txEditLogs = [];
let settingsLogs = [];
let exclusionConfig = {
  global: { enabled: true, txIds: [], categoryIds: [], subcategoryKeys: [] },
  analysisLocal: { enabled: false, txIds: [], categoryIds: [], subcategoryKeys: [] }
};
const TRASH_RETENTION_DAYS = 30;
const TX_EDIT_LOG_LIMIT = 150;
const SETTINGS_LOG_LIMIT = 150;

// State Privasi Dashboard
let dashPrivacy = {
  income: true,
  expense: false,
  savings: true
};

const defaultDashboardLayout = [
  { id: 'metrics', label: 'Ringkasan Arus Kas (Masuk/Keluar/Selisih)', visible: true },
  { id: 'daily_spend', label: 'Pengeluaran Hari Ini', visible: true },
  { id: 'free_cash', label: 'Proyeksi Saldo & Kewajiban Tagihan', visible: true },
  { id: 'quick_templates', label: 'Transaksi Cepat (Template)', visible: true },
  { id: 'accounts_chart', label: 'Saldo Rekening & Grafik Pengeluaran', visible: true },
  { id: 'goals_investments', label: 'Target Tabungan & Portofolio Investasi', visible: true },
  { id: 'yearly_chart', label: 'Grafik Pemasukan vs Pengeluaran Tahunan', visible: true }
];

const defaultUiPrefs = {
  darkMode: false,
  accentTheme: 'emerald',
  globalPrivacyMasked: false,
  dashboardPieMode: 'donut',
  customPaydayMode: 'date',
  customPaydayDate: 1,
  customPaydayEomOffset: 1,
  dismissedTemplateSuggestions: [],
  dashboardLayout: defaultDashboardLayout,
  settingsLayout: []
};

let uiPrefs = JSON.parse(JSON.stringify(defaultUiPrefs));

function normalizeUiPrefs(raw) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  const validPieMode = (src.dashboardPieMode === 'compare_bar') ? 'compare_bar' : 'donut';
  const customPaydayMode = (src.customPaydayMode === 'eom') ? 'eom' : 'date';
  const rawPayday = parseInt(src.customPaydayDate, 10);
  const customPaydayDate = (!isNaN(rawPayday) && rawPayday >= 1 && rawPayday <= 31) ? rawPayday : 1;
  const rawEomOffset = parseInt(src.customPaydayEomOffset, 10);
  const customPaydayEomOffset = (!isNaN(rawEomOffset) && rawEomOffset >= 0 && rawEomOffset <= 15) ? rawEomOffset : 1;
  const rawDismissed = Array.isArray(src.dismissedTemplateSuggestions) ? src.dismissedTemplateSuggestions : [];
  const dismissedSet = new Set();
  const dismissedTemplateSuggestions = [];
  rawDismissed.forEach(item => {
    const key = String(item || '').trim();
    if (key && !dismissedSet.has(key)) {
      dismissedSet.add(key);
      dismissedTemplateSuggestions.push(key);
    }
  });
  const rawLayout = Array.isArray(src.dashboardLayout) ? src.dashboardLayout : [];
  const seen = new Set();
  const normalizedLayout = [];

  rawLayout.forEach(item => {
    if (!item || typeof item !== 'object') return;
    const def = defaultDashboardLayout.find(d => d.id === item.id);
    if (!def || seen.has(def.id)) return;
    seen.add(def.id);
    normalizedLayout.push({
      id: def.id,
      label: def.label,
      visible: item.visible !== false
    });
  });

  defaultDashboardLayout.forEach(def => {
    if (!seen.has(def.id)) {
      normalizedLayout.push({ id: def.id, label: def.label, visible: true });
    }
  });

  return {
    darkMode: Boolean(src.darkMode),
    accentTheme: 'emerald',
    globalPrivacyMasked: Boolean(src.globalPrivacyMasked),
    dashboardPieMode: validPieMode,
    customPaydayMode,
    customPaydayDate,
    customPaydayEomOffset,
    dismissedTemplateSuggestions,
    dashboardLayout: normalizedLayout,
    settingsLayout: typeof normalizeSettingsLayoutIds === 'function'
      ? normalizeSettingsLayoutIds(src.settingsLayout)
      : (Array.isArray(src.settingsLayout) ? src.settingsLayout.map(x => String(x || '')).filter(Boolean) : [])
  };
}

const defaultSettingPrefs = {
  recurringViewMode: 'cards',
  isSettingAccountCollapsed: false,
  isSettingCategoryCollapsed: false,
  isSettingRecurringCollapsed: false,
  isCustomParamCollapsed: false,
  isSettingGoalsCollapsed: false,
  isSettingInvestmentsCollapsed: false,
  isSettingTemplatesCollapsed: false,
  isSettingTxPrefCollapsed: false,
  isSettingPaydayCollapsed: false,
  isSettingExclusionsCollapsed: false,
  isSettingBackupCollapsed: false,
  isSettingAppLockCollapsed: false,
  isSettingManualCollapsed: false,
  fsBackupDelaySeconds: 60
};

function normalizeAppLockConfig(raw) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  const mins = parseInt(src.idleMinutes, 10);
  const validMins = [1, 2, 5, 10].includes(mins) ? mins : (mins > 0 ? mins : 2);
  const pinHash = String(src.pinHash || '');
  const salt = String(src.salt || '');
  const normalized = {
    enabled: Boolean(src.enabled && pinHash),
    pinHash,
    salt,
    idleMinutes: validMins
  };
  if (src.hashAlgo === 'pbkdf2-v1' && pinHash) {
    normalized.hashAlgo = 'pbkdf2-v1';
  }
  return normalized;
}

function normalizeSettingPrefs(raw) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  const delay = parseInt(src.fsBackupDelaySeconds, 10);
  return {
    recurringViewMode: src.recurringViewMode === 'calendar' ? 'calendar' : 'cards',
    isSettingAccountCollapsed: Boolean(src.isSettingAccountCollapsed),
    isSettingCategoryCollapsed: Boolean(src.isSettingCategoryCollapsed),
    isSettingRecurringCollapsed: Boolean(src.isSettingRecurringCollapsed),
    isCustomParamCollapsed: Boolean(src.isCustomParamCollapsed),
    isSettingGoalsCollapsed: Boolean(src.isSettingGoalsCollapsed),
    isSettingInvestmentsCollapsed: Boolean(src.isSettingInvestmentsCollapsed),
    isSettingTemplatesCollapsed: Boolean(src.isSettingTemplatesCollapsed),
    isSettingTxPrefCollapsed: Boolean(src.isSettingTxPrefCollapsed),
    isSettingPaydayCollapsed: Boolean(src.isSettingPaydayCollapsed),
    isSettingExclusionsCollapsed: Boolean(src.isSettingExclusionsCollapsed),
    isSettingBackupCollapsed: Boolean(src.isSettingBackupCollapsed),
    isSettingAppLockCollapsed: Boolean(src.isSettingAppLockCollapsed),
    isSettingManualCollapsed: Boolean(src.isSettingManualCollapsed),
    fsBackupDelaySeconds: [15, 30, 60, 120].includes(delay) ? delay : 60
  };
}

function readBoolStorageSafe(key, fallback = false) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return Boolean(JSON.parse(raw));
  } catch (_) {
    return fallback;
  }
}

function getCurrentSettingPrefsSnapshot() {
  const viewMode = (typeof recurringViewMode !== 'undefined')
    ? recurringViewMode
    : (localStorage.getItem('vf_setting_rec_view_mode') || 'cards');
  const fsDelay = (typeof fsBackupConfig !== 'undefined' && fsBackupConfig)
    ? fsBackupConfig.delaySeconds
    : 60;
  return normalizeSettingPrefs({
    recurringViewMode: viewMode,
    isSettingAccountCollapsed: typeof isSettingAccountCollapsed !== 'undefined'
      ? isSettingAccountCollapsed : readBoolStorageSafe('vf_setting_acc_collapsed', false),
    isSettingCategoryCollapsed: typeof isSettingCategoryCollapsed !== 'undefined'
      ? isSettingCategoryCollapsed : readBoolStorageSafe('vf_setting_cat_collapsed', false),
    isSettingRecurringCollapsed: typeof isRecurringCollapsed !== 'undefined'
      ? isRecurringCollapsed : readBoolStorageSafe('vf_setting_rec_collapsed', false),
    isCustomParamCollapsed: typeof isCustomParamCollapsed !== 'undefined'
      ? isCustomParamCollapsed : readBoolStorageSafe('vf_setting_param_collapsed', false),
    isSettingGoalsCollapsed: typeof isSettingGoalsCollapsed !== 'undefined'
      ? isSettingGoalsCollapsed : readBoolStorageSafe('vf_setting_goals_collapsed', false),
    isSettingInvestmentsCollapsed: typeof isSettingInvestmentsCollapsed !== 'undefined'
      ? isSettingInvestmentsCollapsed : readBoolStorageSafe('vf_setting_inv_collapsed', false),
    isSettingTemplatesCollapsed: typeof isSettingTemplatesCollapsed !== 'undefined'
      ? isSettingTemplatesCollapsed : readBoolStorageSafe('vf_setting_tpl_collapsed', false),
    isSettingTxPrefCollapsed: typeof isSettingTxPrefCollapsed !== 'undefined'
      ? isSettingTxPrefCollapsed : readBoolStorageSafe('vf_setting_txpref_collapsed', false),
    isSettingPaydayCollapsed: typeof isSettingPaydayCollapsed !== 'undefined'
      ? isSettingPaydayCollapsed : readBoolStorageSafe('vf_setting_payday_collapsed', false),
    isSettingExclusionsCollapsed: typeof isSettingExclusionsCollapsed !== 'undefined'
      ? isSettingExclusionsCollapsed : readBoolStorageSafe('vf_setting_exclusions_collapsed', false),
    isSettingBackupCollapsed: typeof isSettingBackupCollapsed !== 'undefined'
      ? isSettingBackupCollapsed : readBoolStorageSafe('vf_setting_backup_collapsed', false),
    isSettingAppLockCollapsed: typeof isSettingAppLockCollapsed !== 'undefined'
      ? isSettingAppLockCollapsed : readBoolStorageSafe('vf_setting_applock_collapsed', false),
    isSettingManualCollapsed: typeof isSettingManualCollapsed !== 'undefined'
      ? isSettingManualCollapsed : readBoolStorageSafe('vf_setting_manual_collapsed', false),
    fsBackupDelaySeconds: fsDelay
  });
}

function applySettingPrefs(raw) {
  const norm = normalizeSettingPrefs(raw);
  try { localStorage.setItem('vf_setting_rec_view_mode', norm.recurringViewMode); } catch (_) {}
  try { localStorage.setItem('vf_setting_acc_collapsed', JSON.stringify(norm.isSettingAccountCollapsed)); } catch (_) {}
  try { localStorage.setItem('vf_setting_cat_collapsed', JSON.stringify(norm.isSettingCategoryCollapsed)); } catch (_) {}
  try { localStorage.setItem('vf_setting_rec_collapsed', JSON.stringify(norm.isSettingRecurringCollapsed)); } catch (_) {}
  try { localStorage.setItem('vf_setting_param_collapsed', JSON.stringify(norm.isCustomParamCollapsed)); } catch (_) {}
  try { localStorage.setItem('vf_setting_goals_collapsed', JSON.stringify(norm.isSettingGoalsCollapsed)); } catch (_) {}
  try { localStorage.setItem('vf_setting_inv_collapsed', JSON.stringify(norm.isSettingInvestmentsCollapsed)); } catch (_) {}
  try { localStorage.setItem('vf_setting_tpl_collapsed', JSON.stringify(norm.isSettingTemplatesCollapsed)); } catch (_) {}
  try { localStorage.setItem('vf_setting_txpref_collapsed', JSON.stringify(norm.isSettingTxPrefCollapsed)); } catch (_) {}
  try { localStorage.setItem('vf_setting_payday_collapsed', JSON.stringify(norm.isSettingPaydayCollapsed)); } catch (_) {}
  try { localStorage.setItem('vf_setting_exclusions_collapsed', JSON.stringify(norm.isSettingExclusionsCollapsed)); } catch (_) {}
  try { localStorage.setItem('vf_setting_backup_collapsed', JSON.stringify(norm.isSettingBackupCollapsed)); } catch (_) {}
  try { localStorage.setItem('vf_setting_applock_collapsed', JSON.stringify(norm.isSettingAppLockCollapsed)); } catch (_) {}
  try { localStorage.setItem('vf_setting_manual_collapsed', JSON.stringify(norm.isSettingManualCollapsed)); } catch (_) {}

  if (typeof recurringViewMode !== 'undefined') recurringViewMode = norm.recurringViewMode;
  if (typeof isSettingAccountCollapsed !== 'undefined') isSettingAccountCollapsed = norm.isSettingAccountCollapsed;
  if (typeof isSettingCategoryCollapsed !== 'undefined') isSettingCategoryCollapsed = norm.isSettingCategoryCollapsed;
  if (typeof isRecurringCollapsed !== 'undefined') isRecurringCollapsed = norm.isSettingRecurringCollapsed;
  if (typeof isCustomParamCollapsed !== 'undefined') isCustomParamCollapsed = norm.isCustomParamCollapsed;
  if (typeof isSettingGoalsCollapsed !== 'undefined') isSettingGoalsCollapsed = norm.isSettingGoalsCollapsed;
  if (typeof isSettingInvestmentsCollapsed !== 'undefined') isSettingInvestmentsCollapsed = norm.isSettingInvestmentsCollapsed;
  if (typeof isSettingTemplatesCollapsed !== 'undefined') isSettingTemplatesCollapsed = norm.isSettingTemplatesCollapsed;
  if (typeof isSettingTxPrefCollapsed !== 'undefined') isSettingTxPrefCollapsed = norm.isSettingTxPrefCollapsed;
  if (typeof isSettingPaydayCollapsed !== 'undefined') isSettingPaydayCollapsed = norm.isSettingPaydayCollapsed;
  if (typeof isSettingExclusionsCollapsed !== 'undefined') isSettingExclusionsCollapsed = norm.isSettingExclusionsCollapsed;
  if (typeof isSettingBackupCollapsed !== 'undefined') isSettingBackupCollapsed = norm.isSettingBackupCollapsed;
  if (typeof isSettingAppLockCollapsed !== 'undefined') isSettingAppLockCollapsed = norm.isSettingAppLockCollapsed;
  if (typeof isSettingManualCollapsed !== 'undefined') isSettingManualCollapsed = norm.isSettingManualCollapsed;
  if (typeof fsBackupConfig !== 'undefined' && fsBackupConfig) {
    fsBackupConfig.delaySeconds = norm.fsBackupDelaySeconds;
    try { localStorage.setItem('vf_fs_backup_config', JSON.stringify(fsBackupConfig)); } catch (_) {}
  }

  if (typeof applySettingAccountCollapseUI === 'function') applySettingAccountCollapseUI();
  if (typeof applySettingCategoryCollapseUI === 'function') applySettingCategoryCollapseUI();
  if (typeof applyRecurringCollapseUI === 'function') applyRecurringCollapseUI();
  if (typeof applyCustomParamCollapseUI === 'function') applyCustomParamCollapseUI();
  if (typeof applyGoalsCollapseUI === 'function') applyGoalsCollapseUI();
  if (typeof applyInvestmentsCollapseUI === 'function') applyInvestmentsCollapseUI();
  if (typeof applyTemplatesCollapseUI === 'function') applyTemplatesCollapseUI();
  if (typeof applySettingTxPrefCollapseUI === 'function') applySettingTxPrefCollapseUI();
  if (typeof applySettingPaydayCollapseUI === 'function') applySettingPaydayCollapseUI();
  if (typeof applySettingExclusionsCollapseUI === 'function') applySettingExclusionsCollapseUI();
  if (typeof applySettingBackupCollapseUI === 'function') applySettingBackupCollapseUI();
  if (typeof applySettingAppLockCollapseUI === 'function') applySettingAppLockCollapseUI();
  if (typeof applySettingManualCollapseUI === 'function') applySettingManualCollapseUI();
}
	
	// ==================== INDEPENDENT SCROLL RETENTION PER MENU ====================
// Default posisi scroll selalu di paling atas (0) saat pertama kali dibuka
const tabScrollPositions = {
  dashboard: 0,
  transactions: 0,
  analysis: 0,
  budgets: 0,
  trends: 0,
  settings: 0
};

// ==================== MOBILE SWIPE GESTURE NAVIGATION ====================
const TABS_ORDER = ['dashboard', 'transactions', 'analysis', 'budgets', 'trends', 'settings'];

function initSwipeNavigation() {
  let touchStartX = null;
  let touchStartY = null;
  let touchStartTime = 0;

  window.addEventListener('touchstart', (e) => {
    // 1. Abaikan jika sentuhan lebih dari 1 jari (misal zoom)
    if (e.touches.length !== 1) {
      touchStartX = null;
      return;
    }

    // 2. Abaikan jika ada modal/pop-up yang sedang terbuka di layar
    const anyModalOpen = allModalIds.some(id => {
      const el = document.getElementById(id);
      return el && !el.classList.contains('hidden');
    }) || document.getElementById('exit-confirm-modal')?.classList.contains('hidden') === false
       || document.getElementById('pwa-update-success-modal')?.classList.contains('hidden') === false
       || document.getElementById('app-lock-overlay')?.classList.contains('hidden') === false;

    if (anyModalOpen) {
      touchStartX = null;
      return;
    }

    // 3. Abaikan jika menu navigasi mobile (hamburger) sedang terbuka
    const mobMenu = document.getElementById('mobile-menu');
    if (mobMenu && !mobMenu.classList.contains('hidden')) {
      touchStartX = null;
      return;
    }

    // 4. Pengaman Edge Swipe: Hindari bentrokan dengan gesture Back/Forward bawaan Android/iOS
    const startX = e.touches[0].clientX;
    const edgeMargin = 25; // Abaikan sentuhan 25px dari tepi kiri dan kanan layar
    if (startX < edgeMargin || startX > (window.innerWidth - edgeMargin)) {
      touchStartX = null;
      return;
    }

    // 5. Pengecualian area interaktif (grafik/canvas, input/textarea/select, tabel scroll horizontal, kartu swipe transaksi, nav bawah)
    if (e.target && e.target.closest && e.target.closest('[data-tx-swipe-card], [data-no-tab-swipe], #mobile-bottom-nav, #mobile-fab-add, #tx-bulk-bar')) {
      touchStartX = null;
      return;
    }
    let targetEl = e.target;
    while (targetEl && targetEl !== document.body) {
      const tag = targetEl.tagName;
      if (['CANVAS', 'INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) {
        touchStartX = null;
        return;
      }
      // Abaikan jika jari menyentuh tabel/elemen yang memiliki scrollbar horizontal aktif
      if (targetEl.scrollWidth > targetEl.clientWidth && 
         (targetEl.classList.contains('overflow-x-auto') || targetEl.classList.contains('overflow-x-scroll'))) {
        touchStartX = null;
        return;
      }
      targetEl = targetEl.parentElement;
    }

    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    touchStartTime = Date.now();
  }, { passive: true });

  window.addEventListener('touchend', (e) => {
    if (touchStartX === null || touchStartY === null) return;

    const touchEndX = e.changedTouches[0].clientX;
    const touchEndY = e.changedTouches[0].clientY;
    const deltaX = touchEndX - touchStartX;
    const deltaY = touchEndY - touchStartY;
    const duration = Date.now() - touchStartTime;

    touchStartX = null;
    touchStartY = null;

    // Filter Kenyamanan & Keamanan Gerakan:
    // - Jarak geser horizontal minimal 65px
    // - Dominan horizontal: gerakan samping minimal 1.5x lebih besar dari gerakan atas/bawah (bukan scroll halaman)
    // - Durasi gesek cepat maksimal 600ms (bukan menahan/drag lambat)
    if (Math.abs(deltaX) >= 65 && Math.abs(deltaX) > 1.5 * Math.abs(deltaY) && duration <= 600) {
      const curIdx = TABS_ORDER.indexOf(currentActiveTab);
      if (curIdx === -1) return;

      if (deltaX < 0) {
        // Geser Kiri (Swipe Left) -> Pindah ke tab berikutnya
        if (curIdx + 1 < TABS_ORDER.length) {
          switchTab(TABS_ORDER[curIdx + 1]);
        }
      } else {
        // Geser Kanan (Swipe Right) -> Pindah ke tab sebelumnya
        if (curIdx - 1 >= 0) {
          switchTab(TABS_ORDER[curIdx - 1]);
        }
      }
    }
  }, { passive: true });
}
	
	// State navigation & filters
let dashboardSelectedMonth = `${curYear}-${curMonth}`;
let dashboardSelectedYear = curYear;
let analysisScope = 'month';
let trendMode = 'standard';
let trendScope = 'year';
let trendEntity = 'category';
let compareType = 'month';
let compareEntity = 'category';

let trendAccordionState = { source: false, cashflow: true, category: true, class: false, customParam: false };
let trendShowAvg = true;
let trendShowBudget = true;
let trendShowCumulative = false;
let trendTop5Only = false;
let trendSourceScope = 'year';
let trendClassScope = 'year';
let trendCashflowScope = 'rolling12';
let trendShowSavingsRate = true;
let trendClassChartType = 'bar';

let yearlyCatSort = { by: 'nominal', dir: 'desc' };
let monthlyCatSort = { by: 'nominal', dir: 'desc' };
let activeExpandedAnalysisCatId = null;

let settingAccountSortBy = 'default';
let settingAccountFilterType = 'ALL';
let settingAccountFilterStatus = 'active';
let settingCategorySortBy = 'default';
let settingCategoryFilterType = 'ALL';
let settingCategoryFilterClass = 'ALL';

let pendingRestoreData = null;
let activeCalendarTargetInputId = null;
let activeCalendarCallback = null;

// --- NAVIGATION BACKSTACK ANTI-LOOP ---
const allModalIds = [
  'transaction-modal',
  'account-modal',
  'category-modal',
  'quick-add-cat-modal',
  'budget-modal',
  'restore-confirm-modal',
  'export-options-modal',
  'analysis-export-modal',
  'export-preview-modal',
  'calendar-picker-modal',
  'sync-badge-modal',
  'sync-conflict-modal',
  'budget-history-modal',
  'applock-reset-modal',
  'budget-overrun-modal',
  'chart-drilldown-modal',
  'recurring-bill-modal',
  'recurring-conflict-modal',
  'import-tx-preview-modal',
  'import-cat-preview-modal',
  'custom-parameter-modal',
  'savings-goal-modal',
  'goal-action-modal',
  'investment-asset-modal',
  'tx-template-modal',
  'reconcile-account-modal',
  'dashboard-layout-modal',
  'settings-layout-modal',
  'analysis-exclusion-modal',
  'exclusion-picker-modal',
  'bulk-edit-tx-modal',
  'external-import-mapper-modal',
  'reminder-calendar-modal',
  'quick-tpl-param-modal',
  'trash-bin-modal',
  'tx-edit-log-modal',
  'settings-log-modal',
  'reconcile-history-modal',
  'investment-history-modal',
  'dismissed-tpl-suggestions-modal',
  'manual-book-modal',
  'pwa-update-success-modal',
  'desktop-update-modal',
  'changelog-modal'
];

// Data Siklus Tagihan Berulang Berbasis Masa Berlaku Hari
let recurringBills = [];
const defaultRecurringBills = [
  { id: 'rec-1', name: 'Paket Data Telkomsel', amount: 100000, validityDays: 28, lastPaidDate: getLocalDateStr(new Date(Date.now() - 25 * 86400000)), categoryId: 'cat-2', subcategory: 'Internet WiFi', notify: true },
  { id: 'rec-2', name: 'Langganan Wi-Fi Rumah', amount: 350000, validityDays: 30, lastPaidDate: getLocalDateStr(new Date(Date.now() - 15 * 86400000)), categoryId: 'cat-2', subcategory: 'Internet WiFi', notify: true },
  { id: 'rec-3', name: 'Langganan Streaming Musik', amount: 55000, validityDays: 30, lastPaidDate: getLocalDateStr(new Date(Date.now() - 28 * 86400000)), categoryId: 'cat-4', subcategory: 'Langganan Streaming', notify: true }
];
	
	// Data Parameter Kustom Panduan Catatan Transaksi
let customParameters = [];
// Default parameter awal dengan satuan
const defaultCustomParameters = [
  {
    id: 'param-1',
    categoryId: 'cat-3',
    subcategory: 'Bensin',
    parameters: [
      { name: 'Harga/Liter', unit: 'Rp' },
      { name: 'SPBU', unit: '' },
      { name: 'Jarak Tempuh', unit: 'km' }
    ]
  }
];

let navStack = ['dashboard'];
let currentActiveTab = 'dashboard';
let suppressNextPopstate = false;

function sanitizeState() {
  try {
    accounts = JSON.parse(localStorage.getItem('vf_idr_accounts')) || defaultAccounts;
  } catch(e) { accounts = defaultAccounts; }
  if (!Array.isArray(accounts) || accounts.length === 0) accounts = JSON.parse(JSON.stringify(defaultAccounts));
  accounts.forEach((a, i) => {
    if (!a.id) a.id = 'acc-' + (i + 1);
    if (a.isHidden === undefined) a.isHidden = true;
    if (a.showOnDashboard === undefined) a.showOnDashboard = true;
    if (a.initialBalance === undefined) a.initialBalance = 0;
    a.isArchived = Boolean(a.isArchived);
  });

  try {
    categories = JSON.parse(localStorage.getItem('vf_idr_categories')) || defaultCategories;
  } catch(e) { categories = defaultCategories; }
  if (!Array.isArray(categories) || categories.length === 0) categories = JSON.parse(JSON.stringify(defaultCategories));
  categories.forEach((c, i) => {
    if (!c.id) c.id = 'cat-' + (i + 1);
    if (!c.type) c.type = 'expense';
    if (!c.expenseClass) c.expenseClass = (c.type === 'income' ? 'fixed' : 'dynamic');
    if (!Array.isArray(c.subcategories)) c.subcategories = [];
    c.subcategories.sort((a, b) => a.localeCompare(b, 'id'));
  });

  const usedTxIds = new Set();
  const sanitizeTxRecord = (t, i) => {
    if (!t || typeof t !== 'object') return null;
    let cleanId = (t.id !== undefined && t.id !== null) ? String(t.id).trim() : '';
    if (!cleanId) cleanId = 'tx-' + (i + 1);
    if (usedTxIds.has(cleanId)) {
      let suffix = 2;
      while (usedTxIds.has(`${cleanId}-${suffix}`)) suffix++;
      cleanId = `${cleanId}-${suffix}`;
    }
    usedTxIds.add(cleanId);
    t.id = cleanId;
    t.amount = parseFloat(t.amount) || 0;
    t.adminFee = parseFloat(t.adminFee) || 0;
    t.date = t.date ? String(t.date).slice(0, 10) : getLocalDateStr();
    t.note = (t.note !== undefined && t.note !== null) ? String(t.note) : '';
    t.type = (t.type === 'income' || t.type === 'expense' || t.type === 'transfer') ? t.type : 'expense';
    if (!t.accountId || !accounts.some(a => a.id === t.accountId)) t.accountId = accounts[0].id;
    if (t.type === 'transfer') {
      if (!t.toAccountId || !accounts.some(a => a.id === t.toAccountId) || (accounts.length >= 2 && t.toAccountId === t.accountId)) {
        t.toAccountId = accounts.find(a => a.id !== t.accountId)?.id || accounts[0].id;
      }
      delete t.splits;
      delete t.isSplit;
    } else {
      if (Array.isArray(t.splits) && t.splits.length > 0) {
        const fallbackTypeCatId = (categories.find(c => c.type === t.type) || categories[0]).id;
        const cleanSplits = t.splits
          .map(s => {
            const matchedSplitCat = s && s.categoryId ? categories.find(c => c.id === s.categoryId) : null;
            const validSplitCatId = (matchedSplitCat && (matchedSplitCat.type === t.type || !categories.some(c => c.type === t.type)))
              ? matchedSplitCat.id
              : fallbackTypeCatId;
            return {
              categoryId: validSplitCatId,
              subcategory: s && s.subcategory ? String(s.subcategory).trim() : '',
              amount: parseFloat(s && s.amount) || 0,
              note: s && s.note ? String(s.note).trim() : ''
            };
          })
          .filter(s => s.amount > 0);
        if (cleanSplits.length >= 2) {
          t.splits = cleanSplits;
          const primarySplit = [...cleanSplits].sort((a, b) => b.amount - a.amount)[0];
          t.categoryId = primarySplit.categoryId;
          t.subcategory = primarySplit.subcategory;
        } else if (cleanSplits.length === 1) {
          t.categoryId = cleanSplits[0].categoryId;
          t.subcategory = cleanSplits[0].subcategory;
          delete t.splits;
          delete t.isSplit;
        } else {
          delete t.splits;
          delete t.isSplit;
        }
      } else {
        delete t.splits;
        delete t.isSplit;
      }
      const matchedCat = t.categoryId ? categories.find(c => c.id === t.categoryId) : null;
      const sameTypeCat = categories.find(c => c.type === t.type);
      if (!matchedCat || (sameTypeCat && matchedCat.type !== t.type)) {
        t.categoryId = (sameTypeCat || categories[0]).id;
      }
    }
    t.tags = typeof normalizeTxTags === 'function' ? normalizeTxTags(t.tags) : (Array.isArray(t.tags) ? t.tags.filter(Boolean) : []);
    return t;
  };

  try {
    transactions = JSON.parse(localStorage.getItem('vf_idr_transactions')) || defaultTransactions;
  } catch(e) { transactions = defaultTransactions; }
  if (!Array.isArray(transactions)) transactions = JSON.parse(JSON.stringify(defaultTransactions));
  transactions = transactions.map((t, i) => sanitizeTxRecord(t, i)).filter(Boolean);

  try {
    budgets = JSON.parse(localStorage.getItem('vf_idr_budgets')) || {};
  } catch(e) { budgets = {}; }

  try {
    budgetHistory = JSON.parse(localStorage.getItem('vf_budget_history')) || [];
  } catch(e) { budgetHistory = []; }

  try {
    backupConfig = JSON.parse(localStorage.getItem('vf_backup_config')) || defaultBackupConfig;
  } catch(e) { backupConfig = defaultBackupConfig; }

  try {
    backupSnapshots = JSON.parse(localStorage.getItem('vf_backup_snapshots')) || [];
  } catch(e) { backupSnapshots = []; }

  try {
    isNetWorthHidden = JSON.parse(localStorage.getItem('vf_nw_hidden')) ?? true;
  } catch(e) { isNetWorthHidden = true; }

  try {
    isBillsHidden = JSON.parse(localStorage.getItem('vf_bills_hidden')) ?? false;
  } catch(e) { isBillsHidden = false; }

  try {
    dashPrivacy = JSON.parse(localStorage.getItem('vf_dash_privacy')) || { income: true, expense: false, savings: true };
  } catch(e) { dashPrivacy = { income: true, expense: false, savings: true }; }

  try {
    const rawPrefs = JSON.parse(localStorage.getItem('vf_tx_prefs'));
    txPreferences = rawPrefs && typeof rawPrefs === 'object' ? { ...defaultTxPreferences, ...rawPrefs } : { ...defaultTxPreferences };
  } catch(e) { txPreferences = { ...defaultTxPreferences }; }
  if (txPreferences.promptCustomParamOnQuickTpl === undefined) {
    txPreferences.promptCustomParamOnQuickTpl = true;
  } else {
    txPreferences.promptCustomParamOnQuickTpl = Boolean(txPreferences.promptCustomParamOnQuickTpl);
  }
  const activeAccList = accounts.filter(a => !a.isArchived);
  const accFallbackPool = activeAccList.length > 0 ? activeAccList : accounts;
  const sanitizePrefAcc = (val) => (val && accFallbackPool.some(a => a.id === val)) ? val : '';

  if (txPreferences.defaultAccountId === undefined) {
    txPreferences.defaultAccountId = accFallbackPool[0]?.id || '';
  } else {
    txPreferences.defaultAccountId = sanitizePrefAcc(txPreferences.defaultAccountId);
  }

  const legacyPrefCat = txPreferences.defaultCategoryId
    ? categories.find(c => c.id === txPreferences.defaultCategoryId)
    : null;
  if (legacyPrefCat && legacyPrefCat.type === 'income') {
    if (!txPreferences.defaultIncomeCategoryId) {
      txPreferences.defaultIncomeCategoryId = legacyPrefCat.id;
    }
    txPreferences.defaultCategoryId = '';
  }

  if (txPreferences.defaultCategoryId === undefined) {
    txPreferences.defaultCategoryId = categories.find(c => c.type === 'expense')?.id || '';
  } else if (txPreferences.defaultCategoryId !== '' && !categories.some(c => c.id === txPreferences.defaultCategoryId && c.type === 'expense')) {
    txPreferences.defaultCategoryId = '';
  }

  txPreferences.defaultIncomeAccountId = sanitizePrefAcc(txPreferences.defaultIncomeAccountId);
  if (txPreferences.defaultIncomeCategoryId !== '' && !categories.some(c => c.id === txPreferences.defaultIncomeCategoryId && c.type === 'income')) {
    txPreferences.defaultIncomeCategoryId = '';
  }
  txPreferences.defaultTransferFromAccountId = sanitizePrefAcc(txPreferences.defaultTransferFromAccountId);
  txPreferences.defaultTransferToAccountId = sanitizePrefAcc(txPreferences.defaultTransferToAccountId);
  if (txPreferences.defaultTransferFromAccountId && txPreferences.defaultTransferFromAccountId === txPreferences.defaultTransferToAccountId) {
    txPreferences.defaultTransferToAccountId = '';
  }

  try {
    uiPrefs = normalizeUiPrefs(JSON.parse(localStorage.getItem('vf_ui_prefs')));
  } catch (e) {
    uiPrefs = normalizeUiPrefs(defaultUiPrefs);
  }

  try {
    fsBackupConfig = JSON.parse(localStorage.getItem('vf_fs_backup_config')) || defaultFsBackupConfig;
  } catch(e) { fsBackupConfig = defaultFsBackupConfig; }
	  
	  try {
    recurringBills = JSON.parse(localStorage.getItem('vf_recurring_bills')) || defaultRecurringBills;
  } catch(e) { recurringBills = defaultRecurringBills; }
  if (!Array.isArray(recurringBills)) recurringBills = JSON.parse(JSON.stringify(defaultRecurringBills));
  
  // Kunci setiap reminder agar memiliki ID unik, subkategori valid, dan siklus ternormalisasi
  recurringBills.forEach((r, idx) => {
    if (!r.id || r.id === 'undefined') r.id = 'rec-' + Date.now() + '-' + idx;
    if (!r.subcategory) {
      const cat = categories.find(c => c.id === r.categoryId);
      r.subcategory = (cat && cat.subcategories && cat.subcategories.length > 0) ? cat.subcategories[0] : '';
    }

    // Pastikan cycleType tersimpan benar ('days', 'monthly', 'yearly', atau 'once')
    if (!r.cycleType) {
      if (r.dueMonth && parseInt(r.dueMonth) > 0) r.cycleType = 'yearly';
      else if (r.dueDay && parseInt(r.dueDay) > 0) r.cycleType = 'monthly';
      else r.cycleType = 'days';
    }

    if (r.cycleType !== 'once' && !r.lastPaidDate) {
      r.lastPaidDate = getLocalDateStr();
    } else if (r.cycleType === 'once' && r.lastPaidDate === undefined) {
      r.lastPaidDate = '';
    }

    const parsedInterval = parseInt(r.cycleInterval);
    r.cycleInterval = (!isNaN(parsedInterval) && parsedInterval >= 1) ? parsedInterval : 1;

    if (r.cycleType === 'yearly') {
      r.validityDays = 0;
      const lpParts = String(r.lastPaidDate).split('-').map(Number);
      const parsedMonth = parseInt(r.dueMonth);
      const parsedDay = parseInt(r.dueDay);
      r.dueMonth = (!isNaN(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12) ? parsedMonth : (lpParts[1] || (new Date().getMonth() + 1));
      r.dueDay = (!isNaN(parsedDay) && parsedDay >= 1 && parsedDay <= 31) ? parsedDay : (lpParts[2] || 25);
    } else if (r.cycleType === 'monthly') {
      r.validityDays = 0;
      r.dueMonth = 0;
      const parsedDay = parseInt(r.dueDay);
      r.dueDay = (!isNaN(parsedDay) && parsedDay >= 1 && parsedDay <= 31) ? parsedDay : 25;
    } else if (r.cycleType === 'once') {
      r.cycleType = 'once';
      r.validityDays = 0;
      r.dueDay = 0;
      r.dueMonth = 0;
      r.cycleInterval = 1;
      r.customDueDate = (r.customDueDate && String(r.customDueDate).trim()) ? String(r.customDueDate).slice(0, 10) : (r.lastPaidDate || getLocalDateStr());
    } else {
      r.cycleType = 'days';
      const parsedDays = parseInt(r.validityDays);
      r.validityDays = (!isNaN(parsedDays) && parsedDays >= 1) ? parsedDays : 28;
      r.dueDay = 0;
      r.dueMonth = 0;
      r.cycleInterval = 1;
    }

    if (r.notify === undefined) r.notify = true;
    if (r.lastPaidAccountId) {
      if (accounts.some(a => String(a.id) === String(r.lastPaidAccountId))) {
        r.lastPaidAccountId = String(r.lastPaidAccountId);
      } else {
        delete r.lastPaidAccountId;
      }
    }
  });
	  
	  try {
    customParameters = JSON.parse(localStorage.getItem('vf_custom_parameters')) || defaultCustomParameters;
  } catch(e) { customParameters = defaultCustomParameters; }
  if (!Array.isArray(customParameters)) customParameters = JSON.parse(JSON.stringify(defaultCustomParameters));
  customParameters.forEach((cp, idx) => {
    if (!cp.id) cp.id = 'param-' + Date.now() + '-' + idx;
    if (!Array.isArray(cp.parameters)) cp.parameters = [];
  });

  try {
    savingsGoals = JSON.parse(localStorage.getItem('vf_savings_goals')) || [];
  } catch (e) { savingsGoals = []; }
  if (!Array.isArray(savingsGoals)) savingsGoals = [];
  savingsGoals = savingsGoals.filter(g => g && typeof g === 'object').map((g, idx) => ({
    id: g.id || ('goal-' + Date.now() + '-' + idx),
    name: String(g.name || 'Target Tabungan').trim(),
    targetAmount: Math.max(0, parseFloat(g.targetAmount) || 0),
    currentAmount: Math.max(0, parseFloat(g.currentAmount) || 0),
    deadlineDate: g.deadlineDate ? String(g.deadlineDate).slice(0, 10) : '',
    linkedAccountId: (g.linkedAccountId && accounts.some(a => a.id === g.linkedAccountId)) ? g.linkedAccountId : '',
    notes: String(g.notes || '').trim(),
    createdAt: g.createdAt || new Date().toISOString()
  }));

  try {
    txTemplates = JSON.parse(localStorage.getItem('vf_tx_templates')) || [];
  } catch (e) { txTemplates = []; }
  if (!Array.isArray(txTemplates)) txTemplates = [];
  txTemplates = txTemplates.filter(tpl => tpl && typeof tpl === 'object').map((tpl, idx) => {
    const tType = (tpl.type === 'income' || tpl.type === 'expense' || tpl.type === 'transfer') ? tpl.type : 'expense';
    const accId = (tpl.accountId && accounts.some(a => a.id === tpl.accountId)) ? tpl.accountId : accounts[0].id;
    const toAccId = tType === 'transfer'
      ? ((tpl.toAccountId && accounts.some(a => a.id === tpl.toAccountId)) ? tpl.toAccountId : (accounts.find(a => a.id !== accId)?.id || accounts[0].id))
      : null;
    const fallbackTplCatId = tType === 'transfer'
      ? ''
      : (categories.find(c => c.type === tType) || categories[0]).id;
    const cleanSplits = (tType !== 'transfer' && Array.isArray(tpl.splits))
      ? tpl.splits.map(s => ({
          categoryId: (s && s.categoryId && categories.some(c => c.id === s.categoryId)) ? s.categoryId : fallbackTplCatId,
          subcategory: s && s.subcategory ? String(s.subcategory).trim() : '',
          amount: Math.max(0, parseFloat(s && s.amount) || 0),
          note: s && s.note ? String(s.note).trim() : ''
        })).filter(s => s.amount > 0)
      : [];
    return {
      id: tpl.id || ('tpl-' + Date.now() + '-' + idx),
      name: String(tpl.name || 'Template Cepat').trim(),
      type: tType,
      accountId: accId,
      toAccountId: toAccId,
      categoryId: tType === 'transfer' ? '' : ((tpl.categoryId && categories.some(c => c.id === tpl.categoryId)) ? tpl.categoryId : fallbackTplCatId),
      subcategory: tType === 'transfer' ? '' : String(tpl.subcategory || '').trim(),
      amount: Math.max(0, parseFloat(tpl.amount) || 0),
      adminFee: tType === 'transfer' ? Math.max(0, parseFloat(tpl.adminFee) || 0) : 0,
      tags: typeof normalizeTxTags === 'function' ? normalizeTxTags(tpl.tags) : (Array.isArray(tpl.tags) ? tpl.tags.filter(Boolean) : []),
      note: String(tpl.note || '').trim(),
      promptCustomParam: tpl.promptCustomParam !== undefined
        ? Boolean(tpl.promptCustomParam)
        : (txPreferences.promptCustomParamOnQuickTpl !== false),
      splits: cleanSplits.length >= 2 ? cleanSplits : undefined
    };
  });

  try {
    investmentAssets = JSON.parse(localStorage.getItem('vf_investment_assets')) || [];
  } catch (e) { investmentAssets = []; }
  if (!Array.isArray(investmentAssets)) investmentAssets = [];
  investmentAssets = investmentAssets.filter(a => a && typeof a === 'object').map((a, idx) => {
    const invId = a.id || ('inv-' + Date.now() + '-' + idx);
    const initVal = Math.max(0, parseFloat(a.initialValue) || 0);
    const curVal = Math.max(0, parseFloat(a.currentValue) || 0);
    const updatedAt = a.updatedAt || new Date().toISOString();
    const rawHist = Array.isArray(a.history) ? a.history : [];
    const cleanHist = rawHist
      .filter(h => h && typeof h === 'object' && h.date)
      .map((h, hIdx) => ({
        id: h.id || ('invh-' + invId + '-' + hIdx),
        date: String(h.date).slice(0, 10),
        value: Math.max(0, parseFloat(h.value) || 0),
        initialValue: Math.max(0, parseFloat(h.initialValue !== undefined ? h.initialValue : initVal) || 0),
        note: String(h.note || '').trim()
      }))
      .filter(h => /^\d{4}-\d{2}-\d{2}$/.test(h.date))
      .sort((x, y) => x.date.localeCompare(y.date));

    if (cleanHist.length === 0) {
      const fallbackDate = /^\d{4}-\d{2}-\d{2}/.test(String(updatedAt)) ? String(updatedAt).slice(0, 10) : getLocalDateStr();
      cleanHist.push({
        id: 'invh-' + invId + '-init',
        date: fallbackDate,
        value: curVal,
        initialValue: initVal,
        note: 'Nilai awal tercatat'
      });
    }

    return {
      id: invId,
      name: String(a.name || 'Aset Investasi').trim(),
      assetType: String(a.assetType || 'Emas').trim(),
      initialValue: initVal,
      currentValue: curVal,
      units: String(a.units || '').trim(),
      linkedAccountId: (a.linkedAccountId && accounts.some(acc => acc.id === a.linkedAccountId)) ? a.linkedAccountId : '',
      notes: String(a.notes || '').trim(),
      updatedAt,
      history: cleanHist
    };
  });

  try {
    deletedTransactions = JSON.parse(localStorage.getItem('vf_deleted_transactions')) || [];
  } catch (e) { deletedTransactions = []; }
  if (!Array.isArray(deletedTransactions)) deletedTransactions = [];
  const nowMs = Date.now();
  const maxTrashAgeMs = TRASH_RETENTION_DAYS * 86400000;
  deletedTransactions = deletedTransactions
    .map((item, idx) => {
      if (!item || typeof item !== 'object') return null;
      const cloned = Object.assign({}, item);
      const delTs = cloned.deletedAt && !isNaN(Date.parse(cloned.deletedAt))
        ? new Date(cloned.deletedAt).toISOString()
        : new Date().toISOString();
      if ((nowMs - Date.parse(delTs)) > maxTrashAgeMs) return null;
      delete cloned.deletedAt;
      const sanitizedTx = sanitizeTxRecord(cloned, idx);
      if (!sanitizedTx) return null;
      sanitizedTx.deletedAt = delTs;
      return sanitizedTx;
    })
    .filter(Boolean)
    .sort((a, b) => Date.parse(b.deletedAt) - Date.parse(a.deletedAt));

  try {
    reconcileLogs = JSON.parse(localStorage.getItem('vf_reconcile_logs')) || [];
  } catch (e) { reconcileLogs = []; }
  if (!Array.isArray(reconcileLogs)) reconcileLogs = [];
  reconcileLogs = reconcileLogs
    .filter(l => l && typeof l === 'object')
    .map((l, idx) => {
      const ts = l.timestamp && !isNaN(Date.parse(l.timestamp)) ? new Date(l.timestamp).toISOString() : new Date().toISOString();
      const sysBal = parseFloat(l.systemBalance) || 0;
      const actBal = parseFloat(l.actualBalance) || 0;
      const diffVal = l.diff !== undefined ? (parseFloat(l.diff) || 0) : (actBal - sysBal);
      const matchedAcc = accounts.find(a => a.id === l.accountId);
      return {
        id: l.id || ('reclog-' + Date.now() + '-' + idx),
        timestamp: ts,
        date: l.date ? String(l.date).slice(0, 10) : ts.slice(0, 10),
        accountId: l.accountId || '',
        accountName: String(l.accountName || matchedAcc?.name || 'Rekening').trim(),
        accountType: String(l.accountType || matchedAcc?.type || '-').trim(),
        systemBalance: sysBal,
        actualBalance: actBal,
        diff: diffVal,
        note: String(l.note || '').trim(),
        txId: l.txId || ''
      };
    })
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

  try {
    txEditLogs = JSON.parse(localStorage.getItem('vf_tx_edit_logs')) || [];
  } catch (e) { txEditLogs = []; }
  if (!Array.isArray(txEditLogs)) txEditLogs = [];
  txEditLogs = txEditLogs
    .filter(l => l && typeof l === 'object')
    .map((l, idx) => {
      const ts = l.timestamp && !isNaN(Date.parse(l.timestamp)) ? new Date(l.timestamp).toISOString() : new Date().toISOString();
      const changes = Array.isArray(l.changes)
        ? l.changes.map(c => String(c || '').trim()).filter(Boolean)
        : [];
      return {
        id: l.id || ('txlog-' + Date.now() + '-' + idx),
        timestamp: ts,
        txId: l.txId ? String(l.txId) : '',
        txDate: l.txDate ? String(l.txDate).slice(0, 10) : ts.slice(0, 10),
        txType: (l.txType === 'income' || l.txType === 'transfer' || l.txType === 'expense') ? l.txType : 'expense',
        txLabel: String(l.txLabel || 'Transaksi').trim(),
        source: l.source === 'bulk' ? 'bulk' : (l.source === 'conflict' ? 'conflict' : 'edit'),
        changes
      };
    })
    .filter(l => l.changes.length > 0)
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
    .slice(0, TX_EDIT_LOG_LIMIT);

  try {
    settingsLogs = JSON.parse(localStorage.getItem('vf_settings_logs')) || [];
  } catch (e) { settingsLogs = []; }
  if (!Array.isArray(settingsLogs)) settingsLogs = [];
  settingsLogs = settingsLogs
    .filter(l => l && typeof l === 'object')
    .map((l, idx) => {
      const ts = l.timestamp && !isNaN(Date.parse(l.timestamp)) ? new Date(l.timestamp).toISOString() : new Date().toISOString();
      const changes = Array.isArray(l.changes)
        ? l.changes.map(c => String(c || '').trim()).filter(Boolean)
        : [];
      const act = ['add', 'edit', 'delete', 'conflict'].includes(l.action) ? l.action : 'edit';
      return {
        id: l.id || ('setlog-' + Date.now() + '-' + idx),
        timestamp: ts,
        section: String(l.section || 'Pengaturan').trim(),
        action: act,
        label: String(l.label || '').trim(),
        changes
      };
    })
    .filter(l => l.changes.length > 0 || l.label)
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
    .slice(0, SETTINGS_LOG_LIMIT);

  try {
    const rawExcl = JSON.parse(localStorage.getItem('vf_exclusion_config') || 'null');
    exclusionConfig = typeof normalizeExclusionConfig === 'function'
      ? normalizeExclusionConfig(rawExcl)
      : (rawExcl && typeof rawExcl === 'object' ? rawExcl : {
          global: { enabled: true, txIds: [], categoryIds: [], subcategoryKeys: [] },
          analysisLocal: { enabled: false, txIds: [], categoryIds: [], subcategoryKeys: [] }
        });
  } catch (e) {
    exclusionConfig = {
      global: { enabled: true, txIds: [], categoryIds: [], subcategoryKeys: [] },
      analysisLocal: { enabled: false, txIds: [], categoryIds: [], subcategoryKeys: [] }
    };
  }
}

function purgeExpiredDeletedTransactions() {
  if (!Array.isArray(deletedTransactions)) {
    deletedTransactions = [];
    return 0;
  }
  const nowMs = Date.now();
  const maxAgeMs = TRASH_RETENTION_DAYS * 86400000;
  const prevLen = deletedTransactions.length;
  const removedIds = [];
  deletedTransactions = deletedTransactions.filter(item => {
    if (!item || !item.deletedAt) {
      if (item && item.id) removedIds.push(item.id);
      return false;
    }
    const ms = Date.parse(item.deletedAt);
    if (isNaN(ms)) return true;
    const keep = (nowMs - ms) <= maxAgeMs;
    if (!keep && item.id) removedIds.push(item.id);
    return keep;
  });
  if (removedIds.length > 0 && typeof cleanupExclusionsForDeletedTxIds === 'function') {
    cleanupExclusionsForDeletedTxIds(removedIds);
  }
  return prevLen - deletedTransactions.length;
}

sanitizeState();

// --- MODAL UTILITIES & POPUP SCROLL ISOLATION ---
let savedModalBodyPaddingRight = null;

function hasAnyVisibleModalOverlay() {
  if (typeof document === 'undefined') return false;
  const modalEls = document.querySelectorAll('[id$="-modal"]');
  for (let i = 0; i < modalEls.length; i++) {
    if (!modalEls[i].classList.contains('hidden')) return true;
  }
  const appLock = document.getElementById('app-lock-overlay');
  if (appLock && !appLock.classList.contains('hidden')) return true;
  const pageTour = document.getElementById('ft-page-tour-overlay');
  if (pageTour && !pageTour.classList.contains('hidden')) return true;
  return false;
}

function syncBackgroundScrollLock() {
  if (typeof document === 'undefined' || !document.documentElement || !document.body) return;
  const shouldLock = hasAnyVisibleModalOverlay();
  const root = document.documentElement;
  const isLocked = root.classList.contains('ft-modal-scroll-locked');

  if (shouldLock && !isLocked) {
    const sbw = typeof window !== 'undefined'
      ? Math.max(0, window.innerWidth - root.clientWidth)
      : 0;
    savedModalBodyPaddingRight = document.body.style.paddingRight || '';
    root.classList.add('ft-modal-scroll-locked');
    if (sbw > 0) {
      const computedPad = parseFloat(window.getComputedStyle(document.body).paddingRight) || 0;
      document.body.style.paddingRight = `${computedPad + sbw}px`;
    }
  } else if (!shouldLock && isLocked) {
    root.classList.remove('ft-modal-scroll-locked');
    if (savedModalBodyPaddingRight !== null) {
      document.body.style.paddingRight = savedModalBodyPaddingRight;
      savedModalBodyPaddingRight = null;
    } else {
      document.body.style.paddingRight = '';
    }
  }
}

function canElementScrollInWheelDirection(el, deltaX, deltaY) {
  if (!el || el === document.body || el === document.documentElement) return false;
  if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') return false;
  const style = window.getComputedStyle(el);

  if (Math.abs(deltaY) > 0) {
    const oy = style.overflowY;
    if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && el.scrollHeight > el.clientHeight + 1) {
      if (deltaY < 0 && el.scrollTop > 0) return true;
      if (deltaY > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true;
    }
  }
  if (Math.abs(deltaX) > 0) {
    const ox = style.overflowX;
    if ((ox === 'auto' || ox === 'scroll' || ox === 'overlay') && el.scrollWidth > el.clientWidth + 1) {
      if (deltaX < 0 && el.scrollLeft > 0) return true;
      if (deltaX > 0 && el.scrollLeft + el.clientWidth < el.scrollWidth - 1) return true;
    }
  }
  return false;
}

if (typeof document !== 'undefined') {
  // Isolasi total mouse-wheel agar scroll hanya berlaku untuk area pop-up yang terbuka, tidak membocor ke menu utama
  document.addEventListener('wheel', (e) => {
    if (!document.documentElement.classList.contains('ft-modal-scroll-locked')) return;
    let node = e.target;
    let activeOverlay = null;
    while (node && node !== document.body && node !== document.documentElement) {
      if (node.id && (node.id.endsWith('-modal') || node.id === 'app-lock-overlay' || node.id === 'ft-page-tour-overlay') && !node.classList.contains('hidden')) {
        activeOverlay = node;
        break;
      }
      node = node.parentElement;
    }
    if (!activeOverlay) {
      e.preventDefault();
      return;
    }
    let cur = e.target;
    while (cur && cur !== activeOverlay) {
      if (canElementScrollInWheelDirection(cur, e.deltaX || 0, e.deltaY || 0)) {
        return; // Izinkan scroll normal di dalam kontainer pop-up
      }
      cur = cur.parentElement;
    }
    // Jika berada di backdrop, header/footer pop-up, atau sudah mentok batas atas/bawah pop-up: tahan di pop-up
    e.preventDefault();
  }, { passive: false, capture: true });

  // Pantau perubahan visibilitas modal apa pun (termasuk app-dialog-modal, exit-confirm-modal, app-lock-overlay)
  const setupModalScrollObserver = () => {
    if (!document.body || typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver((mutations) => {
      for (let i = 0; i < mutations.length; i++) {
        const t = mutations[i].target;
        if (t && t.id && (t.id.endsWith('-modal') || t.id === 'app-lock-overlay' || t.id === 'ft-page-tour-overlay')) {
          syncBackgroundScrollLock();
          break;
        }
      }
    });
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ['class'],
      subtree: true
    });
    syncBackgroundScrollLock();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupModalScrollObserver);
  } else {
    setupModalScrollObserver();
  }
}

function openModal(id) { 
  closeMobileMenu();
	  const el = document.getElementById(id); 
  if (el) {
    el.classList.remove('hidden'); 
    syncBackgroundScrollLock();
    if (typeof syncSearchableSelectsInContainer === 'function') {
      syncSearchableSelectsInContainer(el);
    }
    history.pushState({ modalId: id }, '');
  }
}

function closeModal(id, options = {}) {
  closeInAppNumpad();
  if (id === 'export-preview-modal') {
    if (typeof pdfPreviewRenderSeq !== 'undefined') pdfPreviewRenderSeq++;
    if (typeof cleanupPendingExportPreviewUrl === 'function') cleanupPendingExportPreviewUrl();
    if (typeof pendingExportPreviewState !== 'undefined') pendingExportPreviewState = null;
  }
  const el = document.getElementById(id);
  if (el) {
    el.classList.add('hidden');
  }
  syncBackgroundScrollLock();
  if (!options?.skipHistoryBack && history.state && history.state.modalId === id) {
    suppressNextPopstate = true;
    history.back();
  }
  if (typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.getActiveTrayMode === 'function') {
    const tMode = DesktopBridge.getActiveTrayMode();
    if (tMode === 'quick-add' && id === 'transaction-modal') {
      setTimeout(() => DesktopBridge.closeCurrentWindow(), 80);
    } else if (tMode === 'update' && id === 'desktop-update-modal') {
      setTimeout(() => DesktopBridge.closeCurrentWindow(), 80);
    } else if (tMode === 'balances' && id === 'reconcile-account-modal' && typeof DesktopBridge.renderTrayBalancesPopup === 'function') {
      DesktopBridge.renderTrayBalancesPopup();
    } else if (tMode === 'bills' && (id === 'transaction-modal' || id === 'recurring-bill-modal') && typeof DesktopBridge.renderTrayBillsPopup === 'function') {
      DesktopBridge.renderTrayBillsPopup();
    }
  }
}

function closeAllOpenModals() {
  closeMobileMenu();
  if (typeof cleanupPendingExportPreviewUrl === 'function') {
    cleanupPendingExportPreviewUrl();
    if (typeof pendingExportPreviewState !== 'undefined') pendingExportPreviewState = null;
  }
  allModalIds.forEach(id => {
    const el = document.getElementById(id);
    if (el && !el.classList.contains('hidden')) {
      el.classList.add('hidden');
    }
  });
  syncBackgroundScrollLock();
}

// Tutup pop-up otomatis saat user mengklik area gelap (backdrop) di luar kartu pop-up
const BACKDROP_CLOSABLE_MODALS = new Set([
  ...allModalIds,
  'exit-confirm-modal',
  'app-dialog-modal'
]);

let lastModalBackdropPointerDown = null;

document.addEventListener('pointerdown', (e) => {
  const target = e.target;
  if (target && target.id && BACKDROP_CLOSABLE_MODALS.has(target.id)) {
    lastModalBackdropPointerDown = target;
  } else {
    lastModalBackdropPointerDown = null;
  }
}, true);

document.addEventListener('click', (e) => {
  const target = e.target;
  if (!target || !target.id || !BACKDROP_CLOSABLE_MODALS.has(target.id)) return;
  if (lastModalBackdropPointerDown !== target) return;
  lastModalBackdropPointerDown = null;

  if (target.id === 'export-preview-modal') {
    if (typeof closeExportPreviewModal === 'function') closeExportPreviewModal();
    else closeModal('export-preview-modal');
    return;
  }
  if (target.id === 'exit-confirm-modal') {
    if (typeof closeExitConfirmModal === 'function') closeExitConfirmModal();
    else target.classList.add('hidden');
    return;
  }
  if (target.id === 'app-dialog-modal') {
    const cancelBtn = document.getElementById('app-dialog-cancel');
    const okBtn = document.getElementById('app-dialog-ok');
    if (cancelBtn && !cancelBtn.classList.contains('hidden')) cancelBtn.click();
    else if (okBtn) okBtn.click();
    return;
  }
  closeModal(target.id);
});

function getTopmostOpenModalId() {
  const getModalZ = (el) => {
    if (!el) return 0;
    try {
      const compZ = typeof window.getComputedStyle === 'function' ? parseInt(window.getComputedStyle(el).zIndex, 10) : NaN;
      if (!isNaN(compZ)) return compZ;
    } catch (_) {}
    const cls = String(el.className || '');
    const match = cls.match(/\bz-\[(\d+)\]|\bz-(\d+)\b/);
    return match ? parseInt(match[1] || match[2], 10) : 50;
  };

  const openModalCandidates = allModalIds
    .map((id, idx) => {
      const el = document.getElementById(id);
      if (!el || el.classList.contains('hidden')) return null;
      return { id, idx, z: getModalZ(el) };
    })
    .filter(Boolean);

  if (openModalCandidates.length === 0) return null;
  openModalCandidates.sort((a, b) => (a.z - b.z) || (a.idx - b.idx));
  return openModalCandidates[openModalCandidates.length - 1].id;
}

window.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || (e.key !== 'Escape' && e.key !== 'Esc')) return;

  const appDialogEl = document.getElementById('app-dialog-modal');
  if (appDialogEl && !appDialogEl.classList.contains('hidden')) {
    e.preventDefault();
    const cancelBtn = document.getElementById('app-dialog-cancel');
    const okBtn = document.getElementById('app-dialog-ok');
    if (cancelBtn && !cancelBtn.classList.contains('hidden')) cancelBtn.click();
    else if (okBtn) okBtn.click();
    return;
  }

  const appLockOverlayEl = document.getElementById('app-lock-overlay');
  if (appLockOverlayEl && !appLockOverlayEl.classList.contains('hidden')) {
    e.preventDefault();
    const resetModalEl = document.getElementById('applock-reset-modal');
    if (resetModalEl && !resetModalEl.classList.contains('hidden')) {
      closeModal('applock-reset-modal');
    }
    return;
  }

  const exitConfirmEl = document.getElementById('exit-confirm-modal');
  if (exitConfirmEl && !exitConfirmEl.classList.contains('hidden')) {
    e.preventDefault();
    if (typeof closeExitConfirmModal === 'function') closeExitConfirmModal();
    else exitConfirmEl.classList.add('hidden');
    syncBackgroundScrollLock();
    return;
  }

  const numpadEl = document.getElementById('global-inapp-numpad');
  if (numpadEl && !numpadEl.classList.contains('hidden')) {
    e.preventDefault();
    if (typeof closeInAppNumpad === 'function') closeInAppNumpad(true);
    return;
  }

  const tourOverlayEl = document.getElementById('ft-page-tour-overlay');
  if (tourOverlayEl && !tourOverlayEl.classList.contains('hidden')) {
    e.preventDefault();
    if (typeof closePageTour === 'function') closePageTour();
    else tourOverlayEl.classList.add('hidden');
    syncBackgroundScrollLock();
    return;
  }

  const topModalId = getTopmostOpenModalId();
  if (topModalId) {
    e.preventDefault();
    closeModal(topModalId);
    if (typeof lucide !== 'undefined') lucide.createIcons();
    return;
  }

  const mobMenu = document.getElementById('mobile-menu');
  if (mobMenu && !mobMenu.classList.contains('hidden')) {
    e.preventDefault();
    closeMobileMenu();
  }
});

let isExitingApplication = false; // Pengaman agar popstate tidak mencegat saat tombol Ya Keluar ditekan

window.addEventListener('popstate', (e) => {
  if (isExitingApplication) return;

  if (suppressNextPopstate) {
    suppressNextPopstate = false;
    return;
  }

  // =========================================================================
  // PRIORITAS -1: DIALOG KONFIRMASI/ALERT & LAYAR KUNCI PIN (APPLOCK)
  // =========================================================================
  const appDialogEl = document.getElementById('app-dialog-modal');
  if (appDialogEl && !appDialogEl.classList.contains('hidden')) {
    const cancelBtn = document.getElementById('app-dialog-cancel');
    const okBtn = document.getElementById('app-dialog-ok');
    if (cancelBtn && !cancelBtn.classList.contains('hidden')) cancelBtn.click();
    else if (okBtn) okBtn.click();
    return;
  }

  const appLockOverlayEl = document.getElementById('app-lock-overlay');
  if (appLockOverlayEl && !appLockOverlayEl.classList.contains('hidden')) {
    const resetModalEl = document.getElementById('applock-reset-modal');
    if (resetModalEl && !resetModalEl.classList.contains('hidden')) {
      closeModal('applock-reset-modal', { skipHistoryBack: true });
    } else {
      history.pushState({ tab: currentActiveTab || 'dashboard' }, '', '#app');
    }
    return;
  }

  // =========================================================================
  // PRIORITAS 0: JIKA KEYPAD VIRTUAL TERBUKA, TUTUP KEYPAD TERLEBIH DAHULU
  // =========================================================================
  const numpadEl = document.getElementById('global-inapp-numpad');
  if (numpadEl && !numpadEl.classList.contains('hidden')) {
    closeInAppNumpad(false); // Tutup numpad tanpa memundurkan history ganda
    return; // Selesai, formulir di bawahnya tetap aman terbuka
  }

  // =========================================================================
  // PRIORITAS 1: JIKA ADA TUR / MODAL POP-UP TERBUKA, TUTUP YANG PALING ATAS!
  // =========================================================================
  const tourOverlayEl = document.getElementById('ft-page-tour-overlay');
  if (tourOverlayEl && !tourOverlayEl.classList.contains('hidden')) {
    if (typeof closePageTour === 'function') closePageTour({ skipHistoryBack: true });
    else tourOverlayEl.classList.add('hidden');
    syncBackgroundScrollLock();
    return;
  }

  const topModalId = getTopmostOpenModalId();
  if (topModalId) {
    closeModal(topModalId, { skipHistoryBack: true });
    if (typeof lucide !== 'undefined') lucide.createIcons();
    return;
  }

  // =========================================================================
  // PRIORITAS 2: JIKA MENU MOBILE TERBUKA (DAN TIDAK ADA MODAL)
  // =========================================================================
  const mobMenu = document.getElementById('mobile-menu');
  if (mobMenu && !mobMenu.classList.contains('hidden')) {
    closeMobileMenu();
    return;
  }

  // =========================================================================
  // PRIORITAS 3: JIKA POP-UP KONFIRMASI KELUAR SEDANG MUNCUL
  // =========================================================================
  const exitModalEl = document.getElementById('exit-confirm-modal');
  const isExitModalOpen = exitModalEl && !exitModalEl.classList.contains('hidden');
  if (isExitModalOpen) {
    closeExitConfirmModal();
    history.pushState({ tab: 'dashboard' }, '', '#app');
    return;
  }

  // =========================================================================
  // PRIORITAS 4: JIKA KEMBALI KE AKAR APLIKASI (DASHBOARD)
  // =========================================================================
  const isAtRoot = (!e.state || e.state.root || window.location.hash === '#root' || window.location.hash === '');
  if (isAtRoot) {
    history.pushState({ tab: 'dashboard' }, '', '#app');
    if (currentActiveTab !== 'dashboard') {
      switchTab('dashboard', true);
    }
    showExitConfirmModal();
    return;
  }

  // =========================================================================
  // PRIORITAS 5: NAVIGASI MUNDUR ANTAR TAB
  // =========================================================================
  if (e.state && e.state.tab) {
    switchTab(e.state.tab, true);
    return;
  }
});

// --- PRIVACY CONTROLS ---
function toggleAccountPrivacy(accId) {
  const acc = accounts.find(a => a.id === accId);
  if (acc) {
    acc.isHidden = !acc.isHidden;
    persistState(true);
    renderDashboard();
    renderSettings();
  }
}

function toggleAccountDashboardVisibility(accId) {
  const acc = accounts.find(a => a.id === accId);
  if (acc) {
    acc.showOnDashboard = !(acc.showOnDashboard ?? true);
    persistState(true);
    renderDashboard();
    renderSettings();
  }
}

function toggleNetWorthPrivacyFromSettings() {
  isNetWorthHidden = !isNetWorthHidden;
  persistState(true);
  renderDashboard();
  if (typeof renderAnalysisView === 'function') renderAnalysisView();
  renderSettings();
}

function toggleBillsPrivacyFromSettings() {
  isBillsHidden = !isBillsHidden;
  persistState(true);
  renderDashboard();
  if (typeof renderAnalysisView === 'function') renderAnalysisView();
  if (typeof renderRecurringBillsWidget === 'function') renderRecurringBillsWidget();
  renderSettings();
}

function toggleDashCardPrivacy(type) {
  if (dashPrivacy[type] !== undefined) {
    dashPrivacy[type] = !dashPrivacy[type];
    persistState(true);
    renderDashboard();
    renderTransactions();
    renderAnalysisView();
  }
}

function updateDefaultTxPreferences(changedField = '') {
  const accSel = document.getElementById('pref-default-account');
  const catSel = document.getElementById('pref-default-category');
  const incAccSel = document.getElementById('pref-default-income-account');
  const incCatSel = document.getElementById('pref-default-income-category');
  const trfFromSel = document.getElementById('pref-default-transfer-from');
  const trfToSel = document.getElementById('pref-default-transfer-to');

  if (accSel) txPreferences.defaultAccountId = accSel.value || '';
  if (catSel) txPreferences.defaultCategoryId = catSel.value || '';
  if (incAccSel) txPreferences.defaultIncomeAccountId = incAccSel.value || '';
  if (incCatSel) txPreferences.defaultIncomeCategoryId = incCatSel.value || '';
  if (trfFromSel) txPreferences.defaultTransferFromAccountId = trfFromSel.value || '';
  if (trfToSel) txPreferences.defaultTransferToAccountId = trfToSel.value || '';

  if (txPreferences.defaultTransferFromAccountId && txPreferences.defaultTransferFromAccountId === txPreferences.defaultTransferToAccountId) {
    if (changedField === 'transferFrom' && trfToSel) {
      txPreferences.defaultTransferToAccountId = '';
      trfToSel.value = '';
      if (typeof syncSearchableSelectDisplay === 'function') syncSearchableSelectDisplay('pref-default-transfer-to');
    } else if (trfFromSel) {
      txPreferences.defaultTransferFromAccountId = '';
      trfFromSel.value = '';
      if (typeof syncSearchableSelectDisplay === 'function') syncSearchableSelectDisplay('pref-default-transfer-from');
    }
    if (typeof showAppToast === 'function') {
      showAppToast('Rekening Transfer Disesuaikan', 'Rekening asal dan tujuan transfer default tidak boleh sama.', { tone: 'amber', duration: 2800, dedupeKey: 'tx-pref-transfer-same' });
    }
  }

  persistState(true);
}

// --- REPOSITORY PERSISTENCE ---
const lastPersistedJsonMap = new Map();
let pendingSnapshotWriteTimer = null;

const PERSISTED_STORAGE_KEYS = [
  'vf_idr_accounts',
  'vf_idr_categories',
  'vf_idr_transactions',
  'vf_idr_budgets',
  'vf_budget_history',
  'vf_backup_config',
  'vf_nw_hidden',
  'vf_bills_hidden',
  'vf_dash_privacy',
  'vf_tx_prefs',
  'vf_fs_backup_config',
  'vf_recurring_bills',
  'vf_custom_parameters',
  'vf_savings_goals',
  'vf_tx_templates',
  'vf_investment_assets',
  'vf_deleted_transactions',
  'vf_reconcile_logs',
  'vf_tx_edit_logs',
  'vf_settings_logs',
  'vf_exclusion_config',
  'vf_ui_prefs',
  'vf_backup_snapshots'
];

function syncPersistedJsonCacheFromStorage(keys = null) {
  const list = Array.isArray(keys) && keys.length > 0 ? keys : PERSISTED_STORAGE_KEYS;
  for (let i = 0; i < list.length; i++) {
    const key = list[i];
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) {
        lastPersistedJsonMap.delete(key);
      } else {
        lastPersistedJsonMap.set(key, raw);
      }
    } catch (_) {}
  }
}

function setLocalStorageIfChanged(key, value) {
  const nextJson = JSON.stringify(value);
  if (lastPersistedJsonMap.get(key) === nextJson) return false;
  localStorage.setItem(key, nextJson);
  lastPersistedJsonMap.set(key, nextJson);
  return true;
}

function flushPendingSnapshotWrite() {
  if (pendingSnapshotWriteTimer) {
    clearTimeout(pendingSnapshotWriteTimer);
    pendingSnapshotWriteTimer = null;
  }
  try {
    setLocalStorageIfChanged('vf_backup_snapshots', backupSnapshots);
  } catch (_) {}
}

function persistState(triggerAutoBackup = true) {
  let primaryChanged = false;
  const savePrimaryData = () => {
    const entries = [
      ['vf_idr_accounts', accounts],
      ['vf_idr_categories', categories],
      ['vf_idr_transactions', transactions],
      ['vf_idr_budgets', budgets],
      ['vf_budget_history', budgetHistory],
      ['vf_backup_config', backupConfig],
      ['vf_nw_hidden', isNetWorthHidden],
      ['vf_bills_hidden', isBillsHidden],
      ['vf_dash_privacy', dashPrivacy],
      ['vf_tx_prefs', txPreferences],
      ['vf_fs_backup_config', fsBackupConfig],
      ['vf_recurring_bills', recurringBills],
      ['vf_custom_parameters', customParameters],
      ['vf_savings_goals', savingsGoals],
      ['vf_tx_templates', txTemplates],
      ['vf_investment_assets', investmentAssets],
      ['vf_deleted_transactions', deletedTransactions],
      ['vf_reconcile_logs', reconcileLogs],
      ['vf_tx_edit_logs', txEditLogs],
      ['vf_settings_logs', settingsLogs],
      ['vf_exclusion_config', exclusionConfig],
      ['vf_ui_prefs', uiPrefs]
    ];
    for (let i = 0; i < entries.length; i++) {
      if (setLocalStorageIfChanged(entries[i][0], entries[i][1])) {
        primaryChanged = true;
      }
    }
  };

  try {
    savePrimaryData();
    // Defer heavy backupSnapshots flush slightly so UI updates immediately
    if (pendingSnapshotWriteTimer) clearTimeout(pendingSnapshotWriteTimer);
    pendingSnapshotWriteTimer = setTimeout(() => {
      pendingSnapshotWriteTimer = null;
      try {
        setLocalStorageIfChanged('vf_backup_snapshots', backupSnapshots);
      } catch (snapErr) {
        console.warn('localStorage penuh saat menyimpan snapshot:', snapErr);
        while (backupSnapshots.length > 0) {
          backupSnapshots.pop();
          try {
            localStorage.setItem('vf_backup_snapshots', JSON.stringify(backupSnapshots));
            lastPersistedJsonMap.set('vf_backup_snapshots', JSON.stringify(backupSnapshots));
            break;
          } catch (_) {}
        }
      }
    }, 120);
  } catch (err) {
    // Jika kuota localStorage penuh karena snapshot menumpuk, pangkas snapshot lama agar data utama tetap tersimpan
    console.warn('localStorage penuh, memangkas snapshot lama:', err);
    while (backupSnapshots.length > 0) {
      backupSnapshots.pop();
      try {
        savePrimaryData();
        setLocalStorageIfChanged('vf_backup_snapshots', backupSnapshots);
        break;
      } catch (retryErr) {
        if (backupSnapshots.length === 0) {
          try {
            localStorage.removeItem('vf_backup_snapshots');
            lastPersistedJsonMap.delete('vf_backup_snapshots');
            savePrimaryData();
          } catch (finalErr) {
            console.error('Gagal menyimpan ke localStorage:', finalErr);
          }
        }
      }
    }
  }

  if (primaryChanged && typeof window !== 'undefined') {
    window.__ftDataEpoch = (window.__ftDataEpoch || 0) + 1;
  }

  if (typeof NativeBridge !== 'undefined') {
    NativeBridge.scheduleWidgetSync(400);
  }
  if (primaryChanged && typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.scheduleNotifyDataChanged === 'function') {
    DesktopBridge.scheduleNotifyDataChanged(200);
  }

  if (triggerAutoBackup) {
    if (backupConfig.frequency === 'on_change') {
      scheduleAutoSnapshotOnChange();
    }
    scheduleFsAutoBackup();
    scheduleCloudAutoPush();
    if (typeof NativeBridge !== 'undefined') {
      NativeBridge.scheduleNotificationSync(1200);
    }
  }
}

let autoSnapshotDebounceTimer = null;
function scheduleAutoSnapshotOnChange(delayMs = 900) {
  if (autoSnapshotDebounceTimer) {
    clearTimeout(autoSnapshotDebounceTimer);
  }
  autoSnapshotDebounceTimer = setTimeout(() => {
    autoSnapshotDebounceTimer = null;
    if (backupConfig && backupConfig.frequency === 'on_change' && typeof createSnapshot === 'function') {
      createSnapshot('Otomatis (Perubahan Data)', false);
    }
  }, Math.max(150, delayMs));
}

function flushPendingAutoSnapshot() {
  if (!autoSnapshotDebounceTimer) return;
  clearTimeout(autoSnapshotDebounceTimer);
  autoSnapshotDebounceTimer = null;
  if (backupConfig && backupConfig.frequency === 'on_change' && typeof createSnapshot === 'function') {
    createSnapshot('Otomatis (Perubahan Data)', false);
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushPendingAutoSnapshot();
  });
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushPendingAutoSnapshot);
}

// --- CHART INSTANCES ---
let pieChartInstance = null;
let dashYearlyChartInstance = null;
let sourceTrendChartInstance = null;
let cashflowTrendChartInstance = null;
let trendsChartInstance = null;
let classTrendChartInstance = null;
let customParamTrendChartInstance = null;
let investmentHistoryChartInstance = null;

// ==================== LOG PERUBAHAN & KONFLIK PENGATURAN ====================
function recordSettingsLog(section, action, label, changes = []) {
  try {
    if (!Array.isArray(settingsLogs)) settingsLogs = [];
    const cleanChanges = (Array.isArray(changes) ? changes : [changes])
      .map(c => String(c || '').trim())
      .filter(Boolean);
    const cleanAction = ['add', 'edit', 'delete', 'conflict'].includes(action) ? action : 'edit';
    const entry = {
      id: 'setlog-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      timestamp: new Date().toISOString(),
      section: String(section || 'Pengaturan').trim(),
      action: cleanAction,
      label: String(label || '').trim(),
      changes: cleanChanges
    };
    if (!entry.label && entry.changes.length === 0) return null;
    settingsLogs.unshift(entry);
    if (settingsLogs.length > SETTINGS_LOG_LIMIT) {
      settingsLogs = settingsLogs.slice(0, SETTINGS_LOG_LIMIT);
    }
    try {
      if (typeof setLocalStorageIfChanged === 'function') {
        setLocalStorageIfChanged('vf_settings_logs', settingsLogs);
      } else {
        localStorage.setItem('vf_settings_logs', JSON.stringify(settingsLogs));
      }
    } catch (_) {}
    if (typeof updateSettingsLogBadge === 'function') updateSettingsLogBadge();
    return entry;
  } catch (_) {
    return null;
  }
}

function updateSettingsLogBadge() {
  const count = Array.isArray(settingsLogs) ? settingsLogs.length : 0;
  const btn = document.getElementById('btn-open-settings-log');
  if (btn) {
    btn.setAttribute('data-tooltip', count > 0 ? `Log Pengaturan (${count} catatan)` : 'Log Perubahan & Konflik Pengaturan');
  }
  const badge = document.getElementById('settings-log-badge-count');
  if (badge) {
    badge.textContent = count > 99 ? '99+' : String(count);
    badge.classList.toggle('hidden', count <= 0);
  }
}

function openSettingsLogModal() {
  renderSettingsLogModal();
  if (typeof openModal === 'function') openModal('settings-log-modal');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function renderSettingsLogModal() {
  const listEl = document.getElementById('settings-log-list');
  const summaryEl = document.getElementById('settings-log-summary-text');
  const clearBtn = document.getElementById('btn-settings-log-clear');
  if (!listEl) return;

  const items = Array.isArray(settingsLogs) ? settingsLogs : [];
  if (summaryEl) {
    summaryEl.textContent = items.length > 0
      ? `${items.length} riwayat perubahan & konflik pengaturan tercatat.`
      : 'Belum ada riwayat perubahan pengaturan.';
  }
  if (clearBtn) clearBtn.disabled = items.length === 0;

  if (items.length === 0) {
    listEl.innerHTML = `
      <div class="py-12 text-center space-y-2">
        <div class="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
          <i data-lucide="history" class="w-6 h-6"></i>
        </div>
        <p class="text-sm font-bold text-slate-600">Belum ada log pengaturan</p>
        <p class="text-xs text-slate-400">Setiap penambahan, edit, hapus, maupun resolusi konflik pengaturan akan tercatat di sini.</p>
      </div>
    `;
    if (typeof lucide !== 'undefined') lucide.createIcons();
    return;
  }

  const esc = typeof escapeHtml === 'function' ? escapeHtml : (s => String(s || ''));
  const actionMeta = {
    add: { text: 'Tambah', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    edit: { text: 'Ubah', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
    delete: { text: 'Hapus', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
    conflict: { text: 'Konflik', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' }
  };

  listEl.innerHTML = items.map(log => {
    const dtLabel = log.timestamp
      ? new Date(log.timestamp).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      : '-';
    const meta = actionMeta[log.action] || actionMeta.edit;
    const changesHtml = (Array.isArray(log.changes) ? log.changes : [])
      .map(ch => `<li class="text-[11px] text-slate-600 leading-snug">• ${esc(ch)}</li>`)
      .join('');
    return `
      <div class="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-1.5 flex-wrap min-w-0">
            <span class="px-1.5 py-0.5 rounded text-[10px] font-bold border ${meta.cls}">${meta.text}</span>
            <span class="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-white text-slate-600 border border-slate-200">${esc(log.section || 'Pengaturan')}</span>
            ${log.label ? `<span class="text-xs font-bold text-slate-800 truncate">${esc(log.label)}</span>` : ''}
          </div>
          <span class="text-[10px] font-medium text-slate-400 tabular-nums shrink-0">${esc(dtLabel)}</span>
        </div>
        ${changesHtml ? `<ul class="space-y-0.5 pt-1 border-t border-slate-200/70">${changesHtml}</ul>` : ''}
      </div>
    `;
  }).join('');

  if (typeof lucide !== 'undefined') lucide.createIcons();
}

async function clearAllSettingsLogs() {
  if (!Array.isArray(settingsLogs) || settingsLogs.length === 0) return;
  const total = settingsLogs.length;
  if (typeof showAppConfirm === 'function' && !(await showAppConfirm(`Hapus semua ${total} catatan log pengaturan? Konfigurasi aplikasi tidak akan berubah.`, 'Bersihkan Log Pengaturan'))) {
    return;
  }
  settingsLogs = [];
  persistState(true);
  updateSettingsLogBadge();
  renderSettingsLogModal();
  if (typeof showAppToast === 'function') {
    showAppToast('Log Pengaturan Dibersihkan', `${total} catatan perubahan pengaturan telah dihapus.`, { tone: 'slate', duration: 3500 });
  }
}
