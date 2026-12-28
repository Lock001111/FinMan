// ==================== Transactions View, Filters, Pagination, Searchable Select & CRUD ====================

// ==================== TRANSACTIONS VIEW ====================
	function togglePeriodFilter() {
  const isAllTime = document.getElementById('filter-all-time')?.checked;
  const monthWrapper = document.getElementById('month-selector-wrapper');
  if (monthWrapper) {
    if (isAllTime) monthWrapper.classList.add('opacity-40', 'pointer-events-none');
    else monthWrapper.classList.remove('opacity-40', 'pointer-events-none');
  }
  allTimeCurrentPage = 1;
  updateDynamicTransactionFilters();
  renderTransactions();
}

function stepFilterMonth(step) {
  const input = document.getElementById('filter-month');
  if (!input || !input.value) return;
  const parts = input.value.split('-').map(Number);
  const d = new Date(parts[0] || curYear, (parts[1] || 1) - 1 + step, 1);
  input.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  allTimeCurrentPage = 1;
  updateDynamicTransactionFilters();
  renderTransactions();
}

function resetTransactionFilterToCurrent() {
  const chk = document.getElementById('filter-all-time');
  if (chk) chk.checked = false;
  togglePeriodFilter();
  setVal('filter-month', typeof getCurrentReportingMonthStr === 'function' ? getCurrentReportingMonthStr() : `${curYear}-${curMonth}`);
  allTimeCurrentPage = 1;
  updateDynamicTransactionFilters();
  renderTransactions();
}

function resetTransactionFilters() {
  if (typeof isDrillDownFilter !== 'undefined' && isDrillDownFilter) {
    isDrillDownFilter = false;
    drillDownSpecificDate = null;
    drillDownYearPrefix = null;
    drillDownUseReportingCycle = false;
    drillDownMonthCyclePrefix = null;

    const banner = document.getElementById('drilldown-banner');
    if (banner) banner.classList.add('hidden');

    const defaultMonth = (typeof dashboardSelectedMonth !== 'undefined' && dashboardSelectedMonth)
      ? dashboardSelectedMonth
      : (typeof getCurrentReportingMonthStr === 'function' ? getCurrentReportingMonthStr() : `${curYear}-${curMonth}`);
    setVal('filter-month', defaultMonth);

    const chkAllTime = document.getElementById('filter-all-time');
    if (chkAllTime) chkAllTime.checked = false;
    const monthWrapper = document.getElementById('month-selector-wrapper');
    if (monthWrapper) monthWrapper.classList.remove('opacity-40', 'pointer-events-none');
  }

  setVal('filter-search', '');
  setVal('filter-amount-op', 'ALL');
  setVal('filter-amount-val', '');

  // Reset semua searchable dropdown ke nilai 'ALL'
  const filterKeys = ['filter-account', 'filter-category', 'filter-subcategory', 'filter-type', 'filter-expense-class', 'filter-tag'];
  filterKeys.forEach(k => {
    const hiddenInput = document.getElementById(k);
    if (hiddenInput) hiddenInput.value = 'ALL';
    const opt = (searchableFilterData[k] || []).find(o => o.value === 'ALL');
    if (opt) setSearchableFilterDisplay(k, opt.label);
  });

  allTimeCurrentPage = 1;
  updateDynamicTransactionFilters();
  renderTransactions();
}
	
	// ==================== STATE PAGINASI SEMUA WAKTU ====================
let allTimeCurrentPage = 1;
let allTimePageSize = 25; // Pilihan: 25, 50, 100

// Data opsi dropdown pencarian
const searchableFilterData = {
  'filter-account': [],
  'filter-category': [],
  'filter-subcategory': [],
  'filter-type': [
    { value: 'ALL', label: 'Semua Tipe' },
    { value: 'expense', label: 'Pengeluaran' },
    { value: 'income', label: 'Pemasukan' },
    { value: 'transfer', label: 'Transfer' }
  ],
  'filter-expense-class': [
    { value: 'ALL', label: 'Semua Klasifikasi' },
    { value: 'fixed', label: 'Tetap (Fixed)' },
    { value: 'periodic', label: 'Berkala (Periodic)' },
    { value: 'dynamic', label: 'Dinamis (Dynamic)' }
  ],
  'filter-tag': [
    { value: 'ALL', label: 'Semua Tag' }
  ],
  'trend-category-filter': [],
  'trend-subcategory-filter': [],
  'trend-tag-filter': [
    { value: 'ALL', label: 'Semua Tag' }
  ],
  'ana-filter-type': [
    { value: 'all', label: 'Semua Jenis' },
    { value: 'income', label: 'Pemasukan' },
    { value: 'expense', label: 'Pengeluaran' },
    { value: 'transfer', label: 'Transfer' }
  ],
  'ana-filter-account': [
    { value: '', label: 'Semua Sumber Dana' }
  ],
  'ana-filter-category': [
    { value: '', label: 'Semua Kategori' }
  ],
  'ana-filter-subcategory': [
    { value: '', label: 'Semua Subkategori' }
  ],
  'ana-filter-class': [
    { value: '', label: 'Semua Kelas' },
    { value: 'fixed', label: 'Tetap' },
    { value: 'periodic', label: 'Berkala' },
    { value: 'dynamic', label: 'Dinamis' }
  ]
};

const ALL_SEARCHABLE_FILTER_KEYS = [
  'filter-account', 'filter-category', 'filter-subcategory', 'filter-type', 'filter-expense-class', 'filter-tag',
  'trend-category-filter', 'trend-subcategory-filter', 'trend-tag-filter',
  'ana-filter-type', 'ana-filter-account', 'ana-filter-category', 'ana-filter-subcategory', 'ana-filter-class'
];

const ANALYSIS_SEARCHABLE_FIELD_MAP = {
  'ana-filter-type': 'type',
  'ana-filter-account': 'accountId',
  'ana-filter-category': 'categoryId',
  'ana-filter-subcategory': 'subcategory',
  'ana-filter-class': 'expenseClass'
};

const inlineFilterSearchActive = {};
const inlineFilterActiveIndex = {};
const inlineFilterBlurTimers = {};

function isInlineSearchableFilter(filterId) {
  const el = document.getElementById('label-' + filterId);
  return Boolean(el && el.tagName === 'INPUT');
}

function setSearchableFilterDisplay(filterId, label) {
  const el = document.getElementById('label-' + filterId);
  if (!el) return;
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
    el.value = label || '';
  } else {
    el.textContent = label || '';
  }
}

function syncSearchableFilterDisplay(filterId) {
  const hiddenEl = document.getElementById(filterId);
  const hiddenVal = hiddenEl ? String(hiddenEl.value ?? '') : 'ALL';
  const items = searchableFilterData[filterId] || [];
  const opt = items.find(o => o.value === hiddenVal) || items.find(o => o.value.toLowerCase() === hiddenVal.toLowerCase()) || items[0];
  if (opt) {
    setSearchableFilterDisplay(filterId, opt.label);
  }
}

function positionSearchableDropdown(filterId, dropdown) {
  if (!dropdown) return;
  dropdown.classList.remove('right-0');
  dropdown.classList.add('left-0');

  const wrap = document.getElementById('wrap-' + filterId);
  const parentCard = wrap ? (wrap.closest('.bg-white') || wrap.closest('.searchable-filter-wrap')) : null;
  const boxRight = parentCard ? parentCard.getBoundingClientRect().right : window.innerWidth;
  const boundaryLimit = Math.min(window.innerWidth - 14, boxRight - 10);

  const rect = dropdown.getBoundingClientRect();
  if (rect.right > boundaryLimit) {
    dropdown.classList.remove('left-0');
    dropdown.classList.add('right-0');
  }
}

function getMatchedSearchableFilterItems(filterId, query = '') {
  const items = searchableFilterData[filterId] || [];
  const q = String(query || '').trim().toLowerCase();
  if (!q) return items;

  const matched = items.filter(item => {
    const lbl = item.label.toLowerCase();
    const val = item.value.toLowerCase();
    return lbl.includes(q) || val.includes(q);
  });

  matched.sort((a, b) => {
    const aStarts = a.label.toLowerCase().startsWith(q) ? 0 : 1;
    const bStarts = b.label.toLowerCase().startsWith(q) ? 0 : 1;
    if (aStarts !== bStarts) return aStarts - bStarts;
    return typeof compareLabelsAsc === 'function' ? compareLabelsAsc(a.label, b.label) : a.label.localeCompare(b.label, 'id', { sensitivity: 'base' });
  });
  return matched;
}

// ==================== MESIN SEARCHABLE DROPDOWN ====================
function openInlineFilterDropdown(filterId) {
  if (inlineFilterBlurTimers[filterId]) {
    clearTimeout(inlineFilterBlurTimers[filterId]);
    inlineFilterBlurTimers[filterId] = null;
  }

  const inp = document.getElementById('label-' + filterId);
  if (inp && inp.disabled) return;

  ALL_SEARCHABLE_FILTER_KEYS.forEach(k => {
    if (k !== filterId) {
      const d = document.getElementById('dropdown-' + k);
      if (d && !d.classList.contains('hidden')) {
        d.classList.add('hidden');
        if (isInlineSearchableFilter(k)) {
          inlineFilterSearchActive[k] = false;
          inlineFilterActiveIndex[k] = -1;
          syncSearchableFilterDisplay(k);
        }
      }
    }
  });

  const dropdown = document.getElementById('dropdown-' + filterId);
  if (!dropdown) return;

  inlineFilterSearchActive[filterId] = false;
  inlineFilterActiveIndex[filterId] = -1;
  dropdown.classList.remove('hidden');
  positionSearchableDropdown(filterId, dropdown);
  renderSearchableDropdownList(filterId, '');

  if (inp && typeof inp.select === 'function') {
    try { inp.select(); } catch (_) {}
  }
}

function toggleSearchableDropdown(filterId, event) {
  if (event) event.stopPropagation();

  const dropdown = document.getElementById('dropdown-' + filterId);
  if (!dropdown) return;

  const isHidden = dropdown.classList.contains('hidden');

  if (isInlineSearchableFilter(filterId)) {
    const inp = document.getElementById('label-' + filterId);
    if (inp && inp.disabled) return;
    if (isHidden) {
      if (inp) inp.focus();
      openInlineFilterDropdown(filterId);
    } else {
      dropdown.classList.add('hidden');
      inlineFilterSearchActive[filterId] = false;
      inlineFilterActiveIndex[filterId] = -1;
      syncSearchableFilterDisplay(filterId);
    }
    return;
  }

  // 1. Tutup dropdown lain yang sedang terbuka
  ALL_SEARCHABLE_FILTER_KEYS.forEach(k => {
    if (k !== filterId) {
      const d = document.getElementById('dropdown-' + k);
      if (d) d.classList.add('hidden');
    }
  });

  if (isHidden) {
    dropdown.classList.remove('hidden');
    positionSearchableDropdown(filterId, dropdown);

    const searchInput = document.getElementById('input-search-' + filterId);
    if (searchInput) {
      searchInput.value = '';
      setTimeout(() => searchInput.focus(), 60);
    }
    renderSearchableDropdownList(filterId, '');
    lucide.createIcons();
  } else {
    dropdown.classList.add('hidden');
  }
}

function onSearchableDropdownInput(filterId) {
  if (isInlineSearchableFilter(filterId)) {
    inlineFilterSearchActive[filterId] = true;
    inlineFilterActiveIndex[filterId] = 0;
    const dropdown = document.getElementById('dropdown-' + filterId);
    if (dropdown) {
      dropdown.classList.remove('hidden');
      positionSearchableDropdown(filterId, dropdown);
    }
    const inp = document.getElementById('label-' + filterId);
    const query = (inp?.value || '').trim();
    renderSearchableDropdownList(filterId, query);
    return;
  }

  const searchInput = document.getElementById('input-search-' + filterId);
  const query = (searchInput?.value || '').trim();
  renderSearchableDropdownList(filterId, query);
}

function commitBestInlineFilterMatch(filterId) {
  if (!isInlineSearchableFilter(filterId)) return false;
  if (inlineFilterBlurTimers[filterId]) {
    clearTimeout(inlineFilterBlurTimers[filterId]);
    inlineFilterBlurTimers[filterId] = null;
  }

  const inp = document.getElementById('label-' + filterId);
  const raw = (inp?.value || '').trim();

  if (raw === '') {
    const allOpt = (searchableFilterData[filterId] || []).find(o => o.value === 'ALL' || o.value === '' || o.value === 'all');
    if (allOpt) {
      selectSearchableOption(filterId, allOpt.value, allOpt.label);
      return true;
    }
  }

  const useQuery = Boolean(inlineFilterSearchActive[filterId]);
  const matched = getMatchedSearchableFilterItems(filterId, useQuery ? raw : '');
  if (matched.length > 0) {
    const exact = matched.find(o => o.label.trim().toLowerCase() === raw.toLowerCase());
    const idx = (inlineFilterActiveIndex[filterId] >= 0 && inlineFilterActiveIndex[filterId] < matched.length)
      ? inlineFilterActiveIndex[filterId]
      : 0;
    const pick = exact || matched[idx];
    selectSearchableOption(filterId, pick.value, pick.label);
    return true;
  }

  const dropdown = document.getElementById('dropdown-' + filterId);
  if (dropdown) dropdown.classList.add('hidden');
  inlineFilterSearchActive[filterId] = false;
  inlineFilterActiveIndex[filterId] = -1;
  syncSearchableFilterDisplay(filterId);
  return false;
}

function onSearchableDropdownKeydown(filterId, event) {
  const isEnter = event && (
    event.key === 'Enter' ||
    event.code === 'Enter' ||
    event.code === 'NumpadEnter' ||
    event.keyCode === 13 ||
    event.which === 13
  );

  if (isInlineSearchableFilter(filterId)) {
    const dropdown = document.getElementById('dropdown-' + filterId);
    const isOpen = dropdown && !dropdown.classList.contains('hidden');

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) {
        openInlineFilterDropdown(filterId);
        return;
      }
      const listContainer = document.getElementById('list-' + filterId);
      const buttons = listContainer ? listContainer.querySelectorAll('button[data-filter-idx]') : [];
      if (buttons.length === 0) return;
      if (event.key === 'ArrowDown') {
        inlineFilterActiveIndex[filterId] = ((inlineFilterActiveIndex[filterId] ?? -1) + 1) % buttons.length;
      } else {
        const cur = inlineFilterActiveIndex[filterId] ?? 0;
        inlineFilterActiveIndex[filterId] = cur <= 0 ? buttons.length - 1 : cur - 1;
      }
      const inp = document.getElementById('label-' + filterId);
      const query = inlineFilterSearchActive[filterId] ? (inp?.value || '').trim() : '';
      renderSearchableDropdownList(filterId, query);
      const activeBtn = listContainer.querySelector(`button[data-filter-idx="${inlineFilterActiveIndex[filterId]}"]`);
      if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
        activeBtn.scrollIntoView({ block: 'nearest' });
      }
      return;
    }

    if (isEnter && (isOpen || inlineFilterSearchActive[filterId])) {
      event.preventDefault();
      event.stopPropagation();
      commitBestInlineFilterMatch(filterId);
      return;
    }

    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      dropdown.classList.add('hidden');
      inlineFilterSearchActive[filterId] = false;
      inlineFilterActiveIndex[filterId] = -1;
      syncSearchableFilterDisplay(filterId);
    }
    return;
  }

  if (isEnter) {
    event.preventDefault();
    const listContainer = document.getElementById('list-' + filterId);
    const firstBtn = listContainer?.querySelector('button');
    if (firstBtn) firstBtn.click();
  }
}

function onInlineFilterBeforeInput(filterId, event) {
  if (event && event.inputType === 'insertLineBreak') {
    event.preventDefault();
    commitBestInlineFilterMatch(filterId);
  }
}

function onInlineFilterChange(filterId) {
  if (inlineFilterSearchActive[filterId]) {
    commitBestInlineFilterMatch(filterId);
  }
}

function onInlineFilterBlur(filterId) {
  inlineFilterBlurTimers[filterId] = setTimeout(() => {
    inlineFilterBlurTimers[filterId] = null;
    if (inlineFilterSearchActive[filterId]) {
      commitBestInlineFilterMatch(filterId);
      return;
    }
    const dropdown = document.getElementById('dropdown-' + filterId);
    if (dropdown) dropdown.classList.add('hidden');
    inlineFilterActiveIndex[filterId] = -1;
    syncSearchableFilterDisplay(filterId);
  }, 140);
}

function renderSearchableDropdownList(filterId, query = '') {
  const listContainer = document.getElementById('list-' + filterId);
  if (!listContainer) return;

  const hiddenEl = document.getElementById(filterId);
  const currentVal = hiddenEl ? String(hiddenEl.value ?? '') : 'ALL';
  const isInline = isInlineSearchableFilter(filterId);
  const matchedItems = getMatchedSearchableFilterItems(filterId, query);

  if (matchedItems.length === 0) {
    listContainer.innerHTML = `<div class="p-2.5 text-center text-slate-400 italic text-[11px]">Tidak ada pilihan cocok</div>`;
    if (isInline) inlineFilterActiveIndex[filterId] = -1;
    return;
  }

  if (isInline && (inlineFilterActiveIndex[filterId] ?? -1) >= matchedItems.length) {
    inlineFilterActiveIndex[filterId] = matchedItems.length - 1;
  }

  listContainer.innerHTML = matchedItems.map((item, idx) => {
    const isSelected = (item.value === currentVal);
    const isHighlighted = isInline && idx === inlineFilterActiveIndex[filterId];
    const encodedVal = encodeURIComponent(item.value);
    const encodedLbl = encodeURIComponent(item.label);
    return `
      <button type="button" data-filter-idx="${idx}" onmousedown="event.preventDefault(); selectSearchableOption('${filterId}', decodeURIComponent('${encodedVal}'), decodeURIComponent('${encodedLbl}'))" onclick="selectSearchableOption('${filterId}', decodeURIComponent('${encodedVal}'), decodeURIComponent('${encodedLbl}'))" class="w-full text-left px-2.5 py-1.5 rounded-lg transition flex items-center justify-between text-xs ${
        isHighlighted
          ? 'bg-emerald-100 text-emerald-950 font-bold'
          : (isSelected ? 'bg-emerald-50 text-emerald-800 font-bold' : 'hover:bg-slate-100 text-slate-700 font-medium')
      }">
        <span class="truncate">${escapeHtml(item.label)}</span>
        ${isSelected ? '<i data-lucide="check" class="w-3.5 h-3.5 text-emerald-600 shrink-0 ml-1"></i>' : ''}
      </button>
    `;
  }).join('');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function selectSearchableOption(filterId, value, label) {
  if (inlineFilterBlurTimers[filterId]) {
    clearTimeout(inlineFilterBlurTimers[filterId]);
    inlineFilterBlurTimers[filterId] = null;
  }
  inlineFilterSearchActive[filterId] = false;
  inlineFilterActiveIndex[filterId] = -1;

  const hiddenInput = document.getElementById(filterId);
  if (hiddenInput) hiddenInput.value = value;

  setSearchableFilterDisplay(filterId, label);

  const dropdown = document.getElementById('dropdown-' + filterId);
  if (dropdown) dropdown.classList.add('hidden');

  // Panggil aksi sesuai filter yang dipilih
  if (filterId in ANALYSIS_SEARCHABLE_FIELD_MAP) {
    if (typeof onAnalysisFilterChange === 'function') {
      onAnalysisFilterChange(ANALYSIS_SEARCHABLE_FIELD_MAP[filterId], value);
    }
  } else if (filterId === 'filter-category') {
    onFilterCategoryChange();
  } else if (filterId === 'trend-category-filter') {
    onTrendCategoryFilterChange();
  } else if (filterId === 'trend-subcategory-filter' || filterId === 'trend-tag-filter') {
    renderTrendsChart();
  } else {
    allTimeCurrentPage = 1;
    renderTransactions();
  }
}

// Tutup dropdown searchable jika user mengklik area lain
document.addEventListener('pointerdown', (e) => {
  ALL_SEARCHABLE_FILTER_KEYS.forEach(k => {
    const wrap = document.getElementById('wrap-' + k);
    const dropdown = document.getElementById('dropdown-' + k);
    if (wrap && dropdown && !wrap.contains(e.target)) {
      if (!dropdown.classList.contains('hidden')) {
        dropdown.classList.add('hidden');
        if (isInlineSearchableFilter(k)) {
          inlineFilterSearchActive[k] = false;
          inlineFilterActiveIndex[k] = -1;
          syncSearchableFilterDisplay(k);
        }
      }
    }
  });
});

// Memperbarui pilihan filter agar HANYA menampilkan kategori/subkategori/tag yang ada pada transaksi periode terpilih
function updateDynamicTransactionFilters() {
  const isAllTime = document.getElementById('filter-all-time')?.checked;
  const selectedMonth = document.getElementById('filter-month')?.value;

  // 1. Ambil seluruh transaksi pada periode aktif
  const periodTxs = transactions.filter(tx => {
    if (typeof drillDownYearPrefix !== 'undefined' && drillDownYearPrefix) {
      if (drillDownUseReportingCycle && typeof isDateInReportingPeriod === 'function') {
        return isDateInReportingPeriod(tx.date, drillDownYearPrefix);
      }
      if (!tx.date || !tx.date.startsWith(drillDownYearPrefix)) return false;
      return true;
    }
    if (drillDownUseReportingCycle && drillDownMonthCyclePrefix && !isAllTime && selectedMonth === drillDownMonthCyclePrefix && typeof isDateInReportingPeriod === 'function') {
      return isDateInReportingPeriod(tx.date, drillDownMonthCyclePrefix);
    }
    if (!isAllTime && selectedMonth && tx.date && !tx.date.startsWith(selectedMonth)) return false;
    return true;
  });

  // 2. Kategori yang ADA pada transaksi periode ini (termasuk rincian Split)
  const catNamesSet = new Set();
  periodTxs.forEach(tx => {
    if (tx.type !== 'transfer') {
      const entries = typeof getTxCategoryEntries === 'function' ? getTxCategoryEntries(tx) : [{ categoryId: tx.categoryId, subcategory: tx.subcategory }];
      entries.forEach(en => {
        if (en.categoryId) {
          const c = categories.find(cat => cat.id === en.categoryId);
          if (c && c.name && c.name.trim()) catNamesSet.add(c.name.trim());
        }
      });
    }
  });

  const sortedCatNames = Array.from(catNamesSet).sort((a, b) => compareLabelsAsc(a, b));
  searchableFilterData['filter-category'] = [
    { value: 'ALL', label: 'Semua Kategori' },
    ...sortedCatNames.map(name => ({ value: name, label: name }))
  ];

  // Jika kategori yang sedang aktif tidak ada di transaksi periode ini, kembalikan ke 'ALL'
  const curCatInput = document.getElementById('filter-category');
  let curCatVal = curCatInput ? curCatInput.value : 'ALL';
  if (curCatVal !== 'ALL' && !catNamesSet.has(curCatVal)) {
    curCatVal = 'ALL';
    if (curCatInput) curCatInput.value = 'ALL';
  }
  const curCatOpt = searchableFilterData['filter-category'].find(o => o.value === curCatVal) || searchableFilterData['filter-category'][0];
  setSearchableFilterDisplay('filter-category', curCatOpt.label);

  // 3. Subkategori yang ADA pada transaksi periode & kategori aktif
  const subNamesSet = new Set();
  periodTxs.forEach(tx => {
    if (tx.type !== 'transfer') {
      const entries = typeof getTxCategoryEntries === 'function' ? getTxCategoryEntries(tx) : [{ categoryId: tx.categoryId, subcategory: tx.subcategory }];
      entries.forEach(en => {
        const sub = (en.subcategory || '').trim();
        if (!sub) return;
        if (curCatVal === 'ALL') {
          subNamesSet.add(sub);
        } else {
          const c = categories.find(cat => cat.id === en.categoryId);
          if (c && c.name && c.name.trim().toLowerCase() === curCatVal.trim().toLowerCase()) {
            subNamesSet.add(sub);
          }
        }
      });
    }
  });

  const sortedSubNames = Array.from(subNamesSet).sort((a, b) => compareLabelsAsc(a, b));
  const subAllLabel = (curCatVal === 'ALL') ? 'Semua Subkategori' : `Semua Subkategori (${curCatVal})`;
  searchableFilterData['filter-subcategory'] = [
    { value: 'ALL', label: subAllLabel },
    ...sortedSubNames.map(name => ({ value: name, label: name }))
  ];

  // Jika subkategori aktif tidak ada di list baru, kembalikan ke 'ALL'
  const curSubInput = document.getElementById('filter-subcategory');
  let curSubVal = curSubInput ? curSubInput.value : 'ALL';
  if (curSubVal !== 'ALL' && !subNamesSet.has(curSubVal)) {
    curSubVal = 'ALL';
    if (curSubInput) curSubInput.value = 'ALL';
  }
  const curSubOpt = searchableFilterData['filter-subcategory'].find(o => o.value === curSubVal) || searchableFilterData['filter-subcategory'][0];
  setSearchableFilterDisplay('filter-subcategory', curSubOpt.label);

  // 4. Tag yang ADA pada transaksi periode ini
  const tagMap = new Map();
  periodTxs.forEach(tx => {
    if (Array.isArray(tx.tags)) {
      tx.tags.forEach(tg => {
        const clean = String(tg || '').trim().replace(/^#+/, '');
        if (clean && !tagMap.has(clean.toLowerCase())) {
          tagMap.set(clean.toLowerCase(), clean);
        }
      });
    }
  });
  const sortedTags = Array.from(tagMap.values()).sort((a, b) => compareLabelsAsc(a, b));
  searchableFilterData['filter-tag'] = [
    { value: 'ALL', label: 'Semua Tag' },
    ...sortedTags.map(t => ({ value: t, label: '#' + t }))
  ];
  const curTagInput = document.getElementById('filter-tag');
  let curTagVal = curTagInput ? curTagInput.value : 'ALL';
  if (curTagVal !== 'ALL' && !tagMap.has(curTagVal.toLowerCase())) {
    curTagVal = 'ALL';
    if (curTagInput) curTagInput.value = 'ALL';
  }
  const curTagOpt = searchableFilterData['filter-tag'].find(o => o.value.toLowerCase() === curTagVal.toLowerCase()) || searchableFilterData['filter-tag'][0];
  setSearchableFilterDisplay('filter-tag', curTagOpt.label);
}

function onFilterCategoryChange() {
  allTimeCurrentPage = 1;
  updateDynamicTransactionFilters();
  renderTransactions();
}
	
	// ==================== INTERACTIVE CHART DRILL-DOWN ====================
let isDrillDownFilter = false;
let drillDownSpecificDate = null;
let drillDownYearPrefix = null;
let drillDownUseReportingCycle = false;
let drillDownMonthCyclePrefix = null;

function drillDownToTransactions(params) {
  isDrillDownFilter = true;
  drillDownUseReportingCycle = Boolean(params.useReportingCycle);

  const chkAllTime = document.getElementById('filter-all-time');
  const monthWrapper = document.getElementById('month-selector-wrapper');

  if (params.year) {
    drillDownSpecificDate = null;
    drillDownMonthCyclePrefix = null;
    drillDownYearPrefix = String(params.year);
    if (chkAllTime) chkAllTime.checked = true;
    if (monthWrapper) monthWrapper.classList.add('opacity-40', 'pointer-events-none');
  } else if (params.date) {
    drillDownYearPrefix = null;
    drillDownMonthCyclePrefix = null;
    drillDownSpecificDate = params.date;
    if (chkAllTime) chkAllTime.checked = false;
    if (monthWrapper) monthWrapper.classList.remove('opacity-40', 'pointer-events-none');
    setVal('filter-month', params.date.substring(0, 7));
  } else {
    drillDownYearPrefix = null;
    drillDownSpecificDate = null;
    drillDownMonthCyclePrefix = (params.month && params.useReportingCycle) ? params.month : null;
    if (chkAllTime) chkAllTime.checked = false;
    if (monthWrapper) monthWrapper.classList.remove('opacity-40', 'pointer-events-none');
    if (params.month) {
      setVal('filter-month', params.month);
    }
  }

  setVal('filter-search', params.searchQuery || '');
  setVal('filter-amount-op', 'ALL');
  setVal('filter-amount-val', '');
  const targetExpClass = params.expenseClass || 'ALL';
  setVal('filter-expense-class', targetExpClass);
  const expClassOpt = (searchableFilterData['filter-expense-class'] || []).find(o => o.value === targetExpClass);
  setSearchableFilterDisplay('filter-expense-class', expClassOpt ? expClassOpt.label : 'Semua Klasifikasi');

  const targetType = params.type || 'ALL';
  setVal('filter-type', targetType);
  const typeOpt = (searchableFilterData['filter-type'] || []).find(o => o.value === targetType);
  if (typeOpt) setSearchableFilterDisplay('filter-type', typeOpt.label);

  updateDynamicTransactionFilters();

  const targetCat = params.category || 'ALL';
  setVal('filter-category', targetCat);
  const curCatOpt = (searchableFilterData['filter-category'] || []).find(o => o.value === targetCat) 
                 || { label: targetCat === 'ALL' ? 'Semua Kategori' : targetCat };
  setSearchableFilterDisplay('filter-category', curCatOpt.label);

  onFilterCategoryChange();

  if (params.subcategory && params.subcategory !== 'ALL') {
    setVal('filter-subcategory', params.subcategory);
    const curSubOpt = (searchableFilterData['filter-subcategory'] || []).find(o => o.value === params.subcategory) 
                   || { label: params.subcategory };
    setSearchableFilterDisplay('filter-subcategory', curSubOpt.label);
  }

  if (params.tag && params.tag !== 'ALL') {
    setVal('filter-tag', params.tag);
    setSearchableFilterDisplay('filter-tag', '#' + params.tag);
  } else {
    setVal('filter-tag', 'ALL');
    setSearchableFilterDisplay('filter-tag', 'Semua Tag');
  }

  if (params.accountId && params.accountId !== 'ALL') {
    setVal('filter-account', params.accountId);
    const accOpt = (searchableFilterData['filter-account'] || []).find(o => o.value === params.accountId);
    setSearchableFilterDisplay('filter-account', accOpt ? accOpt.label : params.accountId);
  } else {
    setVal('filter-account', 'ALL');
    setSearchableFilterDisplay('filter-account', 'Semua Rekening');
  }

  allTimeCurrentPage = 1;

  // Banner pemberitahuan filter khusus
  const banner = document.getElementById('drilldown-banner');
  const desc = document.getElementById('drilldown-desc');
  if (banner && desc) {
    let periodBadge = '';
    if (drillDownYearPrefix) {
      const yInfo = (drillDownUseReportingCycle && typeof getReportingYearRange === 'function')
        ? getReportingYearRange(drillDownYearPrefix)
        : null;
      periodBadge = yInfo && yInfo.isCustomCycle ? `Tahun ${drillDownYearPrefix} (${yInfo.shortRangeLabel})` : `Tahun ${drillDownYearPrefix}`;
    } else if (params.month) {
      const mInfo = (drillDownUseReportingCycle && typeof getReportingPeriodRange === 'function')
        ? getReportingPeriodRange(params.month)
        : null;
      periodBadge = mInfo && mInfo.isCustomCycle ? `${params.month} (${mInfo.shortRangeLabel})` : params.month;
    }

    let text = '';
    const classLabelMap = {
      fixed: 'Biaya Tetap (Fixed)',
      periodic: 'Biaya Berkala (Periodic)',
      dynamic: 'Biaya Dinamis (Dynamic)'
    };
    if (drillDownSpecificDate) {
      const dObj = new Date(drillDownSpecificDate + 'T00:00:00');
      text = `Tanggal: ${dObj.toLocaleDateString('id-ID', { dateStyle: 'full' })}`;
    } else if (params.tag && params.tag !== 'ALL') {
      text = `Tag #${params.tag}` + (periodBadge ? ` • ${periodBadge}` : '');
    } else if (params.expenseClass && params.expenseClass !== 'ALL') {
      text = (classLabelMap[params.expenseClass] || params.expenseClass) + (periodBadge ? ` • ${periodBadge}` : '');
    } else {
      text = params.subcategory || (params.category !== 'ALL' ? params.category : '');
      if (params.type && params.type !== 'ALL') text += (text ? ' (' : '') + (params.type === 'income' ? 'Pemasukan' : 'Pengeluaran') + (text ? ')' : '');
      if (periodBadge) text += (text ? ' • ' : '') + periodBadge;
    }
    desc.textContent = text || 'Rincian Khusus';
    banner.classList.remove('hidden');
  }

  switchTab('transactions');
}

function resetDrillDownFilter() {
  if (!isDrillDownFilter) return;
  resetTransactionFilters();
}

function clearDrillDownView() {
  resetDrillDownFilter();
}
	
// ==================== PENGENDALI DRILL-DOWN READ-ONLY MULTI-TITIK ====================
let activeChartDrillDownParams = null;
let drillDownOverlappingList = [];

function showChartDrillDownModal(paramsOrList) {
  const tabsContainer = document.getElementById('drilldown-modal-tabs');

  // Cek apakah parameter berupa daftar titik bertumpuk (Array) atau objek tunggal
  if (Array.isArray(paramsOrList)) {
    drillDownOverlappingList = paramsOrList;
    if (drillDownOverlappingList.length === 0) return;

    // Tampilkan deretan tab pemilih jika terdeteksi LEBIH DARI 1 garis pada titik tersebut
    if (tabsContainer && drillDownOverlappingList.length > 1) {
      tabsContainer.classList.remove('hidden');
      renderDrillDownModalTabs(0);
    } else if (tabsContainer) {
      tabsContainer.classList.add('hidden');
    }

    renderDrillDownContent(drillDownOverlappingList[0]);
  } else {
    drillDownOverlappingList = [paramsOrList];
    if (tabsContainer) tabsContainer.classList.add('hidden');
    renderDrillDownContent(paramsOrList);
  }

  openModal('chart-drilldown-modal');
  lucide.createIcons();
}

function renderDrillDownModalTabs(activeIdx = 0) {
  const tabsContainer = document.getElementById('drilldown-modal-tabs');
  if (!tabsContainer) return;

  tabsContainer.innerHTML = drillDownOverlappingList.map((item, idx) => {
    const isActive = (idx === activeIdx);
    
    let tabLabel = '';
    if (item.tabLabel) {
      tabLabel = item.tabLabel;
    } else if (item.expenseClass && item.expenseClass !== 'ALL') {
      const clsTabMap = { fixed: 'Tetap (Fixed)', periodic: 'Berkala (Periodic)', dynamic: 'Dinamis (Dynamic)' };
      tabLabel = clsTabMap[item.expenseClass] || item.expenseClass;
    } else if (item.tag && item.tag !== 'ALL') {
      tabLabel = '#' + item.tag;
    } else if (item.subcategory && item.subcategory !== 'ALL') {
      tabLabel = item.subcategory;
    } else if (item.category && item.category !== 'ALL') {
      tabLabel = item.category;
    } else {
      tabLabel = 'Garis ' + (idx + 1);
    }

    const itemMaskFlag = item.type === 'expense'
      ? dashPrivacy.expense
      : (item.type === 'income' ? dashPrivacy.income : false);
    const formattedAmt = formatMoneyDisplay(item.totalAmount || item.value || 0, itemMaskFlag);

    return `
      <button type="button" onclick="switchDrillDownModalTab(${idx})" class="shrink-0 px-3 py-1.5 rounded-xl border font-bold text-xs whitespace-nowrap transition flex items-center gap-1.5 shadow-2xs ${
        isActive 
          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' 
          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
      }">
        <span>${escapeHtml(tabLabel)}</span>
        <span class="text-[10px] ${isActive ? 'text-emerald-100' : 'text-slate-400'} font-semibold">(${formattedAmt})</span>
      </button>
    `;
  }).join('');
}

function switchDrillDownModalTab(idx) {
  if (!drillDownOverlappingList[idx]) return;
  renderDrillDownModalTabs(idx);
  renderDrillDownContent(drillDownOverlappingList[idx]);
}

function renderDrillDownContent(params) {
  activeChartDrillDownParams = params;

  // 1. Filter transaksi sesuai tanggal / bulan / tahun yang diklik
  const sourceTxs = typeof getEffectiveTransactions === 'function'
    ? getEffectiveTransactions(params.fromAnalysis ? 'analysis' : 'global')
    : transactions;

  const hasCatFilter = Boolean(params.category && params.category !== 'ALL');
  const hasSubFilter = Boolean(params.subcategory && params.subcategory !== 'ALL');
  const hasExpClassFilter = Boolean(params.expenseClass && params.expenseClass !== 'ALL');
  const hasOtherKeysFilter = Array.isArray(params.otherKeys) && params.otherKeys.length > 0;
  const hasTagFilter = Boolean(params.tag && params.tag !== 'ALL');
  const otherKeysSet = hasOtherKeysFilter
    ? new Set(params.otherKeys.map(k => (params.otherEntity === 'tag'
        ? String(k || '').trim().replace(/^#+/, '').toLowerCase()
        : (params.otherEntity === 'subcategory'
            ? String(k || '').trim().toLowerCase()
            : String(k || '')))))
    : null;
  const includeAdminFeeInOther = Boolean(hasOtherKeysFilter && params.otherEntity === 'category' && otherKeysSet.has('__ADMIN_FEE__'));

  const entryMatchesEntityFilters = (txType, en) => {
    if (hasCatFilter) {
      const targetCatName = params.category.trim().toLowerCase();
      const cat = categories.find(c => c.id === en.categoryId);
      if (!cat || cat.name.trim().toLowerCase() !== targetCatName) return false;
    }
    if (hasSubFilter) {
      const targetSub = params.subcategory.trim().toLowerCase();
      if ((en.subcategory || '').trim().toLowerCase() !== targetSub) return false;
    }
    if (hasExpClassFilter) {
      if (txType !== 'expense') return false;
      const cat = typeof resolveEffectiveTxCategory === 'function'
        ? resolveEffectiveTxCategory('expense', en.categoryId)
        : categories.find(c => c.id === en.categoryId);
      if ((cat?.expenseClass || 'dynamic') !== params.expenseClass) return false;
    }
    if (hasOtherKeysFilter && params.otherEntity !== 'tag') {
      if (params.otherEntity === 'subcategory') {
        if (!otherKeysSet.has((en.subcategory || '').trim().toLowerCase())) return false;
      } else {
        if (!otherKeysSet.has(String(en.categoryId || ''))) return false;
      }
    }
    return true;
  };

  const matchedRows = [];
  sourceTxs.forEach(tx => {
    if (params.fromAnalysis && typeof txMatchesAnalysisFilters === 'function') {
      if (!txMatchesAnalysisFilters(tx)) return;
    }
    if (params.date) {
      if (tx.date !== params.date) return;
    } else if (params.year) {
      if (params.useReportingCycle && typeof isDateInReportingPeriod === 'function') {
        if (!isDateInReportingPeriod(tx.date, String(params.year))) return;
      } else {
        if (!tx.date || !tx.date.startsWith(String(params.year))) return;
      }
    } else if (params.month) {
      if (params.useReportingCycle && typeof isDateInReportingPeriod === 'function') {
        if (!isDateInReportingPeriod(tx.date, params.month)) return;
      } else {
        if (!tx.date || !tx.date.startsWith(params.month)) return;
      }
    }

    const isTransfer = tx.type === 'transfer';
    const fee = parseFloat(tx.adminFee) || 0;

    if (params.adminFeeOnly) {
      if (!isTransfer || fee <= 0) return;
    } else if (includeAdminFeeInOther && isTransfer && fee > 0 && !hasCatFilter && !hasSubFilter && !hasTagFilter && !hasExpClassFilter) {
      // Sertakan biaya admin transfer saat masuk kelompok "Lainnya" di Tren Kategori
    } else if (params.type && params.type !== 'ALL' && tx.type !== params.type) {
      return;
    }

    if (params.accountId && params.accountId !== 'ALL') {
      if (params.adminFeeOnly || includeAdminFeeInOther && isTransfer) {
        if (tx.accountId !== params.accountId) return;
      } else if (tx.accountId !== params.accountId && tx.toAccountId !== params.accountId) {
        return;
      }
    }

    if (hasTagFilter) {
      const targetTag = String(params.tag).trim().replace(/^#+/, '').toLowerCase();
      if (!Array.isArray(tx.tags) || !tx.tags.some(tg => String(tg).trim().replace(/^#+/, '').toLowerCase() === targetTag)) {
        return;
      }
    }
    if (hasOtherKeysFilter && params.otherEntity === 'tag') {
      if (!Array.isArray(tx.tags) || !tx.tags.some(tg => otherKeysSet.has(String(tg).trim().replace(/^#+/, '').toLowerCase()))) {
        return;
      }
    }

    const fullAmt = parseFloat(tx.amount) || 0;
    const isSplit = Array.isArray(tx.splits) && tx.splits.length >= 2;
    const entries = typeof getTxCategoryEntries === 'function'
      ? getTxCategoryEntries(tx)
      : [{ categoryId: tx.categoryId, subcategory: tx.subcategory, amount: fullAmt }];

    let matchedAmount = fullAmt;

    if (isTransfer) {
      if (params.adminFeeOnly || includeAdminFeeInOther) {
        if (fee <= 0) return;
      } else {
        if (hasCatFilter || hasSubFilter || (hasOtherKeysFilter && params.otherEntity !== 'tag')) return;
        if (hasExpClassFilter && !(params.expenseClass === 'dynamic' && fee > 0)) return;
      }
      matchedAmount = fee;
    } else {
      const hasEntityFilter = hasCatFilter || hasSubFilter || hasExpClassFilter || (hasOtherKeysFilter && params.otherEntity !== 'tag');
      if (hasEntityFilter) {
        if (entries.length === 0) {
          if (!(hasExpClassFilter && params.expenseClass === 'dynamic' && !hasCatFilter && !hasSubFilter && !hasOtherKeysFilter && tx.type === 'expense')) {
            return;
          }
        } else {
          let allocated = 0;
          let matchedSum = 0;
          let matchedAny = false;
          entries.forEach(en => {
            const enAmt = parseFloat(en.amount) || 0;
            allocated += enAmt;
            if (entryMatchesEntityFilters(tx.type, en)) {
              matchedAny = true;
              matchedSum += enAmt;
            }
          });
          const hasUnallocatedDynamic = tx.type === 'expense' && (fullAmt > allocated) && hasExpClassFilter && params.expenseClass === 'dynamic' && !hasCatFilter && !hasSubFilter && !hasOtherKeysFilter;
          if (!matchedAny && !hasUnallocatedDynamic) return;
          if (isSplit) {
            matchedAmount = matchedSum + (hasUnallocatedDynamic ? Math.max(0, fullAmt - allocated) : 0);
          }
        }
      }
    }

    matchedRows.push({ tx, matchedAmount, isSplit });
  });

  matchedRows.sort((a, b) => {
    if (b.tx.date !== a.tx.date) return b.tx.date > a.tx.date ? 1 : -1;
    const cA = Number(a.tx.createdAt) || 0;
    const cB = Number(b.tx.createdAt) || 0;
    return cB - cA;
  });

  const filtered = matchedRows.map(r => r.tx);

  // 2. Hitung Arus Kas Masuk, Keluar, dan Bersih (akurat untuk pecahan Split & biaya admin)
  let totalIn = 0;
  let totalOut = 0;

  matchedRows.forEach(({ tx: t, matchedAmount }) => {
    const fee = parseFloat(t.adminFee) || 0;
    if (t.type === 'income') {
      totalIn += matchedAmount;
    } else if (t.type === 'expense') {
      totalOut += matchedAmount;
    } else if (t.type === 'transfer') {
      if (fee > 0) totalOut += fee;
    }
  });

  let totalDisplayStr = '';
  let totalColorClass = 'text-slate-800';
  const countLabelEl = document.getElementById('drilldown-modal-count');
  const hideExpDD = isMaskActive(dashPrivacy.expense);
  const hideIncDD = isMaskActive(dashPrivacy.income);
  const hideNetDD = isMaskActive(dashPrivacy.income || dashPrivacy.expense);

  if (params.adminFeeOnly || params.type === 'expense' || (params.expenseClass && params.expenseClass !== 'ALL')) {
    totalDisplayStr = hideExpDD ? 'Rp ••••••' : `-${formatCurrency(totalOut)}`;
    totalColorClass = 'text-rose-600';
    if (countLabelEl) countLabelEl.innerHTML = `<span class="font-bold text-slate-700">${filtered.length} Transaksi</span>`;
  } else if (params.type === 'income') {
    totalDisplayStr = hideIncDD ? 'Rp ••••••' : `+${formatCurrency(totalIn)}`;
    totalColorClass = 'text-emerald-600';
    if (countLabelEl) countLabelEl.innerHTML = `<span class="font-bold text-slate-700">${filtered.length} Transaksi</span>`;
  } else {
    // TAMPILAN ALL (SAAT TANGGAL KALENDER DIKLIK)
    const netCashflow = totalIn - totalOut;
    if (hideNetDD) {
      totalDisplayStr = 'Rp ••••••';
      totalColorClass = 'text-slate-800';
    } else if (netCashflow > 0) {
      totalDisplayStr = `+${formatCurrency(netCashflow)}`;
      totalColorClass = 'text-emerald-600';
    } else if (netCashflow < 0) {
      totalDisplayStr = `-${formatCurrency(Math.abs(netCashflow))}`;
      totalColorClass = 'text-rose-600';
    } else {
      totalDisplayStr = formatCurrency(0);
      totalColorClass = 'text-slate-700';
    }

    if (countLabelEl) {
      const ddInText = hideIncDD ? 'Rp ••••••' : `+${formatCurrency(totalIn)}`;
      const ddOutText = hideExpDD ? 'Rp ••••••' : `-${formatCurrency(totalOut)}`;
      countLabelEl.innerHTML = `
        <span class="font-bold text-slate-800 block sm:inline">${filtered.length} Transaksi</span>
        <span class="text-[10px] text-slate-400 block sm:inline sm:ml-1">
          (Masuk: <strong class="text-emerald-600">${ddInText}</strong> • Keluar: <strong class="text-rose-600">${ddOutText}</strong>)
        </span>
      `;
    }
  }

  const totalEl = document.getElementById('drilldown-modal-total');
  if (totalEl) {
    totalEl.textContent = totalDisplayStr;
    totalEl.className = `text-sm sm:text-base font-extrabold ${totalColorClass}`;
  }

  // 3. Penentuan Judul Pop-up
  let displayTitle = '';
  let displaySubtitle = '';

  if (params.date) {
    // Format tanggal hari (misal: "Kamis, 5 November 2026")
    const dObj = new Date(params.date + 'T00:00:00');
    displayTitle = dObj.toLocaleDateString('id-ID', { dateStyle: 'full' });
    displaySubtitle = 'Rincian Arus Kas Harian';
  } else if (params.expenseClass && params.expenseClass !== 'ALL') {
    const classTitleMap = {
      fixed: 'Biaya Tetap (Fixed)',
      periodic: 'Biaya Berkala (Periodic)',
      dynamic: 'Biaya Dinamis (Dynamic)'
    };
    displayTitle = classTitleMap[params.expenseClass] || params.expenseClass;
    displaySubtitle = 'Tren Klasifikasi Biaya';
  } else if (params.adminFeeOnly) {
    displayTitle = 'Biaya Admin Transfer';
    displaySubtitle = 'Pengeluaran Biaya Admin';
  } else if (params.tag && params.tag !== 'ALL') {
    displayTitle = `#${params.tag}`;
    displaySubtitle = 'Tren Pengeluaran Tag';
  } else if (params.year && params.type === 'ALL' && (!params.category || params.category === 'ALL') && (!params.subcategory || params.subcategory === 'ALL')) {
    displayTitle = `Tahun ${params.year}`;
    const yInfo = (params.useReportingCycle && typeof getReportingYearRange === 'function')
      ? getReportingYearRange(params.year)
      : null;
    displaySubtitle = yInfo && yInfo.isCustomCycle ? `Siklus Tutup Buku (${yInfo.shortRangeLabel})` : 'Rincian Arus Kas Tahunan';
  } else if (params.month && params.type === 'ALL' && (!params.category || params.category === 'ALL') && (!params.subcategory || params.subcategory === 'ALL')) {
    const p = params.month.split('-').map(Number);
    displayTitle = `${monthNamesID[(p[1] || 1) - 1]} ${p[0] || curYear}`;
    const mInfo = (params.useReportingCycle && typeof getReportingPeriodRange === 'function')
      ? getReportingPeriodRange(params.month)
      : null;
    displaySubtitle = mInfo && mInfo.isCustomCycle ? `Siklus Tutup Buku (${mInfo.shortRangeLabel})` : 'Rincian Arus Kas Bulanan';
  } else if (params.subcategory && params.subcategory !== 'ALL') {
    displayTitle = params.subcategory;
    displaySubtitle = params.parentCategory ? `Kategori: ${params.parentCategory}` : 'Subkategori Pengeluaran';
  } else if (params.tabLabel && Array.isArray(params.otherKeys)) {
    displayTitle = params.tabLabel;
    displaySubtitle = 'Gabungan Kategori / Entitas Lainnya';
  } else if (params.category && params.category !== 'ALL') {
    displayTitle = params.category;
    displaySubtitle = params.type === 'income' ? 'Kategori Pemasukan' : 'Kategori Pengeluaran';
  } else {
    displayTitle = params.type === 'income' ? 'Semua Pemasukan' : (params.type === 'expense' ? 'Semua Pengeluaran' : 'Rincian Transaksi');
    displaySubtitle = 'Rincian Keseluruhan';
  }

  const hasSpecificEntity = Boolean(
    (params.category && params.category !== 'ALL') ||
    (params.subcategory && params.subcategory !== 'ALL') ||
    (params.tag && params.tag !== 'ALL') ||
    (params.expenseClass && params.expenseClass !== 'ALL') ||
    (Array.isArray(params.otherKeys) && params.otherKeys.length > 0)
  );
  if (params.year && !(params.type === 'ALL' && !hasSpecificEntity)) {
    displaySubtitle += ` • Tahun ${params.year}`;
  } else if (params.month && params.month.includes('-') && !params.date && !(params.type === 'ALL' && !hasSpecificEntity)) {
    const p = params.month.split('-').map(Number);
    const mInfo = (params.useReportingCycle && typeof getReportingPeriodRange === 'function')
      ? getReportingPeriodRange(params.month)
      : null;
    displaySubtitle += mInfo && mInfo.isCustomCycle
      ? ` • ${monthNamesID[p[1] - 1]} ${p[0]} (${mInfo.shortRangeLabel})`
      : ` • ${monthNamesID[p[1] - 1]} ${p[0]}`;
  }

  if (params.accountId && params.accountId !== 'ALL') {
    const accNameFilter = accounts.find(a => a.id === params.accountId)?.name;
    if (accNameFilter) displaySubtitle += ` • ${accNameFilter}`;
  }
  if (params.analysisFilterLabel) {
    displaySubtitle += ` • ${params.analysisFilterLabel}`;
  }

  setText('drilldown-modal-title', displayTitle);
  setText('drilldown-modal-subtitle', displaySubtitle);

  // Icon Header
  const iconWrap = document.getElementById('drilldown-modal-icon-wrap');
  if (iconWrap) {
    if (params.date || (params.month && params.type === 'ALL' && (!params.category || params.category === 'ALL'))) {
      iconWrap.className = 'p-2.5 rounded-2xl shrink-0 bg-blue-50 text-blue-600';
      iconWrap.innerHTML = '<i data-lucide="calendar" class="w-6 h-6"></i>';
    } else if (params.type === 'expense') {
      iconWrap.className = 'p-2.5 rounded-2xl shrink-0 bg-rose-50 text-rose-600';
      iconWrap.innerHTML = '<i data-lucide="receipt" class="w-6 h-6"></i>';
    } else {
      iconWrap.className = 'p-2.5 rounded-2xl shrink-0 bg-emerald-50 text-emerald-600';
      iconWrap.innerHTML = '<i data-lucide="arrow-down-left" class="w-6 h-6"></i>';
    }
  }

  // 4. Render Daftar Transaksi
  const listContainer = document.getElementById('drilldown-modal-list');
  if (listContainer) {
    if (filtered.length === 0) {
      listContainer.innerHTML = `<div class="py-8 text-center text-slate-400 text-xs italic">Tidak ada catatan transaksi di hari ini.</div>`;
    } else {
      listContainer.innerHTML = matchedRows.map(({ tx, matchedAmount, isSplit }) => {
        const accName = accounts.find(a => a.id === tx.accountId)?.name || 'Sumber Dana';
        const catName = categories.find(c => c.id === tx.categoryId)?.name || 'Kategori';
        const fullAmt = parseFloat(tx.amount) || 0;
        const isPartialSplitView = isSplit && matchedAmount < fullAmt - 0.01;

        let sourceHtml = escapeHtml(accName);
        let categoryBadgeHtml = '';
        let amountHtml = '';

        const buildSplitBadgesHtml = () => {
          const splitTone = tx.type === 'income'
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : 'bg-rose-50 text-rose-700 border-rose-200';
          const summaryParts = tx.splits.map(s => {
            const scName = categories.find(c => c.id === s.categoryId)?.name || 'Kategori';
            return s.subcategory ? `${scName} (${s.subcategory})` : scName;
          });
          const chipTooltip = escapeHtml(summaryParts.join(' • '));
          return `<span data-tooltip="${chipTooltip}" class="bg-indigo-50 text-indigo-700 font-bold border border-indigo-200 px-1.5 py-0.2 rounded text-[10px]">Split (${tx.splits.length})</span>`
            + `<span class="${splitTone} font-medium border px-1.5 py-0.2 rounded text-[10px] ml-1">${escapeHtml(summaryParts.join(', '))}</span>`;
        };

        if (tx.type === 'transfer') {
          const toAcc = accounts.find(a => a.id === tx.toAccountId)?.name || 'Tujuan';
          const fee = parseFloat(tx.adminFee) || 0;

          sourceHtml = `<span class="text-slate-700 font-semibold">${escapeHtml(accName)}</span> <span class="text-blue-500 font-bold">→</span> <span class="text-slate-700 font-semibold">${escapeHtml(toAcc)}</span>`;
          categoryBadgeHtml = `<span class="bg-blue-50 text-blue-700 font-bold border border-blue-200 px-1.5 py-0.2 rounded text-[10px]">Transfer Antar Rekening</span>`;
          if (params.adminFeeOnly || includeAdminFeeInOther) {
            amountHtml = `
              <span class="font-bold text-xs sm:text-sm text-rose-600 whitespace-nowrap">${hideExpDD ? 'Rp ••••••' : `-${formatCurrency(fee)}`}</span>
              <div class="text-[10px] text-slate-400 font-medium mt-0.5">(Nominal: ${isGlobalPrivacyActive() ? 'Rp ••••••' : formatCurrency(tx.amount)})</div>
            `;
          } else {
            amountHtml = `
              <span class="font-bold text-xs sm:text-sm text-blue-600 whitespace-nowrap">${isGlobalPrivacyActive() ? '⇄ Rp ••••••' : `⇄ ${formatCurrency(tx.amount)}`}</span>
              ${fee > 0 ? `<div class="text-[10px] text-rose-500 font-medium mt-0.5">(Admin: ${hideExpDD ? 'Rp ••••••' : `-${formatCurrency(fee)}`})</div>` : ''}
            `;
          }
        } else if (tx.type === 'expense') {
          if (isSplit) {
            categoryBadgeHtml = buildSplitBadgesHtml();
          } else {
            categoryBadgeHtml = `<span class="bg-rose-50 text-rose-700 font-semibold border border-rose-200 px-1.5 py-0.2 rounded text-[10px]">${escapeHtml(catName)}</span>`;
            if (tx.subcategory) {
              categoryBadgeHtml += `<span class="bg-slate-100 text-slate-600 font-medium px-1.5 py-0.2 rounded text-[10px] ml-1">${escapeHtml(tx.subcategory)}</span>`;
            }
          }
          amountHtml = `<span class="font-bold text-xs sm:text-sm text-rose-600 whitespace-nowrap">${hideExpDD ? 'Rp ••••••' : `-${formatCurrency(isPartialSplitView ? matchedAmount : tx.amount)}`}</span>`
            + (isPartialSplitView ? `<div class="text-[10px] text-slate-400 font-medium mt-0.5">(Total: ${hideExpDD ? 'Rp ••••••' : formatCurrency(fullAmt)})</div>` : '');
        } else {
          if (isSplit) {
            categoryBadgeHtml = buildSplitBadgesHtml();
          } else {
            categoryBadgeHtml = `<span class="bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200 px-1.5 py-0.2 rounded text-[10px]">${escapeHtml(catName)}</span>`;
            if (tx.subcategory) {
              categoryBadgeHtml += `<span class="bg-slate-100 text-slate-600 font-medium px-1.5 py-0.2 rounded text-[10px] ml-1">${escapeHtml(tx.subcategory)}</span>`;
            }
          }
          amountHtml = `<span class="font-bold text-xs sm:text-sm text-emerald-600 whitespace-nowrap">${hideIncDD ? 'Rp ••••••' : `+${formatCurrency(isPartialSplitView ? matchedAmount : tx.amount)}`}</span>`
            + (isPartialSplitView ? `<div class="text-[10px] text-slate-400 font-medium mt-0.5">(Total: ${hideIncDD ? 'Rp ••••••' : formatCurrency(fullAmt)})</div>` : '');
        }

        return `
          <div class="pt-2.5 pb-1 flex items-start justify-between gap-3 text-xs">
            <div class="space-y-1 flex-1 min-w-0">
              <div class="flex items-center gap-1.5 font-bold text-slate-800">
                <span class="truncate">${escapeHtml(tx.note || (tx.type === 'transfer' ? 'Pindah Dana' : catName))}</span>
              </div>
              <div class="text-[11px] text-slate-400 flex items-center gap-1.5 flex-wrap">
                <span>${sourceHtml}</span>
                <span>•</span>
                <div>${categoryBadgeHtml}</div>
              </div>
            </div>
            <div class="text-right shrink-0">
              ${amountHtml}
            </div>
          </div>
        `;
      }).join('');
    }
  }
  lucide.createIcons();
}

// Fungsi tombol aksi jika user ingin pindah ke menu transaksi untuk mengedit
function openInTransactionsTabFromDrillDown() {
  closeModal('chart-drilldown-modal');
  if (activeChartDrillDownParams) {
    drillDownToTransactions(activeChartDrillDownParams);
  }
}
	
	// ==================== NAVIGASI PAGINASI (SEMUA WAKTU) ====================
function changeAllTimePage(delta) {
  setAllTimePage(allTimeCurrentPage + delta);
}

function setAllTimePage(pageNum) {
  allTimeCurrentPage = pageNum;
  renderTransactions();

  // Scroll halus kembali ke atas tabel saat berpindah halaman
  const tableWrap = document.getElementById('view-transactions');
  if (tableWrap) {
    const topPos = tableWrap.getBoundingClientRect().top + window.scrollY - 70;
    window.scrollTo({ top: Math.max(0, topPos), behavior: 'smooth' });
  }
}

function changeAllTimePageSize(val) {
  allTimePageSize = parseInt(val) || 25;
  allTimeCurrentPage = 1;
  renderTransactions();
}

function escapeJsStrForAttr(val) {
  const s = String(val ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
  return typeof escapeHtml === 'function' ? escapeHtml(s) : s;
}

function toggleNoteExpand(target) {
  let txIdStr = '';
  if (target && typeof target === 'object' && target.nodeType === 1) {
    const ownBox = typeof target.closest === 'function' ? target.closest('.tx-note-box') : null;
    if (ownBox) {
      txIdStr = ownBox.getAttribute('data-tx-note-id') || '';
      if (!txIdStr) {
        ownBox.querySelectorAll('.tx-note-prev, .tx-note-full').forEach(el => el.classList.toggle('hidden'));
        return;
      }
    }
  } else if (target !== null && target !== undefined) {
    txIdStr = String(target);
  }
  if (!txIdStr) return;

  // Iterasi atribut secara aman agar semua transaksi lama dengan ID mengandung '.', ':', '/', spasi, atau tanda kutip tetap bisa dibuka di Desktop & HP
  document.querySelectorAll('[data-tx-note-box="1"]').forEach(box => {
    if (box.getAttribute('data-tx-note-id') === txIdStr) {
      box.querySelectorAll('.tx-note-prev, .tx-note-full').forEach(el => el.classList.toggle('hidden'));
    }
  });

  // Fallback kompatibilitas jika ada elemen legacy dengan kelas .note-prev-* / .note-full-*
  try {
    if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
      document.querySelectorAll(`.note-prev-${CSS.escape(txIdStr)}`).forEach(el => el.classList.toggle('hidden'));
      document.querySelectorAll(`.note-full-${CSS.escape(txIdStr)}`).forEach(el => el.classList.toggle('hidden'));
    }
  } catch (_) {}
}

function toggleMobileIoMenu() {
  const menu = document.getElementById('menu-mobile-io');
  if (menu) menu.classList.toggle('hidden');
}

function getFilteredTransactions() {
  const isAllTime = document.getElementById('filter-all-time')?.checked;
  const selectedMonth = document.getElementById('filter-month')?.value;
  const accFilter = document.getElementById('filter-account')?.value || 'ALL';
  const catFilter = document.getElementById('filter-category')?.value || 'ALL';
  const subFilter = document.getElementById('filter-subcategory')?.value || 'ALL';
  const typeFilter = document.getElementById('filter-type')?.value || 'ALL';
  const expClassFilter = document.getElementById('filter-expense-class')?.value || 'ALL';
  const tagFilter = document.getElementById('filter-tag')?.value || 'ALL';

  const searchQuery = (document.getElementById('filter-search')?.value || '').toLowerCase().trim();
  const amountOp = document.getElementById('filter-amount-op')?.value || 'ALL';
  const amountValRaw = document.getElementById('filter-amount-val')?.value;
  const targetAmount = (amountValRaw && amountValRaw.trim() !== '') ? Math.abs(parseDotsNumber(amountValRaw)) : null;
	  
  const filtered = transactions.filter(tx => {
    if (drillDownSpecificDate) {
      if (tx.date !== drillDownSpecificDate) return false;
    } else if (typeof drillDownYearPrefix !== 'undefined' && drillDownYearPrefix) {
      if (drillDownUseReportingCycle && typeof isDateInReportingPeriod === 'function') {
        if (!isDateInReportingPeriod(tx.date, drillDownYearPrefix)) return false;
      } else {
        if (!tx.date || !tx.date.startsWith(drillDownYearPrefix)) return false;
      }
    } else if (drillDownUseReportingCycle && drillDownMonthCyclePrefix && !isAllTime && selectedMonth === drillDownMonthCyclePrefix && typeof isDateInReportingPeriod === 'function') {
      if (!isDateInReportingPeriod(tx.date, drillDownMonthCyclePrefix)) return false;
    } else {
      if (!isAllTime && selectedMonth && tx.date && !tx.date.startsWith(selectedMonth)) return false;
    }
    if (accFilter !== 'ALL' && tx.accountId !== accFilter && tx.toAccountId !== accFilter) return false;

    const entries = typeof getTxCategoryEntries === 'function' ? getTxCategoryEntries(tx) : [{ categoryId: tx.categoryId, subcategory: tx.subcategory }];

    if (catFilter !== 'ALL') {
      const matchedCat = entries.some(en => {
        const txCat = categories.find(c => c.id === en.categoryId);
        return txCat && txCat.name.trim().toLowerCase() === catFilter.toLowerCase();
      });
      if (!matchedCat) return false;
    }

    if (subFilter !== 'ALL') {
      const matchedSub = entries.some(en => (en.subcategory || '').trim().toLowerCase() === subFilter.toLowerCase());
      if (!matchedSub) return false;
    }

    if (typeFilter !== 'ALL' && tx.type !== typeFilter) return false;

    if (expClassFilter !== 'ALL') {
      if (tx.type === 'transfer') {
        if (!(expClassFilter === 'dynamic' && (parseFloat(tx.adminFee) || 0) > 0)) return false;
      } else if (tx.type === 'expense') {
        const amt = parseFloat(tx.amount) || 0;
        let allocated = 0;
        const matchedClass = entries.some(en => {
          allocated += (parseFloat(en.amount) || 0);
          const cat = typeof resolveEffectiveTxCategory === 'function'
            ? resolveEffectiveTxCategory('expense', en.categoryId)
            : categories.find(c => c.id === en.categoryId);
          return (cat?.expenseClass || 'dynamic') === expClassFilter;
        });
        const hasUnallocatedDynamic = (amt > allocated) && expClassFilter === 'dynamic';
        if (!matchedClass && !hasUnallocatedDynamic) return false;
      } else {
        return false;
      }
    }

    if (tagFilter !== 'ALL') {
      const cleanFilterTag = tagFilter.toLowerCase().replace(/^#+/, '');
      if (!Array.isArray(tx.tags) || !tx.tags.some(tg => String(tg).toLowerCase() === cleanFilterTag)) {
        return false;
      }
    }

    if (searchQuery) {
      const fromAccName = accounts.find(a => String(a.id) === String(tx.accountId))?.name || '';
      const toAccName = tx.type === 'transfer'
        ? (accounts.find(a => String(a.id) === String(tx.toAccountId))?.name || '')
        : '';
      const tagMatches = Array.isArray(tx.tags) && tx.tags.some(tg => {
        const lowerTg = String(tg).toLowerCase();
        return lowerTg.includes(searchQuery) || ('#' + lowerTg).includes(searchQuery);
      });
      const catParts = [];
      if (tx.type !== 'transfer') {
        entries.forEach(en => {
          const effCat = typeof resolveEffectiveTxCategory === 'function'
            ? resolveEffectiveTxCategory(tx.type, en.categoryId)
            : categories.find(c => c.id === en.categoryId);
          if (effCat?.name) catParts.push(effCat.name);
          if (en.subcategory) catParts.push(en.subcategory);
        });
      }
      const splitNoteParts = Array.isArray(tx.splits)
        ? tx.splits.map(s => String(s?.note || '')).filter(Boolean)
        : [];
      const haystack = [
        tx.note || '',
        tx.description || '',
        tx.subcategory || '',
        fromAccName,
        toAccName,
        catParts.join(' '),
        splitNoteParts.join(' ')
      ].join(' ').toLowerCase();
      if (!haystack.includes(searchQuery) && !tagMatches) return false;
    }

    if (amountOp !== 'ALL' && targetAmount !== null) {
      const txAmount = Math.abs(parseFloat(tx.amount) || 0);
      if (amountOp === 'eq' && Math.abs(txAmount - targetAmount) > 0.01) return false;
      if (amountOp === 'gte' && txAmount < targetAmount) return false;
      if (amountOp === 'lte' && txAmount > targetAmount) return false;
    }

    return true;
  });

  filtered.sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : 0));
  return filtered;
}

function moveTransaction(txId, direction) {
  const filtered = getFilteredTransactions();

  const curIdx = filtered.findIndex(t => t.id === txId);
  if (curIdx === -1) return;

  const targetIdx = direction === 'up' ? curIdx - 1 : curIdx + 1;
  if (targetIdx < 0 || targetIdx >= filtered.length) return;

  const currentTx = filtered[curIdx];
  const targetTx = filtered[targetIdx];

  if (String(currentTx.date).trim() !== String(targetTx.date).trim()) return;

  const globalIdxA = transactions.findIndex(t => t.id === currentTx.id);
  const globalIdxB = transactions.findIndex(t => t.id === targetTx.id);

  if (globalIdxA !== -1 && globalIdxB !== -1) {
    const temp = transactions[globalIdxA];
    transactions[globalIdxA] = transactions[globalIdxB];
    transactions[globalIdxB] = temp;

    persistState(false);
    renderTransactions();
  }
}

// ==================== B4: STATE MULTI-SELECT TRANSAKSI & MODE EDIT DESKTOP ====================
let selectedTxIds = new Set();
let lastRenderedDisplayedTxIds = [];
let txTableEditMode = false;

function syncTxTableEditModeUI() {
  const thSel = document.getElementById('tx-th-select');
  const thAct = document.getElementById('tx-th-actions');
  const btn = document.getElementById('btn-tx-edit-mode');
  const hint = document.getElementById('tx-edit-mode-hint');

  if (thSel) thSel.classList.toggle('hidden', !txTableEditMode);
  if (thAct) thAct.classList.toggle('hidden', !txTableEditMode);

  if (btn) {
    btn.className = txTableEditMode
      ? 'inline-flex items-center justify-center w-9 h-9 rounded-xl is-tx-editing bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition shrink-0'
      : 'inline-flex items-center justify-center w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-white shadow-xs transition shrink-0';
    btn.setAttribute(
      'data-tooltip',
      txTableEditMode
        ? 'Selesai Edit (sembunyikan opsi pilih massal, ubah, salin, urut, & hapus)'
        : 'Aktifkan Mode Edit (tampilkan opsi pilih massal, ubah, salin, urut, & hapus)'
    );
    btn.setAttribute('aria-label', txTableEditMode ? 'Selesai Mode Edit' : 'Aktifkan Mode Edit');
    btn.innerHTML = `<i data-lucide="${txTableEditMode ? 'check' : 'square-pen'}" class="w-4 h-4"></i>`;
  }
  if (hint) {
    hint.textContent = txTableEditMode
      ? 'Mode Edit aktif — silakan pilih massal, ubah, salin, atur urutan, atau hapus transaksi.'
      : 'Tampilan ringkas — klik ikon edit di kanan untuk pilih massal, ubah, salin, urut, & hapus.';
  }
}

function toggleTxTableEditMode() {
  txTableEditMode = !txTableEditMode;
  if (!txTableEditMode && selectedTxIds.size > 0) {
    selectedTxIds.clear();
  }
  syncTxTableEditModeUI();
  renderTransactions();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function formatTxGroupDateLabel(dateStr) {
  if (!dateStr) return 'Tanpa Tanggal';
  const todayStr = getLocalDateStr();
  const yd = new Date();
  yd.setDate(yd.getDate() - 1);
  const yesterdayStr = getLocalDateStr(yd);

  const dObj = parseLocalDate(dateStr);
  const fullLabel = isNaN(dObj.getTime())
    ? String(dateStr)
    : dObj.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  if (dateStr === todayStr) return `Hari Ini • ${fullLabel}`;
  if (dateStr === yesterdayStr) return `Kemarin • ${fullLabel}`;
  return fullLabel;
}

function updateTxBulkBarUI(displayedIds = lastRenderedDisplayedTxIds) {
  const bulkBar = document.getElementById('tx-bulk-bar');
  const countEl = document.getElementById('tx-bulk-count');
  const desktopAllChk = document.getElementById('tx-select-all-chk');
  const mobileAllChk = document.getElementById('tx-mobile-select-all-chk');
  const bulkCatBtn = document.getElementById('btn-bulk-edit-category');

  const count = selectedTxIds.size;
  if (countEl) countEl.textContent = String(count);
  if (bulkBar) {
    if (count > 0) bulkBar.classList.remove('hidden');
    else bulkBar.classList.add('hidden');
  }

  if (bulkCatBtn) {
    const selectedTxs = transactions.filter(t => selectedTxIds.has(t.id));
    let canEditCategory = false;
    if (selectedTxs.length > 0) {
      const hasTransferOrSplit = selectedTxs.some(t => t.type === 'transfer' || (Array.isArray(t.splits) && t.splits.length >= 2));
      if (!hasTransferOrSplit) {
        if (selectedTxs.length === 1) {
          canEditCategory = true;
        } else {
          const firstCatId = String(selectedTxs[0].categoryId || '');
          const firstType = selectedTxs[0].type;
          canEditCategory = Boolean(firstCatId) && selectedTxs.every(t => String(t.categoryId || '') === firstCatId && t.type === firstType);
        }
      }
    }
    bulkCatBtn.classList.toggle('hidden', !canEditCategory);
  }

  const totalVisible = Array.isArray(displayedIds) ? displayedIds.length : 0;
  const selectedVisible = totalVisible > 0 ? displayedIds.filter(id => selectedTxIds.has(id)).length : 0;
  const allSelected = totalVisible > 0 && selectedVisible === totalVisible;
  const someSelected = selectedVisible > 0 && selectedVisible < totalVisible;

  [desktopAllChk, mobileAllChk].forEach(chk => {
    if (!chk) return;
    chk.checked = allSelected;
    chk.indeterminate = someSelected;
  });
}

function toggleTxSelection(txId, checked) {
  if (txId === null || txId === undefined || txId === '') return;
  const idStr = String(txId);
  if (checked) selectedTxIds.add(idStr);
  else selectedTxIds.delete(idStr);

  document.querySelectorAll('.tx-row-chk').forEach(chk => {
    if (chk.getAttribute('data-tx-id') === idStr) {
      chk.checked = Boolean(checked);
    }
  });
  updateTxBulkBarUI();
}

function toggleSelectAllDisplayedTx(checked) {
  if (checked) {
    lastRenderedDisplayedTxIds.forEach(id => selectedTxIds.add(id));
  } else {
    lastRenderedDisplayedTxIds.forEach(id => selectedTxIds.delete(id));
  }
  renderTransactions();
}

function clearTxSelection() {
  selectedTxIds.clear();
  renderTransactions();
}

async function deleteSelectedTransactions() {
  if (selectedTxIds.size === 0) return;
  const targets = transactions.filter(t => selectedTxIds.has(t.id));
  const total = targets.length;
  if (total === 0) return;
  if (!(await showAppConfirm(`Pindahkan ${total} transaksi yang dipilih ke Tempat Sampah? Data akan tersimpan selama 30 hari sebelum dihapus permanen.`, 'Hapus ke Tempat Sampah'))) {
    return;
  }
  const movedIds = targets.map(t => t.id);
  moveTransactionsToTrash(targets);
  selectedTxIds.clear();
  persistState(true);
  renderAll();
  if (typeof showAppToast === 'function') {
    showAppToast(
      'Dipindahkan ke Tempat Sampah',
      `${total} transaksi dipindahkan ke Tempat Sampah (retensi 30 hari).`,
      {
        tone: 'slate',
        duration: 7000,
        actionLabel: 'Urungkan',
        onAction: () => restoreDeletedTransactionsBatch(movedIds)
      }
    );
  }
}

function openBulkEditTxModal(mode) {
  if (selectedTxIds.size === 0) return;
  const selectedTxs = transactions.filter(t => selectedTxIds.has(t.id));
  if (selectedTxs.length === 0) return;

  setVal('bulk-edit-mode', mode);
  const accWrap = document.getElementById('bulk-edit-account-wrap');
  const catWrap = document.getElementById('bulk-edit-category-wrap');
  const titleEl = document.getElementById('bulk-edit-modal-title');
  const descEl = document.getElementById('bulk-edit-desc');

  if (mode === 'account') {
    const activeAccs = typeof getActiveAccounts === 'function' ? getActiveAccounts() : accounts.filter(a => !a.isArchived);
    if (activeAccs.length === 0) {
      showAppAlert('Semua rekening sedang diarsipkan. Aktifkan minimal satu rekening terlebih dahulu.');
      return;
    }
    if (titleEl) titleEl.textContent = 'Pindah Rekening Massal';
    if (descEl) descEl.textContent = `Memindahkan rekening asal untuk ${selectedTxs.length} transaksi terpilih.`;
    if (accWrap) accWrap.classList.remove('hidden');
    if (catWrap) catWrap.classList.add('hidden');
    const accSelect = document.getElementById('bulk-edit-account-select');
    if (accSelect) {
      accSelect.innerHTML = activeAccs.map(a => `<option value="${a.id}">${escapeHtml(a.name)} (${escapeHtml(a.type)})</option>`).join('');
      if (typeof syncSearchableSelectDisplay === 'function') syncSearchableSelectDisplay('bulk-edit-account-select');
    }
  } else {
    const nonTransfers = selectedTxs.filter(t => t.type !== 'transfer');
    if (nonTransfers.length === 0) {
      showAppAlert('Semua transaksi yang dipilih bertipe Transfer. Ubah kategori hanya berlaku untuk Pemasukan/Pengeluaran.');
      return;
    }
    const allIncome = nonTransfers.every(t => t.type === 'income');
    const targetType = allIncome ? 'income' : 'expense';
    const matchingCats = categories.filter(c => c.type === targetType).sort((a, b) => compareLabelsAsc(a.name, b.name));
    if (matchingCats.length === 0) {
      showAppAlert(`Belum ada kategori ${targetType === 'income' ? 'pemasukan' : 'pengeluaran'}.`);
      return;
    }
    if (titleEl) titleEl.textContent = 'Ubah Kategori Massal';
    const skippedCount = selectedTxs.filter(t => t.type !== targetType).length;
    if (descEl) {
      descEl.textContent = skippedCount > 0
        ? `Mengubah kategori untuk ${selectedTxs.length - skippedCount} transaksi ${targetType === 'income' ? 'pemasukan' : 'pengeluaran'} (${skippedCount} transaksi tipe lain/transfer dilewati).`
        : `Mengubah kategori untuk ${selectedTxs.length} transaksi terpilih.`;
    }
    if (accWrap) accWrap.classList.add('hidden');
    if (catWrap) catWrap.classList.remove('hidden');

    const catSelect = document.getElementById('bulk-edit-category-select');
    if (catSelect) {
      catSelect.innerHTML = matchingCats.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
      if (typeof syncSearchableSelectDisplay === 'function') syncSearchableSelectDisplay('bulk-edit-category-select');
    }
    onBulkCategoryChange();
  }

  openModal('bulk-edit-tx-modal');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function onBulkCategoryChange() {
  const catId = document.getElementById('bulk-edit-category-select')?.value;
  const subSelect = document.getElementById('bulk-edit-subcategory-select');
  if (!subSelect) return;
  const cat = categories.find(c => c.id === catId);
  const subs = (cat && Array.isArray(cat.subcategories)) ? [...cat.subcategories].sort((a, b) => compareLabelsAsc(a, b)) : [];
  subSelect.innerHTML = `<option value="">Tanpa Subkategori</option>` + subs.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
  if (typeof syncSearchableSelectDisplay === 'function') syncSearchableSelectDisplay('bulk-edit-subcategory-select');
}

function submitBulkEditTx(e) {
  e.preventDefault();
  const mode = document.getElementById('bulk-edit-mode')?.value || 'account';
  let updatedCount = 0;

  if (mode === 'account') {
    const newAccId = document.getElementById('bulk-edit-account-select')?.value;
    if (!newAccId) return;
    transactions.forEach(tx => {
      if (!selectedTxIds.has(tx.id)) return;
      if (tx.type === 'transfer' && tx.toAccountId === newAccId) return;
      const prevTx = JSON.parse(JSON.stringify(tx));
      tx.accountId = newAccId;
      tx.updatedAt = new Date().toISOString();
      recordTxEditLog(prevTx, tx, 'bulk');
      updatedCount++;
    });
  } else {
    const newCatId = document.getElementById('bulk-edit-category-select')?.value;
    const newSubcat = document.getElementById('bulk-edit-subcategory-select')?.value || '';
    const targetCat = categories.find(c => c.id === newCatId);
    if (!targetCat) return;
    transactions.forEach(tx => {
      if (!selectedTxIds.has(tx.id)) return;
      if (tx.type !== targetCat.type) return;
      const prevTx = JSON.parse(JSON.stringify(tx));
      tx.categoryId = newCatId;
      tx.subcategory = newSubcat;
      if (Array.isArray(tx.splits)) delete tx.splits;
      if ('isSplit' in tx) delete tx.isSplit;
      tx.updatedAt = new Date().toISOString();
      recordTxEditLog(prevTx, tx, 'bulk');
      updatedCount++;
    });
  }

  selectedTxIds.clear();
  persistState(true);
  closeModal('bulk-edit-tx-modal');
  renderAll();
  if (typeof showAppToast === 'function') {
    showAppToast('Perubahan Massal Disimpan', `${updatedCount} transaksi berhasil diperbarui.`, { tone: 'emerald', duration: 5000 });
  }
}

// ==================== B3: DUPLIKAT TRANSAKSI 1-KLIK ====================
function duplicateTransaction(txId) {
  const orig = transactions.find(t => t.id === txId);
  if (!orig) return;

  const todayStr = getLocalDateStr();
  const nowTs = Date.now();
  const clonedId = typeof generateUniqueTxId === 'function'
    ? generateUniqueTxId()
    : ('tx-' + nowTs + '-' + Math.random().toString(36).slice(2, 6));
  const cloned = {
    id: clonedId,
    type: orig.type,
    amount: parseFloat(orig.amount) || 0,
    adminFee: parseFloat(orig.adminFee) || 0,
    date: todayStr,
    accountId: orig.accountId,
    toAccountId: orig.type === 'transfer' ? orig.toAccountId : null,
    categoryId: orig.type === 'transfer' ? '' : (orig.categoryId || ''),
    subcategory: orig.type === 'transfer' ? '' : (orig.subcategory || ''),
    tags: Array.isArray(orig.tags) ? [...orig.tags] : [],
    note: orig.note || '',
    createdAt: nowTs,
    updatedAt: new Date(nowTs).toISOString()
  };
  if (Array.isArray(orig.splits) && orig.splits.length >= 2) {
    cloned.splits = orig.splits.map(s => ({ ...s }));
  }

  const budgetImpact = evaluateTransactionBudgetImpact(cloned, null);
  transactions.unshift(cloned);
  persistState(true);
  renderAll();
  dispatchBudgetNotifications(budgetImpact);

  if (typeof showAppToast === 'function') {
    const label = orig.note || (orig.type === 'transfer' ? 'Transfer Rekening' : (categories.find(c => c.id === orig.categoryId)?.name || 'Transaksi'));
    showAppToast('Transaksi Diduplikat', `"${label}" disalin ke tanggal hari ini (${todayStr}).`, { tone: 'emerald', duration: 4500 });
  }
}

// ==================== A7: SWIPE KARTU TRANSAKSI MOBILE ====================
function attachMobileTxSwipeHandlers() {
  if (!txTableEditMode) return;
  const container = document.getElementById('transaction-mobile-cards');
  if (!container) return;

  const MAX_SWIPE = 156;
  const closeOtherCards = (exceptCard) => {
    container.querySelectorAll('.tx-swipe-card').forEach(card => {
      if (card === exceptCard) return;
      const inner = card.querySelector('.tx-swipe-inner');
      if (inner) {
        inner.style.transition = 'transform 0.2s ease';
        inner.style.transform = 'translateX(0px)';
      }
      card.dataset.swipeOpen = '0';
    });
  };

  container.querySelectorAll('.tx-swipe-card').forEach(card => {
    const inner = card.querySelector('.tx-swipe-inner');
    if (!inner || card.dataset.swipeBound === '1') return;
    card.dataset.swipeBound = '1';

    let startX = 0;
    let startY = 0;
    let baseOffset = 0;
    let curOffset = 0;
    let mode = null; // 'horizontal' | 'vertical'
    let isTracking = false;

    inner.addEventListener('touchstart', (e) => {
      isTracking = false;
      if (!txTableEditMode) return;
      if (!e.touches || e.touches.length !== 1) return;
      if (e.target.closest('button, input, label, a, select')) return;
      isTracking = true;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      baseOffset = card.dataset.swipeOpen === '1' ? -MAX_SWIPE : 0;
      curOffset = baseOffset;
      mode = null;
      inner.style.transition = 'none';
    }, { passive: true });

    inner.addEventListener('touchmove', (e) => {
      if (!isTracking || !e.touches || e.touches.length !== 1 || mode === 'vertical') return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;

      if (!mode) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          mode = 'vertical';
          return;
        }
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.15) {
          mode = 'horizontal';
          closeOtherCards(card);
        } else {
          return;
        }
      }

      if (mode === 'horizontal') {
        e.stopPropagation();
        curOffset = Math.max(-MAX_SWIPE, Math.min(0, baseOffset + dx));
        inner.style.transform = `translateX(${curOffset}px)`;
      }
    }, { passive: true });

    inner.addEventListener('touchend', () => {
      const wasHorizontal = isTracking && mode === 'horizontal';
      isTracking = false;
      if (!wasHorizontal) return;
      inner.style.transition = 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)';
      if (curOffset <= -55) {
        inner.style.transform = `translateX(-${MAX_SWIPE}px)`;
        card.dataset.swipeOpen = '1';
      } else {
        inner.style.transform = 'translateX(0px)';
        card.dataset.swipeOpen = '0';
      }
      mode = null;
    }, { passive: true });
  });
}

function renderTransactions() {
  syncTxTableEditModeUI();
  if (typeof updateTrashBinBadge === 'function') updateTrashBinBadge();
  if (typeof updateTxEditLogBadge === 'function') updateTxEditLogBadge();
  const tbody = document.getElementById('transaction-table-body');
  const mobileCards = document.getElementById('transaction-mobile-cards');
  const noTx = document.getElementById('no-tx-msg');
  if (tbody) tbody.innerHTML = '';
  if (mobileCards) mobileCards.innerHTML = '';

  // Bersihkan ID terpilih yang sudah tidak ada di daftar transaksi
  const validIdSet = new Set(transactions.map(t => t.id));
  selectedTxIds.forEach(id => {
    if (!validIdSet.has(id)) selectedTxIds.delete(id);
  });

  const filtered = getFilteredTransactions();

  // Ringkasan Periode mengikuti aturan Pengecualian Global agar selaras dengan Dasbor, Tren & Analisa
  const effectiveFiltered = typeof getEffectiveTransactions === 'function'
    ? getEffectiveTransactions('global', filtered)
    : filtered;
  let periodInflow = 0;
  let periodOutflow = 0;

  effectiveFiltered.forEach(tx => {
    const amt = parseFloat(tx.amount) || 0;
    const fee = parseFloat(tx.adminFee) || 0;

    if (tx.type === 'income') {
      periodInflow += amt;
    } else if (tx.type === 'expense') {
      periodOutflow += amt;
    } else if (tx.type === 'transfer' && fee > 0) {
      periodOutflow += fee;
    }
  });

  const hideIn = isMaskActive(dashPrivacy.income);
  const hideOut = isMaskActive(dashPrivacy.expense);
  const hideSav = isMaskActive(dashPrivacy.savings);

  const periodNetSavings = periodInflow - periodOutflow;
  const inDisplay = hideIn ? 'Rp ••••••' : `+${formatCurrency(periodInflow)}`;
  const outDisplay = hideOut ? 'Rp ••••••' : `-${formatCurrency(periodOutflow)}`;
  const savDisplay = hideSav
    ? 'Rp ••••••'
    : (periodNetSavings >= 0 ? `+${formatCurrency(periodNetSavings)}` : formatCurrency(periodNetSavings));
  const savColor = periodNetSavings >= 0 ? 'text-sky-700' : 'text-rose-700';

  const summaryEl = document.getElementById('transaction-period-summary');
  if (summaryEl) {
    summaryEl.innerHTML = `
      <div class="grid grid-cols-2 sm:flex sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4 w-full tabular-nums">
        <div class="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-1.5 py-0.5">
          <span class="text-slate-500 text-[11px] sm:text-xs">Total Transaksi:</span>
          <strong class="text-slate-800 text-xs sm:text-sm">${filtered.length} transaksi</strong>
        </div>
        <div class="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-1.5 py-0.5">
          <span class="text-slate-500 text-[11px] sm:text-xs">Total Pemasukan:</span>
          <strong class="text-emerald-700 text-xs sm:text-sm font-bold">${inDisplay}</strong>
        </div>
        <div class="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-1.5 py-0.5">
          <span class="text-slate-500 text-[11px] sm:text-xs">Total Pengeluaran:</span>
          <strong class="text-rose-700 text-xs sm:text-sm font-bold">${outDisplay}</strong>
        </div>
        <div class="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-1.5 py-0.5">
          <span class="text-slate-500 text-[11px] sm:text-xs">Tabungan Bersih:</span>
          <strong class="${hideSav ? 'text-slate-800' : savColor} text-xs sm:text-sm font-bold">${savDisplay}</strong>
        </div>
      </div>
    `;
  }

  // ==================== LOGIKA PAGINASI ====================
  const isAllTime = document.getElementById('filter-all-time')?.checked;
  const paginationWrap = document.getElementById('all-time-pagination');

  let displayedTxs = filtered;

  if (isAllTime) {
    if (paginationWrap) paginationWrap.classList.remove('hidden');

    const totalRecords = filtered.length;
    const totalPages = Math.ceil(totalRecords / allTimePageSize) || 1;

    if (allTimeCurrentPage > totalPages) allTimeCurrentPage = totalPages;
    if (allTimeCurrentPage < 1) allTimeCurrentPage = 1;

    const startIdx = (allTimeCurrentPage - 1) * allTimePageSize;
    const endIdx = Math.min(startIdx + allTimePageSize, totalRecords);

    displayedTxs = filtered.slice(startIdx, endIdx);

    const infoText = document.getElementById('pagination-info-text');
    if (infoText) {
      infoText.textContent = totalRecords === 0 
        ? 'Tidak ada data' 
        : `Menampilkan ${startIdx + 1}–${endIdx} dari ${totalRecords} transaksi`;
    }

    const pagesBadge = document.getElementById('pagination-pages-badge');
    if (pagesBadge) {
      pagesBadge.textContent = `${allTimeCurrentPage} / ${totalPages}`;
    }

    const btnFirst = document.getElementById('btn-page-first');
    const btnPrev = document.getElementById('btn-page-prev');
    const btnNext = document.getElementById('btn-page-next');
    const btnLast = document.getElementById('btn-page-last');

    if (btnFirst) btnFirst.disabled = (allTimeCurrentPage <= 1);
    if (btnPrev) btnPrev.disabled = (allTimeCurrentPage <= 1);
    if (btnNext) btnNext.disabled = (allTimeCurrentPage >= totalPages);
    if (btnLast) btnLast.disabled = (allTimeCurrentPage >= totalPages);

    const pageSizeSelect = document.getElementById('pagination-page-size');
    if (pageSizeSelect) pageSizeSelect.value = String(allTimePageSize);
  } else {
    if (paginationWrap) paginationWrap.classList.add('hidden');
    displayedTxs = filtered;
  }

  lastRenderedDisplayedTxIds = displayedTxs.map(t => t.id);

  if (displayedTxs.length === 0) {
    if (noTx) noTx.classList.remove('hidden');
    updateTxBulkBarUI([]);
    return;
  }
  if (noTx) noTx.classList.add('hidden');

  // ==================== A4: SUBTOTAL HARIAN PER TANGGAL ====================
  const dailySummaryMap = {};
  filtered.forEach(tx => {
    const dk = tx.date || '';
    if (!dailySummaryMap[dk]) dailySummaryMap[dk] = { inSum: 0, outSum: 0, count: 0 };
    dailySummaryMap[dk].count++;
  });
  effectiveFiltered.forEach(tx => {
    const dk = tx.date || '';
    if (!dailySummaryMap[dk]) dailySummaryMap[dk] = { inSum: 0, outSum: 0, count: 0 };
    const amt = parseFloat(tx.amount) || 0;
    const fee = parseFloat(tx.adminFee) || 0;
    if (tx.type === 'income') dailySummaryMap[dk].inSum += amt;
    else if (tx.type === 'expense') dailySummaryMap[dk].outSum += amt;
    else if (tx.type === 'transfer' && fee > 0) dailySummaryMap[dk].outSum += fee;
  });

  let lastRenderedDate = null;

  // Render tabel dan kartu mobile menggunakan data displayedTxs
  displayedTxs.forEach((tx, idx) => {
    const dateKey = tx.date || '';
    if (dateKey !== lastRenderedDate) {
      lastRenderedDate = dateKey;
      const dayStats = dailySummaryMap[dateKey] || { inSum: 0, outSum: 0, count: 0 };
      const dateGroupTitle = formatTxGroupDateLabel(dateKey);
      const dayInHtml = dayStats.inSum > 0
        ? `<span class="text-emerald-700 font-semibold tabular-nums">Masuk: ${hideIn ? 'Rp ••••••' : `+${formatCurrency(dayStats.inSum)}`}</span>`
        : '';
      const dayOutHtml = dayStats.outSum > 0
        ? `<span class="text-rose-700 font-semibold tabular-nums">Keluar: ${hideOut ? 'Rp ••••••' : `-${formatCurrency(dayStats.outSum)}`}</span>`
        : '';
      const daySubtotalBadges = [dayInHtml, dayOutHtml].filter(Boolean).join('<span class="text-slate-300 mx-1.5">•</span>');

      if (tbody) {
        const groupTr = document.createElement('tr');
        groupTr.className = 'tx-date-group-row bg-slate-50/90 border-y border-slate-200/75';
        groupTr.innerHTML = `
          <td colspan="${txTableEditMode ? 8 : 6}" class="px-3 py-2">
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div class="flex items-center gap-2 font-semibold text-slate-700">
                <i data-lucide="calendar-days" class="w-3.5 h-3.5 text-slate-400"></i>
                <span>${escapeHtml(dateGroupTitle)}</span>
                <span class="text-[10px] font-medium px-1.5 py-0.5 rounded bg-white border border-slate-200/80 text-slate-500 tabular-nums">${dayStats.count} trx</span>
              </div>
              <div class="text-[11px] flex items-center flex-wrap">${daySubtotalBadges || '<span class="text-slate-400">Transfer / Non-Arus</span>'}</div>
            </div>
          </td>
        `;
        tbody.appendChild(groupTr);
      }

      if (mobileCards) {
        const groupMob = document.createElement('div');
        groupMob.className = 'tx-date-group-header px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-wrap items-center justify-between gap-1.5 text-xs';
        groupMob.innerHTML = `
          <div class="flex items-center gap-1.5 font-semibold text-slate-700 min-w-0">
            <i data-lucide="calendar-days" class="w-3.5 h-3.5 text-slate-400 shrink-0"></i>
            <span class="truncate">${escapeHtml(dateGroupTitle)}</span>
          </div>
          <div class="text-[11px] flex items-center shrink-0">${daySubtotalBadges || '<span class="text-slate-400">Transfer</span>'}</div>
        `;
        mobileCards.appendChild(groupMob);
      }
    }

    const acc = accounts.find(a => a.id === tx.accountId)?.name || 'Tidak Diketahui';
    const isExpense = tx.type === 'expense';
    const isTransfer = tx.type === 'transfer';
    const isSelected = selectedTxIds.has(tx.id);
    const exclState = typeof getTxGlobalExclusionState === 'function' ? getTxGlobalExclusionState(tx) : 'none';
    const exclIconTooltip = exclState === 'partial'
      ? 'Sebagian kategori/subkategori split dikecualikan dari perhitungan global'
      : 'Dikecualikan dari perhitungan global';
    const exclIconHtml = exclState !== 'none'
      ? `<span class="inline-flex items-center justify-center w-5 h-5 rounded-md ${exclState === 'partial' ? 'bg-amber-50 text-amber-600 border border-amber-200/80' : 'bg-slate-100 text-slate-500 border border-slate-200/90'} shrink-0 align-middle" data-tooltip="${exclIconTooltip}" aria-label="${exclIconTooltip}"><i data-lucide="eye-off" class="w-3 h-3"></i></span>`
      : '';

    let sourceColHtml = escapeHtml(acc);
    let categoryColHtml = '';
    let subcatColHtml = escapeHtml(tx.subcategory || '-');
    let amountColHtml = '';

    if (isTransfer) {
      const toAcc = accounts.find(a => a.id === tx.toAccountId)?.name || 'Tidak Diketahui';
      const fee = parseFloat(tx.adminFee) || 0;
      sourceColHtml = `
        <span class="flex items-center gap-1 font-medium text-slate-800">
          ${escapeHtml(acc)} <i data-lucide="arrow-right" class="w-3.5 h-3.5 text-sky-600/80 inline shrink-0"></i> ${escapeHtml(toAcc)}
        </span>
      `;
      categoryColHtml = `<span class="inline-flex items-center gap-1">${exclIconHtml}<span class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-sky-50/70 text-sky-800 border border-sky-200/60">Transfer</span></span>`;
      subcatColHtml = `<span class="text-slate-400">Pindah Dana</span>`;
      amountColHtml = `
        <span class="text-sky-700 font-bold whitespace-nowrap tabular-nums">${isGlobalPrivacyActive() ? '⇄ Rp ••••••' : `⇄ ${formatCurrency(tx.amount)}`}</span>
        ${fee > 0 ? `<div class="text-[10px] text-rose-600/85 font-medium mt-0.5 tabular-nums">(Admin: ${hideOut ? 'Rp ••••••' : formatCurrency(fee)})</div>` : ''}
      `;
    } else if (Array.isArray(tx.splits) && tx.splits.length >= 2) {
      const splitHide = isExpense ? hideOut : hideIn;
      const splitSummaryItems = tx.splits.map(s => {
        const sCat = categories.find(c => c.id === s.categoryId)?.name || 'Kategori';
        const sSub = s.subcategory ? ` (${s.subcategory})` : '';
        return `${escapeHtml(sCat)}${escapeHtml(sSub)}: <strong>${splitHide ? 'Rp ••••••' : formatCurrency(s.amount)}</strong>`;
      });
      categoryColHtml = `
        <div class="inline-flex items-center gap-1 flex-wrap">
          ${exclIconHtml}
          <span class="px-2 py-0.5 rounded-md text-[11px] font-semibold border ${isExpense ? 'bg-rose-50/60 text-rose-800 border-rose-200/60' : 'bg-emerald-50/60 text-emerald-800 border-emerald-200/60'}">Split (${tx.splits.length} Kategori)</span>
        </div>
      `;
      subcatColHtml = `<div class="text-[11px] text-slate-600 leading-snug space-y-0.5 tabular-nums">${splitSummaryItems.map(item => `<div>• ${item}</div>`).join('')}</div>`;
      amountColHtml = `<span class="${isExpense ? 'text-rose-700' : 'text-emerald-700'} font-bold whitespace-nowrap tabular-nums">${splitHide ? 'Rp ••••••' : `${isExpense ? '-' : '+'}${formatCurrency(tx.amount)}`}</span>`;
    } else {
      const cat = categories.find(c => c.id === tx.categoryId)?.name || 'Kategori Lain';
      const singleHide = isExpense ? hideOut : hideIn;
      categoryColHtml = `<span class="inline-flex items-center gap-1">${exclIconHtml}<span class="px-2 py-0.5 rounded-md text-[11px] font-semibold border ${isExpense ? 'bg-rose-50/60 text-rose-800 border-rose-200/60' : 'bg-emerald-50/60 text-emerald-800 border-emerald-200/60'}">${escapeHtml(cat)}</span></span>`;
      amountColHtml = `<span class="${isExpense ? 'text-rose-700' : 'text-emerald-700'} font-bold whitespace-nowrap tabular-nums">${singleHide ? 'Rp ••••••' : `${isExpense ? '-' : '+'}${formatCurrency(tx.amount)}`}</span>`;
    }

    const canMoveUp = (idx > 0 && displayedTxs[idx - 1].date === tx.date);
    const canMoveDown = (idx < displayedTxs.length - 1 && displayedTxs[idx + 1].date === tx.date);

    const rawNote = String(tx.note || '');
    const normalizedNote = rawNote.replace(/\r\n?/g, '\n');
    const trimmedNote = normalizedNote.trim();
    const isLongNote = normalizedNote.length > 35 || normalizedNote.includes('\n');
    const formattedFullNote = escapeHtml(normalizedNote).replace(/\n/g, '<br/>');
    const firstNonEmptyLine = trimmedNote.split('\n')[0] || '';
    const firstLineNote = escapeHtml(firstNonEmptyLine.slice(0, 35)) + (isLongNote ? '...' : '');
    const safeTxAttrId = escapeHtml(String(tx.id));
    const safeTxJsArg = escapeJsStrForAttr(tx.id);

    let noteHtml = `<span class="text-slate-400 italic text-xs">-</span>`;
    if (trimmedNote !== '') {
      if (!isLongNote) {
        noteHtml = `<div class="whitespace-pre-line break-words [overflow-wrap:anywhere] text-xs text-slate-700">${escapeHtml(normalizedNote)}</div>`;
      } else {
        noteHtml = `
          <div class="tx-note-box text-xs min-w-0" data-tx-note-box="1" data-tx-note-id="${safeTxAttrId}">
            <div class="tx-note-prev text-slate-700 break-words [overflow-wrap:anywhere]">
              <span>${firstLineNote}</span>
              <button type="button" onclick="toggleNoteExpand(this)" class="ml-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 underline cursor-pointer">
                Lihat
              </button>
            </div>
            <div class="tx-note-full hidden text-slate-700 bg-slate-50 p-2 rounded-lg border border-slate-200 mt-1 leading-relaxed break-words [overflow-wrap:anywhere] max-w-md sm:max-w-lg">
              ${formattedFullNote}
              <div class="mt-1.5">
                <button type="button" onclick="toggleNoteExpand(this)" class="text-[10px] font-semibold text-slate-500 hover:text-slate-800 underline cursor-pointer">
                  Tutup
                </button>
              </div>
            </div>
          </div>
        `;
      }
    }

    const tagsHtml = (Array.isArray(tx.tags) && tx.tags.length > 0)
      ? `<div class="flex flex-wrap gap-1 mt-1">${tx.tags.map(tg => `<span class="inline-block px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 border border-slate-200/80 text-[10px] font-medium">#${escapeHtml(tg)}</span>`).join('')}</div>`
      : '';

    const noteWithTagsHtml = (trimmedNote === '' && tagsHtml) ? tagsHtml : `${noteHtml}${tagsHtml}`;

    // Tampilan Desktop (Tabel)
    if (tbody) {
      const tr = document.createElement('tr');
      const exclRowCls = exclState === 'full' ? 'ft-tx-excluded-full' : (exclState === 'partial' ? 'ft-tx-excluded-partial' : '');
      tr.className = `transition border-b border-slate-100 ${exclRowCls ? exclRowCls : 'hover:bg-slate-50/80'} ${isSelected ? 'bg-slate-100/80' : ''}`;
      tr.innerHTML = `
        <td class="tx-col-select px-2.5 py-3 text-center w-9 ${txTableEditMode ? '' : 'hidden'}">
          <input type="checkbox" data-tx-id="${safeTxAttrId}" ${isSelected ? 'checked' : ''} onchange="toggleTxSelection('${safeTxJsArg}', this.checked)" aria-label="Pilih transaksi" class="tx-row-chk rounded text-emerald-600 focus:ring-slate-400 h-4 w-4 cursor-pointer" />
        </td>
        <td class="px-3 py-3 whitespace-nowrap text-slate-500 font-medium tabular-nums">${escapeHtml(tx.date)}</td>
        <td class="px-3 py-3 text-slate-700">${sourceColHtml}</td>
        <td class="px-3 py-3">${categoryColHtml}</td>
        <td class="px-3 py-3 text-slate-500">${subcatColHtml}</td>
        <td class="px-3 py-3">${noteWithTagsHtml}</td>
        <td class="px-3 py-3 text-right">${amountColHtml}</td>
        <td class="tx-col-actions px-3 py-3 text-center whitespace-nowrap ${txTableEditMode ? '' : 'hidden'}">
          <div class="inline-flex items-center justify-center gap-1.5">
            ${canMoveUp ? `
              <button type="button" onclick="moveTransaction('${safeTxJsArg}', 'up')" data-tooltip="Pindahkan transaksi ke atas" aria-label="Pindahkan transaksi ke atas" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition shrink-0">
                <i data-lucide="arrow-up" class="w-4 h-4"></i>
              </button>
            ` : `
              <button type="button" disabled aria-label="Tidak dapat dipindah ke atas" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-100 bg-slate-50 text-slate-300 cursor-not-allowed shrink-0">
                <i data-lucide="arrow-up" class="w-4 h-4"></i>
              </button>
            `}
            ${canMoveDown ? `
              <button type="button" onclick="moveTransaction('${safeTxJsArg}', 'down')" data-tooltip="Pindahkan transaksi ke bawah" aria-label="Pindahkan transaksi ke bawah" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition shrink-0">
                <i data-lucide="arrow-down" class="w-4 h-4"></i>
              </button>
            ` : `
              <button type="button" disabled aria-label="Tidak dapat dipindah ke bawah" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-100 bg-slate-50 text-slate-300 cursor-not-allowed shrink-0">
                <i data-lucide="arrow-down" class="w-4 h-4"></i>
              </button>
            `}
            <button type="button" onclick="duplicateTransaction('${safeTxJsArg}')" data-tooltip="Duplikat ke hari ini" aria-label="Duplikat transaksi" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition shrink-0">
              <i data-lucide="copy" class="w-4 h-4"></i>
            </button>
            <button type="button" onclick="editTransaction('${safeTxJsArg}')" data-tooltip="Ubah transaksi" aria-label="Ubah transaksi" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-emerald-700 transition shrink-0">
              <i data-lucide="edit-3" class="w-4 h-4"></i>
            </button>
            <button type="button" onclick="deleteTransaction('${safeTxJsArg}')" data-tooltip="Hapus transaksi" aria-label="Hapus transaksi" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition shrink-0">
              <i data-lucide="trash-2" class="w-4 h-4"></i>
            </button>
          </div>
        </td>
      `;
      tbody.appendChild(tr);
    }

    // Tampilan Mobile (Kartu Responsif; opsi pilih/edit/salin/hapus tampil saat Mode Edit aktif)
    if (mobileCards) {
      const wrapper = document.createElement('div');
      wrapper.className = txTableEditMode ? 'tx-swipe-card rounded-xl' : 'rounded-xl';
      if (txTableEditMode) {
        wrapper.setAttribute('data-tx-swipe-card', 'true');
      }
      wrapper.setAttribute('data-tx-id', String(tx.id));

      const hasSplit = !isTransfer && Array.isArray(tx.splits) && tx.splits.length >= 2;
      const swipeActionsHtml = txTableEditMode ? `
        <div class="tx-swipe-actions" data-no-tab-swipe="true">
          <button type="button" onclick="editTransaction('${safeTxJsArg}')" class="w-[52px] h-full bg-slate-700 text-white flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold">
            <i data-lucide="edit-3" class="w-4 h-4"></i>
            <span>Ubah</span>
          </button>
          <button type="button" onclick="duplicateTransaction('${safeTxJsArg}')" class="w-[52px] h-full bg-slate-600 text-white flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold">
            <i data-lucide="copy" class="w-4 h-4"></i>
            <span>Salin</span>
          </button>
          <button type="button" onclick="deleteTransaction('${safeTxJsArg}')" class="w-[52px] h-full bg-rose-600/90 text-white flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold rounded-r-xl">
            <i data-lucide="trash-2" class="w-4 h-4"></i>
            <span>Hapus</span>
          </button>
        </div>
      ` : '';

      const mobileFooterActionsHtml = txTableEditMode ? `
        <div class="flex items-center justify-between pt-2 border-t border-slate-100">
          <div class="flex items-center gap-1.5">
            ${canMoveUp ? `
              <button type="button" onclick="moveTransaction('${safeTxJsArg}', 'up')" data-tooltip="Pindahkan ke atas" aria-label="Pindahkan ke atas" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition shrink-0">
                <i data-lucide="arrow-up" class="w-4 h-4"></i>
              </button>
            ` : `
              <button type="button" disabled aria-label="Tidak dapat dipindah ke atas" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-100 bg-slate-50 text-slate-300 cursor-not-allowed shrink-0">
                <i data-lucide="arrow-up" class="w-4 h-4"></i>
              </button>
            `}
            ${canMoveDown ? `
              <button type="button" onclick="moveTransaction('${safeTxJsArg}', 'down')" data-tooltip="Pindahkan ke bawah" aria-label="Pindahkan ke bawah" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition shrink-0">
                <i data-lucide="arrow-down" class="w-4 h-4"></i>
              </button>
            ` : `
              <button type="button" disabled aria-label="Tidak dapat dipindah ke bawah" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-100 bg-slate-50 text-slate-300 cursor-not-allowed shrink-0">
                <i data-lucide="arrow-down" class="w-4 h-4"></i>
              </button>
            `}
          </div>

          <div class="flex items-center gap-1.5">
            <button type="button" onclick="duplicateTransaction('${safeTxJsArg}')" data-tooltip="Duplikat ke hari ini" aria-label="Duplikat transaksi" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition shrink-0">
              <i data-lucide="copy" class="w-4 h-4"></i>
            </button>
            <button type="button" onclick="editTransaction('${safeTxJsArg}')" data-tooltip="Ubah transaksi" aria-label="Ubah transaksi" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-emerald-700 transition shrink-0">
              <i data-lucide="edit-3" class="w-4 h-4"></i>
            </button>
            <button type="button" onclick="deleteTransaction('${safeTxJsArg}')" data-tooltip="Hapus transaksi" aria-label="Hapus transaksi" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition shrink-0">
              <i data-lucide="trash-2" class="w-4 h-4"></i>
            </button>
          </div>
        </div>
      ` : '';

      const exclCardCls = exclState === 'full' ? 'ft-tx-excluded-full' : (exclState === 'partial' ? 'ft-tx-excluded-partial' : 'bg-white');
      wrapper.innerHTML = `
        ${swipeActionsHtml}
        <div class="${txTableEditMode ? 'tx-swipe-inner ' : ''}${exclCardCls} p-3.5 rounded-xl border ${isSelected ? 'border-slate-400 ring-1 ring-slate-300' : 'border-slate-200/90'} shadow-2xs space-y-2.5">
          <div class="flex items-center justify-between border-b border-slate-100 pb-2 gap-2">
            <div class="flex items-center gap-2 min-w-0">
              ${txTableEditMode ? `<input type="checkbox" data-tx-id="${safeTxAttrId}" ${isSelected ? 'checked' : ''} onclick="event.stopPropagation()" onchange="toggleTxSelection('${safeTxJsArg}', this.checked)" aria-label="Pilih transaksi" class="tx-row-chk rounded text-emerald-600 focus:ring-slate-400 h-4 w-4 cursor-pointer shrink-0" />` : ''}
              <span class="text-xs font-medium text-slate-500 flex items-center gap-1.5 truncate tabular-nums">
                <i data-lucide="calendar" class="w-3.5 h-3.5 shrink-0 text-slate-400"></i> ${escapeHtml(tx.date)}
              </span>
            </div>
            <div class="shrink-0">${categoryColHtml}</div>
          </div>
          
          <div class="flex items-center justify-between gap-2">
            <div class="min-w-0">
              <span class="text-[10px] text-slate-400 uppercase font-semibold block">Sumber / Rekening</span>
              <div class="text-xs font-semibold text-slate-800">${sourceColHtml}</div>
            </div>
            <div class="text-right shrink-0">
              <span class="text-[10px] text-slate-400 uppercase font-semibold block">Nominal</span>
              <div class="text-sm font-bold">${amountColHtml}</div>
            </div>
          </div>

          ${hasSplit ? `
            <div class="text-[11px] bg-slate-50 border border-slate-200/80 px-2.5 py-1.5 rounded-lg space-y-0.5">
              <span class="text-[10px] font-bold text-slate-700 uppercase block">Rincian Split:</span>
              ${subcatColHtml}
            </div>
          ` : (tx.subcategory && !isTransfer ? `
            <div class="text-[11px] text-slate-500 flex items-center gap-1 bg-slate-50/80 px-2.5 py-1 rounded-lg">
              <span class="text-slate-400">Subkategori:</span>
              <span class="font-medium text-slate-700">${escapeHtml(tx.subcategory)}</span>
            </div>
          ` : '')}

          ${(trimmedNote !== '' || tagsHtml) ? `
            <div class="text-xs bg-slate-50/70 p-2.5 rounded-lg border border-slate-100">
              ${noteWithTagsHtml}
            </div>
          ` : ''}

          ${mobileFooterActionsHtml}
        </div>
      `;
      mobileCards.appendChild(wrapper);
    }
  });

  updateTxBulkBarUI(lastRenderedDisplayedTxIds);
  attachMobileTxSwipeHandlers();
  lucide.createIcons();
}

// ==================== SPLIT KATEGORI & TAG MODAL ENGINE ====================
let activeTxModalSplits = [];
let activeTxModalTags = [];

function getActiveModalTxTags() {
  return [...activeTxModalTags];
}

function setActiveModalTxTags(tags) {
  activeTxModalTags = normalizeTxTags(tags || []);
  const inp = document.getElementById('tx-tags-input');
  if (inp) inp.value = '';
  renderTxModalTagsUI();
}

function commitTxTagInput() {
  const inp = document.getElementById('tx-tags-input');
  if (!inp) return;
  const raw = inp.value.trim();
  if (!raw) return;
  activeTxModalTags = normalizeTxTags([...activeTxModalTags, ...normalizeTxTags(raw)]);
  inp.value = '';
  renderTxModalTagsUI();
}

function onTxTagInputKeydown(event) {
  if (event.key === 'Enter' || event.key === ',') {
    event.preventDefault();
    commitTxTagInput();
  }
}

function removeModalTagChip(tag) {
  activeTxModalTags = activeTxModalTags.filter(t => t.toLowerCase() !== String(tag).toLowerCase());
  renderTxModalTagsUI();
}

function toggleModalTagChip(tag) {
  const exists = activeTxModalTags.some(t => t.toLowerCase() === String(tag).toLowerCase());
  if (exists) {
    removeModalTagChip(tag);
  } else {
    activeTxModalTags = normalizeTxTags([...activeTxModalTags, tag]);
    renderTxModalTagsUI();
  }
}

function renderTxModalTagsUI() {
  const chipsEl = document.getElementById('tx-tags-chips');
  const sugEl = document.getElementById('tx-tags-suggestions');
  if (chipsEl) {
    chipsEl.innerHTML = activeTxModalTags.map(tg => `
      <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-bold">
        <span>#${escapeHtml(tg)}</span>
        <button type="button" data-tag="${escapeHtml(tg)}" onclick="removeModalTagChip(this.getAttribute('data-tag'))" class="text-indigo-500 hover:text-rose-600 leading-none" aria-label="Hapus tag">×</button>
      </span>
    `).join('');
  }
  if (sugEl) {
    const used = collectAllUsedTags().filter(u => !activeTxModalTags.some(a => a.toLowerCase() === u.toLowerCase())).slice(0, 8);
    if (used.length > 0) {
      sugEl.innerHTML = `<span class="text-[10px] text-slate-400 self-center mr-1">Tag pernah dipakai:</span>` +
        used.map(u => `<button type="button" data-tag="${escapeHtml(u)}" onclick="toggleModalTagChip(this.getAttribute('data-tag'))" class="px-2 py-0.5 rounded-full bg-slate-100 hover:bg-indigo-50 text-slate-600 hover:text-indigo-700 border border-slate-200 text-[10px] font-semibold transition">+ #${escapeHtml(u)}</button>`).join('');
    } else {
      sugEl.innerHTML = '';
    }
  }
}

const splitComboState = {};

function getSplitComboKey(idx, field) {
  return `${idx}:${field}`;
}

function getSplitComboStateObj(idx, field) {
  const k = getSplitComboKey(idx, field);
  if (!splitComboState[k]) {
    splitComboState[k] = { searchActive: false, activeIndex: -1, blurTimer: null };
  }
  return splitComboState[k];
}

function getSplitComboOptions(idx, field) {
  const type = document.querySelector('input[name="tx-type"]:checked')?.value || 'expense';
  const typeCats = categories.filter(c => c.type === type).sort((a, b) => compareLabelsAsc(a.name, b.name));
  if (field === 'cat') {
    return typeCats.map(c => ({ value: c.id, label: c.name }));
  }
  const row = activeTxModalSplits[idx];
  const selectedCat = row ? (typeCats.find(c => c.id === row.categoryId) || typeCats[0]) : typeCats[0];
  const subs = (selectedCat && Array.isArray(selectedCat.subcategories))
    ? [...selectedCat.subcategories].sort((a, b) => compareLabelsAsc(a, b))
    : [];
  return [
    { value: '', label: 'Tanpa Subkategori' },
    ...subs.map(s => ({ value: s, label: s }))
  ];
}

function getFilteredSplitComboOptions(idx, field, useQuery = false) {
  const inp = document.getElementById(`tx-split-${idx}-${field}-search`);
  const allOpts = getSplitComboOptions(idx, field);
  const q = useQuery ? String(inp?.value || '').trim().toLowerCase() : '';
  if (!q) return allOpts;

  const matched = allOpts.filter(o => {
    const lbl = o.label.toLowerCase();
    return lbl.includes(q) || (field === 'sub' && o.value === '' && 'tanpa'.includes(q));
  });
  matched.sort((a, b) => {
    const aStarts = a.label.toLowerCase().startsWith(q) ? 0 : 1;
    const bStarts = b.label.toLowerCase().startsWith(q) ? 0 : 1;
    if (aStarts !== bStarts) return aStarts - bStarts;
    return compareLabelsAsc(a.label, b.label);
  });
  return matched;
}

function syncSplitComboDisplay(idx, field) {
  const inp = document.getElementById(`tx-split-${idx}-${field}-search`);
  const row = activeTxModalSplits[idx];
  if (!inp || !row) return;
  const opts = getSplitComboOptions(idx, field);
  if (field === 'cat') {
    const found = opts.find(o => o.value === row.categoryId);
    inp.value = found ? found.label : '';
  } else {
    inp.value = row.subcategory ? row.subcategory : '';
  }
}

function closeSplitComboDropdown(idx, field, restoreDisplay = true) {
  const dd = document.getElementById(`tx-split-${idx}-${field}-dropdown`);
  if (dd) {
    dd.classList.add('hidden');
    resetTxDropdownPosition(dd);
  }
  const st = getSplitComboStateObj(idx, field);
  st.searchActive = false;
  st.activeIndex = -1;
  if (restoreDisplay) syncSplitComboDisplay(idx, field);
}

function closeAllSplitComboDropdowns(exceptKey = null) {
  Object.keys(splitComboState).forEach(k => {
    if (k === exceptKey) return;
    const [idxStr, field] = k.split(':');
    closeSplitComboDropdown(parseInt(idxStr, 10), field, true);
  });
}

function renderSplitComboDropdown(idx, field) {
  const dd = document.getElementById(`tx-split-${idx}-${field}-dropdown`);
  const row = activeTxModalSplits[idx];
  if (!dd || !row) return;
  const st = getSplitComboStateObj(idx, field);
  const filtered = getFilteredSplitComboOptions(idx, field, Boolean(st.searchActive));
  const currentVal = field === 'cat' ? (row.categoryId || '') : (row.subcategory || '');

  if (filtered.length === 0) {
    dd.innerHTML = `<div class="px-2 py-1.5 text-[10px] text-slate-400 italic text-center">Tidak ada hasil</div>`;
    st.activeIndex = -1;
    return;
  }

  if (st.activeIndex >= filtered.length) {
    st.activeIndex = filtered.length - 1;
  }

  dd.innerHTML = filtered.map((opt, oIdx) => {
    const isSelected = opt.value === currentVal;
    const isHighlighted = oIdx === st.activeIndex;
    const encVal = encodeURIComponent(opt.value);
    return `
      <button type="button" data-split-combo-idx="${oIdx}"
        onmousedown="event.preventDefault(); selectSplitComboOption(${idx}, '${field}', decodeURIComponent('${encVal}'))"
        onclick="selectSplitComboOption(${idx}, '${field}', decodeURIComponent('${encVal}'))"
        class="w-full text-left px-2 py-1.5 rounded-lg flex items-center justify-between gap-1.5 transition text-[11px] ${
          isHighlighted
            ? 'bg-emerald-100 text-emerald-950 font-bold'
            : (isSelected ? 'bg-emerald-50 text-emerald-800 font-bold' : 'text-slate-700 hover:bg-slate-100 font-medium')
        }">
        <span class="truncate">${escapeHtml(opt.label)}</span>
        ${isSelected ? '<i data-lucide="check" class="w-3 h-3 text-emerald-600 shrink-0"></i>' : ''}
      </button>
    `;
  }).join('');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function openSplitCombo(idx, field) {
  const st = getSplitComboStateObj(idx, field);
  if (st.blurTimer) {
    clearTimeout(st.blurTimer);
    st.blurTimer = null;
  }
  closeAllSplitComboDropdowns(getSplitComboKey(idx, field));
  st.searchActive = false;
  st.activeIndex = -1;
  const dd = document.getElementById(`tx-split-${idx}-${field}-dropdown`);
  const inp = document.getElementById(`tx-split-${idx}-${field}-search`);
  if (!dd) return;
  dd.classList.remove('hidden');
  renderSplitComboDropdown(idx, field);
  positionTxDropdownWithinVisibleArea(inp, dd);
  if (inp && typeof inp.select === 'function') {
    try { inp.select(); } catch (_) {}
  }
  setTimeout(() => positionTxDropdownWithinVisibleArea(inp, dd), 120);
  setTimeout(() => positionTxDropdownWithinVisibleArea(inp, dd), 280);
}

function toggleSplitCombo(idx, field, event) {
  if (event) event.stopPropagation();
  const dd = document.getElementById(`tx-split-${idx}-${field}-dropdown`);
  const inp = document.getElementById(`tx-split-${idx}-${field}-search`);
  if (!dd) return;
  if (dd.classList.contains('hidden')) {
    if (inp) inp.focus();
    openSplitCombo(idx, field);
  } else {
    closeSplitComboDropdown(idx, field, true);
  }
}

function onSplitComboInput(idx, field) {
  const st = getSplitComboStateObj(idx, field);
  st.searchActive = true;
  st.activeIndex = 0;
  const dd = document.getElementById(`tx-split-${idx}-${field}-dropdown`);
  const inp = document.getElementById(`tx-split-${idx}-${field}-search`);
  if (dd) dd.classList.remove('hidden');
  renderSplitComboDropdown(idx, field);
  positionTxDropdownWithinVisibleArea(inp, dd);
}

function selectSplitComboOption(idx, field, value) {
  const st = getSplitComboStateObj(idx, field);
  if (st.blurTimer) {
    clearTimeout(st.blurTimer);
    st.blurTimer = null;
  }
  if (field === 'cat') {
    closeSplitComboDropdown(idx, 'cat', false);
    onSplitRowCategoryChange(idx, value);
  } else {
    onSplitRowFieldChange(idx, 'subcategory', value);
    closeSplitComboDropdown(idx, 'sub', false);
    syncSplitComboDisplay(idx, 'sub');
  }
}

function commitBestSplitComboMatch(idx, field) {
  const st = getSplitComboStateObj(idx, field);
  if (st.blurTimer) {
    clearTimeout(st.blurTimer);
    st.blurTimer = null;
  }
  const inp = document.getElementById(`tx-split-${idx}-${field}-search`);
  const raw = String(inp?.value || '').trim();
  const allOpts = getSplitComboOptions(idx, field);

  if (field === 'sub' && raw === '') {
    selectSplitComboOption(idx, 'sub', '');
    return true;
  }

  const exact = allOpts.find(o => !(field === 'sub' && o.value === '') && o.label.trim().toLowerCase() === raw.toLowerCase());
  if (exact) {
    selectSplitComboOption(idx, field, exact.value);
    return true;
  }

  const useQuery = Boolean(st.searchActive) || raw !== '';
  const filtered = getFilteredSplitComboOptions(idx, field, useQuery);
  if (filtered.length > 0) {
    const pickIdx = (st.activeIndex >= 0 && st.activeIndex < filtered.length) ? st.activeIndex : 0;
    selectSplitComboOption(idx, field, filtered[pickIdx].value);
    return true;
  }

  closeSplitComboDropdown(idx, field, true);
  return false;
}

function onSplitComboKeydown(idx, field, event) {
  const dd = document.getElementById(`tx-split-${idx}-${field}-dropdown`);
  const isOpen = dd && !dd.classList.contains('hidden');
  const st = getSplitComboStateObj(idx, field);
  const isEnter = event && (
    event.key === 'Enter' ||
    event.code === 'Enter' ||
    event.code === 'NumpadEnter' ||
    event.keyCode === 13 ||
    event.which === 13
  );

  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (!isOpen) {
      openSplitCombo(idx, field);
      return;
    }
    const buttons = dd.querySelectorAll('button[data-split-combo-idx]');
    if (buttons.length === 0) return;
    if (event.key === 'ArrowDown') {
      st.activeIndex = (st.activeIndex + 1) % buttons.length;
    } else {
      st.activeIndex = st.activeIndex <= 0 ? buttons.length - 1 : st.activeIndex - 1;
    }
    renderSplitComboDropdown(idx, field);
    const activeBtn = dd.querySelector(`button[data-split-combo-idx="${st.activeIndex}"]`);
    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      activeBtn.scrollIntoView({ block: 'nearest' });
    }
    return;
  }

  if (isEnter && (isOpen || st.searchActive)) {
    event.preventDefault();
    event.stopPropagation();
    commitBestSplitComboMatch(idx, field);
    return;
  }

  if (event.key === 'Escape' && isOpen) {
    event.preventDefault();
    closeSplitComboDropdown(idx, field, true);
  }
}

function onSplitComboKeyup(idx, field, event) {
  const st = getSplitComboStateObj(idx, field);
  const isEnter = event && (
    event.key === 'Enter' ||
    event.code === 'Enter' ||
    event.code === 'NumpadEnter' ||
    event.keyCode === 13 ||
    event.which === 13
  );
  if (isEnter && st.searchActive) {
    event.preventDefault();
    event.stopPropagation();
    commitBestSplitComboMatch(idx, field);
  }
}

function onSplitComboBeforeInput(idx, field, event) {
  if (event && event.inputType === 'insertLineBreak') {
    event.preventDefault();
    commitBestSplitComboMatch(idx, field);
  }
}

function onSplitComboChange(idx, field) {
  const st = getSplitComboStateObj(idx, field);
  if (st.searchActive) {
    commitBestSplitComboMatch(idx, field);
  }
}

function onSplitComboBlur(idx, field) {
  const st = getSplitComboStateObj(idx, field);
  st.blurTimer = setTimeout(() => {
    st.blurTimer = null;
    if (st.searchActive) {
      commitBestSplitComboMatch(idx, field);
      return;
    }
    closeSplitComboDropdown(idx, field, true);
  }, 140);
}

function commitAllActiveSplitCombos() {
  Object.keys(splitComboState).forEach(k => {
    if (splitComboState[k]?.searchActive) {
      const [idxStr, field] = k.split(':');
      commitBestSplitComboMatch(parseInt(idxStr, 10), field);
    }
  });
}

function renderTxSplitRows() {
  const rowsWrap = document.getElementById('tx-splits-rows');
  if (!rowsWrap) return;
  Object.keys(splitComboState).forEach(k => {
    if (splitComboState[k]?.blurTimer) clearTimeout(splitComboState[k].blurTimer);
    delete splitComboState[k];
  });
  const type = document.querySelector('input[name="tx-type"]:checked')?.value || 'expense';
  const typeCats = categories.filter(c => c.type === type).sort((a, b) => compareLabelsAsc(a.name, b.name));

  rowsWrap.innerHTML = activeTxModalSplits.map((row, idx) => {
    const selectedCat = typeCats.find(c => c.id === row.categoryId) || typeCats[0];
    if (selectedCat && row.categoryId !== selectedCat.id) {
      row.categoryId = selectedCat.id;
    }
    const selectedCatLabel = selectedCat ? selectedCat.name : '';

    return `
      <div class="p-1.5 bg-white border border-slate-200 rounded-xl shadow-2xs space-y-1" data-split-idx="${idx}">
        <div class="flex items-center gap-1 min-w-0">
          <span class="w-5 h-5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-extrabold inline-flex items-center justify-center shrink-0">${idx + 1}</span>
          <div id="tx-split-${idx}-cat-wrap" class="relative flex-1 min-w-0">
            <input type="text" id="tx-split-${idx}-cat-search" value="${escapeHtml(selectedCatLabel)}" placeholder="-- Kategori --"
              autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done"
              aria-label="Kategori split ${idx + 1}"
              onfocus="openSplitCombo(${idx}, 'cat')"
              oninput="onSplitComboInput(${idx}, 'cat')"
              onkeydown="onSplitComboKeydown(${idx}, 'cat', event)"
              onbeforeinput="onSplitComboBeforeInput(${idx}, 'cat', event)"
              onkeyup="onSplitComboKeyup(${idx}, 'cat', event)"
              onchange="onSplitComboChange(${idx}, 'cat')"
              onblur="onSplitComboBlur(${idx}, 'cat')"
              class="w-full h-7 pl-1.5 pr-5 border border-slate-300 rounded-lg text-[11px] font-medium text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500 bg-white truncate" />
            <button type="button" tabindex="-1" onclick="toggleSplitCombo(${idx}, 'cat', event)" aria-label="Pilih kategori split ${idx + 1}"
              class="absolute right-0 top-0 h-7 w-5 flex items-center justify-center text-slate-400 hover:text-slate-600">
              <i data-lucide="chevron-down" class="w-3 h-3"></i>
            </button>
            <div id="tx-split-${idx}-cat-dropdown" class="hidden absolute z-[180] left-0 top-full mt-1 w-full min-w-[160px] bg-white border border-slate-200 rounded-xl shadow-xl p-1 max-h-44 overflow-y-auto text-[11px]"></div>
          </div>
          <div id="tx-split-${idx}-sub-wrap" class="relative flex-1 min-w-0">
            <input type="text" id="tx-split-${idx}-sub-search" value="${escapeHtml(row.subcategory || '')}" placeholder="Tanpa Subkategori"
              autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done"
              aria-label="Subkategori split ${idx + 1}"
              onfocus="openSplitCombo(${idx}, 'sub')"
              oninput="onSplitComboInput(${idx}, 'sub')"
              onkeydown="onSplitComboKeydown(${idx}, 'sub', event)"
              onbeforeinput="onSplitComboBeforeInput(${idx}, 'sub', event)"
              onkeyup="onSplitComboKeyup(${idx}, 'sub', event)"
              onchange="onSplitComboChange(${idx}, 'sub')"
              onblur="onSplitComboBlur(${idx}, 'sub')"
              class="w-full h-7 pl-1.5 pr-5 border border-slate-300 rounded-lg text-[11px] font-medium text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500 bg-white truncate" />
            <button type="button" tabindex="-1" onclick="toggleSplitCombo(${idx}, 'sub', event)" aria-label="Pilih subkategori split ${idx + 1}"
              class="absolute right-0 top-0 h-7 w-5 flex items-center justify-center text-slate-400 hover:text-slate-600">
              <i data-lucide="chevron-down" class="w-3 h-3"></i>
            </button>
            <div id="tx-split-${idx}-sub-dropdown" class="hidden absolute z-[180] right-0 sm:left-0 top-full mt-1 w-full min-w-[160px] bg-white border border-slate-200 rounded-xl shadow-xl p-1 max-h-44 overflow-y-auto text-[11px]"></div>
          </div>
          ${activeTxModalSplits.length > 2
            ? `<button type="button" onclick="removeTxSplitRow(${idx})" data-tooltip="Hapus baris" aria-label="Hapus baris ${idx + 1}" class="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 transition shrink-0"><i data-lucide="x" class="w-3.5 h-3.5"></i></button>`
            : ''}
        </div>
        <div class="relative">
          <span class="absolute left-2.5 top-1 text-slate-400 font-bold text-[11px] pointer-events-none">Rp</span>
          <input type="text" inputmode="numeric" value="${row.amount > 0 ? formatNumberWithDots(row.amount) : ''}" placeholder="Nominal split baris ${idx + 1}" oninput="formatTxAmountInput(this); onSplitRowAmountInput(${idx}, this.value);" class="tx-split-amount w-full h-7 pl-8 pr-2 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500 tabular-nums" />
        </div>
      </div>
    `;
  }).join('');

  if (typeof setupMobileMoneyInput === 'function') {
    document.querySelectorAll('.tx-split-amount').forEach(inp => {
      setupMobileMoneyInput(inp, 'Nominal Split');
    });
  }
  updateSplitSummaryUI();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function onSplitRowCategoryChange(idx, newCatId) {
  if (!activeTxModalSplits[idx]) return;
  activeTxModalSplits[idx].categoryId = newCatId;
  activeTxModalSplits[idx].subcategory = '';
  renderTxSplitRows();
}

function onSplitRowFieldChange(idx, field, val) {
  if (!activeTxModalSplits[idx]) return;
  activeTxModalSplits[idx][field] = val;
}

function onSplitRowAmountInput(idx, rawVal) {
  if (!activeTxModalSplits[idx]) return;
  activeTxModalSplits[idx].amount = parseDotsNumber(rawVal);
  updateSplitSummaryUI();
}

function addTxSplitRow() {
  commitAllActiveSplitCombos();
  const type = document.querySelector('input[name="tx-type"]:checked')?.value || 'expense';
  const typeCats = categories.filter(c => c.type === type).sort((a, b) => compareLabelsAsc(a.name, b.name));
  const usedCatIds = new Set(activeTxModalSplits.map(s => s.categoryId));
  const nextCat = typeCats.find(c => !usedCatIds.has(c.id)) || typeCats[0];
  activeTxModalSplits.push({
    categoryId: nextCat ? nextCat.id : '',
    subcategory: '',
    amount: 0,
    note: ''
  });
  renderTxSplitRows();
}

function removeTxSplitRow(idx) {
  commitAllActiveSplitCombos();
  if (activeTxModalSplits.length <= 2) return;
  activeTxModalSplits.splice(idx, 1);
  renderTxSplitRows();
}

function autoBalanceLastSplitRow() {
  commitAllActiveSplitCombos();
  if (activeTxModalSplits.length === 0) return;
  const mainAmount = parseDotsNumber(document.getElementById('tx-amount')?.value);
  let sumBeforeLast = 0;
  for (let i = 0; i < activeTxModalSplits.length - 1; i++) {
    sumBeforeLast += (parseFloat(activeTxModalSplits[i].amount) || 0);
  }
  const rem = Math.max(0, mainAmount - sumBeforeLast);
  activeTxModalSplits[activeTxModalSplits.length - 1].amount = rem;
  renderTxSplitRows();
}

function updateSplitSummaryUI() {
  const statusEl = document.getElementById('tx-splits-status');
  if (!statusEl) return;
  const mainAmount = parseDotsNumber(document.getElementById('tx-amount')?.value);
  const splitSum = activeTxModalSplits.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
  const diff = mainAmount - splitSum;

  if (mainAmount > 0 && Math.abs(diff) < 1) {
    statusEl.className = 'text-[11px] font-bold px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-between';
    statusEl.innerHTML = `<span>Total Split: ${formatCurrency(splitSum)}</span><span>Pas Sesuai Nominal</span>`;
  } else {
    statusEl.className = 'text-[11px] font-bold px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 flex items-center justify-between gap-2';
    statusEl.innerHTML = `<span>Total Split: ${formatCurrency(splitSum)} / ${formatCurrency(mainAmount)}</span><span>${diff > 0 ? `Sisa ${formatCurrency(diff)}` : `Lebih ${formatCurrency(Math.abs(diff))}`}</span>`;
  }
}

function readTxSplitRowsFromModal() {
  return activeTxModalSplits
    .map(r => ({
      categoryId: r.categoryId,
      subcategory: r.subcategory || '',
      amount: parseFloat(r.amount) || 0,
      note: r.note || ''
    }))
    .filter(r => r.categoryId && r.amount > 0);
}

function refreshTxSplitRowsForType(type) {
  const typeCats = categories.filter(c => c.type === type);
  activeTxModalSplits.forEach((row, idx) => {
    const valid = typeCats.find(c => c.id === row.categoryId);
    if (!valid) {
      const fallback = typeCats[idx % Math.max(1, typeCats.length)] || typeCats[0];
      row.categoryId = fallback ? fallback.id : '';
      row.subcategory = '';
    }
  });
  renderTxSplitRows();
}

function setTxSplitModeFromData(splits) {
  const chk = document.getElementById('tx-is-split-chk');
  const catWrap = document.getElementById('tx-cat-subcat-wrap');
  const splitsWrap = document.getElementById('tx-splits-wrap');
  const type = document.querySelector('input[name="tx-type"]:checked')?.value || 'expense';

  if (type !== 'transfer' && Array.isArray(splits) && splits.length >= 2) {
    activeTxModalSplits = splits.map(s => ({
      categoryId: s.categoryId,
      subcategory: s.subcategory || '',
      amount: parseFloat(s.amount) || 0,
      note: s.note || ''
    }));
    if (chk) chk.checked = true;
    if (catWrap) catWrap.classList.add('hidden');
    if (splitsWrap) splitsWrap.classList.remove('hidden');
    isTxParamPanelOpen = false;
    applyTxParamPanelState();
    renderTxSplitRows();
  } else {
    activeTxModalSplits = [];
    if (chk) chk.checked = false;
    if (type !== 'transfer') {
      if (catWrap) catWrap.classList.remove('hidden');
      if (splitsWrap) splitsWrap.classList.add('hidden');
    }
    if (typeof applyTxParamPanelState === 'function') applyTxParamPanelState();
  }
}

function toggleTxSplitMode() {
  const chk = document.getElementById('tx-is-split-chk');
  const catWrap = document.getElementById('tx-cat-subcat-wrap');
  const splitsWrap = document.getElementById('tx-splits-wrap');
  const type = document.querySelector('input[name="tx-type"]:checked')?.value || 'expense';
  if (type === 'transfer') {
    if (chk) chk.checked = false;
    if (typeof applyTxParamPanelState === 'function') applyTxParamPanelState();
    return;
  }

  const enabled = Boolean(chk && chk.checked);
  if (enabled) {
    if (catWrap) catWrap.classList.add('hidden');
    if (splitsWrap) splitsWrap.classList.remove('hidden');
    isTxParamPanelOpen = false;
    applyTxParamPanelState();

    if (activeTxModalSplits.length < 2) {
      const curCatId = document.getElementById('tx-category')?.value || '';
      const curSub = document.getElementById('tx-subcategory')?.value || '';
      const mainAmt = parseDotsNumber(document.getElementById('tx-amount')?.value);
      const typeCats = categories.filter(c => c.type === type);
      const firstCatId = curCatId || (typeCats[0]?.id || '');
      const secondCat = typeCats.find(c => c.id !== firstCatId) || typeCats[0];
      activeTxModalSplits = [
        { categoryId: firstCatId, subcategory: curSub, amount: mainAmt > 0 ? mainAmt : 0, note: '' },
        { categoryId: secondCat ? secondCat.id : firstCatId, subcategory: '', amount: 0, note: '' }
      ];
    }
    renderTxSplitRows();
  } else {
    if (catWrap) catWrap.classList.remove('hidden');
    if (splitsWrap) splitsWrap.classList.add('hidden');
    if (activeTxModalSplits.length > 0 && activeTxModalSplits[0].categoryId) {
      setVal('tx-category', activeTxModalSplits[0].categoryId);
      populateSubcategoriesDropdown();
      setVal('tx-subcategory', activeTxModalSplits[0].subcategory || '');
    }
    if (typeof applyTxParamPanelState === 'function') applyTxParamPanelState();
    updateTxCustomParameterFields();
  }
}

function evaluateTransactionBudgetImpact(txCandidate, existingId = null) {
  const result = { overruns: [], warnings: [] };
  if (!txCandidate || txCandidate.type !== 'expense' || !txCandidate.date) return result;

  const effectiveCandidate = typeof getEffectiveTransactions === 'function'
    ? getEffectiveTransactions('global', [txCandidate])[0]
    : txCandidate;
  if (!effectiveCandidate) return result;

  const txMonth = typeof getReportingPeriodForDate === 'function'
    ? getReportingPeriodForDate(effectiveCandidate.date)
    : effectiveCandidate.date.substring(0, 7);
  const monthBudgets = budgets[txMonth] || {};
  const entries = typeof getTxCategoryEntries === 'function'
    ? getTxCategoryEntries(effectiveCandidate)
    : [{ categoryId: effectiveCandidate.categoryId, amount: effectiveCandidate.amount }];

  const addedByCat = {};
  entries.forEach(en => {
    if (en.categoryId && en.amount > 0) {
      addedByCat[en.categoryId] = (addedByCat[en.categoryId] || 0) + (parseFloat(en.amount) || 0);
    }
  });

  const effectiveHistory = typeof getEffectiveTransactions === 'function'
    ? getEffectiveTransactions('global')
    : transactions;

  Object.keys(addedByCat).forEach(catId => {
    const limitAmount = parseFloat(monthBudgets[catId]) || 0;
    if (limitAmount <= 0) return;

    let prevSpent = 0;
    effectiveHistory.forEach(t => {
      const inTargetPeriod = typeof isDateInReportingPeriod === 'function'
        ? isDateInReportingPeriod(t.date, txMonth)
        : Boolean(t.date && t.date.startsWith(txMonth));
      if (t.type === 'expense' && t.date && inTargetPeriod) {
        if (!existingId || t.id !== existingId) {
          const tEntries = typeof getTxCategoryEntries === 'function'
            ? getTxCategoryEntries(t)
            : [{ categoryId: t.categoryId, amount: t.amount }];
          tEntries.forEach(te => {
            if (te.categoryId === catId) {
              prevSpent += (parseFloat(te.amount) || 0);
            }
          });
        }
      }
    });

    const newTotalSpent = prevSpent + addedByCat[catId];
    const prevPct = (prevSpent / limitAmount) * 100;
    const newPct = (newTotalSpent / limitAmount) * 100;
    const catObj = categories.find(c => c.id === catId);
    const catName = catObj ? catObj.name : 'Kategori';

    if (newTotalSpent > limitAmount) {
      result.overruns.push({
        catId,
        catName,
        limitAmount,
        totalSpent: newTotalSpent,
        overAmount: newTotalSpent - limitAmount,
        pct: Math.round(newPct),
        txMonth
      });
    } else if (newPct >= 80 && prevPct < 80) {
      result.warnings.push({
        catId,
        catName,
        limitAmount,
        totalSpent: newTotalSpent,
        remainingAmount: Math.max(0, limitAmount - newTotalSpent),
        pct: Math.round(newPct),
        txMonth
      });
    }
  });

  return result;
}

function dispatchBudgetNotifications(impactResult) {
  if (!impactResult) return;
  if (Array.isArray(impactResult.warnings)) {
    impactResult.warnings.forEach(w => {
      if (typeof showAppToast === 'function') {
        showAppToast(
          'Peringatan Awal Anggaran (≥80%)',
          `Kategori "${w.catName}" telah terpakai ${w.pct}% (${formatCurrency(w.totalSpent)} dari limit ${formatCurrency(w.limitAmount)}). Sisa: ${formatCurrency(w.remainingAmount)}.`,
          { tone: 'amber', duration: 8000, dedupeKey: `budget-warn-${w.catId}-${w.txMonth}` }
        );
      }
    });
  }
  if (Array.isArray(impactResult.overruns) && impactResult.overruns.length > 0) {
    if (typeof showBudgetOverrunNotification === 'function') {
      showBudgetOverrunNotification(impactResult.overruns[0]);
    }
    if (impactResult.overruns.length > 1 && typeof showAppToast === 'function') {
      impactResult.overruns.slice(1).forEach(ov => {
        showAppToast(
          'Anggaran Terlampaui (>100%)',
          `Kategori "${ov.catName}" juga melampaui limit (${ov.pct}%, +${formatCurrency(ov.overAmount)}).`,
          { tone: 'rose', duration: 8000 }
        );
      });
    }
  }
}

let activePayingReminderId = '';
let txAutoAdvanceActive = false;

function shouldAutoAdvanceNewTx() {
  if (!txAutoAdvanceActive) return false;
  const txModal = document.getElementById('transaction-modal');
  if (!txModal || txModal.classList.contains('hidden')) return false;
  const txId = (document.getElementById('tx-id')?.value || '').trim();
  if (txId) return false;
  if (activePayingReminderId) return false;
  const txType = document.querySelector('input[name="tx-type"]:checked')?.value || 'expense';
  if (txType === 'transfer') return false;
  if (document.getElementById('tx-is-split-chk')?.checked) return false;
  return true;
}

function cancelTxAutoAdvance() {
  txAutoAdvanceActive = false;
}

// ==================== SEARCHABLE COMBOBOX KATEGORI & SUBKATEGORI + QUICK ADD ====================
const txComboSearchActive = { category: false, subcategory: false };
const txComboActiveIndex = { category: -1, subcategory: -1 };
let txComboBlurTimers = { category: null, subcategory: null };

function getTxComboOptions(field) {
  const selectId = field === 'category' ? 'tx-category' : 'tx-subcategory';
  const sel = document.getElementById(selectId);
  if (!sel) return [];
  return [...sel.options].map(o => ({ value: o.value, label: o.textContent || '' }));
}

function syncTxCatSubcatDisplays() {
  const catSel = document.getElementById('tx-category');
  const catInp = document.getElementById('tx-category-search');
  if (catSel && catInp) {
    const opt = [...catSel.options].find(o => o.value === catSel.value);
    catInp.value = (catSel.value && opt) ? opt.textContent : '';
  }
  const subSel = document.getElementById('tx-subcategory');
  const subInp = document.getElementById('tx-subcategory-search');
  if (subSel && subInp) {
    const opt = [...subSel.options].find(o => o.value === subSel.value);
    subInp.value = (subSel.value && opt) ? opt.textContent : '';
  }
}

let txDropdownScrollBound = false;

function ensureTxDropdownScrollBinding() {
  if (txDropdownScrollBound) return;
  const scrollParent = document.getElementById('tx-modal-body');
  if (!scrollParent) return;
  txDropdownScrollBound = true;
  scrollParent.addEventListener('scroll', () => {
    if (typeof repositionAllOpenTxDropdowns === 'function') repositionAllOpenTxDropdowns();
  }, { passive: true });
}

function positionTxDropdownWithinVisibleArea(inp, dd) {
  if (!inp || !dd || dd.classList.contains('hidden')) return;
  const scrollParent = document.getElementById('tx-modal-body') || (inp.closest && inp.closest('#tx-modal-card .overflow-y-auto'));
  if (!scrollParent) return;
  ensureTxDropdownScrollBinding();

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  const vvTop = window.visualViewport ? window.visualViewport.offsetTop : 0;
  const vvBottom = window.visualViewport ? (window.visualViewport.offsetTop + window.visualViewport.height) : window.innerHeight;
  const vw = window.visualViewport ? window.visualViewport.width : window.innerWidth;
  const spRect = scrollParent.getBoundingClientRect();

  // First bring the input comfortably inside the visible scroll viewport
  const visibleTop = Math.max(spRect.top, vvTop) + 8;
  const visibleBottom = Math.min(spRect.bottom, vvBottom) - 8;
  const visibleH = Math.max(120, visibleBottom - visibleTop);

  let inpRect = inp.getBoundingClientRect();
  // On mobile, scroll input toward upper third so the dropdown below has maximum breathing room
  const desiredSpaceBelow = Math.min(185, Math.max(115, visibleH * 0.56));
  const currentSpaceBelow = visibleBottom - inpRect.bottom;
  if (isMobile && currentSpaceBelow < desiredSpaceBelow) {
    const shift = Math.min(
      Math.max(0, inpRect.top - (visibleTop + 26)),
      desiredSpaceBelow - currentSpaceBelow
    );
    if (shift > 4) {
      scrollParent.scrollTop += shift;
      inpRect = inp.getBoundingClientRect();
    }
  } else if (inpRect.top < visibleTop) {
    scrollParent.scrollTop -= (visibleTop - inpRect.top + 8);
    inpRect = inp.getBoundingClientRect();
  }

  // Float using viewport-fixed coordinates so overflow-y-auto / tray quick-add never clips options
  const floatTop = vvTop + 8;
  const floatBottom = vvBottom - 8;
  const spaceBelow = Math.max(0, floatBottom - inpRect.bottom - 6);
  const spaceAbove = Math.max(0, inpRect.top - floatTop - 6);
  const openUp = spaceBelow < 140 && spaceAbove > spaceBelow;

  dd.classList.toggle('ft-dd-open-up', openUp);
  const avail = openUp ? spaceAbove : spaceBelow;
  const clampedMax = Math.max(88, Math.min(192, Math.floor(avail)));

  const isSplitDd = /^tx-split-/.test(dd.id || '');
  const ddWidth = Math.min(Math.max(inpRect.width, isSplitDd ? 160 : inpRect.width), Math.max(120, vw - 16));
  const ddLeft = Math.max(8, Math.min(inpRect.left, vw - ddWidth - 8));

  dd.style.position = 'fixed';
  dd.style.zIndex = '180';
  dd.style.left = `${Math.round(ddLeft)}px`;
  dd.style.right = 'auto';
  dd.style.width = `${Math.round(ddWidth)}px`;
  dd.style.marginTop = '0';
  dd.style.marginBottom = '0';
  dd.style.maxHeight = `${clampedMax}px`;

  if (openUp) {
    dd.style.top = 'auto';
    dd.style.bottom = `${Math.max(8, Math.round(window.innerHeight - inpRect.top + 4))}px`;
  } else {
    dd.style.top = `${Math.round(inpRect.bottom + 4)}px`;
    dd.style.bottom = 'auto';
  }
}

function resetTxDropdownPosition(dd) {
  if (!dd) return;
  dd.classList.remove('ft-dd-open-up');
  dd.style.position = '';
  dd.style.zIndex = '';
  dd.style.left = '';
  dd.style.right = '';
  dd.style.top = '';
  dd.style.bottom = '';
  dd.style.width = '';
  dd.style.marginTop = '';
  dd.style.marginBottom = '';
  dd.style.maxHeight = '';
}

function isTxComboDropdownOpenForInput(el) {
  if (!el || !el.id) return false;
  if (el.id === 'tx-category-search') {
    const dd = document.getElementById('tx-category-dropdown');
    return Boolean(dd && !dd.classList.contains('hidden'));
  }
  if (el.id === 'tx-subcategory-search') {
    const dd = document.getElementById('tx-subcategory-dropdown');
    return Boolean(dd && !dd.classList.contains('hidden'));
  }
  const splitMatch = el.id.match(/^tx-split-(\d+)-(cat|sub)-search$/);
  if (splitMatch) {
    const dd = document.getElementById(`tx-split-${splitMatch[1]}-${splitMatch[2]}-dropdown`);
    return Boolean(dd && !dd.classList.contains('hidden'));
  }
  return false;
}

function repositionAllOpenTxDropdowns() {
  const catDd = document.getElementById('tx-category-dropdown');
  const catInp = document.getElementById('tx-category-search');
  if (catDd && catInp && !catDd.classList.contains('hidden')) {
    positionTxDropdownWithinVisibleArea(catInp, catDd);
  }
  const subDd = document.getElementById('tx-subcategory-dropdown');
  const subInp = document.getElementById('tx-subcategory-search');
  if (subDd && subInp && !subDd.classList.contains('hidden')) {
    positionTxDropdownWithinVisibleArea(subInp, subDd);
  }
  if (typeof splitComboState === 'object' && splitComboState) {
    Object.keys(splitComboState).forEach(k => {
      const [idxStr, field] = k.split(':');
      const dd = document.getElementById(`tx-split-${idxStr}-${field}-dropdown`);
      const inp = document.getElementById(`tx-split-${idxStr}-${field}-search`);
      if (dd && inp && !dd.classList.contains('hidden')) {
        positionTxDropdownWithinVisibleArea(inp, dd);
      }
    });
  }
}

function closeTxCatSubcatDropdown(field, restoreDisplay = true) {
  const dd = document.getElementById(field === 'category' ? 'tx-category-dropdown' : 'tx-subcategory-dropdown');
  if (dd) {
    dd.classList.add('hidden');
    resetTxDropdownPosition(dd);
  }
  txComboSearchActive[field] = false;
  txComboActiveIndex[field] = -1;
  if (restoreDisplay) syncTxCatSubcatDisplays();
}

function getFilteredTxComboOptions(field, useQuery = false) {
  const inpId = field === 'category' ? 'tx-category-search' : 'tx-subcategory-search';
  const inp = document.getElementById(inpId);
  const allOpts = getTxComboOptions(field);
  const query = useQuery ? (inp?.value || '').trim().toLowerCase() : '';
  if (!query) return allOpts;

  const matched = allOpts.filter(o => {
    const lbl = o.label.toLowerCase();
    if (field === 'category' && o.value === '') return false;
    return lbl.includes(query) || (field === 'subcategory' && o.value === '' && 'tanpa'.includes(query));
  });

  matched.sort((a, b) => {
    const aStarts = a.label.toLowerCase().startsWith(query) ? 0 : 1;
    const bStarts = b.label.toLowerCase().startsWith(query) ? 0 : 1;
    if (aStarts !== bStarts) return aStarts - bStarts;
    return compareLabelsAsc(a.label, b.label);
  });
  return matched;
}

function renderTxCatSubcatDropdown(field) {
  const ddId = field === 'category' ? 'tx-category-dropdown' : 'tx-subcategory-dropdown';
  const selId = field === 'category' ? 'tx-category' : 'tx-subcategory';
  const dd = document.getElementById(ddId);
  const sel = document.getElementById(selId);
  if (!dd || !sel) return;

  const filtered = getFilteredTxComboOptions(field, Boolean(txComboSearchActive[field]));
  const currentVal = sel.value || '';
  if (filtered.length === 0) {
    dd.innerHTML = `<div class="px-2.5 py-2 text-[11px] text-slate-400 italic text-center">Tidak ada hasil. Gunakan tombol + di kanan untuk menambah baru.</div>`;
    txComboActiveIndex[field] = -1;
    return;
  }

  if (txComboActiveIndex[field] >= filtered.length) {
    txComboActiveIndex[field] = filtered.length - 1;
  }

  dd.innerHTML = filtered.map((opt, idx) => {
    const isSelected = opt.value === currentVal;
    const isHighlighted = idx === txComboActiveIndex[field];
    const encodedVal = encodeURIComponent(opt.value);
    return `
      <button type="button" data-combo-idx="${idx}" onmousedown="event.preventDefault()" onclick="selectTxComboOption('${field}', decodeURIComponent('${encodedVal}'), true)"
        class="w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 transition ${
          isHighlighted
            ? 'bg-emerald-100 text-emerald-950 font-bold'
            : (isSelected ? 'bg-emerald-50 text-emerald-800 font-bold' : 'text-slate-700 hover:bg-slate-100 font-medium')
        }">
        <span class="truncate">${escapeHtml(opt.label)}</span>
        ${isSelected ? '<svg class="w-3.5 h-3.5 text-emerald-600 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>' : ''}
      </button>
    `;
  }).join('');
}

function openTxCatSubcatDropdown(field) {
  if (txComboBlurTimers[field]) {
    clearTimeout(txComboBlurTimers[field]);
    txComboBlurTimers[field] = null;
  }
  const other = field === 'category' ? 'subcategory' : 'category';
  closeTxCatSubcatDropdown(other, true);

  txComboSearchActive[field] = false;
  txComboActiveIndex[field] = -1;
  const dd = document.getElementById(field === 'category' ? 'tx-category-dropdown' : 'tx-subcategory-dropdown');
  const inp = document.getElementById(field === 'category' ? 'tx-category-search' : 'tx-subcategory-search');
  if (!dd) return;
  dd.classList.remove('hidden');
  renderTxCatSubcatDropdown(field);
  positionTxDropdownWithinVisibleArea(inp, dd);
  if (inp && typeof inp.select === 'function') {
    try { inp.select(); } catch (_) {}
  }
  setTimeout(() => positionTxDropdownWithinVisibleArea(inp, dd), 120);
  setTimeout(() => positionTxDropdownWithinVisibleArea(inp, dd), 280);
}

function toggleTxCatSubcatDropdownBtn(field) {
  const dd = document.getElementById(field === 'category' ? 'tx-category-dropdown' : 'tx-subcategory-dropdown');
  const inp = document.getElementById(field === 'category' ? 'tx-category-search' : 'tx-subcategory-search');
  if (!dd) return;
  const isHidden = dd.classList.contains('hidden');
  if (isHidden) {
    if (inp) inp.focus();
    openTxCatSubcatDropdown(field);
  } else {
    closeTxCatSubcatDropdown(field, true);
  }
}

function onTxCatSubcatSearchInput(field) {
  txComboSearchActive[field] = true;
  txComboActiveIndex[field] = 0;
  const dd = document.getElementById(field === 'category' ? 'tx-category-dropdown' : 'tx-subcategory-dropdown');
  const inp = document.getElementById(field === 'category' ? 'tx-category-search' : 'tx-subcategory-search');
  if (dd) dd.classList.remove('hidden');
  renderTxCatSubcatDropdown(field);
  positionTxDropdownWithinVisibleArea(inp, dd);
}

function selectTxComboOption(field, value, fromUserAction = false) {
  if (txComboBlurTimers[field]) {
    clearTimeout(txComboBlurTimers[field]);
    txComboBlurTimers[field] = null;
  }
  const selId = field === 'category' ? 'tx-category' : 'tx-subcategory';
  const sel = document.getElementById(selId);
  if (sel) {
    sel.value = value;
  }
  closeTxCatSubcatDropdown(field, false);
  if (field === 'category') {
    populateSubcategoriesDropdown();
  } else if (typeof updateTxCustomParameterFields === 'function') {
    updateTxCustomParameterFields();
  }
  syncTxCatSubcatDisplays();

  if (fromUserAction && shouldAutoAdvanceNewTx()) {
    if (field === 'category') {
      const chosenCatId = document.getElementById('tx-category')?.value || '';
      const chosenCat = categories.find(c => c.id === chosenCatId);
      const hasSubcategories = Boolean(chosenCat && Array.isArray(chosenCat.subcategories) && chosenCat.subcategories.length > 0);
      setTimeout(() => {
        if (!shouldAutoAdvanceNewTx()) return;
        if (hasSubcategories) {
          const subInp = document.getElementById('tx-subcategory-search');
          if (subInp) {
            subInp.focus();
            openTxCatSubcatDropdown('subcategory');
            if (typeof subInp.scrollIntoView === 'function') {
              subInp.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          }
        } else {
          const noteEl = document.getElementById('tx-note');
          if (noteEl) {
            noteEl.focus();
            if (typeof noteEl.scrollIntoView === 'function') {
              noteEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          }
        }
      }, 45);
    } else if (field === 'subcategory') {
      const paramPanel = document.getElementById('tx-custom-params-panel');
      const hasVisibleCustomParams = Boolean(paramPanel && !paramPanel.classList.contains('hidden'));
      if (hasVisibleCustomParams) {
        // Kategori/subkategori punya parameter kustom, hentikan auto-advance ke keterangan agar user bisa mengisi panduan parameter bila perlu
        txAutoAdvanceActive = false;
      } else {
        setTimeout(() => {
          if (!shouldAutoAdvanceNewTx()) return;
          const noteEl = document.getElementById('tx-note');
          if (noteEl) {
            noteEl.focus();
            if (typeof noteEl.scrollIntoView === 'function') {
              noteEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          }
        }, 45);
      }
    }
  }
}

function commitBestTxComboMatch(field, fromUserAction = true) {
  if (txComboBlurTimers[field]) {
    clearTimeout(txComboBlurTimers[field]);
    txComboBlurTimers[field] = null;
  }
  const inp = document.getElementById(field === 'category' ? 'tx-category-search' : 'tx-subcategory-search');
  const raw = (inp?.value || '').trim();

  if (field === 'subcategory' && raw === '') {
    selectTxComboOption('subcategory', '', fromUserAction);
    return true;
  }

  const exact = getTxComboOptions(field).find(o => o.value !== '' && o.label.trim().toLowerCase() === raw.toLowerCase());
  if (exact) {
    selectTxComboOption(field, exact.value, fromUserAction);
    return true;
  }

  const useQuery = Boolean(txComboSearchActive[field]) || raw !== '';
  const filtered = getFilteredTxComboOptions(field, useQuery);
  if (filtered.length > 0) {
    const pickIdx = (txComboActiveIndex[field] >= 0 && txComboActiveIndex[field] < filtered.length)
      ? txComboActiveIndex[field]
      : 0;
    selectTxComboOption(field, filtered[pickIdx].value, fromUserAction);
    return true;
  }

  closeTxCatSubcatDropdown(field, true);
  return false;
}

function onTxCatSubcatKeydown(field, event) {
  const dd = document.getElementById(field === 'category' ? 'tx-category-dropdown' : 'tx-subcategory-dropdown');
  const isOpen = dd && !dd.classList.contains('hidden');
  const isEnter = event && (
    event.key === 'Enter' ||
    event.code === 'Enter' ||
    event.code === 'NumpadEnter' ||
    event.keyCode === 13 ||
    event.which === 13
  );

  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (!isOpen) {
      openTxCatSubcatDropdown(field);
      return;
    }
    const buttons = dd.querySelectorAll('button[data-combo-idx]');
    if (buttons.length === 0) return;
    if (event.key === 'ArrowDown') {
      txComboActiveIndex[field] = (txComboActiveIndex[field] + 1) % buttons.length;
    } else {
      txComboActiveIndex[field] = txComboActiveIndex[field] <= 0 ? buttons.length - 1 : txComboActiveIndex[field] - 1;
    }
    renderTxCatSubcatDropdown(field);
    const activeBtn = dd.querySelector(`button[data-combo-idx="${txComboActiveIndex[field]}"]`);
    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      activeBtn.scrollIntoView({ block: 'nearest' });
    }
    return;
  }

  if (isEnter) {
    if (isOpen || txComboSearchActive[field]) {
      event.preventDefault();
      event.stopPropagation();
      commitBestTxComboMatch(field, true);
    }
    return;
  }

  if (event.key === 'Escape' && isOpen) {
    event.preventDefault();
    closeTxCatSubcatDropdown(field, true);
  }
}

function onTxCatSubcatKeyup(field, event) {
  const isEnter = event && (
    event.key === 'Enter' ||
    event.code === 'Enter' ||
    event.code === 'NumpadEnter' ||
    event.keyCode === 13 ||
    event.which === 13
  );
  if (isEnter && txComboSearchActive[field]) {
    event.preventDefault();
    event.stopPropagation();
    commitBestTxComboMatch(field, true);
  }
}

function onTxCatSubcatBeforeInput(field, event) {
  if (event && event.inputType === 'insertLineBreak') {
    event.preventDefault();
    commitBestTxComboMatch(field, true);
  }
}

function onTxCatSubcatChange(field) {
  if (txComboSearchActive[field]) {
    commitBestTxComboMatch(field, false);
  }
}

function onTxCatSubcatBlur(field) {
  txComboBlurTimers[field] = setTimeout(() => {
    txComboBlurTimers[field] = null;
    if (txComboSearchActive[field]) {
      commitBestTxComboMatch(field, false);
      return;
    }
    closeTxCatSubcatDropdown(field, true);
  }, 140);
}

if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', (e) => {
    const catWrap = document.getElementById('tx-cat-combo-wrap');
    const subWrap = document.getElementById('tx-subcat-combo-wrap');
    if (catWrap && !catWrap.contains(e.target)) {
      const dd = document.getElementById('tx-category-dropdown');
      if (dd && !dd.classList.contains('hidden')) closeTxCatSubcatDropdown('category', true);
    }
    if (subWrap && !subWrap.contains(e.target)) {
      const dd = document.getElementById('tx-subcategory-dropdown');
      if (dd && !dd.classList.contains('hidden')) closeTxCatSubcatDropdown('subcategory', true);
    }
    Object.keys(splitComboState).forEach(k => {
      const [idxStr, field] = k.split(':');
      const wrap = document.getElementById(`tx-split-${idxStr}-${field}-wrap`);
      const dd = document.getElementById(`tx-split-${idxStr}-${field}-dropdown`);
      if (wrap && !wrap.contains(e.target) && dd && !dd.classList.contains('hidden')) {
        closeSplitComboDropdown(parseInt(idxStr, 10), field, true);
      }
    });
  });
}

function setQuickAddCatMode(mode) {
  const safeMode = mode === 'cat' ? 'cat' : 'sub';
  setVal('qcat-mode', safeMode);
  const secSub = document.getElementById('qcat-section-sub');
  const secCat = document.getElementById('qcat-section-cat');
  const tabSub = document.getElementById('qcat-tab-sub');
  const tabCat = document.getElementById('qcat-tab-cat');

  if (secSub) secSub.classList.toggle('hidden', safeMode !== 'sub');
  if (secCat) secCat.classList.toggle('hidden', safeMode !== 'cat');
  if (tabSub) {
    tabSub.className = safeMode === 'sub'
      ? 'h-8 rounded-lg font-bold bg-emerald-600 text-white transition'
      : 'h-8 rounded-lg font-bold text-slate-600 hover:text-slate-900 transition';
  }
  if (tabCat) {
    tabCat.className = safeMode === 'cat'
      ? 'h-8 rounded-lg font-bold bg-emerald-600 text-white transition'
      : 'h-8 rounded-lg font-bold text-slate-600 hover:text-slate-900 transition';
  }
}

function markTxAccountManuallyChosen() {
  if (typeof window !== 'undefined') window.__txAccountManuallyChosen = true;
}

function markTxToAccountManuallyChosen() {
  if (typeof window !== 'undefined') window.__txToAccountManuallyChosen = true;
}

function openQuickAddCatModal() {
  // Batalkan timer blur tertunda agar ketikan kategori/subkategori tidak tertimpa saat membuka modal
  ['category', 'subcategory'].forEach(field => {
    if (txComboBlurTimers[field]) {
      clearTimeout(txComboBlurTimers[field]);
      txComboBlurTimers[field] = null;
    }
  });

  const txType = document.querySelector('input[name="tx-type"]:checked')?.value || 'expense';
  const activeType = (txType === 'income' || txType === 'expense') ? txType : 'expense';
  const catSearchInp = document.getElementById('tx-category-search');
  const subSearchInp = document.getElementById('tx-subcategory-search');
  const rawCatTyped = String(catSearchInp?.value || '').trim();
  const rawSubTyped = String(subSearchInp?.value || '').trim();

  // Deteksi jika user mengetik nama kategori/subkategori baru sebelum menekan tombol +
  let prefillCatName = '';
  let prefillSubName = '';
  if (txComboSearchActive.category && rawCatTyped) {
    const exactCat = categories.find(c => c.type === activeType && c.name.trim().toLowerCase() === rawCatTyped.toLowerCase());
    if (exactCat) {
      setVal('tx-category', exactCat.id);
      if (typeof populateSubcategoriesDropdown === 'function') populateSubcategoriesDropdown();
      syncTxCatSubcatDisplays();
    } else {
      prefillCatName = rawCatTyped;
    }
  }
  if (!prefillCatName && txComboSearchActive.subcategory && rawSubTyped) {
    const curCatId = document.getElementById('tx-category')?.value || '';
    const curCatObj = categories.find(c => c.id === curCatId);
    const exactSub = (curCatObj?.subcategories || []).find(s => String(s).trim().toLowerCase() === rawSubTyped.toLowerCase());
    if (!exactSub) {
      prefillSubName = rawSubTyped;
    }
  }

  closeTxCatSubcatDropdown('category', !prefillCatName);
  closeTxCatSubcatDropdown('subcategory', !prefillSubName);

  const selectedCatId = document.getElementById('tx-category')?.value || '';

  const matchingCats = categories
    .filter(c => c.type === activeType)
    .sort((a, b) => compareLabelsAsc(a.name, b.name));

  const targetSel = document.getElementById('qcat-target-cat');
  if (targetSel) {
    targetSel.innerHTML = matchingCats.length > 0
      ? matchingCats.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')
      : `<option value="">-- Belum ada kategori --</option>`;
    if (selectedCatId && matchingCats.some(c => c.id === selectedCatId)) {
      targetSel.value = selectedCatId;
    }
    if (typeof syncSearchableSelectDisplay === 'function') syncSearchableSelectDisplay('qcat-target-cat');
  }

  setVal('qcat-new-sub-name', prefillSubName);
  setVal('qcat-new-cat-name', prefillCatName);
  setVal('qcat-new-cat-type', activeType);
  setVal('qcat-new-cat-class', 'dynamic');
  setVal('qcat-new-cat-subs', '');

  const defaultMode = prefillCatName
    ? 'cat'
    : (matchingCats.length > 0 ? 'sub' : 'cat');
  setQuickAddCatMode(defaultMode);

  openModal('quick-add-cat-modal');
  if (typeof lucide !== 'undefined') lucide.createIcons();
  setTimeout(() => {
    const focusEl = document.getElementById(defaultMode === 'sub' ? 'qcat-new-sub-name' : 'qcat-new-cat-name');
    if (focusEl) {
      focusEl.focus();
      if (focusEl.value && typeof focusEl.select === 'function') focusEl.select();
    }
  }, 50);
}

function submitQuickAddCategoryOrSub(e) {
  e.preventDefault();
  const mode = document.getElementById('qcat-mode')?.value || 'sub';
  let chosenCatId = '';
  let chosenSub = '';
  let targetType = 'expense';

  if (mode === 'sub') {
    const targetCatId = document.getElementById('qcat-target-cat')?.value || '';
    const rawSub = (document.getElementById('qcat-new-sub-name')?.value || '').trim();
    const cat = categories.find(c => c.id === targetCatId);
    if (!cat) {
      showAppAlert('Harap pilih kategori tujuan atau buat kategori baru terlebih dahulu.');
      return;
    }
    if (!rawSub) {
      showAppAlert('Harap masukkan nama subkategori baru.');
      return;
    }
    const formattedSub = typeof toSmartTitleCase === 'function' ? toSmartTitleCase(rawSub) : rawSub;
    if (!Array.isArray(cat.subcategories)) cat.subcategories = [];
    const existingSub = cat.subcategories.find(s => String(s).trim().toLowerCase() === formattedSub.toLowerCase());
    if (existingSub) {
      chosenSub = existingSub;
    } else {
      cat.subcategories.push(formattedSub);
      chosenSub = formattedSub;
    }
    chosenCatId = cat.id;
    targetType = cat.type || 'expense';
  } else {
    const rawName = (document.getElementById('qcat-new-cat-name')?.value || '').trim();
    const catType = document.getElementById('qcat-new-cat-type')?.value === 'income' ? 'income' : 'expense';
    const expenseClass = document.getElementById('qcat-new-cat-class')?.value || 'dynamic';
    const rawSubs = (document.getElementById('qcat-new-cat-subs')?.value || '').trim();
    if (!rawName) {
      showAppAlert('Harap masukkan nama kategori baru.');
      return;
    }
    const formattedName = typeof toSmartTitleCase === 'function' ? toSmartTitleCase(rawName) : rawName;
    const formattedSubsStr = typeof formatSubcategoriesSmartTitleCase === 'function'
      ? formatSubcategoriesSmartTitleCase(rawSubs)
      : rawSubs;
    const subs = formattedSubsStr ? formattedSubsStr.split(',').map(s => s.trim()).filter(Boolean) : [];

    const existingCat = categories.find(c => c.type === catType && c.name.trim().toLowerCase() === formattedName.toLowerCase());
    if (existingCat) {
      chosenCatId = existingCat.id;
      if (subs.length > 0) {
        if (!Array.isArray(existingCat.subcategories)) existingCat.subcategories = [];
        subs.forEach(s => {
          if (!existingCat.subcategories.some(es => es.toLowerCase() === s.toLowerCase())) {
            existingCat.subcategories.push(s);
          }
        });
        chosenSub = existingCat.subcategories.find(es => es.toLowerCase() === subs[0].toLowerCase()) || '';
      }
      targetType = existingCat.type;
    } else {
      const newCat = {
        id: typeof generateUniqueTxId === 'function'
          ? generateUniqueTxId('cat')
          : ('cat-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
        name: formattedName,
        type: catType,
        expenseClass,
        subcategories: subs
      };
      categories.push(newCat);
      chosenCatId = newCat.id;
      chosenSub = subs[0] || '';
      targetType = catType;
    }
  }

  // Simpan snapshot lengkap seluruh isian form transaksi sebelum memperbarui dropdown & UI
  const savedTxId = document.getElementById('tx-id')?.value || '';
  const savedAcc = document.getElementById('tx-account')?.value || '';
  const savedToAcc = document.getElementById('tx-to-account')?.value || '';
  const savedAdminFee = document.getElementById('tx-admin-fee')?.value || '0';
  const savedAmt = document.getElementById('tx-amount')?.value || '';
  const savedDate = document.getElementById('tx-date')?.value || '';
  const savedNote = document.getElementById('tx-note')?.value || '';
  const savedTags = getActiveModalTxTags();
  const savedTagInput = document.getElementById('tx-tags-input')?.value || '';
  const savedSplitChecked = Boolean(document.getElementById('tx-is-split-chk')?.checked);
  const savedSplits = Array.isArray(activeTxModalSplits) ? activeTxModalSplits.map(s => ({ ...s })) : [];
  const savedManualAcc = Boolean(typeof window !== 'undefined' && window.__txAccountManuallyChosen);
  const savedManualToAcc = Boolean(typeof window !== 'undefined' && window.__txToAccountManuallyChosen);
  const savedParamValues = {};
  document.querySelectorAll('.tx-param-field-val').forEach(inp => {
    const key = String(inp.getAttribute('data-param-name') || '').trim().toLowerCase();
    if (key) savedParamValues[key] = inp.value || '';
  });

  persistState(true);

  setVal('tx-id', savedTxId);
  const radio = document.querySelector(`input[name="tx-type"][value="${targetType}"]`);
  if (radio) radio.checked = true;
  if (typeof onTxTypeChange === 'function') onTxTypeChange(false);

  const txAccEl = document.getElementById('tx-account');
  if (txAccEl && savedAcc && ![...txAccEl.options].some(o => o.value === savedAcc)) {
    const accList = typeof getActiveAccounts === 'function' ? getActiveAccounts(savedAcc) : accounts.filter(a => !a.isArchived || a.id === savedAcc);
    if (accList.some(a => a.id === savedAcc)) {
      txAccEl.innerHTML = `<option value="">-- Pilih Rekening --</option>` + accList.map(a =>
        `<option value="${a.id}">${escapeHtml(a.name)} (${escapeHtml(a.type)})${a.isArchived ? ' [Diarsipkan]' : ''}</option>`
      ).join('');
    }
  }

  setVal('tx-account', savedAcc);
  setVal('tx-to-account', savedToAcc);
  setVal('tx-admin-fee', savedAdminFee);
  setVal('tx-amount', savedAmt);
  setVal('tx-date', savedDate);
  setVal('tx-note', savedNote);
  setActiveModalTxTags(savedTags);
  setVal('tx-tags-input', savedTagInput);
  if (typeof window !== 'undefined') {
    window.__txAccountManuallyChosen = savedManualAcc || Boolean(savedAcc);
    window.__txToAccountManuallyChosen = savedManualToAcc || Boolean(savedToAcc);
  }

  if (savedSplitChecked && savedSplits.length >= 2 && typeof setTxSplitModeFromData === 'function') {
    setTxSplitModeFromData(savedSplits);
  } else {
    setVal('tx-category', chosenCatId);
    if (typeof populateSubcategoriesDropdown === 'function') populateSubcategoriesDropdown(savedParamValues);
    setVal('tx-subcategory', chosenSub);
    syncTxCatSubcatDisplays();
    if (typeof updateTxCustomParameterFields === 'function') updateTxCustomParameterFields(savedParamValues);
  }

  if (typeof updateDynamicTransactionFilters === 'function') updateDynamicTransactionFilters();
  if (typeof renderSettings === 'function') renderSettings();

  closeModal('quick-add-cat-modal');
  if (typeof showAppToast === 'function') {
    const pickedCat = categories.find(c => c.id === chosenCatId);
    showAppToast(
      mode === 'sub' ? 'Subkategori Ditambahkan' : 'Kategori Baru Ditambahkan',
      chosenSub
        ? `${pickedCat?.name || 'Kategori'} • ${chosenSub} langsung dipilih.`
        : `${pickedCat?.name || 'Kategori'} langsung dipilih.`,
      { tone: 'emerald', duration: 3500 }
    );
  }
}

function openTransactionModal(editId = null, options = {}) {
	  closeMobileMenu();
  const form = document.getElementById('tx-form');
  if (form) form.reset();
	  
  // Reset ukuran pop-up ke standar, status pembayaran reminder & auto-advance (khusus transaksi baru)
  if (typeof window !== 'undefined') {
    window.__txAccountManuallyChosen = false;
    window.__txToAccountManuallyChosen = false;
  }
  isTxParamPanelOpen = false;
  applyTxParamPanelState();
  activePayingReminderId = (!editId && options && options.reminderId) ? String(options.reminderId) : '';
  txAutoAdvanceActive = (!editId && !(options && (options.reminderId || options.fromTemplate)));
  activeTxModalSplits = [];
  setActiveModalTxTags([]);
  const splitChk = document.getElementById('tx-is-split-chk');
  if (splitChk) splitChk.checked = false;

  if (typeof closeInAppNumpad === 'function') {
    closeInAppNumpad(false);
  }
  if (typeof renderTxTemplatesWidgets === 'function') {
    renderTxTemplatesWidgets();
  }

  if (editId) {
    const tx = transactions.find(t => t.id === editId);
    if (!tx) return;

    setText('tx-modal-title', 'Ubah Transaksi');
    setVal('tx-id', tx.id);

    const radio = document.querySelector(`input[name="tx-type"][value="${tx.type}"]`);
    if (radio) radio.checked = true;

    const txAccountEl = document.getElementById('tx-account');
    if (txAccountEl) {
      const editAccs = typeof getActiveAccounts === 'function' ? getActiveAccounts(tx.accountId) : accounts;
      txAccountEl.innerHTML = editAccs.map(a => `<option value="${a.id}">${escapeHtml(a.name)}${a.isArchived ? ' (Diarsipkan)' : ''}</option>`).join('');
    }

    setVal('tx-amount', formatNumberWithDots(tx.amount));
    setVal('tx-date', tx.date);
    setVal('tx-account', tx.accountId);

    onTxTypeChange();

    if (tx.type === 'transfer') {
      const toAccEl = document.getElementById('tx-to-account');
      if (toAccEl) {
        const editToAccs = typeof getActiveAccounts === 'function' ? getActiveAccounts(tx.toAccountId) : accounts;
        toAccEl.innerHTML = editToAccs.map(a => `<option value="${a.id}">${escapeHtml(a.name)}${a.isArchived ? ' (Diarsipkan)' : ''}</option>`).join('');
      }
      setVal('tx-to-account', tx.toAccountId || '');
      setVal('tx-admin-fee', formatNumberWithDots(tx.adminFee || 0));
      setVal('tx-note', tx.note || '');
    } else if (Array.isArray(tx.splits) && tx.splits.length >= 2) {
      setTxSplitModeFromData(tx.splits);
      setVal('tx-note', tx.note || '');
    } else {
      setVal('tx-category', tx.categoryId);
      populateSubcategoriesDropdown();
      setVal('tx-subcategory', tx.subcategory || '');

      // PISAHKAN CATATAN UTAMA & NILAI PARAMETER SECARA TUNTAS
      const parsed = parseNoteAndParameters(tx.note || '', tx.categoryId || '', tx.subcategory || '');
      setVal('tx-note', parsed.mainNote); 
      updateTxCustomParameterFields(parsed.paramValues); 
    }
    setActiveModalTxTags(tx.tags || []);
  } else {
    setText('tx-modal-title', options?.reminderId ? 'Bayar Tagihan Reminder' : 'Catat Transaksi Baru');
    setVal('tx-id', '');
    setVal('tx-date', getLocalDateStr());
    setVal('tx-admin-fee', '0');

    const activeAccs = typeof getActiveAccounts === 'function' ? getActiveAccounts() : accounts.filter(a => !a.isArchived);
    const txAccountEl = document.getElementById('tx-account');
    if (txAccountEl) {
      txAccountEl.innerHTML = `<option value="">-- Pilih Rekening --</option>` + activeAccs.map(a => `<option value="${a.id}">${escapeHtml(a.name)} (${escapeHtml(a.type)})</option>`).join('');
    }

    const targetType = 'expense';
    const radio = document.querySelector(`input[name="tx-type"][value="${targetType}"]`);
    if (radio) radio.checked = true;
    const shouldApplyDefaults = !(options && (options.reminderId || options.fromTemplate));
    onTxTypeChange(shouldApplyDefaults);
    if (!shouldApplyDefaults) {
      setVal('tx-account', '');
      setVal('tx-category', '');
      populateSubcategoriesDropdown();
      updateTxCustomParameterFields();
    }
  }

  syncTxCatSubcatDisplays();
  if (typeof syncSearchableSelectDisplay === 'function') {
    syncSearchableSelectDisplay('tx-account');
    syncSearchableSelectDisplay('tx-to-account');
  }
  openModal('transaction-modal');
  if (typeof lucide !== 'undefined') lucide.createIcons();

  if (!options || !options.skipAutoNumpad) {
    setTimeout(() => {
      const amtInput = document.getElementById('tx-amount');
      if (amtInput) {
        if (isMobileDevice()) {
          openInAppNumpad(amtInput, 'Nominal Transaksi');
        } else {
          amtInput.focus();
          amtInput.select();
        }
      }
    }, 60);
  }
}

function editTransaction(id) {
  openTransactionModal(id);
}

function saveTransaction(e) {
  e.preventDefault();
  if (txComboSearchActive.category) commitBestTxComboMatch('category');
  if (txComboSearchActive.subcategory) commitBestTxComboMatch('subcategory');
  commitAllActiveSplitCombos();
  commitTxTagInput();
  const existingId = document.getElementById('tx-id')?.value;
  const type = document.querySelector('input[name="tx-type"]:checked')?.value || 'expense';
  let amount = parseDotsNumber(document.getElementById('tx-amount')?.value);
  const date = document.getElementById('tx-date')?.value || getLocalDateStr();
  const accountId = document.getElementById('tx-account')?.value;
  const toAccountId = document.getElementById('tx-to-account')?.value;
  const adminFee = (type === 'transfer') ? parseDotsNumber(document.getElementById('tx-admin-fee')?.value) : 0;
  let categoryId = document.getElementById('tx-category')?.value;
  let subcategory = document.getElementById('tx-subcategory')?.value || '';
  const tags = getActiveModalTxTags();
  const isSplitMode = (type !== 'transfer') && Boolean(document.getElementById('tx-is-split-chk')?.checked);
  let splits = undefined;

  if (!accountId) {
    showAppAlert('Harap pilih sumber rekening terlebih dahulu!');
    return;
  }

  if (type !== 'transfer' && !isSplitMode && !categoryId) {
    showAppAlert('Harap pilih kategori transaksi terlebih dahulu!');
    return;
  }

  if (isSplitMode) {
    const rawSplits = readTxSplitRowsFromModal();
    if (rawSplits.length < 2) {
      showAppAlert('Mode Split Kategori membutuhkan minimal 2 baris kategori dengan nominal > 0.');
      return;
    }
    const splitSum = rawSplits.reduce((s, r) => s + r.amount, 0);
    if (amount <= 0 && splitSum > 0) {
      amount = splitSum;
    } else if (Math.abs(splitSum - amount) >= 1) {
      showAppAlert(`Total rincian split (${formatCurrency(splitSum)}) harus sama dengan nominal utama (${formatCurrency(amount)}).`);
      return;
    }
    splits = rawSplits;
    categoryId = rawSplits[0].categoryId;
    subcategory = rawSplits[0].subcategory || '';
  }

  // ==================== SUSUN CATATAN MULTILINE ANTI-DUPLIKASI ====================
  let rawMainNote = (document.getElementById('tx-note')?.value || '').trim();
  
  // 1. Buang baris bullet apapun dari catatan utama agar TIDAK PERNAH terjadi duplikasi
  let cleanMain = isSplitMode ? rawMainNote : stripBulletParameters(rawMainNote);

  const paramLines = [];
  if (!isSplitMode) {
    const paramInputs = document.querySelectorAll('.tx-param-field-val');
    const seenParamKeys = new Set(); // Cegah parameter ganda

    paramInputs.forEach(inp => {
      const pName = (inp.getAttribute('data-param-name') || '').trim();
      const pUnit = (inp.getAttribute('data-param-unit') || '').trim();
      const pVal = inp.value.trim();
      const key = pName.toLowerCase();

      if (pName && pVal && !seenParamKeys.has(key)) {
        seenParamKeys.add(key);
        const formattedLine = `• ${pName}: ${pVal}${pUnit ? ' ' + pUnit : ''}`;
        paramLines.push(formattedLine);
      }
    });
  }

  const compiledMain = existingId ? cleanMain : toSmartTitleCase(cleanMain);
  let finalCompiledNote = compiledMain;
  if (paramLines.length > 0) {
    finalCompiledNote = compiledMain ? `${compiledMain}\n${paramLines.join('\n')}` : paramLines.join('\n');
  }
  const finalNote = finalCompiledNote;
  // ===============================================================================
	  
  if (type === 'transfer') {
    if (!toAccountId || accountId === toAccountId) {
      showAppAlert('Rekening asal dan rekening tujuan transfer tidak boleh sama / kosong!');
      return;
    }
  }
  const existingIdx = existingId ? transactions.findIndex(t => t.id === existingId) : -1;
  const existingTxSnapshot = existingIdx !== -1 ? JSON.parse(JSON.stringify(transactions[existingIdx])) : null;
  const nowTs = Date.now();
  const nowIso = new Date(nowTs).toISOString();
  const genTxId = typeof generateUniqueTxId === 'function'
    ? generateUniqueTxId()
    : ('tx-' + nowTs + '-' + Math.random().toString(36).slice(2, 6));

  const txCandidate = {
    id: existingId || genTxId,
    type,
    amount,
    adminFee,
    date,
    accountId,
    toAccountId: type === 'transfer' ? toAccountId : null,
    categoryId: type === 'transfer' ? '' : categoryId,
    subcategory: type === 'transfer' ? '' : subcategory,
    tags,
    note: finalNote,
    createdAt: existingTxSnapshot?.createdAt || nowTs,
    updatedAt: nowIso
  };
  if (existingTxSnapshot?.widgetTxId) {
    txCandidate.widgetTxId = existingTxSnapshot.widgetTxId;
  }
  if (splits) {
    txCandidate.splits = splits;
  }

  // Evaluasi dampak limit anggaran (mendukung single & split, 80% warning & >100% overrun)
  const budgetImpact = evaluateTransactionBudgetImpact(txCandidate, existingId);

  if (existingId) {
    if (existingIdx !== -1 && existingTxSnapshot) {
      transactions[existingIdx] = txCandidate;
      recordTxEditLog(existingTxSnapshot, txCandidate, 'edit');
    }
  } else {
    transactions.unshift(txCandidate);
  }

  const directReminderId = (!existingId) ? activePayingReminderId : '';
  activePayingReminderId = '';

  let reminderToastInfo = null;
  if (!existingId && type === 'expense' && directReminderId) {
    const targetBill = recurringBills.find(r => String(r.id) === String(directReminderId));
    if (targetBill) {
      const advRes = advanceRecurringBillSchedule(targetBill, date, amount, accountId);
      reminderToastInfo = { targetBill, advRes };
    }
  }

  // Transaksi & jadwal reminder disimpan dalam satu pass agar cepat
  persistState(true);
  if (typeof DesktopBridge !== 'undefined' && DesktopBridge.isTauriDesktopRuntime()) {
    DesktopBridge.notifyDataChanged();
  }
  closeModal('transaction-modal');
  renderAll();

  if (reminderToastInfo) {
    const { targetBill, advRes } = reminderToastInfo;
    if (advRes && advRes.removed) {
      showAppToast(
        'Tagihan 1x Selesai & Dihapus',
        `"${targetBill.name}" telah dibayar dan otomatis dihapus dari daftar reminder.`,
        { tone: 'emerald', duration: 7000 }
      );
    } else {
      const nextDueLabel = targetBill.customDueDate
        ? parseLocalDate(targetBill.customDueDate).toLocaleDateString('id-ID', { dateStyle: 'medium' })
        : '-';
      showAppToast(
        'Tagihan Reminder Terbayar',
        `"${targetBill.name}" ditandai terbayar. Jatuh tempo berikutnya otomatis diperbarui ke ${nextDueLabel}.`,
        { tone: 'emerald', duration: 7000 }
      );
    }
  } else if (!existingId && type === 'expense' && !isSplitMode && categoryId) {
    checkAndUpdateMatchingRecurringBills(categoryId, subcategory, date, amount, accountId);
  }

  // Tampilkan notifikasi peringatan dini 80% dan/atau over-budget >100%
  dispatchBudgetNotifications(budgetImpact);
}
	
	// Memeriksa dan meminta konfirmasi jika transaksi baru cocok (nominal, kategori, subkategori) dengan tagihan reminder (termasuk lewat tempo)
async function checkAndUpdateMatchingRecurringBills(catId, subcatName, txDate, txAmount, txAccountId = null) {
  if (!catId) return;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const normSub = String(subcatName || '').trim().toLowerCase();
  const numAmount = parseFloat(txAmount) || 0;

  const matchedBills = recurringBills.filter(r => {
    if (String(r.categoryId) !== String(catId)) return false;
    if (String(r.subcategory || '').trim().toLowerCase() !== normSub) return false;
    if (Math.abs((parseFloat(r.amount) || 0) - numAmount) >= 0.01) return false;

    const resolved = resolveRecurringCycleInfo(r);
    const dueDateStr = r.customDueDate || calcDueDateStr(
      r.lastPaidDate,
      resolved.validityDays,
      resolved.cycleType,
      resolved.dueDay,
      resolved.cycleInterval,
      resolved.dueMonth
    );
    const dueDate = parseLocalDate(dueDateStr);
    const diffDays = Math.round((dueDate.getTime() - today.getTime()) / 86400000);
    return diffDays <= 1;
  });

  if (matchedBills.length === 1) {
    const bill = matchedBills[0];
    const resolved = resolveRecurringCycleInfo(bill);
    const dueStr = bill.customDueDate || calcDueDateStr(
      bill.lastPaidDate,
      resolved.validityDays,
      resolved.cycleType,
      resolved.dueDay,
      resolved.cycleInterval,
      resolved.dueMonth
    );
    const dueDate = parseLocalDate(dueStr);
    const diffDays = Math.round((dueDate.getTime() - today.getTime()) / 86400000);
    const dueBadge = diffDays < 0
      ? `Lewat Jatuh Tempo (${Math.abs(diffDays)} hari)`
      : (diffDays === 0 ? 'Jatuh Tempo Hari Ini (H-0)' : 'Jatuh Tempo Besok (H-1)');
    const dueFormatted = dueDate.toLocaleDateString('id-ID', { dateStyle: 'medium' });

    const confirmed = await showAppConfirm(
      `Transaksi ini memiliki nominal (${formatCurrency(numAmount)}), kategori, dan subkategori yang sama dengan tagihan reminder:\n\n` +
      `• ${bill.name}\n• ${dueBadge} — ${dueFormatted}\n\n` +
      `Apakah transaksi ini untuk membayar tagihan pada reminder tersebut?`,
      'Konfirmasi Pembayaran Tagihan',
      { okLabel: 'Ya, Bayar Tagihan', cancelLabel: 'Bukan' }
    );

    if (confirmed) {
      const advRes = advanceRecurringBillSchedule(bill, txDate, numAmount, txAccountId);
      persistState(true);
      renderAll();
      if (advRes && advRes.removed) {
        showAppToast(
          'Tagihan 1x Selesai & Dihapus',
          `"${bill.name}" telah dibayar dan otomatis dihapus dari daftar reminder.`,
          { tone: 'emerald', duration: 7000 }
        );
      } else {
        const nextDueLabel = bill.customDueDate
          ? parseLocalDate(bill.customDueDate).toLocaleDateString('id-ID', { dateStyle: 'medium' })
          : '-';
        showAppToast(
          'Tagihan Reminder Diperbarui',
          `"${bill.name}" ditandai terbayar. Jatuh tempo berikutnya: ${nextDueLabel}.`,
          { tone: 'emerald', duration: 7000 }
        );
      }
    }
  } else if (matchedBills.length > 1) {
    promptSelectRecurringToUpdate(matchedBills, txDate, numAmount, txAccountId);
  }
}

function promptSelectRecurringToUpdate(candidates, newTxDate, txAmount = null, txAccountId = null) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Urutkan prioritas berdasarkan deadline terdekat
  const sortedCandidates = candidates.map(c => {
    const dueDate = c.customDueDate ? parseLocalDate(c.customDueDate) : calcDueDate(c);
    dueDate.setHours(0, 0, 0, 0);
    const diffDays = Math.round((dueDate.getTime() - today.getTime()) / 86400000);
    return { ...c, dueDate, diffDays };
  }).sort((a, b) => a.diffDays - b.diffDays);

  const listContainer = document.getElementById('rec-conflict-candidates-list');
  if (!listContainer) return;

  listContainer.innerHTML = sortedCandidates.map((c, idx) => {
    const isNearest = (idx === 0);
    const diffLabel = c.diffDays < 0 ? `Lewat ${Math.abs(c.diffDays)} hr` : (c.diffDays === 0 ? 'H-0' : `H-${c.diffDays}`);
    return `
      <div onclick="executeSingleRecurringUpdate('${c.id}', '${newTxDate}', ${txAmount !== null ? Number(txAmount) : 'null'}, '${escapeJsStrForAttr(txAccountId || '')}')" class="p-3 rounded-2xl border cursor-pointer transition flex items-center justify-between ${
        isNearest 
          ? 'bg-amber-50/80 border-amber-400 ring-2 ring-amber-400 shadow-sm' 
          : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
      }">
        <div class="space-y-0.5">
          <div class="flex items-center gap-1.5">
            <span class="font-bold text-slate-900">${escapeHtml(c.name)}</span>
            ${isNearest ? '<span class="text-[9px] bg-amber-500 text-white font-extrabold px-1.5 py-0.2 rounded-full uppercase">Deadline Terdekat</span>' : ''}
          </div>
          <div class="text-[11px] text-slate-500">
            <span>Nominal: <strong>${formatCurrency(c.amount)}</strong></span> • 
            <span>Tempo: <strong>${c.dueDate.toLocaleDateString('id-ID', { dateStyle: 'medium' })} (${diffLabel})</strong></span>
          </div>
        </div>
        <i data-lucide="check-circle" class="w-5 h-5 ${isNearest ? 'text-amber-600' : 'text-slate-400'} shrink-0 ml-2"></i>
      </div>
    `;
  }).join('');

  openModal('recurring-conflict-modal');
  lucide.createIcons();
}

function executeSingleRecurringUpdate(recId, newTxDate, txAmount = null, txAccountId = null) {
  const bill = recurringBills.find(r => String(r.id) === String(recId));
  if (bill) {
    const advRes = advanceRecurringBillSchedule(bill, newTxDate, txAmount, txAccountId);
    persistState(true);
    renderAll();
    if (advRes && advRes.removed) {
      showAppToast(
        'Tagihan 1x Selesai & Dihapus',
        `"${bill.name}" telah dibayar dan otomatis dihapus dari daftar reminder.`,
        { tone: 'emerald', duration: 7000 }
      );
    } else {
      const nextDueLabel = bill.customDueDate
        ? parseLocalDate(bill.customDueDate).toLocaleDateString('id-ID', { dateStyle: 'medium' })
        : '-';
      showAppToast(
        'Tagihan Reminder Diperbarui',
        `"${bill.name}" ditandai terbayar. Jatuh tempo berikutnya: ${nextDueLabel}.`,
        { tone: 'emerald', duration: 7000 }
      );
    }
  }
  closeModal('recurring-conflict-modal');
}

function moveTransactionsToTrash(txList) {
  if (!Array.isArray(txList) || txList.length === 0) return;
  if (typeof purgeExpiredDeletedTransactions === 'function') purgeExpiredDeletedTransactions();
  if (!Array.isArray(deletedTransactions)) deletedTransactions = [];

  const nowIso = new Date().toISOString();
  const movedIdSet = new Set();

  for (let i = txList.length - 1; i >= 0; i--) {
    const src = txList[i];
    if (!src || !src.id) continue;
    movedIdSet.add(src.id);
    deletedTransactions = deletedTransactions.filter(d => d.id !== src.id);
    const clone = JSON.parse(JSON.stringify(src));
    clone.deletedAt = nowIso;
    deletedTransactions.unshift(clone);
  }

  transactions = transactions.filter(t => !movedIdSet.has(t.id));
}

function updateTrashBinBadge() {
  if (typeof purgeExpiredDeletedTransactions === 'function') purgeExpiredDeletedTransactions();
  const count = Array.isArray(deletedTransactions) ? deletedTransactions.length : 0;

  const trashBtn = document.getElementById('btn-open-trash-bin');
  if (trashBtn) {
    trashBtn.setAttribute('data-tooltip', count > 0 ? `Tempat Sampah (${count} transaksi • 30 Hari)` : 'Tempat Sampah (30 Hari)');
  }

  const badgeDesktop = document.getElementById('trash-bin-badge-count');
  if (badgeDesktop) {
    badgeDesktop.textContent = String(count);
    badgeDesktop.classList.toggle('hidden', count <= 0);
  }
}

async function deleteTransaction(id) {
  const target = transactions.find(t => t.id === id);
  if (!target) return;
  if (await showAppConfirm('Pindahkan transaksi ini ke Tempat Sampah? Data akan tersimpan selama 30 hari sebelum dihapus permanen.', 'Hapus ke Tempat Sampah')) {
    moveTransactionsToTrash([target]);
    selectedTxIds.delete(id);
    persistState(true);
    renderAll();
    if (typeof showAppToast === 'function') {
      showAppToast(
        'Dipindahkan ke Tempat Sampah',
        'Transaksi tersimpan di Tempat Sampah selama 30 hari.',
        {
          tone: 'slate',
          duration: 7000,
          actionLabel: 'Urungkan',
          onAction: () => restoreDeletedTransaction(id)
        }
      );
    }
  }
}

function openTrashBinModal() {
  if (typeof purgeExpiredDeletedTransactions === 'function') {
    const changed = purgeExpiredDeletedTransactions();
    if (changed) persistState(false);
  }
  renderTrashBinModal();
  openModal('trash-bin-modal');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function renderTrashBinModal() {
  const listEl = document.getElementById('trash-bin-list');
  const countEl = document.getElementById('trash-bin-summary-text');
  const btnRestoreAll = document.getElementById('btn-trash-restore-all');
  const btnEmpty = document.getElementById('btn-trash-empty');
  if (!listEl) return;

  const retentionDays = typeof TRASH_RETENTION_DAYS !== 'undefined' ? TRASH_RETENTION_DAYS : 30;
  const items = Array.isArray(deletedTransactions) ? deletedTransactions : [];

  if (countEl) {
    countEl.textContent = items.length > 0
      ? `${items.length} transaksi berada di Tempat Sampah (otomatis terhapus setelah ${retentionDays} hari).`
      : `Tempat Sampah kosong. Transaksi yang dihapus disimpan hingga ${retentionDays} hari.`;
  }
  if (btnRestoreAll) btnRestoreAll.disabled = items.length === 0;
  if (btnEmpty) btnEmpty.disabled = items.length === 0;

  if (items.length === 0) {
    listEl.innerHTML = `
      <div class="py-12 text-center space-y-2">
        <div class="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
          <i data-lucide="trash-2" class="w-6 h-6"></i>
        </div>
        <p class="text-sm font-bold text-slate-600">Tidak ada transaksi di Tempat Sampah</p>
        <p class="text-xs text-slate-400">Transaksi yang Anda hapus akan muncul di sini dan dapat dipulihkan kapan saja dalam ${retentionDays} hari.</p>
      </div>
    `;
    if (typeof lucide !== 'undefined') lucide.createIcons();
    return;
  }

  const hideIn = isMaskActive(dashPrivacy.income);
  const hideOut = isMaskActive(dashPrivacy.expense);
  const nowMs = Date.now();

  listEl.innerHTML = items.map(item => {
    const deletedMs = item.deletedAt ? new Date(item.deletedAt).getTime() : nowMs;
    const elapsedDays = Math.max(0, Math.floor((nowMs - (isNaN(deletedMs) ? nowMs : deletedMs)) / 86400000));
    const daysLeft = Math.max(1, retentionDays - elapsedDays);

    const accName = accounts.find(a => a.id === item.accountId)?.name || 'Rekening';
    const isTransfer = item.type === 'transfer';
    const isExpense = item.type === 'expense';
    const isSplit = Array.isArray(item.splits) && item.splits.length >= 2;
    const catName = isTransfer
      ? 'Transfer'
      : (isSplit ? `Split (${item.splits.length} Kategori)` : (categories.find(c => c.id === item.categoryId)?.name || 'Kategori'));
    const subLabel = (!isTransfer && !isSplit && item.subcategory) ? ` › ${item.subcategory}` : '';

    let amountHtml = '';
    if (isTransfer) {
      amountHtml = `<span class="text-sky-700 font-extrabold tabular-nums">${isGlobalPrivacyActive() ? '⇄ Rp ••••••' : `⇄ ${formatCurrency(item.amount)}`}</span>`;
    } else if (isExpense) {
      amountHtml = `<span class="text-rose-700 font-extrabold tabular-nums">${hideOut ? 'Rp ••••••' : `-${formatCurrency(item.amount)}`}</span>`;
    } else {
      amountHtml = `<span class="text-emerald-700 font-extrabold tabular-nums">${hideIn ? 'Rp ••••••' : `+${formatCurrency(item.amount)}`}</span>`;
    }

    const txDateLabel = item.date
      ? parseLocalDate(item.date).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
      : '-';
    const expiryTone = daysLeft <= 5
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : 'bg-amber-50 text-amber-800 border-amber-200';

    return `
      <div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="px-2 py-0.5 rounded-md text-[10px] font-bold border ${expiryTone} whitespace-nowrap">Sisa ${daysLeft} hari</span>
            <span class="text-[11px] font-semibold text-slate-500">${escapeHtml(txDateLabel)} • ${escapeHtml(accName)}</span>
          </div>
          <div class="text-xs sm:text-sm font-bold text-slate-800 truncate">
            ${escapeHtml(item.note ? item.note.split('\n')[0] : `${catName}${subLabel}`)}
          </div>
          <div class="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
            <span class="font-semibold text-slate-700">${escapeHtml(catName + subLabel)}</span>
            <span>•</span>
            <span>Dihapus ${elapsedDays === 0 ? 'hari ini' : `${elapsedDays} hari lalu`}</span>
          </div>
        </div>
        <div class="flex items-center justify-between sm:justify-end gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200/70">
          <div class="text-sm mr-1">${amountHtml}</div>
          <button type="button" onclick="restoreDeletedTransaction('${escapeJsStrForAttr(item.id)}')" class="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition whitespace-nowrap shrink-0">
            <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i> Pulihkan
          </button>
          <button type="button" onclick="permanentlyDeleteFromTrash('${escapeJsStrForAttr(item.id)}')" data-tooltip="Hapus Permanen" aria-label="Hapus Permanen" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition shrink-0">
            <i data-lucide="trash-2" class="w-4 h-4"></i>
          </button>
        </div>
      </div>
    `;
  }).join('');

  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function normalizeRestoredTrashTx(rawTx) {
  if (!rawTx || typeof rawTx !== 'object') return null;
  const { deletedAt, ...restoredTx } = rawTx;
  const normalized = (typeof sanitizeTxRecord === 'function')
    ? sanitizeTxRecord(restoredTx)
    : restoredTx;
  return normalized || null;
}

function restoreDeletedTransaction(trashId) {
  if (!Array.isArray(deletedTransactions)) return;
  const idx = deletedTransactions.findIndex(d => d.id === trashId);
  if (idx === -1) return;

  const item = deletedTransactions[idx];
  const restoredTx = normalizeRestoredTrashTx(item);
  deletedTransactions.splice(idx, 1);

  let budgetImpact = null;
  if (restoredTx && !transactions.some(t => t.id === restoredTx.id)) {
    if (typeof evaluateTransactionBudgetImpact === 'function') {
      budgetImpact = evaluateTransactionBudgetImpact(restoredTx, null);
    }
    transactions.unshift(restoredTx);
  }
  persistState(true);
  if (typeof DesktopBridge !== 'undefined' && DesktopBridge.isTauriDesktopRuntime?.()) {
    DesktopBridge.notifyDataChanged();
  }
  renderAll();
  renderTrashBinModal();
  if (typeof showAppToast === 'function') {
    showAppToast('Transaksi Dipulihkan', 'Transaksi dikembalikan ke daftar aktif.', { tone: 'emerald', duration: 4000 });
  }
  if (budgetImpact && typeof dispatchBudgetNotifications === 'function') {
    dispatchBudgetNotifications(budgetImpact);
  }
}

function restoreDeletedTransactionsBatch(ids) {
  if (!Array.isArray(deletedTransactions) || !Array.isArray(ids) || ids.length === 0) return;
  const idSet = new Set(ids);
  let restoredCount = 0;

  const remaining = [];
  deletedTransactions.forEach(item => {
    if (idSet.has(item.id)) {
      const restoredTx = normalizeRestoredTrashTx(item);
      if (restoredTx && !transactions.some(t => t.id === restoredTx.id)) {
        transactions.unshift(restoredTx);
      }
      restoredCount++;
    } else {
      remaining.push(item);
    }
  });

  if (restoredCount === 0) return;
  deletedTransactions = remaining;
  persistState(true);
  if (typeof DesktopBridge !== 'undefined' && DesktopBridge.isTauriDesktopRuntime?.()) {
    DesktopBridge.notifyDataChanged();
  }
  renderAll();
  renderTrashBinModal();
  if (typeof showAppToast === 'function') {
    showAppToast('Transaksi Dipulihkan', `${restoredCount} transaksi dikembalikan ke daftar aktif.`, { tone: 'emerald', duration: 4000 });
  }
}

async function restoreAllDeletedTransactions() {
  if (!Array.isArray(deletedTransactions) || deletedTransactions.length === 0) return;
  const total = deletedTransactions.length;
  if (!(await showAppConfirm(`Pulihkan semua ${total} transaksi dari Tempat Sampah kembali ke daftar transaksi?`, 'Pulihkan Semua'))) {
    return;
  }
  deletedTransactions.forEach(item => {
    const restoredTx = normalizeRestoredTrashTx(item);
    if (restoredTx && !transactions.some(t => t.id === restoredTx.id)) {
      transactions.unshift(restoredTx);
    }
  });
  deletedTransactions = [];
  persistState(true);
  if (typeof DesktopBridge !== 'undefined' && DesktopBridge.isTauriDesktopRuntime?.()) {
    DesktopBridge.notifyDataChanged();
  }
  renderAll();
  renderTrashBinModal();
  if (typeof showAppToast === 'function') {
    showAppToast('Semua Transaksi Dipulihkan', `${total} transaksi berhasil dikembalikan.`, { tone: 'emerald', duration: 4000 });
  }
}

async function permanentlyDeleteFromTrash(trashId) {
  if (!Array.isArray(deletedTransactions)) return;
  if (!(await showAppConfirm('Hapus transaksi ini secara permanen? Tindakan ini tidak dapat dibatalkan.', 'Hapus Permanen'))) {
    return;
  }
  deletedTransactions = deletedTransactions.filter(d => d.id !== trashId);
  if (typeof cleanupExclusionsForDeletedTxIds === 'function') {
    cleanupExclusionsForDeletedTxIds([trashId]);
  }
  persistState(true);
  if (typeof DesktopBridge !== 'undefined' && DesktopBridge.isTauriDesktopRuntime?.()) {
    DesktopBridge.notifyDataChanged();
  }
  renderAll();
  renderTrashBinModal();
}

async function emptyTrashBin() {
  if (!Array.isArray(deletedTransactions) || deletedTransactions.length === 0) return;
  const total = deletedTransactions.length;
  if (!(await showAppConfirm(`Kosongkan Tempat Sampah? Semua ${total} transaksi akan dihapus permanen dan tidak dapat dipulihkan.`, 'Kosongkan Tempat Sampah'))) {
    return;
  }
  const purgedIds = deletedTransactions.map(d => d && d.id).filter(Boolean);
  deletedTransactions = [];
  if (purgedIds.length > 0 && typeof cleanupExclusionsForDeletedTxIds === 'function') {
    cleanupExclusionsForDeletedTxIds(purgedIds);
  }
  persistState(true);
  if (typeof DesktopBridge !== 'undefined' && DesktopBridge.isTauriDesktopRuntime?.()) {
    DesktopBridge.notifyDataChanged();
  }
  renderAll();
  renderTrashBinModal();
  if (typeof showAppToast === 'function') {
    showAppToast('Tempat Sampah Dikosongkan', `${total} transaksi telah dihapus permanen.`, { tone: 'rose', duration: 4000 });
  }
}

// ==================== LOG EDIT TRANSAKSI RINGKAS ====================
function formatTxTypeLabelForLog(type) {
  if (type === 'income') return 'Pemasukan';
  if (type === 'transfer') return 'Transfer';
  return 'Pengeluaran';
}

function formatShortLogNotePreview(noteStr) {
  const clean = String(noteStr || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '(kosong)';
  return clean.length > 42 ? `${clean.slice(0, 39)}...` : clean;
}

function formatCategorySummaryForLog(tx) {
  if (!tx) return '-';
  if (tx.type === 'transfer') return 'Transfer';
  if (Array.isArray(tx.splits) && tx.splits.length >= 2) {
    return `Split (${tx.splits.length} kategori)`;
  }
  const catName = categories.find(c => String(c.id) === String(tx.categoryId))?.name || '-';
  return tx.subcategory ? `${catName} › ${tx.subcategory}` : catName;
}

function buildTxChangeSummary(beforeTx, afterTx) {
  if (!beforeTx || !afterTx) return [];
  const changes = [];
  const getAccName = (id) => accounts.find(a => String(a.id) === String(id))?.name || '(Kosong)';

  if (beforeTx.type !== afterTx.type) {
    changes.push(`Tipe: ${formatTxTypeLabelForLog(beforeTx.type)} → ${formatTxTypeLabelForLog(afterTx.type)}`);
  }
  if (String(beforeTx.date || '') !== String(afterTx.date || '')) {
    changes.push(`Tanggal: ${beforeTx.date || '-'} → ${afterTx.date || '-'}`);
  }
  const prevAmt = parseFloat(beforeTx.amount) || 0;
  const nextAmt = parseFloat(afterTx.amount) || 0;
  if (Math.abs(prevAmt - nextAmt) >= 0.01) {
    changes.push(`Nominal: ${formatCurrency(prevAmt)} → ${formatCurrency(nextAmt)}`);
  }
  if (String(beforeTx.accountId || '') !== String(afterTx.accountId || '')) {
    changes.push(`Rekening: ${getAccName(beforeTx.accountId)} → ${getAccName(afterTx.accountId)}`);
  }
  if (beforeTx.type === 'transfer' || afterTx.type === 'transfer') {
    if (String(beforeTx.toAccountId || '') !== String(afterTx.toAccountId || '')) {
      changes.push(`Tujuan: ${getAccName(beforeTx.toAccountId)} → ${getAccName(afterTx.toAccountId)}`);
    }
    const prevFee = parseFloat(beforeTx.adminFee) || 0;
    const nextFee = parseFloat(afterTx.adminFee) || 0;
    if (Math.abs(prevFee - nextFee) >= 0.01) {
      changes.push(`Biaya Admin: ${formatCurrency(prevFee)} → ${formatCurrency(nextFee)}`);
    }
  }

  const prevSplitJson = Array.isArray(beforeTx.splits) ? JSON.stringify(beforeTx.splits) : '';
  const nextSplitJson = Array.isArray(afterTx.splits) ? JSON.stringify(afterTx.splits) : '';
  const prevCatLabel = formatCategorySummaryForLog(beforeTx);
  const nextCatLabel = formatCategorySummaryForLog(afterTx);
  if (prevSplitJson !== nextSplitJson || prevCatLabel !== nextCatLabel) {
    if (prevCatLabel !== nextCatLabel) {
      changes.push(`Kategori: ${prevCatLabel} → ${nextCatLabel}`);
    } else {
      changes.push('Rincian Split Kategori diperbarui');
    }
  }

  const prevTags = Array.isArray(beforeTx.tags) ? [...beforeTx.tags].sort().join(', ') : '';
  const nextTags = Array.isArray(afterTx.tags) ? [...afterTx.tags].sort().join(', ') : '';
  if (prevTags !== nextTags) {
    changes.push(`Tag: ${prevTags ? prevTags.split(', ').map(t => '#' + t).join(' ') : '(kosong)'} → ${nextTags ? nextTags.split(', ').map(t => '#' + t).join(' ') : '(kosong)'}`);
  }

  const prevNote = String(beforeTx.note || '').trim();
  const nextNote = String(afterTx.note || '').trim();
  if (prevNote !== nextNote) {
    changes.push(`Catatan: "${formatShortLogNotePreview(prevNote)}" → "${formatShortLogNotePreview(nextNote)}"`);
  }

  return changes;
}

function recordTxEditLog(beforeTx, afterTx, source = 'edit') {
  const changes = buildTxChangeSummary(beforeTx, afterTx);
  if (changes.length === 0) return null;
  if (typeof txEditLogs === 'undefined' || !Array.isArray(txEditLogs)) return null;

  const firstNoteLine = String(afterTx.note || beforeTx.note || '').split('\n')[0].trim();
  const fallbackLabel = afterTx.type === 'transfer'
    ? 'Transfer Rekening'
    : formatCategorySummaryForLog(afterTx);
  const entry = {
    id: 'txlog-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    timestamp: new Date().toISOString(),
    txId: String(afterTx.id || ''),
    txDate: String(afterTx.date || getLocalDateStr()).slice(0, 10),
    txType: afterTx.type || 'expense',
    txLabel: firstNoteLine || fallbackLabel || 'Transaksi',
    source: source === 'bulk' ? 'bulk' : (source === 'conflict' ? 'conflict' : 'edit'),
    changes
  };

  txEditLogs.unshift(entry);
  const limit = typeof TX_EDIT_LOG_LIMIT !== 'undefined' ? TX_EDIT_LOG_LIMIT : 150;
  if (txEditLogs.length > limit) {
    txEditLogs = txEditLogs.slice(0, limit);
  }
  return entry;
}

function recordTxConflictLog(txRef, label, changes = []) {
  if (typeof txEditLogs === 'undefined' || !Array.isArray(txEditLogs)) return null;
  const cleanChanges = (Array.isArray(changes) ? changes : [changes])
    .map(c => String(c || '').trim())
    .filter(Boolean);
  if (cleanChanges.length === 0) return null;
  const ref = txRef && typeof txRef === 'object' ? txRef : {};
  const entry = {
    id: 'txlog-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    timestamp: new Date().toISOString(),
    txId: String(ref.id || ''),
    txDate: String(ref.date || getLocalDateStr()).slice(0, 10),
    txType: (ref.type === 'income' || ref.type === 'transfer' || ref.type === 'expense') ? ref.type : 'expense',
    txLabel: String(label || ref.note || ref.subcategory || 'Konflik Transaksi').split('\n')[0].trim(),
    source: 'conflict',
    changes: cleanChanges
  };
  txEditLogs.unshift(entry);
  const limit = typeof TX_EDIT_LOG_LIMIT !== 'undefined' ? TX_EDIT_LOG_LIMIT : 150;
  if (txEditLogs.length > limit) {
    txEditLogs = txEditLogs.slice(0, limit);
  }
  return entry;
}

function updateTxEditLogBadge() {
  const count = (typeof txEditLogs !== 'undefined' && Array.isArray(txEditLogs)) ? txEditLogs.length : 0;
  const btn = document.getElementById('btn-open-tx-edit-log');
  if (btn) {
    btn.setAttribute('data-tooltip', count > 0 ? `Log Edit Transaksi (${count} catatan)` : 'Log Edit Transaksi');
  }
  const badge = document.getElementById('tx-edit-log-badge-count');
  if (badge) {
    badge.textContent = count > 99 ? '99+' : String(count);
    badge.classList.toggle('hidden', count <= 0);
  }
}

function openTxEditLogModal() {
  renderTxEditLogModal();
  openModal('tx-edit-log-modal');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function renderTxEditLogModal() {
  const listEl = document.getElementById('tx-edit-log-list');
  const summaryEl = document.getElementById('tx-edit-log-summary-text');
  const clearBtn = document.getElementById('btn-tx-edit-log-clear');
  if (!listEl) return;

  const items = (typeof txEditLogs !== 'undefined' && Array.isArray(txEditLogs)) ? txEditLogs : [];
  if (summaryEl) {
    summaryEl.textContent = items.length > 0
      ? `${items.length} riwayat perubahan & konflik transaksi tercatat.`
      : 'Belum ada riwayat edit transaksi.';
  }
  if (clearBtn) clearBtn.disabled = items.length === 0;

  if (items.length === 0) {
    listEl.innerHTML = `
      <div class="py-12 text-center space-y-2">
        <div class="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
          <i data-lucide="history" class="w-6 h-6"></i>
        </div>
        <p class="text-sm font-bold text-slate-600">Belum ada log edit transaksi</p>
        <p class="text-xs text-slate-400">Setiap kali transaksi diubah (satuan, massal, atau hasil resolusi konflik), ringkasan perubahannya akan tercatat di sini.</p>
      </div>
    `;
    if (typeof lucide !== 'undefined') lucide.createIcons();
    return;
  }

  listEl.innerHTML = items.map(log => {
    const editedAtLabel = log.timestamp
      ? new Date(log.timestamp).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      : '-';
    const txDateLabel = log.txDate
      ? parseLocalDate(log.txDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
      : '-';
    const typeTone = log.txType === 'income'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : (log.txType === 'transfer' ? 'bg-sky-50 text-sky-700 border-sky-200' : 'bg-rose-50 text-rose-700 border-rose-200');
    const sourceBadge = log.source === 'bulk'
      ? '<span class="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold">Edit Massal</span>'
      : (log.source === 'conflict'
        ? '<span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">Konflik Sync</span>'
        : '');
    const changesHtml = (Array.isArray(log.changes) ? log.changes : [])
      .map(ch => `<li class="text-[11px] text-slate-600 leading-snug">• ${escapeHtml(ch)}</li>`)
      .join('');

    return `
      <div class="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-1.5 flex-wrap min-w-0">
            <span class="px-1.5 py-0.5 rounded text-[10px] font-bold border ${typeTone}">${escapeHtml(formatTxTypeLabelForLog(log.txType))}</span>
            ${sourceBadge}
            <span class="text-xs font-bold text-slate-800 truncate">${escapeHtml(log.txLabel || 'Transaksi')}</span>
          </div>
          <span class="text-[10px] font-medium text-slate-400 tabular-nums shrink-0">${escapeHtml(editedAtLabel)}</span>
        </div>
        <div class="text-[10px] font-semibold text-slate-500">Tanggal transaksi: ${escapeHtml(txDateLabel)}</div>
        <ul class="space-y-0.5 pt-1 border-t border-slate-200/70">${changesHtml}</ul>
      </div>
    `;
  }).join('');

  if (typeof lucide !== 'undefined') lucide.createIcons();
}

async function clearAllTxEditLogs() {
  if (typeof txEditLogs === 'undefined' || !Array.isArray(txEditLogs) || txEditLogs.length === 0) return;
  const total = txEditLogs.length;
  if (!(await showAppConfirm(`Hapus semua ${total} catatan log edit transaksi? Data transaksi utama tidak akan terpengaruh.`, 'Bersihkan Log Edit'))) {
    return;
  }
  txEditLogs = [];
  persistState(true);
  updateTxEditLogBadge();
  renderTxEditLogModal();
  if (typeof showAppToast === 'function') {
    showAppToast('Log Edit Dibersihkan', `${total} catatan perubahan transaksi telah dihapus.`, { tone: 'slate', duration: 3500 });
  }
}
