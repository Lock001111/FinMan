// ==================== Trends & Multi-Period Comparison Charts ====================

const TREND_SCOPE_ACTIVE_CLS = 'px-2.5 py-1 text-xs font-bold rounded-md bg-white text-slate-800 shadow-sm whitespace-nowrap shrink-0';
const TREND_SCOPE_IDLE_CLS = 'px-2.5 py-1 text-xs font-bold rounded-md text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0';
const TREND_MAIN_SCOPE_ACTIVE_CLS = 'px-2.5 py-1.5 text-xs font-bold rounded-md bg-white text-slate-800 shadow-sm whitespace-nowrap shrink-0';
const TREND_MAIN_SCOPE_IDLE_CLS = 'px-2.5 py-1.5 text-xs font-bold rounded-md text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0';

function getSafeChartThemeColors() {
  return typeof getChartThemeColors === 'function'
    ? getChartThemeColors()
    : { textColor: '#475569', mutedTextColor: '#64748b', gridColor: 'rgba(148,163,184,0.2)', totalLineColor: '#0f172a' };
}

function getSafePaydaySpec() {
  return typeof getCustomPaydaySpec === 'function' ? getCustomPaydaySpec() : { isCustom: false };
}

function txMatchesPeriod(txDate, periodKey, paydaySpec) {
  if (!txDate || !periodKey) return false;
  if (typeof isDateInReportingPeriod === 'function') {
    return isDateInReportingPeriod(txDate, periodKey, paydaySpec);
  }
  return String(txDate).startsWith(String(periodKey));
}

function getMonthPeriodMeta(monthKey, paydaySpec) {
  if (typeof getReportingPeriodRange === 'function') {
    return getReportingPeriodRange(monthKey, paydaySpec);
  }
  const parts = String(monthKey).split('-').map(Number);
  const y = parts[0] || curYear;
  const m = parts[1] || 1;
  const lastDay = new Date(y, m, 0).getDate();
  return {
    monthKey,
    year: y,
    month: m,
    startDate: `${monthKey}-01`,
    endDate: `${monthKey}-${String(lastDay).padStart(2, '0')}`,
    daysInPeriod: lastDay,
    isCustomCycle: false,
    shortRangeLabel: `1–${lastDay} ${monthShortID[m - 1]} ${y}`
  };
}

function getYearPeriodMeta(yearVal, paydaySpec) {
  if (typeof getReportingYearRange === 'function') {
    return getReportingYearRange(yearVal, paydaySpec);
  }
  const y = parseInt(yearVal, 10) || curYear;
  return {
    year: y,
    yearKey: String(y),
    startDate: `${y}-01-01`,
    endDate: `${y}-12-31`,
    isCustomCycle: false,
    shortRangeLabel: `1 Jan – 31 Des ${y}`
  };
}

function getTrendLinearSlope(values) {
  const n = values.length;
  if (n < 2) return 0;
  let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
  for (let i = 0; i < n; i++) {
    const x = i;
    const y = values[i];
    sumX += x;
    sumY += y;
    sumXY += x * y;
    sumXX += x * x;
  }
  const denom = (n * sumXX) - (sumX * sumX);
  return denom === 0 ? 0 : ((n * sumXY) - (sumX * sumY)) / denom;
}

// ==================== AKORDEON TREN ====================
function toggleTrendAccordion(section) {
  trendAccordionState[section] = !trendAccordionState[section];
  const bodyEl = document.getElementById(`trend-${section}-body`);
  const iconEl = document.getElementById(`icon-chevron-trend-${section}`);

  if (bodyEl) {
    if (trendAccordionState[section]) {
      bodyEl.classList.remove('hidden');
      if (iconEl) iconEl.setAttribute('data-lucide', 'chevron-up');
    } else {
      bodyEl.classList.add('hidden');
      if (iconEl) iconEl.setAttribute('data-lucide', 'chevron-down');
    }
  }

  if (trendAccordionState[section]) {
    if (section === 'source') renderSourceTrendChart();
    else if (section === 'cashflow') renderCashflowTrendChart();
    else if (section === 'category') renderTrendsChart();
    else if (section === 'class') renderClassTrendChart();
    else if (section === 'customParam') {
      if (typeof populateCustomParamTrendOptions === 'function') populateCustomParamTrendOptions();
      renderCustomParamTrendChart();
    }
  }
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

// ==================== 1. TREN SALDO SUMBER DANA (TAHUNAN & ROLLING 12 BULAN) ====================
function setTrendSourceScope(scope) {
  trendSourceScope = scope === 'rolling12' ? 'rolling12' : 'year';
  const btnYear = document.getElementById('btn-trend-source-scope-year');
  const btnRoll = document.getElementById('btn-trend-source-scope-rolling12');
  const yearWrap = document.getElementById('trend-source-year-wrap');

  if (btnYear) btnYear.className = trendSourceScope === 'year' ? TREND_SCOPE_ACTIVE_CLS : TREND_SCOPE_IDLE_CLS;
  if (btnRoll) btnRoll.className = trendSourceScope === 'rolling12' ? TREND_SCOPE_ACTIVE_CLS : TREND_SCOPE_IDLE_CLS;
  if (yearWrap) yearWrap.classList.toggle('hidden', trendSourceScope !== 'year');

  renderSourceTrendChart();
}

function stepSourceTrendYear(delta) {
  const input = document.getElementById('trend-source-year');
  if (input) {
    input.value = (parseInt(input.value || curYear, 10) || curYear) + delta;
    renderSourceTrendChart();
  }
}

function renderSourceTrendChart() {
  if (!trendAccordionState.source) return;
  const canvas = document.getElementById('sourceTrendChart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  const paydaySpec = getSafePaydaySpec();
  const todayStr = getLocalDateStr();
  const sourceId = document.getElementById('trend-source-select')?.value || 'ALL';
  const year = parseInt(document.getElementById('trend-source-year')?.value || curYear, 10) || curYear;
  const palette = ['#10b981', '#6366f1', '#f59e0b', '#ec4899', '#3b82f6', '#14b8a6', '#f43f5e', '#8b5cf6', '#06b6d4', '#64748b'];

  let periods = [];
  if (trendSourceScope === 'rolling12' && typeof getRolling12MonthKeys === 'function') {
    periods = getRolling12MonthKeys(null, paydaySpec).map(item => ({
      key: item.key,
      label: item.label,
      range: item.range,
      isElapsed: item.range.startDate <= todayStr
    }));
  } else {
    for (let m = 1; m <= 12; m++) {
      const mKey = `${year}-${String(m).padStart(2, '0')}`;
      const range = getMonthPeriodMeta(mKey, paydaySpec);
      periods.push({
        key: mKey,
        label: monthShortID[m - 1],
        range,
        isElapsed: range.startDate <= todayStr
      });
    }
  }

  const rangeBadge = document.getElementById('trend-source-range-badge');
  if (rangeBadge) {
    if (trendSourceScope === 'rolling12' && periods.length === 12) {
      rangeBadge.textContent = `${periods[0].label} – ${periods[11].label}`;
      rangeBadge.classList.remove('hidden');
    } else if (paydaySpec.isCustom) {
      const yRange = getYearPeriodMeta(year, paydaySpec);
      rangeBadge.textContent = `Siklus: ${yRange.shortRangeLabel}`;
      rangeBadge.classList.remove('hidden');
    } else {
      rangeBadge.classList.add('hidden');
    }
  }

  const targetAccounts = (sourceId === 'ALL')
    ? accounts
    : accounts.filter(a => a.id === sourceId);

  const effTxs = typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global') : transactions;
  const datasets = [];

  targetAccounts.forEach((acc, idx) => {
    const color = palette[idx % palette.length];

    const dataPoints = periods.map(p => {
      if (!p.isElapsed) return null;
      const cutoffDate = p.range.endDate;
      let bal = parseFloat(acc.initialBalance) || 0;

      effTxs.forEach(tx => {
        if (!tx.date) return;
        const txDate = String(tx.date).slice(0, 10);
        if (txDate <= cutoffDate) {
          const amt = parseFloat(tx.amount) || 0;
          const fee = parseFloat(tx.adminFee) || 0;

          if (tx.accountId === acc.id) {
            if (tx.type === 'income') bal += amt;
            else if (tx.type === 'expense') bal -= amt;
            else if (tx.type === 'transfer') bal -= (amt + fee);
          }
          if (tx.type === 'transfer' && tx.toAccountId === acc.id) {
            bal += amt;
          }
        }
      });

      return bal;
    });

    datasets.push({
      label: acc.name,
      data: dataPoints,
      borderColor: color,
      backgroundColor: color,
      fill: false,
      tension: 0.25,
      pointRadius: 3.5,
      pointHoverRadius: 6
    });
  });

  const chartTheme = getSafeChartThemeColors();
  const hideSrcMoney = isGlobalPrivacyActive();

  if (sourceId === 'ALL' && targetAccounts.length > 1) {
    const totalBalances = periods.map((p, mIdx) => {
      if (!p.isElapsed) return null;
      return datasets.reduce((sum, ds) => sum + (ds.data[mIdx] !== null ? ds.data[mIdx] : 0), 0);
    });

    datasets.push({
      label: 'Total Seluruh Saldo',
      data: totalBalances,
      borderColor: chartTheme.totalLineColor,
      backgroundColor: chartTheme.totalLineColor,
      borderDash: [5, 5],
      borderWidth: 2,
      pointRadius: 2,
      fill: false
    });
  }

  if (sourceTrendChartInstance) sourceTrendChartInstance.destroy();

  sourceTrendChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels: periods.map(p => p.label),
      datasets: datasets.length > 0 ? datasets : [{
        label: 'Tidak ada data rekening',
        data: new Array(periods.length).fill(0),
        borderColor: '#cbd5e1'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'bottom',
          onClick: handleFocusTrendLegendClick,
          onHover: handleFocusTrendLegendHover,
          onLeave: handleFocusTrendLegendLeave,
          labels: { boxWidth: 10, padding: 8, font: { size: 10 }, color: chartTheme.textColor }
        },
        tooltip: {
          callbacks: {
            label: (item) => ` ${item.dataset.label}: ${hideSrcMoney ? 'Rp ••••••' : formatCurrency(item.raw)}`
          }
        }
      },
      scales: {
        x: {
          ticks: { color: chartTheme.textColor },
          grid: { color: chartTheme.gridColor }
        },
        y: {
          ticks: {
            color: chartTheme.textColor,
            callback: (val) => hideSrcMoney ? 'Rp •••' : 'Rp ' + Number(val).toLocaleString('id-ID')
          },
          grid: { color: chartTheme.gridColor }
        }
      }
    }
  });
}

// ==================== 2. TREN ARUS KAS BERSIH & SAVINGS RATE (%) ====================
function setTrendCashflowScope(scope) {
  trendCashflowScope = ['rolling12', 'year', 'yoy'].includes(scope) ? scope : 'rolling12';
  const btnRoll = document.getElementById('btn-trend-cashflow-scope-rolling12');
  const btnYear = document.getElementById('btn-trend-cashflow-scope-year');
  const btnYoy = document.getElementById('btn-trend-cashflow-scope-yoy');
  const yearWrap = document.getElementById('trend-cashflow-year-wrap');

  if (btnRoll) btnRoll.className = trendCashflowScope === 'rolling12' ? TREND_SCOPE_ACTIVE_CLS : TREND_SCOPE_IDLE_CLS;
  if (btnYear) btnYear.className = trendCashflowScope === 'year' ? TREND_SCOPE_ACTIVE_CLS : TREND_SCOPE_IDLE_CLS;
  if (btnYoy) btnYoy.className = trendCashflowScope === 'yoy' ? TREND_SCOPE_ACTIVE_CLS : TREND_SCOPE_IDLE_CLS;
  if (yearWrap) yearWrap.classList.toggle('hidden', trendCashflowScope !== 'year');

  renderCashflowTrendChart();
}

function stepCashflowTrendYear(delta) {
  const input = document.getElementById('trend-cashflow-year');
  if (input) {
    input.value = (parseInt(input.value || curYear, 10) || curYear) + delta;
    renderCashflowTrendChart();
  }
}

function toggleCashflowSavingsRate() {
  const chk = document.getElementById('trend-toggle-savings-rate');
  trendShowSavingsRate = chk ? chk.checked : true;
  renderCashflowTrendChart();
}

function renderCashflowTrendChart() {
  if (!trendAccordionState.cashflow) return;
  const canvas = document.getElementById('cashflowTrendChart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  const paydaySpec = getSafePaydaySpec();
  const todayStr = getLocalDateStr();
  const accFilter = document.getElementById('trend-cashflow-account')?.value || 'ALL';
  const selectedYear = parseInt(document.getElementById('trend-cashflow-year')?.value || curYear, 10) || curYear;
  const showRate = document.getElementById('trend-toggle-savings-rate')?.checked ?? trendShowSavingsRate;
  trendShowSavingsRate = showRate;

  let periods = [];
  if (trendCashflowScope === 'rolling12' && typeof getRolling12MonthKeys === 'function') {
    periods = getRolling12MonthKeys(null, paydaySpec).map(item => ({
      key: item.key,
      label: item.label,
      fullLabel: item.fullLabel,
      periodType: 'month',
      isElapsed: item.range.startDate <= todayStr
    }));
  } else if (trendCashflowScope === 'yoy') {
    const years = typeof getAvailableTransactionYears === 'function'
      ? getAvailableTransactionYears(3, paydaySpec)
      : [curYear - 2, curYear - 1, curYear];
    periods = years.map(y => {
      const yRange = getYearPeriodMeta(y, paydaySpec);
      return {
        key: String(y),
        label: String(y),
        fullLabel: `Tahun ${y}`,
        periodType: 'year',
        isElapsed: yRange.startDate <= todayStr
      };
    });
  } else {
    for (let m = 1; m <= 12; m++) {
      const mKey = `${selectedYear}-${String(m).padStart(2, '0')}`;
      const range = getMonthPeriodMeta(mKey, paydaySpec);
      periods.push({
        key: mKey,
        label: monthShortID[m - 1],
        fullLabel: `${monthShortID[m - 1]} ${selectedYear}`,
        periodType: 'month',
        isElapsed: range.startDate <= todayStr
      });
    }
  }

  const rangeLabelEl = document.getElementById('trend-cashflow-range-label');
  if (rangeLabelEl) {
    if (trendCashflowScope === 'rolling12' && periods.length === 12) {
      rangeLabelEl.textContent = `${periods[0].label} – ${periods[11].label}${paydaySpec.isCustom ? ` (${paydaySpec.shortLabel})` : ''}`;
    } else if (trendCashflowScope === 'yoy' && periods.length > 0) {
      rangeLabelEl.textContent = `Perbandingan ${periods[0].label}–${periods[periods.length - 1].label}`;
    } else {
      const yRange = getYearPeriodMeta(selectedYear, paydaySpec);
      rangeLabelEl.textContent = paydaySpec.isCustom ? `Siklus: ${yRange.shortRangeLabel}` : `Tahun ${selectedYear}`;
    }
  }

  const incomeData = [];
  const expenseData = [];
  const netData = [];
  const rawRateData = [];
  const plottedRateData = [];

  const cashflowEffTxs = typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global') : transactions;

  periods.forEach(p => {
    if (!p.isElapsed) {
      incomeData.push(null);
      expenseData.push(null);
      netData.push(null);
      rawRateData.push(null);
      plottedRateData.push(null);
      return;
    }

    let inc = 0;
    let exp = 0;
    cashflowEffTxs.forEach(tx => {
      if (!tx || !tx.date) return;
      if (accFilter !== 'ALL' && tx.accountId !== accFilter) return;
      if (!txMatchesPeriod(tx.date, p.key, paydaySpec)) return;

      const amt = parseFloat(tx.amount) || 0;
      const fee = parseFloat(tx.adminFee) || 0;
      if (tx.type === 'income') inc += amt;
      else if (tx.type === 'expense') exp += amt;
      else if (tx.type === 'transfer' && fee > 0) exp += fee;
    });

    const net = inc - exp;
    let rawRate = null;
    if (inc > 0) {
      rawRate = (net / inc) * 100;
    } else if (exp > 0) {
      rawRate = -100;
    }
    const plottedRate = rawRate === null ? null : Math.max(-100, Math.min(100, Number(rawRate.toFixed(1))));

    incomeData.push(inc);
    expenseData.push(exp);
    netData.push(net);
    rawRateData.push(rawRate);
    plottedRateData.push(plottedRate);
  });

  // Ringkasan Statistik Arus Kas Bersih
  const hideInc = isMaskActive(dashPrivacy.income);
  const hideExp = isMaskActive(dashPrivacy.expense);
  const hideNet = isMaskActive(dashPrivacy.income || dashPrivacy.expense || dashPrivacy.savings);

  const elapsedEntries = periods
    .map((p, idx) => ({
      period: p,
      idx,
      inc: incomeData[idx],
      exp: expenseData[idx],
      net: netData[idx],
      rate: rawRateData[idx]
    }))
    .filter(e => e.period.isElapsed && e.net !== null);

  const activeEntries = elapsedEntries.filter(e => e.inc > 0 || e.exp > 0);
  const statEntries = activeEntries.length > 0 ? activeEntries : elapsedEntries;

  const formatSignedMoney = (val) => {
    if (hideNet) return 'Rp ••••••';
    const prefix = val > 0 ? '+' : (val < 0 ? '-' : '');
    return `${prefix}${formatCurrency(Math.abs(val))}`;
  };

  if (statEntries.length > 0) {
    let peak = statEntries[0];
    let low = statEntries[0];
    statEntries.forEach(e => {
      if (e.net > peak.net) peak = e;
      if (e.net < low.net) low = e;
    });

    const peakValEl = document.getElementById('cashflow-stat-peak-val');
    if (peakValEl) {
      peakValEl.textContent = formatSignedMoney(peak.net);
      peakValEl.className = `text-sm sm:text-base font-extrabold mt-0.5 tabular-nums ${peak.net >= 0 ? 'text-emerald-700' : 'text-rose-600'}`;
    }
    setText('cashflow-stat-peak-label', `${peak.period.fullLabel}${peak.rate !== null ? ` (${peak.rate.toFixed(1)}% SR)` : ''}`);

    const lowValEl = document.getElementById('cashflow-stat-low-val');
    if (lowValEl) {
      lowValEl.textContent = formatSignedMoney(low.net);
      lowValEl.className = `text-sm sm:text-base font-extrabold mt-0.5 tabular-nums ${low.net >= 0 ? 'text-amber-700' : 'text-rose-600'}`;
    }
    setText('cashflow-stat-low-label', `${low.period.fullLabel}${low.rate !== null ? ` (${low.rate.toFixed(1)}% SR)` : ''}`);

    // Tren Savings Rate & Deteksi Lifestyle Creep
    const slopeEl = document.getElementById('cashflow-stat-slope-val');
    const slopeLblEl = document.getElementById('cashflow-stat-slope-label');
    const rateWindow = statEntries.filter(e => e.rate !== null).slice(-3);
    if (rateWindow.length >= 2) {
      const firstR = rateWindow[0];
      const lastR = rateWindow[rateWindow.length - 1];
      const srDiff = lastR.rate - firstR.rate;
      const incChangedUp = lastR.inc > firstR.inc * 1.03;
      const expChangedUp = lastR.exp > firstR.exp * 1.05;
      const lifestyleCreep = incChangedUp && expChangedUp && srDiff < -2;

      const sign = srDiff > 0 ? '+' : '';
      if (slopeEl) {
        slopeEl.textContent = hideNet ? '••%' : `${sign}${srDiff.toFixed(1)} pp`;
        slopeEl.className = `text-sm sm:text-base font-extrabold mt-0.5 tabular-nums ${
          srDiff >= 1 ? 'text-emerald-700' : (srDiff <= -1 ? 'text-rose-600' : 'text-slate-800')
        }`;
      }
      if (slopeLblEl) {
        if (lifestyleCreep) {
          slopeLblEl.textContent = `Waspada lifestyle creep (${lastR.rate.toFixed(1)}%)`;
        } else if (srDiff >= 1) {
          slopeLblEl.textContent = `Rasio tabungan membaik (${lastR.rate.toFixed(1)}%)`;
        } else if (srDiff <= -1) {
          slopeLblEl.textContent = `Rasio tabungan melemah (${lastR.rate.toFixed(1)}%)`;
        } else {
          slopeLblEl.textContent = `Stabil di kisaran ${lastR.rate.toFixed(1)}%`;
        }
      }
    } else if (rateWindow.length === 1) {
      if (slopeEl) {
        slopeEl.textContent = hideNet ? '••%' : `${rateWindow[0].rate.toFixed(1)}%`;
        slopeEl.className = 'text-sm sm:text-base font-extrabold text-slate-800 mt-0.5 tabular-nums';
      }
      setText('cashflow-stat-slope-label', `Savings Rate ${rateWindow[0].period.fullLabel}`);
    } else {
      if (slopeEl) slopeEl.textContent = '-';
      setText('cashflow-stat-slope-label', 'Belum ada data pemasukan');
    }

    // Estimasi Surplus Akhir Tahun
    const targetEstYear = trendCashflowScope === 'year' ? selectedYear : curYear;
    const estYearElapsed = typeof getElapsedReportingPeriodsCount === 'function'
      ? Math.max(1, getElapsedReportingPeriodsCount(targetEstYear, paydaySpec))
      : Math.max(1, getElapsedMonthsCount(targetEstYear));

    let ytdNet = 0;
    let ytdCountWithData = 0;
    if (trendCashflowScope === 'year') {
      elapsedEntries.forEach(e => { ytdNet += e.net; });
      ytdCountWithData = elapsedEntries.length;
    } else {
      for (let m = 1; m <= 12; m++) {
        const mKey = `${targetEstYear}-${String(m).padStart(2, '0')}`;
        const range = getMonthPeriodMeta(mKey, paydaySpec);
        if (range.startDate > todayStr) continue;
        let mInc = 0, mExp = 0;
        cashflowEffTxs.forEach(tx => {
          if (!tx || !tx.date) return;
          if (accFilter !== 'ALL' && tx.accountId !== accFilter) return;
          if (!txMatchesPeriod(tx.date, mKey, paydaySpec)) return;
          const a = parseFloat(tx.amount) || 0;
          const f = parseFloat(tx.adminFee) || 0;
          if (tx.type === 'income') mInc += a;
          else if (tx.type === 'expense') mExp += a;
          else if (tx.type === 'transfer' && f > 0) mExp += f;
        });
        ytdNet += (mInc - mExp);
        ytdCountWithData++;
      }
    }
    const divisor = Math.max(1, trendCashflowScope === 'year' ? estYearElapsed : (ytdCountWithData || elapsedEntries.length));
    const annualProj = (ytdNet / divisor) * 12;

    const estValEl = document.getElementById('cashflow-stat-est-val');
    if (estValEl) {
      estValEl.textContent = formatSignedMoney(Math.round(annualProj));
      estValEl.className = `text-sm sm:text-base font-extrabold mt-0.5 tabular-nums ${annualProj >= 0 ? 'text-blue-700' : 'text-rose-600'}`;
    }
    setText('cashflow-stat-est-label', `Proyeksi ${targetEstYear} (laju ${divisor} bln)`);
  } else {
    setText('cashflow-stat-peak-val', '-');
    setText('cashflow-stat-peak-label', 'Belum ada transaksi');
    setText('cashflow-stat-low-val', '-');
    setText('cashflow-stat-low-label', 'Belum ada transaksi');
    setText('cashflow-stat-slope-val', '-');
    setText('cashflow-stat-slope-label', 'Butuh minimal 2 periode');
    setText('cashflow-stat-est-val', '-');
    setText('cashflow-stat-est-label', '-');
  }

  const chartTheme = getSafeChartThemeColors();
  const datasets = [
    {
      label: 'Pemasukan',
      type: 'bar',
      data: incomeData,
      backgroundColor: 'rgba(16, 185, 129, 0.82)',
      borderColor: '#10b981',
      borderWidth: 1,
      borderRadius: 5,
      yAxisID: 'y',
      order: 2
    },
    {
      label: 'Pengeluaran',
      type: 'bar',
      data: expenseData,
      backgroundColor: 'rgba(244, 63, 94, 0.82)',
      borderColor: '#f43f5e',
      borderWidth: 1,
      borderRadius: 5,
      yAxisID: 'y',
      order: 2
    },
    {
      label: 'Surplus / Tabungan Bersih',
      type: 'line',
      data: netData,
      borderColor: '#3b82f6',
      backgroundColor: '#3b82f6',
      borderWidth: 2.5,
      tension: 0.25,
      pointRadius: 3.5,
      pointHoverRadius: 6,
      fill: false,
      yAxisID: 'y',
      order: 1
    }
  ];

  if (showRate) {
    datasets.push({
      label: 'Savings Rate (%)',
      type: 'line',
      data: plottedRateData,
      borderColor: '#f59e0b',
      backgroundColor: '#f59e0b',
      borderDash: [4, 3],
      borderWidth: 2.5,
      tension: 0.25,
      pointRadius: 3.5,
      pointHoverRadius: 6,
      spanGaps: true,
      fill: false,
      yAxisID: 'y1',
      order: 0
    });
  }

  if (cashflowTrendChartInstance) cashflowTrendChartInstance.destroy();

  cashflowTrendChartInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: periods.map(p => p.label),
      datasets
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      onClick: (evt, elements) => {
        if (!elements || elements.length === 0) return;
        const firstEl = elements[0];
        const p = periods[firstEl.index];
        if (!p || typeof showChartDrillDownModal !== 'function') return;

        let clickType = 'ALL';
        if (firstEl.datasetIndex === 0) clickType = 'income';
        else if (firstEl.datasetIndex === 1) clickType = 'expense';

        showChartDrillDownModal({
          type: clickType,
          category: 'ALL',
          month: p.periodType === 'month' ? p.key : null,
          year: p.periodType === 'year' ? p.key : null,
          accountId: accFilter,
          useReportingCycle: paydaySpec.isCustom
        });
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
          labels: { boxWidth: 10, padding: 8, font: { size: 10 }, color: chartTheme.textColor }
        },
        tooltip: {
          callbacks: {
            label: (item) => {
              if (item.dataset.yAxisID === 'y1') {
                const rawR = rawRateData[item.dataIndex];
                if (hideNet) return ` ${item.dataset.label}: •••%`;
                return rawR === null ? ` ${item.dataset.label}: -` : ` ${item.dataset.label}: ${rawR.toFixed(1)}%`;
              }
              if (item.datasetIndex === 0) {
                return ` ${item.dataset.label}: ${hideInc ? 'Rp ••••••' : formatCurrency(item.raw)}`;
              }
              if (item.datasetIndex === 1) {
                return ` ${item.dataset.label}: ${hideExp ? 'Rp ••••••' : formatCurrency(item.raw)}`;
              }
              return ` ${item.dataset.label}: ${hideNet ? 'Rp ••••••' : formatCurrency(item.raw)}`;
            }
          }
        }
      },
      scales: {
        x: {
          ticks: { color: chartTheme.textColor },
          grid: { color: chartTheme.gridColor }
        },
        y: {
          position: 'left',
          ticks: {
            color: chartTheme.textColor,
            callback: (val) => (hideInc || hideExp) ? 'Rp •••' : 'Rp ' + Number(val).toLocaleString('id-ID')
          },
          grid: { color: chartTheme.gridColor }
        },
        y1: {
          type: 'linear',
          position: 'right',
          display: Boolean(showRate),
          suggestedMin: 0,
          suggestedMax: 60,
          grid: { drawOnChartArea: false },
          ticks: {
            color: '#d97706',
            callback: (val) => hideNet ? '••%' : `${val}%`
          }
        }
      }
    }
  });
}

// ==================== 3. TREN PENGELUARAN (KATEGORI, SUBKATEGORI & TAG) ====================
function toggleTrendLine(type) {
  if (type === 'avg') {
    trendShowAvg = document.getElementById('trend-toggle-avg')?.checked ?? true;
  } else if (type === 'cumulative') {
    trendShowCumulative = document.getElementById('trend-toggle-cumulative')?.checked ?? false;
  } else {
    const chk = document.getElementById('trend-toggle-budget');
    if (chk && !chk.disabled) {
      trendShowBudget = chk.checked;
    }
  }
  renderTrendsChart();
}

function toggleTrendTop5() {
  trendTop5Only = !trendTop5Only;
  const btn = document.getElementById('btn-trend-top5');
  if (btn) {
    btn.className = trendTop5Only
      ? 'h-9 px-2.5 text-xs font-bold rounded-lg border border-emerald-600 bg-emerald-600 text-white shadow-xs transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0'
      : 'h-9 px-2.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0';
  }
  renderTrendsChart();
}

function updateTrendTagDropdown() {
  const catFilter = document.getElementById('trend-category-filter')?.value || 'ALL';
  const curTagInput = document.getElementById('trend-tag-filter');
  const prevTag = curTagInput ? curTagInput.value : 'ALL';
  const tagMap = new Map();

  (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global') : transactions).forEach(tx => {
    if (!tx || tx.type !== 'expense' || !Array.isArray(tx.tags) || tx.tags.length === 0) return;
    if (catFilter !== 'ALL') {
      const entries = typeof getTxCategoryEntries === 'function' ? getTxCategoryEntries(tx) : [{ categoryId: tx.categoryId }];
      if (!entries.some(en => en.categoryId === catFilter)) return;
    }
    tx.tags.forEach(rawTag => {
      const clean = String(rawTag || '').trim().replace(/^#+/, '');
      if (!clean) return;
      const lower = clean.toLowerCase();
      if (!tagMap.has(lower)) tagMap.set(lower, clean);
    });
  });

  const sortedTags = Array.from(tagMap.values()).sort((a, b) => compareLabelsAsc(a, b));
  const tagOptions = [
    { value: 'ALL', label: 'Semua Tag' },
    ...sortedTags.map(t => ({ value: t, label: '#' + t }))
  ];
  searchableFilterData['trend-tag-filter'] = tagOptions;

  let selectedVal = 'ALL';
  if (prevTag !== 'ALL') {
    const match = sortedTags.find(t => t.toLowerCase() === String(prevTag).toLowerCase());
    if (match) selectedVal = match;
  }
  if (curTagInput) curTagInput.value = selectedVal;

  const optTag = tagOptions.find(o => o.value === selectedVal) || tagOptions[0];
  if (typeof setSearchableFilterDisplay === 'function') {
    setSearchableFilterDisplay('trend-tag-filter', optTag.label);
  } else {
    const labelTag = document.getElementById('label-trend-tag-filter');
    if (labelTag) {
      if (labelTag.tagName === 'INPUT') labelTag.value = optTag.label;
      else labelTag.textContent = optTag.label;
    }
  }
}

function updateExpenseTrendSummaryStrip(slots, nonCumTotals, scope, yearVal, monthVal, accFilter, paydaySpec, todayStr) {
  const hideExp = isMaskActive(dashPrivacy.expense);
  const moneyStr = (v) => hideExp ? 'Rp ••••••' : formatCurrency(Math.round(v));

  const elapsedItems = slots
    .map((slot, idx) => ({ slot, idx, val: nonCumTotals[idx] }))
    .filter(item => item.slot.isElapsed && item.val !== null && item.val !== undefined);

  if (elapsedItems.length === 0) {
    setText('trend-stat-peak-val', '-');
    setText('trend-stat-peak-label', 'Belum ada data periode');
    setText('trend-stat-low-val', '-');
    setText('trend-stat-low-label', 'Belum ada data periode');
    setText('trend-stat-slope-val', '-');
    setText('trend-stat-slope-label', '-');
    setText('trend-stat-est-val', '-');
    setText('trend-stat-est-label', '-');
    return;
  }

  // 1. Puncak Tertinggi
  let peak = elapsedItems[0];
  elapsedItems.forEach(item => {
    if (item.val > peak.val) peak = item;
  });
  setText('trend-stat-peak-title', scope === 'month' ? 'Tanggal Puncak' : (scope === 'yoy' ? 'Tahun Puncak' : 'Bulan Puncak'));
  setText('trend-stat-peak-val', moneyStr(peak.val));
  setText('trend-stat-peak-label', peak.slot.fullLabel || peak.slot.label);

  // 2. Titik Terendah
  const nonZeroElapsed = elapsedItems.filter(i => i.val > 0);
  const zeroCount = elapsedItems.length - nonZeroElapsed.length;
  let low = elapsedItems[0];
  if (scope === 'month') {
    elapsedItems.forEach(item => {
      if (item.val < low.val) low = item;
    });
    setText('trend-stat-low-title', 'Titik Terendah');
    setText('trend-stat-low-val', moneyStr(low.val));
    setText('trend-stat-low-label', zeroCount > 0 ? `${low.slot.label} (${zeroCount} hr Rp 0)` : (low.slot.fullLabel || low.slot.label));
  } else {
    const lowPool = nonZeroElapsed.length > 0 ? nonZeroElapsed : elapsedItems;
    low = lowPool[0];
    lowPool.forEach(item => {
      if (item.val < low.val) low = item;
    });
    setText('trend-stat-low-title', 'Titik Terendah');
    setText('trend-stat-low-val', moneyStr(low.val));
    setText('trend-stat-low-label', zeroCount > 0 && nonZeroElapsed.length > 0
      ? `${low.slot.fullLabel || low.slot.label} (${zeroCount} bln Rp 0)`
      : (low.slot.fullLabel || low.slot.label));
  }

  // 3. Kemiringan Tren (% Naik / Turun)
  const slopeTitleEl = document.getElementById('trend-stat-slope-title');
  const slopeValEl = document.getElementById('trend-stat-slope-val');
  const slopeLblEl = document.getElementById('trend-stat-slope-label');

  if (scope === 'month') {
    if (slopeTitleEl) slopeTitleEl.textContent = 'Laju 7 Hari Terakhir';
    const recentWin = elapsedItems.slice(-7);
    const prevWin = elapsedItems.slice(-14, -7);
    if (recentWin.length > 0 && prevWin.length > 0) {
      const rAvg = recentWin.reduce((s, i) => s + i.val, 0) / recentWin.length;
      const pAvg = prevWin.reduce((s, i) => s + i.val, 0) / prevWin.length;
      if (pAvg > 0) {
        const pct = ((rAvg - pAvg) / pAvg) * 100;
        const sign = pct > 0 ? '+' : '';
        if (slopeValEl) {
          slopeValEl.textContent = `${sign}${pct.toFixed(1)}%`;
          slopeValEl.className = `text-sm sm:text-base font-extrabold mt-0.5 tabular-nums ${
            pct > 3 ? 'text-rose-600' : (pct < -3 ? 'text-emerald-700' : 'text-slate-800')
          }`;
        }
        if (slopeLblEl) slopeLblEl.textContent = `Rata2 ${hideExp ? 'Rp •••' : formatCurrency(Math.round(rAvg))}/hr vs 7 hr lalu`;
      } else {
        if (slopeValEl) {
          slopeValEl.textContent = rAvg > 0 ? 'Naik' : '0%';
          slopeValEl.className = `text-sm sm:text-base font-extrabold mt-0.5 tabular-nums ${rAvg > 0 ? 'text-rose-600' : 'text-slate-800'}`;
        }
        if (slopeLblEl) slopeLblEl.textContent = '7 hari sebelumnya Rp 0';
      }
    } else {
      const slopeVals = elapsedItems.map(i => i.val);
      const meanV = slopeVals.reduce((s, v) => s + v, 0) / Math.max(1, slopeVals.length);
      const slope = getTrendLinearSlope(slopeVals);
      const pct = meanV > 0 ? ((slope * Math.max(1, slopeVals.length - 1)) / meanV) * 100 : 0;
      const sign = pct > 0 ? '+' : '';
      if (slopeValEl) {
        slopeValEl.textContent = elapsedItems.length >= 2 ? `${sign}${pct.toFixed(1)}%` : '-';
        slopeValEl.className = `text-sm sm:text-base font-extrabold mt-0.5 tabular-nums ${
          pct > 3 ? 'text-rose-600' : (pct < -3 ? 'text-emerald-700' : 'text-slate-800')
        }`;
      }
      if (slopeLblEl) slopeLblEl.textContent = `Kemiringan ${elapsedItems.length} hari berjalan`;
    }
  } else if (scope === 'yoy') {
    if (slopeTitleEl) slopeTitleEl.textContent = 'Perubahan YoY Terakhir';
    const activeYears = elapsedItems.filter(i => i.val > 0);
    if (activeYears.length >= 2) {
      const prevY = activeYears[activeYears.length - 2];
      const curY = activeYears[activeYears.length - 1];
      const pct = prevY.val > 0 ? ((curY.val - prevY.val) / prevY.val) * 100 : 0;
      const sign = pct > 0 ? '+' : '';
      if (slopeValEl) {
        slopeValEl.textContent = `${sign}${pct.toFixed(1)}%`;
        slopeValEl.className = `text-sm sm:text-base font-extrabold mt-0.5 tabular-nums ${
          pct > 2 ? 'text-rose-600' : (pct < -2 ? 'text-emerald-700' : 'text-slate-800')
        }`;
      }
      if (slopeLblEl) slopeLblEl.textContent = `${curY.slot.label} vs ${prevY.slot.label}`;
    } else {
      if (slopeValEl) {
        slopeValEl.textContent = '-';
        slopeValEl.className = 'text-sm sm:text-base font-extrabold text-slate-800 mt-0.5 tabular-nums';
      }
      if (slopeLblEl) slopeLblEl.textContent = 'Butuh min. 2 tahun aktif';
    }
  } else {
    if (slopeTitleEl) slopeTitleEl.textContent = 'Tren 3 Bulan Terakhir';
    const trendWindow = (nonZeroElapsed.length >= 3 ? nonZeroElapsed : elapsedItems).slice(-3);
    if (trendWindow.length >= 2) {
      const vals = trendWindow.map(i => i.val);
      const meanV = vals.reduce((s, v) => s + v, 0) / vals.length;
      const slope = getTrendLinearSlope(vals);
      const windowChange = slope * (vals.length - 1);
      const pct = meanV > 0 ? (windowChange / meanV) * 100 : 0;
      const sign = pct > 0 ? '+' : '';
      if (slopeValEl) {
        slopeValEl.textContent = `${sign}${pct.toFixed(1)}%`;
        slopeValEl.className = `text-sm sm:text-base font-extrabold mt-0.5 tabular-nums ${
          pct > 3 ? 'text-rose-600' : (pct < -3 ? 'text-emerald-700' : 'text-slate-800')
        }`;
      }
      if (slopeLblEl) {
        const directionText = pct > 3 ? 'Meningkat' : (pct < -3 ? 'Menurun' : 'Stabil');
        slopeLblEl.textContent = `${directionText} (${trendWindow[0].slot.label} → ${trendWindow[trendWindow.length - 1].slot.label})`;
      }
    } else {
      if (slopeValEl) {
        slopeValEl.textContent = '-';
        slopeValEl.className = 'text-sm sm:text-base font-extrabold text-slate-800 mt-0.5 tabular-nums';
      }
      if (slopeLblEl) slopeLblEl.textContent = 'Butuh minimal 2 bulan data';
    }
  }

  // 4. Estimasi Total Akhir Tahun
  setText('trend-stat-est-title', 'Estimasi Akhir Tahun');
  if (scope === 'month') {
    const spentMonth = elapsedItems.reduce((s, i) => s + i.val, 0);
    const totalDays = Math.max(1, slots.length);
    const elapsedDays = Math.max(1, elapsedItems.length);
    const projMonth = (spentMonth / elapsedDays) * totalDays;
    const annualEst = projMonth * 12;
    setText('trend-stat-est-val', moneyStr(annualEst));
    setText('trend-stat-est-label', `Proyeksi bln ini: ${moneyStr(projMonth)}`);
  } else if (scope === 'yoy') {
    const latest = elapsedItems[elapsedItems.length - 1];
    const latestYNum = parseInt(latest.slot.key, 10) || curYear;
    const yElapsed = typeof getElapsedReportingPeriodsCount === 'function'
      ? Math.max(1, getElapsedReportingPeriodsCount(latestYNum, paydaySpec))
      : Math.max(1, getElapsedMonthsCount(latestYNum));
    const annualEst = (latest.val / yElapsed) * 12;
    setText('trend-stat-est-val', moneyStr(annualEst));
    setText('trend-stat-est-label', `Proyeksi ${latestYNum} (laju ${yElapsed}/12 bln)`);
  } else if (scope === 'rolling12') {
    const activePool = nonZeroElapsed.length > 0 ? nonZeroElapsed : elapsedItems;
    const sumActive = activePool.reduce((s, i) => s + i.val, 0);
    const annualEst = (sumActive / Math.max(1, activePool.length)) * 12;
    setText('trend-stat-est-val', moneyStr(annualEst));
    setText('trend-stat-est-label', `Run-rate rata2 ${activePool.length} bln aktif`);
  } else {
    const sumElapsed = elapsedItems.reduce((s, i) => s + i.val, 0);
    const annualEst = (sumElapsed / Math.max(1, elapsedItems.length)) * 12;
    setText('trend-stat-est-val', moneyStr(annualEst));
    setText('trend-stat-est-label', `Proyeksi ${yearVal} (${elapsedItems.length}/12 bln)`);
  }
}

function renderStandardTrendsChart() {
  const canvas = document.getElementById('trendsChart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const paydaySpec = getSafePaydaySpec();
  const todayStr = getLocalDateStr();

  const catFilter = document.getElementById('trend-category-filter')?.value || 'ALL';
  const subFilter = document.getElementById('trend-subcategory-filter')?.value || 'ALL';
  const tagFilter = document.getElementById('trend-tag-filter')?.value || 'ALL';
  const accFilter = document.getElementById('trend-expense-account-filter')?.value || 'ALL';
  const palette = ['#10b981', '#6366f1', '#f59e0b', '#ec4899', '#3b82f6', '#14b8a6', '#f43f5e', '#8b5cf6', '#64748b', '#06b6d4', '#e11d48', '#84cc16'];

  const yearVal = parseInt(document.getElementById('trend-year-select')?.value || curYear, 10) || curYear;
  const monthVal = document.getElementById('trend-month-input')?.value || dashboardSelectedMonth || `${curYear}-${curMonth}`;

  let timeSlots = [];
  if (trendScope === 'rolling12' && typeof getRolling12MonthKeys === 'function') {
    timeSlots = getRolling12MonthKeys(null, paydaySpec).map(item => ({
      key: item.key,
      label: item.label,
      fullLabel: item.fullLabel,
      periodType: 'month',
      range: item.range,
      isElapsed: item.range.startDate <= todayStr
    }));
  } else if (trendScope === 'month') {
    if (typeof getPeriodDailyDates === 'function') {
      const dailyInfo = getPeriodDailyDates(monthVal, paydaySpec);
      timeSlots = dailyInfo.days.map(d => ({
        key: d.dateStr,
        label: d.label,
        fullLabel: `${d.label} (${monthVal})`,
        periodType: 'date',
        isElapsed: !d.isFuture
      }));
    } else {
      const parts = monthVal.split('-').map(Number);
      const y = parts[0] || curYear;
      const m = parts[1] || parseInt(curMonth, 10);
      const daysInMonth = new Date(y, m, 0).getDate();
      for (let d = 1; d <= daysInMonth; d++) {
        const dStr = `${monthVal}-${String(d).padStart(2, '0')}`;
        timeSlots.push({
          key: dStr,
          label: `Tgl ${d}`,
          fullLabel: `Tgl ${d} ${monthShortID[m - 1]} ${y}`,
          periodType: 'date',
          isElapsed: dStr <= todayStr
        });
      }
    }
  } else if (trendScope === 'yoy') {
    const years = typeof getAvailableTransactionYears === 'function'
      ? getAvailableTransactionYears(3, paydaySpec)
      : [curYear - 2, curYear - 1, curYear];
    timeSlots = years.map(y => {
      const yRange = getYearPeriodMeta(y, paydaySpec);
      return {
        key: String(y),
        label: String(y),
        fullLabel: `Tahun ${y}`,
        periodType: 'year',
        range: yRange,
        isElapsed: yRange.startDate <= todayStr
      };
    });
  } else {
    for (let m = 1; m <= 12; m++) {
      const mKey = `${yearVal}-${String(m).padStart(2, '0')}`;
      const range = getMonthPeriodMeta(mKey, paydaySpec);
      timeSlots.push({
        key: mKey,
        label: monthShortID[m - 1],
        fullLabel: `${monthShortID[m - 1]} ${yearVal}`,
        periodType: 'month',
        range,
        isElapsed: range.startDate <= todayStr
      });
    }
  }

  // Info rentang aktif (khusus Rolling 12M, YoY, atau Siklus Gajian Kustom)
  const rangeLabelEl = document.getElementById('trend-period-range-label');
  if (rangeLabelEl) {
    if (trendScope === 'rolling12' && timeSlots.length === 12) {
      rangeLabelEl.textContent = `Rentang: ${timeSlots[0].label} – ${timeSlots[11].label}`;
      rangeLabelEl.classList.remove('hidden');
    } else if (trendScope === 'yoy' && timeSlots.length > 0) {
      rangeLabelEl.textContent = `Lintas Tahun ${timeSlots[0].label}–${timeSlots[timeSlots.length - 1].label}`;
      rangeLabelEl.classList.remove('hidden');
    } else if (paydaySpec.isCustom && trendScope === 'month') {
      const mMeta = getMonthPeriodMeta(monthVal, paydaySpec);
      rangeLabelEl.textContent = `Siklus: ${mMeta.shortRangeLabel}`;
      rangeLabelEl.classList.remove('hidden');
    } else if (paydaySpec.isCustom && trendScope === 'year') {
      const yMeta = getYearPeriodMeta(yearVal, paydaySpec);
      rangeLabelEl.textContent = `Siklus: ${yMeta.shortRangeLabel}`;
      rangeLabelEl.classList.remove('hidden');
    } else {
      rangeLabelEl.classList.add('hidden');
    }
  }

  const timeKeys = timeSlots.map(s => s.key);
  const timeLabels = timeSlots.map(s => s.label);
  const elapsedSlotCount = Math.max(1, timeSlots.filter(s => s.isElapsed).length);

  // =========================================================================
  // 1. STATUS AKTIF BATAS LIMIT ANGGARAN & CHECKBOX KUMULATIF
  // =========================================================================
  let hasBudgetConfigured = false;
  const budgetObj = (typeof budgets === 'object' && budgets !== null) ? budgets : {};

  const isValidExpenseBudgetKey = (catId, val) => {
    if (!(parseFloat(val) > 0)) return false;
    return typeof categories === 'undefined' || !Array.isArray(categories)
      ? true
      : categories.some(c => c.id === catId && c.type === 'expense');
  };
  const sumValidExpenseBudgets = (mBud, targetCatId) => {
    if (!mBud || typeof mBud !== 'object') return 0;
    if (targetCatId && targetCatId !== 'ALL') {
      return isValidExpenseBudgetKey(targetCatId, mBud[targetCatId]) ? (parseFloat(mBud[targetCatId]) || 0) : 0;
    }
    return Object.entries(mBud).reduce((sum, [cId, val]) => (
      isValidExpenseBudgetKey(cId, val) ? sum + (parseFloat(val) || 0) : sum
    ), 0);
  };

  if (trendEntity !== 'tag' && !(trendEntity === 'subcategory' && catFilter === 'ALL')) {
    if (trendScope === 'month') {
      const mBud = budgetObj[monthVal] || {};
      hasBudgetConfigured = (catFilter !== 'ALL')
        ? isValidExpenseBudgetKey(catFilter, mBud[catFilter])
        : Object.entries(mBud).some(([cId, v]) => isValidExpenseBudgetKey(cId, v));
    } else if (trendScope === 'year' || trendScope === 'rolling12') {
      for (const mKey of timeKeys) {
        const mBud = budgetObj[mKey] || {};
        if (catFilter !== 'ALL') {
          if (isValidExpenseBudgetKey(catFilter, mBud[catFilter])) { hasBudgetConfigured = true; break; }
        } else if (Object.entries(mBud).some(([cId, v]) => isValidExpenseBudgetKey(cId, v))) {
          hasBudgetConfigured = true;
          break;
        }
      }
    } else if (trendScope === 'yoy') {
      for (const yKey of timeKeys) {
        for (let m = 1; m <= 12; m++) {
          const mBud = budgetObj[`${yKey}-${String(m).padStart(2, '0')}`] || {};
          if (catFilter !== 'ALL') {
            if (isValidExpenseBudgetKey(catFilter, mBud[catFilter])) { hasBudgetConfigured = true; break; }
          } else if (Object.entries(mBud).some(([cId, v]) => isValidExpenseBudgetKey(cId, v))) {
            hasBudgetConfigured = true;
            break;
          }
        }
        if (hasBudgetConfigured) break;
      }
    }
  }

  const budgetCheckbox = document.getElementById('trend-toggle-budget');
  const budgetLabel = document.getElementById('trend-toggle-budget-label');
  if (budgetCheckbox && budgetLabel) {
    if (!hasBudgetConfigured) {
      budgetCheckbox.disabled = true;
      budgetCheckbox.checked = false;
      budgetLabel.classList.add('opacity-45', 'cursor-not-allowed');
      budgetLabel.classList.remove('pointer-events-none');
      let reason = 'Belum ada limit anggaran yang diatur untuk kategori/periode ini';
      if (trendEntity === 'tag') {
        reason = 'Batas limit anggaran berlaku per kategori';
      } else if (trendEntity === 'subcategory' && catFilter === 'ALL') {
        reason = 'Pilih salah satu kategori terlebih dahulu untuk melihat batas limit';
      }
      budgetLabel.removeAttribute('title');
      budgetLabel.setAttribute('data-tooltip', reason);
    } else {
      budgetCheckbox.disabled = false;
      budgetCheckbox.checked = trendShowBudget;
      budgetLabel.classList.remove('opacity-45', 'opacity-30', 'cursor-not-allowed', 'pointer-events-none');
      budgetLabel.removeAttribute('title');
      budgetLabel.removeAttribute('data-tooltip');
    }
  }

  const cumCheckbox = document.getElementById('trend-toggle-cumulative');
  const cumLabel = document.getElementById('trend-toggle-cumulative-label');
  if (cumCheckbox) {
    const canCumulative = trendScope !== 'yoy';
    cumCheckbox.disabled = !canCumulative;
    cumCheckbox.checked = canCumulative ? trendShowCumulative : false;
    if (cumLabel) {
      cumLabel.classList.toggle('opacity-45', !canCumulative);
      cumLabel.classList.toggle('cursor-not-allowed', !canCumulative);
      cumLabel.classList.remove('pointer-events-none');
      if (!canCumulative) {
        cumLabel.setAttribute('data-tooltip', 'Mode kumulatif tidak tersedia pada perbandingan Lintas Tahun');
      } else {
        cumLabel.removeAttribute('data-tooltip');
      }
    }
  }
  const effectiveCumulative = trendShowCumulative && trendScope !== 'yoy';

  // =========================================================================
  // 2. PEMILIHAN ENTITAS (KATEGORI vs SUBKATEGORI vs TAG)
  // =========================================================================
  let seriesItems = [];
  let entityNoun = 'Kategori';

  if (trendEntity === 'category') {
    entityNoun = 'Kategori';
    const targetCats = categories.filter(c => c.type === 'expense' && (catFilter === 'ALL' || c.id === catFilter));
    seriesItems = targetCats.map(c => ({ key: c.id, label: c.name, isAdminFee: false }));
    if (catFilter === 'ALL') {
      const hasAnyAdminFee = (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global') : transactions).some(tx =>
        tx && tx.type === 'transfer' && (parseFloat(tx.adminFee) || 0) > 0 && (accFilter === 'ALL' || tx.accountId === accFilter)
      );
      if (hasAnyAdminFee) {
        seriesItems.push({ key: '__ADMIN_FEE__', label: 'Biaya Admin Transfer', isAdminFee: true });
      }
    }
  } else if (trendEntity === 'subcategory') {
    entityNoun = 'Subkategori';
    const targetCats = categories.filter(c => c.type === 'expense' && (catFilter === 'ALL' || c.id === catFilter));
    const subSet = new Set();

    targetCats.forEach(c => {
      (c.subcategories || []).forEach(sub => {
        if (sub && sub.trim()) subSet.add(sub.trim());
      });
    });

    (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global') : transactions).forEach(tx => {
      if (tx.type !== 'expense') return;
      if (accFilter !== 'ALL' && tx.accountId !== accFilter) return;
      getTxCategoryEntries(tx).forEach(en => {
        const sub = (en.subcategory || '').trim();
        if (sub && (catFilter === 'ALL' || en.categoryId === catFilter)) {
          subSet.add(sub);
        }
      });
    });

    let subList = Array.from(subSet).sort((a, b) => compareLabelsAsc(a, b));
    if (subFilter !== 'ALL') {
      subList = subList.filter(s => s === subFilter);
    }
    seriesItems = subList.map(sub => ({ key: sub, label: sub }));
  } else {
    entityNoun = 'Tag';
    const tagMap = new Map();
    (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global') : transactions).forEach(tx => {
      if (!tx || tx.type !== 'expense' || !Array.isArray(tx.tags) || tx.tags.length === 0) return;
      if (accFilter !== 'ALL' && tx.accountId !== accFilter) return;
      if (catFilter !== 'ALL') {
        const entries = typeof getTxCategoryEntries === 'function' ? getTxCategoryEntries(tx) : [{ categoryId: tx.categoryId }];
        if (!entries.some(en => en.categoryId === catFilter)) return;
      }
      tx.tags.forEach(rawTag => {
        const clean = String(rawTag || '').trim().replace(/^#+/, '');
        if (!clean) return;
        const lower = clean.toLowerCase();
        if (!tagMap.has(lower)) tagMap.set(lower, clean);
      });
    });

    let tagList = Array.from(tagMap.values()).sort((a, b) => compareLabelsAsc(a, b));
    if (tagFilter !== 'ALL') {
      tagList = tagList.filter(t => t.toLowerCase() === String(tagFilter).toLowerCase());
    }
    seriesItems = tagList.map(t => ({ key: t, label: '#' + t }));
  }

  // =========================================================================
  // 3. HITUNG NILAI MENTAH PER SLOT & PEMBATASAN TOP 5 + LAINNYA
  // =========================================================================
  const relevantTxs = (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global') : transactions).filter(tx => {
    if (!tx || !tx.date) return false;
    const isAdminTransfer = tx.type === 'transfer' && (parseFloat(tx.adminFee) || 0) > 0;
    if (tx.type !== 'expense' && !(trendEntity === 'category' && catFilter === 'ALL' && isAdminTransfer)) return false;
    if (accFilter !== 'ALL' && tx.accountId !== accFilter) return false;
    return true;
  });

  const computedSeries = [];
  seriesItems.forEach(item => {
    const rawData = timeSlots.map(slot => {
      if (!slot.isElapsed) return null;

      return relevantTxs.reduce((sum, tx) => {
        const matchedTime = slot.periodType === 'date'
          ? String(tx.date).slice(0, 10) === slot.key
          : txMatchesPeriod(tx.date, slot.key, paydaySpec);
        if (!matchedTime) return sum;

        if (item.isAdminFee) {
          return tx.type === 'transfer' ? (sum + (parseFloat(tx.adminFee) || 0)) : sum;
        }
        if (tx.type !== 'expense') return sum;

        if (trendEntity === 'tag') {
          if (!Array.isArray(tx.tags)) return sum;
          const hasTag = tx.tags.some(tg => String(tg || '').trim().replace(/^#+/, '').toLowerCase() === item.key.toLowerCase());
          if (!hasTag) return sum;
          if (catFilter === 'ALL') {
            return sum + (parseFloat(tx.amount) || 0);
          }
          getTxCategoryEntries(tx).forEach(en => {
            if (en.categoryId === catFilter) sum += en.amount;
          });
          return sum;
        }

        getTxCategoryEntries(tx).forEach(en => {
          if (trendEntity === 'category') {
            if (en.categoryId === item.key) sum += en.amount;
          } else if ((en.subcategory || '').trim() === item.key) {
            if (catFilter === 'ALL' || en.categoryId === catFilter) sum += en.amount;
          }
        });
        return sum;
      }, 0);
    });

    const totalSpent = rawData.reduce((a, b) => a + (b || 0), 0);
    if (
      totalSpent > 0 ||
      (trendEntity === 'subcategory' && subFilter !== 'ALL') ||
      (trendEntity === 'tag' && tagFilter !== 'ALL') ||
      (!item.isAdminFee && seriesItems.length <= 3)
    ) {
      computedSeries.push({
        key: item.key,
        label: item.label,
        rawData,
        totalSpent,
        isLainnya: false,
        isAdminFee: Boolean(item.isAdminFee)
      });
    }
  });

  // Ringkasan Total Periode (Non-Kumulatif) untuk Summary Strip
  const nonCumTotals = timeSlots.map((slot, idx) => {
    if (!slot.isElapsed) return null;
    return computedSeries.reduce((sum, s) => sum + (s.rawData[idx] || 0), 0);
  });

  updateExpenseTrendSummaryStrip(
    timeSlots,
    nonCumTotals,
    trendScope,
    yearVal,
    monthVal,
    accFilter,
    paydaySpec,
    todayStr
  );

  // Terapkan filter Top 5 + Lainnya jika aktif
  let activeSeries = computedSeries;
  if (trendTop5Only && computedSeries.length > 5) {
    const sorted = [...computedSeries].sort((a, b) => b.totalSpent - a.totalSpent);
    const top5 = sorted.slice(0, 5);
    const others = sorted.slice(5);
    const lainnyaData = timeSlots.map((slot, idx) => {
      if (!slot.isElapsed) return null;
      return others.reduce((sum, s) => sum + (s.rawData[idx] || 0), 0);
    });
    const lainnyaTotal = others.reduce((sum, s) => sum + s.totalSpent, 0);
    if (lainnyaTotal > 0) {
      top5.push({
        key: '__LAINNYA__',
        label: `Lainnya (${others.length} ${entityNoun})`,
        rawData: lainnyaData,
        totalSpent: lainnyaTotal,
        isLainnya: true,
        otherKeys: others.map(o => o.key),
        otherEntity: trendEntity
      });
    }
    activeSeries = top5;
  }

  // =========================================================================
  // 4. BENTUK DATASET CHART.JS (KUMULATIF ATAU REGULER)
  // =========================================================================
  const isYoyBarMode = (trendScope === 'yoy' && !effectiveCumulative);
  const datasets = activeSeries.map((s, idx) => {
    const color = s.isLainnya ? '#64748b' : palette[idx % palette.length];
    let plotData = s.rawData;
    if (effectiveCumulative) {
      let running = 0;
      plotData = s.rawData.map((val, tIdx) => {
        if (!timeSlots[tIdx].isElapsed || val === null) return null;
        running += val;
        return running;
      });
    }

    return {
      label: s.label,
      data: plotData,
      borderColor: color,
      backgroundColor: isYoyBarMode ? color : color,
      borderRadius: isYoyBarMode ? 6 : 0,
      fill: false,
      tension: 0.25,
      pointRadius: isYoyBarMode ? 0 : (trendScope === 'month' ? 2.5 : 4),
      pointHoverRadius: 7,
      pointHitRadius: 20,
      _entityKey: s.key,
      _isLainnya: s.isLainnya,
      _isAdminFee: Boolean(s.isAdminFee),
      _otherKeys: s.otherKeys || null,
      _otherEntity: s.otherEntity || '',
      _isReference: false
    };
  });

  // Garis Total Pengeluaran Kumulatif ketika >1 seri dalam mode Kumulatif
  const chartTheme = getSafeChartThemeColors();
  const hideExpMoney = isMaskActive(dashPrivacy.expense);

  if (effectiveCumulative && activeSeries.length > 1) {
    let runningTotal = 0;
    const cumTotalData = nonCumTotals.map((val, tIdx) => {
      if (!timeSlots[tIdx].isElapsed || val === null) return null;
      runningTotal += val;
      return runningTotal;
    });
    datasets.push({
      label: 'Total Pengeluaran Kumulatif',
      data: cumTotalData,
      borderColor: chartTheme.totalLineColor,
      backgroundColor: chartTheme.totalLineColor,
      borderWidth: 2.5,
      borderDash: [6, 4],
      tension: 0.2,
      pointRadius: 2.5,
      pointHoverRadius: 6,
      fill: false,
      _isReference: true
    });
  }

  // =========================================================================
  // 5. GARIS RATA-RATA, BATAS LIMIT & LAJU AMAN (PACING)
  // =========================================================================
  if (!effectiveCumulative) {
    if (trendShowAvg && datasets.length > 0) {
      const elapsedVals = nonCumTotals.filter((_, i) => timeSlots[i].isElapsed);
      const sumElapsed = elapsedVals.reduce((s, v) => s + (v || 0), 0);
      const avgVal = elapsedVals.length > 0 ? (sumElapsed / elapsedVals.length) : 0;
      const avgData = timeSlots.map(slot => (slot.isElapsed ? avgVal : null));
      const avgText = hideExpMoney ? 'Rp ••••••' : formatCurrency(avgVal);
      const avgUnit = trendScope === 'month' ? '/hr' : (trendScope === 'yoy' ? '/thn' : '/bln');

      datasets.push({
        label: `Rata-rata (${avgText}${avgUnit})`,
        data: avgData,
        type: 'line',
        borderColor: '#f59e0b',
        borderDash: [5, 5],
        borderWidth: 2,
        pointRadius: 0,
        fill: false,
        _isReference: true
      });
    }

    if (hasBudgetConfigured && trendShowBudget && budgetCheckbox && budgetCheckbox.checked) {
      if (trendScope === 'year' || trendScope === 'rolling12') {
        const budgetData = timeSlots.map(slot => {
          if (!slot.isElapsed) return null;
          const mBud = budgetObj[slot.key] || {};
          return sumValidExpenseBudgets(mBud, catFilter);
        });
        datasets.push({
          label: (trendEntity === 'subcategory' || catFilter !== 'ALL') ? 'Batas Limit Kategori' : 'Total Limit Anggaran',
          data: budgetData,
          type: 'line',
          borderColor: '#f43f5e',
          borderDash: [3, 3],
          borderWidth: 2,
          pointRadius: 2,
          pointBackgroundColor: '#f43f5e',
          fill: false,
          _isReference: true
        });
      } else if (trendScope === 'month') {
        const mBud = budgetObj[monthVal] || {};
        const monthlyLimit = sumValidExpenseBudgets(mBud, catFilter);
        if (monthlyLimit > 0) {
          const dailyLimit = monthlyLimit / Math.max(1, timeSlots.length);
          datasets.push({
            label: `Batas Harian Rata2 (${hideExpMoney ? 'Rp •••' : formatCurrency(Math.round(dailyLimit))})`,
            data: new Array(timeSlots.length).fill(dailyLimit),
            type: 'line',
            borderColor: '#f43f5e',
            borderDash: [3, 3],
            borderWidth: 2,
            pointRadius: 0,
            fill: false,
            _isReference: true
          });
        }
      } else if (trendScope === 'yoy') {
        const yoyBudgetData = timeSlots.map(slot => {
          let yBud = 0;
          for (let m = 1; m <= 12; m++) {
            const mBud = budgetObj[`${slot.key}-${String(m).padStart(2, '0')}`] || {};
            yBud += sumValidExpenseBudgets(mBud, catFilter);
          }
          return yBud;
        });
        datasets.push({
          label: 'Total Limit Tahunan',
          data: yoyBudgetData,
          type: 'line',
          borderColor: '#f43f5e',
          borderDash: [3, 3],
          borderWidth: 2,
          pointRadius: 3,
          fill: false,
          _isReference: true
        });
      }
    }
  } else {
    // MODE KUMULATIF: Garis Target Anggaran & Laju Aman (Pacing)
    if (hasBudgetConfigured && trendShowBudget && budgetCheckbox && budgetCheckbox.checked) {
      if (trendScope === 'month') {
        const mBud = budgetObj[monthVal] || {};
        const monthlyLimit = sumValidExpenseBudgets(mBud, catFilter);

        if (monthlyLimit > 0) {
          const totalDays = Math.max(1, timeSlots.length);
          datasets.push({
            label: `Target Anggaran (${hideExpMoney ? 'Rp •••' : formatCurrency(monthlyLimit)})`,
            data: new Array(totalDays).fill(monthlyLimit),
            borderColor: '#f43f5e',
            borderDash: [4, 4],
            borderWidth: 2,
            pointRadius: 0,
            fill: false,
            _isReference: true
          });
          datasets.push({
            label: 'Laju Aman (Pacing)',
            data: timeSlots.map((_, idx) => Math.round((monthlyLimit * (idx + 1)) / totalDays)),
            borderColor: '#10b981',
            borderDash: [6, 3],
            borderWidth: 2,
            pointRadius: 0,
            fill: false,
            _isReference: true
          });
        }
      } else if (trendScope === 'year' || trendScope === 'rolling12') {
        let runBud = 0;
        const cumBudgetData = timeSlots.map(slot => {
          const mBud = budgetObj[slot.key] || {};
          const mLim = sumValidExpenseBudgets(mBud, catFilter);
          runBud += mLim;
          return runBud;
        });
        if (runBud > 0) {
          datasets.push({
            label: 'Target Anggaran Kumulatif',
            data: cumBudgetData,
            borderColor: '#f43f5e',
            borderDash: [4, 4],
            borderWidth: 2,
            pointRadius: 2,
            fill: false,
            _isReference: true
          });
          datasets.push({
            label: 'Laju Aman (Pacing)',
            data: timeSlots.map((_, idx) => Math.round((runBud * (idx + 1)) / timeSlots.length)),
            borderColor: '#10b981',
            borderDash: [6, 3],
            borderWidth: 2,
            pointRadius: 0,
            fill: false,
            _isReference: true
          });
        }
      }
    }
  }

  // =========================================================================
  // 6. RENDER INSTANCE CHART.JS BARU
  // =========================================================================
  if (trendsChartInstance) trendsChartInstance.destroy();

  const emptyMsg = trendEntity === 'subcategory'
    ? 'Tidak ada data subkategori'
    : (trendEntity === 'tag' ? 'Tidak ada data tag' : 'Tidak ada data pengeluaran');

  trendsChartInstance = new Chart(ctx, {
    type: isYoyBarMode ? 'bar' : 'line',
    data: {
      labels: timeLabels,
      datasets: datasets.length > 0 ? datasets : [{
        label: emptyMsg,
        data: new Array(timeLabels.length).fill(0),
        borderColor: '#cbd5e1',
        backgroundColor: '#cbd5e1',
        _isReference: true
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      onClick: (evt) => {
        const canvasPos = Chart.helpers.getRelativePosition(evt, trendsChartInstance);
        const clickX = canvasPos.x;
        const clickY = canvasPos.y;

        const xScale = trendsChartInstance.scales.x;
        const timeIdx = xScale.getValueForPixel(clickX);
        if (timeIdx < 0 || timeIdx >= timeSlots.length) return;

        const targetSlot = timeSlots[timeIdx];
        const targetTimeKey = targetSlot.key;

        let closestItem = null;
        let minDistance = Infinity;
        const candidates = [];

        trendsChartInstance.data.datasets.forEach((ds, dsIdx) => {
          if (ds._isReference) return;

          const val = ds.data[timeIdx];
          if (val === null || val === undefined || val <= 0) return;

          const meta = trendsChartInstance.getDatasetMeta(dsIdx);
          if (!meta || !meta.data || !meta.data[timeIdx]) return;

          const pt = meta.data[timeIdx];
          const dist = Math.hypot(pt.x - clickX, pt.y - clickY);
          candidates.push({ ds, dsIdx, val, pt, dist });

          if (dist < minDistance) {
            minDistance = dist;
            closestItem = { ds, dsIdx, val, pt, dist };
          }
        });

        if (!closestItem || minDistance > 45) return;

        const overlappingItems = [];
        const seenKeys = new Set();

        const registerItem = (c) => {
          if (seenKeys.has(c.ds.label)) return;
          seenKeys.add(c.ds.label);

          let catName = 'ALL';
          let subName = '';
          let tagName = '';
          let parentCatName = '';
          let tabLabelOverride = '';
          let otherKeys = null;
          let otherEntity = '';
          let drillType = 'expense';
          let adminFeeOnly = false;

          if (c.ds._isLainnya) {
            catName = catFilter !== 'ALL' ? (categories.find(cat => cat.id === catFilter)?.name || 'ALL') : 'ALL';
            tabLabelOverride = c.ds.label || 'Lainnya';
            otherKeys = Array.isArray(c.ds._otherKeys) ? c.ds._otherKeys : null;
            otherEntity = c.ds._otherEntity || trendEntity;
          } else if (c.ds._isAdminFee || c.ds._entityKey === '__ADMIN_FEE__') {
            tabLabelOverride = 'Biaya Admin Transfer';
            drillType = 'transfer';
            adminFeeOnly = true;
          } else if (trendEntity === 'tag') {
            tagName = c.ds._entityKey || c.ds.label.replace(/^#+/, '');
            if (catFilter !== 'ALL') {
              const foundCat = categories.find(cat => cat.id === catFilter);
              if (foundCat) catName = foundCat.name;
            }
          } else if (trendEntity === 'subcategory') {
            subName = c.ds.label;
            if (catFilter !== 'ALL') {
              const foundCat = categories.find(cat => cat.id === catFilter);
              if (foundCat) { catName = foundCat.name; parentCatName = foundCat.name; }
            } else {
              const foundCat = categories.find(cat => (cat.subcategories || []).includes(c.ds.label));
              if (foundCat) parentCatName = foundCat.name;
            }
          } else {
            catName = c.ds.label;
          }

          overlappingItems.push({
            tabLabel: tabLabelOverride,
            category: catName,
            subcategory: subName,
            tag: tagName,
            parentCategory: parentCatName,
            otherKeys,
            otherEntity,
            adminFeeOnly,
            type: drillType,
            year: targetSlot.periodType === 'year' ? targetTimeKey : null,
            month: targetSlot.periodType === 'month' ? targetTimeKey : null,
            date: targetSlot.periodType === 'date' ? targetTimeKey : null,
            accountId: accFilter,
            useReportingCycle: paydaySpec.isCustom,
            totalAmount: c.val
          });
        };

        registerItem(closestItem);
        candidates.forEach(c => {
          if (c !== closestItem && (Math.abs(c.val - closestItem.val) < 1 || Math.hypot(c.pt.x - closestItem.pt.x, c.pt.y - closestItem.pt.y) < 12)) {
            registerItem(c);
          }
        });

        if (overlappingItems.length > 0 && typeof showChartDrillDownModal === 'function') {
          showChartDrillDownModal(overlappingItems);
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
          labels: {
            boxWidth: 10,
            padding: 8,
            font: { size: 10 },
            color: chartTheme.textColor
          }
        },
        tooltip: {
          callbacks: {
            label: (item) => ` ${item.dataset.label}: ${hideExpMoney ? 'Rp ••••••' : formatCurrency(item.raw)}`
          }
        }
      },
      scales: {
        x: {
          ticks: { color: chartTheme.textColor },
          grid: { color: chartTheme.gridColor }
        },
        y: {
          beginAtZero: true,
          ticks: {
            color: chartTheme.textColor,
            callback: (val) => hideExpMoney ? 'Rp •••' : 'Rp ' + Number(val).toLocaleString('id-ID')
          },
          grid: { color: chartTheme.gridColor }
        }
      }
    }
  });
}

function renderComparisonChart() {
  const canvas = document.getElementById('trendsChart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const paydaySpec = getSafePaydaySpec();
  const accFilter = document.getElementById('cmp-account-filter')?.value || 'ALL';
  let p1Key = '', p2Key = '', p1Label = '', p2Label = '';

  if (compareType === 'month') {
    p1Key = document.getElementById('cmp-month-1')?.value || '';
    p2Key = document.getElementById('cmp-month-2')?.value || '';
    if (p1Key) {
      const parts = p1Key.split('-').map(Number);
      p1Label = `${monthShortID[(parts[1] || 1) - 1]} ${parts[0] || curYear}`;
    }
    if (p2Key) {
      const parts = p2Key.split('-').map(Number);
      p2Label = `${monthShortID[(parts[1] || 1) - 1]} ${parts[0] || curYear}`;
    }
  } else {
    p1Key = document.getElementById('cmp-year-1')?.value || '';
    p2Key = document.getElementById('cmp-year-2')?.value || '';
    p1Label = `Tahun ${p1Key}`;
    p2Label = `Tahun ${p2Key}`;
  }

  let items = [];
  if (compareEntity === 'category') {
    items = categories.filter(c => c.type === 'expense').map(c => ({ id: c.id, name: c.name }));
  } else if (compareEntity === 'tag') {
    const tagMap = new Map();
    (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global') : transactions).forEach(t => {
      if (t.type !== 'expense' || !Array.isArray(t.tags)) return;
      if (accFilter !== 'ALL' && t.accountId !== accFilter) return;
      t.tags.forEach(rawTag => {
        const clean = String(rawTag || '').trim().replace(/^#+/, '');
        if (!clean) return;
        const lower = clean.toLowerCase();
        if (!tagMap.has(lower)) tagMap.set(lower, clean);
      });
    });
    items = Array.from(tagMap.values()).sort((a, b) => compareLabelsAsc(a, b)).map(t => ({ id: t, name: '#' + t }));
  } else {
    const subSet = new Set();
    categories.filter(c => c.type === 'expense').forEach(c => (c.subcategories || []).forEach(s => subSet.add(s)));
    (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global') : transactions).forEach(t => {
      if (t.type !== 'expense') return;
      if (accFilter !== 'ALL' && t.accountId !== accFilter) return;
      getTxCategoryEntries(t).forEach(en => {
        if (en.subcategory && en.subcategory.trim()) subSet.add(en.subcategory.trim());
      });
    });
    items = Array.from(subSet).map(s => ({ id: s, name: s }));
  }

  const p1Data = [];
  const p2Data = [];
  const labels = [];
  const plottedItems = [];
  let totalP1 = 0;
  let totalP2 = 0;

  items.forEach(item => {
    let sum1 = 0;
    let sum2 = 0;

    (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global') : transactions).forEach(tx => {
      if (tx.type === 'expense' && tx.date) {
        if (accFilter !== 'ALL' && tx.accountId !== accFilter) return;
        const matchesP1 = p1Key && txMatchesPeriod(tx.date, p1Key, paydaySpec);
        const matchesP2 = p2Key && txMatchesPeriod(tx.date, p2Key, paydaySpec);
        if (!matchesP1 && !matchesP2) return;

        if (compareEntity === 'tag') {
          if (Array.isArray(tx.tags) && tx.tags.some(tg => String(tg || '').trim().replace(/^#+/, '').toLowerCase() === item.id.toLowerCase())) {
            const amt = parseFloat(tx.amount) || 0;
            if (matchesP1) sum1 += amt;
            if (matchesP2) sum2 += amt;
          }
          return;
        }

        getTxCategoryEntries(tx).forEach(en => {
          const matchesEntity = (compareEntity === 'category')
            ? (en.categoryId === item.id)
            : ((en.subcategory || '').trim() === item.id);
          if (matchesEntity) {
            if (matchesP1) sum1 += en.amount;
            if (matchesP2) sum2 += en.amount;
          }
        });
      }
    });

    if (sum1 > 0 || sum2 > 0) {
      labels.push(item.name);
      plottedItems.push(item);
      p1Data.push(sum1);
      p2Data.push(sum2);
    }

    totalP1 += sum1;
    totalP2 += sum2;
  });

  const hideCmpMoney = isMaskActive(dashPrivacy.expense);
  const chartTheme = getSafeChartThemeColors();

  setText('cmp-p1-total', hideCmpMoney ? 'Rp ••••••' : formatCurrency(totalP1));
  setText('cmp-p2-total', hideCmpMoney ? 'Rp ••••••' : formatCurrency(totalP2));

  const diff = totalP2 - totalP1;
  const pct = totalP1 > 0 ? ((diff / totalP1) * 100).toFixed(1) : (totalP2 > 0 ? 100 : 0);
  const isHigher = diff > 0;

  const banner = document.getElementById('cmp-delta-banner');
  if (banner) {
    banner.className = `p-3 rounded-lg text-xs font-semibold flex items-center justify-between border ${isHigher ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`;
    banner.innerHTML = `
      <div class="flex items-center gap-1.5">
        <i data-lucide="${isHigher ? 'trending-up' : 'trending-down'}" class="w-4 h-4"></i>
        <span>Pengeluaran di ${p2Label} ${isHigher ? 'lebih TINGGI' : 'lebih HEMAT'} ${Math.abs(pct)}% (${hideCmpMoney ? 'Rp ••••••' : formatCurrency(Math.abs(diff))}) dibandingkan ${p1Label}</span>
      </div>
      <span class="text-[11px] px-2 py-0.5 rounded ${isHigher ? 'bg-rose-200 text-rose-900' : 'bg-emerald-200 text-emerald-900'}">${isHigher ? 'Boros' : 'Efisien'}</span>
    `;
  }

  if (trendsChartInstance) trendsChartInstance.destroy();

  trendsChartInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: labels.length > 0 ? labels : ['Tidak ada data'],
      datasets: [
        {
          label: p1Label || 'Periode 1',
          data: p1Data.length > 0 ? p1Data : [0],
          backgroundColor: '#3b82f6',
          borderRadius: 6
        },
        {
          label: p2Label || 'Periode 2',
          data: p2Data.length > 0 ? p2Data : [0],
          backgroundColor: '#10b981',
          borderRadius: 6
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      onClick: (evt) => {
        if (!trendsChartInstance || plottedItems.length === 0 || typeof showChartDrillDownModal !== 'function') return;

        const buildCmpDrillParam = (itemIdx, dsIdx) => {
          const entity = plottedItems[itemIdx];
          if (!entity) return null;
          const periodKey = dsIdx === 0 ? p1Key : p2Key;
          const periodLbl = dsIdx === 0 ? (p1Label || p1Key) : (p2Label || p2Key);
          const val = dsIdx === 0 ? (p1Data[itemIdx] || 0) : (p2Data[itemIdx] || 0);
          if (!periodKey || val <= 0) return null;

          let catName = 'ALL';
          let subName = '';
          let tagName = '';
          let parentCatName = '';
          if (compareEntity === 'tag') {
            tagName = entity.id;
          } else if (compareEntity === 'subcategory') {
            subName = entity.name;
            const foundCat = categories.find(c => (c.subcategories || []).includes(entity.name));
            if (foundCat) parentCatName = foundCat.name;
          } else {
            catName = entity.name;
          }

          return {
            category: catName,
            subcategory: subName,
            tag: tagName,
            parentCategory: parentCatName,
            tabLabel: `${entity.name} (${periodLbl})`,
            type: 'expense',
            year: compareType === 'year' ? periodKey : null,
            month: compareType === 'month' ? periodKey : null,
            accountId: accFilter,
            useReportingCycle: paydaySpec.isCustom,
            totalAmount: val
          };
        };

        const directHits = trendsChartInstance.getElementsAtEventForMode(evt, 'nearest', { intersect: true }, true);
        if (directHits && directHits.length > 0) {
          const hit = directHits[0];
          const p = buildCmpDrillParam(hit.index, hit.datasetIndex);
          if (p) showChartDrillDownModal(p);
          return;
        }

        const idxHits = trendsChartInstance.getElementsAtEventForMode(evt, 'index', { intersect: false }, true);
        if (idxHits && idxHits.length > 0) {
          const targetIdx = idxHits[0].index;
          const list = [buildCmpDrillParam(targetIdx, 0), buildCmpDrillParam(targetIdx, 1)].filter(Boolean);
          if (list.length > 0) showChartDrillDownModal(list.length === 1 ? list[0] : list);
        }
      },
      onHover: (event, chartElement) => {
        if (event?.native?.target) {
          event.native.target.style.cursor = (chartElement && chartElement.length && plottedItems.length > 0) ? 'pointer' : 'default';
        }
      },
      plugins: {
        legend: {
          position: 'bottom',
          onClick: handleFocusTrendLegendClick,
          onHover: handleFocusTrendLegendHover,
          onLeave: handleFocusTrendLegendLeave,
          labels: { color: chartTheme.textColor }
        },
        tooltip: {
          callbacks: {
            label: (item) => ` ${item.dataset.label}: ${hideCmpMoney ? 'Rp ••••••' : formatCurrency(item.raw)}`
          }
        }
      },
      scales: {
        x: {
          ticks: { color: chartTheme.textColor },
          grid: { color: chartTheme.gridColor }
        },
        y: {
          beginAtZero: true,
          ticks: {
            color: chartTheme.textColor,
            callback: (val) => hideCmpMoney ? 'Rp •••' : 'Rp ' + Number(val).toLocaleString('id-ID')
          },
          grid: { color: chartTheme.gridColor }
        }
      }
    }
  });
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function setTrendMode(mode) {
  trendMode = mode;
  const btnStd = document.getElementById('btn-trend-mode-standard');
  const btnCmp = document.getElementById('btn-trend-mode-compare');
  const stdControls = document.getElementById('trend-standard-controls');
  const cmpControls = document.getElementById('trend-compare-controls');
  const summaryStrip = document.getElementById('trend-summary-strip');

  if (mode === 'standard') {
    if (btnStd) btnStd.className = 'px-3 py-1.5 text-xs font-bold rounded-lg bg-white text-slate-800 shadow-sm transition whitespace-nowrap';
    if (btnCmp) btnCmp.className = 'px-3 py-1.5 text-xs font-bold rounded-lg text-slate-600 hover:text-slate-900 transition flex items-center gap-1 whitespace-nowrap';
    if (stdControls) stdControls.classList.remove('hidden');
    if (cmpControls) cmpControls.classList.add('hidden');
    if (summaryStrip) summaryStrip.classList.remove('hidden');
  } else {
    if (btnCmp) btnCmp.className = 'px-3 py-1.5 text-xs font-bold rounded-lg bg-emerald-600 text-white shadow-sm transition flex items-center gap-1 whitespace-nowrap';
    if (btnStd) btnStd.className = 'px-3 py-1.5 text-xs font-bold rounded-lg text-slate-600 hover:text-slate-900 transition whitespace-nowrap';
    if (stdControls) stdControls.classList.add('hidden');
    if (cmpControls) cmpControls.classList.remove('hidden');
    if (summaryStrip) summaryStrip.classList.add('hidden');
    updateCompareSelectors();
  }
  renderTrendsChart();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function setTrendScope(scope) {
  trendScope = ['year', 'rolling12', 'month', 'yoy'].includes(scope) ? scope : 'year';
  const btnYear = document.getElementById('btn-trend-scope-year');
  const btnRoll = document.getElementById('btn-trend-scope-rolling12');
  const btnMonth = document.getElementById('btn-trend-scope-month');
  const btnYoy = document.getElementById('btn-trend-scope-yoy');
  const yearWrap = document.getElementById('trend-year-selector-wrap');
  const monthWrap = document.getElementById('trend-month-selector-wrap');

  if (btnYear) btnYear.className = trendScope === 'year' ? TREND_MAIN_SCOPE_ACTIVE_CLS : TREND_MAIN_SCOPE_IDLE_CLS;
  if (btnRoll) btnRoll.className = trendScope === 'rolling12' ? TREND_MAIN_SCOPE_ACTIVE_CLS : TREND_MAIN_SCOPE_IDLE_CLS;
  if (btnMonth) btnMonth.className = trendScope === 'month' ? TREND_MAIN_SCOPE_ACTIVE_CLS : TREND_MAIN_SCOPE_IDLE_CLS;
  if (btnYoy) btnYoy.className = trendScope === 'yoy' ? TREND_MAIN_SCOPE_ACTIVE_CLS : TREND_MAIN_SCOPE_IDLE_CLS;

  if (yearWrap) yearWrap.classList.toggle('hidden', trendScope !== 'year');
  if (monthWrap) monthWrap.classList.toggle('hidden', trendScope !== 'month');

  renderTrendsChart();
}

function stepTrendYear(delta) {
  const input = document.getElementById('trend-year-select');
  if (input) {
    input.value = (parseInt(input.value || curYear, 10) || curYear) + delta;
    renderTrendsChart();
  }
}

function stepTrendMonth(delta) {
  const input = document.getElementById('trend-month-input');
  if (!input) return;
  const val = input.value || dashboardSelectedMonth;
  const parts = val.split('-').map(Number);
  const d = new Date(parts[0] || curYear, (parts[1] || 1) - 1 + delta, 1);
  input.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  renderTrendsChart();
}

function resetTrendMonthToCurrent() {
  const activeReportingMonth = typeof getCurrentReportingMonthStr === 'function'
    ? getCurrentReportingMonthStr()
    : `${curYear}-${curMonth}`;
  setVal('trend-month-input', activeReportingMonth);
  renderTrendsChart();
}

function onTrendCategoryFilterChange() {
  updateTrendSubcategoryDropdown();
  updateTrendTagDropdown();
  renderTrendsChart();
}

function updateTrendSubcategoryDropdown() {
  const catFilter = document.getElementById('trend-category-filter')?.value || 'ALL';
  const curSubInput = document.getElementById('trend-subcategory-filter');
  const prevSub = curSubInput ? curSubInput.value : 'ALL';
  const subSet = new Set();

  const targetCats = categories.filter(c => c.type === 'expense' && (catFilter === 'ALL' || c.id === catFilter));
  targetCats.forEach(c => {
    (c.subcategories || []).forEach(sub => {
      if (sub && sub.trim()) subSet.add(sub.trim());
    });
  });

  (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global') : transactions).forEach(tx => {
    if (tx.type !== 'expense') return;
    getTxCategoryEntries(tx).forEach(en => {
      const sub = (en.subcategory || '').trim();
      if (sub && (catFilter === 'ALL' || en.categoryId === catFilter)) {
        subSet.add(sub);
      }
    });
  });

  const sortedSubs = Array.from(subSet).sort((a, b) => compareLabelsAsc(a, b));
  const subOptions = [
    { value: 'ALL', label: 'Semua Subkategori' },
    ...sortedSubs.map(s => ({ value: s, label: s }))
  ];
  searchableFilterData['trend-subcategory-filter'] = subOptions;

  let selectedVal = 'ALL';
  if (prevSub !== 'ALL' && subSet.has(prevSub)) {
    selectedVal = prevSub;
  }
  if (curSubInput) curSubInput.value = selectedVal;

  const optSub = subOptions.find(o => o.value === selectedVal) || subOptions[0];
  if (typeof setSearchableFilterDisplay === 'function') {
    setSearchableFilterDisplay('trend-subcategory-filter', optSub.label);
  } else {
    const labelSub = document.getElementById('label-trend-subcategory-filter');
    if (labelSub) {
      if (labelSub.tagName === 'INPUT') labelSub.value = optSub.label;
      else labelSub.textContent = optSub.label;
    }
  }
}

function setTrendEntity(entity) {
  trendEntity = ['category', 'subcategory', 'tag'].includes(entity) ? entity : 'category';
  const btnCat = document.getElementById('btn-trend-entity-cat');
  const btnSub = document.getElementById('btn-trend-entity-sub');
  const btnTag = document.getElementById('btn-trend-entity-tag');
  const subWrap = document.getElementById('trend-subcat-filter-wrap');
  const tagWrap = document.getElementById('trend-tag-filter-wrap');

  const activeCls = 'px-2.5 py-1 text-xs font-bold rounded bg-emerald-600 text-white transition whitespace-nowrap shrink-0';
  const idleCls = 'px-2.5 py-1 text-xs font-bold rounded text-slate-600 hover:text-slate-900 transition whitespace-nowrap shrink-0';

  if (btnCat) btnCat.className = trendEntity === 'category' ? activeCls : idleCls;
  if (btnSub) btnSub.className = trendEntity === 'subcategory' ? activeCls : idleCls;
  if (btnTag) btnTag.className = trendEntity === 'tag' ? activeCls : idleCls;

  if (subWrap) {
    subWrap.classList.toggle('hidden', trendEntity !== 'subcategory');
    if (trendEntity === 'subcategory') updateTrendSubcategoryDropdown();
  }
  if (tagWrap) {
    tagWrap.classList.toggle('hidden', trendEntity !== 'tag');
    if (trendEntity === 'tag') updateTrendTagDropdown();
  }

  renderTrendsChart();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function setCompareType(type) {
  compareType = type;
  const btnMonth = document.getElementById('btn-cmp-type-month');
  const btnYear = document.getElementById('btn-cmp-type-year');

  if (type === 'month') {
    if (btnMonth) btnMonth.className = 'px-3 py-1 text-xs font-bold rounded bg-emerald-600 text-white';
    if (btnYear) btnYear.className = 'px-3 py-1 text-xs font-bold rounded text-slate-600 hover:text-slate-900';
  } else {
    if (btnYear) btnYear.className = 'px-3 py-1 text-xs font-bold rounded bg-emerald-600 text-white';
    if (btnMonth) btnMonth.className = 'px-3 py-1 text-xs font-bold rounded text-slate-600 hover:text-slate-900';
  }
  updateCompareSelectors();
  renderTrendsChart();
}

function setCompareEntity(entity) {
  compareEntity = ['category', 'subcategory', 'tag'].includes(entity) ? entity : 'category';
  const btnCat = document.getElementById('btn-cmp-entity-cat');
  const btnSub = document.getElementById('btn-cmp-entity-sub');
  const btnTag = document.getElementById('btn-cmp-entity-tag');

  const activeCls = 'px-2.5 py-1 text-xs font-bold rounded bg-emerald-600 text-white whitespace-nowrap';
  const idleCls = 'px-2.5 py-1 text-xs font-bold rounded text-slate-600 hover:text-slate-900 whitespace-nowrap';

  if (btnCat) btnCat.className = compareEntity === 'category' ? activeCls : idleCls;
  if (btnSub) btnSub.className = compareEntity === 'subcategory' ? activeCls : idleCls;
  if (btnTag) btnTag.className = compareEntity === 'tag' ? activeCls : idleCls;

  renderTrendsChart();
}

function updateCompareSelectors() {
  const wrap1 = document.getElementById('cmp-period1-selector-wrap');
  const wrap2 = document.getElementById('cmp-period2-selector-wrap');
  if (!wrap1 || !wrap2) return;

  if (compareType === 'month') {
    wrap1.innerHTML = `
      <div class="flex items-center gap-1.5 w-full sm:w-auto">
        <input type="month" id="cmp-month-1" value="${prevYear}-${prevMonth}" onchange="renderTrendsChart()" class="h-9 flex-1 min-w-0 sm:flex-none sm:w-52 text-xs sm:text-sm font-semibold border border-slate-300 rounded-lg px-3 bg-white text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500" />
        <button type="button" onclick="openCalendarPicker('cmp-month-1', renderTrendsChart)" data-tooltip="Pilih bulan dari kalender" aria-label="Pilih bulan dari kalender" class="w-9 h-9 inline-flex items-center justify-center border border-slate-300 rounded-lg bg-white hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 transition shrink-0">
          <i data-lucide="calendar" class="w-4 h-4"></i>
        </button>
      </div>
    `;
    wrap2.innerHTML = `
      <div class="flex items-center gap-1.5 w-full sm:w-auto">
        <input type="month" id="cmp-month-2" value="${curYear}-${curMonth}" onchange="renderTrendsChart()" class="h-9 flex-1 min-w-0 sm:flex-none sm:w-52 text-xs sm:text-sm font-semibold border border-slate-300 rounded-lg px-3 bg-white text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500" />
        <button type="button" onclick="openCalendarPicker('cmp-month-2', renderTrendsChart)" data-tooltip="Pilih bulan dari kalender" aria-label="Pilih bulan dari kalender" class="w-9 h-9 inline-flex items-center justify-center border border-slate-300 rounded-lg bg-white hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 transition shrink-0">
          <i data-lucide="calendar" class="w-4 h-4"></i>
        </button>
      </div>
    `;
  } else {
    wrap1.innerHTML = `<input type="number" id="cmp-year-1" value="${curYear - 1}" onchange="renderTrendsChart()" class="h-9 text-xs sm:text-sm font-bold border border-slate-300 rounded-lg px-2 bg-white text-slate-800 w-24 text-center outline-none focus:ring-2 focus:ring-emerald-500" />`;
    wrap2.innerHTML = `<input type="number" id="cmp-year-2" value="${curYear}" onchange="renderTrendsChart()" class="h-9 text-xs sm:text-sm font-bold border border-slate-300 rounded-lg px-2 bg-white text-slate-800 w-24 text-center outline-none focus:ring-2 focus:ring-emerald-500" />`;
  }
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function renderTrendsChart() {
  if (trendMode === 'standard') {
    renderStandardTrendsChart();
  } else {
    renderComparisonChart();
  }
  if (typeof populateCustomParamTrendOptions === 'function') {
    populateCustomParamTrendOptions();
  }
  if (trendAccordionState.customParam && typeof renderCustomParamTrendChart === 'function') {
    renderCustomParamTrendChart();
  }
}

// ==================== 4. TREN KLASIFIKASI BIAYA (TAHUNAN, ROLLING 12M & YOY) ====================
function setTrendClassScope(scope) {
  trendClassScope = ['year', 'rolling12', 'yoy'].includes(scope) ? scope : 'year';
  const btnYear = document.getElementById('btn-trend-class-scope-year');
  const btnRoll = document.getElementById('btn-trend-class-scope-rolling12');
  const btnYoy = document.getElementById('btn-trend-class-scope-yoy');
  const yearWrap = document.getElementById('trend-class-year-wrap');

  if (btnYear) btnYear.className = trendClassScope === 'year' ? TREND_SCOPE_ACTIVE_CLS : TREND_SCOPE_IDLE_CLS;
  if (btnRoll) btnRoll.className = trendClassScope === 'rolling12' ? TREND_SCOPE_ACTIVE_CLS : TREND_SCOPE_IDLE_CLS;
  if (btnYoy) btnYoy.className = trendClassScope === 'yoy' ? TREND_SCOPE_ACTIVE_CLS : TREND_SCOPE_IDLE_CLS;
  if (yearWrap) yearWrap.classList.toggle('hidden', trendClassScope !== 'year');

  renderClassTrendChart();
}

function setTrendClassChartType(type) {
  trendClassChartType = type;
  const btnBar = document.getElementById('btn-trend-class-stacked');
  const btnLine = document.getElementById('btn-trend-class-line');
  if (type === 'bar') {
    if (btnBar) btnBar.className = 'px-2.5 py-1 text-xs font-bold rounded bg-emerald-600 text-white transition whitespace-nowrap';
    if (btnLine) btnLine.className = 'px-2.5 py-1 text-xs font-bold rounded text-slate-600 hover:text-slate-900 transition whitespace-nowrap';
  } else {
    if (btnLine) btnLine.className = 'px-2.5 py-1 text-xs font-bold rounded bg-emerald-600 text-white transition whitespace-nowrap';
    if (btnBar) btnBar.className = 'px-2.5 py-1 text-xs font-bold rounded text-slate-600 hover:text-slate-900 transition whitespace-nowrap';
  }
  renderClassTrendChart();
}

function stepClassTrendYear(delta) {
  const input = document.getElementById('trend-class-year');
  if (input) {
    input.value = (parseInt(input.value || curYear, 10) || curYear) + delta;
    renderClassTrendChart();
  }
}

function renderClassTrendChart() {
  if (!trendAccordionState.class) return;
  const canvas = document.getElementById('classTrendChart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  const paydaySpec = getSafePaydaySpec();
  const todayStr = getLocalDateStr();
  const year = parseInt(document.getElementById('trend-class-year')?.value || curYear, 10) || curYear;

  let periods = [];
  if (trendClassScope === 'rolling12' && typeof getRolling12MonthKeys === 'function') {
    periods = getRolling12MonthKeys(null, paydaySpec).map(item => ({
      key: item.key,
      label: item.label,
      isElapsed: item.range.startDate <= todayStr
    }));
  } else if (trendClassScope === 'yoy') {
    const years = typeof getAvailableTransactionYears === 'function'
      ? getAvailableTransactionYears(3, paydaySpec)
      : [curYear - 2, curYear - 1, curYear];
    periods = years.map(y => {
      const yRange = getYearPeriodMeta(y, paydaySpec);
      return {
        key: String(y),
        label: String(y),
        isElapsed: yRange.startDate <= todayStr
      };
    });
  } else {
    for (let m = 1; m <= 12; m++) {
      const mKey = `${year}-${String(m).padStart(2, '0')}`;
      const range = getMonthPeriodMeta(mKey, paydaySpec);
      periods.push({
        key: mKey,
        label: monthShortID[m - 1],
        isElapsed: range.startDate <= todayStr
      });
    }
  }

  const rangeBadge = document.getElementById('trend-class-range-badge');
  if (rangeBadge) {
    if (trendClassScope === 'rolling12' && periods.length === 12) {
      rangeBadge.textContent = `${periods[0].label} – ${periods[11].label}`;
      rangeBadge.classList.remove('hidden');
    } else if (trendClassScope === 'yoy' && periods.length > 0) {
      rangeBadge.textContent = `Lintas Tahun ${periods[0].label}–${periods[periods.length - 1].label}`;
      rangeBadge.classList.remove('hidden');
    } else if (paydaySpec.isCustom) {
      const yMeta = getYearPeriodMeta(year, paydaySpec);
      rangeBadge.textContent = `Siklus: ${yMeta.shortRangeLabel}`;
      rangeBadge.classList.remove('hidden');
    } else {
      rangeBadge.classList.add('hidden');
    }
  }

  const fixedSpend = new Array(periods.length).fill(0);
  const periodicSpend = new Array(periods.length).fill(0);
  const dynamicSpend = new Array(periods.length).fill(0);

  periods.forEach((p, idx) => {
    if (!p.isElapsed) {
      fixedSpend[idx] = null;
      periodicSpend[idx] = null;
      dynamicSpend[idx] = null;
      return;
    }

    (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global') : transactions).forEach(tx => {
      if (!tx || !tx.date) return;
      if (!txMatchesPeriod(tx.date, p.key, paydaySpec)) return;

      const amt = parseFloat(tx.amount) || 0;
      const fee = parseFloat(tx.adminFee) || 0;

      if (tx.type === 'expense') {
        const entries = getTxCategoryEntries(tx);
        if (entries.length === 0) {
          dynamicSpend[idx] += amt;
        } else {
          let allocated = 0;
          entries.forEach(en => {
            const cat = resolveEffectiveTxCategory('expense', en.categoryId);
            const cls = cat?.expenseClass || 'dynamic';
            if (cls === 'fixed') fixedSpend[idx] += en.amount;
            else if (cls === 'periodic') periodicSpend[idx] += en.amount;
            else dynamicSpend[idx] += en.amount;
            allocated += en.amount;
          });
          if (amt > allocated) dynamicSpend[idx] += (amt - allocated);
        }
      } else if (tx.type === 'transfer' && fee > 0) {
        dynamicSpend[idx] += fee;
      }
    });
  });

  if (classTrendChartInstance) classTrendChartInstance.destroy();

  const isStackedBar = (trendClassChartType === 'bar');
  const chartTheme = getSafeChartThemeColors();
  const hideExpMoney = isMaskActive(dashPrivacy.expense);

  classTrendChartInstance = new Chart(ctx, {
    type: isStackedBar ? 'bar' : 'line',
    data: {
      labels: periods.map(p => p.label),
      datasets: [
        {
          label: 'Biaya Tetap (Fixed)',
          data: fixedSpend,
          backgroundColor: isStackedBar ? '#6366f1' : 'rgba(99, 102, 241, 0.1)',
          borderColor: '#6366f1',
          fill: !isStackedBar,
          tension: 0.25,
          borderRadius: isStackedBar ? 4 : 0,
          _classKey: 'fixed'
        },
        {
          label: 'Biaya Berkala (Periodic)',
          data: periodicSpend,
          backgroundColor: isStackedBar ? '#f59e0b' : 'rgba(245, 158, 11, 0.1)',
          borderColor: '#f59e0b',
          fill: !isStackedBar,
          tension: 0.25,
          borderRadius: isStackedBar ? 4 : 0,
          _classKey: 'periodic'
        },
        {
          label: 'Biaya Dinamis (Dynamic)',
          data: dynamicSpend,
          backgroundColor: isStackedBar ? '#f43f5e' : 'rgba(244, 63, 94, 0.1)',
          borderColor: '#f43f5e',
          fill: !isStackedBar,
          tension: 0.25,
          borderRadius: isStackedBar ? 4 : 0,
          _classKey: 'dynamic'
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      onClick: (evt) => {
        if (!classTrendChartInstance || periods.length === 0 || typeof showChartDrillDownModal !== 'function') return;

        const buildClassParam = (periodIdx, dsIdx) => {
          const p = periods[periodIdx];
          const ds = classTrendChartInstance.data.datasets[dsIdx];
          if (!p || !ds || !ds._classKey) return null;
          const val = ds.data[periodIdx];
          if (val === null || val === undefined || val <= 0) return null;
          return {
            expenseClass: ds._classKey,
            type: ds._classKey === 'dynamic' ? 'ALL' : 'expense',
            year: trendClassScope === 'yoy' ? p.key : null,
            month: trendClassScope === 'yoy' ? null : p.key,
            useReportingCycle: paydaySpec.isCustom,
            totalAmount: val
          };
        };

        const directHits = classTrendChartInstance.getElementsAtEventForMode(evt, 'nearest', { intersect: true }, true);
        if (directHits && directHits.length > 0) {
          const hit = directHits[0];
          const p = buildClassParam(hit.index, hit.datasetIndex);
          if (p) {
            showChartDrillDownModal(p);
            return;
          }
        }

        const idxHits = classTrendChartInstance.getElementsAtEventForMode(evt, 'index', { intersect: false }, true);
        if (idxHits && idxHits.length > 0) {
          const targetIdx = idxHits[0].index;
          const list = [0, 1, 2].map(dsIdx => buildClassParam(targetIdx, dsIdx)).filter(Boolean);
          if (list.length > 0) {
            showChartDrillDownModal(list.length === 1 ? list[0] : list);
          }
        }
      },
      onHover: (event, chartElement) => {
        if (event?.native?.target) {
          event.native.target.style.cursor = (chartElement && chartElement.length) ? 'pointer' : 'default';
        }
      },
      plugins: {
        legend: {
          position: 'bottom',
          onClick: handleFocusTrendLegendClick,
          onHover: handleFocusTrendLegendHover,
          onLeave: handleFocusTrendLegendLeave,
          labels: { boxWidth: 10, padding: 8, font: { size: 10 }, color: chartTheme.textColor }
        },
        tooltip: {
          callbacks: {
            label: (item) => ` ${item.dataset.label}: ${hideExpMoney ? 'Rp ••••••' : formatCurrency(item.raw)}`
          }
        }
      },
      scales: {
        x: {
          stacked: isStackedBar,
          ticks: { color: chartTheme.textColor },
          grid: { color: chartTheme.gridColor }
        },
        y: {
          stacked: isStackedBar,
          beginAtZero: true,
          ticks: {
            color: chartTheme.textColor,
            callback: (val) => hideExpMoney ? 'Rp •••' : 'Rp ' + Number(val).toLocaleString('id-ID')
          },
          grid: { color: chartTheme.gridColor }
        }
      }
    }
  });
}

// ==================== 4. GRAFIK ANALISA PARAMETER KUSTOM (BIAYA PER UNIT) ====================
let cachedCustomParamSeriesMap = new Map();

function parseNumericCustomParamValue(rawValStr, configuredUnit = '') {
  let str = String(rawValStr ?? '').trim();
  if (!str) return null;

  let detectedUnit = String(configuredUnit || '').trim();
  if (detectedUnit) {
    const escapedUnit = detectedUnit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const suffixRe = new RegExp(`(?:\\s+|/)${escapedUnit}$`, 'i');
    const prefixRe = new RegExp(`^${escapedUnit}\\s+`, 'i');
    str = str.replace(suffixRe, '').replace(prefixRe, '').trim();
  } else {
    const trailMatch = str.match(/^(.+?)\s+([a-zA-Z%°/]{1,15})$/);
    if (trailMatch && !/^(rp|idr)$/i.test(trailMatch[2])) {
      detectedUnit = trailMatch[2];
      str = trailMatch[1].trim();
    }
  }

  // Izinkan hanya format angka murni (dengan Rp/IDR, titik, koma, atau tanda +/-) agar teks seperti "Pertamina 92" tidak salah terbaca
  const strippedCurrency = str.replace(/\b(rp|idr)\b/gi, '').trim();
  if (!/^[-+]?\s*[\d.,]+$/.test(strippedCurrency)) return null;

  const num = typeof parseFlexibleNumber === 'function' ? parseFlexibleNumber(str) : parseFloat(strippedCurrency.replace(',', '.'));
  if (!Number.isFinite(num) || num <= 0) return null;

  return {
    value: num,
    unit: detectedUnit || (/\b(rp|idr)\b/i.test(rawValStr) ? 'Rp' : '')
  };
}

function extractCustomParamSeriesData() {
  const seriesMap = new Map();
  const cpConfigs = (typeof customParameters !== 'undefined' && Array.isArray(customParameters)) ? customParameters : [];

  (typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global') : transactions).forEach(tx => {
    if (!tx || tx.type !== 'expense' || !tx.note || !tx.date) return;
    const txLines = String(tx.note).split(/\r?\n/);
    const parsedParams = [];

    txLines.forEach(line => {
      const match = line.trim().match(/^[•\-*]\s*([^:]+):\s*(.*)$/);
      if (match) {
        parsedParams.push({
          rawName: match[1].trim(),
          rawVal: match[2].trim()
        });
      }
    });

    if (parsedParams.length === 0) return;

    const cleanNoteLines = txLines.filter(l => l.trim() && !/^[•\-*]\s*([^:]+):\s*(.*)$/.test(l.trim()));
    const shortNote = cleanNoteLines.join(' ').trim() || '';

    const entries = typeof getTxCategoryEntries === 'function'
      ? getTxCategoryEntries(tx)
      : [{ categoryId: tx.categoryId, subcategory: tx.subcategory || '', amount: parseFloat(tx.amount) || 0 }];

    parsedParams.forEach(pp => {
      const pNameLower = pp.rawName.toLowerCase();

      // Cocokkan entri kategori/subkategori yang relevan (mendukung transaksi split)
      const matchingEntries = entries.filter(en => {
        const subLower = (en.subcategory || '').trim().toLowerCase();
        return cpConfigs.some(cp =>
          cp.categoryId === en.categoryId &&
          String(cp.subcategory || '').trim().toLowerCase() === subLower &&
          (cp.parameters || []).some(p => (typeof p === 'string' ? p : p.name || '').trim().toLowerCase() === pNameLower)
        );
      });

      const targetEntries = matchingEntries.length > 0 ? matchingEntries : entries;
      const effAmount = targetEntries.reduce((s, en) => s + (parseFloat(en.amount) || 0), 0) || (parseFloat(tx.amount) || 0);
      const refEntry = targetEntries[0] || { categoryId: tx.categoryId, subcategory: tx.subcategory || '' };
      const catObj = categories.find(c => c.id === refEntry.categoryId);
      const catName = catObj ? catObj.name : 'Kategori';
      const subName = (refEntry.subcategory || '').trim() || 'Umum';

      // Cari konfigurasi satuan jika tersedia
      let configuredUnit = '';
      let canonicalParamName = pp.rawName;
      const matchedCfg = cpConfigs.find(cp =>
        cp.categoryId === refEntry.categoryId &&
        String(cp.subcategory || '').trim().toLowerCase() === subName.toLowerCase()
      ) || cpConfigs.find(cp =>
        (cp.parameters || []).some(p => (typeof p === 'string' ? p : p.name || '').trim().toLowerCase() === pNameLower)
      );
      if (matchedCfg) {
        const pDef = (matchedCfg.parameters || []).find(p => (typeof p === 'string' ? p : p.name || '').trim().toLowerCase() === pNameLower);
        if (pDef && typeof pDef !== 'string') {
          configuredUnit = (pDef.unit || '').trim();
          canonicalParamName = (pDef.name || pp.rawName).trim();
        }
      }

      const parsedNum = parseNumericCustomParamValue(pp.rawVal, configuredUnit);
      if (!parsedNum) return;

      const unit = parsedNum.unit || configuredUnit;
      const isDirectPrice = /^(rp|idr)$/i.test(unit) || /^(harga|tarif|biaya|rate|price)\b/i.test(canonicalParamName);
      const isCumulativeMeter = /\b(odometer|odo|stand\s*meter|angka\s*meter|meteran)\b/i.test(canonicalParamName);

      const unitCost = isDirectPrice
        ? parsedNum.value
        : (!isCumulativeMeter && effAmount > 0 ? (effAmount / parsedNum.value) : null);
      const quantity = isDirectPrice
        ? (effAmount > 0 && parsedNum.value > 0 ? (effAmount / parsedNum.value) : null)
        : parsedNum.value;

      if (unitCost === null && quantity === null) return;

      const seriesKey = `${refEntry.categoryId || 'none'}::${subName.toLowerCase()}::${canonicalParamName.toLowerCase()}`;
      if (!seriesMap.has(seriesKey)) {
        seriesMap.set(seriesKey, {
          key: seriesKey,
          catId: refEntry.categoryId || '',
          catName,
          subName,
          paramName: canonicalParamName,
          unit: unit || (isDirectPrice ? 'Rp' : 'Unit'),
          isDirectPrice,
          isCumulativeMeter,
          points: []
        });
      }

      seriesMap.get(seriesKey).points.push({
        txId: tx.id,
        date: tx.date,
        createdAt: Number(tx.createdAt) || 0,
        amount: effAmount,
        rawParamValue: parsedNum.value,
        unitCost,
        quantity,
        note: shortNote || tx.note.split('\n')[0]
      });
    });
  });

  seriesMap.forEach(s => {
    s.points.sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.createdAt - b.createdAt;
    });
    if (s.isCumulativeMeter) {
      for (let i = 0; i < s.points.length; i++) {
        if (i === 0) {
          s.points[i].unitCost = null;
          continue;
        }
        const delta = s.points[i].rawParamValue - s.points[i - 1].rawParamValue;
        s.points[i].unitCost = (delta > 0 && s.points[i].amount > 0) ? (s.points[i].amount / delta) : null;
      }
    }
  });

  cachedCustomParamSeriesMap = seriesMap;
  return seriesMap;
}

function populateCustomParamTrendOptions() {
  const selectEl = document.getElementById('trend-custom-param-select');
  if (!selectEl) return;

  const seriesMap = extractCustomParamSeriesData();
  const prevVal = selectEl.value;
  const list = Array.from(seriesMap.values()).sort((a, b) =>
    b.points.length - a.points.length || a.subName.localeCompare(b.subName, 'id') || a.paramName.localeCompare(b.paramName, 'id')
  );

  if (list.length === 0) {
    selectEl.innerHTML = `<option value="">Belum ada parameter numerik</option>`;
    selectEl.value = '';
    if (typeof syncSearchableSelectDisplay === 'function') {
      syncSearchableSelectDisplay('trend-custom-param-select');
    }
    return;
  }

  selectEl.innerHTML = list.map(s => {
    const unitHint = s.isDirectPrice ? 'Rp' : s.unit;
    const label = `${s.subName} — ${s.paramName}${unitHint ? ` (${unitHint})` : ''} [${s.points.length}x]`;
    return `<option value="${escapeHtml(s.key)}">${escapeHtml(label)}</option>`;
  }).join('');

  if (prevVal && seriesMap.has(prevVal)) {
    selectEl.value = prevVal;
  } else {
    selectEl.value = list[0].key;
  }
  if (typeof syncSearchableSelectDisplay === 'function') {
    syncSearchableSelectDisplay('trend-custom-param-select');
  }
}

function formatParamMetricValue(val, metricMode, unitLabel, masked) {
  if (val === null || val === undefined || isNaN(val)) return '-';
  if (metricMode === 'unit_cost') {
    return masked ? 'Rp ••••••' : formatCurrency(Math.round(val));
  }
  const formattedNum = Number(val).toLocaleString('id-ID', { maximumFractionDigits: 2 });
  return `${formattedNum}${unitLabel ? ' ' + unitLabel : ''}`;
}

function renderCustomParamTrendChart() {
  if (!trendAccordionState.customParam) return;
  const selectEl = document.getElementById('trend-custom-param-select');
  const rangeEl = document.getElementById('trend-custom-param-range');
  const metricEl = document.getElementById('trend-custom-param-metric');
  const canvas = document.getElementById('customParamTrendChart');
  const canvasWrap = document.getElementById('trend-custom-param-canvas-wrap');
  const emptyEl = document.getElementById('trend-custom-param-empty');
  const kpiWrap = document.getElementById('trend-custom-param-kpis');
  if (!canvas || !selectEl) return;

  if (cachedCustomParamSeriesMap.size === 0) {
    populateCustomParamTrendOptions();
  } else {
    extractCustomParamSeriesData();
  }

  const selectedKey = selectEl.value;
  const series = selectedKey ? cachedCustomParamSeriesMap.get(selectedKey) : null;
  const rangeVal = rangeEl?.value || 'ALL';
  const metricVal = metricEl?.value || 'unit_cost';

  if (!series || series.points.length === 0) {
    if (customParamTrendChartInstance) {
      customParamTrendChartInstance.destroy();
      customParamTrendChartInstance = null;
    }
    if (canvasWrap) canvasWrap.classList.add('hidden');
    if (kpiWrap) kpiWrap.classList.add('hidden');
    if (emptyEl) emptyEl.classList.remove('hidden');
    return;
  }

  // Filter rentang waktu
  let points = series.points.slice();
  if (rangeVal === 'year') {
    const curYStr = String(curYear);
    points = points.filter(p => p.date && (typeof isDateInReportingPeriod === 'function' ? isDateInReportingPeriod(p.date, curYStr) : p.date.startsWith(curYStr)));
  } else if (rangeVal === '12m') {
    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - 12);
    const cutoffStr = getLocalDateStr(cutoff);
    points = points.filter(p => p.date && p.date >= cutoffStr);
  }

  points = points.filter(p => {
    const v = metricVal === 'quantity' ? p.quantity : p.unitCost;
    return v !== null && v !== undefined && Number.isFinite(v);
  });

  if (points.length === 0) {
    if (customParamTrendChartInstance) {
      customParamTrendChartInstance.destroy();
      customParamTrendChartInstance = null;
    }
    if (canvasWrap) canvasWrap.classList.add('hidden');
    if (kpiWrap) kpiWrap.classList.add('hidden');
    if (emptyEl) emptyEl.classList.remove('hidden');
    return;
  }

  if (emptyEl) emptyEl.classList.add('hidden');
  if (canvasWrap) canvasWrap.classList.remove('hidden');
  if (kpiWrap) kpiWrap.classList.remove('hidden');

  const isCostMode = (metricVal === 'unit_cost');
  const hideCost = isCostMode && isMaskActive(dashPrivacy.expense);
  const unitDisplay = series.isDirectPrice ? (isCostMode ? 'Rp' : 'Unit') : series.unit;

  const values = points.map(p => isCostMode ? p.unitCost : p.quantity);
  const avgVal = values.reduce((a, b) => a + b, 0) / values.length;
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);

  let deltaText = 'Data tunggal';
  let deltaClass = 'text-slate-600';
  if (values.length >= 2) {
    const lastV = values[values.length - 1];
    const prevV = values[values.length - 2];
    const pct = prevV > 0 ? ((lastV - prevV) / prevV) * 100 : 0;
    const sign = pct > 0 ? '+' : '';
    deltaText = `${sign}${pct.toFixed(1)}%`;
    if (isCostMode) {
      deltaClass = pct > 0.5 ? 'text-rose-600' : (pct < -0.5 ? 'text-emerald-600' : 'text-slate-600');
    } else {
      deltaClass = pct > 0.5 ? 'text-indigo-600' : (pct < -0.5 ? 'text-amber-600' : 'text-slate-600');
    }
  }

  const unitSuffix = isCostMode ? (series.isDirectPrice ? '' : ` / ${unitDisplay}`) : '';
  setText('custom-param-kpi-avg', formatParamMetricValue(avgVal, metricVal, unitDisplay, hideCost) + (hideCost ? '' : unitSuffix));
  setText('custom-param-kpi-min', formatParamMetricValue(minVal, metricVal, unitDisplay, hideCost));
  setText('custom-param-kpi-max', formatParamMetricValue(maxVal, metricVal, unitDisplay, hideCost));
  const deltaEl = document.getElementById('custom-param-kpi-delta');
  if (deltaEl) {
    deltaEl.textContent = deltaText;
    deltaEl.className = `text-sm sm:text-base font-extrabold tabular-nums ${deltaClass}`;
  }
  setText('custom-param-kpi-count', `${points.length} transaksi`);

  const labels = points.map(p => {
    const d = parseLocalDate(p.date);
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: '2-digit' });
  });

  const avgLineData = values.map(() => avgVal);
  const chartTheme = typeof getChartThemeColors === 'function'
    ? getChartThemeColors()
    : { textColor: '#475569', gridColor: 'rgba(148,163,184,0.2)' };

  const primaryColor = isCostMode ? '#6366f1' : '#0d9488';
  const primaryBg = isCostMode ? 'rgba(99, 102, 241, 0.12)' : 'rgba(13, 148, 136, 0.12)';

  if (customParamTrendChartInstance) customParamTrendChartInstance.destroy();
  const ctx = canvas.getContext('2d');

  customParamTrendChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: isCostMode
            ? `Biaya per ${series.isDirectPrice ? series.paramName : unitDisplay}`
            : `${series.paramName} (${unitDisplay})`,
          data: values,
          borderColor: primaryColor,
          backgroundColor: primaryBg,
          fill: true,
          tension: 0.25,
          borderWidth: 2.5,
          pointRadius: 4.5,
          pointHoverRadius: 7,
          pointBackgroundColor: primaryColor
        },
        {
          label: `Rata-rata (${formatParamMetricValue(avgVal, metricVal, unitDisplay, hideCost)})`,
          data: avgLineData,
          borderColor: '#f59e0b',
          borderDash: [5, 5],
          borderWidth: 1.5,
          pointRadius: 0,
          fill: false
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      onClick: (evt, elements) => {
        if (elements && elements.length > 0) {
          const pt = points[elements[0].index];
          if (pt && typeof showChartDrillDownModal === 'function') {
            showChartDrillDownModal({
              date: pt.date,
              type: 'expense',
              category: series.catName,
              subcategory: series.subName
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
          onClick: handleFocusTrendLegendClick,
          onHover: handleFocusTrendLegendHover,
          onLeave: handleFocusTrendLegendLeave,
          labels: { boxWidth: 10, padding: 8, font: { size: 10 }, color: chartTheme.textColor }
        },
        tooltip: {
          callbacks: {
            afterBody: (items) => {
              const first = items && items[0];
              if (!first) return [];
              const pt = points[first.dataIndex];
              if (!pt) return [];
              const qtyText = pt.quantity !== null
                ? `${Number(pt.quantity).toLocaleString('id-ID', { maximumFractionDigits: 2 })} ${series.isDirectPrice ? 'unit' : series.unit}`
                : '-';
              const totalText = isMaskActive(dashPrivacy.expense) ? 'Rp ••••••' : formatCurrency(pt.amount);
              const costText = pt.unitCost !== null
                ? (isMaskActive(dashPrivacy.expense) ? 'Rp ••••••' : `${formatCurrency(Math.round(pt.unitCost))}${series.isDirectPrice ? '' : ' / ' + series.unit}`)
                : '-';
              return [
                `Total Belanja: ${totalText}`,
                `Volume/Unit: ${qtyText}`,
                `Biaya/Unit: ${costText}`,
                pt.note ? `Catatan: ${pt.note.slice(0, 40)}` : ''
              ].filter(Boolean);
            }
          }
        }
      },
      scales: {
        x: {
          ticks: { color: chartTheme.textColor, font: { size: 10 } },
          grid: { color: chartTheme.gridColor }
        },
        y: {
          beginAtZero: false,
          ticks: {
            color: chartTheme.textColor,
            callback: (val) => {
              if (isCostMode) return hideCost ? 'Rp •••' : 'Rp ' + Math.round(Number(val)).toLocaleString('id-ID');
              return Number(val).toLocaleString('id-ID', { maximumFractionDigits: 2 }) + (unitDisplay ? ` ${unitDisplay}` : '');
            }
          },
          grid: { color: chartTheme.gridColor }
        }
      }
    }
  });
}

// ==================== EKSPOR GAMBAR GRAFIK TREN (PNG) ====================
function downloadTrendChartPng(canvasId, filePrefix = 'grafik') {
  const canvas = document.getElementById(canvasId);
  if (!canvas || !canvas.width || !canvas.height) {
    if (typeof showAppToast === 'function') {
      showAppToast('Grafik Belum Tersedia', 'Pastikan bagian grafik sedang terbuka dan memiliki data.', { tone: 'amber', duration: 3500 });
    }
    return false;
  }

  const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  const bgColor = isDark ? '#111c33' : '#ffffff';
  const pad = 24;

  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = canvas.width + pad * 2;
  exportCanvas.height = canvas.height + pad * 2;
  const eCtx = exportCanvas.getContext('2d');
  if (!eCtx) return false;

  eCtx.fillStyle = bgColor;
  eCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
  eCtx.drawImage(canvas, pad, pad);

  const dateStamp = typeof getLocalDateStr === 'function' ? getLocalDateStr() : new Date().toISOString().slice(0, 10);
  const safePrefix = String(filePrefix || 'grafik').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `FinTrack_${safePrefix}_${dateStamp}.png`;

  const dataUrl = exportCanvas.toDataURL('image/png');
  if (typeof NativeBridge !== 'undefined' && NativeBridge.isAndroidNative()) {
    NativeBridge.saveAndShareExportFile(filename, dataUrl, {
      title: `Grafik FinTrack (${filePrefix})`,
      dialogTitle: 'Simpan / Bagikan Gambar Grafik'
    }).then((res) => {
      if (typeof showAppToast === 'function') {
        showAppToast('Gambar Grafik Disimpan', `${filename} disimpan ke ${res?.locationText || 'Documents/FinTrack'}.`, { tone: 'emerald', duration: 4000, dedupeKey: `png-${canvasId}` });
      }
    }).catch((err) => {
      console.error('Gagal simpan PNG grafik di Android:', err);
      if (typeof showAppAlert === 'function') showAppAlert('Gagal menyimpan gambar grafik.');
    });
    return true;
  }

  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  if (typeof showAppToast === 'function') {
    showAppToast('Gambar Grafik Diunduh', `${filename} berhasil disimpan.`, { tone: 'emerald', duration: 3000, dedupeKey: `png-${canvasId}` });
  }
  return true;
}
