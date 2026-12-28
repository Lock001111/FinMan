// ==================== Dashboard View, Monthly Pie/Comparison & Yearly Summary Charts ====================

const DASHBOARD_SECTION_LABELS = {
  metrics: 'Kartu Ringkasan Utama (Kekayaan, Masuk, Keluar, Tabungan)',
  daily_spend: 'Proyeksi Batas Aman Belanja Harian',
  free_cash: 'Saldo Bebas Pakai & Kewajiban Tagihan Bulan Berjalan',
  quick_templates: 'Bilah Catat Cepat (Template Transaksi)',
  accounts_chart: 'Daftar Sumber Dana & Grafik Proporsi Pengeluaran',
  goals_investments: 'Target Tabungan & Aset Investasi',
  yearly_chart: 'Grafik Tren Tahunan Arus Kas (12 Bulan)'
};

function applyDashboardLayout() {
  const root = document.getElementById('dash-sections-root');
  if (!root || typeof uiPrefs === 'undefined') return;
  const layout = Array.isArray(uiPrefs.dashboardLayout) && uiPrefs.dashboardLayout.length
    ? uiPrefs.dashboardLayout
    : (typeof defaultDashboardLayout !== 'undefined' ? defaultDashboardLayout : []);

  layout.forEach((item, idx) => {
    const el = root.querySelector(`[data-dash-section="${item.id}"]`);
    if (!el) return;
    el.style.order = String(idx + 1);
    el.classList.toggle('hidden', item.visible === false);
  });
}

function openDashboardLayoutModal() {
  renderDashboardLayoutModalList();
  openModal('dashboard-layout-modal');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function renderDashboardLayoutModalList() {
  const listEl = document.getElementById('dashboard-layout-list');
  if (!listEl || typeof uiPrefs === 'undefined') return;
  const layout = Array.isArray(uiPrefs.dashboardLayout) ? uiPrefs.dashboardLayout : [];

  listEl.innerHTML = layout.map((item, idx) => {
    const label = DASHBOARD_SECTION_LABELS[item.id] || item.id;
    const isFirst = idx === 0;
    const isLast = idx === layout.length - 1;
    return `
      <div class="p-2.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
        <label class="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer">
          <input type="checkbox" ${item.visible !== false ? 'checked' : ''} onchange="toggleDashboardSectionVisibility('${escapeHtml(item.id)}', this.checked)" class="rounded text-emerald-600 h-4 w-4 shrink-0" />
          <span class="font-semibold text-slate-800 truncate">${escapeHtml(label)}</span>
        </label>
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" ${isFirst ? 'disabled' : ''} onclick="moveDashboardSection(${idx}, -1)" aria-label="Naikkan posisi" class="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 transition">
            <i data-lucide="chevron-up" class="w-3.5 h-3.5"></i>
          </button>
          <button type="button" ${isLast ? 'disabled' : ''} onclick="moveDashboardSection(${idx}, 1)" aria-label="Turunkan posisi" class="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 transition">
            <i data-lucide="chevron-down" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function moveDashboardSection(idx, delta) {
  if (!Array.isArray(uiPrefs?.dashboardLayout)) return;
  const targetIdx = idx + delta;
  if (targetIdx < 0 || targetIdx >= uiPrefs.dashboardLayout.length) return;
  const arr = [...uiPrefs.dashboardLayout];
  const [moved] = arr.splice(idx, 1);
  arr.splice(targetIdx, 0, moved);
  uiPrefs.dashboardLayout = arr;
  if (typeof persistState === 'function') persistState(true);
  else try { localStorage.setItem('vf_ui_prefs', JSON.stringify(uiPrefs)); } catch (_) {}
  applyDashboardLayout();
  renderDashboardLayoutModalList();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function toggleDashboardSectionVisibility(id, isVisible) {
  if (!Array.isArray(uiPrefs?.dashboardLayout)) return;
  const item = uiPrefs.dashboardLayout.find(it => it.id === id);
  if (!item) return;
  item.visible = Boolean(isVisible);
  if (typeof persistState === 'function') persistState(true);
  else try { localStorage.setItem('vf_ui_prefs', JSON.stringify(uiPrefs)); } catch (_) {}
  applyDashboardLayout();
}

function resetDashboardLayout() {
  if (typeof defaultDashboardLayout === 'undefined') return;
  uiPrefs.dashboardLayout = defaultDashboardLayout.map(it => ({ ...it }));
  if (typeof persistState === 'function') persistState(true);
  else try { localStorage.setItem('vf_ui_prefs', JSON.stringify(uiPrefs)); } catch (_) {}
  applyDashboardLayout();
  renderDashboardLayoutModalList();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function setDashboardPieMode(mode) {
  if (typeof uiPrefs !== 'undefined') {
    uiPrefs.dashboardPieMode = mode === 'compare_bar' ? 'compare_bar' : 'donut';
    if (typeof persistState === 'function') persistState(true);
    else try { localStorage.setItem('vf_ui_prefs', JSON.stringify(uiPrefs)); } catch (_) {}
  }
  renderDashboard();
}

function renderDashboardFreeCashWidget(totalLiquidNetWorth) {
  const activePeriodKey = typeof getCurrentReportingMonthStr === 'function'
    ? getCurrentReportingMonthStr()
    : `${curYear}-${curMonth}`;
  const summary = typeof getCurrentMonthBillObligationSummary === 'function'
    ? getCurrentMonthBillObligationSummary(activePeriodKey)
    : { totalDue: 0, count: 0, items: [] };
  const freeCash = totalLiquidNetWorth - summary.totalDue;
  const billsHiddenFlag = typeof isBillsHidden !== 'undefined' && Boolean(isBillsHidden);
  const fmtWealth = (v) => typeof formatMoneyDisplay === 'function'
    ? formatMoneyDisplay(v, isNetWorthHidden)
    : (isNetWorthHidden ? 'Rp ••••••' : formatCurrency(v));
  const fmtBills = (v) => typeof formatMoneyDisplay === 'function'
    ? formatMoneyDisplay(v, billsHiddenFlag)
    : (billsHiddenFlag ? 'Rp ••••••' : formatCurrency(v));
  const fmtFreeCash = (v) => typeof formatMoneyDisplay === 'function'
    ? formatMoneyDisplay(v, isNetWorthHidden || billsHiddenFlag)
    : ((isNetWorthHidden || billsHiddenFlag) ? 'Rp ••••••' : formatCurrency(v));

  setText('free-cash-liquid', fmtWealth(totalLiquidNetWorth));
  setText('free-cash-bills', fmtBills(summary.totalDue));
  setText('free-cash-bills-count', summary.count > 0
    ? (summary.overdueCount > 0
      ? `${summary.count} tagihan belum dibayar (${summary.overdueCount} lewat jatuh tempo)`
      : `${summary.count} tagihan belum dibayar bulan ini`)
    : 'Tidak ada tagihan jatuh tempo bulan ini');

  const availEl = document.getElementById('free-cash-available');
  if (availEl) {
    availEl.textContent = fmtFreeCash(freeCash);
    availEl.className = `text-base sm:text-lg font-black mt-0.5 ${freeCash < 0 ? 'text-rose-600' : 'text-emerald-700'}`;
  }

  const noteEl = document.getElementById('free-cash-status-note');
  if (noteEl) {
    if (freeCash < 0) {
      noteEl.textContent = 'Saldo likuid belum mencukupi seluruh kewajiban tagihan bulan ini';
      noteEl.className = 'text-[10px] text-rose-600 font-semibold';
    } else if (summary.totalDue === 0) {
      noteEl.textContent = 'Seluruh saldo likuid siap dipakai tanpa tanggungan tagihan';
      noteEl.className = 'text-[10px] text-emerald-700/80';
    } else {
      noteEl.textContent = 'Aman menutupi seluruh kewajiban bulan ini';
      noteEl.className = 'text-[10px] text-emerald-700/80';
    }
  }

  const chipsEl = document.getElementById('free-cash-upcoming-chips');
  if (chipsEl) {
    if (summary.items.length === 0) {
      chipsEl.innerHTML = '';
    } else {
      chipsEl.innerHTML = summary.items.slice(0, 5).map(it => {
        const dayNum = parseInt(it.dueDateStr.split('-')[2]) || 1;
        const badgeTone = it.diffDays <= 0
          ? 'bg-rose-50 text-rose-800 border-rose-200'
          : (it.diffDays <= 3 ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-slate-50 text-slate-700 border-slate-200');
        return `
          <button type="button" onclick="payRecurringBillQuick('${it.id}')" class="px-2 py-1 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 hover:opacity-80 transition ${badgeTone}">
            <span>Tgl ${dayNum}: ${escapeHtml(it.name)}</span>
            <span class="opacity-80">(${fmtBills(it.amount)})</span>
          </button>
        `;
      }).join('') + (summary.items.length > 5 ? `<span class="text-[10px] text-slate-400 self-center font-semibold">+${summary.items.length - 5} tagihan lainnya</span>` : '');
    }
  }
}

function renderDashboardSparklines(selectedMonthVal) {
  const parts = String(selectedMonthVal || `${curYear}-${curMonth}`).split('-').map(Number);
  const endY = parts[0] || curYear;
  const endM = (parts[1] || parseInt(curMonth)) - 1;

  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(endY, endM - i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }

  const incSeries = months.map(() => 0);
  const expSeries = months.map(() => 0);
  const monthIdxMap = {};
  months.forEach((m, idx) => monthIdxMap[m] = idx);

  const useCycle = typeof isCustomPaydayCycleActive === 'function'
    ? isCustomPaydayCycleActive()
    : (typeof getCustomPaydayDate === 'function' && getCustomPaydayDate() > 1);
  (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global') : transactions).forEach(tx => {
    if (!tx.date || tx.date.length < 7) return;
    const ym = (useCycle && typeof getReportingPeriodForDate === 'function')
      ? getReportingPeriodForDate(tx.date)
      : tx.date.slice(0, 7);
    const idx = monthIdxMap[ym];
    if (idx === undefined) return;
    const amt = parseFloat(tx.amount) || 0;
    if (tx.type === 'income') incSeries[idx] += amt;
    else if (tx.type === 'expense') expSeries[idx] += amt;
    else if (tx.type === 'transfer') expSeries[idx] += (parseFloat(tx.adminFee) || 0);
  });
  const savSeries = months.map((_, idx) => incSeries[idx] - expSeries[idx]);

  const maskInc = typeof isMaskActive === 'function' ? isMaskActive(dashPrivacy.income) : dashPrivacy.income;
  const maskExp = typeof isMaskActive === 'function' ? isMaskActive(dashPrivacy.expense) : dashPrivacy.expense;
  const maskSav = typeof isMaskActive === 'function' ? isMaskActive(dashPrivacy.savings) : dashPrivacy.savings;

  const setSpark = (id, vals, color, isMasked) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (isMasked) {
      el.innerHTML = `<div class="h-full flex items-center text-[10px] text-slate-300 font-medium tracking-wider">••••••</div>`;
    } else if (typeof buildSparklineSvg === 'function') {
      el.innerHTML = buildSparklineSvg(vals, color);
    }
  };

  setSpark('spark-dash-income', incSeries, '#10b981', maskInc);
  setSpark('spark-dash-expense', expSeries, '#f43f5e', maskExp);
  setSpark('spark-dash-savings', savSeries, '#3b82f6', maskSav);
}

// ==================== DASHBOARD VIEW ====================
function renderDashboard() {
  if (typeof applyDashboardLayout === 'function') applyDashboardLayout();

  const selectedMonthVal = document.getElementById('dash-month-selector')?.value || dashboardSelectedMonth;
  dashboardSelectedMonth = selectedMonthVal;

  let selY = curYear, selM = parseInt(curMonth);
  if (selectedMonthVal && selectedMonthVal.includes('-')) {
    const parts = selectedMonthVal.split('-').map(Number);
    if (!isNaN(parts[0])) selY = parts[0];
    if (!isNaN(parts[1])) selM = parts[1];
  }
  const periodRange = typeof getReportingPeriodRange === 'function'
    ? getReportingPeriodRange(selectedMonthVal)
    : {
        monthKey: selectedMonthVal,
        year: selY,
        month: selM,
        paydayDay: 1,
        isCustomCycle: false,
        startDate: `${selectedMonthVal}-01`,
        endDate: `${selectedMonthVal}-${String(new Date(selY, selM, 0).getDate()).padStart(2, '0')}`,
        daysInPeriod: new Date(selY, selM, 0).getDate(),
        label: `${monthNamesID[Math.max(0, Math.min(11, selM - 1))]} ${selY}`,
        shortRangeLabel: ''
      };
  const prevDateObj = new Date(selY, selM - 2, 1);
  const prevMonthVal = `${prevDateObj.getFullYear()}-${String(prevDateObj.getMonth() + 1).padStart(2, '0')}`;
  const prevRange = typeof getReportingPeriodRange === 'function'
    ? getReportingPeriodRange(prevMonthVal)
    : { startDate: `${prevMonthVal}-01`, endDate: `${prevMonthVal}-31` };

  const compactLabel = periodRange.isCustomCycle
    ? `${periodRange.label} (${periodRange.shortRangeLabel})`
    : periodRange.label;
  setText('dash-month-lbl1', periodRange.isCustomCycle ? periodRange.shortRangeLabel : periodRange.label);
  setText('dash-month-lbl2', periodRange.isCustomCycle ? periodRange.shortRangeLabel : periodRange.label);
  setText('dash-pie-month-title', compactLabel);

  const dashCycleBadge = document.getElementById('dash-cycle-range-badge');
  if (dashCycleBadge) {
    if (periodRange.isCustomCycle) {
      dashCycleBadge.textContent = `Siklus ${periodRange.paydayLabel || ('Tgl ' + periodRange.paydayDay)}: ${periodRange.shortRangeLabel}`;
      dashCycleBadge.classList.remove('hidden');
    } else {
      dashCycleBadge.classList.add('hidden');
      dashCycleBadge.textContent = '';
    }
  }

  let totalNetWorth = 0;
  const accountBalances = {};
  accounts.forEach(a => accountBalances[a.id] = parseFloat(a.initialBalance || 0));

  let monthlyIncome = 0;
  let monthlyExpense = 0;
  const categorySpendMap = {};
  const prevCategorySpendMap = {};

  (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global') : transactions).forEach(tx => {
    const amt = parseFloat(tx.amount) || 0;
    const txDate = tx.date ? String(tx.date).slice(0, 10) : '';
    const inSelectedPeriod = txDate >= periodRange.startDate && txDate <= periodRange.endDate;
    const inPrevPeriod = txDate >= prevRange.startDate && txDate <= prevRange.endDate;

    if (tx.type === 'income') {
      if (accountBalances[tx.accountId] !== undefined) accountBalances[tx.accountId] += amt;
    } else if (tx.type === 'expense') {
      if (accountBalances[tx.accountId] !== undefined) accountBalances[tx.accountId] -= amt;
    } else if (tx.type === 'transfer') {
      const fee = parseFloat(tx.adminFee) || 0;
      if (accountBalances[tx.accountId] !== undefined) accountBalances[tx.accountId] -= (amt + fee);
      if (accountBalances[tx.toAccountId] !== undefined) accountBalances[tx.toAccountId] += amt;
      if (inSelectedPeriod && fee > 0) {
        monthlyExpense += fee;
      }
    }

    if (inSelectedPeriod) {
      if (tx.type === 'income') {
        monthlyIncome += amt;
      } else if (tx.type === 'expense') {
        monthlyExpense += amt;
        const entries = typeof getTxCategoryEntries === 'function' ? getTxCategoryEntries(tx) : [{ categoryId: tx.categoryId, amount: amt }];
        entries.forEach(en => {
          if (en.categoryId) {
            categorySpendMap[en.categoryId] = (categorySpendMap[en.categoryId] || 0) + (parseFloat(en.amount) || 0);
          }
        });
      }
    } else if (inPrevPeriod && tx.type === 'expense') {
      const entries = typeof getTxCategoryEntries === 'function' ? getTxCategoryEntries(tx) : [{ categoryId: tx.categoryId, amount: amt }];
      entries.forEach(en => {
        if (en.categoryId) {
          prevCategorySpendMap[en.categoryId] = (prevCategorySpendMap[en.categoryId] || 0) + (parseFloat(en.amount) || 0);
        }
      });
    }
  });

  const totalLiquidNetWorth = Object.values(accountBalances).reduce((a, b) => a + b, 0);
  const totalInvestmentValue = typeof getTotalInvestmentAssetsValue === 'function' ? getTotalInvestmentAssetsValue() : 0;
  totalNetWorth = totalLiquidNetWorth + totalInvestmentValue;

  const maskNw = typeof isMaskActive === 'function' ? isMaskActive(isNetWorthHidden) : isNetWorthHidden;
  const maskInc = typeof isMaskActive === 'function' ? isMaskActive(dashPrivacy.income) : dashPrivacy.income;
  const maskExp = typeof isMaskActive === 'function' ? isMaskActive(dashPrivacy.expense) : dashPrivacy.expense;
  const maskSav = typeof isMaskActive === 'function' ? isMaskActive(dashPrivacy.savings) : dashPrivacy.savings;

  setText('metric-total-balance', maskNw ? 'Rp ••••••' : formatCurrency(totalNetWorth));
  setText(
    'metric-networth-breakdown',
    maskNw
      ? 'Likuid: Rp •••••• • Investasi: Rp ••••••'
      : `Likuid: ${formatCurrency(totalLiquidNetWorth)} • Investasi: ${formatCurrency(totalInvestmentValue)}`
  );
  setText('metric-monthly-income', maskInc ? 'Rp ••••••' : `+${formatCurrency(monthlyIncome)}`);
  setText('metric-monthly-expense', maskExp ? 'Rp ••••••' : `-${formatCurrency(monthlyExpense)}`);
  setText('metric-monthly-savings', maskSav ? 'Rp ••••••' : formatCurrency(monthlyIncome - monthlyExpense));

  const iconInc = document.getElementById('icon-privacy-income');
  const iconExp = document.getElementById('icon-privacy-expense');
  const iconSav = document.getElementById('icon-privacy-savings');
  if (iconInc) iconInc.setAttribute('data-lucide', maskInc ? 'eye-off' : 'eye');
  if (iconExp) iconExp.setAttribute('data-lucide', maskExp ? 'eye-off' : 'eye');
  if (iconSav) iconSav.setAttribute('data-lucide', maskSav ? 'eye-off' : 'eye');

  // Sparkline 6 bulan terakhir (A9)
  renderDashboardSparklines(selectedMonthVal);

  // Saldo bebas pakai & kewajiban tagihan bulan berjalan (B2)
  renderDashboardFreeCashWidget(totalLiquidNetWorth);

  const accContainer = document.getElementById('dashboard-accounts-list');
  if (accContainer) {
    // Rekening yang diarsipkan tidak ditampilkan di daftar aktif dashboard (B7)
    const visibleAccounts = accounts.filter(a => !a.isArchived && (a.showOnDashboard ?? true));

    if (visibleAccounts.length === 0) {
      accContainer.innerHTML = `<div class="py-6 text-center text-xs text-slate-400">Tidak ada sumber dana aktif yang dipilih untuk tampil di dashboard. Aktifkan melalui menu Pengaturan.</div>`;
    } else {
      accContainer.innerHTML = visibleAccounts.map(a => {
        const isHidden = a.isHidden ?? true;
        const balanceDisplay = typeof formatMoneyDisplay === 'function'
          ? formatMoneyDisplay(accountBalances[a.id] || 0, isHidden)
          : (isHidden ? 'Rp ••••••' : formatCurrency(accountBalances[a.id] || 0));
        return `
          <div class="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-100">
            <div class="min-w-0">
              <div class="text-sm font-semibold text-slate-800 truncate">${escapeHtml(a.name)}</div>
              <div class="text-xs text-slate-400">${escapeHtml(a.type)}</div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <div class="text-sm font-bold ${(accountBalances[a.id] || 0) >= 0 ? 'text-slate-800' : 'text-rose-600'}">
                ${balanceDisplay}
              </div>
              <button type="button" onclick="openReconcileModal('${a.id}')" data-tooltip="Rekonsiliasi saldo" aria-label="Rekonsiliasi saldo" class="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 transition shrink-0">
                <i data-lucide="scale" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  // ==================== KALKULASI BATAS BELANJA HARIAN ====================
  const todayStr = getLocalDateStr();
  const isViewingCurrentPeriod = (todayStr >= periodRange.startDate && todayStr <= periodRange.endDate);

  let remainingDays = 1;
  if (isViewingCurrentPeriod) {
    const endObj = parseLocalDate(periodRange.endDate);
    const todayObj = parseLocalDate(todayStr);
    remainingDays = Math.max(1, Math.round((endObj.getTime() - todayObj.getTime()) / 86400000) + 1);
  } else {
    remainingDays = periodRange.daysInPeriod;
  }

  const monthBudgets = budgets[selectedMonthVal] || {};
  const totalBudgetLimit = Object.entries(monthBudgets).reduce((sum, [catId, val]) => {
    const isValidExpenseCat = typeof categories !== 'undefined' && Array.isArray(categories)
      ? categories.some(c => c.id === catId && c.type === 'expense')
      : true;
    return isValidExpenseCat ? sum + (parseFloat(val) || 0) : sum;
  }, 0);

  let availableFundsForDaily = 0;
  let basisLabel = '';
  if (totalBudgetLimit > 0) {
    availableFundsForDaily = Math.max(0, totalBudgetLimit - monthlyExpense);
    basisLabel = 'Sisa Anggaran';
  } else {
    availableFundsForDaily = Math.max(0, monthlyIncome - monthlyExpense);
    basisLabel = 'Sisa Kas Bulanan';
  }

  const safeDailyAmount = Math.floor(availableFundsForDaily / remainingDays);
  const isGlobalHidden = typeof isGlobalPrivacyActive === 'function' ? isGlobalPrivacyActive() : false;
  setText('daily-spend-amount', isGlobalHidden ? 'Rp •••••• / hari' : formatCurrency(safeDailyAmount) + ' / hari');
  setText(
    'daily-spend-detail',
    isGlobalHidden
      ? `${basisLabel}: Rp •••••• • Sisa: ${remainingDays} Hari`
      : `${basisLabel}: ${formatCurrency(availableFundsForDaily)} • Sisa: ${remainingDays} Hari`
  );

  const dailyBadge = document.getElementById('daily-spend-badge');
  if (dailyBadge) {
    if (safeDailyAmount <= 0) {
      dailyBadge.textContent = 'Anggaran Habis';
      dailyBadge.className = 'px-2.5 py-1 rounded-full text-xs font-bold bg-rose-500/80 text-white border border-rose-300';
    } else if (safeDailyAmount < 50000) {
      dailyBadge.textContent = 'Perlu Berhemat';
      dailyBadge.className = 'px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/80 text-white border border-amber-300';
    } else {
      dailyBadge.textContent = 'Aman & Terkendali';
      dailyBadge.className = 'px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/80 text-white border border-emerald-300';
    }
  }

  // Update tombol mode grafik Donut vs Perbandingan Bulan Lalu (A9)
  const pieMode = (typeof uiPrefs !== 'undefined' && uiPrefs.dashboardPieMode === 'compare_bar') ? 'compare_bar' : 'donut';
  const btnDonut = document.getElementById('btn-dash-chart-donut');
  const btnCompare = document.getElementById('btn-dash-chart-compare');
  if (btnDonut) {
    btnDonut.className = pieMode === 'donut'
      ? 'px-2.5 py-1 text-[11px] font-bold rounded bg-emerald-600 text-white transition'
      : 'px-2.5 py-1 text-[11px] font-bold rounded text-slate-600 hover:text-slate-900 transition';
  }
  if (btnCompare) {
    btnCompare.className = pieMode === 'compare_bar'
      ? 'px-2.5 py-1 text-[11px] font-bold rounded bg-emerald-600 text-white transition'
      : 'px-2.5 py-1 text-[11px] font-bold rounded text-slate-600 hover:text-slate-900 transition';
  }
  setText('dash-pie-heading', pieMode === 'compare_bar' ? 'Banding Pengeluaran vs Bulan Lalu' : 'Proporsi Pengeluaran');

  // Render widget pendukung dashboard
  renderRecurringBillsWidget();
  if (typeof renderTxTemplatesWidgets === 'function') renderTxTemplatesWidgets();
  if (typeof renderSavingsGoalsWidgets === 'function') renderSavingsGoalsWidgets();
  if (typeof renderInvestmentAssetsWidgets === 'function') renderInvestmentAssetsWidgets();

  renderDashboardPie(categorySpendMap, prevCategorySpendMap, selectedMonthVal, prevMonthVal);
  lucide.createIcons();
}

function renderDashboardPie(spendMap, prevSpendMap = {}, selectedMonthVal = dashboardSelectedMonth, prevMonthVal = '') {
  const canvas = document.getElementById('categoryPieChart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const chartColors = typeof getChartThemeColors === 'function'
    ? getChartThemeColors()
    : { text: '#64748b', grid: '#e2e8f0', emptySlice: '#e2e8f0', accent: '#10b981' };
  const isMasked = typeof isMaskActive === 'function' ? isMaskActive(dashPrivacy.expense) : false;
  const mode = (typeof uiPrefs !== 'undefined' && uiPrefs.dashboardPieMode === 'compare_bar') ? 'compare_bar' : 'donut';

  if (pieChartInstance) pieChartInstance.destroy();

  if (mode === 'compare_bar') {
    const allCatIds = new Set([...Object.keys(spendMap || {}), ...Object.keys(prevSpendMap || {})]);
    const rows = [...allCatIds]
      .map(catId => {
        const cat = categories.find(c => c.id === catId);
        return {
          catId,
          name: cat ? cat.name : 'Lainnya',
          cur: spendMap[catId] || 0,
          prev: prevSpendMap[catId] || 0
        };
      })
      .filter(r => r.cur > 0 || r.prev > 0)
      .sort((a, b) => b.cur - a.cur || b.prev - a.prev)
      .slice(0, 6);

    const curParts = String(selectedMonthVal || '').split('-').map(Number);
    const prevParts = String(prevMonthVal || '').split('-').map(Number);
    const curShort = curParts[1] ? `${monthShortID[curParts[1] - 1]} ${curParts[0]}` : 'Bulan Ini';
    const prevShort = prevParts[1] ? `${monthShortID[prevParts[1] - 1]} ${prevParts[0]}` : 'Bulan Lalu';

    if (rows.length === 0) {
      pieChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
          labels: ['Belum Ada Pengeluaran'],
          datasets: [{ label: curShort, data: [0], backgroundColor: [chartColors.emptySlice] }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } }
        }
      });
      return;
    }

    pieChartInstance = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: rows.map(r => r.name),
        datasets: [
          {
            label: prevShort,
            data: rows.map(r => r.prev),
            backgroundColor: '#94a3b8',
            borderRadius: 5
          },
          {
            label: curShort,
            data: rows.map(r => r.cur),
            backgroundColor: chartColors.accent || '#10b981',
            borderRadius: 5
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        onClick: (evt, elements) => {
          if (elements && elements.length > 0) {
            const elem = elements[0];
            const row = rows[elem.index];
            if (!row) return;
            const targetMonth = elem.datasetIndex === 0 ? prevMonthVal : selectedMonthVal;
            showChartDrillDownModal({
              month: targetMonth || selectedMonthVal,
              category: row.name,
              type: 'expense',
              useReportingCycle: typeof isCustomPaydayCycleActive === 'function'
                ? isCustomPaydayCycleActive()
                : (typeof getCustomPaydayDate === 'function' && getCustomPaydayDate() > 1)
            });
          }
        },
        onHover: (event, chartElement) => {
          event.native.target.style.cursor = chartElement.length ? 'pointer' : 'default';
        },
        plugins: {
          legend: {
            position: 'bottom',
            labels: { color: chartColors.text, boxWidth: 10, padding: 8, font: { size: 10 } }
          },
          tooltip: {
            callbacks: {
              label: (item) => isMasked
                ? ` ${item.dataset.label}: Rp ••••••`
                : ` ${item.dataset.label}: ${formatCurrency(item.raw)} (Klik rincian)`
            }
          }
        },
        scales: {
          x: {
            ticks: { color: chartColors.text, font: { size: 10 } },
            grid: { display: false }
          },
          y: {
            beginAtZero: true,
            ticks: {
              color: chartColors.text,
              callback: (val) => isMasked ? '•••' : ('Rp ' + Number(val).toLocaleString('id-ID'))
            },
            grid: { color: chartColors.grid }
          }
        }
      }
    });
    return;
  }

  const labels = [];
  const data = [];
  const palette = ['#10b981', '#f43f5e', '#6366f1', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#64748b', '#14b8a6'];

  Object.keys(spendMap).forEach(catId => {
    const cat = categories.find(c => c.id === catId);
    if (cat && spendMap[catId] > 0) {
      labels.push(cat.name);
      data.push(spendMap[catId]);
    }
  });

  if (data.length === 0) {
    pieChartInstance = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: ['Belum Ada Pengeluaran'],
        datasets: [{ data: [1], backgroundColor: [chartColors.emptySlice] }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom',
            labels: { color: chartColors.text, boxWidth: 10, padding: 8, font: { size: 10 } }
          }
        }
      }
    });
    return;
  }

  pieChartInstance = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{ data, backgroundColor: palette.slice(0, labels.length) }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      onClick: (evt, elements) => {
        if (elements && elements.length > 0) {
          const idx = elements[0].index;
          const catName = labels[idx];
          if (catName && catName !== 'Belum Ada Pengeluaran') {
            showChartDrillDownModal({
              month: dashboardSelectedMonth,
              category: catName,
              type: 'expense',
              useReportingCycle: typeof isCustomPaydayCycleActive === 'function'
                ? isCustomPaydayCycleActive()
                : (typeof getCustomPaydayDate === 'function' && getCustomPaydayDate() > 1)
            });
          }
        }
      },
      onHover: (event, chartElement) => {
        event.native.target.style.cursor = chartElement.length ? 'pointer' : 'default';
      },
      plugins: {
        legend: {
          position: 'bottom',
          labels: { color: chartColors.text, boxWidth: 10, padding: 8, font: { size: 10 } }
        },
        tooltip: {
          callbacks: {
            label: (item) => isMasked
              ? ` ${item.label}: Rp ••••••`
              : ` ${item.label}: ${formatCurrency(item.raw)} (Klik untuk rincian)`
          }
        }
      }
    }
  });
}

function renderDashboardYearlyChart() {
  const yearInput = document.getElementById('dash-year-selector');
  const year = parseInt(yearInput?.value || dashboardSelectedYear) || curYear;
  dashboardSelectedYear = year;
  const canvas = document.getElementById('dashYearlyChart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const chartColors = typeof getChartThemeColors === 'function'
    ? getChartThemeColors()
    : { text: '#64748b', grid: '#e2e8f0' };
  const isMasked = typeof isMaskActive === 'function'
    ? isMaskActive(dashPrivacy.income || dashPrivacy.expense)
    : false;

  const useCycle = typeof isCustomPaydayCycleActive === 'function'
    ? isCustomPaydayCycleActive()
    : (typeof getCustomPaydayDate === 'function' && getCustomPaydayDate() > 1);
  const elapsed = (useCycle && typeof getElapsedReportingPeriodsCount === 'function')
    ? getElapsedReportingPeriodsCount(year)
    : getElapsedMonthsCount(year);
  const monthlyIncome = new Array(12).fill(0);
  const monthlyExpense = new Array(12).fill(0);

  (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global') : transactions).forEach(tx => {
    if (!tx.date) return;
    if (useCycle && typeof getReportingPeriodForDate === 'function') {
      const pKey = getReportingPeriodForDate(tx.date);
      const pParts = pKey.split('-').map(Number);
      if (pParts[0] === year) {
        const m = pParts[1] - 1;
        if (m >= 0 && m < 12) {
          if (tx.type === 'income') monthlyIncome[m] += parseFloat(tx.amount) || 0;
          else if (tx.type === 'expense') monthlyExpense[m] += parseFloat(tx.amount) || 0;
          else if (tx.type === 'transfer') monthlyExpense[m] += (parseFloat(tx.adminFee) || 0);
        }
      }
    } else {
      const dateParts = String(tx.date).split('-').map(Number);
      if (dateParts[0] === year) {
        const m = (dateParts[1] || 0) - 1;
        if (m >= 0 && m < 12) {
          if (tx.type === 'income') monthlyIncome[m] += parseFloat(tx.amount) || 0;
          else if (tx.type === 'expense') monthlyExpense[m] += parseFloat(tx.amount) || 0;
          else if (tx.type === 'transfer') monthlyExpense[m] += (parseFloat(tx.adminFee) || 0);
        }
      }
    }
  });

  // Nilai bulan berikutnya diset null agar bar tidak muncul
  for (let m = 0; m < 12; m++) {
    if (m + 1 > elapsed) {
      monthlyIncome[m] = null;
      monthlyExpense[m] = null;
    }
  }

  if (dashYearlyChartInstance) dashYearlyChartInstance.destroy();

  dashYearlyChartInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: monthShortID,
      datasets: [
        {
          label: 'Pemasukan (Inflow)',
          data: monthlyIncome,
          backgroundColor: '#10b981',
          borderRadius: 6
        },
        {
          label: 'Pengeluaran (Outflow)',
          data: monthlyExpense,
          backgroundColor: '#f43f5e',
          borderRadius: 6
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      onClick: (evt, elements) => {
        if (elements && elements.length > 0) {
          const elem = elements[0];
          const monthIdx = elem.index;
          const datasetIdx = elem.datasetIndex;

          const clickedVal = (datasetIdx === 0 ? monthlyIncome : monthlyExpense)[monthIdx];
          if (clickedVal === null || clickedVal === undefined) return;

          const targetMonthStr = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
          const targetType = (datasetIdx === 0) ? 'income' : 'expense';

          showChartDrillDownModal({
            month: targetMonthStr,
            type: targetType,
            category: 'ALL',
            useReportingCycle: useCycle
          });
        }
      },
      onHover: (event, chartElement) => {
        event.native.target.style.cursor = chartElement.length ? 'pointer' : 'default';
      },
      plugins: {
        legend: {
          position: 'bottom',
          onClick: handleFocusTrendLegendClick,
          onHover: handleFocusTrendLegendHover,
          onLeave: handleFocusTrendLegendLeave,
          labels: { color: chartColors.text, boxWidth: 10, padding: 8, font: { size: 10 } }
        },
        tooltip: {
          callbacks: {
            label: (item) => isMasked
              ? ` ${item.dataset.label}: Rp ••••••`
              : ` ${item.dataset.label}: ${formatCurrency(item.raw)} (Klik untuk rincian)`
          }
        }
      },
      scales: {
        x: {
          ticks: { color: chartColors.text },
          grid: { display: false }
        },
        y: {
          beginAtZero: true,
          ticks: {
            color: chartColors.text,
            callback: (val) => isMasked ? '•••' : ('Rp ' + Number(val).toLocaleString('id-ID'))
          },
          grid: { color: chartColors.grid }
        }
      }
    }
  });
}

