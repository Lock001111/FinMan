// ==================== Core Helpers: Local Dates, Toast/Dialog Modals, DOM, Currency, Title Case ====================

// --- LOCAL DATE & TIMEZONE-SAFE HELPERS ---
function getLocalDateStr(dateInput = new Date()) {
  const d = (dateInput instanceof Date) ? dateInput : new Date(dateInput);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

let __ftUniqueIdSeq = 0;

function generateUniqueTxId(prefix = 'tx') {
  __ftUniqueIdSeq = (__ftUniqueIdSeq + 1) % 1000000;
  return `${prefix}-${Date.now()}-${__ftUniqueIdSeq.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function parseLocalDate(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }
  const clean = dateStr.slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length === 3 && parts.every(n => !isNaN(n))) {
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    d.setHours(0, 0, 0, 0);
    return d;
  }
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) {
    const fallback = new Date();
    fallback.setHours(0, 0, 0, 0);
    return fallback;
  }
  d.setHours(0, 0, 0, 0);
  return d;
}

// --- CUSTOM PAYDAY / REPORTING CYCLE HELPERS ---
function getCustomPaydayDate() {
  const raw = (typeof uiPrefs !== 'undefined' && uiPrefs) ? parseInt(uiPrefs.customPaydayDate, 10) : 1;
  return (!isNaN(raw) && raw >= 1 && raw <= 31) ? raw : 1;
}

function getCustomPaydaySpec(overrideSpec = null) {
  let rawMode = 'date';
  let rawDate = 1;
  let rawOffset = 1;

  if (typeof overrideSpec === 'number') {
    rawMode = 'date';
    rawDate = parseInt(overrideSpec, 10);
  } else if (typeof overrideSpec === 'string') {
    const trimmed = overrideSpec.trim();
    if (trimmed.startsWith('eom:')) {
      rawMode = 'eom';
      rawOffset = parseInt(trimmed.slice(4), 10);
    } else {
      rawMode = 'date';
      rawDate = parseInt(trimmed, 10);
    }
  } else if (overrideSpec && typeof overrideSpec === 'object') {
    rawMode = overrideSpec.mode === 'eom' || overrideSpec.customPaydayMode === 'eom' ? 'eom' : 'date';
    rawDate = parseInt(overrideSpec.date ?? overrideSpec.paydayDay ?? overrideSpec.customPaydayDate ?? 1, 10);
    rawOffset = parseInt(overrideSpec.eomOffset ?? overrideSpec.paydayEomOffset ?? overrideSpec.customPaydayEomOffset ?? 1, 10);
  } else if (typeof uiPrefs !== 'undefined' && uiPrefs) {
    rawMode = uiPrefs.customPaydayMode === 'eom' ? 'eom' : 'date';
    rawDate = parseInt(uiPrefs.customPaydayDate, 10);
    rawOffset = parseInt(uiPrefs.customPaydayEomOffset, 10);
  }

  const mode = rawMode === 'eom' ? 'eom' : 'date';
  const date = (!isNaN(rawDate) && rawDate >= 1 && rawDate <= 31) ? rawDate : 1;
  const eomOffset = (!isNaN(rawOffset) && rawOffset >= 0 && rawOffset <= 15) ? rawOffset : 1;
  const isCustom = mode === 'eom' || date > 1;
  const optionValue = mode === 'eom' ? `eom:${eomOffset}` : String(date);
  const shortLabel = mode === 'eom'
    ? (eomOffset === 0 ? 'Akhir Bulan (H-0)' : `H-${eomOffset} Akhir Bulan`)
    : (date === 1 ? 'Tgl 1' : `Tgl ${date}`);

  return { mode, date, eomOffset, isCustom, optionValue, shortLabel };
}

function isCustomPaydayCycleActive(overrideSpec = null) {
  return Boolean(getCustomPaydaySpec(overrideSpec).isCustom);
}

function getReportingPeriodRange(monthStr, paydaySpec = null) {
  const spec = getCustomPaydaySpec(paydaySpec);
  const fallbackNow = new Date();
  let y = fallbackNow.getFullYear();
  let m = fallbackNow.getMonth() + 1;
  if (typeof monthStr === 'string' && /^\d{4}-\d{2}/.test(monthStr)) {
    const parts = monthStr.slice(0, 7).split('-').map(Number);
    if (!isNaN(parts[0]) && parts[0] > 1900) y = parts[0];
    if (!isNaN(parts[1]) && parts[1] >= 1 && parts[1] <= 12) m = parts[1];
  }
  const monthKey = `${y}-${String(m).padStart(2, '0')}`;
  const mNames = typeof monthNamesID !== 'undefined' ? monthNamesID : ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  const mShort = typeof monthShortID !== 'undefined' ? monthShortID : ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const label = `${mNames[m - 1]} ${y}`;

  if (!spec.isCustom) {
    const lastDay = new Date(y, m, 0).getDate();
    const startDate = `${monthKey}-01`;
    const endDate = `${monthKey}-${String(lastDay).padStart(2, '0')}`;
    return {
      monthKey,
      year: y,
      month: m,
      paydayMode: 'date',
      paydayDay: 1,
      paydayEomOffset: 0,
      paydayLabel: 'Tgl 1',
      isCustomCycle: false,
      startDate,
      endDate,
      daysInPeriod: lastDay,
      label,
      shortRangeLabel: `1–${lastDay} ${mShort[m - 1]} ${y}`
    };
  }

  const prevMonthFirst = new Date(y, m - 2, 1);
  const prevY = prevMonthFirst.getFullYear();
  const prevM = prevMonthFirst.getMonth() + 1;
  const lastDayPrev = new Date(prevY, prevM, 0).getDate();
  const lastDayCur = new Date(y, m, 0).getDate();

  let startDay, endDay;
  if (spec.mode === 'eom') {
    startDay = Math.max(1, lastDayPrev - spec.eomOffset);
    const nextStartDay = Math.max(1, lastDayCur - spec.eomOffset);
    endDay = Math.max(1, nextStartDay - 1);
  } else {
    startDay = Math.min(spec.date, lastDayPrev);
    endDay = Math.max(1, Math.min(spec.date, lastDayCur) - 1);
  }

  const startDateObj = new Date(prevY, prevM - 1, startDay);
  startDateObj.setHours(0, 0, 0, 0);

  const endDateObj = new Date(y, m - 1, endDay);
  endDateObj.setHours(0, 0, 0, 0);

  const daysInPeriod = Math.max(1, Math.round((endDateObj.getTime() - startDateObj.getTime()) / 86400000) + 1);
  const startDate = getLocalDateStr(startDateObj);
  const endDate = getLocalDateStr(endDateObj);
  const prevYearSuffix = (prevY !== y) ? ` ${prevY}` : '';
  const shortRangeLabel = `${startDay} ${mShort[prevM - 1]}${prevYearSuffix} – ${endDay} ${mShort[m - 1]} ${y}`;

  return {
    monthKey,
    year: y,
    month: m,
    paydayMode: spec.mode,
    paydayDay: spec.date,
    paydayEomOffset: spec.eomOffset,
    paydayLabel: spec.shortLabel,
    isCustomCycle: true,
    startDate,
    endDate,
    daysInPeriod,
    label,
    shortRangeLabel
  };
}

function getReportingYearRange(yearInput, paydaySpec = null) {
  const spec = getCustomPaydaySpec(paydaySpec);
  const y = parseInt(yearInput, 10) || new Date().getFullYear();
  const cycles = [];
  for (let m = 1; m <= 12; m++) {
    cycles.push(getReportingPeriodRange(`${y}-${String(m).padStart(2, '0')}`, spec));
  }
  const startDate = cycles[0].startDate;
  const endDate = cycles[11].endDate;
  const daysInPeriod = Math.max(1, Math.round((parseLocalDate(endDate).getTime() - parseLocalDate(startDate).getTime()) / 86400000) + 1);
  const mShort = typeof monthShortID !== 'undefined' ? monthShortID : ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const sParts = startDate.split('-').map(Number);
  const eParts = endDate.split('-').map(Number);
  const shortRangeLabel = !spec.isCustom
    ? `1 Jan – 31 Des ${y}`
    : `${sParts[2]} ${mShort[sParts[1] - 1]} ${sParts[0]} – ${eParts[2]} ${mShort[eParts[1] - 1]} ${eParts[0]}`;

  return {
    year: y,
    yearKey: String(y),
    paydayMode: spec.mode,
    paydayDay: spec.date,
    paydayEomOffset: spec.eomOffset,
    paydayLabel: spec.shortLabel,
    isCustomCycle: spec.isCustom,
    startDate,
    endDate,
    daysInPeriod,
    cycles,
    shortRangeLabel
  };
}

function isDateInReportingPeriod(dateStr, periodPrefix, paydaySpec = null) {
  if (!dateStr || !periodPrefix) return false;
  const cleanDate = String(dateStr).slice(0, 10);
  const prefix = String(periodPrefix).trim();
  const spec = getCustomPaydaySpec(paydaySpec);

  if (/^\d{4}-\d{2}$/.test(prefix)) {
    if (!spec.isCustom) return cleanDate.startsWith(prefix);
    const range = getReportingPeriodRange(prefix, spec);
    return cleanDate >= range.startDate && cleanDate <= range.endDate;
  }
  if (/^\d{4}$/.test(prefix)) {
    if (!spec.isCustom) return cleanDate.startsWith(prefix);
    const yRange = getReportingYearRange(prefix, spec);
    return cleanDate >= yRange.startDate && cleanDate <= yRange.endDate;
  }
  return cleanDate.startsWith(prefix);
}

function getReportingPeriodForDate(dateInput = new Date(), paydaySpec = null) {
  const spec = getCustomPaydaySpec(paydaySpec);
  const cleanDate = (dateInput instanceof Date)
    ? getLocalDateStr(dateInput)
    : String(dateInput || getLocalDateStr()).slice(0, 10);
  const parts = cleanDate.split('-').map(Number);
  const y = parts[0] || new Date().getFullYear();
  const m = parts[1] || (new Date().getMonth() + 1);
  const curKey = `${y}-${String(m).padStart(2, '0')}`;
  if (!spec.isCustom) return curKey;

  const nextObj = new Date(y, m, 1);
  const nextKey = `${nextObj.getFullYear()}-${String(nextObj.getMonth() + 1).padStart(2, '0')}`;
  const prevObj = new Date(y, m - 2, 1);
  const prevKey = `${prevObj.getFullYear()}-${String(prevObj.getMonth() + 1).padStart(2, '0')}`;

  if (isDateInReportingPeriod(cleanDate, curKey, spec)) return curKey;
  if (isDateInReportingPeriod(cleanDate, nextKey, spec)) return nextKey;
  if (isDateInReportingPeriod(cleanDate, prevKey, spec)) return prevKey;
  return curKey;
}

function getCurrentReportingMonthStr(paydaySpec = null) {
  return getReportingPeriodForDate(getLocalDateStr(), paydaySpec);
}

function getElapsedReportingPeriodsCount(yearInput, paydaySpec = null) {
  const y = parseInt(yearInput, 10) || new Date().getFullYear();
  const spec = getCustomPaydaySpec(paydaySpec);
  const todayStr = getLocalDateStr();
  const yRange = getReportingYearRange(y, spec);
  return yRange.cycles.filter(c => c.startDate <= todayStr).length;
}

function getRolling12MonthKeys(anchorMonthKey = null, paydaySpec = null) {
  const spec = getCustomPaydaySpec(paydaySpec);
  const fallbackMonth = getCurrentReportingMonthStr(spec);
  const anchor = (typeof anchorMonthKey === 'string' && /^\d{4}-\d{2}/.test(anchorMonthKey))
    ? anchorMonthKey.slice(0, 7)
    : fallbackMonth;
  const parts = anchor.split('-').map(Number);
  const anchorY = (!isNaN(parts[0]) && parts[0] > 1900) ? parts[0] : new Date().getFullYear();
  const anchorM = (!isNaN(parts[1]) && parts[1] >= 1 && parts[1] <= 12) ? parts[1] : (new Date().getMonth() + 1);
  const mShort = typeof monthShortID !== 'undefined' ? monthShortID : ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

  const items = [];
  for (let offset = -11; offset <= 0; offset++) {
    const d = new Date(anchorY, anchorM - 1 + offset, 1);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const key = `${y}-${String(m).padStart(2, '0')}`;
    const range = getReportingPeriodRange(key, spec);
    items.push({
      key,
      year: y,
      month: m,
      label: `${mShort[m - 1]} ${String(y).slice(-2)}`,
      fullLabel: `${mShort[m - 1]} ${y}`,
      range
    });
  }
  return items;
}

function getAvailableTransactionYears(minRecentYears = 3, paydaySpec = null) {
  const spec = getCustomPaydaySpec(paydaySpec);
  const nowY = new Date().getFullYear();
  const yearSet = new Set();
  for (let i = minRecentYears - 1; i >= 0; i--) {
    yearSet.add(nowY - i);
  }
  if (typeof transactions !== 'undefined' && Array.isArray(transactions)) {
    transactions.forEach(tx => {
      if (!tx || !tx.date) return;
      const pKey = spec.isCustom ? getReportingPeriodForDate(tx.date, spec) : String(tx.date).slice(0, 7);
      const y = parseInt(pKey.slice(0, 4), 10);
      if (!isNaN(y) && y >= 1970 && y <= nowY + 5) {
        yearSet.add(y);
      }
    });
  }
  return Array.from(yearSet).sort((a, b) => a - b);
}

function getPeriodDailyDates(monthKey, paydaySpec = null) {
  const spec = getCustomPaydaySpec(paydaySpec);
  const range = getReportingPeriodRange(monthKey, spec);
  const todayStr = getLocalDateStr();
  const mShort = typeof monthShortID !== 'undefined' ? monthShortID : ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const startObj = parseLocalDate(range.startDate);
  const endObj = parseLocalDate(range.endDate);
  const days = [];
  const cursor = new Date(startObj.getTime());
  let guard = 0;
  while (cursor <= endObj && guard < 40) {
    const dStr = getLocalDateStr(cursor);
    const dayNum = cursor.getDate();
    const monNum = cursor.getMonth() + 1;
    const label = spec.isCustom ? `${dayNum} ${mShort[monNum - 1]}` : `Tgl ${dayNum}`;
    days.push({
      dateStr: dStr,
      dayNum,
      label,
      isFuture: dStr > todayStr
    });
    cursor.setDate(cursor.getDate() + 1);
    guard++;
  }
  const elapsedDaysCount = days.filter(d => !d.isFuture).length;
  return { range, todayStr, days, daysInPeriod: days.length, elapsedDaysCount };
}

// --- NON-BLOCKING IN-APP TOAST & DIALOG HELPERS ---
function showAppToast(title, body, options = {}) {
  const stack = document.getElementById('app-toast-stack');
  if (!stack) return;

  const {
    actionLabel = '',
    onAction = null,
    secondaryActionLabel = '',
    onSecondaryAction = null,
    duration = 9000,
    tone = 'amber',
    dedupeKey = ''
  } = options;
  if (dedupeKey) {
    const existing = [...stack.querySelectorAll('[data-toast-key]')].find(el => el.dataset.toastKey === dedupeKey);
    if (existing) existing.remove();
  }

  const toneCls = tone === 'rose'
    ? 'border-rose-300 bg-rose-50 text-rose-950'
    : tone === 'emerald'
      ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
      : tone === 'slate'
        ? 'border-slate-300 bg-slate-50 text-slate-900'
        : 'border-amber-300 bg-amber-50 text-amber-950';

  const card = document.createElement('div');
  if (dedupeKey) card.dataset.toastKey = dedupeKey;
  card.className = `pointer-events-auto p-3.5 rounded-2xl border shadow-xl ${toneCls} flex flex-col gap-2 transition-all duration-200`;
  card.innerHTML = `
    <div class="flex items-start justify-between gap-2">
      <div class="min-w-0 flex-1">
        <div class="text-xs font-extrabold">${escapeHtml(title)}</div>
        <div class="text-[11px] opacity-90 mt-0.5 leading-snug">${escapeHtml(body)}</div>
      </div>
      <button type="button" class="toast-close-btn w-7 h-7 inline-flex items-center justify-center rounded-lg hover:bg-black/5 text-slate-500 shrink-0" aria-label="Tutup">
        <i data-lucide="x" class="w-3.5 h-3.5"></i>
      </button>
    </div>
  `;

  const hasPrimary = Boolean(actionLabel && typeof onAction === 'function');
  const hasSecondary = Boolean(secondaryActionLabel && typeof onSecondaryAction === 'function');
  if (hasPrimary || hasSecondary) {
    const btnWrap = document.createElement('div');
    btnWrap.className = 'flex items-center justify-end gap-2 flex-wrap';
    if (hasSecondary) {
      const secBtn = document.createElement('button');
      secBtn.type = 'button';
      secBtn.className = 'px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-[11px] font-semibold transition';
      secBtn.textContent = secondaryActionLabel;
      secBtn.onclick = () => {
        card.remove();
        onSecondaryAction();
      };
      btnWrap.appendChild(secBtn);
    }
    if (hasPrimary) {
      const actBtn = document.createElement('button');
      actBtn.type = 'button';
      actBtn.className = 'px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-xs transition';
      actBtn.textContent = actionLabel;
      actBtn.onclick = () => {
        card.remove();
        onAction();
      };
      btnWrap.appendChild(actBtn);
    }
    card.appendChild(btnWrap);
  }

  const closeBtn = card.querySelector('.toast-close-btn');
  if (closeBtn) closeBtn.onclick = () => card.remove();

  stack.appendChild(card);
  if (typeof lucide !== 'undefined') lucide.createIcons();

  if (duration > 0) {
    setTimeout(() => {
      if (card.parentNode) card.remove();
    }, duration);
  }
}

const appDialogQueue = [];
let isAppDialogOpen = false;

function processAppDialogQueue() {
  if (isAppDialogOpen || appDialogQueue.length === 0) return;
  const modal = document.getElementById('app-dialog-modal');
  if (!modal) return;

  isAppDialogOpen = true;
  const item = appDialogQueue.shift();

  const titleEl = document.getElementById('app-dialog-title');
  const msgEl = document.getElementById('app-dialog-message');
  const inputWrap = document.getElementById('app-dialog-input-wrap');
  const inputEl = document.getElementById('app-dialog-input');
  const cancelBtn = document.getElementById('app-dialog-cancel');
  const okBtn = document.getElementById('app-dialog-ok');

  if (titleEl) titleEl.textContent = item.title || 'Pemberitahuan';
  if (msgEl) msgEl.textContent = item.message || '';

  if (item.mode === 'prompt') {
    if (inputWrap) inputWrap.classList.remove('hidden');
    if (inputEl) {
      inputEl.type = item.inputType || 'password';
      inputEl.maxLength = item.maxLength || 6;
      inputEl.placeholder = item.placeholder || '';
      inputEl.value = item.defaultValue || '';
    }
  } else {
    if (inputWrap) inputWrap.classList.add('hidden');
  }

  if (cancelBtn) {
    cancelBtn.textContent = item.cancelLabel || 'Batal';
    if (item.mode === 'confirm' || item.mode === 'prompt') {
      cancelBtn.classList.remove('hidden');
    } else {
      cancelBtn.classList.add('hidden');
    }
  }
  if (okBtn) {
    okBtn.textContent = item.okLabel || 'OK';
  }

  const finish = (val) => {
    modal.classList.add('hidden');
    isAppDialogOpen = false;
    item.resolve(val);
    processAppDialogQueue();
  };

  if (okBtn) {
    okBtn.onclick = () => {
      if (item.mode === 'prompt') finish(inputEl ? inputEl.value : '');
      else if (item.mode === 'confirm') finish(true);
      else finish(undefined);
    };
  }
  if (cancelBtn) {
    cancelBtn.onclick = () => {
      if (item.mode === 'prompt') finish(null);
      else finish(false);
    };
  }
  if (inputEl && item.mode === 'prompt') {
    inputEl.onkeydown = (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        okBtn?.click();
      }
    };
  }

  modal.classList.remove('hidden');
  if (typeof lucide !== 'undefined') lucide.createIcons();
  if (item.mode === 'prompt' && inputEl) {
    setTimeout(() => inputEl.focus(), 50);
  } else if (okBtn) {
    setTimeout(() => okBtn.focus(), 50);
  }
}

function showAppAlert(message, title = 'Pemberitahuan') {
  return new Promise((resolve) => {
    appDialogQueue.push({ mode: 'alert', title, message: String(message ?? ''), resolve });
    processAppDialogQueue();
  });
}

function showAppConfirm(message, title = 'Konfirmasi', options = {}) {
  return new Promise((resolve) => {
    appDialogQueue.push({
      mode: 'confirm',
      title,
      message: String(message ?? ''),
      okLabel: options.okLabel || 'OK',
      cancelLabel: options.cancelLabel || 'Batal',
      resolve
    });
    processAppDialogQueue();
  });
}

function showAppPrompt(message, options = {}) {
  return new Promise((resolve) => {
    appDialogQueue.push({
      mode: 'prompt',
      title: options.title || 'Masukkan Data',
      message: String(message ?? ''),
      inputType: options.inputType || 'password',
      maxLength: options.maxLength || 6,
      placeholder: options.placeholder || '',
      defaultValue: options.defaultValue || '',
      resolve
    });
    processAppDialogQueue();
  });
}

// Override alert() bawaan browser agar aman di dalam iframe dan PWA mobile
window.alert = (msg) => { showAppAlert(msg); };

// --- GLOBAL RESPONSIVE TOOLTIP ENGINE (PC HOVER/FOCUS & MOBILE LONG-PRESS) ---
let activeTooltipTarget = null;
let tooltipTouchTimer = null;
let tooltipHideTimer = null;

function positionAppTooltip(el, tip) {
  const rect = el.getBoundingClientRect();
  tip.classList.remove('hidden');
  tip.style.left = '0px';
  tip.style.top = '0px';

  const tipRect = tip.getBoundingClientRect();
  const margin = 8;
  let left = rect.left + (rect.width / 2) - (tipRect.width / 2);
  left = Math.max(margin, Math.min(window.innerWidth - tipRect.width - margin, left));

  let top = rect.top - tipRect.height - 8;
  if (top < margin) {
    top = rect.bottom + 8;
  }
  if (top + tipRect.height > window.innerHeight - margin) {
    top = Math.max(margin, window.innerHeight - tipRect.height - margin);
  }

  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
}

function showAppTooltip(el, autoHideMs = 0) {
  if (!el) return;
  const text = el.getAttribute('data-tooltip');
  const tip = document.getElementById('app-tooltip');
  if (!text || !tip) return;

  if (tooltipHideTimer) {
    clearTimeout(tooltipHideTimer);
    tooltipHideTimer = null;
  }

  activeTooltipTarget = el;
  tip.textContent = text;
  positionAppTooltip(el, tip);

  if (autoHideMs > 0) {
    tooltipHideTimer = setTimeout(() => {
      hideAppTooltip();
    }, autoHideMs);
  }
}

function hideAppTooltip() {
  const tip = document.getElementById('app-tooltip');
  if (tip) tip.classList.add('hidden');
  activeTooltipTarget = null;
  if (tooltipTouchTimer) {
    clearTimeout(tooltipTouchTimer);
    tooltipTouchTimer = null;
  }
  if (tooltipHideTimer) {
    clearTimeout(tooltipHideTimer);
    tooltipHideTimer = null;
  }
}

document.addEventListener('mouseover', (e) => {
  const target = e.target.closest('[data-tooltip]');
  if (target) {
    if (target !== activeTooltipTarget) showAppTooltip(target);
  } else if (activeTooltipTarget) {
    hideAppTooltip();
  }
});

document.addEventListener('mouseout', (e) => {
  if (!activeTooltipTarget) return;
  const related = e.relatedTarget?.closest?.('[data-tooltip]');
  if (related !== activeTooltipTarget) hideAppTooltip();
});

document.addEventListener('focusin', (e) => {
  const target = e.target.closest('[data-tooltip]');
  if (target) showAppTooltip(target);
});

document.addEventListener('focusout', () => {
  hideAppTooltip();
});

document.addEventListener('click', () => {
  hideAppTooltip();
});

document.addEventListener('touchstart', (e) => {
  const target = e.target.closest('[data-tooltip]');
  if (!target) {
    hideAppTooltip();
    return;
  }
  if (tooltipTouchTimer) clearTimeout(tooltipTouchTimer);
  tooltipTouchTimer = setTimeout(() => {
    showAppTooltip(target, 2200);
  }, 420);
}, { passive: true });

document.addEventListener('touchend', () => {
  if (tooltipTouchTimer) {
    clearTimeout(tooltipTouchTimer);
    tooltipTouchTimer = null;
  }
}, { passive: true });

window.addEventListener('scroll', hideAppTooltip, true);
window.addEventListener('resize', hideAppTooltip);

// --- GLOBAL SAFE DOM MANIPULATION HELPERS ---
function setText(id, txt) {
  const el = document.getElementById(id);
  if (el) el.textContent = txt;
}

function setVal(id, val) {
  const el = document.getElementById(id);
  if (el) {
    el.value = val;
    if (typeof syncSearchableSelectDisplay === 'function') {
      syncSearchableSelectDisplay(id);
    }
  }
}

function compareLabelsAsc(a, b) {
  return String(a || '').localeCompare(String(b || ''), 'id', { sensitivity: 'base' });
}

// ==================== UNIVERSAL INLINE SEARCHABLE COMBOBOX ENGINE ====================
const SEARCHABLE_SELECT_IDS = [
  'param-filter-category',
  'pref-default-category',
  'pref-default-income-category',
  'qcat-target-cat',
  'budget-cat-select',
  'tpl-category',
  'tpl-subcategory',
  'rec-category',
  'rec-subcategory',
  'param-modal-category',
  'param-modal-subcategory',
  'bulk-edit-category-select',
  'bulk-edit-subcategory-select',
  'ext-default-expense-cat',
  'trend-source-select',
  'trend-cashflow-account',
  'trend-expense-account-filter',
  'cmp-account-filter',
  'trend-custom-param-select',
  'pref-default-account',
  'pref-default-income-account',
  'pref-default-transfer-from',
  'pref-default-transfer-to',
  'tx-account',
  'tx-to-account',
  'tpl-account',
  'tpl-to-account',
  'bulk-edit-account-select',
  'ext-default-account',
  'goal-linked-account',
  'goal-action-account',
  'inv-linked-account',
  'rec-history-account-filter',
  'inv-history-asset-select'
];

const searchableSelectState = {};

function getSearchableSelectState(selectId) {
  if (!searchableSelectState[selectId]) {
    searchableSelectState[selectId] = {
      searchActive: false,
      activeIndex: -1,
      blurTimer: null
    };
  }
  return searchableSelectState[selectId];
}

function isSpecialEmptySelectLabel(label) {
  const clean = String(label || '').trim().toLowerCase();
  return clean.startsWith('-- pilih') || clean.startsWith('-- belum') || clean === '';
}

function getSearchableSelectOptions(selectId) {
  const sel = document.getElementById(selectId);
  if (!sel) return [];
  return [...sel.options].map(o => ({
    value: o.value,
    label: o.textContent || ''
  }));
}

function getFilteredSearchableSelectOptions(selectId, useQuery = false) {
  const inp = document.getElementById(`${selectId}-search`);
  const allOpts = getSearchableSelectOptions(selectId);
  const q = useQuery ? String(inp?.value || '').trim().toLowerCase() : '';
  if (!q) return allOpts;

  const matched = allOpts.filter(opt => {
    const lbl = opt.label.toLowerCase();
    if (opt.value === '' && isSpecialEmptySelectLabel(opt.label)) {
      return false;
    }
    if (opt.value === '' && (lbl.includes('tanpa') || lbl.includes('tidak dipilih') || lbl.includes('semua'))) {
      return lbl.includes(q);
    }
    return lbl.includes(q) || String(opt.value || '').toLowerCase().includes(q);
  });

  matched.sort((a, b) => {
    const aStarts = a.label.toLowerCase().startsWith(q) ? 0 : 1;
    const bStarts = b.label.toLowerCase().startsWith(q) ? 0 : 1;
    if (aStarts !== bStarts) return aStarts - bStarts;
    return compareLabelsAsc(a.label, b.label);
  });
  return matched;
}

function syncSearchableSelectDisplay(selectId) {
  const sel = document.getElementById(selectId);
  const inp = document.getElementById(`${selectId}-search`);
  if (!sel || !inp || sel.dataset.searchableEnhanced !== '1') return;

  const opts = [...sel.options];
  const matched = opts.find(o => o.value === sel.value) || opts[0];
  if (!matched) {
    inp.value = '';
    inp.placeholder = '-- Pilih / Cari --';
    return;
  }

  const text = matched.textContent || '';
  if (matched.value === '' && (isSpecialEmptySelectLabel(text) || text.toLowerCase().includes('tanpa') || text.toLowerCase().includes('tidak ada subkategori'))) {
    inp.value = '';
    inp.placeholder = text;
  } else {
    inp.value = text;
    if (!inp.placeholder) inp.placeholder = '-- Pilih / Cari --';
  }
}

function renderSearchableSelectDropdown(selectId) {
  const dd = document.getElementById(`${selectId}-dropdown`);
  const sel = document.getElementById(selectId);
  if (!dd || !sel) return;

  const st = getSearchableSelectState(selectId);
  const filtered = getFilteredSearchableSelectOptions(selectId, Boolean(st.searchActive));
  const currentVal = sel.value || '';

  if (filtered.length === 0) {
    dd.innerHTML = `<div class="px-2.5 py-2 text-[11px] text-slate-400 italic text-center">Tidak ada pilihan cocok</div>`;
    st.activeIndex = -1;
    return;
  }

  if (st.activeIndex >= filtered.length) {
    st.activeIndex = filtered.length - 1;
  }

  dd.innerHTML = filtered.map((opt, idx) => {
    const isSelected = opt.value === currentVal;
    const isHighlighted = idx === st.activeIndex;
    const encVal = encodeURIComponent(opt.value);
    const encId = encodeURIComponent(selectId);
    return `
      <button type="button" data-ss-idx="${idx}"
        onmousedown="event.preventDefault()"
        onclick="selectSearchableSelectOption(decodeURIComponent('${encId}'), decodeURIComponent('${encVal}'))"
        class="w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 transition text-xs ${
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

const _externalScriptLoadPromises = {};

function loadExternalScriptOnce(url) {
  if (_externalScriptLoadPromises[url]) return _externalScriptLoadPromises[url];
  const p = new Promise((resolve, reject) => {
    const existing = [...document.scripts].find(s => s.src === url);
    if (existing && existing.dataset.loaded === '1') {
      resolve(true);
      return;
    }
    const script = existing || document.createElement('script');
    script.src = url;
    script.async = true;
    script.onload = () => {
      script.dataset.loaded = '1';
      resolve(true);
    };
    script.onerror = () => {
      delete _externalScriptLoadPromises[url];
      reject(new Error(`Gagal memuat pustaka: ${url}`));
    };
    if (!existing) document.head.appendChild(script);
  });
  _externalScriptLoadPromises[url] = p;
  return p;
}

async function ensureXlsxLoaded() {
  if (typeof window.XLSX !== 'undefined') return true;
  await loadExternalScriptOnce('https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js');
  return typeof window.XLSX !== 'undefined';
}

async function ensureJsPdfLoaded() {
  if (window.jspdf && typeof window.jspdf.jsPDF === 'function' && window.jspdf.jsPDF.API && typeof window.jspdf.jsPDF.API.autoTable === 'function') {
    return true;
  }
  if (!window.jspdf || typeof window.jspdf.jsPDF !== 'function') {
    await loadExternalScriptOnce('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
  }
  await loadExternalScriptOnce('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
  return Boolean(window.jspdf && typeof window.jspdf.jsPDF === 'function');
}

async function ensurePdfJsLoaded() {
  if (typeof window.pdfjsLib !== 'undefined') {
    if (window.pdfjsLib.GlobalWorkerOptions && !window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
    return true;
  }
  await loadExternalScriptOnce('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
  if (typeof window.pdfjsLib !== 'undefined' && window.pdfjsLib.GlobalWorkerOptions) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }
  return typeof window.pdfjsLib !== 'undefined';
}

function positionSearchableSelectDropdown(selectId) {
  const dd = document.getElementById(`${selectId}-dropdown`);
  const inp = document.getElementById(`${selectId}-search`);
  if (!dd || !inp) return;

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  const vv = typeof window !== 'undefined' ? window.visualViewport : null;
  const vvTop = vv ? Math.max(0, vv.offsetTop || 0) : 0;
  const vvBottom = vv ? ((vv.offsetTop || 0) + vv.height) : (typeof window !== 'undefined' ? window.innerHeight : 800);
  const kbOpen = typeof document !== 'undefined' && document.documentElement && document.documentElement.classList.contains('ft-kb-open');
  let clipTop = vvTop + 8;
  let clipBottom = vvBottom - (isMobile && !kbOpen ? 74 : 10);

  let parent = inp.parentElement;
  while (parent && parent !== document.body && parent !== document.documentElement) {
    const cs = window.getComputedStyle(parent);
    const ovY = cs ? (cs.overflowY || cs.overflow || '') : '';
    if (/(hidden|auto|scroll|clip)/.test(ovY)) {
      const pRect = parent.getBoundingClientRect();
      clipTop = Math.max(clipTop, pRect.top + 4);
      clipBottom = Math.min(clipBottom, pRect.bottom - 4);
    }
    parent = parent.parentElement;
  }

  let inpRect = inp.getBoundingClientRect();
  if (isMobile && inp.closest && inp.closest('[id$="-modal"]:not(.hidden)') && typeof ensureElementVisibleInModal === 'function') {
    if (inpRect.top < clipTop + 8 || inpRect.bottom > clipBottom - 8) {
      ensureElementVisibleInModal(inp, 'center');
      inpRect = inp.getBoundingClientRect();
    }
  }

  const spaceBelow = Math.max(0, clipBottom - inpRect.bottom - 4);
  const spaceAbove = Math.max(0, inpRect.top - clipTop - 4);
  const openUpward = spaceBelow < 180 && spaceAbove > spaceBelow;

  dd.classList.remove('top-full', 'mt-1', 'bottom-full', 'mb-1');
  if (openUpward) {
    dd.classList.add('bottom-full', 'mb-1');
    dd.style.maxHeight = `${Math.max(88, Math.min(192, Math.floor(spaceAbove)))}px`;
  } else {
    dd.classList.add('top-full', 'mt-1');
    dd.style.maxHeight = `${Math.max(88, Math.min(192, Math.floor(spaceBelow)))}px`;
  }
}

function repositionAllOpenSearchableSelectDropdowns() {
  if (typeof SEARCHABLE_SELECT_IDS === 'undefined' || !Array.isArray(SEARCHABLE_SELECT_IDS)) return;
  SEARCHABLE_SELECT_IDS.forEach(selectId => {
    const dd = document.getElementById(`${selectId}-dropdown`);
    if (dd && !dd.classList.contains('hidden')) {
      positionSearchableSelectDropdown(selectId);
    }
  });
}

function closeSearchableSelectDropdown(selectId, restoreDisplay = true) {
  const dd = document.getElementById(`${selectId}-dropdown`);
  if (dd) {
    dd.classList.add('hidden');
    dd.classList.remove('bottom-full', 'mb-1');
    dd.classList.add('top-full', 'mt-1');
    dd.style.maxHeight = '';
  }
  const st = getSearchableSelectState(selectId);
  st.searchActive = false;
  st.activeIndex = -1;
  if (restoreDisplay) syncSearchableSelectDisplay(selectId);
}

function openSearchableSelectDropdown(selectId) {
  const st = getSearchableSelectState(selectId);
  if (st.blurTimer) {
    clearTimeout(st.blurTimer);
    st.blurTimer = null;
  }

  SEARCHABLE_SELECT_IDS.forEach(otherId => {
    if (otherId !== selectId) {
      closeSearchableSelectDropdown(otherId, true);
    }
  });

  const dd = document.getElementById(`${selectId}-dropdown`);
  const inp = document.getElementById(`${selectId}-search`);
  if (!dd) return;

  st.searchActive = false;
  st.activeIndex = -1;
  positionSearchableSelectDropdown(selectId);
  dd.classList.remove('hidden');
  renderSearchableSelectDropdown(selectId);
  if (inp && typeof inp.select === 'function') {
    try { inp.select(); } catch (_) {}
  }
}

function selectSearchableSelectOption(selectId, value) {
  const st = getSearchableSelectState(selectId);
  if (st.blurTimer) {
    clearTimeout(st.blurTimer);
    st.blurTimer = null;
  }

  const sel = document.getElementById(selectId);
  const changed = sel ? sel.value !== value : false;
  if (sel) {
    sel.value = value;
  }
  closeSearchableSelectDropdown(selectId, false);
  syncSearchableSelectDisplay(selectId);

  if (sel && (changed || value !== undefined)) {
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

function commitBestSearchableSelectMatch(selectId) {
  const st = getSearchableSelectState(selectId);
  if (st.blurTimer) {
    clearTimeout(st.blurTimer);
    st.blurTimer = null;
  }
  const inp = document.getElementById(`${selectId}-search`);
  const raw = String(inp?.value || '').trim();
  const allOpts = getSearchableSelectOptions(selectId);

  if (raw === '') {
    const emptyPreferred = allOpts.find(o => o.value === 'ALL') || allOpts.find(o => o.value === '');
    if (emptyPreferred) {
      selectSearchableSelectOption(selectId, emptyPreferred.value);
      return true;
    }
  }

  const exact = allOpts.find(o => !(o.value === '' && isSpecialEmptySelectLabel(o.label)) && o.label.trim().toLowerCase() === raw.toLowerCase());
  if (exact) {
    selectSearchableSelectOption(selectId, exact.value);
    return true;
  }

  const useQuery = Boolean(st.searchActive) || raw !== '';
  const filtered = getFilteredSearchableSelectOptions(selectId, useQuery);
  if (filtered.length > 0) {
    const idx = (st.activeIndex >= 0 && st.activeIndex < filtered.length) ? st.activeIndex : 0;
    selectSearchableSelectOption(selectId, filtered[idx].value);
    return true;
  }

  closeSearchableSelectDropdown(selectId, true);
  return false;
}

function ensureSearchableSelectCombobox(selectId) {
  const sel = document.getElementById(selectId);
  if (!sel || sel.dataset.searchableEnhanced === '1') return;

  if (sel.hasAttribute('required')) {
    sel.dataset.wasRequired = '1';
    sel.removeAttribute('required');
  }

  const wrap = document.createElement('div');
  const origCls = sel.className || '';
  const isInlineFilterToolbar = [
    'param-filter-category',
    'trend-source-select',
    'trend-cashflow-account',
    'trend-expense-account-filter',
    'cmp-account-filter',
    'rec-history-account-filter'
  ].includes(selectId);
  const hasFlex1 = /\bflex-1\b/.test(origCls);
  wrap.className = hasFlex1
    ? 'relative flex-1 min-w-0 searchable-select-wrap'
    : (isInlineFilterToolbar
        ? 'relative min-w-[160px] sm:min-w-[185px] searchable-select-wrap'
        : 'relative w-full searchable-select-wrap');
  wrap.id = `${selectId}-combo-wrap`;

  const heightCls = /\bh-8\b/.test(origCls) ? 'h-8' : 'h-9';
  const roundedCls = /\brounded-xl\b/.test(origCls) ? 'rounded-xl' : 'rounded-lg';
  const focusCls = /\bfocus:ring-amber-500\b/.test(origCls)
    ? 'focus:ring-amber-500'
    : (/\bfocus:ring-sky-500\b/.test(origCls)
        ? 'focus:ring-sky-500'
        : (/\bfocus:ring-indigo-500\b/.test(origCls)
            ? 'focus:ring-indigo-500'
            : (/\bfocus:ring-teal-500\b/.test(origCls) ? 'focus:ring-teal-500' : 'focus:ring-emerald-500')));
  const textSizeCls = /\btext-sm\b/.test(origCls) ? 'text-xs sm:text-sm' : 'text-xs';

  const inp = document.createElement('input');
  inp.type = 'text';
  inp.id = `${selectId}-search`;
  inp.autocomplete = 'off';
  inp.setAttribute('enterkeyhint', 'done');
  inp.placeholder = '-- Pilih / Cari --';
  inp.className = `w-full ${heightCls} pl-2.5 pr-7 border border-slate-300 ${roundedCls} bg-white text-slate-800 ${textSizeCls} font-medium outline-none focus:ring-2 ${focusCls} truncate transition`;

  const chevBtn = document.createElement('button');
  chevBtn.type = 'button';
  chevBtn.tabIndex = -1;
  chevBtn.setAttribute('aria-label', 'Buka daftar pilihan');
  chevBtn.className = 'absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-5 inline-flex items-center justify-center text-slate-400 hover:text-slate-600';
  chevBtn.innerHTML = '<i data-lucide="chevron-down" class="w-3.5 h-3.5"></i>';

  const dd = document.createElement('div');
  dd.id = `${selectId}-dropdown`;
  dd.className = 'hidden absolute left-0 right-0 min-w-[180px] top-full mt-1 max-h-48 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl z-[160] p-1 space-y-0.5 text-xs';

  sel.dataset.searchableEnhanced = '1';
  sel.tabIndex = -1;
  sel.classList.add('hidden');
  sel.parentNode.insertBefore(wrap, sel.nextSibling);
  wrap.appendChild(inp);
  wrap.appendChild(chevBtn);
  wrap.appendChild(dd);

  const isEnterKey = (ev) => Boolean(ev && (
    ev.key === 'Enter' ||
    ev.code === 'Enter' ||
    ev.code === 'NumpadEnter' ||
    ev.keyCode === 13 ||
    ev.which === 13
  ));

  inp.addEventListener('focus', () => openSearchableSelectDropdown(selectId));
  inp.addEventListener('input', () => {
    const st = getSearchableSelectState(selectId);
    st.searchActive = true;
    st.activeIndex = 0;
    positionSearchableSelectDropdown(selectId);
    dd.classList.remove('hidden');
    renderSearchableSelectDropdown(selectId);
  });
  inp.addEventListener('keydown', (ev) => {
    const st = getSearchableSelectState(selectId);
    const isOpen = !dd.classList.contains('hidden');
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (!isOpen) {
        openSearchableSelectDropdown(selectId);
        return;
      }
      const buttons = dd.querySelectorAll('button[data-ss-idx]');
      if (buttons.length === 0) return;
      if (ev.key === 'ArrowDown') {
        st.activeIndex = (st.activeIndex + 1) % buttons.length;
      } else {
        st.activeIndex = st.activeIndex <= 0 ? buttons.length - 1 : st.activeIndex - 1;
      }
      renderSearchableSelectDropdown(selectId);
      const activeBtn = dd.querySelector(`button[data-ss-idx="${st.activeIndex}"]`);
      if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
        activeBtn.scrollIntoView({ block: 'nearest' });
      }
      return;
    }
    if (isEnterKey(ev)) {
      if (isOpen || st.searchActive) {
        ev.preventDefault();
        ev.stopPropagation();
        commitBestSearchableSelectMatch(selectId);
      }
      return;
    }
    if (ev.key === 'Escape' && isOpen) {
      ev.preventDefault();
      closeSearchableSelectDropdown(selectId, true);
    }
  });
  inp.addEventListener('keyup', (ev) => {
    const st = getSearchableSelectState(selectId);
    if (isEnterKey(ev) && st.searchActive) {
      ev.preventDefault();
      ev.stopPropagation();
      commitBestSearchableSelectMatch(selectId);
    }
  });
  inp.addEventListener('beforeinput', (ev) => {
    if (ev && ev.inputType === 'insertLineBreak') {
      ev.preventDefault();
      commitBestSearchableSelectMatch(selectId);
    }
  });
  inp.addEventListener('change', () => {
    const st = getSearchableSelectState(selectId);
    if (st.searchActive) commitBestSearchableSelectMatch(selectId);
  });
  inp.addEventListener('blur', () => {
    const st = getSearchableSelectState(selectId);
    st.blurTimer = setTimeout(() => {
      st.blurTimer = null;
      if (st.searchActive) {
        commitBestSearchableSelectMatch(selectId);
        return;
      }
      closeSearchableSelectDropdown(selectId, true);
    }, 140);
  });

  chevBtn.addEventListener('mousedown', (ev) => ev.preventDefault());
  chevBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const isHidden = dd.classList.contains('hidden');
    if (isHidden) {
      inp.focus();
      openSearchableSelectDropdown(selectId);
    } else {
      closeSearchableSelectDropdown(selectId, true);
    }
  });

  syncSearchableSelectDisplay(selectId);
}

function initAllSearchableSelectComboboxes() {
  SEARCHABLE_SELECT_IDS.forEach(id => ensureSearchableSelectCombobox(id));
}

function syncSearchableSelectsInContainer(container) {
  if (!container || typeof container.querySelectorAll !== 'function') return;
  SEARCHABLE_SELECT_IDS.forEach(id => {
    const el = document.getElementById(id);
    if (el && container.contains(el)) {
      ensureSearchableSelectCombobox(id);
      syncSearchableSelectDisplay(id);
    }
  });
}

if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', (e) => {
    SEARCHABLE_SELECT_IDS.forEach(id => {
      const wrap = document.getElementById(`${id}-combo-wrap`);
      const dd = document.getElementById(`${id}-dropdown`);
      if (wrap && dd && !wrap.contains(e.target) && !dd.classList.contains('hidden')) {
        const st = getSearchableSelectState(id);
        if (st.searchActive) commitBestSearchableSelectMatch(id);
        else closeSearchableSelectDropdown(id, true);
      }
    });
  });

  document.addEventListener('submit', (e) => {
    const form = e.target;
    if (!form || typeof form.querySelectorAll !== 'function') return;
    SEARCHABLE_SELECT_IDS.forEach(id => {
      const st = getSearchableSelectState(id);
      const sel = document.getElementById(id);
      if (sel && st.searchActive && form.contains(sel)) {
        commitBestSearchableSelectMatch(id);
      }
    });
  }, true);
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/&/g, "&amp;")
                    .replace(/</g, "&lt;")
                    .replace(/>/g, "&gt;")
                    .replace(/"/g, "&quot;")
                    .replace(/'/g, "&#039;");
}

// --- IDR CURRENCY FORMATTER ---
const idrFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0
});

function formatCurrency(val) {
  const num = parseFloat(val);
  return idrFormatter.format(isNaN(num) ? 0 : num);
}
	
	// ==================== ENGINE SMART TITLE CASE (OFFLINE & BILINGUAL) ====================
const SMART_LOWERCASE_WORDS = new Set([
  // Bahasa Indonesia (Kata Sambung & Kata Depan Baku)
  'di', 'ke', 'dari', 'dan', 'atau', 'yang', 'untuk', 'pada', 'dengan', 'tentang',
  'oleh', 'sampai', 'hingga', 'karena', 'sebagai', 'dalam', 'atas', 'terhadap',
  'bagi', 'per', 'pun', 'si', 'sang',
  // Bahasa Inggris (Prepositions, Conjunctions & Articles)
  'a', 'an', 'the', 'and', 'but', 'or', 'for', 'nor', 'on', 'at', 'to', 'from',
  'by', 'with', 'in', 'of', 'as', 'into', 'onto', 'off', 'via'
]);

function toSmartTitleCase(str) {
  if (!str || typeof str !== 'string') return '';

  return str.split('\n').map(line => {
    const words = line.split(/(\s+)/);
    let isFirstWordInLine = true;

    return words.map(token => {
      if (/^\s+$/.test(token)) return token;

      const match = token.match(/^([^a-zA-Z0-9]*)([a-zA-Z0-9'-]+)([^a-zA-Z0-9]*)$/);
      if (!match) return token;

      const leadingPunct = match[1];
      const word = match[2];
      const trailingPunct = match[3];

      // ==================== PENGECUALIAN SINGKATAN (ALL-CAPS) ====================
      // Jika kata diketik kapital semua dengan panjang 2 s.d. 5 karakter (misal: SPBU, BCA, PLN, PDAM, IDR)
      // pertahankan huruf kapital penuh, jangan diubah menjadi Title Case
      if (/^[A-Z0-9]{2,5}$/.test(word)) {
        isFirstWordInLine = false;
        return leadingPunct + word + trailingPunct;
      }
      // =========================================================================

      const lowerWord = word.toLowerCase();

      let formattedWord;
      if (isFirstWordInLine) {
        formattedWord = lowerWord.charAt(0).toUpperCase() + lowerWord.slice(1);
        isFirstWordInLine = false;
      } else if (SMART_LOWERCASE_WORDS.has(lowerWord)) {
        formattedWord = lowerWord;
      } else {
        formattedWord = lowerWord.charAt(0).toUpperCase() + lowerWord.slice(1);
      }

      return leadingPunct + formattedWord + trailingPunct;
    }).join('');
  }).join('\n');
}

// Format subkategori yang dipisahkan koma
function formatSubcategoriesSmartTitleCase(rawStr) {
  if (!rawStr || typeof rawStr !== 'string') return '';
  return rawStr.split(',').map(s => toSmartTitleCase(s.trim())).filter(Boolean).join(', ');
}

// ==================== PENGAWAS BLUR: HANYA BERLAKU SAAT DATA BARU ====================
function handleTxNoteBlur(el) {
  // Hanya kapitalisasi jika tx-id KOSONG (berarti sedang mencatat transaksi baru)
  const txId = document.getElementById('tx-id')?.value;
  if (!txId && el.value) {
    el.value = toSmartTitleCase(el.value);
  }
}

function handleAccNameBlur(el) {
  // Hanya kapitalisasi jika acc-id KOSONG (menambah rekening baru)
  const accId = document.getElementById('acc-id')?.value;
  if (!accId && el.value) {
    el.value = toSmartTitleCase(el.value);
  }
}

function handleCatNameBlur(el) {
  // Hanya kapitalisasi jika cat-id KOSONG (menambah kategori baru)
  const catId = document.getElementById('cat-id')?.value;
  if (!catId && el.value) {
    el.value = toSmartTitleCase(el.value);
  }
}

function handleCatSubsBlur(el) {
  // Hanya kapitalisasi jika cat-id KOSONG (menambah kategori baru)
  const catId = document.getElementById('cat-id')?.value;
  if (!catId && el.value) {
    el.value = formatSubcategoriesSmartTitleCase(el.value);
  }
}

// ==================== SHARED HELPERS FOR SPLITS, TAGS, BALANCES & WEALTH ====================
function resolveEffectiveTxCategory(txType, catId) {
  if (!catId || typeof categories === 'undefined') return null;
  let cat = categories.find(c => c.id === catId);
  if (cat && txType && txType !== 'transfer' && cat.type !== txType) {
    const altCat = categories.find(c => c.name.toLowerCase() === cat.name.toLowerCase() && c.type === txType);
    if (altCat) cat = altCat;
  }
  return cat || null;
}

function getTxCategoryEntries(tx) {
  if (!tx || tx.type === 'transfer') return [];
  if (Array.isArray(tx.splits) && tx.splits.length > 0) {
    const validSplits = tx.splits
      .map(s => ({
        categoryId: s && s.categoryId ? String(s.categoryId) : '',
        subcategory: s && s.subcategory ? String(s.subcategory).trim() : '',
        amount: parseFloat(s && s.amount) || 0,
        note: s && s.note ? String(s.note).trim() : ''
      }))
      .filter(s => s.categoryId && s.amount > 0);
    if (validSplits.length > 0) return validSplits;
  }
  if (!tx.categoryId) return [];
  return [{
    categoryId: String(tx.categoryId),
    subcategory: tx.subcategory ? String(tx.subcategory).trim() : '',
    amount: parseFloat(tx.amount) || 0,
    note: ''
  }];
}

function normalizeTxTags(raw) {
  const tokens = Array.isArray(raw)
    ? raw.map(item => String(item ?? ''))
    : String(raw ?? '').split(/[\s,;]+/);
  const seen = new Set();
  const result = [];
  for (const token of tokens) {
    const cleaned = token
      .trim()
      .replace(/^#+/, '')
      .replace(/[^\p{L}\p{N}_-]+/gu, '');
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
    if (result.length >= 12) break;
  }
  return result;
}

function collectAllUsedTags() {
  const seen = new Map();
  const addTag = (tag) => {
    const clean = String(tag || '').trim().replace(/^#+/, '');
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!seen.has(key)) seen.set(key, clean);
  };
  if (typeof transactions !== 'undefined' && Array.isArray(transactions)) {
    transactions.forEach(t => {
      if (Array.isArray(t.tags)) t.tags.forEach(addTag);
    });
  }
  if (typeof txTemplates !== 'undefined' && Array.isArray(txTemplates)) {
    txTemplates.forEach(tpl => {
      if (Array.isArray(tpl.tags)) tpl.tags.forEach(addTag);
    });
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, 'id'));
}

function getAccountCurrentBalance(accId) {
  if (typeof accounts === 'undefined' || !Array.isArray(accounts)) return 0;
  const acc = accounts.find(a => a.id === accId);
  let bal = acc ? (parseFloat(acc.initialBalance) || 0) : 0;
  if (typeof transactions === 'undefined' || !Array.isArray(transactions)) return bal;
  const effTxs = typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global') : transactions;
  effTxs.forEach(tx => {
    const amt = parseFloat(tx.amount) || 0;
    const fee = parseFloat(tx.adminFee) || 0;
    if (tx.type === 'income' && tx.accountId === accId) bal += amt;
    else if (tx.type === 'expense' && tx.accountId === accId) bal -= amt;
    else if (tx.type === 'transfer') {
      if (tx.accountId === accId) bal -= (amt + fee);
      if (tx.toAccountId === accId) bal += amt;
    }
  });
  return bal;
}

function getLiquidNetWorth() {
  if (typeof accounts === 'undefined' || !Array.isArray(accounts)) return 0;
  return accounts.reduce((sum, a) => sum + getAccountCurrentBalance(a.id), 0);
}

function getTotalInvestmentAssetsValue() {
  if (typeof investmentAssets === 'undefined' || !Array.isArray(investmentAssets)) return 0;
  return investmentAssets.reduce((sum, asset) => sum + (parseFloat(asset.currentValue) || 0), 0);
}

// ==================== GLOBAL PRIVACY, ACTIVE ACCOUNTS, THEME, PARSERS & SPARKLINES ====================
function isGlobalPrivacyActive() {
  return typeof uiPrefs !== 'undefined' && Boolean(uiPrefs && uiPrefs.globalPrivacyMasked);
}

function isMaskActive(localHiddenFlag = false) {
  return isGlobalPrivacyActive() || Boolean(localHiddenFlag);
}

function formatMoneyDisplay(val, localHiddenFlag = false, prefix = '') {
  if (isMaskActive(localHiddenFlag)) return 'Rp ••••••';
  return `${prefix}${formatCurrency(val)}`;
}

function getActiveAccounts(preserveAccountId = null) {
  if (typeof accounts === 'undefined' || !Array.isArray(accounts)) return [];
  return accounts.filter(a => !a.isArchived || (preserveAccountId && a.id === preserveAccountId));
}

function getChartThemeColors() {
  const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  return {
    isDark,
    textColor: isDark ? '#cbd5e1' : '#475569',
    mutedTextColor: isDark ? '#94a3b8' : '#64748b',
    gridColor: isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(148, 163, 184, 0.2)',
    totalLineColor: isDark ? '#e2e8f0' : '#0f172a',
    cardBorderColor: isDark ? '#1e293b' : '#ffffff'
  };
}

function buildSparklineSvg(values, strokeColor = '#10b981') {
  const nums = Array.isArray(values) ? values.map(v => Number(v) || 0) : [];
  if (nums.length < 2) return '';
  const w = 112;
  const h = 26;
  const padY = 3;
  const minVal = Math.min(...nums);
  const maxVal = Math.max(...nums);
  const span = maxVal - minVal;
  const points = nums.map((v, i) => {
    const x = nums.length === 1 ? w / 2 : (i / (nums.length - 1)) * w;
    const y = span === 0 ? h / 2 : (h - padY) - ((v - minVal) / span) * (h - padY * 2);
    return [Number(x.toFixed(1)), Number(y.toFixed(1))];
  });
  const polylinePoints = points.map(p => `${p[0]},${p[1]}`).join(' ');
  const areaPath = `M 0,${h} L ` + points.map(p => `${p[0]},${p[1]}`).join(' L ') + ` L ${w},${h} Z`;
  const lastPt = points[points.length - 1];
  return `
    <svg viewBox="0 0 ${w} ${h}" class="w-full h-7 overflow-visible" preserveAspectRatio="none" aria-hidden="true">
      <path d="${areaPath}" fill="${strokeColor}" fill-opacity="0.12"></path>
      <polyline fill="none" stroke="${strokeColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${polylinePoints}"></polyline>
      <circle cx="${lastPt[0]}" cy="${lastPt[1]}" r="2.6" fill="${strokeColor}"></circle>
    </svg>
  `;
}

function detectCsvDelimiter(text) {
  const sampleLines = String(text || '').split(/\r?\n/).filter(l => l.trim().length > 0).slice(0, 6);
  const candidates = [',', ';', '\t'];
  let bestDelim = ',';
  let bestScore = -1;
  candidates.forEach(delim => {
    let counts = sampleLines.map(line => {
      let inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') inQuotes = !inQuotes;
        else if (ch === delim && !inQuotes) count++;
      }
      return count;
    });
    const minCount = counts.length ? Math.min(...counts) : 0;
    const sumCount = counts.reduce((a, b) => a + b, 0);
    const score = (minCount > 0 ? 100 : 0) + sumCount;
    if (score > bestScore && sumCount > 0) {
      bestScore = score;
      bestDelim = delim;
    }
  });
  return bestDelim;
}

function parseCsvRows(rawText) {
  const text = String(rawText || '').replace(/^\uFEFF/, '');
  const delim = detectCsvDelimiter(text);
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delim) {
        row.push(cell.trim());
        cell = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cell.trim());
        if (row.some(c => c !== '')) rows.push(row);
        row = [];
        cell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(cell.trim());
        if (row.some(c => c !== '')) rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some(c => c !== '')) rows.push(row);
  }
  return { delimiter: delim, rows };
}

function parseFlexibleNumber(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  let str = String(raw ?? '').trim();
  if (!str) return NaN;
  let negative = false;
  if (/^\(.*\)$/.test(str)) {
    negative = true;
    str = str.slice(1, -1).trim();
  }
  if (str.startsWith('-')) {
    negative = true;
    str = str.slice(1).trim();
  } else if (str.startsWith('+')) {
    str = str.slice(1).trim();
  }
  str = str.replace(/rp|idr|\s+/gi, '');
  str = str.replace(/[^0-9.,]/g, '');
  if (!str) return NaN;

  const lastComma = str.lastIndexOf(',');
  const lastDot = str.lastIndexOf('.');
  let normalized = str;

  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      normalized = str.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = str.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    const afterComma = str.slice(lastComma + 1);
    const commaCount = (str.match(/,/g) || []).length;
    if (commaCount === 1 && afterComma.length <= 2) {
      normalized = str.replace(',', '.');
    } else {
      normalized = str.replace(/,/g, '');
    }
  } else if (lastDot !== -1) {
    const afterDot = str.slice(lastDot + 1);
    const dotCount = (str.match(/\./g) || []).length;
    if (dotCount === 1 && afterDot.length <= 2) {
      normalized = str;
    } else {
      normalized = str.replace(/\./g, '');
    }
  }

  const num = parseFloat(normalized);
  if (isNaN(num)) return NaN;
  return negative ? -num : num;
}

function parseFlexibleDate(raw) {
  if (raw === null || raw === undefined || raw === '') return '';
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return getLocalDateStr(raw);
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 25569 && raw < 80000) {
    const utcDays = Math.floor(raw - 25569);
    const dt = new Date(utcDays * 86400 * 1000);
    if (!isNaN(dt.getTime())) {
      const y = dt.getUTCFullYear();
      const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
      const d = String(dt.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }

  const str = String(raw).trim();
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10);
    const m = parseInt(isoMatch[2], 10);
    const d = parseInt(isoMatch[3], 10);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  const dmyMatch = str.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (dmyMatch) {
    let first = parseInt(dmyMatch[1], 10);
    let second = parseInt(dmyMatch[2], 10);
    let year = parseInt(dmyMatch[3], 10);
    if (year < 100) year += 2000;
    let day = first;
    let month = second;
    if (second > 12 && first <= 12) {
      month = first;
      day = second;
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const monthMap = {
    jan: 1, januari: 1, january: 1,
    feb: 2, februari: 2, february: 2,
    mar: 3, maret: 3, march: 3,
    apr: 4, april: 4,
    mei: 5, may: 5,
    jun: 6, juni: 6, june: 6,
    jul: 7, juli: 7, july: 7,
    agu: 8, agt: 8, agustus: 8, aug: 8, august: 8,
    sep: 9, sept: 9, september: 9,
    okt: 10, oktober: 10, oct: 10, october: 10,
    nov: 11, november: 11,
    des: 12, desember: 12, dec: 12, december: 12
  };
  const namedMatch = str.match(/^(\d{1,2})[\s-]+([a-zA-Z]+)[\s,-]+(\d{2,4})/);
  if (namedMatch) {
    const day = parseInt(namedMatch[1], 10);
    const mKey = namedMatch[2].toLowerCase();
    let year = parseInt(namedMatch[3], 10);
    if (year < 100) year += 2000;
    const month = monthMap[mKey];
    if (month && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return getLocalDateStr(parsed);
  }
  return '';
}

// ==================== SHARED CHART.JS TREND LEGEND FOCUS MODE (SOLO / MULTI-SELECT) ====================
function handleFocusTrendLegendClick(e, legendItem, legend) {
  const chart = legend && legend.chart ? legend.chart : null;
  if (!chart || !chart.data || !Array.isArray(chart.data.datasets)) return;

  const index = legendItem ? legendItem.datasetIndex : -1;
  const total = chart.data.datasets.length;
  if (index < 0 || index >= total || total <= 1) return;

  let visibleCount = 0;
  for (let i = 0; i < total; i++) {
    if (chart.isDatasetVisible(i)) visibleCount++;
  }

  if (visibleCount === total) {
    // Klik pertama saat semua seri tampil: mode solo hanya untuk seri yang diklik
    for (let i = 0; i < total; i++) {
      chart.setDatasetVisibility(i, i === index);
    }
  } else {
    // Mode fokus/multi-pilih: toggle seri yang diklik
    const isVisible = chart.isDatasetVisible(index);
    chart.setDatasetVisibility(index, !isVisible);

    // Jika semua seri menjadi tersembunyi/tercoret, reset kembali tampilkan semua
    let remainingVisible = 0;
    for (let i = 0; i < total; i++) {
      if (chart.isDatasetVisible(i)) remainingVisible++;
    }
    if (remainingVisible === 0) {
      for (let i = 0; i < total; i++) {
        chart.setDatasetVisibility(i, true);
      }
    }
  }

  chart.update();
}

function handleFocusTrendLegendHover(e, legendItem, legend) {
  if (legend?.chart?.canvas) {
    legend.chart.canvas.style.cursor = 'pointer';
  }
}

function handleFocusTrendLegendLeave(e, legendItem, legend) {
  if (legend?.chart?.canvas) {
    legend.chart.canvas.style.cursor = 'default';
  }
}

// ==================== DETEKSI PERANGKAT / PLATFORM AKTIF ====================
function getFinTrackRuntimeProfile() {
  const isAndroid = (typeof NativeBridge !== 'undefined'
    && typeof NativeBridge.isAndroidNative === 'function'
    && NativeBridge.isAndroidNative());
  const isWindows = !isAndroid && (
    (typeof DesktopBridge !== 'undefined'
      && typeof DesktopBridge.isTauriDesktopRuntime === 'function'
      && DesktopBridge.isTauriDesktopRuntime())
    || (typeof isTauriDesktopRuntime === 'function' && isTauriDesktopRuntime())
  );
  const isWeb = !isAndroid && !isWindows;

  const ua = typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '';
  const platformStr = typeof navigator !== 'undefined' ? String(navigator.platform || '') : '';
  const isStandalonePwa = typeof window !== 'undefined' && Boolean(
    (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches)
    || window.navigator?.standalone === true
  );
  const supportsFsPicker = isAndroid || (typeof window !== 'undefined' && 'showSaveFilePicker' in window);

  let hostOsHint = '';
  if (/android/i.test(ua)) hostOsHint = 'Android';
  else if (/win/i.test(platformStr) || /windows/i.test(ua)) hostOsHint = 'Windows';
  else if (/mac/i.test(platformStr) || /macintosh|mac os/i.test(ua)) hostOsHint = 'macOS';
  else if (/iphone|ipad|ipod/i.test(ua)) hostOsHint = 'iOS';
  else if (/linux/i.test(platformStr) || /linux/i.test(ua)) hostOsHint = 'Linux';

  if (isAndroid) {
    return {
      platform: 'android',
      label: 'Aplikasi Android (APK)',
      shortLabel: 'Android APK',
      badgeTone: 'emerald',
      icon: 'smartphone',
      detail: 'Notifikasi native, widget layar utama, dan pembaruan APK GitHub aktif untuk perangkat ini.',
      isAndroid: true,
      isWindows: false,
      isWeb: false,
      isStandalonePwa: false,
      supportsFsPicker: true,
      hostOsHint: 'Android'
    };
  }

  if (isWindows) {
    return {
      platform: 'windows',
      label: 'Aplikasi Windows Desktop',
      shortLabel: 'Windows Desktop',
      badgeTone: 'sky',
      icon: 'monitor',
      detail: 'System Tray, autostart, toast Windows, OAuth DPAPI, dan pembaruan installer (.exe/.msi) aktif untuk perangkat ini.',
      isAndroid: false,
      isWindows: true,
      isWeb: false,
      isStandalonePwa: false,
      supportsFsPicker,
      hostOsHint: 'Windows'
    };
  }

  return {
    platform: 'web',
    label: isStandalonePwa
      ? `Web App / PWA Terpasang${hostOsHint ? ` (${hostOsHint})` : ''}`
      : `Web App / Browser${hostOsHint ? ` (${hostOsHint})` : ''}`,
    shortLabel: isStandalonePwa ? 'PWA Terpasang' : 'Web Browser',
    badgeTone: 'indigo',
    icon: 'globe',
    detail: 'Pembaruan otomatis memakai Web App / Service Worker; tombol khusus Android APK & Windows Desktop dinonaktifkan.',
    isAndroid: false,
    isWindows: false,
    isWeb: true,
    isStandalonePwa,
    supportsFsPicker,
    hostOsHint
  };
}

