// ==================== Startup Initialization, Month/Year Steppers & Calendar Picker Popup ====================

// --- STARTUP INITIALIZATION ---
function initHistoryTrap() {
  // Gunakan fragment #root dan #app agar browser mobile 100% mengenali navigasi awal
  if (!window.location.hash || window.location.hash === '#root') {
    history.replaceState({ root: true }, '', '#root');
    history.pushState({ tab: 'dashboard' }, '', '#app');
  }
}

// Coalesce repeated un-scoped lucide.createIcons() calls within the same frame for snappy UI
function installLucidePerfWrapper() {
  if (typeof lucide === 'undefined' || typeof lucide.createIcons !== 'function' || lucide.__ftWrapped) return;
  const origCreateIcons = lucide.createIcons.bind(lucide);
  let rafPending = false;
  lucide.createIcons = function (opts) {
    // Scoped subtree scans are already very fast — execute immediately
    if (opts && opts.root) {
      return origCreateIcons(opts);
    }
    if (opts && Object.keys(opts).length > 0) {
      return origCreateIcons(opts);
    }
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      try { origCreateIcons(); } catch (_) {}
    });
  };
  lucide.__ftWrapped = true;
}

window.addEventListener('DOMContentLoaded', async () => {
  installLucidePerfWrapper();
  window.__ftDataEpoch = window.__ftDataEpoch || 1;
  // Inisialisasi Guard State dengan fragment URL
  initHistoryTrap();

  // Pasang pengaman interaksi sentuhan pertama
  ['touchstart', 'pointerdown', 'click'].forEach(evt => {
    window.addEventListener(evt, () => {
      if (!window.location.hash || window.location.hash === '#root') {
        initHistoryTrap();
      }
    }, { once: true, passive: true });
  });

  sanitizeState();
  const trayPopupMode = (typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.getTrayPopupMode === 'function')
    ? DesktopBridge.getTrayPopupMode()
    : '';
  const isAndroidNativeApp = typeof NativeBridge !== 'undefined' && typeof NativeBridge.isAndroidNative === 'function' && NativeBridge.isAndroidNative();
  if (isAndroidNativeApp && typeof NativeBridge.syncStatusBarTheme === 'function') {
    NativeBridge.syncStatusBarTheme();
  }
  if (typeof initAllSearchableSelectComboboxes === 'function') initAllSearchableSelectComboboxes();
  if (typeof applyThemeSettings === 'function') applyThemeSettings();
  initPickers();
  initNoteKeydownListener();
  if (trayPopupMode) {
    populateDropdowns();
    setupMoneyInputsForNumpad();
    if (typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.init === 'function') {
      await DesktopBridge.init();
    }
    return;
  }
  updateCompareSelectors();
  checkAppLockOnStartup();
  renderAll();
  if (typeof syncNavTabActiveClasses === 'function') syncNavTabActiveClasses(currentActiveTab || 'dashboard');
  initSwipeNavigation();
  setupMoneyInputsForNumpad();

  const backgroundStartupTasks = [];
  if (isAndroidNativeApp) {
    backgroundStartupTasks.push(
      NativeBridge.init()
        .then(() => {
          if (typeof NativeBridge.applyPendingLaunchTab === 'function') {
            NativeBridge.applyPendingLaunchTab();
          }
        })
        .catch((nativeErr) => {
          console.warn('Gagal menginisialisasi NativeBridge:', nativeErr);
        })
    );
  }
  const desktopInitPromise = (typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.init === 'function')
    ? Promise.resolve(DesktopBridge.init()).catch((deskErr) => {
        console.warn('Gagal menginisialisasi DesktopBridge:', deskErr);
      })
    : Promise.resolve();
  backgroundStartupTasks.push(desktopInitPromise);
  backgroundStartupTasks.push(
    Promise.resolve(initFsAutoBackup()).catch(() => {})
  );
  if (typeof ChangelogEngine !== 'undefined' && typeof ChangelogEngine.init === 'function') {
    backgroundStartupTasks.push(
      Promise.resolve(ChangelogEngine.init()).catch((clErr) => {
        console.warn('Gagal menginisialisasi ChangelogEngine:', clErr);
      })
    );
  }
  Promise.allSettled(backgroundStartupTasks);

  checkPeriodicAutoBackup();
  fetchAppVersionFromSW();
  checkPostUpdateNotice();

  // Tunggu sebentar inisialisasi visibilitas DesktopBridge (jika Tauri) agar mode idle System Tray tetap senyap tanpa overlay
  if (typeof isTauriDesktopRuntime === 'function' && isTauriDesktopRuntime()) {
    await desktopInitPromise;
    if (typeof loadGdrivePrefs === 'function') {
      loadGdrivePrefs();
    }
  }

  if (typeof ensureDailySyncBeforeReady === 'function') {
    ensureDailySyncBeforeReady({
      reason: 'startup',
      silentIfFallbackAlreadyShown: typeof isAppVisiblyOpenForDailySync === 'function' ? !isAppVisiblyOpenForDailySync() : false
    });
  } else {
    checkDueRecurringNotifications();
    if (typeof checkWeeklyReconcileNotification === 'function') {
      checkWeeklyReconcileNotification();
    }
    if (typeof triggerInitialCloudAutoSync === 'function') {
      triggerInitialCloudAutoSync();
    }
  }
  // Periksa notifikasi tagihan & rekonsiliasi mingguan setiap 30 menit (tetap menghormati gerbang sinkronisasi harian)
  setInterval(async () => {
    if (typeof isTodayDailySyncDone === 'function' && typeof isCloudSyncConfiguredForDailyGate === 'function'
      && isCloudSyncConfiguredForDailyGate() && !isTodayDailySyncDone()
      && typeof ensureDailySyncBeforeReady === 'function') {
      ensureDailySyncBeforeReady({
        reason: 'periodic_day_check',
        silentIfFallbackAlreadyShown: typeof isAppVisiblyOpenForDailySync === 'function' ? !isAppVisiblyOpenForDailySync() : false
      });
      return;
    }
    if (typeof isDailySyncBlockedForNotifications === 'function' && isDailySyncBlockedForNotifications()) {
      return;
    }
    checkDueRecurringNotifications();
    if (typeof checkWeeklyReconcileNotification === 'function') {
      checkWeeklyReconcileNotification();
    }
  }, 30 * 60 * 1000);

  const isWindowForegroundActive = () => {
    const domVisible = typeof document === 'undefined' || !document.visibilityState || document.visibilityState === 'visible';
    if (typeof isAppVisiblyOpenForDailySync === 'function') {
      return isAppVisiblyOpenForDailySync() && domVisible;
    }
    return domVisible;
  };

  // Sinkronisasi Cloud senyap setiap 20 detik saat aplikasi aktif (agar transaksi dari PC langsung masuk ke Android & widget)
  setInterval(() => {
    const sessionOk = typeof isCloudAuthSessionActive === 'function'
      ? isCloudAuthSessionActive()
      : (typeof isGdriveSessionActive === 'function' && isGdriveSessionActive());
    if (isWindowForegroundActive()
      && (typeof navigator === 'undefined' || navigator.onLine !== false)
      && sessionOk
      && typeof getGdrivePin === 'function' && getGdrivePin()
      && (typeof isSyncConflictLocked === 'undefined' || !isSyncConflictLocked)
      && (typeof hasPendingCloudChanges !== 'function' || !hasPendingCloudChanges())
      && (typeof isDailySyncBlockedForNotifications !== 'function' || !isDailySyncBlockedForNotifications())
      && ((typeof isNativeSilentCloudAuth === 'function' && isNativeSilentCloudAuth())
        || (typeof isGdriveTokenValid === 'function' && isGdriveTokenValid(60000)))
      && typeof autoPullFromCloud === 'function') {
      autoPullFromCloud(false, 0, { silent: true });
    }
  }, 20 * 1000);

  // Pada Windows Desktop Native OAuth saat berada di System Tray, tetap tarik transaksi & periksa notifikasi tiap 5 menit secara senyap
  setInterval(async () => {
    if (isWindowForegroundActive()) return;
    if (typeof isDesktopNativeCloudAuth !== 'function' || !isDesktopNativeCloudAuth()) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (typeof getGdrivePin !== 'function' || !getGdrivePin()) return;
    if (typeof isSyncConflictLocked !== 'undefined' && isSyncConflictLocked) return;
    if (typeof hasPendingCloudChanges === 'function' && hasPendingCloudChanges()) return;
    if (typeof isTodayDailySyncDone === 'function' && !isTodayDailySyncDone()) {
      if (typeof ensureDailySyncBeforeReady === 'function') {
        await ensureDailySyncBeforeReady({ reason: 'tray_periodic_sync', silentIfFallbackAlreadyShown: true });
      }
      return;
    }
    let pullOk = true;
    if (typeof autoPullFromCloud === 'function') {
      pullOk = await autoPullFromCloud(false, 0, { silent: true });
    }
    if (!pullOk && typeof lastAutoPullOutcome !== 'undefined' && (lastAutoPullOutcome === 'offline' || lastAutoPullOutcome === 'network_error')) {
      return;
    }
    if (typeof isDailySyncBlockedForNotifications === 'function' && isDailySyncBlockedForNotifications()) return;
    if (typeof checkDueRecurringNotifications === 'function') checkDueRecurringNotifications();
    if (typeof checkWeeklyReconcileNotification === 'function') checkWeeklyReconcileNotification();
  }, 5 * 60 * 1000);

  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible') {
      if (typeof isTodayDailySyncDone === 'function' && typeof isCloudSyncConfiguredForDailyGate === 'function'
        && isCloudSyncConfiguredForDailyGate() && !isTodayDailySyncDone()
        && typeof ensureDailySyncBeforeReady === 'function') {
        ensureDailySyncBeforeReady({ reason: 'visibility' });
        return;
      }
      if (typeof activeAutoPullPromise !== 'undefined' && activeAutoPullPromise) {
        try { await activeAutoPullPromise; } catch (_) {}
      }
      if (typeof isDailySyncBlockedForNotifications === 'function' && isDailySyncBlockedForNotifications()) return;
      checkDueRecurringNotifications();
      if (typeof checkWeeklyReconcileNotification === 'function') {
        checkWeeklyReconcileNotification();
      }
    }
  });
});

function initPickers() {
  const activeReportingMonth = typeof getCurrentReportingMonthStr === 'function'
    ? getCurrentReportingMonthStr()
    : `${curYear}-${curMonth}`;
  dashboardSelectedMonth = activeReportingMonth;

  setVal('dash-month-selector', activeReportingMonth);
  setVal('filter-month', activeReportingMonth);
  setVal('budget-month-selector', activeReportingMonth);
  setVal('tx-date', getLocalDateStr());
  
  setVal('trend-month-input', activeReportingMonth);
  setVal('analysis-month-picker', activeReportingMonth);
  setVal('export-month-input', activeReportingMonth);

  setVal('dash-year-selector', dashboardSelectedYear);
  setVal('trend-source-year', curYear);
  setVal('trend-cashflow-year', curYear);
  setVal('trend-year-select', curYear);
  setVal('trend-class-year', curYear);
  setVal('export-year-select', curYear);
  setVal('analysis-year-picker', curYear);

  setVal('backup-freq-select', backupConfig.frequency || 'on_change');
  setVal('backup-retention-select', backupConfig.retention || 'auto_remove');
  setVal('backup-limit-select', backupConfig.retentionLimit || 5);
  setVal('fs-delay-select', fsBackupConfig.delaySeconds || 60);
  toggleRetentionLimitUI();
  loadGdrivePrefs();
}

function initNoteKeydownListener() {
  let lastNoteSubmitTs = 0;
  const triggerNoteSubmit = () => {
    const now = Date.now();
    if (now - lastNoteSubmitTs < 350) return;
    lastNoteSubmitTs = now;
    if (typeof cancelTxAutoAdvance === 'function') cancelTxAutoAdvance();
    const submitBtn = document.getElementById('btn-tx-submit');
    if (submitBtn) submitBtn.click();
  };

  const noteInput = document.getElementById('tx-note');
  if (noteInput) {
    noteInput.addEventListener('keydown', (e) => {
      const isEnter = e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter' || e.keyCode === 13;
      if (isEnter) {
        if (e.shiftKey) {
          // Shift+Enter creates a new line
        } else {
          e.preventDefault();
          triggerNoteSubmit();
        }
      }
    });
    // Fallback untuk keyboard virtual HP Android/iOS pada textarea
    noteInput.addEventListener('beforeinput', (e) => {
      if (e && e.inputType === 'insertLineBreak') {
        e.preventDefault();
        triggerNoteSubmit();
      }
    });
  }

  // Dukungan tombol Enter pada kolom Nominal di PC untuk auto-advance Catat Transaksi Baru
  const amtInput = document.getElementById('tx-amount');
  if (amtInput) {
    amtInput.addEventListener('keydown', (e) => {
      const isEnter = e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter' || e.keyCode === 13;
      if (isEnter && typeof shouldAutoAdvanceNewTx === 'function' && shouldAutoAdvanceNewTx()) {
        e.preventDefault();
        if (typeof focusCategoryAfterTxAmountNumpad === 'function') {
          focusCategoryAfterTxAmountNumpad();
        }
      }
    });
  }

  // Batalkan auto-advance apabila pengguna memilih/mengisi opsi atau fitur lainnya di modal
  ['tx-tags-input', 'tx-is-split-chk', 'tx-custom-params-fields'].forEach(elId => {
    const el = document.getElementById(elId);
    if (!el) return;
    el.addEventListener('focusin', () => {
      if (typeof cancelTxAutoAdvance === 'function') cancelTxAutoAdvance();
    });
    el.addEventListener('change', () => {
      if (typeof cancelTxAutoAdvance === 'function') cancelTxAutoAdvance();
    });
  });
  document.querySelectorAll('input[name="tx-type"]').forEach(r => {
    r.addEventListener('change', () => {
      if (r.value === 'transfer' && typeof cancelTxAutoAdvance === 'function') {
        cancelTxAutoAdvance();
      }
    });
  });
}

function renderAll(options = {}) {
  const forceAll = Boolean(options && options.forceAll);
  const activeTab = (typeof currentActiveTab !== 'undefined' && currentActiveTab) ? currentActiveTab : 'dashboard';

  if (typeof applyThemeSettings === 'function') applyThemeSettings();
  if (typeof applyDashboardLayout === 'function') applyDashboardLayout();
  if (typeof applySettingsLayout === 'function') applySettingsLayout();
  if (typeof applySettingExclusionsCollapseUI === 'function') applySettingExclusionsCollapseUI();
  populateDropdowns();

  if (forceAll || activeTab === 'dashboard') {
    renderDashboard();
    renderDashboardYearlyChart();
    if (typeof renderSavingsGoalsWidgets === 'function') renderSavingsGoalsWidgets();
    if (typeof renderInvestmentAssetsWidgets === 'function') renderInvestmentAssetsWidgets();
    if (typeof renderTxTemplatesWidgets === 'function') renderTxTemplatesWidgets();
  }
  if (forceAll || activeTab === 'transactions') {
    renderTransactions();
  }
  if (forceAll || activeTab === 'analysis') {
    if (typeof updateAnalysisExclusionControlsUI === 'function') updateAnalysisExclusionControlsUI();
    renderAnalysisView();
  }
  if (forceAll || activeTab === 'budgets') {
    renderBudgets();
  }
  if (forceAll || activeTab === 'trends') {
    if (typeof trendAccordionState === 'undefined' || trendAccordionState.source) {
      if (typeof renderSourceTrendChart === 'function') renderSourceTrendChart();
    }
    if (typeof trendAccordionState === 'undefined' || trendAccordionState.cashflow) {
      if (typeof renderCashflowTrendChart === 'function') renderCashflowTrendChart();
    }
    if (typeof trendAccordionState === 'undefined' || trendAccordionState.category) {
      renderTrendsChart();
    }
    if (typeof trendAccordionState === 'undefined' || trendAccordionState.class) {
      if (typeof renderClassTrendChart === 'function') renderClassTrendChart();
    }
    if (typeof trendAccordionState === 'undefined' || trendAccordionState.customParam) {
      if (typeof renderCustomParamTrendChart === 'function') renderCustomParamTrendChart();
    }
  }
  if (forceAll || activeTab === 'settings') {
    renderSettings();
    if (typeof renderGlobalExclusionSettingsUI === 'function') renderGlobalExclusionSettingsUI();
    if (typeof applySettingsLayout === 'function') applySettingsLayout();
    if (typeof renderSavingsGoalsWidgets === 'function') renderSavingsGoalsWidgets();
    if (typeof renderInvestmentAssetsWidgets === 'function') renderInvestmentAssetsWidgets();
    if (typeof renderTxTemplatesWidgets === 'function') renderTxTemplatesWidgets();
  }

  const activeViewEl = document.getElementById('view-' + activeTab);
  if (typeof lucide !== 'undefined' && typeof lucide.createIcons === 'function') {
    if (forceAll) lucide.createIcons();
    else if (activeViewEl) lucide.createIcons({ root: activeViewEl });
    else lucide.createIcons();
  }
  if (typeof tabLastRenderedMeta !== 'undefined') {
    const curEpoch = (typeof window !== 'undefined' && window.__ftDataEpoch) ? window.__ftDataEpoch : 0;
    const curThemeKey = (typeof uiPrefs !== 'undefined' && uiPrefs?.darkMode) ? 'dark' : 'light';
    if (forceAll) {
      ['dashboard', 'transactions', 'analysis', 'budgets', 'trends', 'settings'].forEach(t => {
        tabLastRenderedMeta[t] = { epoch: curEpoch, theme: curThemeKey };
      });
    } else {
      tabLastRenderedMeta[activeTab] = { epoch: curEpoch, theme: curThemeKey };
    }
  }
  setupMoneyInputsForNumpad();
}

// --- STEP & RESET BUTTON HANDLERS ---
function stepDashboardMonth(delta) {
  const val = document.getElementById('dash-month-selector')?.value || dashboardSelectedMonth;
  const parts = val.split('-').map(Number);
  const d = new Date(parts[0] || curYear, (parts[1] || 1) - 1 + delta, 1);
  dashboardSelectedMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  setVal('dash-month-selector', dashboardSelectedMonth);
  renderDashboard();
}

function resetDashboardToCurrentMonth() {
  dashboardSelectedMonth = typeof getCurrentReportingMonthStr === 'function'
    ? getCurrentReportingMonthStr()
    : `${curYear}-${curMonth}`;
  setVal('dash-month-selector', dashboardSelectedMonth);
  renderDashboard();
}

function stepDashboardYear(delta) {
  const input = document.getElementById('dash-year-selector');
  if (input) {
    input.value = parseInt(input.value || dashboardSelectedYear) + delta;
    renderDashboardYearlyChart();
  }
}

function stepAnalysisMonth(delta) {
	  activeHighlightedHabitItem = null;
	  isHabitTrackerExpanded = false;
  const input = document.getElementById('analysis-month-picker');
  if (!input) return;
  const val = input.value || dashboardSelectedMonth;
  const parts = val.split('-').map(Number);
  const d = new Date(parts[0] || curYear, (parts[1] || 1) - 1 + delta, 1);
  input.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  renderAnalysisView();
}

function resetAnalysisMonthToCurrent() {
	  activeHighlightedHabitItem = null;
	  isHabitTrackerExpanded = false;
  const targetM = typeof getCurrentReportingMonthStr === 'function'
    ? getCurrentReportingMonthStr()
    : `${curYear}-${curMonth}`;
  setVal('analysis-month-picker', targetM);
  renderAnalysisView();
}

function stepAnalysisYear(delta) {
	  activeHighlightedHabitItem = null;
  const input = document.getElementById('analysis-year-picker');
  if (input) {
    const curVal = parseInt(input.value || curYear, 10) || curYear;
    input.value = Math.min(2100, Math.max(1900, curVal + delta));
    renderAnalysisView();
  }
}

function stepBudgetMonth(delta) {
  const input = document.getElementById('budget-month-selector');
  if (!input) return;
  const val = input.value || dashboardSelectedMonth;
  const parts = val.split('-').map(Number);
  const d = new Date(parts[0] || curYear, (parts[1] || 1) - 1 + delta, 1);
  input.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  renderBudgets();
}

function resetBudgetMonthToCurrent() {
  const targetM = typeof getCurrentReportingMonthStr === 'function'
    ? getCurrentReportingMonthStr()
    : `${curYear}-${curMonth}`;
  setVal('budget-month-selector', targetM);
  renderBudgets();
}

// ==================== CALENDAR PICKER POPUP ENGINE ====================
function openCalendarPicker(targetInputId, callback = null) {
  activeCalendarTargetInputId = targetInputId;
  activeCalendarCallback = callback;

  const inputVal = document.getElementById(targetInputId)?.value || `${curYear}-${curMonth}`;
  const parts = inputVal.split('-').map(Number);
  const y = (!isNaN(parts[0]) && parts[0] >= 1900 && parts[0] <= 2100) ? parts[0] : curYear;
  const m = (!isNaN(parts[1]) && parts[1] >= 1 && parts[1] <= 12) ? parts[1] : parseInt(curMonth);

  const yearEl = document.getElementById('cal-picker-year');
  if (yearEl) yearEl.value = y;
  renderCalendarPickerGrid(m - 1);
  openModal('calendar-picker-modal');
  lucide.createIcons();
}

function stepPickerYear(delta) {
  const yearEl = document.getElementById('cal-picker-year');
  if (yearEl) {
    const baseYear = parseInt(yearEl.value || curYear, 10) || curYear;
    yearEl.value = Math.min(2100, Math.max(1900, baseYear + delta));
    renderCalendarPickerGrid();
  }
}

function renderCalendarPickerGrid(activeMonthIdx = -1) {
  const grid = document.getElementById('cal-picker-months-grid');
  if (!grid) return;
  const curSelectedVal = document.getElementById(activeCalendarTargetInputId)?.value || '';
  const parts = curSelectedVal.split('-').map(Number);
  const curY = parts[0] || curYear;
  const curM = parts[1] || parseInt(curMonth);
  const parsedActiveYear = parseInt(document.getElementById('cal-picker-year')?.value || curYear, 10);
  const activeYear = (!isNaN(parsedActiveYear) && parsedActiveYear >= 1900 && parsedActiveYear <= 2100) ? parsedActiveYear : curYear;

  grid.innerHTML = monthNamesID.map((name, idx) => {
    const isSelected = (activeYear === curY && (idx + 1) === curM);
    return `
      <button type="button" onclick="selectPickerMonth(${idx})" class="p-2 text-xs font-semibold rounded-xl border text-center transition ${isSelected ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-emerald-50 hover:border-emerald-300'}">
        ${monthShortID[idx]}
      </button>
    `;
  }).join('');
}

function selectPickerMonth(monthIndex) {
  const rawYear = parseInt(document.getElementById('cal-picker-year')?.value || curYear, 10);
  const safeYear = (!isNaN(rawYear) && rawYear >= 1900 && rawYear <= 2100) ? rawYear : curYear;
  const formatted = `${String(safeYear).padStart(4, '0')}-${String(monthIndex + 1).padStart(2, '0')}`;
  
  const input = document.getElementById(activeCalendarTargetInputId);
  if (input) {
    input.value = formatted;
    if (activeCalendarCallback) activeCalendarCallback();
  }
  closeModal('calendar-picker-modal');
}

function setPickerCurrentMonth() {
  const input = document.getElementById(activeCalendarTargetInputId);
  const cycleTargets = new Set(['dash-month-selector', 'analysis-month-picker', 'budget-month-selector']);
  const currentVal = (cycleTargets.has(activeCalendarTargetInputId) && typeof getCurrentReportingMonthStr === 'function')
    ? getCurrentReportingMonthStr()
    : `${curYear}-${curMonth}`;
  if (input) {
    input.value = currentVal;
    if (activeCalendarCallback) activeCalendarCallback();
  }
  closeModal('calendar-picker-modal');
}
