// ==================== Recurring Bills, Due Cycles, Notifications (H-1/H-0) & Quick Pay ====================

	// ==================== STATE COLLAPSE & FILTER PENGINGAT ====================
let isRecurringCollapsed = JSON.parse(localStorage.getItem('vf_setting_rec_collapsed') || 'false');

function toggleRecurringCollapse() {
  isRecurringCollapsed = !isRecurringCollapsed;
  localStorage.setItem('vf_setting_rec_collapsed', JSON.stringify(isRecurringCollapsed));
  applyRecurringCollapseUI();
}

function applyRecurringCollapseUI() {
  if (typeof syncSettingCardCollapseState === 'function') {
    syncSettingCardCollapseState('setting-recurring-body', 'icon-chevron-rec-setting', 'header-recurring-setting', isRecurringCollapsed);
    return;
  }
  const body = document.getElementById('setting-recurring-body');
  const icon = document.getElementById('icon-chevron-rec-setting');
  if (!body) return;

  if (isRecurringCollapsed) {
    body.classList.add('hidden');
    if (icon) icon.setAttribute('data-lucide', 'chevron-down');
  } else {
    body.classList.remove('hidden');
    if (icon) icon.setAttribute('data-lucide', 'chevron-up');
  }
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function clearRecurringSearch() {
  setVal('rec-search-input', '');
  const btn = document.getElementById('rec-search-clear');
  if (btn) btn.classList.add('hidden');
  renderRecurringBillsWidget();
}

function resetRecurringFilterAndSort() {
  setVal('rec-search-input', '');
  const btn = document.getElementById('rec-search-clear');
  if (btn) btn.classList.add('hidden');
  setVal('rec-filter-cycle', 'ALL'); // Reset filter siklus
  setVal('rec-sort', 'due-asc');
  renderRecurringBillsWidget();
}

function resolveRecurringCycleInfo(item) {
  if (!item || typeof item !== 'object') {
    return { cycleType: 'days', validityDays: 28, dueDay: 0, dueMonth: 0, cycleInterval: 1 };
  }
  const hasDueMonth = parseInt(item.dueMonth) > 0;
  const hasDueDay = parseInt(item.dueDay) > 0;
  const hasDays = parseInt(item.validityDays) > 0;

  let cycleType = item.cycleType;
  if (cycleType !== 'days' && cycleType !== 'monthly' && cycleType !== 'yearly' && cycleType !== 'once') {
    if (hasDueMonth) cycleType = 'yearly';
    else if (hasDueDay && !hasDays) cycleType = 'monthly';
    else cycleType = 'days';
  }

  const parsedInterval = parseInt(item.cycleInterval);
  const cycleInterval = (!isNaN(parsedInterval) && parsedInterval >= 1) ? parsedInterval : 1;

  if (cycleType === 'once') {
    return {
      cycleType: 'once',
      validityDays: 0,
      dueDay: 0,
      dueMonth: 0,
      cycleInterval: 1
    };
  }

  if (cycleType === 'yearly') {
    const lpParts = String(item.lastPaidDate || '').split('-').map(Number);
    const m = parseInt(item.dueMonth);
    const d = parseInt(item.dueDay);
    return {
      cycleType: 'yearly',
      validityDays: 0,
      dueMonth: (!isNaN(m) && m >= 1 && m <= 12) ? m : (lpParts[1] || (new Date().getMonth() + 1)),
      dueDay: (!isNaN(d) && d >= 1 && d <= 31) ? d : (lpParts[2] || 25),
      cycleInterval
    };
  }

  if (cycleType === 'monthly') {
    const d = parseInt(item.dueDay);
    return {
      cycleType: 'monthly',
      validityDays: 0,
      dueMonth: 0,
      dueDay: (!isNaN(d) && d >= 1 && d <= 31) ? d : 25,
      cycleInterval
    };
  }

  const v = parseInt(item.validityDays);
  return {
    cycleType: 'days',
    validityDays: (!isNaN(v) && v >= 1) ? v : 28,
    dueDay: 0,
    dueMonth: 0,
    cycleInterval: 1
  };
}

function calcDueDateStr(itemOrLastPaid, validityDays = 28, cycleType = 'days', dueDay = 25, cycleInterval = 1, dueMonth = 1) {
  const d = calcDueDate(itemOrLastPaid, validityDays, cycleType, dueDay, cycleInterval, dueMonth);
  return getLocalDateStr(d);
}

// ==================== B2: RINGKASAN KEWAJIBAN TAGIHAN BULAN BERJALAN ====================
function getCurrentMonthBillObligationSummary(referenceMonthStr = null) {
  const activeMonthStr = typeof getCurrentReportingMonthStr === 'function'
    ? getCurrentReportingMonthStr()
    : `${curYear}-${curMonth}`;
  const targetMonth = (typeof referenceMonthStr === 'string' && /^\d{4}-\d{2}$/.test(referenceMonthStr))
    ? referenceMonthStr
    : activeMonthStr;
  const isCurrentPeriod = (targetMonth === activeMonthStr);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const items = [];
  let overdueCount = 0;
  let overdueTotal = 0;

  (recurringBills || []).forEach(bill => {
    const resolved = resolveRecurringCycleInfo(bill);
    const dueDateStr = bill.customDueDate || calcDueDateStr(
      bill.lastPaidDate,
      resolved.validityDays,
      resolved.cycleType,
      resolved.dueDay,
      resolved.cycleInterval,
      resolved.dueMonth
    );
    if (!dueDateStr) return;
    const dueDate = parseLocalDate(dueDateStr);
    const diffDays = Math.round((dueDate.getTime() - today.getTime()) / 86400000);
    const inPeriod = typeof isDateInReportingPeriod === 'function'
      ? isDateInReportingPeriod(dueDateStr, targetMonth)
      : dueDateStr.startsWith(targetMonth);
    const isOverdue = isCurrentPeriod && diffDays < 0;
    if (!inPeriod && !isOverdue) return;
    const amt = parseFloat(bill.amount) || 0;
    if (amt <= 0) return;
    if (isOverdue) {
      overdueCount++;
      overdueTotal += amt;
    }
    items.push({
      id: bill.id,
      name: bill.name,
      amount: amt,
      dueDateStr,
      dueDate,
      diffDays,
      isOverdue
    });
  });

  items.sort((a, b) => a.dueDateStr.localeCompare(b.dueDateStr));
  const totalDue = items.reduce((s, it) => s + it.amount, 0);
  return {
    monthPrefix: targetMonth,
    totalDue,
    count: items.length,
    overdueCount,
    overdueTotal,
    items
  };
}

// ==================== SISTEM TIGA BASIS REMINDER (HARI, BULANAN & TAHUNAN DENGAN INTERVAL) ====================
function onRecDueDayInput() {
  updateRecDeadlineDisplay();
}

// Menghitung tanggal jatuh tempo (mendukung siklus hari, bulanan per N bulan, dan tahunan per N tahun)
function calcDueDate(itemOrLastPaid, validityDays = 28, cycleType = 'days', dueDay = 25, cycleInterval = 1, dueMonth = 1) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let lastPaidDateStr = '';
  let type = cycleType;
  let targetDueDay = parseInt(dueDay) || 25;
  let targetDueMonth = parseInt(dueMonth) || (today.getMonth() + 1);
  let days = parseInt(validityDays) || 28;
  let interval = Math.max(1, parseInt(cycleInterval) || 1);

  if (typeof itemOrLastPaid === 'object' && itemOrLastPaid !== null) {
    lastPaidDateStr = itemOrLastPaid.lastPaidDate;
    const resolved = resolveRecurringCycleInfo(itemOrLastPaid);
    type = resolved.cycleType;
    targetDueDay = resolved.dueDay;
    targetDueMonth = resolved.dueMonth;
    days = resolved.validityDays;
    interval = resolved.cycleInterval;
  } else {
    lastPaidDateStr = itemOrLastPaid;
  }

  if (type === 'once') {
    if (typeof itemOrLastPaid === 'object' && itemOrLastPaid !== null && itemOrLastPaid.customDueDate) {
      return parseLocalDate(itemOrLastPaid.customDueDate);
    }
    return lastPaidDateStr ? parseLocalDate(lastPaidDateStr) : today;
  }

  // KASUS 1: BERBASIS TAHUNAN (TANGGAL & BULAN TERTENTU, ULANGI SETIAP N TAHUN)
  if (type === 'yearly') {
    const mIdx = Math.min(11, Math.max(0, targetDueMonth - 1));
    const safeDay = Math.min(31, Math.max(1, targetDueDay));

    if (lastPaidDateStr) {
      const lpDate = parseLocalDate(lastPaidDateStr);
      let y = lpDate.getFullYear();
      const dayInLpYear = Math.min(safeDay, new Date(y, mIdx + 1, 0).getDate());
      const dueInLpYear = new Date(y, mIdx, dayInLpYear);
      dueInLpYear.setHours(0, 0, 0, 0);

      // Jika pembayaran terakhir sudah dilakukan pada/dekat jatuh tempo tahun tersebut (maks 30 hari sebelumnya atau sesudahnya)
      const threshold = new Date(dueInLpYear);
      threshold.setDate(threshold.getDate() - 30);
      if (lpDate >= threshold) {
        y += interval;
      }

      const finalDay = Math.min(safeDay, new Date(y, mIdx + 1, 0).getDate());
      const res = new Date(y, mIdx, finalDay);
      res.setHours(0, 0, 0, 0);
      return res;
    }

    let y = today.getFullYear();
    const dayThisYear = Math.min(safeDay, new Date(y, mIdx + 1, 0).getDate());
    const cand = new Date(y, mIdx, dayThisYear);
    cand.setHours(0, 0, 0, 0);
    if (cand < today) {
      y += 1;
    }
    const finalDay = Math.min(safeDay, new Date(y, mIdx + 1, 0).getDate());
    const res = new Date(y, mIdx, finalDay);
    res.setHours(0, 0, 0, 0);
    return res;
  }

  // KASUS 2: BERBASIS BULANAN (TANGGAL TERTENTU, ULANGI SETIAP N BULAN)
  if (type === 'monthly') {
    const safeDay = Math.min(31, Math.max(1, targetDueDay));

    if (lastPaidDateStr) {
      const lpDate = parseLocalDate(lastPaidDateStr);
      let y = lpDate.getFullYear();
      let m = lpDate.getMonth();
      const dayInLpMonth = Math.min(safeDay, new Date(y, m + 1, 0).getDate());

      // Jika transaksi terakhir dibayar di bulan tersebut mendekati/setelah tanggal jatuh tempo,
      // majukan ke siklus berikutnya (+ interval bulan)
      if (lpDate.getDate() >= (dayInLpMonth - 7)) {
        m += interval;
      }

      const base = new Date(y, m, 1);
      const finalDay = Math.min(safeDay, new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate());
      const res = new Date(base.getFullYear(), base.getMonth(), finalDay);
      res.setHours(0, 0, 0, 0);
      return res;
    }

    let y = today.getFullYear();
    let m = today.getMonth();
    const dayThisMonth = Math.min(safeDay, new Date(y, m + 1, 0).getDate());
    const cand = new Date(y, m, dayThisMonth);
    cand.setHours(0, 0, 0, 0);
    if (cand < today) {
      m += 1;
    }
    const base = new Date(y, m, 1);
    const finalDay = Math.min(safeDay, new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate());
    const res = new Date(base.getFullYear(), base.getMonth(), finalDay);
    res.setHours(0, 0, 0, 0);
    return res;
  }

  // KASUS 3: BERBASIS SIKLUS HARI
  if (!lastPaidDateStr) return today;
  const d = parseLocalDate(lastPaidDateStr);
  d.setDate(d.getDate() + days);
  return d;
}

// Memajukan jadwal jatuh tempo tagihan secara presisi saat transaksi pembayaran dicatat
function advanceRecurringBillSchedule(bill, txDateStr, txAmount = null, txAccountId = null) {
  if (!bill) return { removed: false };
  const resolved = resolveRecurringCycleInfo(bill);
  const prevDueStr = bill.customDueDate || calcDueDateStr(
    bill.lastPaidDate,
    resolved.validityDays,
    resolved.cycleType,
    resolved.dueDay,
    resolved.cycleInterval,
    resolved.dueMonth
  );

  // Tutup toast pengingat jika masih tampil di layar
  try {
    const targetToastKey = `rec-${String(bill.id)}`;
    document.querySelectorAll('[data-toast-key]').forEach(el => {
      if (el.getAttribute('data-toast-key') === targetToastKey) el.remove();
    });
  } catch (_) {}

  // Tagihan 1 Kali Saja: langsung hapus dari daftar reminder setelah dibayar
  if (resolved.cycleType === 'once') {
    const removedId = String(bill.id);
    const removedName = bill.name;
    recurringBills = recurringBills.filter(r => String(r.id) !== removedId);
    try {
      const log = loadRecurringNotifLog();
      if (log[removedId]) {
        delete log[removedId];
        saveRecurringNotifLog(log);
      }
    } catch (_) {}
    return { removed: true, id: removedId, name: removedName };
  }

  bill.lastPaidDate = txDateStr;
  bill.lastPaidDueDate = prevDueStr;
  bill.lastPaidAt = Date.now();
  if (txAmount !== null && !isNaN(parseFloat(txAmount))) {
    bill.lastPaidAmount = parseFloat(txAmount);
  }
  if (txAccountId && typeof accounts !== 'undefined' && Array.isArray(accounts) && accounts.some(a => String(a.id) === String(txAccountId))) {
    bill.lastPaidAccountId = String(txAccountId);
  }

  const txD = parseLocalDate(txDateStr);

  if (resolved.cycleType === 'monthly') {
    const baseDue = prevDueStr ? parseLocalDate(prevDueStr) : txD;
    let targetYear = baseDue.getFullYear();
    let targetMonth = baseDue.getMonth() + resolved.cycleInterval;
    let nextDue = new Date(targetYear, targetMonth, 1);
    let finalDay = Math.min(resolved.dueDay, new Date(nextDue.getFullYear(), nextDue.getMonth() + 1, 0).getDate());
    nextDue = new Date(nextDue.getFullYear(), nextDue.getMonth(), finalDay);
    nextDue.setHours(0, 0, 0, 0);

    let guard = 0;
    while (nextDue <= txD && guard < 120) {
      targetMonth += resolved.cycleInterval;
      const stepBase = new Date(targetYear, targetMonth, 1);
      finalDay = Math.min(resolved.dueDay, new Date(stepBase.getFullYear(), stepBase.getMonth() + 1, 0).getDate());
      nextDue = new Date(stepBase.getFullYear(), stepBase.getMonth(), finalDay);
      nextDue.setHours(0, 0, 0, 0);
      guard++;
    }

    bill.customDueDate = getLocalDateStr(nextDue);
    return { removed: false, id: bill.id, name: bill.name, customDueDate: bill.customDueDate };
  }

  if (resolved.cycleType === 'yearly') {
    const baseDue = prevDueStr ? parseLocalDate(prevDueStr) : txD;
    const mIdx = Math.min(11, Math.max(0, resolved.dueMonth - 1));
    let targetYear = baseDue.getFullYear() + resolved.cycleInterval;
    let finalDay = Math.min(resolved.dueDay, new Date(targetYear, mIdx + 1, 0).getDate());
    let nextDue = new Date(targetYear, mIdx, finalDay);
    nextDue.setHours(0, 0, 0, 0);

    let guard = 0;
    while (nextDue <= txD && guard < 50) {
      targetYear += resolved.cycleInterval;
      finalDay = Math.min(resolved.dueDay, new Date(targetYear, mIdx + 1, 0).getDate());
      nextDue = new Date(targetYear, mIdx, finalDay);
      nextDue.setHours(0, 0, 0, 0);
      guard++;
    }

    bill.customDueDate = getLocalDateStr(nextDue);
    return { removed: false, id: bill.id, name: bill.name, customDueDate: bill.customDueDate };
  }

  // Siklus Harian:
  // - Jika dibayar sebelum/tepat deadline: maju dari deadline sebelumnya + masa berlaku hari
  // - Jika pembayaran terlewat dari deadline: maju dari tanggal pembayaran + masa berlaku hari
  const prevDueD = prevDueStr ? parseLocalDate(prevDueStr) : null;
  if (prevDueD) prevDueD.setHours(0, 0, 0, 0);
  const txDay = new Date(txD.getTime());
  txDay.setHours(0, 0, 0, 0);

  const baseDate = (prevDueD && txDay <= prevDueD) ? prevDueD : txDay;
  const nextDaysDue = new Date(baseDate.getTime());
  nextDaysDue.setDate(nextDaysDue.getDate() + resolved.validityDays);
  nextDaysDue.setHours(0, 0, 0, 0);
  bill.customDueDate = getLocalDateStr(nextDaysDue);
  return { removed: false, id: bill.id, name: bill.name, customDueDate: bill.customDueDate };
}

function onRecValidityDaysInput() {
  updateRecDeadlineDisplay();
}

function onRecCycleChoiceChange(val) {
  const secDays = document.getElementById('rec-form-section-days');
  const secMonthly = document.getElementById('rec-form-section-monthly');
  const secYearly = document.getElementById('rec-form-section-yearly');
  const secOnce = document.getElementById('rec-form-section-once');
  const lastPaidWrap = document.getElementById('rec-last-paid-wrap');
  const datesGrid = document.getElementById('rec-dates-grid');
  const nextDueLabel = document.getElementById('rec-next-due-label');
  const nextDueHint = document.getElementById('rec-next-due-hint');

  if (secDays) secDays.classList.toggle('hidden', val !== 'days');
  if (secMonthly) secMonthly.classList.toggle('hidden', val !== 'monthly');
  if (secYearly) secYearly.classList.toggle('hidden', val !== 'yearly');
  if (secOnce) secOnce.classList.toggle('hidden', val !== 'once');

  const isOnce = val === 'once';
  if (lastPaidWrap) lastPaidWrap.classList.toggle('hidden', isOnce);
  if (datesGrid) {
    datesGrid.classList.toggle('sm:grid-cols-2', !isOnce);
    datesGrid.classList.toggle('sm:grid-cols-1', isOnce);
  }
  if (nextDueLabel) nextDueLabel.textContent = isOnce ? 'Tanggal Jatuh Tempo *' : 'Deadline Berikutnya';
  if (nextDueHint) nextDueHint.textContent = isOnce ? 'Kartu otomatis dihapus setelah dibayar' : 'Dapat disesuaikan manual bila perlu';

  if (val === 'monthly') {
    const mInterval = document.getElementById('rec-monthly-interval');
    if (mInterval && (!mInterval.value || parseInt(mInterval.value) < 1)) mInterval.value = '1';
  } else if (val === 'yearly') {
    const yInterval = document.getElementById('rec-yearly-interval');
    const yMonth = document.getElementById('rec-yearly-month');
    const yDay = document.getElementById('rec-yearly-day');
    if (yInterval && (!yInterval.value || parseInt(yInterval.value) < 1)) yInterval.value = '1';
    const lastPaid = document.getElementById('rec-last-paid')?.value;
    if (lastPaid) {
      const parts = lastPaid.split('-').map(Number);
      if (yMonth && (!yMonth.value || yMonth.value === '')) yMonth.value = String(parts[1] || (new Date().getMonth() + 1));
      if (yDay && !yDay.value) yDay.value = String(parts[2] || new Date().getDate());
    } else {
      if (yMonth && !yMonth.value) yMonth.value = String(new Date().getMonth() + 1);
    }
  } else if (val === 'once') {
    const dueInput = document.getElementById('rec-next-due');
    if (dueInput && !dueInput.value) {
      dueInput.value = getLocalDateStr();
    }
  }

  updateRecDeadlineDisplay();
}

function updateRecDeadlineDisplay() {
  const cycleChoice = document.querySelector('input[name="rec-cycle-choice"]:checked')?.value || 'days';
  const lastPaid = document.getElementById('rec-last-paid')?.value || '';
  const dueInput = document.getElementById('rec-next-due');
  const nextDueWrap = document.getElementById('rec-next-due-wrap');
  if (!dueInput) return;

  if (cycleChoice === 'once') {
    if (nextDueWrap) nextDueWrap.classList.remove('hidden');
    if (!dueInput.value) dueInput.value = getLocalDateStr();
    return;
  }

  if (cycleChoice === 'yearly') {
    const dueDay = parseInt(document.getElementById('rec-yearly-day')?.value);
    const dueMonth = parseInt(document.getElementById('rec-yearly-month')?.value);
    const interval = Math.max(1, parseInt(document.getElementById('rec-yearly-interval')?.value) || 1);
    if (!dueDay || isNaN(dueDay) || dueDay < 1 || !dueMonth || isNaN(dueMonth)) {
      dueInput.value = '';
    } else {
      if (nextDueWrap) nextDueWrap.classList.remove('hidden');
      dueInput.value = calcDueDateStr(lastPaid, 0, 'yearly', dueDay, interval, dueMonth);
    }
  } else if (cycleChoice === 'monthly') {
    const dueDay = parseInt(document.getElementById('rec-due-day')?.value);
    const interval = Math.max(1, parseInt(document.getElementById('rec-monthly-interval')?.value) || 1);
    if (!dueDay || isNaN(dueDay) || dueDay < 1) {
      dueInput.value = '';
    } else {
      if (nextDueWrap) nextDueWrap.classList.remove('hidden');
      dueInput.value = calcDueDateStr(lastPaid, 0, 'monthly', dueDay, interval, 0);
    }
  } else {
    const days = parseInt(document.getElementById('rec-validity-days')?.value);
    if (!lastPaid || isNaN(days) || days <= 0) {
      dueInput.value = '';
    } else {
      if (nextDueWrap) nextDueWrap.classList.remove('hidden');
      dueInput.value = calcDueDateStr(lastPaid, days, 'days', 0, 1, 0);
    }
  }
}

// ==================== TOGGLE NOTIFIKASI LANGSUNG DARI KARTU ====================
function toggleRecurringNotification(id, event) {
  if (event) event.stopPropagation();
  const item = recurringBills.find(r => String(r.id) === String(id));
  if (!item) return;

  item.notify = !item.notify;

  persistState(true);
  renderRecurringBillsWidget();

  // Minta izin notifikasi jika baru diaktifkan lalu langsung cek pengingat & perbarui jadwal native Android
  if (item.notify) {
    const checkOpts = { forceBillId: item.id };
    if (typeof NativeBridge !== 'undefined' && NativeBridge.isAndroidNative()) {
      NativeBridge.ensureNativeNotificationPermission(true).then(() => {
        NativeBridge.scheduleNotificationSync(200);
        checkDueRecurringNotifications(checkOpts);
      }).catch(() => {
        checkDueRecurringNotifications(checkOpts);
      });
    } else if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().then(() => {
        checkDueRecurringNotifications(checkOpts);
      }).catch(() => {
        checkDueRecurringNotifications(checkOpts);
      });
    } else {
      checkDueRecurringNotifications(checkOpts);
    }
  } else if (typeof NativeBridge !== 'undefined' && NativeBridge.isAndroidNative()) {
    NativeBridge.scheduleNotificationSync(200);
  }
}

let recurringViewMode = (localStorage.getItem('vf_setting_rec_view_mode') === 'calendar') ? 'calendar' : 'cards';
let recCalendarMonth = `${curYear}-${curMonth}`;

function setRecurringViewMode(mode) {
  recurringViewMode = mode === 'calendar' ? 'calendar' : 'cards';
  try { localStorage.setItem('vf_setting_rec_view_mode', recurringViewMode); } catch (_) {}
  renderRecurringBillsWidget();
}

function refreshVisibleRecurringCalendars() {
  if (recurringViewMode === 'calendar') {
    renderRecurringCalendarView('rec-calendar-container');
  }
  const modalEl = document.getElementById('reminder-calendar-modal');
  if (modalEl && !modalEl.classList.contains('hidden')) {
    renderRecurringCalendarView('rec-calendar-modal-body');
  }
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function stepRecCalendarMonth(delta) {
  const parts = String(recCalendarMonth || `${curYear}-${curMonth}`).split('-').map(Number);
  const d = new Date(parts[0] || curYear, (parts[1] || 1) - 1 + delta, 1);
  recCalendarMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  refreshVisibleRecurringCalendars();
}

function resetRecCalendarMonth() {
  recCalendarMonth = `${curYear}-${curMonth}`;
  refreshVisibleRecurringCalendars();
}

function openReminderCalendarShortcut() {
  recCalendarMonth = `${curYear}-${curMonth}`;
  renderRecurringCalendarView('rec-calendar-modal-body');
  openModal('reminder-calendar-modal');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function getRecurringOccurrencesForMonth(yearMonth) {
  const parts = String(yearMonth || `${curYear}-${curMonth}`).split('-').map(Number);
  const calY = parts[0] || curYear;
  const calM = parts[1] || parseInt(curMonth); // 1..12
  const daysInMonth = new Date(calY, calM, 0).getDate();
  const calMonthsTotal = calY * 12 + (calM - 1);

  const occurrencesByDate = {};
  const todayStr = getLocalDateStr();
  const todayDate = parseLocalDate(todayStr);

  (recurringBills || []).forEach(bill => {
    const resolved = resolveRecurringCycleInfo(bill);
    const activeDueStr = bill.customDueDate || calcDueDateStr(
      bill.lastPaidDate,
      resolved.validityDays,
      resolved.cycleType,
      resolved.dueDay,
      resolved.cycleInterval,
      resolved.dueMonth
    );
    const activeDueDate = parseLocalDate(activeDueStr);
    const dueMonthsTotal = activeDueDate.getFullYear() * 12 + activeDueDate.getMonth();
    const matchedDays = new Set();

    // Selalu masukkan tanggal jatuh tempo aktif jika berada di bulan kalender terpilih
    if (activeDueStr && activeDueStr.startsWith(yearMonth)) {
      matchedDays.add(activeDueDate.getDate());
    }
    // Sertakan juga jatuh tempo yang baru saja dibayar pada bulan kalender terpilih agar status Terbayar tetap terlihat
    if (bill.lastPaidDueDate && String(bill.lastPaidDueDate).startsWith(yearMonth)) {
      matchedDays.add(parseLocalDate(bill.lastPaidDueDate).getDate());
    }

    if (resolved.cycleType === 'monthly') {
      const monthDiff = calMonthsTotal - dueMonthsTotal;
      if (monthDiff >= 0 && monthDiff % resolved.cycleInterval === 0) {
        matchedDays.add(Math.min(resolved.dueDay, daysInMonth));
      }
    } else if (resolved.cycleType === 'yearly') {
      if (calM === resolved.dueMonth) {
        const yearDiff = calY - activeDueDate.getFullYear();
        if (yearDiff >= 0 && yearDiff % resolved.cycleInterval === 0) {
          matchedDays.add(Math.min(resolved.dueDay, daysInMonth));
        }
      }
    } else if (resolved.cycleType === 'days') {
      // Siklus hari: proyeksikan setiap validityDays ke dalam bulan terpilih
      let probe = new Date(activeDueDate.getTime());
      const monthStart = new Date(calY, calM - 1, 1);
      const monthEnd = new Date(calY, calM - 1, daysInMonth);
      let guard = 0;
      while (probe < monthStart && guard < 120) {
        probe.setDate(probe.getDate() + resolved.validityDays);
        guard++;
      }
      while (probe <= monthEnd && guard < 240) {
        if (probe >= monthStart) matchedDays.add(probe.getDate());
        probe.setDate(probe.getDate() + resolved.validityDays);
        guard++;
      }
    }

    matchedDays.forEach(dayNum => {
      const dateStr = `${calY}-${String(calM).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      if (!occurrencesByDate[dateStr]) occurrencesByDate[dateStr] = [];
      const isActiveDue = dateStr === activeDueStr;
      const isPaidDate = Boolean(bill.lastPaidDueDate && bill.lastPaidDueDate === dateStr && bill.lastPaidDueDate !== activeDueStr);
      const cellDate = parseLocalDate(dateStr);
      const diffDays = Math.round((cellDate.getTime() - todayDate.getTime()) / 86400000);

      let status = 'upcoming';
      if (isPaidDate) {
        status = 'paid';
      } else if (isActiveDue && diffDays <= 0) {
        status = 'overdue';
      } else if (isActiveDue && diffDays >= 1 && diffDays <= 3) {
        status = 'soon';
      } else if (!isActiveDue) {
        status = 'projected';
      }

      occurrencesByDate[dateStr].push({
        bill,
        dateStr,
        dayNum,
        diffDays,
        amount: parseFloat(bill.amount) || 0,
        status,
        isActiveDue
      });
    });
  });

  return { calY, calM, daysInMonth, occurrencesByDate };
}

let activeRecCalSelectedDate = {};

function selectRecCalMobileDay(targetContainerId, dateStr) {
  activeRecCalSelectedDate[targetContainerId] =
    activeRecCalSelectedDate[targetContainerId] === dateStr ? '' : dateStr;
  renderRecurringCalendarView(targetContainerId);
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function renderRecurringCalendarView(targetContainerId = 'rec-calendar-container') {
  const container = document.getElementById(targetContainerId);
  if (!container) return;

  const isModal = targetContainerId === 'rec-calendar-modal-body';
  const { calY, calM, daysInMonth, occurrencesByDate } = getRecurringOccurrencesForMonth(recCalendarMonth);
  const monthLabel = `${monthNamesID[Math.max(0, Math.min(11, calM - 1))]} ${calY}`;
  const monthLabelShort = `${monthShortID[Math.max(0, Math.min(11, calM - 1))]} ${calY}`;
  const billsMasked = typeof isBillsHidden !== 'undefined' && Boolean(isBillsHidden);
  const fmtAmt = (v) => typeof formatMoneyDisplay === 'function'
    ? formatMoneyDisplay(v, billsMasked)
    : (billsMasked ? 'Rp ••••••' : formatCurrency(v));
  const fmtCompactMobile = (v) => {
    if (billsMasked) return '••••';
    const n = Math.round(Number(v) || 0);
    if (n >= 1000000) {
      const m = (n / 1000000);
      return `Rp${Number.isInteger(m) ? m : m.toFixed(1).replace(/\.0$/, '')}jt`;
    }
    if (n >= 1000) {
      const k = Math.round(n / 1000);
      return `Rp${k}rb`;
    }
    return `Rp${n}`;
  };
  const todayStr = getLocalDateStr();

  // Hitung total minggu 1..4/5 (berdasarkan blok kalender tgl 1-7, 8-14, 15-21, 22-akhir)
  const weeks = [
    { shortLabel: 'M1', label: 'Minggu 1 (Tgl 1–7)', start: 1, end: 7, total: 0, count: 0 },
    { shortLabel: 'M2', label: 'Minggu 2 (Tgl 8–14)', start: 8, end: 14, total: 0, count: 0 },
    { shortLabel: 'M3', label: 'Minggu 3 (Tgl 15–21)', start: 15, end: 21, total: 0, count: 0 },
    { shortLabel: 'M4', label: `Minggu 4 (Tgl 22–${daysInMonth})`, start: 22, end: daysInMonth, total: 0, count: 0 }
  ];

  let monthTotal = 0;
  let monthCount = 0;
  Object.keys(occurrencesByDate).forEach(dateStr => {
    const dayNum = parseInt(dateStr.split('-')[2]) || 1;
    const wk = weeks.find(w => dayNum >= w.start && dayNum <= w.end) || weeks[3];
    occurrencesByDate[dateStr].forEach(ev => {
      if (ev.status !== 'paid') {
        monthTotal += ev.amount;
        wk.total += ev.amount;
      }
      monthCount++;
      wk.count++;
    });
  });

  const peakWeek = [...weeks].sort((a, b) => b.total - a.total)[0];
  const hasPeak = peakWeek && peakWeek.total > 0;

  let selectedDate = activeRecCalSelectedDate[targetContainerId] || '';
  if (selectedDate && !selectedDate.startsWith(recCalendarMonth)) {
    selectedDate = '';
    activeRecCalSelectedDate[targetContainerId] = '';
  }
  const selectedEvents = selectedDate ? (occurrencesByDate[selectedDate] || []) : [];

  // Offset hari pertama bulan (Senin=0 .. Minggu=6) — selaras dengan Kalender Analisa
  const firstJsDay = new Date(calY, calM - 1, 1).getDay(); // 0=Min .. 6=Sab
  const startOffset = (firstJsDay + 6) % 7;

  const cellHeightClass = isModal ? 'h-9 sm:h-auto sm:min-h-[82px]' : 'h-11 sm:h-auto sm:min-h-[90px]';
  let cellsHtml = '';
  for (let i = 0; i < startOffset; i++) {
    cellsHtml += `<div class="${cellHeightClass} rounded-lg sm:rounded-xl bg-slate-50/30 border border-slate-100/70"></div>`;
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${calY}-${String(calM).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const events = occurrencesByDate[dateStr] || [];
    const isToday = dateStr === todayStr;
    const isSelected = dateStr === selectedDate;
    const dayOfWeek = (startOffset + (day - 1)) % 7; // 5=Sabtu, 6=Minggu
    const isSaturday = dayOfWeek === 5;
    const isSunday = dayOfWeek === 6;

    const hasOverdue = events.some(e => e.status === 'overdue');
    const hasSoon = !hasOverdue && events.some(e => e.status === 'soon');
    const hasPaid = !hasOverdue && !hasSoon && events.some(e => e.status === 'paid');
    const daySum = events.reduce((s, e) => s + e.amount, 0);

    // Gaya dasar identik dengan kalender di menu Analisa + highlight status jatuh tempo / terbayar
    let cellStyleClass = '';
    if (hasOverdue) {
      cellStyleClass = 'bg-rose-100/80 border-rose-300 text-rose-950 shadow-2xs';
    } else if (hasSoon) {
      cellStyleClass = 'bg-amber-100/80 border-amber-300 text-amber-950 shadow-2xs';
    } else if (hasPaid) {
      cellStyleClass = 'bg-emerald-50/80 border-emerald-300 text-emerald-950 shadow-2xs';
    } else if (events.length > 0) {
      if (isSunday) cellStyleClass = 'bg-rose-50/70 border-rose-200 text-rose-900 shadow-2xs';
      else if (isSaturday) cellStyleClass = 'bg-blue-50/70 border-blue-200 text-blue-900 shadow-2xs';
      else cellStyleClass = 'bg-white border-slate-200 text-slate-800 shadow-2xs';
    } else {
      if (isSunday) cellStyleClass = 'bg-rose-50/40 border-rose-100/70 text-rose-500/80';
      else if (isSaturday) cellStyleClass = 'bg-blue-50/40 border-blue-100/70 text-blue-500/80';
      else cellStyleClass = 'bg-slate-50/60 border-slate-100 text-slate-400';
    }

    const dayNumClass = isToday
      ? 'text-emerald-700 font-extrabold'
      : (hasOverdue ? 'text-rose-900 font-extrabold' : (hasSoon ? 'text-amber-900 font-extrabold' : (hasPaid ? 'text-emerald-800 font-extrabold' : (isSunday ? 'text-rose-600' : (isSaturday ? 'text-blue-600' : 'text-slate-700')))));

    const mobileDotColor = hasOverdue
      ? 'bg-rose-600'
      : (hasSoon ? 'bg-amber-500' : (hasPaid ? 'bg-emerald-600' : 'bg-indigo-500'));

    const mobileInteractiveAttr = events.length > 0
      ? `onclick="if(window.innerWidth<640){selectRecCalMobileDay('${targetContainerId}','${dateStr}')}"`
      : '';

    cellsHtml += `
      <div ${mobileInteractiveAttr} class="${cellHeightClass} p-1 sm:p-1.5 rounded-lg sm:rounded-xl border transition flex flex-col justify-between ${cellStyleClass} ${isToday ? 'ring-2 ring-emerald-500' : ''} ${isSelected ? 'ring-2 ring-indigo-500 sm:ring-0' : ''} ${events.length > 0 ? 'cursor-pointer sm:cursor-default' : ''}">
        <!-- Mobile Compact Cell (< sm) -->
        <div class="flex sm:hidden flex-col items-center justify-center h-full leading-none gap-0.5">
          <span class="text-[11px] font-bold ${dayNumClass}">${day}</span>
          ${events.length > 0 ? `
            <span class="inline-flex items-center gap-0.5">
              <span class="w-1.5 h-1.5 rounded-full ${mobileDotColor}"></span>
              ${events.length > 1 ? `<span class="text-[8px] font-extrabold opacity-80">${events.length}</span>` : ''}
            </span>
          ` : ''}
        </div>

        <!-- Desktop Rich Cell (sm+) -->
        <div class="hidden sm:flex items-center justify-between gap-1">
          <span class="text-[11px] font-bold ${dayNumClass}">${day}</span>
          ${events.length > 0 ? `<span class="text-[9px] font-bold opacity-80 truncate">${fmtAmt(daySum)}</span>` : ''}
        </div>
        <div class="hidden sm:block space-y-1 mt-1">
          ${events.slice(0, 2).map(ev => {
            const pillCls = ev.status === 'overdue'
              ? 'bg-rose-200/80 text-rose-950 border-rose-300'
              : (ev.status === 'soon'
                  ? 'bg-amber-200/80 text-amber-950 border-amber-300'
                  : (ev.status === 'paid'
                      ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                      : (ev.status === 'projected'
                          ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                          : 'bg-slate-100 text-slate-800 border-slate-200')));
            const prefix = ev.status === 'paid' ? '✓ ' : '';
            return `
              <button type="button" onclick="payRecurringBillQuick('${ev.bill.id}')" data-tooltip="${escapeHtml(ev.bill.name)} (${fmtAmt(ev.amount)}) — Klik untuk catat bayar" class="w-full text-left px-1.5 py-0.5 rounded border text-[9px] font-bold truncate hover:opacity-80 transition ${pillCls}">
                ${prefix}${escapeHtml(ev.bill.name)}
              </button>
            `;
          }).join('')}
          ${events.length > 2 ? `<div class="text-[9px] font-bold text-slate-500 px-1">+${events.length - 2} lagi</div>` : ''}
        </div>
      </div>
    `;
  }

  const mobileDetailHtml = selectedEvents.length > 0
    ? `
      <div class="sm:hidden flex items-center gap-1.5 overflow-x-auto py-1 px-2 rounded-lg bg-indigo-50/70 border border-indigo-200 text-[10px]">
        <span class="font-extrabold text-indigo-800 whitespace-nowrap shrink-0">Tgl ${parseInt(selectedDate.split('-')[2], 10)}:</span>
        ${selectedEvents.map(ev => {
          const badgeCls = ev.status === 'overdue'
            ? 'bg-rose-100 text-rose-800 border-rose-300'
            : (ev.status === 'soon'
                ? 'bg-amber-100 text-amber-900 border-amber-300'
                : (ev.status === 'paid'
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : 'bg-white text-slate-800 border-slate-300'));
          return `
            <button type="button" onclick="payRecurringBillQuick('${ev.bill.id}')" class="px-2 py-0.5 rounded-md border font-bold whitespace-nowrap shrink-0 ${badgeCls}">
              ${ev.status === 'paid' ? '✓ ' : ''}${escapeHtml(ev.bill.name)} · ${fmtCompactMobile(ev.amount)}
            </button>
          `;
        }).join('')}
      </div>
    `
    : `<div class="sm:hidden text-[10px] text-slate-400 text-center">Tap tanggal bertitik untuk detail &amp; catat bayar.</div>`;

  container.innerHTML = `
    <div class="bg-slate-50 p-2 sm:p-3.5 rounded-xl border border-slate-200/80 space-y-2 sm:space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2.5">
        <div class="flex items-center gap-1 sm:gap-2">
          <button type="button" onclick="stepRecCalendarMonth(-1)" aria-label="Bulan sebelumnya" class="w-7 h-7 sm:w-8 sm:h-8 inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-600 transition shrink-0">
            <i data-lucide="chevron-left" class="w-3.5 h-3.5 sm:w-4 sm:h-4"></i>
          </button>
          <span class="text-xs sm:text-sm font-extrabold text-slate-900 min-w-[92px] sm:min-w-[140px] text-center whitespace-nowrap">
            <span class="sm:hidden">${monthLabelShort}</span>
            <span class="hidden sm:inline">${monthLabel}</span>
          </span>
          <button type="button" onclick="stepRecCalendarMonth(1)" aria-label="Bulan berikutnya" class="w-7 h-7 sm:w-8 sm:h-8 inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-600 transition shrink-0">
            <i data-lucide="chevron-right" class="w-3.5 h-3.5 sm:w-4 sm:h-4"></i>
          </button>
          <button type="button" onclick="resetRecCalendarMonth()" class="px-2 sm:px-2.5 h-7 sm:h-8 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-[10px] sm:text-[11px] font-bold hover:bg-emerald-100 transition whitespace-nowrap">Bulan Ini</button>
        </div>

        <div class="text-[11px] sm:text-xs text-slate-600 font-semibold whitespace-nowrap">
          <span class="sm:hidden">Sisa (${monthCount}): <strong class="text-slate-900">${fmtAmt(monthTotal)}</strong></span>
          <span class="hidden sm:inline">Sisa Kewajiban Bulan Ini (${monthCount} jadwal): <strong class="text-slate-900">${fmtAmt(monthTotal)}</strong></span>
        </div>
      </div>

      ${hasPeak ? `
        <div class="hidden sm:flex p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 font-semibold">
            <i data-lucide="flame" class="w-4 h-4 text-amber-600 shrink-0"></i>
            <span>Minggu Puncak Dana Terbesar: <strong>${escapeHtml(peakWeek.label)}</strong> (${peakWeek.count} tagihan)</span>
          </div>
          <span class="font-extrabold text-amber-800">${fmtAmt(peakWeek.total)}</span>
        </div>
      ` : ''}

      <!-- Compact 4-column weekly strip for mobile (< sm) -->
      <div class="grid sm:hidden grid-cols-4 gap-1 text-[10px]">
        ${weeks.map(w => {
          const isPeak = hasPeak && w.start === peakWeek.start;
          return `
            <div class="px-1.5 py-1 rounded-lg border text-center leading-tight ${isPeak ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-white border-slate-200 text-slate-700'}">
              <div class="font-bold flex items-center justify-center gap-0.5">
                <span>${w.shortLabel}</span>
                ${isPeak ? '<span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span>' : ''}
              </div>
              <div class="font-extrabold text-[9px] truncate mt-0.5">${fmtCompactMobile(w.total)}</div>
            </div>
          `;
        }).join('')}
      </div>

      <!-- Full weekly cards for desktop (sm+) -->
      <div class="hidden sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
        ${weeks.map(w => {
          const isPeak = hasPeak && w.start === peakWeek.start;
          return `
            <div class="p-2 rounded-lg border ${isPeak ? 'bg-amber-50/80 border-amber-300 text-amber-900' : 'bg-white border-slate-200 text-slate-700'}">
              <div class="font-bold flex items-center justify-between">
                <span>${escapeHtml(w.label)}</span>
                ${isPeak ? '<span class="text-[9px] px-1.5 py-0.5 rounded bg-amber-200/80 text-amber-900 font-extrabold">Puncak</span>' : ''}
              </div>
              <div class="font-extrabold mt-0.5">${fmtAmt(w.total)} <span class="font-normal text-[10px] text-slate-400">(${w.count})</span></div>
            </div>
          `;
        }).join('')}
      </div>
    </div>

    <div class="w-full space-y-1 sm:space-y-1.5">
      <div class="grid grid-cols-7 gap-1 sm:gap-1.5 text-center text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-500 pb-0.5 sm:pb-1">
        <div>Sen</div><div>Sel</div><div>Rab</div><div>Kam</div><div>Jum</div><div class="text-blue-600">Sab</div><div class="text-rose-600">Min</div>
      </div>
      <div class="grid grid-cols-7 gap-1 sm:gap-1.5">
        ${cellsHtml}
      </div>
    </div>

    ${mobileDetailHtml}

    <div class="flex flex-wrap items-center justify-center sm:justify-between gap-2 text-[10px] sm:text-[11px] text-slate-500 pt-0.5 sm:pt-1">
      <span class="hidden sm:inline">Klik tagihan pada tanggal kalender untuk langsung mencatat pembayarannya.</span>
      <div class="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 text-[10px] font-semibold">
        <span class="inline-flex items-center gap-1 whitespace-nowrap"><span class="w-2.5 h-2.5 rounded bg-rose-200 border border-rose-300"></span> Jatuh Tempo</span>
        <span class="inline-flex items-center gap-1 whitespace-nowrap"><span class="w-2.5 h-2.5 rounded bg-amber-200 border border-amber-300"></span> Sisa ≤ 3 Hari</span>
        <span class="inline-flex items-center gap-1 whitespace-nowrap"><span class="w-2.5 h-2.5 rounded bg-emerald-100 border border-emerald-300"></span> Terbayar</span>
      </div>
    </div>
  `;
}

// ==================== RENDER KARTU PENGINGAT (DENGAN SEARCH, FILTER & KALENDER B5) ====================
function renderRecurringBillsWidget() {
  const container = document.getElementById('recurring-bills-list');
  const calContainer = document.getElementById('rec-calendar-container');
  const toolbar = document.getElementById('rec-cards-toolbar');
  const btnCards = document.getElementById('btn-rec-view-cards');
  const btnCal = document.getElementById('btn-rec-view-calendar');
  const headerBadge = document.getElementById('badge-rec-count-header');
  const filterCountEl = document.getElementById('rec-filter-count');

  if (headerBadge) headerBadge.textContent = `${recurringBills.length} Reminder`;

  const isCal = recurringViewMode === 'calendar';
  if (btnCards) {
    btnCards.className = isCal
      ? 'h-7 px-3 text-xs font-semibold rounded-lg text-slate-600 hover:text-slate-900 border border-transparent transition inline-flex items-center gap-1.5 whitespace-nowrap'
      : 'h-7 px-3 text-xs font-semibold rounded-lg bg-white text-amber-800 border border-amber-200/80 shadow-2xs transition inline-flex items-center gap-1.5 whitespace-nowrap';
  }
  if (btnCal) {
    btnCal.className = isCal
      ? 'h-7 px-3 text-xs font-semibold rounded-lg bg-white text-amber-800 border border-amber-200/80 shadow-2xs transition inline-flex items-center gap-1.5 whitespace-nowrap'
      : 'h-7 px-3 text-xs font-semibold rounded-lg text-slate-600 hover:text-slate-900 border border-transparent transition inline-flex items-center gap-1.5 whitespace-nowrap';
  }
  if (toolbar) toolbar.classList.toggle('hidden', isCal);
  if (container) container.classList.toggle('hidden', isCal);
  if (calContainer) calContainer.classList.toggle('hidden', !isCal);

  if (isCal) {
    renderRecurringCalendarView();
    if (typeof lucide !== 'undefined') lucide.createIcons();
    return;
  }

  if (!container) return;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // 1. Filter Pencarian
  const searchInput = document.getElementById('rec-search-input');
  const searchQuery = (searchInput?.value || '').trim().toLowerCase();
  const clearBtn = document.getElementById('rec-search-clear');
  if (clearBtn) {
    if (searchQuery) clearBtn.classList.remove('hidden');
    else clearBtn.classList.add('hidden');
  }

  // 2. Filter Tipe Siklus (Bulanan vs Hari)
  const filterCycle = document.getElementById('rec-filter-cycle')?.value || 'ALL';
  const sortOption = document.getElementById('rec-sort')?.value || 'due-asc';

  let items = recurringBills.map(item => {
    const resolved = resolveRecurringCycleInfo(item);
    const dueDateStr = item.customDueDate || calcDueDateStr(
      item.lastPaidDate,
      resolved.validityDays,
      resolved.cycleType,
      resolved.dueDay,
      resolved.cycleInterval,
      resolved.dueMonth
    );
    const dueDate = parseLocalDate(dueDateStr);

    const diffDays = Math.round((dueDate.getTime() - today.getTime()) / 86400000);
    const catName = categories.find(c => c.id === item.categoryId)?.name || 'Kategori';
    return {
      ...item,
      ...resolved,
      dueDate,
      dueDateStr,
      diffDays,
      catName
    };
  });

  // Filter Pencarian Teks
  if (searchQuery) {
    items = items.filter(it => 
      it.name.toLowerCase().includes(searchQuery) ||
      it.catName.toLowerCase().includes(searchQuery) ||
      (it.subcategory || '').toLowerCase().includes(searchQuery)
    );
  }

  // Filter Tipe Siklus (1 Kali Saja, Bulanan, Tahunan, Siklus Hari)
  if (filterCycle === 'once' || filterCycle === 'monthly' || filterCycle === 'yearly' || filterCycle === 'days') {
    items = items.filter(it => it.cycleType === filterCycle);
  }

  // Pengurutan (Sort)
  if (sortOption === 'due-asc') items.sort((a, b) => a.diffDays - b.diffDays);
  else if (sortOption === 'name-asc') items.sort((a, b) => a.name.localeCompare(b.name, 'id'));
  else if (sortOption === 'amount-desc') items.sort((a, b) => b.amount - a.amount);

  if (filterCountEl) filterCountEl.textContent = `Menampilkan ${items.length} reminder`;

  if (items.length === 0) {
    if (!Array.isArray(recurringBills) || recurringBills.length === 0) {
      container.innerHTML = `
        <div class="col-span-full p-5 sm:p-6 text-center space-y-3 border border-dashed border-slate-200 rounded-xl bg-slate-50/70">
          <div class="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto">
            <i data-lucide="calendar-clock" class="w-5 h-5"></i>
          </div>
          <div class="space-y-1">
            <p class="text-xs sm:text-sm font-bold text-slate-800">Belum ada tagihan berulang atau langganan terdaftar</p>
            <p class="text-xs text-slate-500 max-w-md mx-auto">Catat tagihan rutin seperti WiFi, listrik, kos, atau langganan streaming agar FinTrack mengingatkan sebelum jatuh tempo dan menghitung total biaya tahunan.</p>
          </div>
          <div class="max-w-md mx-auto p-3 rounded-xl bg-white border border-slate-200 text-left text-[11px] text-slate-600 space-y-1 shadow-2xs">
            <span class="text-[10px] font-bold uppercase tracking-wider text-amber-600 block">Contoh Pengisian</span>
            <div>• Nama: <strong>Internet WiFi Rumah</strong> • Nominal: <code>Rp 350.000</code></div>
            <div>• Siklus: <strong>Bulanan (Setiap Tgl 20)</strong> • Pengingat: <strong>Aktif</strong></div>
          </div>
          <div class="pt-1">
            <button type="button" onclick="openRecurringModal()" class="h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i> Tambah Tagihan Pertama
            </button>
          </div>
        </div>
      `;
    } else {
      container.innerHTML = `<div class="col-span-full py-8 text-center text-xs text-slate-400 italic">Tidak ada reminder yang cocok dengan filter saat ini.</div>`;
    }
    lucide.createIcons();
    return;
  }

  container.innerHTML = items.map(item => {
    let badgeClass = 'bg-slate-100 text-slate-700 border-slate-200';
    let statusText = `Sisa ${item.diffDays} Hari`;

    if (item.diffDays < 0) {
      badgeClass = 'bg-rose-100 text-rose-800 border-rose-300 animate-pulse font-extrabold';
      statusText = `Lewat ${Math.abs(item.diffDays)} Hari!`;
    } else if (item.diffDays === 0) {
      badgeClass = 'bg-rose-100 text-rose-800 border-rose-300 font-extrabold';
      statusText = 'Jatuh Tempo Hari Ini!';
    } else if (item.diffDays <= 3) {
      badgeClass = 'bg-amber-100 text-amber-800 border-amber-300 font-bold';
      statusText = `Segera! Sisa ${item.diffDays} Hari`;
    }

    // TAMPILAN LABEL SIKLUS: 1 KALI SAJA vs HARI vs BULANAN vs TAHUNAN
    let cycleBadgeHtml = '';
    if (item.cycleType === 'once') {
      cycleBadgeHtml = `
        <span class="bg-sky-50 text-sky-800 border border-sky-200 px-2 py-0.5 rounded-md font-bold text-[10px] inline-flex items-center gap-1">
          <i data-lucide="calendar-check-2" class="w-2.5 h-2.5 text-sky-600"></i>
          <span>1 Kali Saja</span>
        </span>
      `;
    } else if (item.cycleType === 'yearly') {
      const mShort = monthShortID[(item.dueMonth || 1) - 1] || 'Jan';
      const yearlyText = item.cycleInterval > 1
        ? `Setiap ${item.cycleInterval} Tahun: ${item.dueDay} ${mShort}`
        : `Tahunan: Setiap ${item.dueDay} ${mShort}`;
      cycleBadgeHtml = `
        <span class="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-md font-bold text-[10px] inline-flex items-center gap-1">
          <i data-lucide="calendar-check" class="w-2.5 h-2.5 text-emerald-600"></i>
          <span>${yearlyText}</span>
        </span>
      `;
    } else if (item.cycleType === 'monthly') {
      const monthlyText = item.cycleInterval > 1
        ? `Setiap ${item.cycleInterval} Bulan: Tgl ${item.dueDay}`
        : `Bulanan: Setiap Tgl ${item.dueDay}`;
      cycleBadgeHtml = `
        <span class="bg-indigo-50 text-indigo-800 border border-indigo-200 px-2 py-0.5 rounded-md font-bold text-[10px] inline-flex items-center gap-1">
          <i data-lucide="calendar" class="w-2.5 h-2.5 text-indigo-600"></i>
          <span>${monthlyText}</span>
        </span>
      `;
    } else {
      cycleBadgeHtml = `
        <span class="bg-amber-50 text-amber-900 border border-amber-200 px-2 py-0.5 rounded-md font-bold text-[10px] inline-flex items-center gap-1">
          <i data-lucide="clock" class="w-2.5 h-2.5 text-amber-600"></i>
          <span>Siklus: ${item.validityDays || 28} Hari</span>
        </span>
      `;
    }

    const daysSinceLastPaid = item.lastPaidDate
      ? Math.round((today.getTime() - parseLocalDate(item.lastPaidDate).getTime()) / 86400000)
      : null;
    const isRecentlyPaidCycle = daysSinceLastPaid !== null && daysSinceLastPaid >= 0 && daysSinceLastPaid <= 7 && item.diffDays > 0 && item.lastPaidDueDate !== item.dueDateStr;
    const lastPaidFormatted = item.lastPaidDate
      ? parseLocalDate(item.lastPaidDate).toLocaleDateString('id-ID', { dateStyle: 'medium' })
      : '';
    const billsMasked = typeof isBillsHidden !== 'undefined' && Boolean(isBillsHidden);
    const amountText = typeof formatMoneyDisplay === 'function'
      ? formatMoneyDisplay(item.amount, billsMasked)
      : (billsMasked ? 'Rp ••••••' : formatCurrency(item.amount));

    const cardToneCls = isRecentlyPaidCycle
      ? 'bg-emerald-50/70 border-emerald-300'
      : (item.diffDays <= 0
          ? 'bg-rose-50/80 border-rose-300'
          : (item.diffDays <= 3
              ? 'bg-amber-50/80 border-amber-300'
              : 'bg-slate-50 border-slate-200'));

    return `
      <div class="p-4 ${cardToneCls} border rounded-xl flex flex-col justify-between space-y-3">
        <div>
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0 flex-1">
              <h4 class="font-bold text-slate-900 text-sm truncate">${escapeHtml(item.name)}</h4>
              <div class="text-[11px] text-slate-500 flex items-center gap-1.5 mt-1 flex-wrap">
                <span class="font-semibold text-slate-700">${escapeHtml(item.catName)}</span>
                <span class="text-slate-300">•</span>
                <span class="bg-white text-emerald-800 border border-slate-200 px-1.5 py-0.5 rounded-md font-semibold text-[10px] inline-flex items-center gap-1">
                  <i data-lucide="tag" class="w-3 h-3 text-emerald-600"></i>
                  <span>${escapeHtml(item.subcategory || 'Tanpa Subkategori')}</span>
                </span>
                <span class="text-slate-300">•</span>
                ${cycleBadgeHtml}
              </div>
            </div>
            <div class="flex flex-col items-end gap-1 shrink-0">
              ${isRecentlyPaidCycle ? `
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-emerald-100 text-emerald-800 border-emerald-300 inline-flex items-center gap-1">
                  <i data-lucide="check-circle-2" class="w-3 h-3 text-emerald-700"></i>
                  <span>Terbayar</span>
                </span>
              ` : ''}
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeClass}">${statusText}</span>
            </div>
          </div>

          <div class="flex justify-between items-baseline mt-2.5 text-xs gap-2 flex-wrap">
            <span class="font-extrabold text-slate-900 text-sm">${amountText}</span>
            <span class="text-[11px] text-slate-500 font-medium">Jatuh Tempo: <strong>${item.dueDate.toLocaleDateString('id-ID', { dateStyle: 'medium' })}</strong></span>
          </div>
          ${item.lastPaidDate ? `
            <div class="mt-1.5 text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
              <i data-lucide="calendar-check" class="w-3.5 h-3.5 shrink-0"></i>
              <span>Terakhir dibayar: ${escapeHtml(lastPaidFormatted)}${daysSinceLastPaid === 0 ? ' (Diperbarui ke siklus berikutnya)' : ''}</span>
            </div>
          ` : ''}
        </div>

        <div class="flex items-center justify-between pt-2.5 border-t border-slate-200/70 text-xs">
          <div class="flex items-center gap-1.5">
            <button type="button" onclick="toggleRecurringNotification('${item.id}', event)" data-tooltip="${item.notify ? 'Nonaktifkan notifikasi pengingat' : 'Aktifkan notifikasi pengingat'}" aria-label="${item.notify ? 'Notifikasi Aktif' : 'Notifikasi Nonaktif'}" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border transition shrink-0 ${
              item.notify 
                ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100' 
                : 'border-slate-200 bg-white text-slate-400 hover:bg-slate-100 hover:text-slate-600'
            }">
              <i data-lucide="${item.notify ? 'bell' : 'bell-off'}" class="w-4 h-4"></i>
            </button>

            <button type="button" onclick="openRecurringModal('${item.id}')" data-tooltip="Ubah pengingat tagihan" aria-label="Ubah pengingat tagihan" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 transition shrink-0">
              <i data-lucide="edit-3" class="w-4 h-4"></i>
            </button>

            <button type="button" onclick="deleteRecurringBill('${item.id}')" data-tooltip="Hapus pengingat tagihan" aria-label="Hapus pengingat tagihan" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition shrink-0">
              <i data-lucide="trash-2" class="w-4 h-4"></i>
            </button>
          </div>

          <button type="button" onclick="payRecurringBillQuick('${item.id}')" class="h-8 px-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg font-semibold text-[11px] transition shadow-2xs inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0">
            <i data-lucide="check" class="w-3.5 h-3.5"></i>
            <span>Bayar</span>
          </button>
        </div>
      </div>
    `;
  }).join('');
  lucide.createIcons();
}

// ==================== ALUR PENGINGAT CERDAS & AUTO-FILL RIWAYAT ====================
function populateSubcategoryOptionsForReminder(catId, selectedSub = '') {
  const subSelect = document.getElementById('rec-subcategory');
  if (!subSelect) return;

  const cat = categories.find(c => c.id === catId);
  if (cat && cat.subcategories && cat.subcategories.length > 0) {
    const sortedSubs = [...cat.subcategories].sort((a, b) => compareLabelsAsc(a, b));
    subSelect.innerHTML = `<option value="">-- Pilih Subkategori --</option>` + 
      sortedSubs.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');

    if (selectedSub) {
      const matched = sortedSubs.find(s => s.trim().toLowerCase() === selectedSub.trim().toLowerCase());
      if (matched) {
        subSelect.value = matched;
      } else {
        // Jika subkategori kustom belum ada di daftar kategori, sisipkan agar tidak hilang
        const opt = document.createElement('option');
        opt.value = selectedSub;
        opt.textContent = selectedSub;
        subSelect.appendChild(opt);
        subSelect.value = selectedSub;
      }
    } else {
      subSelect.value = '';
    }
  } else {
    subSelect.innerHTML = `<option value="">Tanpa Subkategori</option>`;
    subSelect.value = '';
  }
  if (typeof syncSearchableSelectDisplay === 'function') {
    syncSearchableSelectDisplay('rec-subcategory');
  }
}
	
	function openRecurringModal(editId = null) {
  lastRecAutoFilledValues = {};
  const catSelect = document.getElementById('rec-category');
  const subSelect = document.getElementById('rec-subcategory');
  const typeSelectorWrap = document.getElementById('rec-type-selector-wrap');
  const nextDueWrap = document.getElementById('rec-next-due-wrap');
  const pickerWrap = document.getElementById('rec-history-picker-wrap');

  const expenseCats = categories.filter(c => c.type === 'expense').sort((a, b) => compareLabelsAsc(a.name, b.name));
  
  if (catSelect) {
    catSelect.innerHTML = `<option value="">-- Pilih Kategori --</option>` + 
      expenseCats.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
  }

  if (pickerWrap) pickerWrap.classList.add('hidden');

  if (typeSelectorWrap) typeSelectorWrap.classList.remove('hidden');

  if (editId) {
    // ==================== MODE EDIT REMINDER ====================
    const item = recurringBills.find(r => String(r.id) === String(editId));
    if (!item) return;

    const resolved = resolveRecurringCycleInfo(item);
    const resolvedType = resolved.cycleType;

    setText('rec-modal-title', 'Ubah Reminder Tagihan');
    setVal('rec-id', String(item.id));
    setVal('rec-name', item.name);
    setVal('rec-amount', formatNumberWithDots(item.amount));
    setVal('rec-last-paid', item.lastPaidDate);
    setVal('rec-category', item.categoryId);

    setVal('rec-validity-days', resolvedType === 'days' ? resolved.validityDays : '');
    setVal('rec-due-day', resolvedType === 'monthly' ? resolved.dueDay : '');
    setVal('rec-monthly-interval', resolvedType === 'monthly' ? resolved.cycleInterval : '1');
    setVal('rec-yearly-day', resolvedType === 'yearly' ? resolved.dueDay : '');
    setVal('rec-yearly-month', resolvedType === 'yearly' ? String(resolved.dueMonth) : String(new Date().getMonth() + 1));
    setVal('rec-yearly-interval', resolvedType === 'yearly' ? resolved.cycleInterval : '1');

    setVal('rec-next-due', item.customDueDate || calcDueDateStr(item));

    // Centang radio button yang sesuai secara programatis
    const radioTarget = document.querySelector(`input[name="rec-cycle-choice"][value="${resolvedType}"]`);
    if (radioTarget) radioTarget.checked = true;

    // Buka form kolom sesuai jenisnya
    onRecCycleChoiceChange(resolvedType);

    // Populasi subkategori & pilih nilai aslinya
    populateSubcategoryOptionsForReminder(item.categoryId, item.subcategory || '');

    // Tampilkan deadline yang bisa diedit
    if (nextDueWrap) nextDueWrap.classList.remove('hidden');
    const dueInput = document.getElementById('rec-next-due');
    if (dueInput) {
      dueInput.value = item.customDueDate || calcDueDateStr(item);
    }

    const notifyChk = document.getElementById('rec-notify');
    if (notifyChk) notifyChk.checked = (item.notify !== false);

  } else {
    // ==================== MODE TAMBAH BARU ====================
    setText('rec-modal-title', 'Tambah Reminder Tagihan');
    setVal('rec-id', '');
    setVal('rec-name', '');
    setVal('rec-amount', '');
    setVal('rec-validity-days', '');
    setVal('rec-due-day', '');
    setVal('rec-monthly-interval', '1');
    setVal('rec-yearly-day', '');
    setVal('rec-yearly-month', String(new Date().getMonth() + 1));
    setVal('rec-yearly-interval', '1');
    setVal('rec-last-paid', '');
    setVal('rec-next-due', '');

    const radioDays = document.querySelector('input[name="rec-cycle-choice"][value="days"]');
    if (radioDays) radioDays.checked = true;
    onRecCycleChoiceChange('days');

    if (subSelect) subSelect.innerHTML = `<option value="">-- Pilih Kategori Dahulu --</option>`;
    if (nextDueWrap) nextDueWrap.classList.remove('hidden');

    const notifyChk = document.getElementById('rec-notify');
    if (notifyChk) notifyChk.checked = true;
  }

  if (typeof syncSearchableSelectDisplay === 'function') {
    syncSearchableSelectDisplay('rec-category');
    syncSearchableSelectDisplay('rec-subcategory');
  }
  openModal('recurring-bill-modal');
  lucide.createIcons();
}

function onRecCategoryChange() {
  const catId = document.getElementById('rec-category')?.value;
  populateSubcategoryOptionsForReminder(catId, '');
  detectHistoricalRecurringTxs();
}

function onRecSubcategoryChange() {
  detectHistoricalRecurringTxs();
}

// =========================================================================
// LOGIKA PENCARIAN 1 BULAN KE BELAKANG S/D FALLBACK AWAL BULAN SEBELUMNYA
// =========================================================================
let matchedHistoricalRecurringTxs = [];
	let detectedAutoValidityDays = null;
	
	let detectedAutoDueDay = '';
let lastRecAutoFilledValues = {};

function clearRecAutoFilledFieldIfUnedited(fieldId, key) {
  const el = document.getElementById(fieldId);
  if (!el) return;
  const cur = String(el.value || '');
  const prevAuto = lastRecAutoFilledValues[key];
  if (prevAuto !== undefined && cur === String(prevAuto)) {
    setVal(fieldId, '');
  }
  delete lastRecAutoFilledValues[key];
}

function setRecAutoFilledField(fieldId, key, nextVal, forceOverwrite = false) {
  const el = document.getElementById(fieldId);
  if (!el) return;
  const cur = String(el.value || '');
  const prevAuto = lastRecAutoFilledValues[key];
  if (forceOverwrite || cur === '' || (prevAuto !== undefined && cur === String(prevAuto))) {
    const valStr = String(nextVal ?? '');
    setVal(fieldId, valStr);
    lastRecAutoFilledValues[key] = valStr;
  }
}

function detectHistoricalRecurringTxs() {
  const editId = document.getElementById('rec-id')?.value;
  if (editId) return; // Mode Edit tidak menimpa otomatis

  const catId = document.getElementById('rec-category')?.value;
  const subVal = (document.getElementById('rec-subcategory')?.value || '').trim().toLowerCase();
  const pickerWrap = document.getElementById('rec-history-picker-wrap');
  const optionsBox = document.getElementById('rec-history-options');

  // Hanya bersihkan field yang sebelumnya diisi oleh auto-fill agar isian manual user tetap utuh
  const resetFormToBlank = () => {
    clearRecAutoFilledFieldIfUnedited('rec-name', 'name');
    clearRecAutoFilledFieldIfUnedited('rec-amount', 'amount');
    clearRecAutoFilledFieldIfUnedited('rec-last-paid', 'lastPaid');
    clearRecAutoFilledFieldIfUnedited('rec-validity-days', 'validityDays');
    clearRecAutoFilledFieldIfUnedited('rec-due-day', 'dueDay');
    clearRecAutoFilledFieldIfUnedited('rec-yearly-day', 'yearlyDay');
    clearRecAutoFilledFieldIfUnedited('rec-next-due', 'nextDue');
    detectedAutoValidityDays = '';
    detectedAutoDueDay = '';
    if (pickerWrap) pickerWrap.classList.add('hidden');
    updateRecDeadlineDisplay();
  };

  if (!catId || !subVal) {
    resetFormToBlank();
    return;
  }

  const now = new Date();
  const todayStr = getLocalDateStr(now);

  // Rentang 1: 1 Bulan ke belakang
  const oneMonthAgo = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate());
  const range1Start = getLocalDateStr(oneMonthAgo);
  const range1End = todayStr;

  let matched = transactions.filter(t => {
    if (t.type !== 'expense' || t.categoryId !== catId) return false;
    if ((t.subcategory || '').trim().toLowerCase() !== subVal) return false;
    return t.date >= range1Start && t.date <= range1End;
  }).sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : 0));

  // Rentang 2 (Fallback): Awal bulan lalu s.d. H-1
  if (matched.length === 0) {
    const prevMonthYear = oneMonthAgo.getFullYear();
    const prevMonthNum = oneMonthAgo.getMonth();
    const range2Start = `${prevMonthYear}-${String(prevMonthNum + 1).padStart(2, '0')}-01`;
    const dayBeforeInPrevMonth = new Date(prevMonthYear, prevMonthNum, Math.max(1, now.getDate() - 1));
    const range2End = getLocalDateStr(dayBeforeInPrevMonth);

    matched = transactions.filter(t => {
      if (t.type !== 'expense' || t.categoryId !== catId) return false;
      if ((t.subcategory || '').trim().toLowerCase() !== subVal) return false;
      return t.date >= range2Start && t.date <= range2End;
    }).sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : 0));
  }

  // Fallback interval masa berlaku 3 bulan ke belakang
  const threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 3, now.getDate());
  const threeMonthsStr = getLocalDateStr(threeMonthsAgo);

  const history3Months = transactions.filter(t => {
    if (t.type !== 'expense' || t.categoryId !== catId) return false;
    if ((t.subcategory || '').trim().toLowerCase() !== subVal) return false;
    return t.date >= threeMonthsStr && t.date <= todayStr;
  }).sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : 0));

  let detectedDays = '';
  if (history3Months.length >= 2) {
    let totalInterval = 0;
    let intervalCount = 0;
    for (let i = 0; i < history3Months.length - 1; i++) {
      const d1 = new Date(history3Months[i].date + 'T00:00:00');
      const d2 = new Date(history3Months[i + 1].date + 'T00:00:00');
      const diff = Math.round(Math.abs(d1 - d2) / 86400000);
      if (diff >= 5 && diff <= 120) {
        totalInterval += diff;
        intervalCount++;
      }
    }
    if (intervalCount > 0) {
      detectedDays = Math.round(totalInterval / intervalCount);
    }
  }

  matchedHistoricalRecurringTxs = matched;
  detectedAutoValidityDays = detectedDays;

  if (matched.length === 0) {
    resetFormToBlank();
    return;
  }

  // Ambil angka tanggal transaksi terakhir untuk jatuh tempo bulanan (1-31)
  const lastTxDay = parseInt(matched[0].date.split('-')[2]);
  detectedAutoDueDay = (!isNaN(lastTxDay) && lastTxDay >= 1 && lastTxDay <= 31) ? lastTxDay : '';

  // JIKA HANYA DITEMUKAN 1 TRANSAKSI: Langsung isi, jangan munculkan daftar pemilih
  if (matched.length === 1) {
    if (pickerWrap) pickerWrap.classList.add('hidden');
    applyHistoricalRecValues(matched[0], detectedAutoValidityDays, detectedAutoDueDay, false);
    return;
  }

  // JIKA DITEMUKAN > 1 TRANSAKSI: Munculkan picker opsi
  if (matched.length > 1) {
    applyHistoricalRecValues(matched[0], detectedAutoValidityDays, detectedAutoDueDay, false);

    if (pickerWrap && optionsBox) {
      pickerWrap.classList.remove('hidden');
      optionsBox.innerHTML = matched.map((tx, idx) => `
        <div onclick="applyHistoricalRecFromIndex(${idx})" class="p-2 rounded-lg bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 cursor-pointer transition flex items-center justify-between text-xs">
          <div>
            <span class="font-bold text-slate-800 block">${escapeHtml(tx.note || tx.subcategory || 'Tagihan')}</span>
            <span class="text-[10px] text-slate-400">Tgl: ${tx.date}</span>
          </div>
          <span class="font-bold text-emerald-700 tabular-nums">${formatCurrency(tx.amount)}</span>
        </div>
      `).join('');
      lucide.createIcons();
    }
  }
}

function applyHistoricalRecFromIndex(idx) {
  if (matchedHistoricalRecurringTxs && matchedHistoricalRecurringTxs[idx]) {
    const tx = matchedHistoricalRecurringTxs[idx];
    const txDay = parseInt(tx.date.split('-')[2]);
    applyHistoricalRecValues(tx, detectedAutoValidityDays, txDay || detectedAutoDueDay, true);
  }
}

function applyHistoricalRecValues(tx, validityDays = '', dueDay = '', forceOverwrite = true) {
  const cat = categories.find(c => c.id === tx.categoryId);
  setRecAutoFilledField('rec-name', 'name', tx.note || tx.subcategory || cat?.name || 'Tagihan', forceOverwrite);
  setRecAutoFilledField('rec-amount', 'amount', formatNumberWithDots(tx.amount), forceOverwrite);
  setRecAutoFilledField('rec-last-paid', 'lastPaid', tx.date, forceOverwrite);

  const txParts = String(tx.date || '').split('-').map(Number);
  const currentChoice = document.querySelector('input[name="rec-cycle-choice"]:checked')?.value || 'days';

  if (currentChoice === 'yearly') {
    setRecAutoFilledField('rec-yearly-day', 'yearlyDay', dueDay || txParts[2] || '', forceOverwrite);
    setRecAutoFilledField('rec-yearly-month', 'yearlyMonth', String(txParts[1] || (new Date().getMonth() + 1)), forceOverwrite);
    const yInt = document.getElementById('rec-yearly-interval');
    if (yInt && (!yInt.value || parseInt(yInt.value) < 1)) yInt.value = '1';
  } else if (currentChoice === 'monthly') {
    setRecAutoFilledField('rec-due-day', 'dueDay', dueDay || txParts[2] || '', forceOverwrite);
    const mInt = document.getElementById('rec-monthly-interval');
    if (mInt && (!mInt.value || parseInt(mInt.value) < 1)) mInt.value = '1';
  } else {
    setRecAutoFilledField('rec-validity-days', 'validityDays', validityDays || '', forceOverwrite);
  }

  updateRecDeadlineDisplay();
}

function saveRecurringBill(e) {
  e.preventDefault();
  const id = document.getElementById('rec-id')?.value;
  
  const cycleChoice = document.querySelector('input[name="rec-cycle-choice"]:checked')?.value || 'days';
  const name = document.getElementById('rec-name')?.value?.trim();
  const amount = parseDotsNumber(document.getElementById('rec-amount')?.value);
  const categoryId = document.getElementById('rec-category')?.value;
  const subcategory = (document.getElementById('rec-subcategory')?.value || '').trim();
  const notify = document.getElementById('rec-notify')?.checked ?? true;
  let lastPaidDate = cycleChoice === 'once' ? '' : (document.getElementById('rec-last-paid')?.value || getLocalDateStr());

  if (!name || amount <= 0 || !categoryId) {
    showAppAlert('Harap lengkapi nama tagihan, nominal, dan kategori!');
    return;
  }
  const recSubSel = document.getElementById('rec-subcategory');
  const hasSelectableSub = recSubSel && [...recSubSel.options].some(o => o.value !== '');
  if (hasSelectableSub && !subcategory) {
    showAppAlert('Harap pilih subkategori tagihan terlebih dahulu!');
    return;
  }

  let validityDays = 0;
  let dueDay = 0;
  let dueMonth = 0;
  let cycleInterval = 1;

  if (cycleChoice === 'once') {
    const onceDue = (document.getElementById('rec-next-due')?.value || '').trim();
    if (!onceDue) {
      showAppAlert('Harap tentukan tanggal jatuh tempo untuk reminder 1 kali saja!');
      return;
    }
    validityDays = 0;
    dueDay = 0;
    dueMonth = 0;
    cycleInterval = 1;
    lastPaidDate = '';
  } else if (cycleChoice === 'yearly') {
    dueDay = parseInt(document.getElementById('rec-yearly-day')?.value);
    dueMonth = parseInt(document.getElementById('rec-yearly-month')?.value);
    cycleInterval = parseInt(document.getElementById('rec-yearly-interval')?.value) || 1;
    if (!dueDay || isNaN(dueDay) || dueDay < 1 || dueDay > 31) {
      showAppAlert('Harap masukkan tanggal jatuh tempo tahunan antara 1 sampai 31!');
      return;
    }
    if (!dueMonth || isNaN(dueMonth) || dueMonth < 1 || dueMonth > 12) {
      showAppAlert('Harap pilih bulan jatuh tempo tahunan!');
      return;
    }
    if (isNaN(cycleInterval) || cycleInterval < 1) {
      showAppAlert('Interval pengulangan tahunan minimal 1 tahun!');
      return;
    }
    validityDays = 0;
  } else if (cycleChoice === 'monthly') {
    dueDay = parseInt(document.getElementById('rec-due-day')?.value);
    cycleInterval = parseInt(document.getElementById('rec-monthly-interval')?.value) || 1;
    if (!dueDay || isNaN(dueDay) || dueDay < 1 || dueDay > 31) {
      showAppAlert('Harap masukkan tanggal jatuh tempo bulanan antara tanggal 1 sampai 31!');
      return;
    }
    if (isNaN(cycleInterval) || cycleInterval < 1) {
      showAppAlert('Interval pengulangan bulanan minimal 1 bulan!');
      return;
    }
    validityDays = 0;
    dueMonth = 0;
  } else {
    validityDays = parseInt(document.getElementById('rec-validity-days')?.value);
    if (!validityDays || isNaN(validityDays) || validityDays < 1) {
      showAppAlert('Harap masukkan jumlah masa berlaku hari!');
      return;
    }
    dueDay = 0;
    dueMonth = 0;
    cycleInterval = 1;
  }

  const needsPermissionPrompt = Boolean(notify && typeof Notification !== 'undefined' && Notification.permission === 'default');

  let customDueDate = document.getElementById('rec-next-due')?.value;
  if (!customDueDate || customDueDate.trim() === '') {
    customDueDate = calcDueDateStr(lastPaidDate, validityDays, cycleChoice, dueDay, cycleInterval, dueMonth);
  }

  const billData = {
    name: toSmartTitleCase(name),
    cycleType: cycleChoice, // 'once', 'days', 'monthly', atau 'yearly'
    cycleInterval: cycleInterval,
    amount: amount,
    validityDays: validityDays,
    dueDay: dueDay,
    dueMonth: dueMonth,
    lastPaidDate: lastPaidDate,
    customDueDate: customDueDate,
    categoryId: categoryId,
    subcategory: subcategory,
    notify: notify
  };

  let savedId = id && id.trim() !== '' ? String(id) : '';
  if (savedId) {
    const idx = recurringBills.findIndex(r => String(r.id) === savedId);
    const prevBill = idx !== -1 ? recurringBills[idx] : null;
    if (idx !== -1) {
      recurringBills[idx] = {
        ...recurringBills[idx],
        ...billData,
        id: savedId
      };
    }
    if (typeof recordSettingsLog === 'function' && prevBill) {
      const diffs = [];
      if (prevBill.name !== billData.name) diffs.push(`Nama: "${prevBill.name}" → "${billData.name}"`);
      if (Number(prevBill.amount || 0) !== Number(billData.amount || 0)) diffs.push(`Nominal: ${formatCurrency(prevBill.amount || 0)} → ${formatCurrency(billData.amount || 0)}`);
      if ((prevBill.customDueDate || '') !== (billData.customDueDate || '')) diffs.push(`Jatuh Tempo: ${prevBill.customDueDate || '-'} → ${billData.customDueDate || '-'}`);
      if (Boolean(prevBill.notify) !== Boolean(billData.notify)) diffs.push(`Notifikasi: ${prevBill.notify ? 'Aktif' : 'Nonaktif'} → ${billData.notify ? 'Aktif' : 'Nonaktif'}`);
      if (diffs.length > 0) recordSettingsLog('Pengingat Tagihan', 'edit', billData.name, diffs);
    }
  } else {
    savedId = 'rec-' + Date.now() + '-' + Math.random().toString().slice(2, 6);
    recurringBills.unshift({
      id: savedId,
      ...billData
    });
    if (typeof recordSettingsLog === 'function') {
      recordSettingsLog('Pengingat Tagihan', 'add', billData.name, [
        `Nominal: ${formatCurrency(billData.amount || 0)}`,
        `Jatuh Tempo: ${billData.customDueDate || '-'}`,
        `Siklus: ${billData.cycleType}`
      ]);
    }
  }

  persistState(true);
  closeModal('recurring-bill-modal');
  renderRecurringBillsWidget();
  if (typeof renderSubscriptionTrackerCard === 'function') renderSubscriptionTrackerCard();
  if (typeof DesktopBridge !== 'undefined' && DesktopBridge.getActiveTrayMode?.() === 'bills') {
    DesktopBridge.renderTrayBillsPopup();
  }
  if (needsPermissionPrompt) {
    Notification.requestPermission()
      .then(() => checkDueRecurringNotifications({ forceBillId: savedId }))
      .catch(() => checkDueRecurringNotifications({ forceBillId: savedId }));
  } else {
    checkDueRecurringNotifications(notify ? { forceBillId: savedId } : {});
  }
  showAppAlert('Pengingat tagihan berhasil disimpan!');
}

// Mendeteksi otomatis transaksi dari bulan sebelumnya / riwayat terakhir
function autoDetectRecurringHistory() {
  const catId = document.getElementById('rec-category')?.value;
  const subVal = document.getElementById('rec-subcategory')?.value || '';
  const pickerWrap = document.getElementById('rec-history-picker-wrap');
  const optionsBox = document.getElementById('rec-history-options');

  if (!catId) {
    if (pickerWrap) pickerWrap.classList.add('hidden');
    return;
  }

  // Cari transaksi yang cocok di riwayat
  matchedHistoricalRecurringTxs = transactions.filter(t => {
    if (t.type !== 'expense' || t.categoryId !== catId) return false;
    if (subVal && (t.subcategory || '').trim().toLowerCase() !== subVal.trim().toLowerCase()) return false;
    return true;
  }).sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : 0));

  if (matchedHistoricalRecurringTxs.length === 0) {
    if (pickerWrap) pickerWrap.classList.add('hidden');
    return;
  }

  // Hitung otomatis masa berlaku (interval hari antar transaksi terakhir)
  let calculatedValidity = 28;
  if (matchedHistoricalRecurringTxs.length >= 2) {
    const d1 = typeof parseLocalDate === 'function'
      ? parseLocalDate(matchedHistoricalRecurringTxs[0].date)
      : new Date(matchedHistoricalRecurringTxs[0].date + 'T00:00:00');
    const d2 = typeof parseLocalDate === 'function'
      ? parseLocalDate(matchedHistoricalRecurringTxs[1].date)
      : new Date(matchedHistoricalRecurringTxs[1].date + 'T00:00:00');
    const diffDays = Math.round(Math.abs(d1 - d2) / 86400000);
    if (diffDays >= 20 && diffDays <= 365) {
      calculatedValidity = diffDays;
    }
  }

  // Terapkan transaksi paling terakhir secara default
  applyHistoricalRecSuggestion(0, calculatedValidity);

  // Jika ada lebih dari 1 transaksi, tampilkan kotak pemilih
  if (matchedHistoricalRecurringTxs.length > 1 && pickerWrap && optionsBox) {
    pickerWrap.classList.remove('hidden');
    optionsBox.innerHTML = matchedHistoricalRecurringTxs.slice(0, 4).map((tx, idx) => `
      <div onclick="applyHistoricalRecSuggestion(${idx}, ${calculatedValidity})" class="p-2 rounded-xl bg-white border border-blue-200 hover:border-blue-400 cursor-pointer transition flex items-center justify-between text-xs">
        <div>
          <span class="font-bold text-slate-800 block">${escapeHtml(tx.note || tx.subcategory || 'Tagihan')}</span>
          <span class="text-[10px] text-slate-400">${tx.date}</span>
        </div>
        <span class="font-extrabold text-blue-700">${formatCurrency(tx.amount)}</span>
      </div>
    `).join('');
    lucide.createIcons();
  } else if (pickerWrap) {
    pickerWrap.classList.add('hidden');
  }
}

function applyHistoricalRecSuggestion(idx, autoValidity = 28) {
  const tx = matchedHistoricalRecurringTxs[idx];
  if (!tx) return;

  const cat = categories.find(c => c.id === tx.categoryId);
  setVal('rec-name', tx.note || tx.subcategory || cat?.name || 'Tagihan Berulang');
  setVal('rec-amount', formatNumberWithDots(tx.amount));
  setVal('rec-last-paid', tx.date);
  setVal('rec-validity-days', autoValidity);
}

// ==================== PEMERIKSAAN NOTIFIKASI H-1 & H-0 (BERKALA 1X PER HARI PER TAHAP) ====================
const REC_NOTIF_LOG_KEY = 'vf_rec_notif_log';

function loadRecurringNotifLog() {
  try {
    const raw = JSON.parse(localStorage.getItem(REC_NOTIF_LOG_KEY) || '{}');
    return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  } catch (e) {
    return {};
  }
}

function saveRecurringNotifLog(logObj) {
  try {
    const activeIds = new Set(recurringBills.map(r => String(r.id)));
    const todayPrefix = getLocalDateStr() + '|';
    const cleaned = {};
    Object.keys(logObj || {}).forEach(id => {
      const entry = logObj[id];
      if (activeIds.has(String(id)) && entry && typeof entry.key === 'string' && entry.key.startsWith(todayPrefix)) {
        cleaned[id] = entry;
      }
    });
    localStorage.setItem(REC_NOTIF_LOG_KEY, JSON.stringify(cleaned));
  } catch (e) {}
}

async function waitForActiveServiceWorkerReg(timeoutMs = 5000) {
  if (!('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing && existing.active) return existing;
    const readyPromise = navigator.serviceWorker.ready.catch(() => null);
    const timeoutPromise = new Promise(resolve => setTimeout(() => resolve(null), timeoutMs));
    const readyReg = await Promise.race([readyPromise, timeoutPromise]);
    if (readyReg && readyReg.active) return readyReg;
    const latest = await navigator.serviceWorker.getRegistration().catch(() => null);
    return (latest && latest.active) ? latest : null;
  } catch (_) {
    return null;
  }
}

async function sendSystemNotification(title, body, tag, options = {}) {
  const allowRenotify = Boolean(options && options.renotify);
  const onlyWhenHidden = Boolean(options && options.onlyWhenHidden);
  const forceSystemBanner = Boolean(options && options.forceSystemBanner);

  if (onlyWhenHidden && !forceSystemBanner && typeof document !== 'undefined' && document.visibilityState === 'visible') {
    return false;
  }

  if (typeof NativeBridge !== 'undefined' && NativeBridge.isAndroidNative()) {
    return await NativeBridge.sendNativeImmediateNotification(title, body, {
      tag,
      requestPermission: Boolean(options && options.requestPermission),
      extra: options && options.extra ? options.extra : undefined
    });
  }

  if (typeof DesktopBridge !== 'undefined' && DesktopBridge.isTauriDesktopRuntime()) {
    return await DesktopBridge.sendDesktopNotification(title, body);
  }

  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await waitForActiveServiceWorkerReg(5000);
      if (reg && reg.active && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: './icon-192.png',
          badge: './badge-96.png',
          tag,
          renotify: allowRenotify,
          data: { url: './index.html' }
        });
        return true;
      }
      return false;
    }
    new Notification(title, {
      body,
      icon: './icon-192.png',
      badge: './badge-96.png',
      tag
    });
    return true;
  } catch (err) {
    console.warn('Notifikasi sistem tidak tersedia, pengingat tetap ditampilkan di aplikasi:', err);
    return false;
  }
}

async function deliverReminderNotification(title, body, item, tone = 'amber', options = {}) {
  const tag = `fintrack-rec-${item.id}`;

  // 1. Tampilkan pengingat visual in-app
  showAppToast(title, body, {
    tone,
    duration: 15000,
    dedupeKey: `rec-${item.id}`,
    actionLabel: 'Bayar Sekarang',
    onAction: () => payRecurringBillQuick(item.id)
  });

  // 2. Kirim juga notifikasi sistem (PC/HP) apabila izin notifikasi diaktifkan
  return await sendSystemNotification(title, body, tag, options);
}

async function checkDueRecurringNotifications(options = {}) {
  const forceBillId = options && options.forceBillId ? String(options.forceBillId) : null;
  const forceAll = Boolean(options && options.force);
  const skipDailyGate = Boolean(options && options.skipDailyGate);

  if (!skipDailyGate && !forceAll && !forceBillId
    && typeof isDailySyncBlockedForNotifications === 'function'
    && isDailySyncBlockedForNotifications()) {
    return;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayStr = getLocalDateStr(today);
  const notifLog = loadRecurringNotifLog();
  let logChanged = false;

  for (const item of recurringBills) {
    if (!item.notify) continue;

    const resolved = resolveRecurringCycleInfo(item);
    const dueDateStr = item.customDueDate || calcDueDateStr(
      item.lastPaidDate,
      resolved.validityDays,
      resolved.cycleType,
      resolved.dueDay,
      resolved.cycleInterval,
      resolved.dueMonth
    );
    const nextDue = parseLocalDate(dueDateStr);
    const diffDays = Math.round((nextDue.getTime() - today.getTime()) / 86400000);

    // Trigger untuk H-1 (diffDays === 1), H-0 (diffDays === 0), serta tagihan lewat jatuh tempo (diffDays < 0)
    if (diffDays > 1) continue;

    const stage = diffDays < 0 ? 'overdue' : (diffDays === 1 ? 'h1' : 'h0');
    const notifKey = `${todayStr}|${dueDateStr}|${stage}`;
    const itemId = String(item.id);
    const isForced = forceAll || (forceBillId && forceBillId === itemId);

    const buildNotifCopy = () => {
      if (diffDays < 0) {
        const overdueDays = Math.abs(diffDays);
        return {
          title: 'FinTrack: Tagihan Lewat Jatuh Tempo!',
          body: `Tagihan "${item.name}" (${formatCurrency(item.amount)}) sudah lewat jatuh tempo ${overdueDays} hari! Segera lunasi.`,
          tone: 'rose'
        };
      }
      if (diffDays === 1) {
        return {
          title: 'FinTrack: Pengingat Tagihan H-1',
          body: `Tagihan "${item.name}" (${formatCurrency(item.amount)}) akan jatuh tempo besok!`,
          tone: 'amber'
        };
      }
      return {
        title: 'FinTrack: Tagihan Jatuh Tempo Hari Ini',
        body: `Tagihan "${item.name}" (${formatCurrency(item.amount)}) jatuh tempo hari ini! Segera lakukan pembayaran.`,
        tone: 'rose'
      };
    };

    const existingLog = notifLog[itemId];
    const hasNativeOrBrowserPerm = (typeof NativeBridge !== 'undefined' && NativeBridge.isAndroidNative())
      ? await NativeBridge.ensureNativeNotificationPermission(false)
      : (typeof Notification !== 'undefined' && Notification.permission === 'granted');

    if (!isForced && existingLog && existingLog.key === notifKey) {
      // Jika toast in-app hari ini sudah tercatat tetapi notifikasi sistem belum pernah terkirim (mis. izin baru aktif atau tertahan), kirim notifikasi sistem 1x
      if (!existingLog.sysSent && hasNativeOrBrowserPerm) {
        const copy = buildNotifCopy();
        const sysDelivered = await sendSystemNotification(copy.title, copy.body, `fintrack-rec-${item.id}`, {
          renotify: false,
          extra: { action: 'bill', billId: String(item.id) }
        });
        if (sysDelivered) {
          existingLog.sysSent = true;
          logChanged = true;
        }
      }
      continue;
    }

    // Catat lebih dulu sebelum await async notification agar pemanggilan paralel tidak memicu notif ganda
    notifLog[itemId] = { key: notifKey, sentAt: Date.now(), sysSent: false };
    logChanged = true;

    const copy = buildNotifCopy();
    const sysDelivered = await deliverReminderNotification(
      copy.title,
      copy.body,
      item,
      copy.tone,
      { renotify: isForced, extra: { action: 'bill', billId: String(item.id) } }
    );
    if (sysDelivered) {
      notifLog[itemId].sysSent = true;
    }
  }

  if (logChanged || Object.keys(notifLog).length > 0) {
    saveRecurringNotifLog(notifLog);
  }
}

// ==================== NOTIFIKASI KHUSUS REKONSILIASI MINGGUAN (MINGGU >= 15.00 + TUNDA HARIAN) ====================
const WEEKLY_RECONCILE_NOTIF_KEY = 'vf_reconcile_notif_last_date';
const WEEKLY_RECONCILE_DEFERRED_KEY = 'vf_reconcile_notif_deferred_date';

function clearWeeklyReconcileDeferred() {
  try {
    localStorage.removeItem(WEEKLY_RECONCILE_DEFERRED_KEY);
  } catch (_) {}
  if (typeof NativeBridge !== 'undefined' && NativeBridge.isAndroidNative()) {
    NativeBridge.scheduleNotificationSync(300);
  }
}

function skipWeeklyReconcileToday(dateInput = new Date()) {
  const targetStr = (typeof dateInput === 'string' && dateInput.length >= 10)
    ? dateInput.slice(0, 10)
    : getLocalDateStr(dateInput instanceof Date ? dateInput : new Date());
  try {
    localStorage.setItem(WEEKLY_RECONCILE_NOTIF_KEY, targetStr);
    localStorage.setItem(WEEKLY_RECONCILE_DEFERRED_KEY, targetStr);
  } catch (_) {}
  if (typeof NativeBridge !== 'undefined' && NativeBridge.isAndroidNative()) {
    NativeBridge.scheduleNotificationSync(300);
  }
  if (typeof showAppToast === 'function') {
    showAppToast(
      'Rekonsiliasi Dilewati Hari Ini',
      'Pengingat rekonsiliasi saldo akan muncul kembali besok.',
      { tone: 'slate', duration: 3500, dedupeKey: 'weekly-reconcile-skipped' }
    );
  }
}

async function checkWeeklyReconcileNotification(options = {}) {
  const now = (options && options.now instanceof Date) ? options.now : new Date();
  const force = Boolean(options && options.force);
  const skipDailyGate = Boolean(options && options.skipDailyGate);
  const todayStr = getLocalDateStr(now);

  if (!skipDailyGate && !force
    && typeof isDailySyncBlockedForNotifications === 'function'
    && isDailySyncBlockedForNotifications()) {
    return false;
  }

  let lastNotifDate = '';
  let deferredDate = '';
  try {
    lastNotifDate = localStorage.getItem(WEEKLY_RECONCILE_NOTIF_KEY) || '';
    deferredDate = localStorage.getItem(WEEKLY_RECONCILE_DEFERRED_KEY) || '';
  } catch (_) {}

  const isSundayWindow = (now.getDay() === 0 && now.getHours() >= 15);
  const isDeferredCarryOver = Boolean(deferredDate && deferredDate < todayStr);

  // Trigger pada Minggu >= 15:00 ATAU hari berikutnya setelah user klik "Lewati"
  if (!force && !isSundayWindow && !isDeferredCarryOver) {
    return false;
  }

  try {
    if (!force && lastNotifDate === todayStr) {
      return false;
    }
    localStorage.setItem(WEEKLY_RECONCILE_NOTIF_KEY, todayStr);
  } catch (_) {}

  const isCarryOverOnly = isDeferredCarryOver && !isSundayWindow;
  const title = isCarryOverOnly
    ? 'FinTrack: Pengingat Ulang Rekonsiliasi Saldo'
    : 'FinTrack: Waktunya Rekonsiliasi Saldo';
  const body = isCarryOverOnly
    ? 'Anda melewati rekonsiliasi kemarin. Yuk cocokkan saldo aplikasi dengan saldo asli di menu Pengaturan, atau klik Lewati untuk mengingatkan lagi besok.'
    : 'Sudah hari Minggu sore! Yuk cocokkan saldo aplikasi dengan saldo asli dompet & rekening di menu Pengaturan.';

  if (typeof showAppToast === 'function') {
    showAppToast(title, body, {
      tone: 'amber',
      duration: 25000,
      dedupeKey: `weekly-reconcile-${todayStr}`,
      secondaryActionLabel: 'Lewati',
      onSecondaryAction: () => skipWeeklyReconcileToday(now),
      actionLabel: 'Buka Pengaturan',
      onAction: () => {
        clearWeeklyReconcileDeferred();
        if (typeof switchTab === 'function') switchTab('settings');
      }
    });
  }

  await sendSystemNotification(title, body, `fintrack-weekly-reconcile-${todayStr}`, { renotify: force });
  return true;
}

async function deleteRecurringBill(id) {
  const target = recurringBills.find(r => String(r.id) === String(id));
  if (await showAppConfirm('Hapus pengingat tagihan berulang ini?', 'Hapus Reminder')) {
    // Hapus HANYA item yang memiliki ID bersangkutan
    recurringBills = recurringBills.filter(r => String(r.id) !== String(id));
    if (typeof recordSettingsLog === 'function' && target) {
      recordSettingsLog('Pengingat Tagihan', 'delete', target.name || String(id), ['Pengingat tagihan dihapus']);
    }
    persistState(true);
    renderRecurringBillsWidget();
    if (typeof renderSubscriptionTrackerCard === 'function') renderSubscriptionTrackerCard();
    if (typeof DesktopBridge !== 'undefined' && DesktopBridge.getActiveTrayMode?.() === 'bills') {
      DesktopBridge.renderTrayBillsPopup();
    }
  }
}

// ==================== TOMBOL CEPAT BAYAR PADA KARTU REMINDER ====================
function payRecurringBillQuick(id) {
  const item = recurringBills.find(r => String(r.id) === String(id));
  if (!item) return;

  const calModalEl = document.getElementById('reminder-calendar-modal');
  if (calModalEl && !calModalEl.classList.contains('hidden') && typeof closeModal === 'function') {
    closeModal('reminder-calendar-modal');
  }

  // 1. Buka modal Catat Transaksi tanpa memunculkan numpad otomatis karena nominal sudah terisi
  openTransactionModal(null, { skipAutoNumpad: true, reminderId: String(item.id) });

  // 2. Pastikan tipe transaksi adalah Pengeluaran (Expense) tanpa menimpa isian form dengan default acak
  const expenseRadio = document.querySelector('input[name="tx-type"][value="expense"]');
  if (expenseRadio) {
    expenseRadio.checked = true;
    onTxTypeChange(false);
  }

  // 3. Set Kategori dan OTOMATIS PILIH SUBKATEGORI sesuai kartu reminder
  if (item.categoryId) {
    setVal('tx-category', item.categoryId);
    populateSubcategoriesDropdown();

    const subSelect = document.getElementById('tx-subcategory');
    if (subSelect && item.subcategory) {
      // Cari opsi subkategori yang cocok
      const matchOpt = [...subSelect.options].find(o => 
        o.value.trim().toLowerCase() === item.subcategory.trim().toLowerCase()
      );

      if (matchOpt) {
        subSelect.value = matchOpt.value;
      } else {
        // Jika subkategori kustom belum ada di daftar dropdown, sisipkan otomatis
        const opt = document.createElement('option');
        opt.value = item.subcategory;
        opt.textContent = item.subcategory;
        subSelect.appendChild(opt);
        subSelect.value = item.subcategory;
      }
    }
    if (typeof syncTxCatSubcatDisplays === 'function') {
      syncTxCatSubcatDisplays();
    }
    if (typeof updateTxCustomParameterFields === 'function') {
      updateTxCustomParameterFields();
    }
  }

  // 4. Pilih otomatis Sumber Dana dari pembayaran terakhir tagihan ini (atau riwayat transaksi yang cocok / rekening default)
  const activeAccs = typeof getActiveAccounts === 'function' ? getActiveAccounts() : accounts.filter(a => !a.isArchived);
  let preferredAccountId = '';
  if (item.lastPaidAccountId && activeAccs.some(a => String(a.id) === String(item.lastPaidAccountId))) {
    preferredAccountId = String(item.lastPaidAccountId);
  } else if (typeof transactions !== 'undefined' && Array.isArray(transactions) && item.categoryId) {
    const normSub = String(item.subcategory || '').trim().toLowerCase();
    const normName = String(item.name || '').trim().toLowerCase();
    const matchingHist = transactions
      .filter(t => {
        if (!t || t.type !== 'expense' || !t.accountId) return false;
        if (!activeAccs.some(a => String(a.id) === String(t.accountId))) return false;
        if (String(t.categoryId || '') !== String(item.categoryId)) return false;
        if (normSub && String(t.subcategory || '').trim().toLowerCase() !== normSub) return false;
        return true;
      })
      .sort((a, b) => {
        const nameMatchA = normName && String(a.note || '').trim().toLowerCase().includes(normName) ? 1 : 0;
        const nameMatchB = normName && String(b.note || '').trim().toLowerCase().includes(normName) ? 1 : 0;
        if (nameMatchA !== nameMatchB) return nameMatchB - nameMatchA;
        return String(b.date || '').localeCompare(String(a.date || ''));
      });
    if (matchingHist.length > 0) {
      preferredAccountId = String(matchingHist[0].accountId);
    }
  }
  if (!preferredAccountId) {
    const defAccId = typeof txPreferences !== 'undefined' ? String(txPreferences?.defaultAccountId || '') : '';
    if (defAccId && activeAccs.some(a => String(a.id) === defAccId)) {
      preferredAccountId = defAccId;
    } else if (activeAccs.length > 0) {
      preferredAccountId = String(activeAccs[0].id);
    }
  }
  if (preferredAccountId) {
    setVal('tx-account', preferredAccountId);
  }
  if (typeof syncSearchableSelectDisplay === 'function') {
    syncSearchableSelectDisplay('tx-account');
  }

  // 5. Set Nominal & Keterangan Transaksi
  setVal('tx-amount', formatNumberWithDots(item.amount));
  setVal('tx-note', item.name || (item.subcategory ? `Pembayaran ${item.subcategory}` : 'Pembayaran Tagihan'));

  // 6. Set Tanggal transaksi ke hari ini
  const todayStr = getLocalDateStr();
  setVal('tx-date', todayStr);
}
	
	// ==================== FITUR COLLAPSE KATEGORI DI PENGATURAN ====================
let isSettingCategoryCollapsed = JSON.parse(localStorage.getItem('vf_setting_cat_collapsed') || 'false');

function toggleSettingCategoryCollapse() {
  isSettingCategoryCollapsed = !isSettingCategoryCollapsed;
  localStorage.setItem('vf_setting_cat_collapsed', JSON.stringify(isSettingCategoryCollapsed));
  applySettingCategoryCollapseUI();
}

function applySettingCategoryCollapseUI() {
  if (typeof syncSettingCardCollapseState === 'function') {
    syncSettingCardCollapseState('setting-category-body', 'icon-chevron-cat-setting', 'header-category-setting', isSettingCategoryCollapsed);
    return;
  }
  const body = document.getElementById('setting-category-body');
  const icon = document.getElementById('icon-chevron-cat-setting');
  if (!body) return;

  if (isSettingCategoryCollapsed) {
    body.classList.add('hidden');
    if (icon) icon.setAttribute('data-lucide', 'chevron-down');
  } else {
    body.classList.remove('hidden');
    if (icon) icon.setAttribute('data-lucide', 'chevron-up');
  }
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

// ==================== RINGKASAN & PELACAK LANGGANAN (SUBSCRIPTION TRACKER) ====================
let cachedDetectedSubscriptions = [];
const SUBSCRIPTION_KEYWORD_RE = /\b(netflix|spotify|youtube|icloud|google\s*one|disney|vidio|viu|canva|chatgpt|wifi|indihome|biznet|first\s*media|iconnet|myrepublic|oxygen|gym|fitness|langganan|hosting|domain|adobe|microsoft\s*365|apple\s*music|prime\s*video|crunchyroll|zoom)\b/i;

function computeSubscriptionSummary() {
  const trackedItems = [];
  const existingKeys = new Set();

  (recurringBills || []).forEach(bill => {
    if (!bill) return;
    const resolved = resolveRecurringCycleInfo(bill);
    const nameKey = String(bill.name || '').trim().toLowerCase();
    const subKey = String(bill.subcategory || '').trim().toLowerCase();
    if (nameKey) existingKeys.add(nameKey);
    if (subKey && bill.categoryId) existingKeys.add(`${bill.categoryId}|${subKey}`);

    // Abaikan tagihan 1 kali saja atau bernilai 0 dalam perhitungan langganan berulang
    if (resolved.cycleType === 'once') return;
    const amount = Math.max(0, parseFloat(bill.amount) || 0);
    if (amount <= 0) return;

    let monthlyCost = 0;
    let annualCost = 0;
    let cycleLabel = '';

    if (resolved.cycleType === 'monthly') {
      const iv = Math.max(1, resolved.cycleInterval || 1);
      monthlyCost = amount / iv;
      annualCost = monthlyCost * 12;
      cycleLabel = iv > 1 ? `Per ${iv} Bulan` : `Bulanan (Tgl ${resolved.dueDay || '-'})`;
    } else if (resolved.cycleType === 'yearly') {
      const iv = Math.max(1, resolved.cycleInterval || 1);
      annualCost = amount / iv;
      monthlyCost = annualCost / 12;
      cycleLabel = iv > 1 ? `Per ${iv} Tahun` : 'Tahunan';
    } else {
      const days = Math.max(1, resolved.validityDays || 28);
      annualCost = amount * (365 / days);
      monthlyCost = annualCost / 12;
      cycleLabel = `Siklus ${days} Hari`;
    }

    const cat = (categories || []).find(c => c.id === bill.categoryId);
    const nextDue = bill.customDueDate || calcDueDateStr(bill);
    const excluded = Boolean(bill.excludeFromSubscription);

    trackedItems.push({
      id: String(bill.id),
      name: bill.name || bill.subcategory || 'Langganan',
      categoryId: bill.categoryId || '',
      catName: cat ? cat.name : '-',
      subcategory: bill.subcategory || '',
      amount,
      monthlyCost: Math.round(monthlyCost),
      annualCost: Math.round(annualCost),
      cycleType: resolved.cycleType,
      cycleLabel,
      nextDue,
      excluded
    });
  });

  // Urutkan: yang aktif dulu berdasarkan biaya tahunan terbesar, lalu yang dikecualikan
  trackedItems.sort((a, b) => {
    if (a.excluded !== b.excluded) return a.excluded ? 1 : -1;
    return b.annualCost - a.annualCost;
  });

  const activeItems = trackedItems.filter(it => !it.excluded);
  const totalMonthly = activeItems.reduce((s, it) => s + it.monthlyCost, 0);
  const totalAnnual = activeItems.reduce((s, it) => s + it.annualCost, 0);

  // Deteksi kandidat langganan dari riwayat transaksi yang belum terdaftar sebagai Tagihan Berulang
  const candidateMap = new Map();
  const sortedTxs = [...(transactions || [])]
    .filter(tx => tx && tx.type === 'expense')
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  sortedTxs.forEach(tx => {
    const amt = parseFloat(tx.amount) || 0;
    if (amt <= 0) return;
    const subLower = String(tx.subcategory || '').trim().toLowerCase();
    if (subLower === 'rekonsiliasi') return;

    const noteStr = String(tx.note || '').trim();
    const noteLower = noteStr.toLowerCase();
    const cat = (categories || []).find(c => c.id === tx.categoryId);
    const tags = typeof normalizeTxTags === 'function' ? normalizeTxTags(tx.tags) : (Array.isArray(tx.tags) ? tx.tags : []);
    const hasSubTag = tags.some(t => /langganan|subscription/i.test(String(t)));
    const isPeriodicCat = cat && cat.expenseClass === 'periodic';
    const matchesKw = SUBSCRIPTION_KEYWORD_RE.test(noteStr) || SUBSCRIPTION_KEYWORD_RE.test(tx.subcategory || '');

    if (!matchesKw && !hasSubTag && !(isPeriodicCat && (noteStr || subLower))) return;

    // Lewati bila sudah ada di recurringBills
    if (noteLower && existingKeys.has(noteLower)) return;
    if (tx.categoryId && subLower && existingKeys.has(`${tx.categoryId}|${subLower}`)) return;
    for (const key of existingKeys) {
      if (!key.includes('|') && key.length >= 4 && noteLower && (noteLower.includes(key) || key.includes(noteLower))) {
        return;
      }
    }

    const dedupeKey = `${tx.categoryId || ''}|${subLower || noteLower}`;
    if (!candidateMap.has(dedupeKey)) {
      const displayName = noteStr || tx.subcategory || (cat ? cat.name : 'Langganan');
      candidateMap.set(dedupeKey, {
        name: displayName,
        amount: Math.round(amt),
        categoryId: tx.categoryId || '',
        catName: cat ? cat.name : '-',
        subcategory: tx.subcategory || '',
        lastDate: tx.date || ''
      });
    }
  });

  const detected = Array.from(candidateMap.values()).slice(0, 4);

  return {
    items: trackedItems,
    activeCount: activeItems.length,
    totalMonthly: Math.round(totalMonthly),
    totalAnnual: Math.round(totalAnnual),
    detected
  };
}

function toggleBillSubscriptionExclude(billId) {
  const bill = (recurringBills || []).find(r => String(r.id) === String(billId));
  if (!bill) return;
  bill.excludeFromSubscription = !Boolean(bill.excludeFromSubscription);
  persistState(true);
  renderSubscriptionTrackerCard();
}

function openDetectedSubscriptionQuickAdd(idx) {
  const cand = cachedDetectedSubscriptions[idx];
  if (!cand || typeof openRecurringModal !== 'function') return;

  openRecurringModal(null);

  if (cand.categoryId) {
    setVal('rec-category', cand.categoryId);
    populateSubcategoryOptionsForReminder(cand.categoryId, cand.subcategory || '');
  }
  setVal('rec-name', cand.name);
  setVal('rec-amount', formatNumberWithDots(cand.amount));
  if (cand.lastDate) {
    setVal('rec-last-paid', cand.lastDate);
  }

  const radioMonthly = document.querySelector('input[name="rec-cycle-choice"][value="monthly"]');
  if (radioMonthly) {
    radioMonthly.checked = true;
    onRecCycleChoiceChange('monthly');
  }
  const lastDay = cand.lastDate ? parseInt(cand.lastDate.slice(8, 10), 10) : new Date().getDate();
  if (!isNaN(lastDay) && lastDay >= 1 && lastDay <= 31) {
    setVal('rec-due-day', String(lastDay));
  }
  setVal('rec-monthly-interval', '1');
  if (typeof syncSearchableSelectDisplay === 'function') {
    syncSearchableSelectDisplay('rec-category');
    syncSearchableSelectDisplay('rec-subcategory');
  }
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function renderSubscriptionTrackerCard() {
  const sectionEl = document.getElementById('ana-subscriptions-section');
  if (!sectionEl) return;

  const summary = computeSubscriptionSummary();
  cachedDetectedSubscriptions = summary.detected;

  const isMasked = typeof isMaskActive === 'function'
    ? isMaskActive(typeof isBillsHidden !== 'undefined' ? isBillsHidden : false)
    : false;
  const fmtAmt = (val) => isMasked ? 'Rp ••••••' : formatCurrency(val);

  const activeOrTrackedHtml = summary.items.length > 0 ? `
    <div class="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-slate-50/50 overflow-hidden">
      ${summary.items.map(item => {
        const dueDisplay = item.nextDue
          ? parseLocalDate(item.nextDue).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
          : '-';
        return `
          <div class="p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${item.excluded ? 'opacity-60 bg-slate-50' : 'bg-white'}">
            <div class="min-w-0 flex-1 space-y-1">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-xs sm:text-sm font-bold text-slate-900 truncate">${escapeHtml(item.name)}</span>
                <span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">${escapeHtml(item.cycleLabel)}</span>
                ${item.excluded ? '<span class="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-500 border border-slate-200">Dikecualikan</span>' : ''}
              </div>
              <div class="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                <span>${escapeHtml(item.catName)}${item.subcategory ? ' • ' + escapeHtml(item.subcategory) : ''}</span>
                <span class="text-slate-300">•</span>
                <span>Jatuh tempo: <strong class="text-slate-700">${escapeHtml(dueDisplay)}</strong></span>
              </div>
            </div>

            <div class="flex items-center justify-between sm:justify-end gap-3 shrink-0">
              <div class="text-left sm:text-right tabular-nums">
                <div class="text-xs sm:text-sm font-extrabold text-slate-900">${fmtAmt(item.monthlyCost)}<span class="text-[10px] font-medium text-slate-400"> / bln</span></div>
                <div class="text-[11px] text-slate-500">${fmtAmt(item.annualCost)} / thn</div>
              </div>
              <div class="flex items-center gap-1.5">
                <button type="button" onclick="toggleBillSubscriptionExclude('${escapeHtml(item.id)}')" data-tooltip="${item.excluded ? 'Masukkan kembali ke ringkasan langganan' : 'Kecualikan dari total langganan'}" class="h-8 px-2.5 rounded-lg border text-[11px] font-semibold transition whitespace-nowrap ${item.excluded ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200' : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200'}">
                  ${item.excluded ? 'Sertakan' : 'Kecualikan'}
                </button>
                <button type="button" onclick="openRecurringModal('${escapeHtml(item.id)}')" data-tooltip="Ubah tagihan" aria-label="Ubah tagihan" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 transition shrink-0">
                  <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
                </button>
              </div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  ` : `
    <div class="p-5 text-center space-y-2.5 border border-dashed border-slate-200 rounded-xl bg-slate-50/60">
      <p class="text-xs font-bold text-slate-700">Belum ada langganan atau tagihan rutin yang dilacak</p>
      <p class="text-[11px] text-slate-500 max-w-md mx-auto">Tambahkan WiFi, listrik, kos, atau langganan streaming ke Pengingat Tagihan Berulang agar akumulasi beban bulanan &amp; tahunan Anda langsung terhitung otomatis di sini.</p>
      <button type="button" onclick="openRecurringModal()" class="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition">
        <i data-lucide="plus" class="w-3.5 h-3.5"></i> Tambah Langganan / Tagihan
      </button>
    </div>
  `;

  const detectedHtml = summary.detected.length > 0 ? `
    <div class="p-3.5 rounded-xl border border-amber-200 bg-amber-50/60 space-y-2.5">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2">
          <i data-lucide="sparkles" class="w-4 h-4 text-amber-600 shrink-0"></i>
          <span class="text-xs font-bold text-amber-950">Terdeteksi dari Riwayat Transaksi (${summary.detected.length})</span>
        </div>
        <span class="text-[11px] text-amber-800">Klik + Lacak untuk memantau biaya rutin ini.</span>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
        ${summary.detected.map((cand, idx) => `
          <div class="p-2.5 rounded-xl bg-white border border-amber-200/70 flex items-center justify-between gap-2 shadow-2xs">
            <div class="min-w-0 flex-1">
              <div class="text-xs font-bold text-slate-900 truncate">${escapeHtml(cand.name)}</div>
              <div class="text-[11px] text-slate-500 truncate">${escapeHtml(cand.catName)}${cand.subcategory ? ' • ' + escapeHtml(cand.subcategory) : ''} • <strong class="text-slate-700">${fmtAmt(cand.amount)}</strong></div>
            </div>
            <button type="button" onclick="openDetectedSubscriptionQuickAdd(${idx})" class="h-7 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 transition whitespace-nowrap">
              <i data-lucide="plus" class="w-3 h-3"></i> Lacak
            </button>
          </div>
        `).join('')}
      </div>
    </div>
  ` : '';

  sectionEl.innerHTML = `
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <h3 class="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
          <i data-lucide="repeat" class="w-5 h-5 text-indigo-600 shrink-0"></i>
          <span>Ringkasan &amp; Pelacak Langganan (Subscription Tracker)</span>
        </h3>
        <p class="text-xs text-slate-500 mt-0.5">Akumulasi biaya komitmen rutin per bulan dan per tahun agar evaluasi efisiensi langganan lebih mudah.</p>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <button type="button" onclick="openRecurringModal()" class="h-8 px-3 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 transition whitespace-nowrap">
          <i data-lucide="plus" class="w-3.5 h-3.5"></i> Tambah Tagihan
        </button>
      </div>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <div class="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 space-y-1">
        <span class="text-[11px] font-semibold text-slate-400 block uppercase">Total Langganan / Bulan</span>
        <div class="text-lg font-extrabold text-indigo-700 tabular-nums">${fmtAmt(summary.totalMonthly)}</div>
        <span class="text-[10px] text-slate-500">Rata-rata komitmen bulanan</span>
      </div>
      <div class="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 space-y-1">
        <span class="text-[11px] font-semibold text-slate-400 block uppercase">Total Langganan / Tahun</span>
        <div class="text-lg font-extrabold text-rose-600 tabular-nums">${fmtAmt(summary.totalAnnual)}</div>
        <span class="text-[10px] text-slate-500">Proyeksi beban 12 bulan</span>
      </div>
      <div class="p-3.5 bg-indigo-50/60 rounded-xl border border-indigo-200 space-y-1">
        <span class="text-[11px] font-bold text-indigo-900 block uppercase">Langganan Aktif Dilacak</span>
        <div class="text-lg font-black text-indigo-950 tabular-nums">${summary.activeCount} Item</div>
        <span class="text-[10px] text-indigo-700">Diurutkan dari beban tahunan terbesar</span>
      </div>
    </div>

    ${activeOrTrackedHtml}
    ${detectedHtml}
  `;

  if (typeof lucide !== 'undefined') lucide.createIcons();
}

	
