// ==================== Financial Analysis, Emergency Fund, Habit Calendar & Weekly Burn Rate ====================

// ==================== TAB 3: FINANCIAL ANALYSIS ====================
const DEFAULT_ANALYSIS_FILTER_STATE = Object.freeze({
  searchQuery: '',
  type: 'all',
  accountId: '',
  categoryId: '',
  subcategory: '',
  expenseClass: ''
});

let analysisSettingsCollapsed = true;
let analysisFilterState = { ...DEFAULT_ANALYSIS_FILTER_STATE };
let analysisSearchDebounceTimer = null;

function hasActiveAnalysisFilters() {
  return Boolean(
    String(analysisFilterState.searchQuery || '').trim()
    || (analysisFilterState.type && analysisFilterState.type !== 'all')
    || analysisFilterState.accountId
    || analysisFilterState.categoryId
    || analysisFilterState.subcategory
    || analysisFilterState.expenseClass
  );
}

function getActiveAnalysisFilterCount() {
  let count = 0;
  if (String(analysisFilterState.searchQuery || '').trim()) count++;
  if (analysisFilterState.type && analysisFilterState.type !== 'all') count++;
  if (analysisFilterState.accountId) count++;
  if (analysisFilterState.categoryId) count++;
  if (analysisFilterState.subcategory) count++;
  if (analysisFilterState.expenseClass) count++;
  return count;
}

function syncAnalysisSettingsCollapseUI() {
  const body = document.getElementById('ana-settings-body');
  const btn = document.getElementById('ana-settings-toggle-btn');
  const chevron = document.getElementById('ana-settings-chevron');
  if (body) body.classList.toggle('hidden', analysisSettingsCollapsed);
  if (btn) btn.setAttribute('aria-expanded', String(!analysisSettingsCollapsed));
  if (chevron) chevron.classList.toggle('rotate-180', !analysisSettingsCollapsed);
}

function toggleAnalysisSettingsPanel(forceCollapsed = null) {
  analysisSettingsCollapsed = (typeof forceCollapsed === 'boolean')
    ? forceCollapsed
    : !analysisSettingsCollapsed;
  syncAnalysisSettingsCollapseUI();
  if (typeof lucide !== 'undefined' && typeof lucide.createIcons === 'function') {
    const container = document.getElementById('ana-excl-container');
    if (container) lucide.createIcons({ root: container });
  }
}

function updateAnalysisSettingsSummaryMeta() {
  const metaEl = document.getElementById('ana-settings-summary-meta');
  if (!metaEl) return;

  const parts = [];
  const fCount = getActiveAnalysisFilterCount();
  if (fCount > 0) parts.push(`${fCount} filter aktif`);

  if (typeof getExclusionRuleCounts === 'function') {
    const excl = getExclusionRuleCounts('local');
    if (excl && excl.enabled && excl.total > 0) {
      parts.push('Pengecualian aktif');
    }
  }

  if (parts.length > 0) {
    metaEl.textContent = `· ${parts.join(' · ')}`;
    metaEl.classList.remove('hidden');
  } else {
    metaEl.textContent = '';
    metaEl.classList.add('hidden');
  }
}

function populateAnalysisFilterOptions() {
  const typeVal = analysisFilterState.type || 'all';
  const accList = Array.isArray(accounts) ? accounts : [];
  const catList = Array.isArray(categories) ? categories : [];

  if (analysisFilterState.accountId && !accList.some(a => String(a.id) === String(analysisFilterState.accountId))) {
    analysisFilterState.accountId = '';
  }

  const accOptions = [{ value: '', label: 'Semua Sumber Dana' }]
    .concat(accList.map(a => ({ value: String(a.id), label: a.name || 'Rekening' })));

  const eligibleCats = typeVal === 'transfer'
    ? []
    : (typeVal === 'income' || typeVal === 'expense'
        ? catList.filter(c => c.type === typeVal)
        : catList);

  if (analysisFilterState.categoryId && !eligibleCats.some(c => String(c.id) === String(analysisFilterState.categoryId))) {
    analysisFilterState.categoryId = '';
    analysisFilterState.subcategory = '';
  }

  const isTransfer = typeVal === 'transfer';
  const catOptions = [{ value: '', label: isTransfer ? 'Tidak berlaku (Transfer)' : 'Semua Kategori' }]
    .concat(eligibleCats.map(c => {
      const typeSuffix = (typeVal === 'all' && c.type)
        ? ` (${c.type === 'income' ? 'Masuk' : 'Keluar'})`
        : '';
      return { value: String(c.id), label: `${c.name || 'Kategori'}${typeSuffix}` };
    }));

  const selectedCat = analysisFilterState.categoryId
    ? eligibleCats.find(c => String(c.id) === String(analysisFilterState.categoryId))
    : null;
  const subList = (selectedCat && Array.isArray(selectedCat.subcategories))
    ? selectedCat.subcategories.filter(Boolean)
    : [];

  if (analysisFilterState.subcategory && !subList.some(s => String(s).toLowerCase() === String(analysisFilterState.subcategory).toLowerCase())) {
    analysisFilterState.subcategory = '';
  }

  const canPickSub = Boolean(selectedCat && subList.length > 0 && !isTransfer);
  const subOptions = [{ value: '', label: 'Semua Subkategori' }]
    .concat(subList.map(s => ({ value: String(s), label: String(s) })));

  if (typeof searchableFilterData !== 'undefined' && searchableFilterData) {
    searchableFilterData['ana-filter-account'] = accOptions;
    searchableFilterData['ana-filter-category'] = catOptions;
    searchableFilterData['ana-filter-subcategory'] = subOptions;
  }

  const catLabel = document.getElementById('label-ana-filter-category');
  const catBtn = document.getElementById('btn-ana-filter-category');
  const catDd = document.getElementById('dropdown-ana-filter-category');
  if (catLabel) catLabel.disabled = isTransfer;
  if (catBtn) catBtn.disabled = isTransfer;
  if (isTransfer && catDd) catDd.classList.add('hidden');

  const subLabel = document.getElementById('label-ana-filter-subcategory');
  const subBtn = document.getElementById('btn-ana-filter-subcategory');
  const subDd = document.getElementById('dropdown-ana-filter-subcategory');
  if (subLabel) subLabel.disabled = !canPickSub;
  if (subBtn) subBtn.disabled = !canPickSub;
  if (!canPickSub && subDd) subDd.classList.add('hidden');

  syncAnalysisFilterInputsFromState();
}

function syncAnalysisFilterInputsFromState() {
  const searchEl = document.getElementById('ana-filter-search');
  const clearBtn = document.getElementById('ana-filter-search-clear');
  const typeEl = document.getElementById('ana-filter-type');
  const accEl = document.getElementById('ana-filter-account');
  const catEl = document.getElementById('ana-filter-category');
  const subEl = document.getElementById('ana-filter-subcategory');
  const clsEl = document.getElementById('ana-filter-class');

  if (searchEl && searchEl.value !== analysisFilterState.searchQuery) {
    searchEl.value = analysisFilterState.searchQuery || '';
  }
  if (clearBtn) {
    clearBtn.classList.toggle('hidden', !String(analysisFilterState.searchQuery || '').length);
  }
  if (typeEl) typeEl.value = analysisFilterState.type || 'all';
  if (accEl) accEl.value = analysisFilterState.accountId || '';
  if (catEl) catEl.value = analysisFilterState.categoryId || '';
  if (subEl) subEl.value = analysisFilterState.subcategory || '';
  if (clsEl) clsEl.value = analysisFilterState.expenseClass || '';

  if (typeof syncSearchableFilterDisplay === 'function') {
    ['ana-filter-type', 'ana-filter-account', 'ana-filter-category', 'ana-filter-subcategory', 'ana-filter-class'].forEach(k => {
      syncSearchableFilterDisplay(k);
    });
  }
}

function updateAnalysisSettingsPanelUI(unfilteredCount = null, filteredCount = null) {
  syncAnalysisSettingsCollapseUI();
  syncAnalysisFilterInputsFromState();
  updateAnalysisSettingsSummaryMeta();

  const isActive = hasActiveAnalysisFilters();
  const activeCount = getActiveAnalysisFilterCount();

  const resetBtn = document.getElementById('ana-filter-reset-btn');
  if (resetBtn) resetBtn.disabled = !isActive;

  const matchEl = document.getElementById('ana-filter-match-count');
  if (matchEl && unfilteredCount !== null && filteredCount !== null) {
    matchEl.textContent = isActive
      ? `Menampilkan ${filteredCount} dari ${unfilteredCount} transaksi pada periode ini`
      : `Menampilkan semua transaksi periode ini (${unfilteredCount})`;
  }

  const filterBanner = document.getElementById('ana-filter-active-banner');
  const filterBannerText = document.getElementById('ana-filter-active-banner-text');
  if (filterBanner) {
    if (isActive && unfilteredCount !== null && filteredCount !== null) {
      filterBanner.classList.remove('hidden');
      if (filterBannerText) {
        filterBannerText.textContent = `${activeCount} filter aktif · ${filteredCount} dari ${unfilteredCount} transaksi ditampilkan`;
      }
    } else if (!isActive) {
      filterBanner.classList.add('hidden');
    }
  }

  const liquidNote = document.getElementById('emg-fund-liquid-note');
  if (liquidNote) liquidNote.classList.toggle('hidden', !isActive);
}

function onAnalysisSearchInput(value) {
  analysisFilterState.searchQuery = String(value || '');
  const clearBtn = document.getElementById('ana-filter-search-clear');
  if (clearBtn) clearBtn.classList.toggle('hidden', !analysisFilterState.searchQuery.length);

  if (analysisSearchDebounceTimer) clearTimeout(analysisSearchDebounceTimer);
  analysisSearchDebounceTimer = setTimeout(() => {
    analysisSearchDebounceTimer = null;
    renderAnalysisView();
  }, 220);
}

function clearAnalysisSearchInput() {
  if (analysisSearchDebounceTimer) {
    clearTimeout(analysisSearchDebounceTimer);
    analysisSearchDebounceTimer = null;
  }
  analysisFilterState.searchQuery = '';
  syncAnalysisFilterInputsFromState();
  renderAnalysisView();
}

function onAnalysisFilterChange(field, value) {
  if (!(field in DEFAULT_ANALYSIS_FILTER_STATE)) return;
  analysisFilterState[field] = String(value || '');
  if (field === 'type') {
    if (analysisFilterState.type === 'transfer') {
      analysisFilterState.categoryId = '';
      analysisFilterState.subcategory = '';
    }
  } else if (field === 'categoryId') {
    analysisFilterState.subcategory = '';
  }
  populateAnalysisFilterOptions();
  syncAnalysisFilterInputsFromState();
  renderAnalysisView();
}

function resetAnalysisFilters() {
  if (analysisSearchDebounceTimer) {
    clearTimeout(analysisSearchDebounceTimer);
    analysisSearchDebounceTimer = null;
  }
  analysisFilterState = { ...DEFAULT_ANALYSIS_FILTER_STATE };
  populateAnalysisFilterOptions();
  syncAnalysisFilterInputsFromState();
  renderAnalysisView();
}

function resetAnalysisSettingsOnLeave() {
  if (analysisSearchDebounceTimer) {
    clearTimeout(analysisSearchDebounceTimer);
    analysisSearchDebounceTimer = null;
  }
  analysisFilterState = { ...DEFAULT_ANALYSIS_FILTER_STATE };
  analysisSettingsCollapsed = true;
  populateAnalysisFilterOptions();
  updateAnalysisSettingsPanelUI(0, 0);
}

function txMatchesAnalysisFilters(tx) {
  if (!tx) return false;
  if (!hasActiveAnalysisFilters()) return true;

  const { type, accountId, categoryId, subcategory, expenseClass } = analysisFilterState;
  const query = String(analysisFilterState.searchQuery || '').trim().toLowerCase();

  if (type && type !== 'all' && tx.type !== type) return false;

  if (accountId) {
    const matchFrom = String(tx.accountId || '') === String(accountId);
    const matchTo = tx.type === 'transfer' && String(tx.toAccountId || '') === String(accountId);
    if (!matchFrom && !matchTo) return false;
  }

  const rawEntries = typeof getTxCategoryEntries === 'function'
    ? getTxCategoryEntries(tx)
    : [{ categoryId: tx.categoryId, subcategory: tx.subcategory, amount: parseFloat(tx.amount) || 0 }];
  const entries = rawEntries.length > 0
    ? rawEntries
    : [{ categoryId: tx.categoryId, subcategory: tx.subcategory || '', amount: parseFloat(tx.amount) || 0 }];

  const targetSub = String(subcategory || '').trim().toLowerCase();

  if (categoryId || targetSub || expenseClass) {
    if (tx.type === 'transfer') {
      if (categoryId || targetSub) return false;
      if (expenseClass) {
        const fee = parseFloat(tx.adminFee) || 0;
        if (!(fee > 0 && expenseClass === 'dynamic')) return false;
      }
    } else {
      const matchedEntry = entries.some(en => {
        const effCat = typeof resolveEffectiveTxCategory === 'function'
          ? resolveEffectiveTxCategory(tx.type, en.categoryId)
          : null;
        const resolvedId = effCat ? effCat.id : en.categoryId;
        if (categoryId && String(resolvedId || '') !== String(categoryId) && String(en.categoryId || '') !== String(categoryId)) {
          return false;
        }
        if (targetSub) {
          const entrySub = String(en.subcategory || tx.subcategory || '').trim().toLowerCase();
          if (entrySub !== targetSub) return false;
        }
        if (expenseClass) {
          const effClass = effCat?.expenseClass || 'dynamic';
          if (effClass !== expenseClass) return false;
        }
        return true;
      });
      if (!matchedEntry) return false;
    }
  }

  if (query) {
    const accList = Array.isArray(accounts) ? accounts : [];
    const fromAccName = accList.find(a => String(a.id) === String(tx.accountId))?.name || '';
    const toAccName = tx.type === 'transfer'
      ? (accList.find(a => String(a.id) === String(tx.toAccountId))?.name || '')
      : '';
    const tagText = Array.isArray(tx.tags)
      ? tx.tags.join(' ')
      : String(tx.tags || '');
    const catParts = [];
    if (tx.type !== 'transfer') {
      entries.forEach(en => {
        const effCat = typeof resolveEffectiveTxCategory === 'function'
          ? resolveEffectiveTxCategory(tx.type, en.categoryId)
          : null;
        if (effCat?.name) catParts.push(effCat.name);
        if (en.subcategory) catParts.push(en.subcategory);
      });
    }
    const haystack = [
      tx.note || '',
      tx.description || '',
      tx.subcategory || '',
      fromAccName,
      toAccName,
      tagText,
      catParts.join(' ')
    ].join(' ').toLowerCase();

    if (!haystack.includes(query)) return false;
  }

  return true;
}

function getAnalysisFilteredTransactions(txList) {
  if (!Array.isArray(txList)) return [];
  if (!hasActiveAnalysisFilters()) return txList;
  return txList.filter(txMatchesAnalysisFilters);
}

function buildAnalysisDrillDownParams(baseParams = {}) {
  const params = { ...baseParams, fromAnalysis: true };
  if (hasActiveAnalysisFilters()) {
    const fCount = getActiveAnalysisFilterCount();
    const { type, accountId, categoryId, subcategory, expenseClass } = analysisFilterState;
    const query = String(analysisFilterState.searchQuery || '').trim();

    if (type && type !== 'all') params.type = type;
    if (accountId) params.accountId = accountId;
    if (categoryId) {
      params.categoryId = categoryId;
      const catObj = Array.isArray(categories)
        ? categories.find(c => String(c.id) === String(categoryId))
        : null;
      if (catObj && catObj.name) params.category = catObj.name;
    }
    if (subcategory) params.subcategory = subcategory;
    if (expenseClass) params.expenseClass = expenseClass;
    if (query) params.searchQuery = query;
    params.analysisFilterLabel = `Sesuai Pengaturan Analisa (${fCount} filter aktif)`;
  } else if (typeof getExclusionRuleCounts === 'function') {
    const excl = getExclusionRuleCounts('local');
    if (excl && excl.enabled && excl.total > 0) {
      params.analysisFilterLabel = 'Sesuai Pengecualian Analisa';
    }
  }
  return params;
}

function drillDownFromAnalysisTag(tagName) {
  let filterPrefix = '';
  if (analysisScope === 'month') {
    filterPrefix = document.getElementById('analysis-month-picker')?.value || dashboardSelectedMonth;
  } else {
    filterPrefix = document.getElementById('analysis-year-picker')?.value || String(curYear);
  }
  const useCycle = typeof isCustomPaydayCycleActive === 'function'
    ? isCustomPaydayCycleActive()
    : (typeof getCustomPaydayDate === 'function' && getCustomPaydayDate() > 1);
  const base = analysisScope === 'year'
    ? { tag: tagName, year: filterPrefix, useReportingCycle: useCycle }
    : { tag: tagName, month: filterPrefix, useReportingCycle: useCycle };
  if (typeof drillDownToTransactions === 'function') {
    drillDownToTransactions(buildAnalysisDrillDownParams(base));
  }
}

function setAnalysisScope(scope) {
  // Reset sorotan kalender dan status expand saat berganti antara mode Bulanan dan Tahunan
  activeHighlightedHabitItem = null;
  isHabitTrackerExpanded = false;

  analysisScope = scope;
  const btnM = document.getElementById('btn-ana-scope-month');
  const btnY = document.getElementById('btn-ana-scope-year');
  const wrapM = document.getElementById('ana-month-wrap');
  const wrapY = document.getElementById('ana-year-wrap');

  if (scope === 'month') {
    if (btnM) btnM.className = 'px-2.5 sm:px-3 py-1 text-xs font-bold rounded bg-emerald-600 text-white transition whitespace-nowrap';
    if (btnY) btnY.className = 'px-2.5 sm:px-3 py-1 text-xs font-bold rounded text-slate-600 hover:text-slate-900 transition whitespace-nowrap';
    if (wrapM) wrapM.classList.remove('hidden');
    if (wrapY) wrapY.classList.add('hidden');
  } else {
    if (btnY) btnY.className = 'px-2.5 sm:px-3 py-1 text-xs font-bold rounded bg-emerald-600 text-white transition whitespace-nowrap';
    if (btnM) btnM.className = 'px-2.5 sm:px-3 py-1 text-xs font-bold rounded text-slate-600 hover:text-slate-900 transition whitespace-nowrap';
    if (wrapY) wrapY.classList.remove('hidden');
    if (wrapM) wrapM.classList.add('hidden');
  }
  renderAnalysisView();
}

function getPreviousPeriodPrefixes(scope, filterPrefix) {
  if (scope === 'year') {
    const y = parseInt(filterPrefix, 10) || curYear;
    const prevY = y - 1;
    return {
      momPrefix: null,
      momLabel: 'N/A',
      yoyPrefix: String(prevY),
      yoyLabel: `Tahun ${prevY}`
    };
  }
  const parts = String(filterPrefix || '').split('-').map(Number);
  const y = parts[0] || curYear;
  const m = parts[1] || parseInt(curMonth, 10) || 1;
  const prevMonthDate = new Date(y, m - 2, 1);
  const momY = prevMonthDate.getFullYear();
  const momM = prevMonthDate.getMonth() + 1;
  const momPrefix = `${momY}-${String(momM).padStart(2, '0')}`;
  const momLabel = `${monthShortID[momM - 1]} ${momY}`;
  const yoyPrefix = `${y - 1}-${String(m).padStart(2, '0')}`;
  const yoyLabel = `${monthShortID[m - 1]} ${y - 1}`;
  return { momPrefix, momLabel, yoyPrefix, yoyLabel };
}

function computePeriodCashflowSummary(prefix) {
  if (!prefix) return null;
  const baseTxs = (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('analysis') : transactions).filter(t => t.date && (typeof isDateInReportingPeriod === 'function'
    ? isDateInReportingPeriod(t.date, prefix)
    : t.date.startsWith(prefix)));
  const txs = getAnalysisFilteredTransactions(baseTxs);
  let totalInflow = 0;
  let totalOutflow = 0;
  const expCatSums = {};
  const incCatSums = {};

  txs.forEach(t => {
    const amt = parseFloat(t.amount) || 0;
    const fee = parseFloat(t.adminFee) || 0;
    if (t.type === 'income') {
      totalInflow += amt;
      getTxCategoryEntries(t).forEach(en => {
        const cat = resolveEffectiveTxCategory('income', en.categoryId);
        const cid = cat ? cat.id : en.categoryId;
        incCatSums[cid] = (incCatSums[cid] || 0) + en.amount;
      });
    } else if (t.type === 'expense') {
      totalOutflow += amt;
      getTxCategoryEntries(t).forEach(en => {
        const cat = resolveEffectiveTxCategory('expense', en.categoryId);
        const cid = cat ? cat.id : en.categoryId;
        expCatSums[cid] = (expCatSums[cid] || 0) + en.amount;
      });
    } else if (t.type === 'transfer' && fee > 0) {
      const filterAccId = analysisFilterState.accountId;
      if (!filterAccId || String(t.accountId || '') === String(filterAccId)) {
        totalOutflow += fee;
      }
    }
  });

  const netCashFlow = totalInflow - totalOutflow;
  const savingRatio = totalInflow > 0 ? ((netCashFlow / totalInflow) * 100) : 0;
  return {
    prefix,
    txCount: txs.length,
    totalInflow,
    totalOutflow,
    netCashFlow,
    savingRatio,
    expCatSums,
    incCatSums
  };
}

function formatCompareBadgeHtml(tagLabel, curVal, prevSummary, prevVal, opts = {}) {
  const { isPctPoints = false, higherIsBetter = true, hidden = false } = opts;
  if (!prevSummary) {
    return `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-400 font-semibold">${escapeHtml(tagLabel)}: N/A</span>`;
  }
  if (prevSummary.txCount === 0) {
    return `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-400 font-medium">${escapeHtml(tagLabel)}: Belum ada data</span>`;
  }
  if (hidden) {
    return `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 font-semibold">${escapeHtml(tagLabel)}: •••</span>`;
  }

  const diff = curVal - prevVal;
  if (isPctPoints) {
    const sign = diff > 0 ? '+' : '';
    const isGood = diff >= 0;
    const tone = Math.abs(diff) < 0.05
      ? 'bg-slate-100 text-slate-600'
      : (isGood ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70' : 'bg-rose-50 text-rose-700 border border-rose-200/70');
    return `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded ${tone} font-bold">${escapeHtml(tagLabel)}: ${sign}${diff.toFixed(1)}% pts</span>`;
  }

  let pctText = '';
  if (Math.abs(prevVal) > 0) {
    const pct = (diff / Math.abs(prevVal)) * 100;
    pctText = `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
  } else if (curVal !== 0) {
    pctText = curVal > 0 ? '+100%' : '-100%';
  } else {
    pctText = '0%';
  }

  const isGood = higherIsBetter ? diff >= 0 : diff <= 0;
  const tone = Math.abs(diff) < 1
    ? 'bg-slate-100 text-slate-600'
    : (isGood ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70' : 'bg-rose-50 text-rose-700 border border-rose-200/70');
  const arrow = Math.abs(diff) < 1 ? '=' : (diff > 0 ? '↑' : '↓');
  return `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded ${tone} font-bold" data-tooltip="Selisih: ${diff >= 0 ? '+' : '-'}${formatCurrency(Math.abs(diff))}">${escapeHtml(tagLabel)}: ${arrow} ${pctText}</span>`;
}

function renderAnalysisView() {
  let filterPrefix = '';
  if (analysisScope === 'month') {
    filterPrefix = document.getElementById('analysis-month-picker')?.value || dashboardSelectedMonth;
  } else {
    filterPrefix = document.getElementById('analysis-year-picker')?.value || String(curYear);
  }

  const paydaySpec = typeof getCustomPaydaySpec === 'function' ? getCustomPaydaySpec() : null;
  const useCycle = paydaySpec ? paydaySpec.isCustom : (typeof getCustomPaydayDate === 'function' && getCustomPaydayDate() > 1);
  const anaCycleBadge = document.getElementById('ana-cycle-range-badge');
  if (anaCycleBadge) {
    if (useCycle && typeof getReportingPeriodRange === 'function' && typeof getReportingYearRange === 'function') {
      const rangeInfo = analysisScope === 'month'
        ? getReportingPeriodRange(filterPrefix, paydaySpec)
        : getReportingYearRange(filterPrefix, paydaySpec);
      anaCycleBadge.textContent = `Siklus ${rangeInfo.paydayLabel || ('Tgl ' + rangeInfo.paydayDay)}: ${rangeInfo.shortRangeLabel}`;
      anaCycleBadge.classList.remove('hidden');
    } else {
      anaCycleBadge.classList.add('hidden');
      anaCycleBadge.textContent = '';
    }
  }

  const _inPeriodFn = (t) => t.date && (typeof isDateInReportingPeriod === 'function'
    ? isDateInReportingPeriod(t.date, filterPrefix, paydaySpec)
    : t.date.startsWith(filterPrefix));
  const rawGlobalPeriodTxs = (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global') : transactions).filter(_inPeriodFn);
  const baseAnalysisPeriodTxs = (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('analysis') : transactions).filter(_inPeriodFn);
  populateAnalysisFilterOptions();
  const periodTxs = getAnalysisFilteredTransactions(baseAnalysisPeriodTxs);
  if (typeof updateAnalysisExclusionControlsUI === 'function') updateAnalysisExclusionControlsUI(rawGlobalPeriodTxs);
  if (typeof renderAnalysisExclusionImpactBanner === 'function') renderAnalysisExclusionImpactBanner(rawGlobalPeriodTxs, baseAnalysisPeriodTxs);
  updateAnalysisSettingsPanelUI(baseAnalysisPeriodTxs.length, periodTxs.length);

  let totalInflow = 0;
  let totalOutflow = 0;
  let fixedIncome = 0;
  let dynamicIncome = 0;
  let fixedExpense = 0;
  let periodicExpense = 0;
  let dynamicExpense = 0;

  periodTxs.forEach(t => {
    const amt = parseFloat(t.amount) || 0;
    if (t.type === 'income') {
      totalInflow += amt;
      const entries = getTxCategoryEntries(t);
      if (entries.length === 0) {
        dynamicIncome += amt;
      } else {
        let allocated = 0;
        entries.forEach(en => {
          const cat = resolveEffectiveTxCategory('income', en.categoryId);
          const cls = cat?.expenseClass || 'dynamic';
          if (cls === 'fixed') fixedIncome += en.amount;
          else dynamicIncome += en.amount;
          allocated += en.amount;
        });
        if (amt > allocated) dynamicIncome += (amt - allocated);
      }
    } else if (t.type === 'expense') {
      totalOutflow += amt;
      const entries = getTxCategoryEntries(t);
      if (entries.length === 0) {
        dynamicExpense += amt;
      } else {
        let allocated = 0;
        entries.forEach(en => {
          const cat = resolveEffectiveTxCategory('expense', en.categoryId);
          const cls = cat?.expenseClass || 'dynamic';
          if (cls === 'fixed') fixedExpense += en.amount;
          else if (cls === 'periodic') periodicExpense += en.amount;
          else dynamicExpense += en.amount;
          allocated += en.amount;
        });
        if (amt > allocated) dynamicExpense += (amt - allocated);
      }
    } else if (t.type === 'transfer') {
      const fee = parseFloat(t.adminFee) || 0;
      const filterAccId = analysisFilterState.accountId;
      if (fee > 0 && (!filterAccId || String(t.accountId || '') === String(filterAccId))) {
        totalOutflow += fee;
        dynamicExpense += fee;
      }
    }
  });

  const netCashFlow = totalInflow - totalOutflow;
  const savingRatio = totalInflow > 0 ? ((netCashFlow / totalInflow) * 100) : 0;
  const hideAnaIncome = isMaskActive(dashPrivacy.income);
  const hideAnaExpense = isMaskActive(dashPrivacy.expense);
  const hideBoth = isMaskActive(dashPrivacy.income || dashPrivacy.expense);

  const netEl = document.getElementById('ana-net-cashflow');
  if (netEl) {
    if (hideBoth) {
      netEl.textContent = 'Rp ••••••';
      netEl.className = 'text-2xl font-bold mt-2 text-slate-800';
    } else {
      netEl.textContent = (netCashFlow >= 0 ? '+' : '') + formatCurrency(netCashFlow);
      netEl.className = `text-2xl font-bold mt-2 ${netCashFlow >= 0 ? 'text-slate-900' : 'text-rose-600'}`;
    }
  }

  setText('ana-total-inflow', hideAnaIncome ? 'Rp ••••••' : `+${formatCurrency(totalInflow)}`);
  setText('ana-inflow-fixed-desc', hideAnaIncome ? 'Tetap: Rp •••••• | Dinamis: Rp ••••••' : `Tetap: ${formatCurrency(fixedIncome)} | Dinamis: ${formatCurrency(dynamicIncome)}`);
  setText('ana-total-outflow', hideAnaExpense ? 'Rp ••••••' : `-${formatCurrency(totalOutflow)}`);

  const savingRatioEl = document.getElementById('ana-saving-ratio');
  const badgeEl = document.getElementById('ana-saving-badge');
  const descEl = document.getElementById('ana-saving-desc');

  if (savingRatioEl) {
    savingRatioEl.textContent = hideBoth ? '••%' : `${savingRatio.toFixed(1)}%`;
  }
  if (badgeEl && descEl) {
    if (savingRatio >= 30) {
      badgeEl.textContent = 'Sangat Sehat';
      badgeEl.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800';
      descEl.textContent = 'Alokasi tabungan optimal (>30%).';
    } else if (savingRatio >= 20) {
      badgeEl.textContent = 'Sehat';
      badgeEl.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800';
      descEl.textContent = 'Memenuhi standar 50/30/20.';
    } else if (savingRatio >= 10) {
      badgeEl.textContent = 'Cukup';
      badgeEl.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800';
      descEl.textContent = 'Masih surplus, bisa ditingkatkan.';
    } else if (savingRatio >= 0) {
      badgeEl.textContent = 'Waspada (<10%)';
      badgeEl.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-100 text-orange-800';
      descEl.textContent = 'Tabungan tipis untuk dana darurat.';
    } else {
      badgeEl.textContent = 'Defisit';
      badgeEl.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800';
      descEl.textContent = 'Pengeluaran melebihi pemasukan!';
    }
  }

  // Perbandingan Periode (MoM & YoY)
  const cmpPrefixes = getPreviousPeriodPrefixes(analysisScope, filterPrefix);
  const momSummary = cmpPrefixes.momPrefix ? computePeriodCashflowSummary(cmpPrefixes.momPrefix) : null;
  const yoySummary = cmpPrefixes.yoyPrefix ? computePeriodCashflowSummary(cmpPrefixes.yoyPrefix) : null;

  const setCompareHtml = (id, html) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  };
  setCompareHtml('ana-saving-compare', [
    analysisScope === 'month' ? formatCompareBadgeHtml('MoM', savingRatio, momSummary, momSummary?.savingRatio || 0, { isPctPoints: true, higherIsBetter: true, hidden: hideBoth }) : '',
    formatCompareBadgeHtml('YoY', savingRatio, yoySummary, yoySummary?.savingRatio || 0, { isPctPoints: true, higherIsBetter: true, hidden: hideBoth })
  ].filter(Boolean).join(''));
  setCompareHtml('ana-net-compare', [
    analysisScope === 'month' ? formatCompareBadgeHtml('MoM', netCashFlow, momSummary, momSummary?.netCashFlow || 0, { higherIsBetter: true, hidden: hideBoth }) : '',
    formatCompareBadgeHtml('YoY', netCashFlow, yoySummary, yoySummary?.netCashFlow || 0, { higherIsBetter: true, hidden: hideBoth })
  ].filter(Boolean).join(''));
  setCompareHtml('ana-inflow-compare', [
    analysisScope === 'month' ? formatCompareBadgeHtml('MoM', totalInflow, momSummary, momSummary?.totalInflow || 0, { higherIsBetter: true, hidden: hideAnaIncome }) : '',
    formatCompareBadgeHtml('YoY', totalInflow, yoySummary, yoySummary?.totalInflow || 0, { higherIsBetter: true, hidden: hideAnaIncome })
  ].filter(Boolean).join(''));
  setCompareHtml('ana-outflow-compare', [
    analysisScope === 'month' ? formatCompareBadgeHtml('MoM', totalOutflow, momSummary, momSummary?.totalOutflow || 0, { higherIsBetter: false, hidden: hideAnaExpense }) : '',
    formatCompareBadgeHtml('YoY', totalOutflow, yoySummary, yoySummary?.totalOutflow || 0, { higherIsBetter: false, hidden: hideAnaExpense })
  ].filter(Boolean).join(''));

  const fixedPct = totalOutflow > 0 ? ((fixedExpense / totalOutflow) * 100).toFixed(1) : 0;
  const periodicPct = totalOutflow > 0 ? ((periodicExpense / totalOutflow) * 100).toFixed(1) : 0;
  const dynamicPct = totalOutflow > 0 ? ((dynamicExpense / totalOutflow) * 100).toFixed(1) : 0;

  setText('ana-fixed-exp', hideAnaExpense ? 'Rp ••••••' : formatCurrency(fixedExpense));
  setText('ana-fixed-pct', `${fixedPct}% dari pengeluaran`);
  setText('ana-periodic-exp', hideAnaExpense ? 'Rp ••••••' : formatCurrency(periodicExpense));
  setText('ana-periodic-pct', `${periodicPct}% dari pengeluaran`);
  setText('ana-dynamic-exp', hideAnaExpense ? 'Rp ••••••' : formatCurrency(dynamicExpense));
  setText('ana-dynamic-pct', `${dynamicPct}% dari pengeluaran`);

  const setWidth = (id, pct) => { const el = document.getElementById(id); if (el) el.style.width = `${pct}%`; };
  setWidth('bar-fixed', fixedPct);
  setWidth('bar-periodic', periodicPct);
  setWidth('bar-dynamic', dynamicPct);

  const expenseTxs = periodTxs.filter(t => t.type === 'expense');
  const rankedList = [...expenseTxs].sort((a, b) => parseFloat(b.amount) - parseFloat(a.amount)).slice(0, 5);
  const rankContainer = document.getElementById('analysis-ranking-list');
  
  if (rankContainer) {
    if (rankedList.length === 0) {
      rankContainer.innerHTML = `<div class="text-xs text-slate-400 py-6 text-center">Belum ada pengeluaran pada periode ini.</div>`;
    } else {
      rankContainer.innerHTML = rankedList.map((tx, idx) => {
        const isSplit = Array.isArray(tx.splits) && tx.splits.length >= 2;
        const cat = isSplit
          ? `Split (${tx.splits.length} Kategori)`
          : (resolveEffectiveTxCategory('expense', tx.categoryId)?.name || 'Kategori');
        const pct = totalOutflow > 0 ? ((parseFloat(tx.amount) / totalOutflow) * 100).toFixed(1) : 0;
        return `
          <div class="flex items-center justify-between p-2.5 rounded-xl border border-slate-100 bg-slate-50/50">
            <div class="flex items-center gap-3">
              <span class="w-6 h-6 rounded-full bg-amber-100 text-amber-800 text-xs font-bold flex items-center justify-center">#${idx + 1}</span>
              <div>
                <div class="text-sm font-bold text-slate-800">${escapeHtml(tx.note) || escapeHtml(cat)}</div>
                <div class="text-xs text-slate-400">${escapeHtml(tx.date)} • ${escapeHtml(cat)}</div>
              </div>
            </div>
            <div class="text-right">
              <div class="text-sm font-bold text-rose-600">${hideAnaExpense ? 'Rp ••••••' : formatCurrency(tx.amount)}</div>
              <div class="text-[10px] text-slate-400 font-semibold">${pct}% total belanja</div>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  const categoryTotalsAll = {};
  const categoryCountsAll = {};
  (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('analysis') : transactions).forEach(t => {
    if (t.type !== 'expense') return;
    getTxCategoryEntries(t).forEach(en => {
      const cat = resolveEffectiveTxCategory('expense', en.categoryId);
      const cid = cat ? cat.id : en.categoryId;
      categoryTotalsAll[cid] = (categoryTotalsAll[cid] || 0) + en.amount;
      categoryCountsAll[cid] = (categoryCountsAll[cid] || 0) + 1;
    });
  });
  const categoryAverages = {};
  Object.keys(categoryTotalsAll).forEach(cid => {
    categoryAverages[cid] = categoryCountsAll[cid] > 0 ? (categoryTotalsAll[cid] / categoryCountsAll[cid]) : 0;
  });

  const abnormalEntries = [];
  expenseTxs.forEach(tx => {
    let bestMatch = null;
    getTxCategoryEntries(tx).forEach(en => {
      const cat = resolveEffectiveTxCategory('expense', en.categoryId);
      const cid = cat ? cat.id : en.categoryId;
      const avg = categoryAverages[cid] || 0;
      if (avg > 0 && en.amount > (2.5 * avg) && en.amount >= 150000) {
        const ratio = en.amount / avg;
        if (!bestMatch || ratio > bestMatch.ratio) {
          bestMatch = {
            tx,
            catName: cat?.name || 'Kategori',
            amount: en.amount,
            avg,
            ratio
          };
        }
      }
    });
    if (bestMatch) abnormalEntries.push(bestMatch);
  });

  const abnormalContainer = document.getElementById('analysis-abnormal-list');
  if (abnormalContainer) {
    if (abnormalEntries.length === 0) {
      abnormalContainer.innerHTML = `<div class="text-xs text-slate-400 py-6 text-center">Pengeluaran teratur. Tidak ada anomali lonjakan ekstrem.</div>`;
    } else {
      abnormalContainer.innerHTML = abnormalEntries.map(({ tx, catName, amount, avg, ratio }) => `
        <div class="p-2.5 rounded-xl border border-rose-100 bg-rose-50/50 flex items-center justify-between">
          <div>
            <div class="text-xs font-bold text-rose-900">${escapeHtml(tx.note) || escapeHtml(catName)} (${escapeHtml(tx.date)})</div>
            <div class="text-[11px] text-rose-700 font-medium">Melompat <strong>${ratio.toFixed(1)}x lebih besar</strong> dari rata-rata ${escapeHtml(catName)} (${hideAnaExpense ? 'Rp ••••••' : formatCurrency(avg)})</div>
          </div>
          <div class="text-right">
            <span class="text-xs font-bold text-rose-800">${hideAnaExpense ? 'Rp ••••••' : formatCurrency(amount)}</span>
          </div>
        </div>
      `).join('');
    }
  }
	  
	  // ==================== KALKULATOR DANA DARURAT (IDE #5 — STRICTLY LIKUID) ====================
  const liquidAccIds = new Set(
    accounts.filter(a => ['Bank', 'E-Wallet', 'Cash'].includes(a.type)).map(a => a.id)
  );
  let totalLiquidAssets = 0;
  accounts.forEach(a => {
    if (liquidAccIds.has(a.id)) {
      totalLiquidAssets += (parseFloat(a.initialBalance) || 0);
    }
  });
  // Hitung mutasi hanya pada rekening likuid (tidak menyertakan Kartu Kredit maupun investmentAssets non-likuid)
  (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('analysis') : transactions).forEach(tx => {
    const amt = parseFloat(tx.amount) || 0;
    const fee = parseFloat(tx.adminFee) || 0;
    if (tx.type === 'income' && liquidAccIds.has(tx.accountId)) {
      totalLiquidAssets += amt;
    } else if (tx.type === 'expense' && liquidAccIds.has(tx.accountId)) {
      totalLiquidAssets -= amt;
    } else if (tx.type === 'transfer') {
      if (liquidAccIds.has(tx.accountId)) totalLiquidAssets -= (amt + fee);
      if (liquidAccIds.has(tx.toAccountId)) totalLiquidAssets += amt;
    }
  });

  // Biaya hidup wajib per bulan = Pengeluaran Tetap + Pengeluaran Berkala (dibagi bulan berjalan jika mode tahunan)
  const emergencyDivisor = analysisScope === 'year'
    ? Math.max(1, typeof getElapsedReportingPeriodsCount === 'function'
        ? getElapsedReportingPeriodsCount(parseInt(filterPrefix) || curYear)
        : getElapsedMonthsCount(parseInt(filterPrefix) || curYear))
    : 1;
  const rawMandatoryBase = (fixedExpense + periodicExpense) || totalOutflow;
  const hasMandatoryCost = rawMandatoryBase > 0;
  const mandatoryMonthlyCost = hasMandatoryCost ? (rawMandatoryBase / emergencyDivisor) : 0;
  const survivalMonthsNum = hasMandatoryCost ? Math.max(0, (totalLiquidAssets / mandatoryMonthlyCost)) : 0;
  const survivalMonths = survivalMonthsNum.toFixed(1);

  const maskLiquidNw = typeof isMaskActive === 'function' ? isMaskActive(isNetWorthHidden) : Boolean(isNetWorthHidden);
  setText('emg-fund-liquid', maskLiquidNw ? 'Rp ••••••' : formatCurrency(totalLiquidAssets));
  setText('emg-fund-cost', hideAnaExpense ? 'Rp ••••••' : formatCurrency(mandatoryMonthlyCost));
  setText('emg-fund-months', hasMandatoryCost ? `${survivalMonths} Bulan` : '0.0 Bulan');

  const emgBadge = document.getElementById('emg-fund-badge');
  const emgEval = document.getElementById('emg-fund-eval');
  const emgProgress = document.getElementById('emg-fund-progress');

  if (emgBadge && emgEval && emgProgress) {
    const pct = hasMandatoryCost ? Math.min(100, Math.round((survivalMonthsNum / 6) * 100)) : 0;
    emgProgress.style.width = `${pct}%`;

    if (!hasMandatoryCost) {
      emgBadge.textContent = 'Belum Ada Pengeluaran';
      emgBadge.className = 'px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200';
      emgEval.textContent = 'Catat pengeluaran tetap/berkala pada periode ini untuk menghitung rasio ketahanan dana darurat.';
    } else if (survivalMonthsNum >= 6) {
      emgBadge.textContent = 'Sangat Kuat (Ideal)';
      emgBadge.className = 'px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300';
      emgEval.textContent = 'Dana darurat sangat kokoh (> 6 bulan biaya hidup).';
    } else if (survivalMonthsNum >= 3) {
      emgBadge.textContent = 'Sehat & Cukup';
      emgBadge.className = 'px-3 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800 border border-blue-300';
      emgEval.textContent = 'Memenuhi standar keamanan darurat (3–6 bulan).';
    } else if (survivalMonthsNum >= 1) {
      emgBadge.textContent = 'Perlu Waspada';
      emgBadge.className = 'px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300';
      emgEval.textContent = 'Hanya cukup bertahan 1–2 bulan. Tingkatkan tabungan.';
    } else {
      emgBadge.textContent = 'Kritis (< 1 Bulan)';
      emgBadge.className = 'px-3 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-300';
      emgEval.textContent = 'Rentan terhadap guncangan finansial mendadak.';
    }
  }

  // ==================== B2: CATATAN KEWAJIBAN TAGIHAN REMINDER BULAN BERJALAN ====================
  const billsNoteEl = document.getElementById('ana-upcoming-bills-note');
  if (billsNoteEl) {
    const billSummary = (analysisScope === 'month' && typeof getCurrentMonthBillObligationSummary === 'function')
      ? getCurrentMonthBillObligationSummary(filterPrefix)
      : null;
    if (billSummary && billSummary.count > 0) {
      const hideAnaBills = isMaskActive(typeof isBillsHidden !== 'undefined' ? isBillsHidden : false);
      billsNoteEl.classList.remove('hidden');
      billsNoteEl.innerHTML = `
        <div class="flex items-center gap-2 min-w-0">
          <i data-lucide="calendar-clock" class="w-4 h-4 text-amber-600 shrink-0"></i>
          <span>Terdapat <strong>${billSummary.count} tagihan reminder</strong> ${billSummary.overdueCount > 0 ? `(termasuk <strong>${billSummary.overdueCount} lewat jatuh tempo</strong>) ` : ''}jatuh tempo periode ini dengan total kewajiban <strong>${hideAnaBills ? 'Rp ••••••' : formatCurrency(billSummary.totalDue)}</strong>.</span>
        </div>
        <button type="button" onclick="openReminderCalendarShortcut()" class="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] inline-flex items-center gap-1 transition shrink-0">
          <i data-lucide="calendar-days" class="w-3.5 h-3.5"></i> Lihat Kalender Tagihan
        </button>
      `;
    } else {
      billsNoteEl.classList.add('hidden');
      billsNoteEl.innerHTML = '';
    }
  }

  // ==================== RENDER KALENDER DOT & HABIT TRACKER ====================
  renderAnalysisCalendarDots(filterPrefix, periodTxs);
  renderAnalysisHabitTracker(periodTxs);

  renderAnalysisSummaryBreakdown(filterPrefix, periodTxs, momSummary);
  renderAnalysisTagSummary(filterPrefix, periodTxs);
  if (typeof renderSubscriptionTrackerCard === 'function') renderSubscriptionTrackerCard();
  lucide.createIcons();
}

function renderAnalysisTagSummary(filterPrefix, periodTxs) {
  const sectionEl = document.getElementById('ana-tags-section');
  const listEl = document.getElementById('ana-tags-summary');
  const badgeEl = document.getElementById('ana-tags-count-badge');
  if (!sectionEl || !listEl) return;

  const tagMap = new Map();
  periodTxs.forEach(tx => {
    const tags = normalizeTxTags(tx.tags);
    if (tags.length === 0) return;
    const amt = parseFloat(tx.amount) || 0;
    const fee = parseFloat(tx.adminFee) || 0;
    tags.forEach(tag => {
      const key = tag.toLowerCase();
      if (!tagMap.has(key)) {
        tagMap.set(key, { name: tag, count: 0, totalIn: 0, totalOut: 0 });
      }
      const entry = tagMap.get(key);
      entry.count++;
      if (tx.type === 'income') entry.totalIn += amt;
      else if (tx.type === 'expense') entry.totalOut += amt;
      else if (tx.type === 'transfer' && fee > 0) entry.totalOut += fee;
    });
  });

  const sortedTags = Array.from(tagMap.values()).sort((a, b) => (b.totalOut + b.totalIn) - (a.totalOut + a.totalIn) || b.count - a.count);
  if (badgeEl) badgeEl.textContent = `${sortedTags.length} Tag`;

  if (sortedTags.length === 0) {
    sectionEl.classList.add('hidden');
    listEl.innerHTML = '';
    return;
  }

  sectionEl.classList.remove('hidden');
  listEl.innerHTML = sortedTags.map(t => {
    const safeTagAttr = JSON.stringify(String(t.name || '')).replace(/"/g, '&quot;');
    return `
      <div onclick="drillDownFromAnalysisTag(${safeTagAttr})" class="p-3.5 rounded-xl border border-indigo-100 bg-indigo-50/40 hover:bg-indigo-50 cursor-pointer transition space-y-2">
        <div class="flex items-center justify-between gap-2 min-w-0">
          <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-600 text-white text-xs font-bold min-w-0 max-w-[72%] truncate whitespace-nowrap">#${escapeHtml(t.name)}</span>
          <span class="text-[11px] font-semibold text-indigo-800 whitespace-nowrap shrink-0">${t.count}x Trx</span>
        </div>
        <div class="flex items-center justify-between text-xs pt-1 border-t border-indigo-100/80">
          <div>
            <span class="text-[10px] text-slate-400 block">Keluar</span>
            <strong class="text-rose-600">${formatMoneyDisplay(t.totalOut, dashPrivacy.expense)}</strong>
          </div>
          <div class="text-right">
            <span class="text-[10px] text-slate-400 block">Masuk</span>
            <strong class="text-emerald-700">${formatMoneyDisplay(t.totalIn, dashPrivacy.income)}</strong>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function drillDownToAnalysisMonth(year, monthNum) {
  setAnalysisScope('month');
  const mStr = `${year}-${String(monthNum).padStart(2, '0')}`;
  setVal('analysis-month-picker', mStr);
  renderAnalysisView();
  const card = document.getElementById('ana-breakdown-container');
  if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function toggleAnalysisCategoryExpand(catId) {
  activeExpandedAnalysisCatId = (activeExpandedAnalysisCatId === catId) ? null : catId;

  let filterPrefix = '';
  if (analysisScope === 'month') {
    filterPrefix = document.getElementById('analysis-month-picker')?.value || dashboardSelectedMonth;
  } else {
    filterPrefix = document.getElementById('analysis-year-picker')?.value || String(curYear);
  }

  const basePeriodTxs = (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('analysis') : transactions).filter(t => t.date && (typeof isDateInReportingPeriod === 'function'
    ? isDateInReportingPeriod(t.date, filterPrefix)
    : t.date.startsWith(filterPrefix)));
  const periodTxs = getAnalysisFilteredTransactions(basePeriodTxs);
  const cmpPrefixes = getPreviousPeriodPrefixes(analysisScope, filterPrefix);
  const momSummary = (analysisScope === 'month' && cmpPrefixes.momPrefix)
    ? computePeriodCashflowSummary(cmpPrefixes.momPrefix)
    : null;
  renderAnalysisSummaryBreakdown(filterPrefix, periodTxs, momSummary);
  lucide.createIcons();
}

function sortMonthlyAnalysisCategories(by) {
  if (monthlyCatSort.by === by) {
    monthlyCatSort.dir = monthlyCatSort.dir === 'asc' ? 'desc' : 'asc';
  } else {
    monthlyCatSort.by = by;
    monthlyCatSort.dir = 'desc';
  }
  renderAnalysisView();
}

function sortYearlyAnalysisCategories(by) {
  if (yearlyCatSort.by === by) {
    yearlyCatSort.dir = yearlyCatSort.dir === 'asc' ? 'desc' : 'asc';
  } else {
    yearlyCatSort.by = by;
    yearlyCatSort.dir = 'desc';
  }
  renderAnalysisView();
}

function renderAnalysisSummaryBreakdown(filterPrefix, periodTxs, momSummary = null) {
  const container = document.getElementById('ana-breakdown-content');
  const titleEl = document.getElementById('ana-breakdown-title');
  const subEl = document.getElementById('ana-breakdown-subtitle');
  const badgeEl = document.getElementById('ana-breakdown-badge');
  if (!container) return;

  if (analysisScope === 'month') {
    if (!momSummary) {
      const cmpPrefixes = getPreviousPeriodPrefixes(analysisScope, filterPrefix);
      if (cmpPrefixes.momPrefix) {
        momSummary = computePeriodCashflowSummary(cmpPrefixes.momPrefix);
      }
    }
    const parts = filterPrefix.split('-').map(Number);
    const selYear = parts[0] || curYear;
    const selMonth = parts[1] || parseInt(curMonth);
    const periodRange = typeof getReportingPeriodRange === 'function' ? getReportingPeriodRange(filterPrefix) : null;
    const monthLabel = periodRange && periodRange.isCustomCycle
      ? `${monthNamesID[selMonth - 1]} ${selYear} (${periodRange.shortRangeLabel})`
      : `${monthNamesID[selMonth - 1]} ${selYear}`;

    if (titleEl) titleEl.innerHTML = `<i data-lucide="pie-chart" class="w-4 h-4 text-emerald-600 inline mr-1"></i> Rincian Kategori & Subkategori (${monthLabel})`;
    if (subEl) subEl.textContent = 'Klik baris kategori untuk melihat subkategori. Biaya admin transfer & transaksi split dihitung akurat.';
    if (badgeEl) badgeEl.textContent = 'Mode Bulanan';

    const expCatSums = {};
    const incCatSums = {};
    const expSubSums = {};
    const incSubSums = {};

    // Variabel penghitung frekuensi transaksi
    const expCatCounts = {};
    const incCatCounts = {};
    const expSubCounts = {};
    const incSubCounts = {};

    let totalExp = 0, totalInc = 0;
    let totalTransferAdminFee = 0;

    periodTxs.forEach(t => {
      const amt = parseFloat(t.amount) || 0;
      const fee = parseFloat(t.adminFee) || 0;

      if (t.type === 'transfer') {
        if (fee > 0) {
          totalExp += fee;
          totalTransferAdminFee += fee;
        }
        return;
      }

      if (t.type === 'expense') totalExp += amt;
      else if (t.type === 'income') totalInc += amt;

      const entries = getTxCategoryEntries(t);
      const seenCatInTx = new Set();

      entries.forEach(en => {
        const cat = resolveEffectiveTxCategory(t.type, en.categoryId);
        const catId = cat ? cat.id : en.categoryId;
        const subKey = (en.subcategory && en.subcategory.trim()) ? en.subcategory.trim() : 'Tanpa Subkategori';

        if (t.type === 'expense') {
          expCatSums[catId] = (expCatSums[catId] || 0) + en.amount;
          if (!seenCatInTx.has(catId)) {
            expCatCounts[catId] = (expCatCounts[catId] || 0) + 1;
            seenCatInTx.add(catId);
          }
          if (!expSubSums[catId]) expSubSums[catId] = {};
          if (!expSubCounts[catId]) expSubCounts[catId] = {};
          expSubSums[catId][subKey] = (expSubSums[catId][subKey] || 0) + en.amount;
          expSubCounts[catId][subKey] = (expSubCounts[catId][subKey] || 0) + 1;
        } else if (t.type === 'income') {
          incCatSums[catId] = (incCatSums[catId] || 0) + en.amount;
          if (!seenCatInTx.has(catId)) {
            incCatCounts[catId] = (incCatCounts[catId] || 0) + 1;
            seenCatInTx.add(catId);
          }
          if (!incSubSums[catId]) incSubSums[catId] = {};
          if (!incSubCounts[catId]) incSubCounts[catId] = {};
          incSubSums[catId][subKey] = (incSubSums[catId][subKey] || 0) + en.amount;
          incSubCounts[catId][subKey] = (incSubCounts[catId][subKey] || 0) + 1;
        }
      });
    });

    let expenseCats = categories.filter(c => c.type === 'expense' && (expCatSums[c.id] || 0) > 0);
    let incomeCats = categories.filter(c => c.type === 'income' && (incCatSums[c.id] || 0) > 0);

    const sortCatList = (cats, sumMap) => {
      return [...cats].sort((a, b) => {
        if (monthlyCatSort.by === 'name') {
          return monthlyCatSort.dir === 'asc' ? a.name.localeCompare(b.name, 'id') : b.name.localeCompare(a.name, 'id');
        } else {
          const valA = sumMap[a.id] || 0;
          const valB = sumMap[b.id] || 0;
          return monthlyCatSort.dir === 'asc' ? valA - valB : valB - valA;
        }
      });
    };

    expenseCats = sortCatList(expenseCats, expCatSums);
    incomeCats = sortCatList(incomeCats, incCatSums);

    const renderCategoryBlock = (cats, sumMap, subMapCollection, totalAmount, isExpense) => {
      if (cats.length === 0) {
        return `<div class="py-4 text-center text-slate-400 italic text-xs">Belum ada transaksi ${isExpense ? 'pengeluaran' : 'pemasukan'} di bulan ini.</div>`;
      }

      const prevCatMap = momSummary ? (isExpense ? momSummary.expCatSums : momSummary.incCatSums) : null;

      return cats.map(c => {
        const val = sumMap[c.id] || 0;
        const pct = totalAmount > 0 ? ((val / totalAmount) * 100).toFixed(1) : 0;
        const isExpanded = (activeExpandedAnalysisCatId === c.id);
        const subMap = subMapCollection[c.id] || {};
        const subKeys = Object.keys(subMap).sort((a, b) => subMap[b] - subMap[a]);
        const catCount = (isExpense ? expCatCounts[c.id] : incCatCounts[c.id]) || 0;

        const hideCatVal = isMaskActive(dashPrivacy[isExpense ? 'expense' : 'income']);
        let momBadgeHtml = '';
        if (prevCatMap && !hideCatVal) {
          const prevVal = prevCatMap[c.id] || 0;
          if (prevVal > 0) {
            const diffPct = ((val - prevVal) / prevVal) * 100;
            const isFavorable = isExpense ? diffPct <= 0 : diffPct >= 0;
            const badgeCls = isFavorable ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700';
            momBadgeHtml = `<span class="ml-1 inline-block px-1.5 py-0.2 rounded text-[9px] font-bold ${badgeCls}">${diffPct >= 0 ? '+' : ''}${diffPct.toFixed(0)}% MoM</span>`;
          }
        }

        return `
          <div class="py-1.5 border-b border-slate-100 last:border-b-0">
            <div onclick="toggleAnalysisCategoryExpand('${c.id}')" class="flex items-center justify-between cursor-pointer select-none p-1.5 -mx-1.5 rounded-lg hover:bg-slate-100/70 transition">
              <div class="flex items-center gap-2">
                <span class="p-1 rounded-md text-slate-400 group-hover:text-emerald-600 transition shrink-0">
                  <i data-lucide="${isExpanded ? 'chevron-up' : 'chevron-down'}" class="w-4 h-4 text-emerald-600"></i>
                </span>
                <div>
                  <span class="font-semibold text-slate-800 text-xs sm:text-sm">${escapeHtml(c.name)}</span>
                  <span class="text-[10px] text-slate-400 block">${catCount}x transaksi • ${pct}% total${momBadgeHtml}</span>
                </div>
              </div>
              <span class="font-bold text-xs sm:text-sm ${isExpense ? 'text-rose-600' : 'text-emerald-600'}">
                ${hideCatVal ? 'Rp ••••••' : formatCurrency(val)}
              </span>
            </div>

            ${isExpanded ? `
              <div class="mt-1 ml-6 pl-3 border-l-2 border-emerald-400 bg-slate-50/80 p-2.5 rounded-lg border border-slate-200 text-xs space-y-1.5 shadow-sm">
                <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Rincian Subkategori (${escapeHtml(c.name)}):</div>
                ${subKeys.length > 0 ? subKeys.map(subKey => {
                  const subVal = subMap[subKey];
                  const subPct = val > 0 ? ((subVal / val) * 100).toFixed(1) : 0;
                  const subCount = (isExpense ? expSubCounts[c.id]?.[subKey] : incSubCounts[c.id]?.[subKey]) || 0;

                  return `
                    <div class="flex items-center justify-between text-[11px] py-0.5">
                      <span class="text-slate-600">${escapeHtml(subKey)} <span class="text-[10px] text-slate-400">(${subCount}x • ${subPct}%)</span></span>
                      <span class="font-semibold text-slate-800">${hideCatVal ? 'Rp ••••••' : formatCurrency(subVal)}</span>
                    </div>
                  `;
                }).join('') : `<div class="text-[11px] text-slate-400 italic">Belum ada transaksi di subkategori ini.</div>`}
              </div>
            ` : ''}
          </div>
        `;
      }).join('');
    };

    const adminFeePct = totalExp > 0 ? ((totalTransferAdminFee / totalExp) * 100).toFixed(1) : 0;

    container.innerHTML = `
      <div class="flex items-center justify-end gap-1.5 bg-slate-50 p-2 rounded-xl border border-slate-200/80 mb-3 text-xs">
        <span class="text-slate-400 font-semibold text-[11px] mr-1">Urutkan Kategori:</span>
        <button onclick="sortMonthlyAnalysisCategories('name')" class="px-2.5 py-1 rounded-lg border transition ${monthlyCatSort.by === 'name' ? 'bg-white border-slate-300 text-emerald-700 font-bold shadow-sm' : 'bg-transparent border-transparent text-slate-600 hover:text-slate-900'}">
          Nama ${monthlyCatSort.by === 'name' ? (monthlyCatSort.dir === 'asc' ? '↑' : '↓') : ''}
        </button>
        <button onclick="sortMonthlyAnalysisCategories('nominal')" class="px-2.5 py-1 rounded-lg border transition ${monthlyCatSort.by === 'nominal' ? 'bg-white border-slate-300 text-emerald-700 font-bold shadow-sm' : 'bg-transparent border-transparent text-slate-600 hover:text-slate-900'}">
          Nominal ${monthlyCatSort.by === 'nominal' ? (monthlyCatSort.dir === 'asc' ? '↑' : '↓') : ''}
        </button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1">
        <!-- Kolom Pengeluaran per Kategori -->
        <div class="space-y-2 border border-rose-100 bg-rose-50/20 p-3.5 rounded-xl">
          <div class="flex items-center justify-between text-xs font-bold text-rose-900 border-b border-rose-100 pb-2">
            <span>Kategori Pengeluaran</span>
            <span>Total (${formatMoneyDisplay(totalExp, dashPrivacy.expense)})</span>
          </div>
          <div class="text-xs">
            ${renderCategoryBlock(expenseCats, expCatSums, expSubSums, totalExp, true)}
            ${totalTransferAdminFee > 0 ? `
              <div class="py-2 flex items-center justify-between border-t border-rose-200/60 mt-1 pt-2 bg-rose-50/40 px-2 rounded-lg">
                <div class="flex items-center gap-2">
                  <span class="p-1 rounded-md text-rose-600 shrink-0">
                    <i data-lucide="arrow-right-left" class="w-4 h-4"></i>
                  </span>
                  <div>
                    <span class="font-bold text-slate-800 text-xs sm:text-sm">Biaya Admin Transfer</span>
                    <span class="text-[10px] text-slate-400 block">${adminFeePct}% dari pengeluaran</span>
                  </div>
                </div>
                <span class="font-bold text-xs sm:text-sm text-rose-600">
                  ${formatMoneyDisplay(totalTransferAdminFee, dashPrivacy.expense)}
                </span>
              </div>
            ` : ''}
          </div>
        </div>

        <!-- Kolom Pemasukan per Kategori -->
        <div class="space-y-2 border border-emerald-100 bg-emerald-50/20 p-3.5 rounded-xl">
          <div class="flex items-center justify-between text-xs font-bold text-emerald-900 border-b border-emerald-100 pb-2">
            <span>Kategori Pemasukan</span>
            <span>Total (${formatMoneyDisplay(totalInc, dashPrivacy.income)})</span>
          </div>
          <div class="text-xs">
            ${renderCategoryBlock(incomeCats, incCatSums, incSubSums, totalInc, false)}
          </div>
        </div>
      </div>
    `;
  } else {
    // Mode Tahunan
    const targetYear = filterPrefix || String(curYear);
    const paydaySpec = typeof getCustomPaydaySpec === 'function' ? getCustomPaydaySpec() : null;
    const useCycle = paydaySpec ? paydaySpec.isCustom : (typeof getCustomPaydayDate === 'function' && getCustomPaydayDate() > 1);
    const yrRange = typeof getReportingYearRange === 'function' ? getReportingYearRange(targetYear, paydaySpec) : null;
    if (titleEl) titleEl.innerHTML = `<i data-lucide="calendar" class="w-4 h-4 text-emerald-600 inline mr-1"></i> Rangkuman Arus Kas 12 ${useCycle ? 'Siklus' : 'Bulan'} (Tahun ${targetYear})`;
    if (subEl) subEl.textContent = useCycle
      ? `Setiap baris mengikuti siklus ${paydaySpec ? paydaySpec.shortLabel : 'gajian kustom'}. Klik baris untuk melihat analisis mendalam.`
      : 'Klik pada baris bulan untuk melihat analisis mendalam bulan tersebut.';
    if (badgeEl) badgeEl.textContent = 'Mode Tahunan';

    const monthRows = [];
    for (let m = 1; m <= 12; m++) {
      const mKey = `${targetYear}-${String(m).padStart(2, '0')}`;
      const cRange = yrRange ? yrRange.cycles[m - 1] : null;
      let mIn = 0, mOut = 0;
      getAnalysisFilteredTransactions(
        (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('analysis') : transactions).filter(t => t.date && (typeof isDateInReportingPeriod === 'function'
          ? isDateInReportingPeriod(t.date, mKey, paydaySpec)
          : t.date.startsWith(mKey)))
      ).forEach(t => {
        const amt = parseFloat(t.amount) || 0;
        if (t.type === 'income') mIn += amt;
        else if (t.type === 'expense') mOut += amt;
        else if (t.type === 'transfer') {
          mOut += (parseFloat(t.adminFee) || 0);
        }
      });
      const mNet = mIn - mOut;
      monthRows.push({
        mNum: m,
        mName: monthNamesID[m - 1],
        shortRange: (useCycle && cRange) ? cRange.shortRangeLabel : '',
        in: mIn,
        out: mOut,
        net: mNet
      });
    }

    const targetYearNum = parseInt(targetYear) || curYear;
    const elapsed = typeof getElapsedReportingPeriodsCount === 'function'
      ? getElapsedReportingPeriodsCount(targetYearNum, paydaySpec)
      : getElapsedMonthsCount(targetYearNum);
    const divisor = Math.max(1, elapsed);

    const yearCatTotals = {};
    getAnalysisFilteredTransactions(
      typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('analysis') : transactions
    ).forEach(tx => {
      const inYear = tx.date && (typeof isDateInReportingPeriod === 'function'
        ? isDateInReportingPeriod(tx.date, targetYear, paydaySpec)
        : tx.date.startsWith(targetYear));
      if (!inYear || tx.type === 'transfer') return;
      getTxCategoryEntries(tx).forEach(en => {
        const cat = resolveEffectiveTxCategory(tx.type, en.categoryId);
        const cid = cat ? cat.id : en.categoryId;
        yearCatTotals[cid] = (yearCatTotals[cid] || 0) + en.amount;
      });
    });

    const catAverages = categories.map(c => {
      const totalCatSpend = yearCatTotals[c.id] || 0;
      const avgSpend = elapsed > 0 ? (totalCatSpend / divisor) : 0;
      return { id: c.id, name: c.name, type: c.type, total: totalCatSpend, avg: avgSpend };
    });

		const avgSubtitle = (elapsed < 12 && elapsed > 0)
      ? `Total nominal dibagi ${elapsed} ${useCycle ? 'siklus' : 'bulan'} yang telah berjalan.`
      : `Total nominal tahunan dibagi 12 ${useCycle ? 'siklus' : 'bulan'} sebagai referensi anggaran.`;

    catAverages.sort((a, b) => {
      if (yearlyCatSort.by === 'name') {
        return yearlyCatSort.dir === 'asc' ? a.name.localeCompare(b.name, 'id') : b.name.localeCompare(a.name, 'id');
      } else {
        return yearlyCatSort.dir === 'asc' ? a.avg - b.avg : b.avg - a.avg;
      }
    });

    container.innerHTML = `
      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs text-slate-700">
          <thead class="bg-slate-50 uppercase text-[10px] text-slate-400 border-b border-slate-200">
            <tr>
              <th class="px-3.5 py-2.5">${useCycle ? 'Periode Siklus' : 'Bulan'}</th>
              <th class="px-3.5 py-2.5 text-right">Pemasukan</th>
              <th class="px-3.5 py-2.5 text-right">Pengeluaran</th>
              <th class="px-3.5 py-2.5 text-right">Arus Kas Bersih</th>
              <th class="px-3.5 py-2.5 text-center">Aksi</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${monthRows.map(r => `
              <tr onclick="drillDownToAnalysisMonth('${targetYear}', ${r.mNum})" class="hover:bg-emerald-50/70 cursor-pointer transition group">
                <td class="px-3.5 py-2.5 font-bold text-slate-800">
                  <span class="group-hover:text-emerald-700 block">${r.mName}</span>
                  ${r.shortRange ? `<span class="text-[10px] font-medium text-slate-400 block">${escapeHtml(r.shortRange)}</span>` : ''}
                </td>
                <td class="px-3.5 py-2.5 text-right text-emerald-600 font-semibold">${isMaskActive(dashPrivacy.income) ? 'Rp ••••••' : `+${formatCurrency(r.in)}`}</td>
                <td class="px-3.5 py-2.5 text-right text-rose-600 font-semibold">${isMaskActive(dashPrivacy.expense) ? 'Rp ••••••' : `-${formatCurrency(r.out)}`}</td>
                <td class="px-3.5 py-2.5 text-right font-bold ${r.net >= 0 ? 'text-slate-900' : 'text-rose-600'}">${isMaskActive(dashPrivacy.income || dashPrivacy.expense) ? 'Rp ••••••' : (r.net >= 0 ? '+' : '') + formatCurrency(r.net)}</td>
                <td class="px-3.5 py-2.5 text-center">
                  <span class="text-[11px] font-semibold text-emerald-600 group-hover:underline flex items-center justify-center gap-0.5">
                    Buka <i data-lucide="chevron-right" class="w-3.5 h-3.5"></i>
                  </span>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <div class="pt-4 border-t border-slate-100 space-y-3">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 class="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <i data-lucide="calculator" class="w-4 h-4 text-emerald-600"></i> Rata-Rata Kategori per Bulan (Tahun ${targetYear})
            </h4>
            <p class="text-[11px] text-slate-400">${avgSubtitle}</p>
          </div>

          <div class="flex items-center gap-1.5 bg-slate-50 p-1.5 rounded-xl border border-slate-200/80 text-xs font-semibold self-start sm:self-auto">
            <span class="text-slate-400 text-[11px] px-1">Urutkan:</span>
            <button type="button" onclick="sortYearlyAnalysisCategories('name')" class="px-2.5 py-1 rounded-lg border transition ${yearlyCatSort.by === 'name' ? 'bg-white border-slate-300 text-emerald-700 shadow-sm font-bold' : 'bg-transparent border-transparent text-slate-600 hover:text-slate-900'}">
              Nama ${yearlyCatSort.by === 'name' ? (yearlyCatSort.dir === 'asc' ? '↑' : '↓') : ''}
            </button>
            <button type="button" onclick="sortYearlyAnalysisCategories('nominal')" class="px-2.5 py-1 rounded-lg border transition ${yearlyCatSort.by === 'nominal' ? 'bg-white border-slate-300 text-emerald-700 shadow-sm font-bold' : 'bg-transparent border-transparent text-slate-600 hover:text-slate-900'}">
              Nominal ${yearlyCatSort.by === 'nominal' ? (yearlyCatSort.dir === 'asc' ? '↑' : '↓') : ''}
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
          ${catAverages.map(c => `
            <div class="p-2.5 rounded-xl border border-slate-200 bg-slate-50/50 flex items-center justify-between">
              <div>
                <span class="text-xs font-bold text-slate-800 block truncate max-w-[130px]">${escapeHtml(c.name)}</span>
                <span class="text-[10px] px-1.5 py-0.2 rounded font-semibold ${c.type === 'income' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}">${c.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}</span>
              </div>
              <div class="text-right">
                <span class="text-xs font-bold ${c.type === 'income' ? 'text-emerald-600' : 'text-rose-600'} block">
                  ${formatMoneyDisplay(c.avg, dashPrivacy[c.type === 'income' ? 'income' : 'expense'])}
                </span>
                <span class="text-[9px] text-slate-400">per bulan</span>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }
  lucide.createIcons();
}
	
// ==================== STATE PENANDAAN TANGGAL KATEGORI ====================
let activeHighlightedHabitItem = null;

function toggleHabitHighlight(itemName) {
  if (activeHighlightedHabitItem && activeHighlightedHabitItem.toLowerCase() === itemName.toLowerCase()) {
    activeHighlightedHabitItem = null; // Batal sorot jika diklik ulang
  } else {
    activeHighlightedHabitItem = itemName; // Set item yang disorot
  }

  // Render ulang kalender dan daftar frekuensi agar efek visual langsung terpasang
  let filterPrefix = '';
  if (analysisScope === 'month') {
    filterPrefix = document.getElementById('analysis-month-picker')?.value || dashboardSelectedMonth;
  } else {
    filterPrefix = document.getElementById('analysis-year-picker')?.value || String(curYear);
  }
  const basePeriodTxs = (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('analysis') : transactions).filter(t => t.date && (typeof isDateInReportingPeriod === 'function'
    ? isDateInReportingPeriod(t.date, filterPrefix)
    : t.date.startsWith(filterPrefix)));
  const periodTxs = getAnalysisFilteredTransactions(basePeriodTxs);

  renderAnalysisCalendarDots(filterPrefix, periodTxs);
  renderAnalysisHabitTracker(periodTxs);
}

function clearHabitHighlight() {
  activeHighlightedHabitItem = null;
  let filterPrefix = '';
  if (analysisScope === 'month') {
    filterPrefix = document.getElementById('analysis-month-picker')?.value || dashboardSelectedMonth;
  } else {
    filterPrefix = document.getElementById('analysis-year-picker')?.value || String(curYear);
  }
  const basePeriodTxs = (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('analysis') : transactions).filter(t => t.date && (typeof isDateInReportingPeriod === 'function'
    ? isDateInReportingPeriod(t.date, filterPrefix)
    : t.date.startsWith(filterPrefix)));
  const periodTxs = getAnalysisFilteredTransactions(basePeriodTxs);

  renderAnalysisCalendarDots(filterPrefix, periodTxs);
  renderAnalysisHabitTracker(periodTxs);
}

// ==================== KALENDER DOT INTERAKTIF / KALENDER BULANAN TAHUNAN ====================
function renderAnalysisCalendarDots(filterPrefix, periodTxs) {
  const grid = document.getElementById('ana-calendar-grid');
  if (!grid) return;

  if (analysisScope === 'year') {
    renderAnalysisMonthlyCalendar(filterPrefix, periodTxs);
    return;
  }

  // Pastikan mode Bulanan menampilkan header hari, legenda titik, dan grid 7 kolom
  setText('ana-calendar-title-text', 'Kalender Aktivitas Transaksi');
  setText('ana-calendar-subtitle', 'Ketuk tanggal bertitik untuk rincian, atau ketuk item frekuensi untuk menandai tanggalnya.');
  const legendEl = document.getElementById('ana-calendar-legend');
  const weekdaysEl = document.getElementById('ana-calendar-weekdays');
  if (legendEl) legendEl.classList.remove('hidden');
  if (weekdaysEl) weekdaysEl.classList.remove('hidden');
  grid.className = 'grid grid-cols-7 gap-1.5 pt-1';

  const periodRange = typeof getReportingPeriodRange === 'function' ? getReportingPeriodRange(filterPrefix) : null;
  const parts = filterPrefix.split('-').map(Number);
  const year = parts[0] || curYear;
  const month = (parts[1] || parseInt(curMonth)) - 1;

  // 1. Tampilkan Nama Bulan & Tahun secara dinamis pada Header Kalender
  setText(
    'ana-calendar-month-year',
    periodRange && periodRange.isCustomCycle
      ? `${monthNamesID[month]} ${year} (${periodRange.shortRangeLabel})`
      : `${monthNamesID[month]} ${year}`
  );

  // 2. Kelola Banner Sorotan
  const highlightBanner = document.getElementById('ana-calendar-highlight-banner');
  const highlightNameEl = document.getElementById('ana-calendar-highlight-name');
  if (highlightBanner && highlightNameEl) {
    if (activeHighlightedHabitItem) {
      highlightNameEl.textContent = activeHighlightedHabitItem;
      highlightBanner.classList.remove('hidden');
    } else {
      highlightBanner.classList.add('hidden');
    }
  }

  const startDateObj = periodRange
    ? parseLocalDate(periodRange.startDate)
    : new Date(year, month, 1);
  const totalDays = periodRange
    ? periodRange.daysInPeriod
    : new Date(year, month + 1, 0).getDate();
  const firstDayIdx = (startDateObj.getDay() + 6) % 7; // Mulai Senin (0=Senin, 6=Minggu)

  // Kumpulkan transaksi per tanggal
  const dayTransactionsMap = {};
  periodTxs.forEach(tx => {
    if (!tx.date) return;
    if (!dayTransactionsMap[tx.date]) {
      dayTransactionsMap[tx.date] = { hasExpense: false, hasIncome: false, hasTransfer: false, txs: [] };
    }
    if (tx.type === 'expense') dayTransactionsMap[tx.date].hasExpense = true;
    else if (tx.type === 'income') dayTransactionsMap[tx.date].hasIncome = true;
    else if (tx.type === 'transfer') {
      dayTransactionsMap[tx.date].hasTransfer = true;
      if (parseFloat(tx.adminFee) > 0) dayTransactionsMap[tx.date].hasExpense = true;
    }
    dayTransactionsMap[tx.date].txs.push(tx);
  });

  const todayStr = getLocalDateStr();
  let html = '';

  for (let i = 0; i < firstDayIdx; i++) {
    html += `<div class="h-11 rounded-xl bg-slate-50/40 opacity-30"></div>`;
  }

  const isCustomCycle = Boolean(periodRange && periodRange.isCustomCycle);
  for (let offset = 0; offset < totalDays; offset++) {
    const curDateObj = new Date(startDateObj.getFullYear(), startDateObj.getMonth(), startDateObj.getDate() + offset);
    const dStr = getLocalDateStr(curDateObj);
    const d = curDateObj.getDate();
    const mIdx = curDateObj.getMonth();
    const data = dayTransactionsMap[dStr];
    const isToday = (dStr === todayStr);

    // Periksa apakah di tanggal ini terdapat transaksi dari item yang sedang disorot
    let isHighlightedDate = false;
    if (activeHighlightedHabitItem && data && data.txs.length > 0) {
      const targetLower = activeHighlightedHabitItem.trim().toLowerCase();
      isHighlightedDate = data.txs.some(tx => {
        return getTxCategoryEntries(tx).some(en => {
          const subMatch = (en.subcategory || '').trim().toLowerCase() === targetLower;
          const cat = resolveEffectiveTxCategory(tx.type, en.categoryId);
          const catMatch = cat && cat.name.trim().toLowerCase() === targetLower;
          return subMatch || catMatch;
        });
      });
    }

    let dotsHtml = '';
    if (data) {
      const dots = [];
      if (data.hasExpense) dots.push('<span class="w-1.5 h-1.5 rounded-full bg-rose-500"></span>');
      if (data.hasIncome) dots.push('<span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>');
      if (data.hasTransfer) dots.push('<span class="w-1.5 h-1.5 rounded-full bg-blue-500"></span>');

      if (dots.length > 0) {
        dotsHtml = `<div class="flex items-center gap-1 mt-0.5">${dots.join('')}</div>`;
      }
    }

    const clickable = Boolean(data);

    // Penentuan Hari dalam Minggu (0=Senin, 1=Selasa, ..., 5=Sabtu, 6=Minggu)
    const dayOfWeek = (curDateObj.getDay() + 6) % 7;
    const isSaturday = (dayOfWeek === 5);
    const isSunday = (dayOfWeek === 6);

    // Penentuan gaya kotak tanggal
    let cellStyleClass = '';
    if (isHighlightedDate) {
      // Sorotan aktif kategori bernilai prioritas tertinggi
      cellStyleClass = 'cursor-pointer bg-amber-100 border-2 border-amber-500 ring-2 ring-amber-300 text-amber-950 font-black shadow-md scale-102';
    } else if (clickable) {
      // Tanggal yang ada transaksinya
      if (isSunday) {
        cellStyleClass = 'cursor-pointer bg-rose-50/70 border-rose-200 hover:bg-rose-100 text-rose-900 shadow-2xs';
      } else if (isSaturday) {
        cellStyleClass = 'cursor-pointer bg-blue-50/70 border-blue-200 hover:bg-blue-100 text-blue-900 shadow-2xs';
      } else {
        cellStyleClass = 'cursor-pointer bg-white border-slate-200 hover:bg-emerald-50 hover:border-emerald-300 text-slate-800 shadow-2xs';
      }
    } else {
      // Tanggal tanpa transaksi (warna pudar lembut)
      if (isSunday) {
        cellStyleClass = 'bg-rose-50/40 border-rose-100/70 text-rose-500/80';
      } else if (isSaturday) {
        cellStyleClass = 'bg-blue-50/40 border-blue-100/70 text-blue-500/80';
      } else {
        cellStyleClass = 'bg-slate-50/60 border-slate-100 text-slate-400';
      }
    }

    const showMonthTag = isCustomCycle && (offset === 0 || d === 1);
    const dayText = showMonthTag ? `${d} ${monthShortID[mIdx]}` : String(d);

    html += `
      <div onclick="${clickable ? `openCalendarDateDrillDown('${dStr}')` : ''}" class="h-11 rounded-xl border transition-all flex flex-col items-center justify-center p-0.5 ${cellStyleClass} ${isToday && !isHighlightedDate ? 'ring-2 ring-emerald-500 font-extrabold' : ''}" data-tooltip="${isHighlightedDate ? `Terdapat transaksi ${escapeHtml(activeHighlightedHabitItem)} di tanggal ini` : dStr}">
        <span class="${showMonthTag ? 'text-[10px]' : 'text-xs'} leading-tight ${isHighlightedDate ? 'font-black text-amber-950' : (clickable ? 'font-bold text-slate-800' : 'font-medium')}">${dayText}</span>
        ${dotsHtml}
      </div>
    `;
  }

  grid.innerHTML = html;
  lucide.createIcons();
	  
  // Render evaluasi perilaku belanja & arus kas (bulanan / tahunan)
  renderCalendarExtraAnalytics(filterPrefix, periodTxs);
}

function renderAnalysisMonthlyCalendar(filterPrefix, periodTxs) {
  const grid = document.getElementById('ana-calendar-grid');
  if (!grid) return;

  const targetYear = String(parseInt(filterPrefix) || curYear);
  const paydaySpec = typeof getCustomPaydaySpec === 'function' ? getCustomPaydaySpec() : null;
  const useCycle = paydaySpec ? paydaySpec.isCustom : (typeof getCustomPaydayDate === 'function' && getCustomPaydayDate() > 1);
  const yrRange = typeof getReportingYearRange === 'function' ? getReportingYearRange(targetYear, paydaySpec) : null;

  setText('ana-calendar-title-text', useCycle ? 'Kalender Siklus Bulanan' : 'Kalender Bulanan Transaksi');
  setText('ana-calendar-month-year', useCycle && yrRange ? `Tahun ${targetYear} (${yrRange.shortRangeLabel})` : `Tahun ${targetYear}`);
  setText('ana-calendar-subtitle', 'Ketuk bulan untuk melihat rincian transaksi, atau ketuk item frekuensi untuk menandai bulannya.');

  // Mode tahunan: sembunyikan legenda titik & header nama hari, ubah grid menjadi 12 bulan tanpa dot
  const legendEl = document.getElementById('ana-calendar-legend');
  const weekdaysEl = document.getElementById('ana-calendar-weekdays');
  if (legendEl) legendEl.classList.add('hidden');
  if (weekdaysEl) weekdaysEl.classList.add('hidden');
  grid.className = 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 pt-1';

  const highlightBanner = document.getElementById('ana-calendar-highlight-banner');
  const highlightNameEl = document.getElementById('ana-calendar-highlight-name');
  if (highlightBanner && highlightNameEl) {
    if (activeHighlightedHabitItem) {
      highlightNameEl.textContent = activeHighlightedHabitItem;
      highlightBanner.classList.remove('hidden');
    } else {
      highlightBanner.classList.add('hidden');
    }
  }

  const monthMap = {};
  periodTxs.forEach(tx => {
    if (!tx.date) return;
    const mKey = (useCycle && typeof getReportingPeriodForDate === 'function')
      ? getReportingPeriodForDate(tx.date, paydaySpec)
      : tx.date.slice(0, 7);
    if (!monthMap[mKey]) {
      monthMap[mKey] = { inSum: 0, outSum: 0, txs: [] };
    }
    const amt = parseFloat(tx.amount) || 0;
    const fee = parseFloat(tx.adminFee) || 0;
    if (tx.type === 'income') monthMap[mKey].inSum += amt;
    else if (tx.type === 'expense') monthMap[mKey].outSum += amt;
    else if (tx.type === 'transfer' && fee > 0) monthMap[mKey].outSum += fee;
    monthMap[mKey].txs.push(tx);
  });

  const currentMonthKey = typeof getCurrentReportingMonthStr === 'function'
    ? getCurrentReportingMonthStr(paydaySpec)
    : `${curYear}-${curMonth}`;
  let html = '';

  for (let m = 1; m <= 12; m++) {
    const mKey = `${targetYear}-${String(m).padStart(2, '0')}`;
    const mName = monthNamesID[m - 1];
    const data = monthMap[mKey];
    const clickable = Boolean(data && data.txs.length > 0);
    const isCurrentMonth = (mKey === currentMonthKey);

    let isHighlightedMonth = false;
    let highlightedCount = 0;
    if (activeHighlightedHabitItem && data && data.txs.length > 0) {
      const targetLower = activeHighlightedHabitItem.trim().toLowerCase();
      data.txs.forEach(tx => {
        const matched = getTxCategoryEntries(tx).some(en => {
          const subMatch = (en.subcategory || '').trim().toLowerCase() === targetLower;
          const cat = resolveEffectiveTxCategory(tx.type, en.categoryId);
          const catMatch = cat && cat.name.trim().toLowerCase() === targetLower;
          return subMatch || catMatch;
        });
        if (matched) {
          isHighlightedMonth = true;
          highlightedCount++;
        }
      });
    }

    let cellStyleClass = '';
    if (isHighlightedMonth) {
      cellStyleClass = 'cursor-pointer bg-amber-100 border-2 border-amber-500 ring-2 ring-amber-300 text-amber-950 font-black shadow-md';
    } else if (clickable) {
      cellStyleClass = 'cursor-pointer bg-white border-slate-200 hover:bg-emerald-50 hover:border-emerald-300 text-slate-800 shadow-2xs';
    } else {
      cellStyleClass = 'bg-slate-50/60 border-slate-100 text-slate-400';
    }

    const net = data ? (data.inSum - data.outSum) : 0;
    const netText = isMaskActive(dashPrivacy.income || dashPrivacy.expense)
      ? 'Rp ••••••'
      : `${net >= 0 ? '+' : '-'}${formatCurrency(Math.abs(net))}`;

    html += `
      <div onclick="${clickable ? `openCalendarMonthDrillDown('${mKey}')` : ''}" class="min-h-[68px] rounded-xl border transition-all flex flex-col justify-between p-2.5 ${cellStyleClass} ${isCurrentMonth && !isHighlightedMonth ? 'ring-2 ring-emerald-500' : ''}" data-tooltip="${isHighlightedMonth ? `Terdapat ${highlightedCount}x ${escapeHtml(activeHighlightedHabitItem)} di bulan ${mName}` : (clickable ? `Ketuk untuk rincian transaksi ${mName} ${targetYear}` : `Belum ada transaksi di ${mName} ${targetYear}`)}">
        <div class="flex items-center justify-between gap-1">
          <span class="text-xs sm:text-sm ${isHighlightedMonth ? 'font-black text-amber-950' : (clickable ? 'font-bold text-slate-800' : 'font-semibold text-slate-400')}">${mName}</span>
          ${isHighlightedMonth
            ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-amber-500 text-white font-extrabold">${highlightedCount}x</span>`
            : (clickable ? `<span class="text-[10px] font-semibold text-slate-400">${data.txs.length} Trx</span>` : '')}
        </div>
        <div class="text-[11px] font-bold truncate mt-1 ${!clickable ? 'text-slate-300 font-medium' : (isHighlightedMonth ? 'text-amber-900' : (net >= 0 ? 'text-emerald-700' : 'text-rose-600'))}">
          ${clickable ? netText : 'Tidak ada transaksi'}
        </div>
      </div>
    `;
  }

  grid.innerHTML = html;
  lucide.createIcons();
  renderCalendarExtraAnalytics(targetYear, periodTxs);
}

// ==================== REKAP HARIAN/TAHUNAN (IDE 1) & ARUS MINGGUAN/KUARTALAN (IDE 3) ====================
function renderCalendarExtraAnalytics(filterPrefix, periodTxs) {
  const paydaySpec = typeof getCustomPaydaySpec === 'function' ? getCustomPaydaySpec() : null;
  const useCycle = paydaySpec ? paydaySpec.isCustom : (typeof getCustomPaydayDate === 'function' && getCustomPaydayDate() > 1);
  if (analysisScope === 'year') {
    const year = parseInt(filterPrefix) || curYear;
    const yrRange = typeof getReportingYearRange === 'function' ? getReportingYearRange(year, paydaySpec) : null;
    const isLeapYear = (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
    const daysInYear = yrRange ? yrRange.daysInPeriod : (isLeapYear ? 366 : 365);

    setText('stat-eval-section-title', `Evaluasi Perilaku Belanja Tahunan (${year})`);
    setText('stat-card1-label', `Bebas Belanja (${year})`);
    setText('stat-card2-label', 'Bulan Terboros');
    setText('stat-card3-label', 'Rata-Rata / Bulan Aktif');
    setText('stat-cashflow-section-title', `Laju Pengeluaran Kuartalan (Quarterly Cashflow)`);
    setText('stat-cashflow-section-sub', 'Total 4 Blok Kuartal');

    const dailyExpenseMap = {};
    const monthlyExpenseMap = {};
    let totalYearExpense = 0;

    periodTxs.forEach(t => {
      if (!t.date) return;
      const amt = parseFloat(t.amount) || 0;
      const fee = parseFloat(t.adminFee) || 0;
      let expenseAmt = 0;

      if (t.type === 'expense') expenseAmt = amt;
      else if (t.type === 'transfer' && fee > 0) expenseAmt = fee;

      if (expenseAmt > 0) {
        dailyExpenseMap[t.date] = (dailyExpenseMap[t.date] || 0) + expenseAmt;
        const mKey = (useCycle && typeof getReportingPeriodForDate === 'function')
          ? getReportingPeriodForDate(t.date, paydaySpec)
          : t.date.slice(0, 7);
        monthlyExpenseMap[mKey] = (monthlyExpenseMap[mKey] || 0) + expenseAmt;
        totalYearExpense += expenseAmt;
      }
    });

    // 1. Hari bebas belanja dalam 1 tahun
    const activeSpendDaysCount = Object.keys(dailyExpenseMap).length;
    const noSpendDaysCount = Math.max(0, daysInYear - activeSpendDaysCount);
    const disciplinePct = Math.round((noSpendDaysCount / daysInYear) * 100);
    setText('stat-nospend-days', `${noSpendDaysCount} / ${daysInYear} Hari`);
    setText('stat-nospend-desc', `${disciplinePct}% hari bebas belanja setahun`);

    // 2. Bulan terboros dalam 1 tahun
    let peakMonthKey = '';
    let peakMonthAmount = 0;
    Object.keys(monthlyExpenseMap).forEach(mKey => {
      if (monthlyExpenseMap[mKey] > peakMonthAmount) {
        peakMonthAmount = monthlyExpenseMap[mKey];
        peakMonthKey = mKey;
      }
    });

    if (peakMonthAmount > 0 && peakMonthKey) {
      const mParts = peakMonthKey.split('-').map(Number);
      const mLabel = `${monthNamesID[(mParts[1] || 1) - 1]} ${mParts[0] || year}`;
      setText('stat-peak-day', mLabel);
      setText('stat-peak-amount', isMaskActive(dashPrivacy.expense) ? 'Puncak: Rp ••••••' : `Puncak: ${formatCurrency(peakMonthAmount)}`);
    } else {
      setText('stat-peak-day', 'Belum Ada');
      setText('stat-peak-amount', isMaskActive(dashPrivacy.expense) ? 'Pengeluaran: Rp ••••••' : 'Pengeluaran: Rp 0');
    }

    // 3. Rata-rata pengeluaran per bulan aktif
    const activeSpendMonthsCount = Object.keys(monthlyExpenseMap).length;
    const avgActiveMonthSpend = activeSpendMonthsCount > 0 ? Math.round(totalYearExpense / activeSpendMonthsCount) : 0;
    setText('stat-avg-active-day', isMaskActive(dashPrivacy.expense) ? 'Rp ••••••' : `${formatCurrency(avgActiveMonthSpend)}/bln`);
    setText('stat-card3-desc', activeSpendMonthsCount > 0 ? `Khusus ${activeSpendMonthsCount} bulan ada pengeluaran` : 'Belum ada pengeluaran tercatat');

    // 4. Breakdown 4 Kuartal (Q1 - Q4)
    const weeklyContainer = document.getElementById('stat-weekly-breakdown');
    if (!weeklyContainer) return;

    const quarters = [
      { label: 'Kuartal 1 (Q1)', range: 'Jan–Mar', total: 0 },
      { label: 'Kuartal 2 (Q2)', range: 'Apr–Jun', total: 0 },
      { label: 'Kuartal 3 (Q3)', range: 'Jul–Sep', total: 0 },
      { label: 'Kuartal 4 (Q4)', range: 'Okt–Des', total: 0 }
    ];

    Object.keys(monthlyExpenseMap).forEach(mKey => {
      const mNum = parseInt(mKey.split('-')[1], 10);
      const amt = monthlyExpenseMap[mKey];
      if (mNum <= 3) quarters[0].total += amt;
      else if (mNum <= 6) quarters[1].total += amt;
      else if (mNum <= 9) quarters[2].total += amt;
      else quarters[3].total += amt;
    });

    weeklyContainer.innerHTML = quarters.map(q => {
      const pct = totalYearExpense > 0 ? Math.round((q.total / totalYearExpense) * 100) : 0;
      return `
        <div class="p-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 space-y-1">
          <div class="flex items-center justify-between text-[11px]">
            <span class="font-bold text-slate-800">${q.label}</span>
            <span class="text-[10px] text-slate-400 font-medium">${q.range}</span>
          </div>
          <div class="text-xs sm:text-sm font-black text-slate-900">${formatMoneyDisplay(q.total, dashPrivacy.expense)}</div>
          <div class="w-full bg-slate-200 h-1 rounded-full overflow-hidden">
            <div class="bg-emerald-600 h-full" style="width: ${pct}%"></div>
          </div>
          <div class="text-[9px] text-slate-400 text-right font-medium">${pct}% pengeluaran</div>
        </div>
      `;
    }).join('');

    setTimeout(syncHabitTrackerHeight, 50);
    return;
  }

  // ==================== MODE BULANAN (EVALUASI HARIAN & 4 BLOK MINGGU) ====================
  setText('stat-eval-section-title', 'Evaluasi Perilaku Belanja Harian');
  setText('stat-card1-label', 'Bebas Belanja');
  setText('stat-card2-label', 'Hari Terboros');
  setText('stat-card3-label', 'Rata-Rata Hari Aktif');
  setText('stat-card3-desc', 'Khusus hari ada transaksi');
  setText('stat-cashflow-section-title', 'Laju Pengeluaran Mingguan (Weekly Cashflow)');
  setText('stat-cashflow-section-sub', 'Total 4 Blok Minggu');

  const periodRange = typeof getReportingPeriodRange === 'function' ? getReportingPeriodRange(filterPrefix, paydaySpec) : null;
  const parts = filterPrefix.split('-').map(Number);
  const year = parts[0] || curYear;
  const month = (parts[1] || parseInt(curMonth)) - 1;
  const startDateObj = periodRange ? parseLocalDate(periodRange.startDate) : new Date(year, month, 1);
  const daysInMonth = periodRange ? periodRange.daysInPeriod : new Date(year, month + 1, 0).getDate();

  // 1. Kumpulkan pengeluaran per hari
  const dailyExpenseMap = {};
  let totalMonthExpense = 0;

  periodTxs.forEach(t => {
    if (!t.date) return;
    const amt = parseFloat(t.amount) || 0;
    const fee = parseFloat(t.adminFee) || 0;
    let expenseAmt = 0;

    if (t.type === 'expense') expenseAmt = amt;
    else if (t.type === 'transfer' && fee > 0) expenseAmt = fee;

    if (expenseAmt > 0) {
      dailyExpenseMap[t.date] = (dailyExpenseMap[t.date] || 0) + expenseAmt;
      totalMonthExpense += expenseAmt;
    }
  });

  // Hitung Hari Tanpa Belanja (No-Spend Days)
  const activeSpendDaysCount = Object.keys(dailyExpenseMap).length;
  const noSpendDaysCount = Math.max(0, daysInMonth - activeSpendDaysCount);
  const disciplinePct = Math.round((noSpendDaysCount / daysInMonth) * 100);

  setText('stat-nospend-days', `${noSpendDaysCount} / ${daysInMonth} Hari`);
  setText('stat-nospend-desc', `${disciplinePct}% hari bebas belanja`);

  // Cari Hari Terboros (Peak Spending Day)
  let peakDateStr = '';
  let peakAmount = 0;

  Object.keys(dailyExpenseMap).forEach(d => {
    if (dailyExpenseMap[d] > peakAmount) {
      peakAmount = dailyExpenseMap[d];
      peakDateStr = d;
    }
  });

  if (peakAmount > 0) {
    const dObj = new Date(peakDateStr + 'T00:00:00');
    const dayName = dObj.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });
    setText('stat-peak-day', dayName);
    setText('stat-peak-amount', isMaskActive(dashPrivacy.expense) ? 'Puncak: Rp ••••••' : `Puncak: ${formatCurrency(peakAmount)}`);
  } else {
    setText('stat-peak-day', 'Belum Ada');
    setText('stat-peak-amount', isMaskActive(dashPrivacy.expense) ? 'Pengeluaran: Rp ••••••' : 'Pengeluaran: Rp 0');
  }

  // Rata-rata Belanja pada Hari Aktif
  const avgActiveSpend = activeSpendDaysCount > 0 ? Math.round(totalMonthExpense / activeSpendDaysCount) : 0;
  setText('stat-avg-active-day', isMaskActive(dashPrivacy.expense) ? 'Rp ••••••' : formatCurrency(avgActiveSpend) + '/hari');

  // ==================== IDE 3: PEMBAGIAN 4 MINGGU (WEEKLY BURN RATE) ====================
  const weeklyContainer = document.getElementById('stat-weekly-breakdown');
  if (!weeklyContainer) return;

  const formatCycleBlockRange = (startOff, endOff) => {
    if (!periodRange || !periodRange.isCustomCycle) {
      return `Tgl ${startOff + 1}–${endOff + 1}`;
    }
    const sD = new Date(startDateObj.getFullYear(), startDateObj.getMonth(), startDateObj.getDate() + startOff);
    const eD = new Date(startDateObj.getFullYear(), startDateObj.getMonth(), startDateObj.getDate() + endOff);
    if (sD.getMonth() === eD.getMonth()) {
      return `${sD.getDate()}–${eD.getDate()} ${monthShortID[sD.getMonth()]}`;
    }
    return `${sD.getDate()} ${monthShortID[sD.getMonth()]}–${eD.getDate()} ${monthShortID[eD.getMonth()]}`;
  };

  const weeks = [
    { label: 'Minggu 1', range: formatCycleBlockRange(0, 6), total: 0 },
    { label: 'Minggu 2', range: formatCycleBlockRange(7, 13), total: 0 },
    { label: 'Minggu 3', range: formatCycleBlockRange(14, 20), total: 0 },
    { label: 'Minggu 4+', range: formatCycleBlockRange(21, Math.max(21, daysInMonth - 1)), total: 0 }
  ];

  Object.keys(dailyExpenseMap).forEach(dStr => {
    const amt = dailyExpenseMap[dStr];
    const dayOffset = Math.max(0, Math.round((parseLocalDate(dStr).getTime() - startDateObj.getTime()) / 86400000));
    if (dayOffset <= 6) weeks[0].total += amt;
    else if (dayOffset <= 13) weeks[1].total += amt;
    else if (dayOffset <= 20) weeks[2].total += amt;
    else weeks[3].total += amt;
  });

  weeklyContainer.innerHTML = weeks.map(w => {
    const pct = totalMonthExpense > 0 ? Math.round((w.total / totalMonthExpense) * 100) : 0;
    return `
      <div class="p-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 space-y-1">
        <div class="flex items-center justify-between text-[11px]">
          <span class="font-bold text-slate-800">${w.label}</span>
          <span class="text-[10px] text-slate-400 font-medium">${w.range}</span>
        </div>
        <div class="text-xs sm:text-sm font-black text-slate-900">${formatMoneyDisplay(w.total, dashPrivacy.expense)}</div>
        <div class="w-full bg-slate-200 h-1 rounded-full overflow-hidden">
          <div class="bg-emerald-600 h-full" style="width: ${pct}%"></div>
        </div>
        <div class="text-[9px] text-slate-400 text-right font-medium">${pct}% pengeluaran</div>
      </div>
    `;
  }).join('');

  setTimeout(syncHabitTrackerHeight, 50);
}

// ==================== BUKA POP-UP RINCIAN HARIAN / BULANAN SAAT KALENDER DIKLIK ====================
function openCalendarDateDrillDown(dateStr) {
  showChartDrillDownModal(buildAnalysisDrillDownParams({
    date: dateStr,
    type: 'ALL',
    category: 'ALL'
  }));
}

function openCalendarMonthDrillDown(monthStr) {
  const useCycle = typeof isCustomPaydayCycleActive === 'function'
    ? isCustomPaydayCycleActive()
    : (typeof getCustomPaydayDate === 'function' && getCustomPaydayDate() > 1);
  showChartDrillDownModal(buildAnalysisDrillDownParams({
    month: monthStr,
    type: 'ALL',
    category: 'ALL',
    useReportingCycle: useCycle
  }));
}

// ==================== PELACAK KEBIASAAN FREKUENSI INTERAKTIF (> 1x & TOP 5 EXPAND) ====================
let isHabitTrackerExpanded = false; // Status apakah daftar sedang dibuka penuh

function toggleHabitTrackerExpand() {
  isHabitTrackerExpanded = !isHabitTrackerExpanded;

  let filterPrefix = '';
  if (analysisScope === 'month') {
    filterPrefix = document.getElementById('analysis-month-picker')?.value || dashboardSelectedMonth;
  } else {
    filterPrefix = document.getElementById('analysis-year-picker')?.value || String(curYear);
  }
  const basePeriodTxs = (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('analysis') : transactions).filter(t => t.date && (typeof isDateInReportingPeriod === 'function'
    ? isDateInReportingPeriod(t.date, filterPrefix)
    : t.date.startsWith(filterPrefix)));
  const periodTxs = getAnalysisFilteredTransactions(basePeriodTxs);

  renderAnalysisHabitTracker(periodTxs);
  lucide.createIcons();
}

// ==================== PELACAK KEBIASAAN FREKUENSI (> 1x, PAS 4 ITEM DENGAN SCROLL) ====================
// ==================== KUNCI TINGGI OTOMATIS SEJAJAR DENGAN KALENDER ====================
function syncHabitTrackerHeight() {
  const calCard = document.getElementById('ana-calendar-card');
  const habitCard = document.getElementById('ana-habit-card');
  const habitList = document.getElementById('ana-top-frequency-list');
  const habitHeader = document.getElementById('ana-habit-header');

  if (!calCard || !habitList || !habitCard) return;

  // Pada layar PC / Desktop (lebar >= 1024px)
  if (window.innerWidth >= 1024) {
    // 1. Ambil tinggi riil kartu kalender di sebelah kiri
    const calHeight = calCard.offsetHeight;
    const headerHeight = habitHeader ? habitHeader.offsetHeight : 65;

    // 2. Kunci tinggi maksimal daftar agar tidak melebihi kalender (dikurangi header & padding 48px)
    const availableHeight = Math.max(180, calHeight - headerHeight - 60);

    habitCard.style.height = calHeight + 'px';
    habitList.style.maxHeight = availableHeight + 'px';
    habitList.style.height = 'auto';
  } else {
    // Pada layar HP / Mobile: kembalikan ke tinggi ringkas bawaan
    habitCard.style.height = 'auto';
    habitList.style.maxHeight = '350px';
    habitList.style.height = 'auto';
  }
}

// Pasang listener resize agar saat ukuran jendela browser diubah, tinggi langsung menyesuaikan (dibatasi per frame)
let habitResizeRafId = null;
window.addEventListener('resize', () => {
  if (habitResizeRafId) return;
  habitResizeRafId = requestAnimationFrame(() => {
    habitResizeRafId = null;
    syncHabitTrackerHeight();
  });
});
	
function renderAnalysisHabitTracker(periodTxs) {
  const container = document.getElementById('ana-top-frequency-list');
  const badgeCount = document.getElementById('ana-habit-count-badge');
  const subEl = document.getElementById('ana-habit-subtitle');
  if (!container) return;

  const isYear = (analysisScope === 'year');

  const subcatStats = {};
  periodTxs.filter(t => t.type === 'expense').forEach(t => {
    getTxCategoryEntries(t).forEach(en => {
      const sub = (en.subcategory || '').trim();
      if (!sub) return;
      if (!subcatStats[sub]) {
        subcatStats[sub] = { count: 0, total: 0, catId: en.categoryId };
      }
      subcatStats[sub].count++;
      subcatStats[sub].total += en.amount;
    });
  });

  // Filter hanya yang frekuensinya lebih dari 1x (> 1); pada mode tahunan dibatasi maksimal 20 item tertinggi
  let sorted = Object.keys(subcatStats)
    .filter(sub => subcatStats[sub].count > 1)
    .map(sub => ({
      name: sub,
      count: subcatStats[sub].count,
      total: subcatStats[sub].total,
      avgTicket: subcatStats[sub].total / subcatStats[sub].count
    }))
    .sort((a, b) => b.count - a.count || b.total - a.total);

  if (isYear) {
    sorted = sorted.slice(0, 20);
  }

  if (badgeCount) {
    badgeCount.textContent = isYear ? `Top ${sorted.length} (Maks. 20)` : `${sorted.length} Subkategori`;
  }
  if (subEl) {
    subEl.textContent = isYear
      ? 'Maksimal 20 subkategori berulang terbanyak sepanjang tahun ini.'
      : 'Subkategori berulang terbanyak dalam periode ini.';
  }

  if (sorted.length === 0) {
    container.innerHTML = `<div class="py-12 text-center text-slate-400 text-xs italic">Belum ada pengeluaran berulang (&gt; 1x) bersubkategori di periode ini.</div>`;
    return;
  }

  const hintText = isYear ? 'Ketuk untuk menandai bulan di kalender' : 'Ketuk untuk menandai tanggal di kalender';

  // Tampilkan seluruh item dalam scrollable container (tertampil nyaman 4 item sekaligus)
  container.innerHTML = sorted.map((item, idx) => {
    const isSelected = (activeHighlightedHabitItem && activeHighlightedHabitItem.toLowerCase() === item.name.toLowerCase());

    return `
      <div data-habit-name="${escapeHtml(item.name)}" onclick="toggleHabitHighlight(this.getAttribute('data-habit-name'))" class="p-3 rounded-xl border cursor-pointer select-none transition-all ${
        isSelected 
          ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-500 shadow-sm' 
          : 'bg-slate-50 border-slate-200/80 hover:bg-slate-100 hover:border-slate-300'
      } space-y-1">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold ${isSelected ? 'text-amber-950 font-black' : 'text-slate-800'} flex items-center gap-1.5 truncate">
            <span>#${idx + 1} ${escapeHtml(item.name)}</span>
            ${isSelected ? '<span class="text-[9px] bg-amber-500 text-white px-1.5 py-0.2 rounded-md font-extrabold uppercase shrink-0">Disorot</span>' : ''}
          </span>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${isSelected ? 'bg-amber-200 text-amber-950' : 'bg-amber-100 text-amber-800'}">${item.count}x Transaksi</span>
        </div>

        <div class="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
          <span>Total: <strong>${formatMoneyDisplay(item.total, dashPrivacy.expense)}</strong></span>
          <span>Rata-rata: <strong>${formatMoneyDisplay(item.avgTicket, dashPrivacy.expense)}</strong>/trx</span>
        </div>

        <div class="text-[10px] text-slate-400 flex items-center justify-between pt-0.5 border-t ${isSelected ? 'border-amber-200 text-amber-800 font-semibold' : 'border-slate-200/60'}">
          <span>${isSelected ? 'Klik lagi untuk melepas tanda' : hintText}</span>
          <i data-lucide="${isSelected ? 'check-circle-2' : 'crosshair'}" class="w-3.5 h-3.5 ${isSelected ? 'text-amber-600' : 'text-slate-400'}"></i>
        </div>
      </div>
    `;
  }).join('');
  lucide.createIcons();

  setTimeout(syncHabitTrackerHeight, 50);
}

// ==================== DATA ANALISA TERSTRUKTUR UNTUK EKSPOR EXCEL & PDF ====================
function computeAnalysisReportData(scope, filterPrefix) {
  const isYear = (scope === 'year');
  const paydaySpec = typeof getCustomPaydaySpec === 'function' ? getCustomPaydaySpec() : null;
  const useCycle = paydaySpec ? paydaySpec.isCustom : (typeof getCustomPaydayDate === 'function' && getCustomPaydayDate() > 1);
  const periodTxs = (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('analysis') : transactions).filter(t => t.date && (typeof isDateInReportingPeriod === 'function'
    ? isDateInReportingPeriod(t.date, filterPrefix, paydaySpec)
    : t.date.startsWith(filterPrefix)));

  let totalInflow = 0, totalOutflow = 0;
  let fixedIncome = 0, dynamicIncome = 0;
  let fixedExpense = 0, periodicExpense = 0, dynamicExpense = 0;
  let totalTransferAdminFee = 0;

  const expCatSums = {}, incCatSums = {};
  const expCatCounts = {}, incCatCounts = {};
  const expSubSums = {}, incSubSums = {};
  const expSubCounts = {}, incSubCounts = {};
  const dailyExpenseMap = {};
  const monthlyExpenseMap = {};
  const subcatFreqMap = {};
  const tagMap = new Map();

  periodTxs.forEach(t => {
    const amt = parseFloat(t.amount) || 0;
    const fee = parseFloat(t.adminFee) || 0;

    normalizeTxTags(t.tags).forEach(tag => {
      const k = tag.toLowerCase();
      if (!tagMap.has(k)) tagMap.set(k, { name: tag, count: 0, totalIn: 0, totalOut: 0 });
      const tg = tagMap.get(k);
      tg.count++;
      if (t.type === 'income') tg.totalIn += amt;
      else if (t.type === 'expense') tg.totalOut += amt;
      else if (t.type === 'transfer' && fee > 0) tg.totalOut += fee;
    });

    if (t.type === 'income') {
      totalInflow += amt;
      const entries = getTxCategoryEntries(t);
      let allocated = 0;
      const seenCatInTx = new Set();
      entries.forEach(en => {
        const cat = resolveEffectiveTxCategory('income', en.categoryId);
        const cls = cat?.expenseClass || 'dynamic';
        const catId = cat ? cat.id : en.categoryId;
        const subKey = (en.subcategory && en.subcategory.trim()) ? en.subcategory.trim() : 'Tanpa Subkategori';

        if (cls === 'fixed') fixedIncome += en.amount;
        else dynamicIncome += en.amount;
        allocated += en.amount;

        incCatSums[catId] = (incCatSums[catId] || 0) + en.amount;
        if (!seenCatInTx.has(catId)) {
          incCatCounts[catId] = (incCatCounts[catId] || 0) + 1;
          seenCatInTx.add(catId);
        }
        if (!incSubSums[catId]) incSubSums[catId] = {};
        if (!incSubCounts[catId]) incSubCounts[catId] = {};
        incSubSums[catId][subKey] = (incSubSums[catId][subKey] || 0) + en.amount;
        incSubCounts[catId][subKey] = (incSubCounts[catId][subKey] || 0) + 1;
      });
      if (amt > allocated) dynamicIncome += (amt - allocated);
    } else if (t.type === 'expense') {
      totalOutflow += amt;
      const entries = getTxCategoryEntries(t);
      let allocated = 0;
      const seenCatInTx = new Set();
      entries.forEach(en => {
        const cat = resolveEffectiveTxCategory('expense', en.categoryId);
        const cls = cat?.expenseClass || 'dynamic';
        const catId = cat ? cat.id : en.categoryId;
        const subKey = (en.subcategory && en.subcategory.trim()) ? en.subcategory.trim() : 'Tanpa Subkategori';

        if (cls === 'fixed') fixedExpense += en.amount;
        else if (cls === 'periodic') periodicExpense += en.amount;
        else dynamicExpense += en.amount;
        allocated += en.amount;

        expCatSums[catId] = (expCatSums[catId] || 0) + en.amount;
        if (!seenCatInTx.has(catId)) {
          expCatCounts[catId] = (expCatCounts[catId] || 0) + 1;
          seenCatInTx.add(catId);
        }
        if (!expSubSums[catId]) expSubSums[catId] = {};
        if (!expSubCounts[catId]) expSubCounts[catId] = {};
        expSubSums[catId][subKey] = (expSubSums[catId][subKey] || 0) + en.amount;
        expSubCounts[catId][subKey] = (expSubCounts[catId][subKey] || 0) + 1;

        if (en.subcategory && en.subcategory.trim()) {
          const subTrim = en.subcategory.trim();
          if (!subcatFreqMap[subTrim]) subcatFreqMap[subTrim] = { name: subTrim, count: 0, total: 0 };
          subcatFreqMap[subTrim].count++;
          subcatFreqMap[subTrim].total += en.amount;
        }
      });
      if (amt > allocated) dynamicExpense += (amt - allocated);

      if (t.date) {
        dailyExpenseMap[t.date] = (dailyExpenseMap[t.date] || 0) + amt;
        const mKey = (useCycle && typeof getReportingPeriodForDate === 'function')
          ? getReportingPeriodForDate(t.date, paydaySpec)
          : t.date.slice(0, 7);
        monthlyExpenseMap[mKey] = (monthlyExpenseMap[mKey] || 0) + amt;
      }
    } else if (t.type === 'transfer' && fee > 0) {
      totalOutflow += fee;
      dynamicExpense += fee;
      totalTransferAdminFee += fee;
      if (t.date) {
        dailyExpenseMap[t.date] = (dailyExpenseMap[t.date] || 0) + fee;
        const mKey = (useCycle && typeof getReportingPeriodForDate === 'function')
          ? getReportingPeriodForDate(t.date, paydaySpec)
          : t.date.slice(0, 7);
        monthlyExpenseMap[mKey] = (monthlyExpenseMap[mKey] || 0) + fee;
      }
    }
  });

  const netCashFlow = totalInflow - totalOutflow;
  const savingRatio = totalInflow > 0 ? ((netCashFlow / totalInflow) * 100) : 0;

  let savingStatus = 'Defisit';
  if (savingRatio >= 30) savingStatus = 'Sangat Sehat';
  else if (savingRatio >= 20) savingStatus = 'Sehat';
  else if (savingRatio >= 10) savingStatus = 'Cukup';
  else if (savingRatio >= 0) savingStatus = 'Waspada (<10%)';

  // Perbandingan MoM & YoY
  const cmpPrefixes = getPreviousPeriodPrefixes(scope, filterPrefix);
  const momSummary = cmpPrefixes.momPrefix ? computePeriodCashflowSummary(cmpPrefixes.momPrefix) : null;
  const yoySummary = cmpPrefixes.yoyPrefix ? computePeriodCashflowSummary(cmpPrefixes.yoyPrefix) : null;
  const buildCompareMetrics = (prev) => {
    if (!prev || prev.txCount === 0) return null;
    const calcPct = (c, p) => Math.abs(p) > 0 ? ((c - p) / Math.abs(p)) * 100 : (c !== 0 ? (c > 0 ? 100 : -100) : 0);
    return {
      prefix: prev.prefix,
      totalInflow: prev.totalInflow,
      totalOutflow: prev.totalOutflow,
      netCashFlow: prev.netCashFlow,
      savingRatio: prev.savingRatio,
      inflowDiff: totalInflow - prev.totalInflow,
      inflowPct: calcPct(totalInflow, prev.totalInflow),
      outflowDiff: totalOutflow - prev.totalOutflow,
      outflowPct: calcPct(totalOutflow, prev.totalOutflow),
      netDiff: netCashFlow - prev.netCashFlow,
      netPct: calcPct(netCashFlow, prev.netCashFlow),
      savingDiffPts: savingRatio - prev.savingRatio
    };
  };
  const comparison = {
    momLabel: cmpPrefixes.momLabel,
    yoyLabel: cmpPrefixes.yoyLabel,
    mom: buildCompareMetrics(momSummary),
    yoy: buildCompareMetrics(yoySummary)
  };

  // Dana Darurat (Strictly Likuid)
  const liquidAccIds = new Set(
    accounts.filter(a => ['Bank', 'E-Wallet', 'Cash'].includes(a.type)).map(a => a.id)
  );
  let totalLiquidAssets = 0;
  accounts.forEach(a => {
    if (liquidAccIds.has(a.id)) totalLiquidAssets += (parseFloat(a.initialBalance) || 0);
  });
  (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('analysis') : transactions).forEach(tx => {
    const amt = parseFloat(tx.amount) || 0;
    const fee = parseFloat(tx.adminFee) || 0;
    if (tx.type === 'income' && liquidAccIds.has(tx.accountId)) totalLiquidAssets += amt;
    else if (tx.type === 'expense' && liquidAccIds.has(tx.accountId)) totalLiquidAssets -= amt;
    else if (tx.type === 'transfer') {
      if (liquidAccIds.has(tx.accountId)) totalLiquidAssets -= (amt + fee);
      if (liquidAccIds.has(tx.toAccountId)) totalLiquidAssets += amt;
    }
  });

  const targetYearNum = parseInt(filterPrefix.split('-')[0]) || curYear;
  const elapsedMonths = isYear
    ? Math.max(1, (typeof getElapsedReportingPeriodsCount === 'function' ? getElapsedReportingPeriodsCount(targetYearNum, paydaySpec) : getElapsedMonthsCount(targetYearNum)))
    : 1;
  const rawMandatoryBase = (fixedExpense + periodicExpense) || totalOutflow;
  const hasMandatoryCost = rawMandatoryBase > 0;
  const mandatoryMonthlyCost = hasMandatoryCost ? (rawMandatoryBase / elapsedMonths) : 0;
  const survivalMonths = hasMandatoryCost ? Math.max(0, (totalLiquidAssets / mandatoryMonthlyCost)) : 0;
  let emergencyStatus = hasMandatoryCost ? 'Kritis (< 1 Bulan)' : 'Belum Ada Pengeluaran';
  if (hasMandatoryCost) {
    if (survivalMonths >= 6) emergencyStatus = 'Sangat Kuat (Ideal)';
    else if (survivalMonths >= 3) emergencyStatus = 'Sehat & Cukup';
    else if (survivalMonths >= 1) emergencyStatus = 'Perlu Waspada';
  }

  // Frekuensi tertinggi (> 1x), max 20 untuk tahunan
  let topFrequencies = Object.values(subcatFreqMap)
    .filter(item => item.count > 1)
    .map(item => ({ ...item, avgTicket: item.total / item.count }))
    .sort((a, b) => b.count - a.count || b.total - a.total);
  if (isYear) topFrequencies = topFrequencies.slice(0, 20);

  // Top 5 & Anomali (Split-aware)
  const expenseTxs = periodTxs.filter(t => t.type === 'expense');
  const top5Expenses = [...expenseTxs]
    .sort((a, b) => parseFloat(b.amount) - parseFloat(a.amount))
    .slice(0, 5)
    .map(tx => {
      const isSplit = Array.isArray(tx.splits) && tx.splits.length >= 2;
      const catLabel = isSplit
        ? `Split (${tx.splits.length} Kategori)`
        : (resolveEffectiveTxCategory('expense', tx.categoryId)?.name || 'Kategori');
      return {
        date: tx.date,
        note: tx.note || catLabel,
        category: catLabel,
        amount: parseFloat(tx.amount) || 0,
        pctOfOutflow: totalOutflow > 0 ? ((parseFloat(tx.amount) / totalOutflow) * 100) : 0
      };
    });

  const histCatTotals = {};
  const histCatCounts = {};
  (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('analysis') : transactions).forEach(t => {
    if (t.type !== 'expense') return;
    getTxCategoryEntries(t).forEach(en => {
      const cat = resolveEffectiveTxCategory('expense', en.categoryId);
      const cid = cat ? cat.id : en.categoryId;
      histCatTotals[cid] = (histCatTotals[cid] || 0) + en.amount;
      histCatCounts[cid] = (histCatCounts[cid] || 0) + 1;
    });
  });
  const categoryAverages = {};
  Object.keys(histCatTotals).forEach(cid => {
    categoryAverages[cid] = histCatCounts[cid] > 0 ? (histCatTotals[cid] / histCatCounts[cid]) : 0;
  });

  const abnormalExpenses = [];
  expenseTxs.forEach(tx => {
    let best = null;
    getTxCategoryEntries(tx).forEach(en => {
      const cat = resolveEffectiveTxCategory('expense', en.categoryId);
      const cid = cat ? cat.id : en.categoryId;
      const avg = categoryAverages[cid] || 0;
      if (avg > 0 && en.amount > (2.5 * avg) && en.amount >= 150000) {
        const ratio = en.amount / avg;
        if (!best || ratio > best.ratio) {
          const catName = cat?.name || 'Kategori';
          best = {
            date: tx.date,
            note: tx.note || catName,
            category: catName,
            amount: en.amount,
            avgCategory: avg,
            ratio
          };
        }
      }
    });
    if (best) abnormalExpenses.push(best);
  });

  // Evaluasi & Cashflow blocks (Mingguan vs Kuartalan)
  let periodLabel = '';
  let evalStats = {};
  let cashflowBlocks = [];
  let monthlyBreakdown12 = [];
  let yearlyCatAverages = [];

  if (isYear) {
    const yRange = typeof getReportingYearRange === 'function' ? getReportingYearRange(targetYearNum, paydaySpec) : null;
    periodLabel = yRange && yRange.isCustomCycle
      ? `Tahun ${targetYearNum} (${yRange.shortRangeLabel})`
      : `Tahun ${targetYearNum}`;
    const isLeapYear = (targetYearNum % 4 === 0 && targetYearNum % 100 !== 0) || (targetYearNum % 400 === 0);
    const daysInYear = yRange ? yRange.daysInPeriod : (isLeapYear ? 366 : 365);
    const activeSpendDays = Object.keys(dailyExpenseMap).length;
    const noSpendDays = Math.max(0, daysInYear - activeSpendDays);

    let peakMonthKey = '', peakMonthAmount = 0;
    Object.keys(monthlyExpenseMap).forEach(mKey => {
      if (monthlyExpenseMap[mKey] > peakMonthAmount) {
        peakMonthAmount = monthlyExpenseMap[mKey];
        peakMonthKey = mKey;
      }
    });
    const peakLabel = peakMonthAmount > 0
      ? `${monthNamesID[(parseInt(peakMonthKey.split('-')[1], 10) || 1) - 1]} ${peakMonthKey.split('-')[0] || targetYearNum}`
      : 'Belum Ada';
    const activeMonthsCount = Object.keys(monthlyExpenseMap).length;

    evalStats = {
      noSpendLabel: `${noSpendDays} / ${daysInYear} Hari (${Math.round((noSpendDays / daysInYear) * 100)}%)`,
      peakLabel,
      peakAmount: peakMonthAmount,
      avgActiveLabel: `${formatCurrency(activeMonthsCount > 0 ? Math.round(totalOutflow / activeMonthsCount) : 0)}/bln (${activeMonthsCount} bln aktif)`
    };

    const qTotals = [0, 0, 0, 0];
    Object.keys(monthlyExpenseMap).forEach(mKey => {
      const mNum = parseInt(mKey.split('-')[1], 10);
      if (mNum <= 3) qTotals[0] += monthlyExpenseMap[mKey];
      else if (mNum <= 6) qTotals[1] += monthlyExpenseMap[mKey];
      else if (mNum <= 9) qTotals[2] += monthlyExpenseMap[mKey];
      else qTotals[3] += monthlyExpenseMap[mKey];
    });
    cashflowBlocks = [
      { label: 'Kuartal 1 (Jan–Mar)', total: qTotals[0], pct: totalOutflow > 0 ? (qTotals[0] / totalOutflow) * 100 : 0 },
      { label: 'Kuartal 2 (Apr–Jun)', total: qTotals[1], pct: totalOutflow > 0 ? (qTotals[1] / totalOutflow) * 100 : 0 },
      { label: 'Kuartal 3 (Jul–Sep)', total: qTotals[2], pct: totalOutflow > 0 ? (qTotals[2] / totalOutflow) * 100 : 0 },
      { label: 'Kuartal 4 (Okt–Des)', total: qTotals[3], pct: totalOutflow > 0 ? (qTotals[3] / totalOutflow) * 100 : 0 }
    ];

    for (let m = 1; m <= 12; m++) {
      const mKey = `${targetYearNum}-${String(m).padStart(2, '0')}`;
      let mIn = 0, mOut = 0, mCount = 0;
      periodTxs.filter(t => t.date && (typeof isDateInReportingPeriod === 'function' ? isDateInReportingPeriod(t.date, mKey, paydaySpec) : t.date.startsWith(mKey))).forEach(t => {
        mCount++;
        const amt = parseFloat(t.amount) || 0;
        if (t.type === 'income') mIn += amt;
        else if (t.type === 'expense') mOut += amt;
        else if (t.type === 'transfer') mOut += (parseFloat(t.adminFee) || 0);
      });
      monthlyBreakdown12.push({ monthName: monthNamesID[m - 1], txCount: mCount, inSum: mIn, outSum: mOut, net: mIn - mOut });
    }

    const yearCatMap = {};
    periodTxs.forEach(tx => {
      if (tx.type === 'transfer') return;
      getTxCategoryEntries(tx).forEach(en => {
        const cat = resolveEffectiveTxCategory(tx.type, en.categoryId);
        const cid = cat ? cat.id : en.categoryId;
        yearCatMap[cid] = (yearCatMap[cid] || 0) + en.amount;
      });
    });

    yearlyCatAverages = categories.map(c => {
      const totalCatSpend = yearCatMap[c.id] || 0;
      return { name: c.name, type: c.type, total: totalCatSpend, avgMonthly: totalCatSpend / elapsedMonths };
    }).filter(c => c.total > 0).sort((a, b) => b.total - a.total);
  } else {
    const parts = filterPrefix.split('-').map(Number);
    const y = parts[0] || curYear;
    const m = parts[1] || parseInt(curMonth);
    const pRange = typeof getReportingPeriodRange === 'function' ? getReportingPeriodRange(filterPrefix, paydaySpec) : null;
    const daysInMonth = pRange ? pRange.daysInPeriod : new Date(y, m, 0).getDate();
    periodLabel = pRange && pRange.isCustomCycle
      ? `${monthNamesID[m - 1]} ${y} (${pRange.shortRangeLabel})`
      : `${monthNamesID[m - 1]} ${y}`;

    const activeSpendDays = Object.keys(dailyExpenseMap).length;
    const noSpendDays = Math.max(0, daysInMonth - activeSpendDays);
    let peakDateStr = '', peakAmount = 0;
    Object.keys(dailyExpenseMap).forEach(d => {
      if (dailyExpenseMap[d] > peakAmount) {
        peakAmount = dailyExpenseMap[d];
        peakDateStr = d;
      }
    });
    const peakLabel = peakAmount > 0
      ? new Date(peakDateStr + 'T00:00:00').toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' })
      : 'Belum Ada';

    evalStats = {
      noSpendLabel: `${noSpendDays} / ${daysInMonth} Hari (${Math.round((noSpendDays / daysInMonth) * 100)}%)`,
      peakLabel,
      peakAmount,
      avgActiveLabel: `${formatCurrency(activeSpendDays > 0 ? Math.round(totalOutflow / activeSpendDays) : 0)}/hari (${activeSpendDays} hari aktif)`
    };

    const wTotals = [0, 0, 0, 0];
    const startObj = pRange ? parseLocalDate(pRange.startDate) : new Date(y, m - 1, 1);
    startObj.setHours(0, 0, 0, 0);
    Object.keys(dailyExpenseMap).forEach(dStr => {
      const dObj = parseLocalDate(dStr);
      const dayOffset = Math.floor((dObj.getTime() - startObj.getTime()) / 86400000) + 1;
      if (dayOffset <= 7) wTotals[0] += dailyExpenseMap[dStr];
      else if (dayOffset <= 14) wTotals[1] += dailyExpenseMap[dStr];
      else if (dayOffset <= 21) wTotals[2] += dailyExpenseMap[dStr];
      else wTotals[3] += dailyExpenseMap[dStr];
    });
    const fmtBlockRange = (fromOffset, toOffset) => {
      if (!pRange || !pRange.isCustomCycle) {
        return `Tgl ${fromOffset}–${toOffset}`;
      }
      const d1 = new Date(startObj.getTime());
      d1.setDate(d1.getDate() + fromOffset - 1);
      const d2 = new Date(startObj.getTime());
      d2.setDate(d2.getDate() + Math.min(toOffset, daysInMonth) - 1);
      return `${d1.getDate()} ${monthShortID[d1.getMonth()]}–${d2.getDate()} ${monthShortID[d2.getMonth()]}`;
    };
    cashflowBlocks = [
      { label: `Minggu 1 (${fmtBlockRange(1, 7)})`, total: wTotals[0], pct: totalOutflow > 0 ? (wTotals[0] / totalOutflow) * 100 : 0 },
      { label: `Minggu 2 (${fmtBlockRange(8, 14)})`, total: wTotals[1], pct: totalOutflow > 0 ? (wTotals[1] / totalOutflow) * 100 : 0 },
      { label: `Minggu 3 (${fmtBlockRange(15, 21)})`, total: wTotals[2], pct: totalOutflow > 0 ? (wTotals[2] / totalOutflow) * 100 : 0 },
      { label: `Minggu 4+ (${fmtBlockRange(22, daysInMonth)})`, total: wTotals[3], pct: totalOutflow > 0 ? (wTotals[3] / totalOutflow) * 100 : 0 }
    ];
  }

  const expenseCategories = categories
    .filter(c => c.type === 'expense' && (expCatSums[c.id] || 0) > 0)
    .map(c => ({
      name: c.name,
      count: expCatCounts[c.id] || 0,
      total: expCatSums[c.id] || 0,
      pct: totalOutflow > 0 ? ((expCatSums[c.id] / totalOutflow) * 100) : 0,
      subcategories: Object.keys(expSubSums[c.id] || {})
        .map(sk => ({ name: sk, count: expSubCounts[c.id]?.[sk] || 0, total: expSubSums[c.id][sk] }))
        .sort((a, b) => b.total - a.total)
    }))
    .sort((a, b) => b.total - a.total);

  const incomeCategories = categories
    .filter(c => c.type === 'income' && (incCatSums[c.id] || 0) > 0)
    .map(c => ({
      name: c.name,
      count: incCatCounts[c.id] || 0,
      total: incCatSums[c.id] || 0,
      pct: totalInflow > 0 ? ((incCatSums[c.id] / totalInflow) * 100) : 0,
      subcategories: Object.keys(incSubSums[c.id] || {})
        .map(sk => ({ name: sk, count: incSubCounts[c.id]?.[sk] || 0, total: incSubSums[c.id][sk] }))
        .sort((a, b) => b.total - a.total)
    }))
    .sort((a, b) => b.total - a.total);

  const tagBreakdown = Array.from(tagMap.values()).sort((a, b) => (b.totalOut + b.totalIn) - (a.totalOut + a.totalIn) || b.count - a.count);

  const goalsList = (typeof savingsGoals !== 'undefined' && Array.isArray(savingsGoals)) ? savingsGoals : [];
  const totalGoalsTarget = goalsList.reduce((s, g) => s + (parseFloat(g.targetAmount) || 0), 0);
  const totalGoalsSaved = goalsList.reduce((s, g) => s + (parseFloat(g.currentAmount) || 0), 0);
  const savingsGoalsSummary = {
    count: goalsList.length,
    totalTarget: totalGoalsTarget,
    totalSaved: totalGoalsSaved,
    overallPct: totalGoalsTarget > 0 ? Math.min(100, (totalGoalsSaved / totalGoalsTarget) * 100) : 0,
    items: goalsList.map(g => {
      const t = parseFloat(g.targetAmount) || 0;
      const c = parseFloat(g.currentAmount) || 0;
      return {
        name: g.name,
        targetAmount: t,
        currentAmount: c,
        pct: t > 0 ? Math.min(100, (c / t) * 100) : 0,
        deadlineDate: g.deadlineDate || ''
      };
    })
  };

  const invList = (typeof investmentAssets !== 'undefined' && Array.isArray(investmentAssets)) ? investmentAssets : [];
  const totalInvCost = invList.reduce((s, a) => s + (parseFloat(a.initialValue) || 0), 0);
  const totalInvCur = invList.reduce((s, a) => s + (parseFloat(a.currentValue) || 0), 0);
  const totalInvGain = totalInvCur - totalInvCost;
  const investmentSummary = {
    count: invList.length,
    totalCost: totalInvCost,
    totalCurrent: totalInvCur,
    gain: totalInvGain,
    gainPct: totalInvCost > 0 ? ((totalInvGain / totalInvCost) * 100) : 0,
    items: invList.map(a => {
      const iv = parseFloat(a.initialValue) || 0;
      const cv = parseFloat(a.currentValue) || 0;
      const g = cv - iv;
      return {
        name: a.name,
        assetType: a.assetType || 'Lainnya',
        units: a.units || '',
        initialValue: iv,
        currentValue: cv,
        gain: g,
        gainPct: iv > 0 ? ((g / iv) * 100) : 0
      };
    })
  };

  return {
    scope,
    isYear,
    filterPrefix,
    periodLabel,
    txCount: periodTxs.length,
    totalInflow,
    totalOutflow,
    netCashFlow,
    savingRatio,
    savingStatus,
    fixedIncome,
    dynamicIncome,
    fixedExpense,
    periodicExpense,
    dynamicExpense,
    fixedPct: totalOutflow > 0 ? (fixedExpense / totalOutflow) * 100 : 0,
    periodicPct: totalOutflow > 0 ? (periodicExpense / totalOutflow) * 100 : 0,
    dynamicPct: totalOutflow > 0 ? (dynamicExpense / totalOutflow) * 100 : 0,
    totalTransferAdminFee,
    totalLiquidAssets,
    mandatoryMonthlyCost,
    survivalMonths,
    emergencyStatus,
    evalStats,
    cashflowBlocks,
    monthlyBreakdown12,
    yearlyCatAverages,
    expenseCategories,
    incomeCategories,
    topFrequencies,
    top5Expenses,
    abnormalExpenses,
    comparison,
    tagBreakdown,
    savingsGoalsSummary,
    investmentSummary
  };
}
