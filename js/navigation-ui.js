// ==================== Dropdown Selectors, Mobile Menu & Tab Navigation ====================

// ==================== DROPDOWN & FORM SELECTORS ====================
function captureActiveTxCustomParamValues() {
  const map = {};
  if (typeof document === 'undefined') return map;
  document.querySelectorAll('.tx-param-field-val').forEach(inp => {
    const key = String(inp.getAttribute('data-param-name') || '').trim().toLowerCase();
    if (key) map[key] = inp.value || '';
  });
  return map;
}

function populateDropdowns() {
  const txModal = document.getElementById('transaction-modal');
  const isTxModalOpen = Boolean(txModal && !txModal.classList.contains('hidden'));
  const txAccSelect = document.getElementById('tx-account');
  const toAccSelect = document.getElementById('tx-to-account');
  const txCatSelect = document.getElementById('tx-category');
  const txSubSelect = document.getElementById('tx-subcategory');

  const preservedTxAcc = isTxModalOpen ? (txAccSelect?.value || '') : '';
  const preservedToAcc = isTxModalOpen ? (toAccSelect?.value || '') : '';
  const preservedTxCat = isTxModalOpen ? (txCatSelect?.value || '') : '';
  const preservedTxSub = isTxModalOpen ? (txSubSelect?.value || '') : '';
  const preservedTxParams = isTxModalOpen ? captureActiveTxCustomParamValues() : {};

  const allSortedAccounts = [...accounts].sort((a, b) => a.name.localeCompare(b.name, 'id'));
  const activeAccounts = typeof getActiveAccounts === 'function'
    ? getActiveAccounts(txPreferences.defaultAccountId)
    : accounts.filter(a => !a.isArchived);
  const formAccounts = activeAccounts.length > 0 ? activeAccounts : accounts;
  const activeAccOptions = formAccounts.map(a =>
    `<option value="${a.id}">${escapeHtml(a.name)} (${escapeHtml(a.type)})${a.isArchived ? ' [Diarsipkan]' : ''}</option>`
  ).join('');

  // Dropdown rekening pada form transaksi baru (pertahankan pilihan aktif jika modal transaksi sedang terbuka)
  if (txAccSelect) {
    const listForTx = typeof getActiveAccounts === 'function'
      ? getActiveAccounts(preservedTxAcc || null)
      : accounts.filter(a => !a.isArchived || (preservedTxAcc && a.id === preservedTxAcc));
    const finalAccList = listForTx.length > 0 ? listForTx : accounts;
    txAccSelect.innerHTML = `<option value="">-- Pilih Rekening --</option>` + finalAccList.map(a =>
      `<option value="${a.id}">${escapeHtml(a.name)} (${escapeHtml(a.type)})${a.isArchived ? ' [Diarsipkan]' : ''}</option>`
    ).join('');
    if (preservedTxAcc && finalAccList.some(a => a.id === preservedTxAcc)) {
      txAccSelect.value = preservedTxAcc;
    }
    if (typeof syncSearchableSelectDisplay === 'function') syncSearchableSelectDisplay('tx-account');
  }

  // Dropdown preferensi akun di pengaturan (Pengeluaran, Pemasukan, Transfer)
  const prefAccConfigs = [
    { id: 'pref-default-account', val: txPreferences.defaultAccountId },
    { id: 'pref-default-income-account', val: txPreferences.defaultIncomeAccountId },
    { id: 'pref-default-transfer-from', val: txPreferences.defaultTransferFromAccountId },
    { id: 'pref-default-transfer-to', val: txPreferences.defaultTransferToAccountId }
  ];
  prefAccConfigs.forEach(cfg => {
    const sel = document.getElementById(cfg.id);
    if (!sel) return;
    sel.innerHTML = `<option value="">-- Tidak Dipilih (Pilih Manual) --</option>` + activeAccOptions;
    const validPref = (cfg.val && formAccounts.some(a => a.id === cfg.val && !a.isArchived))
      ? cfg.val
      : '';
    sel.value = validPref;
    if (typeof syncSearchableSelectDisplay === 'function') syncSearchableSelectDisplay(cfg.id);
  });

  // 1. Masukkan opsi rekening ke data dropdown pencarian transaksi (tetap tampilkan rekening arsip untuk riwayat)
  searchableFilterData['filter-account'] = [
    { value: 'ALL', label: 'Semua Rekening' },
    ...allSortedAccounts.map(a => ({
      value: a.id,
      label: a.isArchived ? `${a.name} (Diarsipkan)` : a.name
    }))
  ];
  const curAcc = document.getElementById('filter-account')?.value || 'ALL';
  const accOpt = searchableFilterData['filter-account'].find(o => o.value === curAcc) || searchableFilterData['filter-account'][0];
  if (typeof setSearchableFilterDisplay === 'function') {
    setSearchableFilterDisplay('filter-account', accOpt.label);
  } else {
    const accLbl = document.getElementById('label-filter-account');
    if (accLbl) {
      if (accLbl.tagName === 'INPUT') accLbl.value = accOpt.label;
      else accLbl.textContent = accOpt.label;
    }
  }

  // 2. Perbarui opsi Kategori & Subkategori transaksi riil
  updateDynamicTransactionFilters();

  // 3. Pengisian searchable kategori tren
  const expenseCatsSorted = categories.filter(c => c.type === 'expense').sort((a, b) => compareLabelsAsc(a.name, b.name));
  const trendCatOptions = [
    { value: 'ALL', label: 'Semua Kategori' },
    ...expenseCatsSorted.map(c => ({ value: c.id, label: c.name }))
  ];
  searchableFilterData['trend-category-filter'] = trendCatOptions;

  const curTrendCatInput = document.getElementById('trend-category-filter');
  let curTrendCatVal = curTrendCatInput ? curTrendCatInput.value : 'ALL';
  if (curTrendCatVal !== 'ALL' && !expenseCatsSorted.some(c => c.id === curTrendCatVal)) {
    curTrendCatVal = 'ALL';
    if (curTrendCatInput) curTrendCatInput.value = 'ALL';
  }
  const optTrendCat = trendCatOptions.find(o => o.value === curTrendCatVal) || trendCatOptions[0];
  if (typeof setSearchableFilterDisplay === 'function') {
    setSearchableFilterDisplay('trend-category-filter', optTrendCat.label);
  } else {
    const labelTrendCat = document.getElementById('label-trend-category-filter');
    if (labelTrendCat) {
      if (labelTrendCat.tagName === 'INPUT') labelTrendCat.value = optTrendCat.label;
      else labelTrendCat.textContent = optTrendCat.label;
    }
  }

  updateTrendSubcategoryDropdown();
  if (typeof updateTrendTagDropdown === 'function') {
    updateTrendTagDropdown();
  }

  // Dropdown preferensi kategori di menu Pengaturan (Pengeluaran & Pemasukan terpisah)
  const incomeCatsSorted = categories.filter(c => c.type === 'income').sort((a, b) => compareLabelsAsc(a.name, b.name));
  const prefCat = document.getElementById('pref-default-category');
  if (prefCat) {
    prefCat.innerHTML = `<option value="">-- Tidak Dipilih (Pilih Manual) --</option>` + expenseCatsSorted.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
    prefCat.value = (txPreferences.defaultCategoryId && expenseCatsSorted.some(c => c.id === txPreferences.defaultCategoryId))
      ? txPreferences.defaultCategoryId
      : '';
    if (typeof syncSearchableSelectDisplay === 'function') {
      syncSearchableSelectDisplay('pref-default-category');
    }
  }
  const prefIncCat = document.getElementById('pref-default-income-category');
  if (prefIncCat) {
    prefIncCat.innerHTML = `<option value="">-- Tidak Dipilih (Pilih Manual) --</option>` + incomeCatsSorted.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
    prefIncCat.value = (txPreferences.defaultIncomeCategoryId && incomeCatsSorted.some(c => c.id === txPreferences.defaultIncomeCategoryId))
      ? txPreferences.defaultIncomeCategoryId
      : '';
    if (typeof syncSearchableSelectDisplay === 'function') {
      syncSearchableSelectDisplay('pref-default-income-category');
    }
  }

  // Dropdown kategori di modal Limit Anggaran (pertahankan pilihan aktif jika valid)
  const budgetCatSelect = document.getElementById('budget-cat-select');
  if (budgetCatSelect) {
    const prevBudgetCat = budgetCatSelect.value || '';
    budgetCatSelect.innerHTML = expenseCatsSorted.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
    if (prevBudgetCat && expenseCatsSorted.some(c => c.id === prevBudgetCat)) {
      budgetCatSelect.value = prevBudgetCat;
    }
    if (typeof syncSearchableSelectDisplay === 'function') {
      syncSearchableSelectDisplay('budget-cat-select');
    }
  }

  // Dropdown sumber dana di menu Tren (tetap sertakan rekening arsip agar tren historis utuh)
  const accountOptionsHtml = `<option value="ALL">Semua Rekening</option>` +
    allSortedAccounts.map(a => `<option value="${a.id}">${escapeHtml(a.name)} (${escapeHtml(a.type)})${a.isArchived ? ' [Diarsipkan]' : ''}</option>`).join('');

  const trendSourceSelect = document.getElementById('trend-source-select');
  if (trendSourceSelect) {
    const prevVal = trendSourceSelect.value || 'ALL';
    trendSourceSelect.innerHTML = `<option value="ALL">Semua Rekening (Tampilkan Semua)</option>` +
      allSortedAccounts.map(a => `<option value="${a.id}">${escapeHtml(a.name)} (${escapeHtml(a.type)})${a.isArchived ? ' [Diarsipkan]' : ''}</option>`).join('');
    if ([...trendSourceSelect.options].some(o => o.value === prevVal)) {
      trendSourceSelect.value = prevVal;
    }
    if (typeof syncSearchableSelectDisplay === 'function') {
      syncSearchableSelectDisplay('trend-source-select');
    }
  }

  ['trend-expense-account-filter', 'trend-cashflow-account', 'cmp-account-filter'].forEach(selId => {
    const selEl = document.getElementById(selId);
    if (selEl) {
      const prevVal = selEl.value || 'ALL';
      selEl.innerHTML = accountOptionsHtml;
      if ([...selEl.options].some(o => o.value === prevVal)) {
        selEl.value = prevVal;
      }
      if (typeof syncSearchableSelectDisplay === 'function') {
        syncSearchableSelectDisplay(selId);
      }
    }
  });

  onTxTypeChange(false);

  if (isTxModalOpen) {
    if (txCatSelect && preservedTxCat && [...txCatSelect.options].some(o => o.value === preservedTxCat)) {
      txCatSelect.value = preservedTxCat;
      populateSubcategoriesDropdown(preservedTxParams);
      if (txSubSelect && preservedTxSub && [...txSubSelect.options].some(o => o.value === preservedTxSub)) {
        txSubSelect.value = preservedTxSub;
        if (typeof updateTxCustomParameterFields === 'function') {
          updateTxCustomParameterFields(preservedTxParams);
        }
      }
      if (typeof syncTxCatSubcatDisplays === 'function') {
        syncTxCatSubcatDisplays();
      }
    }
    if (toAccSelect && preservedToAcc && [...toAccSelect.options].some(o => o.value === preservedToAcc)) {
      toAccSelect.value = preservedToAcc;
      if (typeof syncSearchableSelectDisplay === 'function') syncSearchableSelectDisplay('tx-to-account');
    }
  }
}

function applyDefaultTxPrefsForType(type) {
  const activeAccs = typeof getActiveAccounts === 'function' ? getActiveAccounts() : accounts.filter(a => !a.isArchived);
  const accPool = activeAccs.length > 0 ? activeAccs : accounts;
  const txAccSelect = document.getElementById('tx-account');
  const toAccSelect = document.getElementById('tx-to-account');
  const manualAccChosen = Boolean(typeof window !== 'undefined' && window.__txAccountManuallyChosen);
  const manualToAccChosen = Boolean(typeof window !== 'undefined' && window.__txToAccountManuallyChosen);
  const curAccValid = Boolean(txAccSelect && txAccSelect.value && accPool.some(a => a.id === txAccSelect.value));
  const curToAccValid = Boolean(toAccSelect && toAccSelect.value && accPool.some(a => a.id === toAccSelect.value));

  if (type === 'transfer') {
    const prefFrom = txPreferences?.defaultTransferFromAccountId || '';
    const validFrom = (prefFrom && accPool.some(a => a.id === prefFrom)) ? prefFrom : '';
    const chosenFrom = (manualAccChosen && curAccValid)
      ? txAccSelect.value
      : (validFrom || (curAccValid ? txAccSelect.value : ''));
    if (txAccSelect) {
      txAccSelect.value = chosenFrom;
      if (typeof syncSearchableSelectDisplay === 'function') syncSearchableSelectDisplay('tx-account');
    }

    const prefTo = txPreferences?.defaultTransferToAccountId || '';
    const validTo = (prefTo && prefTo !== chosenFrom && accPool.some(a => a.id === prefTo)) ? prefTo : '';
    const chosenTo = (manualToAccChosen && curToAccValid && toAccSelect.value !== chosenFrom)
      ? toAccSelect.value
      : (validTo || ((curToAccValid && toAccSelect.value !== chosenFrom) ? toAccSelect.value : ''));
    if (toAccSelect) {
      toAccSelect.value = chosenTo;
      if (typeof syncSearchableSelectDisplay === 'function') syncSearchableSelectDisplay('tx-to-account');
    }
    return;
  }

  const prefAccId = (type === 'income')
    ? (txPreferences?.defaultIncomeAccountId || '')
    : (txPreferences?.defaultAccountId || '');
  const validAcc = (prefAccId && accPool.some(a => a.id === prefAccId)) ? prefAccId : '';
  if (txAccSelect) {
    txAccSelect.value = (manualAccChosen && curAccValid)
      ? txAccSelect.value
      : (validAcc || (curAccValid ? txAccSelect.value : ''));
    if (typeof syncSearchableSelectDisplay === 'function') syncSearchableSelectDisplay('tx-account');
  }

  const prefCatId = (type === 'income')
    ? (txPreferences?.defaultIncomeCategoryId || '')
    : (txPreferences?.defaultCategoryId || '');
  const validCat = (prefCatId && categories.some(c => c.id === prefCatId && c.type === type)) ? prefCatId : '';
  const txCatEl = document.getElementById('tx-category');
  if (txCatEl) {
    txCatEl.value = validCat;
  }
  populateSubcategoriesDropdown();
  if (typeof syncTxCatSubcatDisplays === 'function') syncTxCatSubcatDisplays();
}

function onTxTypeChange(applyDefaults = false) {
  const typeRadio = document.querySelector('input[name="tx-type"]:checked');
  if (!typeRadio) return;
  const type = typeRadio.value;
  const isNewManualTx = Boolean(applyDefaults)
    && !(document.getElementById('tx-id')?.value)
    && !(typeof activePayingReminderId !== 'undefined' && activePayingReminderId);

  const catSubcatWrap = document.getElementById('tx-cat-subcat-wrap');
  const splitToggleWrap = document.getElementById('tx-split-toggle-wrap');
  const splitsWrap = document.getElementById('tx-splits-wrap');
  const splitChk = document.getElementById('tx-is-split-chk');
  const destWrap = document.getElementById('tx-transfer-dest-wrap');
  const accLabel = document.getElementById('tx-account-label');
  const toAccSelect = document.getElementById('tx-to-account');
  const txAccSelect = document.getElementById('tx-account');

  if (type === 'transfer') {
    if (catSubcatWrap) catSubcatWrap.classList.add('hidden');
    if (splitToggleWrap) splitToggleWrap.classList.add('hidden');
    if (splitsWrap) splitsWrap.classList.add('hidden');
    if (splitChk) splitChk.checked = false;
    if (destWrap) destWrap.classList.remove('hidden');
    if (accLabel) accLabel.textContent = 'Rekening Asal (Dari)';

    if (toAccSelect && txAccSelect) {
      const prevToAcc = toAccSelect.value || '';
      const activeAccs = typeof getActiveAccounts === 'function' ? getActiveAccounts(prevToAcc || null) : accounts.filter(a => !a.isArchived || a.id === prevToAcc);
      const listForTransfer = activeAccs.length > 0 ? activeAccs : accounts;
      toAccSelect.innerHTML = `<option value="">-- Pilih Rekening Tujuan --</option>` + listForTransfer.map(a => `<option value="${a.id}">${escapeHtml(a.name)} (${escapeHtml(a.type)})${a.isArchived ? ' [Diarsipkan]' : ''}</option>`).join('');
      if (prevToAcc && listForTransfer.some(a => a.id === prevToAcc)) {
        toAccSelect.value = prevToAcc;
      }
      if (isNewManualTx) {
        applyDefaultTxPrefsForType('transfer');
      } else {
        const fromAccId = txAccSelect.value;
        if (fromAccId && !toAccSelect.value) {
          const altAcc = listForTransfer.find(a => a.id !== fromAccId);
          if (altAcc) toAccSelect.value = altAcc.id;
        }
        if (typeof syncSearchableSelectDisplay === 'function') syncSearchableSelectDisplay('tx-to-account');
      }
    }
  } else {
    if (splitToggleWrap) splitToggleWrap.classList.remove('hidden');
    if (destWrap) destWrap.classList.add('hidden');
    if (accLabel) accLabel.textContent = 'Sumber Dana';

    const isSplitActive = Boolean(splitChk && splitChk.checked);
    if (catSubcatWrap) catSubcatWrap.classList.toggle('hidden', isSplitActive);
    if (splitsWrap) splitsWrap.classList.toggle('hidden', !isSplitActive);

    const txCatSelect = document.getElementById('tx-category');
    if (txCatSelect) {
      const prevCatVal = txCatSelect.value || '';
      const filtered = categories
        .filter(c => c.type === type)
        .sort((a, b) => compareLabelsAsc(a.name, b.name));
      txCatSelect.innerHTML = `<option value="">-- Pilih Kategori --</option>` + filtered.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
      if (!isNewManualTx && prevCatVal && filtered.some(c => c.id === prevCatVal)) {
        txCatSelect.value = prevCatVal;
      }
    }
    if (isNewManualTx) {
      applyDefaultTxPrefsForType(type);
    } else {
      const prevSubVal = document.getElementById('tx-subcategory')?.value || '';
      const preservedParams = captureActiveTxCustomParamValues();
      populateSubcategoriesDropdown(preservedParams);
      const subSel = document.getElementById('tx-subcategory');
      if (subSel && prevSubVal && [...subSel.options].some(o => o.value === prevSubVal)) {
        subSel.value = prevSubVal;
        if (typeof updateTxCustomParameterFields === 'function') {
          updateTxCustomParameterFields(preservedParams);
        }
      }
      if (typeof syncTxCatSubcatDisplays === 'function') {
        syncTxCatSubcatDisplays();
      }
    }
    if (isSplitActive && typeof refreshTxSplitRowsForType === 'function') {
      refreshTxSplitRowsForType(type);
    }
  }
  if (typeof applyTxParamPanelState === 'function') {
    applyTxParamPanelState();
  }
}

function populateSubcategoriesDropdown(existingParamValues = {}) {
  const catId = document.getElementById('tx-category')?.value;
  const subSelect = document.getElementById('tx-subcategory');
  if (!subSelect) return;
  const cat = categories.find(c => c.id === catId);
  if (cat && cat.subcategories && cat.subcategories.length > 0) {
    const sorted = [...cat.subcategories].sort((a, b) => compareLabelsAsc(a, b));
    subSelect.innerHTML = `<option value="">Tanpa Subkategori</option>` + sorted.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
  } else {
    subSelect.innerHTML = `<option value="">Tanpa Subkategori</option>`;
  }
  if (typeof syncTxCatSubcatDisplays === 'function') {
    syncTxCatSubcatDisplays();
  }
  updateTxCustomParameterFields(existingParamValues);
}

function openMobileMenu() {
  const menu = document.getElementById('mobile-menu');
  const icon = document.getElementById('mobile-menu-icon');
  if (!menu) return false;
  if (menu.classList.contains('hidden')) {
    menu.classList.remove('hidden');
    if (icon) icon.setAttribute('data-lucide', 'x');
    if (typeof lucide !== 'undefined') lucide.createIcons();
    return true;
  }
  return false;
}

function toggleMobileMenu() {
  const menu = document.getElementById('mobile-menu');
  const icon = document.getElementById('mobile-menu-icon');
  if (!menu) return;

  const isHidden = menu.classList.contains('hidden');
  if (isHidden) {
    openMobileMenu();
  } else {
    closeMobileMenu();
  }
}

function closeMobileMenu() {
  const menu = document.getElementById('mobile-menu');
  const icon = document.getElementById('mobile-menu-icon');
  if (menu && !menu.classList.contains('hidden')) {
    menu.classList.add('hidden');
    if (icon) icon.setAttribute('data-lucide', 'menu');
    if (typeof lucide !== 'undefined') lucide.createIcons();
    return true;
  }
  return false;
}

function syncNavTabActiveClasses(activeTab) {
  const tabs = ['dashboard', 'transactions', 'analysis', 'budgets', 'trends', 'settings'];
  tabs.forEach(t => {
    const isActive = t === activeTab;
    const viewEl = document.getElementById(`view-${t}`);
    const btnEl = document.getElementById(`tab-${t}`);
    const mobBtnEl = document.getElementById(`mob-tab-${t}`);
    const mobBottomEl = document.getElementById(`mob-bottom-${t}`);

    if (viewEl) viewEl.classList.toggle('hidden', !isActive);

    if (btnEl) {
      btnEl.classList.toggle('ft-nav-active', isActive);
      btnEl.classList.toggle('text-emerald-700', isActive);
      btnEl.classList.toggle('bg-emerald-50', isActive);
      btnEl.classList.toggle('text-slate-600', !isActive);
    }
    if (mobBtnEl) {
      mobBtnEl.classList.toggle('ft-nav-active', isActive);
      mobBtnEl.classList.toggle('text-emerald-700', isActive);
      mobBtnEl.classList.toggle('bg-emerald-50', isActive);
      mobBtnEl.classList.toggle('text-slate-600', !isActive);
    }
    if (mobBottomEl) {
      mobBottomEl.classList.toggle('ft-bottom-active', isActive);
      mobBottomEl.classList.toggle('font-bold', isActive);
      mobBottomEl.classList.toggle('text-emerald-700', isActive);
      mobBottomEl.classList.toggle('font-semibold', !isActive);
      mobBottomEl.classList.toggle('text-slate-500', !isActive);
      const pill = mobBottomEl.querySelector('.mob-bottom-pill');
      if (pill) {
        pill.classList.toggle('bg-emerald-100', isActive);
      }
    }
  });
}

const tabLastRenderedMeta = {};
let deferredTabCloudSyncTimer = null;

function switchTab(tabName, isBackNavigation = false) {
  if (!tabName) tabName = 'dashboard';
  if (currentActiveTab === tabName && !isBackNavigation) {
    if (navigator.onLine && typeof isGdriveSessionActive === 'function' && isGdriveSessionActive()
      && typeof onTabSwitchCloudSync === 'function'
      && ((typeof gdriveNeedsGestureRefresh !== 'undefined' && gdriveNeedsGestureRefresh)
          || (typeof isGdriveTokenValid === 'function' && !isGdriveTokenValid(180000)))) {
      onTabSwitchCloudSync(tabName);
    }
    return;
  }

  // AUTO-RESET: Jika sedang meninggalkan menu Transaksi yang dibuka dari grafik, bersihkan filter
  if (isDrillDownFilter && currentActiveTab === 'transactions' && tabName !== 'transactions') {
    resetDrillDownFilter();
  }

  // AUTO-RESET: Jika meninggalkan menu Analisa, reset search/filter sementara & collapse panel Pengaturan Analisa
  if (currentActiveTab === 'analysis' && tabName !== 'analysis') {
    if (typeof resetAnalysisSettingsOnLeave === 'function') {
      resetAnalysisSettingsOnLeave();
    }
    delete tabLastRenderedMeta['analysis'];
  }

  // 1. Simpan posisi scroll menu saat ini sebelum berpindah
  if (currentActiveTab && tabScrollPositions.hasOwnProperty(currentActiveTab)) {
    tabScrollPositions[currentActiveTab] = window.scrollY || document.documentElement.scrollTop || 0;
  }

  if (!isBackNavigation) {
    const targetHash = (tabName === 'dashboard') ? '#app' : '#' + tabName;
    history.pushState({ tab: tabName }, '', targetHash);
  }

  currentActiveTab = tabName;
  syncNavTabActiveClasses(tabName);
  closeMobileMenu();

  // Render tab tujuan hanya jika data atau tema berubah sejak render terakhir tab ini
  const curEpoch = (typeof window !== 'undefined' && window.__ftDataEpoch) ? window.__ftDataEpoch : 0;
  const curThemeKey = (typeof uiPrefs !== 'undefined' && uiPrefs?.darkMode) ? 'dark' : 'light';
  const prevMeta = tabLastRenderedMeta[tabName];
  const needsRender = !prevMeta || prevMeta.epoch !== curEpoch || prevMeta.theme !== curThemeKey || tabName === 'transactions' && typeof isDrillDownFilter !== 'undefined' && isDrillDownFilter;

  if (needsRender) {
    if (tabName === 'transactions') {
      renderTransactions();
    } else if (tabName === 'analysis') {
      renderAnalysisView();
      setTimeout(syncHabitTrackerHeight, 100);
    } else if (tabName === 'trends') {
      if (typeof populateCustomParamTrendOptions === 'function') populateCustomParamTrendOptions();
      if (trendAccordionState.source) renderSourceTrendChart();
      if (trendAccordionState.cashflow && typeof renderCashflowTrendChart === 'function') renderCashflowTrendChart();
      if (trendAccordionState.category) renderTrendsChart();
      if (trendAccordionState.class) renderClassTrendChart();
      if (trendAccordionState.customParam && typeof renderCustomParamTrendChart === 'function') renderCustomParamTrendChart();
    } else if (tabName === 'budgets') {
      renderBudgets();
    } else if (tabName === 'dashboard') {
      renderDashboard();
      renderDashboardYearlyChart();
      if (typeof renderSavingsGoalsWidgets === 'function') renderSavingsGoalsWidgets();
      if (typeof renderInvestmentAssetsWidgets === 'function') renderInvestmentAssetsWidgets();
      if (typeof renderTxTemplatesWidgets === 'function') renderTxTemplatesWidgets();
    } else if (tabName === 'settings') {
      renderSettings();
      if (typeof applySettingExclusionsCollapseUI === 'function') applySettingExclusionsCollapseUI();
      if (typeof renderGlobalExclusionSettingsUI === 'function') renderGlobalExclusionSettingsUI();
      if (typeof applySettingsLayout === 'function') applySettingsLayout();
      if (typeof renderSavingsGoalsWidgets === 'function') renderSavingsGoalsWidgets();
      if (typeof renderInvestmentAssetsWidgets === 'function') renderInvestmentAssetsWidgets();
      if (typeof renderTxTemplatesWidgets === 'function') renderTxTemplatesWidgets();
    }
    tabLastRenderedMeta[tabName] = { epoch: curEpoch, theme: curThemeKey };
    const viewEl = document.getElementById('view-' + tabName);
    if (typeof lucide !== 'undefined' && typeof lucide.createIcons === 'function') {
      if (viewEl) lucide.createIcons({ root: viewEl });
      else lucide.createIcons();
    }
  } else if (tabName === 'analysis') {
    setTimeout(syncHabitTrackerHeight, 60);
  }

  // 2. Kembalikan posisi scroll menu tujuan secara instan
  const targetScroll = tabScrollPositions[tabName] || 0;
  window.scrollTo(0, targetScroll);

  // 3. Tunda sinkronisasi Cloud agar perpindahan tab langsung terasa instan
  if (deferredTabCloudSyncTimer) clearTimeout(deferredTabCloudSyncTimer);
  deferredTabCloudSyncTimer = setTimeout(() => {
    deferredTabCloudSyncTimer = null;
    if (typeof onTabSwitchCloudSync === 'function') {
      onTabSwitchCloudSync(tabName);
    } else if (typeof flushPendingCloudPush === 'function') {
      flushPendingCloudPush();
    }
  }, 180);
}

// ==================== DARK MODE & PRIVASI GLOBAL (A1 & A3) ====================
function applyThemeSettings() {
  if (typeof uiPrefs === 'undefined') return;
  const root = document.documentElement;
  const isDark = Boolean(uiPrefs.darkMode);

  root.classList.toggle('dark', isDark);
  root.setAttribute('data-accent', 'emerald');

  // Sinkronkan tema Chart.js global
  if (typeof Chart !== 'undefined' && Chart.defaults) {
    const chartPalette = typeof getChartThemeColors === 'function'
      ? getChartThemeColors()
      : { textColor: isDark ? '#cbd5e1' : '#64748b', gridColor: isDark ? 'rgba(148,163,184,0.16)' : '#e2e8f0' };
    Chart.defaults.color = chartPalette.textColor || chartPalette.text || (isDark ? '#cbd5e1' : '#64748b');
    Chart.defaults.borderColor = chartPalette.gridColor || chartPalette.grid || (isDark ? 'rgba(148,163,184,0.16)' : '#e2e8f0');
  }

  // Tombol Dark Mode di Header
  const headerDarkBtn = document.getElementById('btn-header-darkmode');
  const headerDarkIcon = document.getElementById('icon-header-darkmode');
  if (headerDarkBtn) {
    headerDarkBtn.setAttribute('data-tooltip', isDark ? 'Mode Gelap Aktif (Klik untuk Mode Terang)' : 'Aktifkan Mode Gelap');
  }
  if (headerDarkIcon) {
    headerDarkIcon.setAttribute('data-lucide', isDark ? 'sun' : 'moon');
  }

  // Update theme-color meta tag
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', isDark ? '#0f172a' : '#059669');
  }

  if (typeof NativeBridge !== 'undefined') {
    NativeBridge.syncStatusBarTheme();
    NativeBridge.scheduleWidgetSync(200);
  }
  if (typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.syncWindowTheme === 'function') {
    DesktopBridge.syncWindowTheme(isDark);
  }

  updateGlobalPrivacyUI();
}

function toggleDarkMode() {
  uiPrefs.darkMode = !uiPrefs.darkMode;
  try { localStorage.setItem('vf_ui_prefs', JSON.stringify(uiPrefs)); } catch (_) {}
  applyThemeSettings();

  if (typeof renderDashboard === 'function') renderDashboard();
  if (typeof renderDashboardYearlyChart === 'function') renderDashboardYearlyChart();
  if (currentActiveTab === 'analysis' && typeof renderAnalysisView === 'function') renderAnalysisView();
  if (currentActiveTab === 'trends') {
    if (typeof renderSourceTrendChart === 'function') renderSourceTrendChart();
    if (typeof renderCashflowTrendChart === 'function') renderCashflowTrendChart();
    if (typeof renderTrendsChart === 'function') renderTrendsChart();
    if (typeof renderClassTrendChart === 'function') renderClassTrendChart();
    if (typeof renderCustomParamTrendChart === 'function') renderCustomParamTrendChart();
  }
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function updateGlobalPrivacyUI() {
  const isMasked = typeof isGlobalPrivacyActive === 'function' ? isGlobalPrivacyActive() : Boolean(uiPrefs?.globalPrivacyMasked);
  const btn = document.getElementById('btn-global-privacy');
  const icon = document.getElementById('icon-global-privacy');
  if (btn) {
    btn.className = isMasked
      ? 'w-9 h-9 inline-flex items-center justify-center rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-700 transition shadow-sm shrink-0'
      : 'w-9 h-9 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 transition shadow-sm shrink-0';
    btn.setAttribute('data-tooltip', isMasked ? 'Privasi Global Aktif (Klik untuk tampilkan nominal)' : 'Sembunyikan seluruh nominal di layar');
  }
  if (icon) {
    icon.setAttribute('data-lucide', isMasked ? 'eye-off' : 'eye');
  }
}

function toggleGlobalPrivacy() {
  uiPrefs.globalPrivacyMasked = !uiPrefs.globalPrivacyMasked;
  try { localStorage.setItem('vf_ui_prefs', JSON.stringify(uiPrefs)); } catch (_) {}
  updateGlobalPrivacyUI();
  if (typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.scheduleNotifyDataChanged === 'function') {
    DesktopBridge.scheduleNotifyDataChanged(80);
  }

  if (typeof renderAll === 'function') renderAll();
  if (currentActiveTab === 'trends') {
    if (typeof renderSourceTrendChart === 'function') renderSourceTrendChart();
    if (typeof renderCashflowTrendChart === 'function') renderCashflowTrendChart();
    if (typeof renderTrendsChart === 'function') renderTrendsChart();
    if (typeof renderClassTrendChart === 'function') renderClassTrendChart();
    if (typeof renderCustomParamTrendChart === 'function') renderCustomParamTrendChart();
  }
  if (typeof showAppToast === 'function') {
    showAppToast(
      uiPrefs.globalPrivacyMasked ? 'Mode Privasi Global Aktif' : 'Mode Privasi Global Dinonaktifkan',
      uiPrefs.globalPrivacyMasked
        ? 'Seluruh angka saldo dan transaksi di layar kini disamarkan.'
        : 'Nominal kembali ditampilkan sesuai pengaturan masing-masing kartu.',
      { tone: uiPrefs.globalPrivacyMasked ? 'amber' : 'emerald', duration: 2500, dedupeKey: 'global-privacy' }
    );
  }
}

// ==================== MOBILE MENU SWIPE GESTURE (OPEN ON SWIPE DOWN / HOLD, CLOSE OUTSIDE) ====================
function hasBlockingOverlayForMenuGesture() {
  const blockerIds = ['app-lock-overlay', 'global-inapp-numpad', 'ft-page-tour-overlay'];
  for (let i = 0; i < blockerIds.length; i++) {
    const el = document.getElementById(blockerIds[i]);
    if (el && !el.classList.contains('hidden')) return true;
  }
  if (document.querySelector('.fixed.inset-0:not(.hidden)')) return true;
  return false;
}

function initMobileMenuSwipeGestures() {
  if (window.__ftMobileMenuSwipeInitialized) return;
  window.__ftMobileMenuSwipeInitialized = true;

  let active = false;
  let gestureHandled = false;
  let wasMenuOpen = false;
  let startX = 0;
  let startY = 0;
  let anchorY = null;
  let startedInHeader = false;
  let startedOutsideMenu = false;
  let startedOnMenuBtn = false;
  let holdTimer = null;

  const clearHoldTimer = () => {
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
  };

  const resetState = () => {
    active = false;
    gestureHandled = false;
    anchorY = null;
    clearHoldTimer();
  };

  const triggerOpen = () => {
    if (gestureHandled) return;
    gestureHandled = true;
    clearHoldTimer();
    if (openMobileMenu()) {
      try {
        if (navigator.vibrate) navigator.vibrate(12);
      } catch (_) {}
    }
  };

  const triggerClose = () => {
    if (gestureHandled) return;
    gestureHandled = true;
    clearHoldTimer();
    closeMobileMenu();
  };

  document.addEventListener('touchstart', (e) => {
    if (window.innerWidth >= 768 || !e.touches || e.touches.length !== 1) {
      resetState();
      return;
    }
    if (hasBlockingOverlayForMenuGesture()) {
      resetState();
      return;
    }

    const menu = document.getElementById('mobile-menu');
    const menuBtn = document.getElementById('mobile-menu-btn');
    const header = document.querySelector('header');
    const target = e.target;
    if (!menu) return;

    wasMenuOpen = !menu.classList.contains('hidden');
    startedInHeader = Boolean(header && header.contains(target));
    startedOutsideMenu = !menu.contains(target);
    startedOnMenuBtn = Boolean(menuBtn && menuBtn.contains(target));

    if (!wasMenuOpen) {
      if (target && target.closest && target.closest('input, textarea, select, option, canvas, .tx-swipe-card, [contenteditable="true"]')) {
        resetState();
        return;
      }
    }

    const t = e.touches[0];
    startX = t.clientX;
    startY = t.clientY;
    const scrollY = window.scrollY || document.documentElement.scrollTop || 0;
    anchorY = (startedInHeader || scrollY <= 14) ? t.clientY : null;
    gestureHandled = false;
    active = true;
    clearHoldTimer();
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!active || gestureHandled || !e.touches || e.touches.length !== 1) return;
    if (window.innerWidth >= 768) {
      resetState();
      return;
    }

    const t = e.touches[0];
    const dx = t.clientX - startX;
    const dy = t.clientY - startY;

    if (wasMenuOpen) {
      // Tutup menu otomatis saat swipe naik/turun di luar menu, atau swipe naik pada area header/menu
      if (startedOutsideMenu && !startedOnMenuBtn) {
        if (Math.abs(dy) >= 20 && Math.abs(dy) >= Math.abs(dx)) {
          triggerClose();
        }
      } else if (!startedOutsideMenu || startedInHeader) {
        if (dy <= -34 && Math.abs(dy) > Math.abs(dx) * 1.2) {
          triggerClose();
        }
      }
      return;
    }

    // Mode buka menu (swipe turun / tahan swipe turun)
    const scrollY = window.scrollY || document.documentElement.scrollTop || 0;
    if (anchorY === null) {
      if (scrollY <= 2 && dy > 16) {
        anchorY = t.clientY;
      } else {
        return;
      }
    }

    const pullDy = t.clientY - anchorY;
    if (Math.abs(dx) > Math.max(36, pullDy * 0.9)) {
      clearHoldTimer();
      return;
    }

    const openDistanceThreshold = startedInHeader ? 34 : 92;
    if (pullDy >= openDistanceThreshold && pullDy > Math.abs(dx) * 1.35 && (startedInHeader || scrollY <= 16)) {
      triggerOpen();
      return;
    }

    if (pullDy >= 44 && pullDy > Math.abs(dx) * 1.25 && (startedInHeader || scrollY <= 16)) {
      if (!holdTimer) {
        holdTimer = setTimeout(() => {
          holdTimer = null;
          if (!active || gestureHandled || wasMenuOpen || window.innerWidth >= 768) return;
          const nowScroll = window.scrollY || document.documentElement.scrollTop || 0;
          if (startedInHeader || nowScroll <= 16) {
            triggerOpen();
          }
        }, 210);
      }
    } else if (pullDy < 34) {
      clearHoldTimer();
    }
  }, { passive: true });

  document.addEventListener('touchend', resetState, { passive: true });
  document.addEventListener('touchcancel', resetState, { passive: true });

  // Tap di luar area header/menu saat menu mobile terbuka ikut menutup menu
  document.addEventListener('click', (e) => {
    if (window.innerWidth >= 768) return;
    const menu = document.getElementById('mobile-menu');
    const header = document.querySelector('header');
    if (!menu || menu.classList.contains('hidden')) return;
    if (header && !header.contains(e.target)) {
      closeMobileMenu();
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initMobileMenuSwipeGestures);
} else {
  initMobileMenuSwipeGestures();
}


	
