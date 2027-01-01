// ==================== FinTrack Native Android Bridge (Capacitor 7) ====================
// Mengelola Google Auth Native, Local Notifications real-time, Export/Share & Auto-Backup File Native,
// Sinkronisasi Home Screen Widget + Pengurasan Antrean Catat Cepat Tanpa Buka Aplikasi, Hardware Back,
// serta Pemeriksa Pembaruan APK dari GitHub Releases.

(function (global) {
  'use strict';

  const DEFAULT_GITHUB_REPO_KEY = 'vf_android_github_repo';
  const AUTO_CHECK_APK_KEY = 'vf_android_auto_check_update';
  const NATIVE_AUTOBACKUP_DIR = 'FinTrack';
  const NATIVE_AUTOBACKUP_FILE = 'autobackup_keuangan.backup';
  const CH_BILLS = 'fintrack_bills';
  const CH_RECONCILE = 'fintrack_reconcile';
  const CH_BUDGETS = 'fintrack_budgets';
  const CH_SYNC = 'fintrack_sync';
  const CH_UPDATES = 'fintrack_updates';

  let nativeListenersInitialized = false;
  let widgetSyncTimer = null;
  let notifSyncTimer = null;
  let lastApkCheckAt = 0;
  let cachedLatestApkRelease = null;

  function isCapacitorNative() {
    try {
      return Boolean(
        typeof window !== 'undefined' &&
        window.Capacitor &&
        (typeof window.Capacitor.isNativePlatform === 'function'
          ? window.Capacitor.isNativePlatform()
          : window.Capacitor.getPlatform && window.Capacitor.getPlatform() !== 'web')
      );
    } catch (_) {
      return false;
    }
  }

  function isAndroidNative() {
    try {
      return isCapacitorNative() && window.Capacitor?.getPlatform?.() === 'android';
    } catch (_) {
      return false;
    }
  }

  function getPlugin(name) {
    try {
      if (!window.Capacitor || !window.Capacitor.Plugins) return null;
      return window.Capacitor.Plugins[name] || null;
    } catch (_) {
      return null;
    }
  }

  // ==================== GOOGLE AUTH NATIVE (PLAY SERVICES) ====================
  async function nativeGoogleGetStatus() {
    const auth = getPlugin('FinTrackGoogleAuth');
    if (!auth) return { signedIn: false, hasDriveScope: false, email: '' };
    return await auth.getStatus();
  }

  async function nativeGoogleSignIn(forceSelectAccount = false) {
    const auth = getPlugin('FinTrackGoogleAuth');
    if (!auth) throw new Error('Plugin FinTrackGoogleAuth tidak tersedia di platform ini.');
    return await auth.signIn({ forceSelectAccount: Boolean(forceSelectAccount) });
  }

  async function nativeGoogleGetAccessToken(options = {}) {
    const auth = getPlugin('FinTrackGoogleAuth');
    if (!auth) return null;
    const {
      interactive = false,
      forceRefresh = false,
      oldToken = ''
    } = options || {};
    return await auth.getAccessToken({
      interactive: Boolean(interactive),
      forceRefresh: Boolean(forceRefresh),
      oldToken: String(oldToken || '')
    });
  }

  async function nativeGoogleSignOut(oldToken = '') {
    const auth = getPlugin('FinTrackGoogleAuth');
    if (!auth) return { success: true };
    return await auth.signOut({ oldToken: String(oldToken || '') });
  }

  // ==================== STATUS BAR & SPLASH SCREEN ====================
  async function syncStatusBarTheme() {
    if (!isAndroidNative()) return;
    const StatusBar = getPlugin('StatusBar');
    if (!StatusBar) return;
    const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
    try {
      await StatusBar.setOverlaysWebView({ overlay: false });
      await StatusBar.setBackgroundColor({ color: isDark ? '#0f172a' : '#059669' });
      await StatusBar.setStyle({ style: 'DARK' });
    } catch (_) {}
  }

  async function hideSplashIfReady() {
    if (!isCapacitorNative()) return;
    const SplashScreen = getPlugin('SplashScreen');
    if (!SplashScreen) return;
    try {
      await SplashScreen.hide();
    } catch (_) {}
  }

  // ==================== REAL-TIME NATIVE LOCAL NOTIFICATIONS ====================
  function hashPositiveNotifId(str, offsetBase = 100000) {
    const s = String(str || 'fintrack');
    let h = 0;
    for (let i = 0; i < s.length; i++) {
      h = ((h << 5) - h + s.charCodeAt(i)) | 0;
    }
    return offsetBase + (Math.abs(h) % 90000);
  }

  async function ensureNotificationChannels() {
    if (!isAndroidNative()) return;
    const LN = getPlugin('LocalNotifications');
    if (!LN || typeof LN.createChannel !== 'function') return;

    const channels = [
      {
        id: CH_BILLS,
        name: 'Pengingat Tagihan & Jatuh Tempo',
        description: 'Notifikasi tagihan rutin H-1, hari H, dan keterlambatan.',
        importance: 4,
        visibility: 1,
        vibration: true
      },
      {
        id: CH_RECONCILE,
        name: 'Pengingat Rekonsiliasi Saldo',
        description: 'Pengingat mingguan hari Minggu sore & pengingat tunda.',
        importance: 3,
        visibility: 1,
        vibration: true
      },
      {
        id: CH_BUDGETS,
        name: 'Peringatan Limit Anggaran',
        description: 'Peringatan real-time saat pengeluaran mendekati atau melewati anggaran.',
        importance: 4,
        visibility: 1,
        vibration: true
      },
      {
        id: CH_SYNC,
        name: 'Status Sinkronisasi Cloud',
        description: 'Peringatan jika sinkronisasi latar belakang gagal berulang atau butuh login ulang.',
        importance: 3,
        visibility: 1,
        vibration: false
      },
      {
        id: CH_UPDATES,
        name: 'Pembaruan Aplikasi (APK)',
        description: 'Pemberitahuan ketika versi baru FinTrack tersedia di GitHub Releases.',
        importance: 3,
        visibility: 1,
        vibration: false
      }
    ];

    await Promise.allSettled(
      channels.map(ch => LN.createChannel(ch).catch(() => {}))
    );
  }

  async function ensureNativeNotificationPermission(requestIfNeeded = false) {
    if (!isAndroidNative()) return false;
    const LN = getPlugin('LocalNotifications');
    if (!LN) return false;
    try {
      let perm = await LN.checkPermissions();
      if (perm?.display === 'granted') return true;
      if (requestIfNeeded) {
        perm = await LN.requestPermissions();
        return perm?.display === 'granted';
      }
      return false;
    } catch (_) {
      return false;
    }
  }

  async function sendNativeImmediateNotification(title, body, options = {}) {
    if (!isAndroidNative()) return false;
    const LN = getPlugin('LocalNotifications');
    if (!LN) return false;

    const granted = await ensureNativeNotificationPermission(Boolean(options.requestPermission));
    if (!granted) return false;
    await ensureNotificationChannels();

    const tag = String(options.tag || 'fintrack-alert');
    const id = hashPositiveNotifId(tag, 500000);
    const channelId = options.channelId || (tag.includes('reconcile') ? CH_RECONCILE : (tag.includes('budget') ? CH_BUDGETS : CH_BILLS));

    try {
      await LN.schedule({
        notifications: [{
          id,
          title: String(title || 'FinTrack'),
          body: String(body || ''),
          channelId,
          smallIcon: 'ic_stat_fintrack',
          schedule: { at: new Date(Date.now() + 250), allowWhileIdle: true },
          extra: options.extra || { action: tag.includes('reconcile') ? 'reconcile' : (tag.includes('budget') ? 'budget' : 'bill') }
        }]
      });
      return true;
    } catch (err) {
      console.warn('Gagal kirim LocalNotification Android:', err);
      return false;
    }
  }

  async function syncNativeScheduledNotifications() {
    if (!isAndroidNative()) return false;
    const LN = getPlugin('LocalNotifications');
    if (!LN) return false;

    const granted = await ensureNativeNotificationPermission(false);
    if (!granted) return false;
    await ensureNotificationChannels();

    try {
      const pending = await LN.getPending();
      const toCancel = (pending?.notifications || [])
        .filter(n => n.id >= 200000 && n.id < 500000)
        .map(n => ({ id: n.id }));
      if (toCancel.length > 0) {
        await LN.cancel({ notifications: toCancel });
      }

      const billNotifications = [];
      const reconcileNotifications = [];
      const now = Date.now();
      const maxFutureMs = 365 * 24 * 60 * 60 * 1000;
      const MAX_BILL_ALARMS = 54;

      const formatLocalYmd = (dt) => {
        const y = dt.getFullYear();
        const m = String(dt.getMonth() + 1).padStart(2, '0');
        const d = String(dt.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
      };

      // 1. Jadwalkan pengingat tagihan rutin H-1 (09:00), H-0 (08:30), & susulan lewat tempo H+1 s.d. H+7 (09:00) hingga 365 hari ke depan
      if (typeof recurringBills !== 'undefined' && Array.isArray(recurringBills)) {
        recurringBills.forEach(item => {
          if (!item || !item.notify) return;
          if (typeof resolveRecurringCycleInfo !== 'function' || typeof calcDueDateStr !== 'function' || typeof parseLocalDate !== 'function') return;
          const resolved = resolveRecurringCycleInfo(item);
          const dueDateStr = item.customDueDate || calcDueDateStr(
            item.lastPaidDate,
            resolved.validityDays,
            resolved.cycleType,
            resolved.dueDay,
            resolved.cycleInterval,
            resolved.dueMonth
          );
          if (!dueDateStr) return;

          const dueH0 = parseLocalDate(dueDateStr);
          dueH0.setHours(8, 30, 0, 0);
          const amtText = typeof formatCurrency === 'function' ? formatCurrency(item.amount) : `Rp ${item.amount || 0}`;

          const dueH1 = new Date(dueH0.getTime() - 24 * 60 * 60 * 1000);
          dueH1.setHours(9, 0, 0, 0);

          if (dueH1.getTime() > now + 5000 && dueH1.getTime() - now <= maxFutureMs) {
            billNotifications.push({
              atMs: dueH1.getTime(),
              payload: {
                id: hashPositiveNotifId(`h1-${item.id}-${dueDateStr}`, 200000),
                title: 'FinTrack: Pengingat Tagihan Besok (H-1)',
                body: `Tagihan "${item.name}" (${amtText}) akan jatuh tempo besok!`,
                channelId: CH_BILLS,
                smallIcon: 'ic_stat_fintrack',
                schedule: { at: dueH1, allowWhileIdle: true },
                extra: { action: 'bill', billId: String(item.id) }
              }
            });
          }

          if (dueH0.getTime() > now + 5000 && dueH0.getTime() - now <= maxFutureMs) {
            billNotifications.push({
              atMs: dueH0.getTime(),
              payload: {
                id: hashPositiveNotifId(`h0-${item.id}-${dueDateStr}`, 300000),
                title: 'FinTrack: Tagihan Jatuh Tempo Hari Ini',
                body: `Tagihan "${item.name}" (${amtText}) jatuh tempo hari ini! Ketuk untuk bayar cepat.`,
                channelId: CH_BILLS,
                smallIcon: 'ic_stat_fintrack',
                schedule: { at: dueH0, allowWhileIdle: true },
                extra: { action: 'bill', billId: String(item.id) }
              }
            });
          }

          // Pengingat susulan H+1 s.d. H+7 pukul 09:00 bila belum ditandai lunas
          for (let offset = 1; offset <= 7; offset++) {
            const followUp = parseLocalDate(dueDateStr);
            followUp.setDate(followUp.getDate() + offset);
            followUp.setHours(9, 0, 0, 0);
            const followMs = followUp.getTime();
            if (followMs > now + 5000 && followMs - now <= maxFutureMs) {
              const fDateStr = formatLocalYmd(followUp);
              billNotifications.push({
                atMs: followMs,
                payload: {
                  id: hashPositiveNotifId(`over-${item.id}-${fDateStr}`, 350000),
                  title: `FinTrack: Tagihan Lewat Tempo (H+${offset})`,
                  body: `Tagihan "${item.name}" (${amtText}) sudah lewat ${offset} hari. Ketuk untuk segera catat pembayaran.`,
                  channelId: CH_BILLS,
                  smallIcon: 'ic_stat_fintrack',
                  schedule: { at: followUp, allowWhileIdle: true },
                  extra: { action: 'bill', billId: String(item.id) }
                }
              });
            }
          }
        });
      }

      // Prioritaskan alarm terdekat agar tetap di bawah batas aman AlarmManager Android
      billNotifications.sort((a, b) => a.atMs - b.atMs);
      const selectedBills = billNotifications.slice(0, MAX_BILL_ALARMS).map(x => x.payload);

      // 2. Jadwalkan Rekonsiliasi Mingguan untuk 4 hari Minggu ke depan pukul 15:00
      const baseSunday = new Date();
      const dayOfWeek = baseSunday.getDay();
      let daysUntilSunday = (7 - dayOfWeek) % 7;
      if (daysUntilSunday === 0 && (baseSunday.getHours() > 15 || (baseSunday.getHours() === 15 && baseSunday.getMinutes() > 0))) {
        daysUntilSunday = 7;
      }
      baseSunday.setDate(baseSunday.getDate() + daysUntilSunday);
      baseSunday.setHours(15, 0, 0, 0);
      for (let w = 0; w < 4; w++) {
        const sunDate = new Date(baseSunday.getTime() + w * 7 * 24 * 60 * 60 * 1000);
        if (sunDate.getTime() > now + 5000) {
          reconcileNotifications.push({
            id: 410011 + w,
            title: 'FinTrack: Waktunya Rekonsiliasi Saldo',
            body: 'Minggu sore! Cocokkan saldo aplikasi dengan saldo asli dompet & rekening Anda.',
            channelId: CH_RECONCILE,
            smallIcon: 'ic_stat_fintrack',
            schedule: { at: sunDate, allowWhileIdle: true },
            extra: { action: 'reconcile' }
          });
        }
      }

      // Jika user menekan "Lewati" hari ini, jadwalkan ulang besok pagi jam 09:00
      const todayStr = typeof getLocalDateStr === 'function' ? getLocalDateStr() : new Date().toISOString().slice(0, 10);
      const deferredDate = localStorage.getItem('vf_reconcile_notif_deferred_date') || '';
      if (deferredDate && deferredDate === todayStr) {
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        tomorrow.setHours(9, 0, 0, 0);
        reconcileNotifications.push({
          id: 410002,
          title: 'FinTrack: Pengingat Ulang Rekonsiliasi Saldo',
          body: 'Anda melewati rekonsiliasi kemarin. Yuk cocokkan saldo rekening sekarang!',
          channelId: CH_RECONCILE,
          smallIcon: 'ic_stat_fintrack',
          schedule: { at: tomorrow, allowWhileIdle: true },
          extra: { action: 'reconcile' }
        });
      }

      const notifications = [...selectedBills, ...reconcileNotifications];
      if (notifications.length > 0) {
        await LN.schedule({ notifications });
      }
      return true;
    } catch (err) {
      console.warn('Gagal menyinkronkan jadwal notifikasi Android:', err);
      return false;
    }
  }

  function scheduleNotificationSync(delayMs = 1500) {
    if (!isAndroidNative()) return;
    if (notifSyncTimer) clearTimeout(notifSyncTimer);
    notifSyncTimer = setTimeout(() => {
      notifSyncTimer = null;
      syncNativeScheduledNotifications();
    }, delayMs);
  }

  // ==================== FILE EKSPOR, SHARE & AUTO-BACKUP NATIVE ====================
  function uint8ToBase64(bytes) {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  async function toBase64Data(payload) {
    if (typeof payload === 'string') {
      if (payload.startsWith('data:') && payload.includes(';base64,')) {
        return payload.split(';base64,')[1];
      }
      const enc = new TextEncoder().encode(payload);
      return uint8ToBase64(enc);
    }
    if (payload instanceof Uint8Array) {
      return uint8ToBase64(payload);
    }
    if (payload instanceof ArrayBuffer) {
      return uint8ToBase64(new Uint8Array(payload));
    }
    if (typeof Blob !== 'undefined' && payload instanceof Blob) {
      const buf = await payload.arrayBuffer();
      return uint8ToBase64(new Uint8Array(buf));
    }
    return uint8ToBase64(new TextEncoder().encode(String(payload || '')));
  }

  async function saveAndShareExportFile(filename, dataOrBlob, opts = {}) {
    if (!isAndroidNative()) return false;
    const Filesystem = getPlugin('Filesystem');
    const Share = getPlugin('Share');
    if (!Filesystem) return false;

    const safeName = String(filename || `FinTrack_${Date.now()}`).replace(/[^a-zA-Z0-9._-]/g, '_');
    const base64Data = await toBase64Data(dataOrBlob);
    const relPath = `${NATIVE_AUTOBACKUP_DIR}/${safeName}`;

    let savedUri = '';
    let savedLocationText = '';
    try {
      const writeRes = await Filesystem.writeFile({
        path: relPath,
        data: base64Data,
        directory: 'DOCUMENTS',
        recursive: true
      });
      savedUri = writeRes?.uri || '';
      savedLocationText = `Documents/${relPath}`;
    } catch (_) {
      const cacheRes = await Filesystem.writeFile({
        path: safeName,
        data: base64Data,
        directory: 'CACHE',
        recursive: true
      });
      savedUri = cacheRes?.uri || '';
      savedLocationText = safeName;
    }

    if (opts.share !== false && Share && savedUri) {
      try {
        await Share.share({
          title: opts.title || safeName,
          text: opts.text || `Berkas FinTrack: ${safeName}`,
          url: savedUri,
          dialogTitle: opts.dialogTitle || 'Simpan / Bagikan Berkas FinTrack'
        });
      } catch (shareErr) {
        // User cancelling share sheet is normal; file already written to Documents/FinTrack
        if (!String(shareErr?.message || '').toLowerCase().includes('cancel')) {
          console.warn('Share sheet gagal:', shareErr);
        }
      }
    }

    return { uri: savedUri, locationText: savedLocationText, filename: safeName };
  }

  async function writeNativeAutoBackup(backupPayload) {
    if (!isAndroidNative()) return false;
    const Filesystem = getPlugin('Filesystem');
    if (!Filesystem) return false;
    const jsonStr = JSON.stringify(backupPayload, null, 2);
    const base64Data = await toBase64Data(jsonStr);
    const res = await Filesystem.writeFile({
      path: `${NATIVE_AUTOBACKUP_DIR}/${NATIVE_AUTOBACKUP_FILE}`,
      data: base64Data,
      directory: 'DOCUMENTS',
      recursive: true
    });
    return { uri: res?.uri || '', path: `Documents/${NATIVE_AUTOBACKUP_DIR}/${NATIVE_AUTOBACKUP_FILE}` };
  }

  // ==================== WIDGET SNAPSHOT SYNC & ANTI-DUPLIKASI CATAT CEPAT ====================
  function buildWidgetSnapshotPayload() {
    const activePeriodKey = typeof getCurrentReportingMonthStr === 'function'
      ? getCurrentReportingMonthStr()
      : `${typeof curYear !== 'undefined' ? curYear : new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

    const periodRange = typeof getReportingPeriodRange === 'function'
      ? getReportingPeriodRange(activePeriodKey)
      : {
          startDate: `${activePeriodKey}-01`,
          endDate: `${activePeriodKey}-31`,
          daysInPeriod: 30,
          label: activePeriodKey
        };

    const todayStr = typeof getLocalDateStr === 'function' ? getLocalDateStr() : new Date().toISOString().slice(0, 10);
    const accList = Array.isArray(typeof accounts !== 'undefined' ? accounts : null) ? accounts : [];
    const catList = Array.isArray(typeof categories !== 'undefined' ? categories : null) ? categories : [];
    const rawTxList = Array.isArray(typeof transactions !== 'undefined' ? transactions : null) ? transactions : [];
    const txList = typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global', rawTxList) : rawTxList;
    const tplList = Array.isArray(typeof txTemplates !== 'undefined' ? txTemplates : null) ? txTemplates : [];

    const accountMap = new Map();
    const accountBalances = {};
    accList.forEach(a => {
      if (!a || !a.id) return;
      accountMap.set(String(a.id), a);
      accountBalances[a.id] = parseFloat(a.initialBalance || 0) || 0;
    });

    const catMap = new Map();
    catList.forEach(c => {
      if (c && c.id) catMap.set(String(c.id), c);
    });

    let income = 0;
    let expense = 0;
    let todaySpend = 0;
    const catSpendMap = {};
    const monthTxs = [];

    txList.forEach(tx => {
      if (!tx) return;
      const amt = parseFloat(tx.amount) || 0;
      const fee = parseFloat(tx.adminFee) || 0;
      const dStr = tx.date ? String(tx.date).slice(0, 10) : '';

      if (tx.type === 'income') {
        if (accountBalances[tx.accountId] !== undefined) accountBalances[tx.accountId] += amt;
      } else if (tx.type === 'expense') {
        if (accountBalances[tx.accountId] !== undefined) accountBalances[tx.accountId] -= amt;
      } else if (tx.type === 'transfer') {
        if (accountBalances[tx.accountId] !== undefined) accountBalances[tx.accountId] -= (amt + fee);
        if (tx.toAccountId && accountBalances[tx.toAccountId] !== undefined) accountBalances[tx.toAccountId] += amt;
      }

      const inPeriod = typeof isDateInReportingPeriod === 'function'
        ? isDateInReportingPeriod(dStr, activePeriodKey)
        : (dStr >= periodRange.startDate && dStr <= periodRange.endDate);

      if (inPeriod) {
        if (tx.type === 'income') income += amt;
        else if (tx.type === 'expense') expense += amt;
        else if (tx.type === 'transfer' && fee > 0) expense += fee;

        if (dStr === todayStr) {
          if (tx.type === 'expense') todaySpend += amt;
          else if (tx.type === 'transfer' && fee > 0) todaySpend += fee;
        }

        if (tx.type === 'expense') {
          const entries = typeof getTxCategoryEntries === 'function'
            ? getTxCategoryEntries(tx)
            : [{ categoryId: tx.categoryId, amount: amt }];
          entries.forEach(en => {
            if (!en.categoryId) return;
            catSpendMap[en.categoryId] = (catSpendMap[en.categoryId] || 0) + (parseFloat(en.amount) || 0);
          });
        }

        const acc = accountMap.get(String(tx.accountId || ''));
        const toAcc = tx.toAccountId ? accountMap.get(String(tx.toAccountId)) : null;
        const cat = catMap.get(String(tx.categoryId || ''));
        monthTxs.push({
          id: String(tx.id || ''),
          date: dStr,
          type: tx.type || 'expense',
          amount: amt,
          adminFee: fee,
          accountId: String(tx.accountId || ''),
          accountName: acc ? acc.name : '',
          toAccountId: tx.toAccountId ? String(tx.toAccountId) : '',
          toAccountName: toAcc ? toAcc.name : '',
          categoryId: String(tx.categoryId || ''),
          categoryName: cat ? cat.name : (tx.type === 'transfer' ? 'Transfer' : 'Kategori'),
          subcategory: String(tx.subcategory || ''),
          note: String(tx.note || '')
        });
      }
    });

    monthTxs.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.id.localeCompare(a.id);
    });

    const cashBalance = Object.values(accountBalances).reduce((s, v) => s + v, 0);
    const net = income - expense;

    let elapsedDays = 1;
    try {
      const startObj = new Date(periodRange.startDate + 'T00:00:00');
      const endObj = new Date(periodRange.endDate + 'T00:00:00');
      const nowObj = new Date(todayStr + 'T00:00:00');
      const refEnd = nowObj < endObj ? nowObj : endObj;
      elapsedDays = Math.max(1, Math.floor((refEnd - startObj) / 86400000) + 1);
    } catch (_) {
      elapsedDays = Math.max(1, new Date().getDate());
    }

    const dailyAvg = expense > 0 ? Math.round(expense / elapsedDays) : 0;
    const expenseRatioPct = income > 0 ? Math.min(999, Math.round((expense / income) * 100)) : (expense > 0 ? 100 : 0);

    const topExpenseCategories = Object.entries(catSpendMap)
      .map(([categoryId, amount]) => {
        const cat = catMap.get(String(categoryId));
        return {
          categoryId,
          name: cat ? cat.name : 'Lainnya',
          amount,
          pct: expense > 0 ? Math.round((amount / expense) * 100) : 0
        };
      })
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 6);

    const activeAccounts = accList
      .filter(a => a && !a.isArchived)
      .map(a => ({
        id: String(a.id),
        name: String(a.name || ''),
        type: String(a.type || 'Tunai'),
        balance: accountBalances[a.id] || 0,
        isArchived: false
      }));

    const widgetCats = catList
      .slice()
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'id'))
      .map(c => ({
        id: String(c.id),
        name: String(c.name || ''),
        type: String(c.type || 'expense'),
        subcategories: Array.isArray(c.subcategories) ? c.subcategories : []
      }));

    const widgetTpls = tplList.slice(0, 20).map(tpl => ({
      id: String(tpl.id || ''),
      name: String(tpl.name || ''),
      type: String(tpl.type || 'expense'),
      amount: parseFloat(tpl.amount) || 0,
      adminFee: parseFloat(tpl.adminFee) || 0,
      accountId: String(tpl.accountId || ''),
      toAccountId: tpl.toAccountId ? String(tpl.toAccountId) : '',
      categoryId: String(tpl.categoryId || ''),
      subcategory: String(tpl.subcategory || ''),
      note: String(tpl.note || ''),
      tags: Array.isArray(tpl.tags) ? tpl.tags : []
    }));

    const widgetBills = (typeof recurringBills !== 'undefined' && Array.isArray(recurringBills))
      ? recurringBills.map(r => {
          const resolved = typeof resolveRecurringCycleInfo === 'function'
            ? resolveRecurringCycleInfo(r)
            : { cycleType: r.cycleType || 'monthly', dueDay: r.dueDay || 1, validityDays: r.validityDays || 30, cycleInterval: r.cycleInterval || 1, dueMonth: r.dueMonth || 1 };
          const dueDateStr = r.customDueDate || (typeof calcDueDateStr === 'function'
            ? calcDueDateStr(r.lastPaidDate, resolved.validityDays, resolved.cycleType, resolved.dueDay, resolved.cycleInterval, resolved.dueMonth)
            : (r.dueDate || ''));
          return {
            id: String(r.id),
            name: String(r.name || ''),
            amount: parseFloat(r.amount) || 0,
            categoryId: String(r.categoryId || ''),
            subcategory: String(r.subcategory || ''),
            accountId: r.accountId ? String(r.accountId) : '',
            dueDate: dueDateStr || '',
            customDueDate: r.customDueDate || '',
            cycleType: resolved.cycleType || 'monthly',
            cycleInterval: Math.max(1, parseInt(resolved.cycleInterval, 10) || 1),
            dueDay: Math.min(31, Math.max(1, parseInt(resolved.dueDay, 10) || 1)),
            dueMonth: Math.min(12, Math.max(1, parseInt(resolved.dueMonth, 10) || 1)),
            validityDays: Math.max(1, parseInt(resolved.validityDays, 10) || 28),
            lastPaidDate: r.lastPaidDate || ''
          };
        })
      : [];

    const widgetCustomParams = (typeof customParameters !== 'undefined' && Array.isArray(customParameters))
      ? customParameters.map(cp => ({
          id: String(cp.id || ''),
          categoryId: String(cp.categoryId || ''),
          subcategory: String(cp.subcategory || ''),
          parameters: Array.isArray(cp.parameters) ? cp.parameters.map(p => {
            if (typeof p === 'string') return { name: p, unit: '' };
            return { name: String(p?.name || ''), unit: String(p?.unit || '') };
          }) : []
        }))
      : [];

    const globalMask = typeof isGlobalPrivacyActive === 'function'
      ? isGlobalPrivacyActive()
      : Boolean(typeof uiPrefs !== 'undefined' && uiPrefs?.globalPrivacyMasked);

    const widgetBudgets = [];
    if (typeof budgets !== 'undefined' && budgets && budgets[activePeriodKey]) {
      const monthBudgetObj = budgets[activePeriodKey];
      Object.keys(monthBudgetObj).forEach(catId => {
        const lim = parseFloat(monthBudgetObj[catId]) || 0;
        if (lim <= 0) return;
        const cat = catMap.get(String(catId));
        widgetBudgets.push({
          month: activePeriodKey,
          categoryId: String(catId),
          categoryName: cat ? String(cat.name || 'Kategori') : 'Kategori',
          limit: lim,
          spent: catSpendMap[catId] || 0
        });
      });
    }

    const appMeta = {
      androidRepo: getAndroidRepoSlug(),
      installedVersion: (typeof APP_VERSION !== 'undefined' && APP_VERSION) ? String(APP_VERSION).trim() : 'v1.5.13',
      autoCheckUpdate: isAutoApkUpdateCheckEnabled(),
      activePeriodKey
    };

    return {
      metrics: {
        cycleLabel: periodRange.shortRangeLabel ? `${periodRange.label} (${periodRange.shortRangeLabel})` : periodRange.label,
        income,
        expense,
        net,
        cashBalance,
        todaySpend,
        dailyAvg,
        expenseRatioPct,
        txCount: monthTxs.length
      },
      accounts: activeAccounts,
      categories: widgetCats,
      transactions: monthTxs.slice(0, 40),
      quickTemplates: widgetTpls,
      topExpenseCategories,
      recurringBills: widgetBills,
      budgets: widgetBudgets,
      appMeta,
      customParameters: widgetCustomParams,
      txPreferences: typeof txPreferences !== 'undefined' ? txPreferences : {},
      darkMode: Boolean(typeof uiPrefs !== 'undefined' && uiPrefs?.darkMode),
      privacyMasked: Boolean(globalMask || (typeof isNetWorthHidden !== 'undefined' && isNetWorthHidden)),
      updatedAt: Date.now()
    };
  }

  async function restoreCloudConfigFromNative() {
    if (!isAndroidNative()) return false;
    const bridge = getPlugin('FinTrackWidgetBridge');
    if (!bridge || typeof bridge.getCloudConfig !== 'function') return false;
    try {
      const manualLogout = localStorage.getItem('vf_gdrive_manual_logout') === 'true';
      const explicitlyCleared = localStorage.getItem('vf_gdrive_pin_explicitly_cleared') === 'true';
      const existingPin = (localStorage.getItem('vf_gdrive_pin_persistent') || sessionStorage.getItem('vf_gdrive_pin') || '').trim();
      const existingEmail = (localStorage.getItem('vf_gdrive_owner_email') || '').trim().toLowerCase();
      if (existingPin && existingEmail) return false;

      const cfg = await bridge.getCloudConfig();
      if (!cfg) return false;
      let restored = false;
      const nativePin = String(cfg.pin || '').trim();
      const nativeEmail = String(cfg.email || '').trim().toLowerCase();

      if (!existingPin && !manualLogout && !explicitlyCleared && nativePin) {
        localStorage.setItem('vf_gdrive_pin_persistent', nativePin);
        try { sessionStorage.setItem('vf_gdrive_pin', nativePin); } catch (_) {}
        const pinEl = document.getElementById('gdrive-encryption-pin');
        if (pinEl && !pinEl.value) pinEl.value = nativePin;
        restored = true;
      }
      if (!existingEmail && !manualLogout && nativeEmail) {
        localStorage.setItem('vf_gdrive_owner_email', nativeEmail);
        restored = true;
      }
      if (restored && typeof loadGdrivePrefs === 'function') {
        loadGdrivePrefs();
      }
      return restored;
    } catch (err) {
      console.warn('Gagal memulihkan konfigurasi cloud dari native:', err);
      return false;
    }
  }

  async function syncCloudConfigNow(options = {}) {
    if (!isAndroidNative()) return false;
    const bridge = getPlugin('FinTrackWidgetBridge');
    if (!bridge) return false;
    try {
      const explicitClear = Boolean(options && options.explicitClear);
      const pin = typeof getGdrivePin === 'function'
        ? getGdrivePin()
        : (localStorage.getItem('vf_gdrive_pin_persistent') || sessionStorage.getItem('vf_gdrive_pin') || '').trim();
      const ownerEmail = typeof getGdriveOwnerEmail === 'function'
        ? getGdriveOwnerEmail()
        : (localStorage.getItem('vf_gdrive_owner_email') || '').trim().toLowerCase();

      if (explicitClear && typeof bridge.clearCloudConfig === 'function' && (!pin || localStorage.getItem('vf_gdrive_manual_logout') === 'true')) {
        await bridge.clearCloudConfig();
        return true;
      }

      if (pin && typeof bridge.syncCloudConfig === 'function') {
        const lastMod = parseInt(
          localStorage.getItem('vf_last_cloud_file_modified_at') || localStorage.getItem('vf_last_sync_timestamp') || '0',
          10
        ) || 0;
        await bridge.syncCloudConfig({ pin, lastModifiedAt: lastMod, email: ownerEmail, explicitClear: false });
        return true;
      }
    } catch (err) {
      console.warn('Gagal menyinkronkan konfigurasi cloud widget:', err);
    }
    return false;
  }

  async function syncWidgetSnapshotNow() {
    if (!isAndroidNative()) return false;
    const bridge = getPlugin('FinTrackWidgetBridge');
    if (!bridge) return false;
    try {
      const payload = buildWidgetSnapshotPayload();
      await bridge.syncSnapshot({ snapshot: JSON.stringify(payload) });
      await syncCloudConfigNow();
      return true;
    } catch (err) {
      console.warn('Gagal menyinkronkan widget snapshot:', err);
      return false;
    }
  }

  function scheduleWidgetSync(delayMs = 450) {
    if (!isAndroidNative()) return;
    if (widgetSyncTimer) clearTimeout(widgetSyncTimer);
    widgetSyncTimer = setTimeout(() => {
      widgetSyncTimer = null;
      syncWidgetSnapshotNow();
    }, delayMs);
  }

  const RECENT_WIDGET_TX_IDS_KEY = 'vf_recent_widget_tx_ids';

  function getRecentWidgetTxIds() {
    try {
      const raw = JSON.parse(localStorage.getItem(RECENT_WIDGET_TX_IDS_KEY) || '[]');
      return Array.isArray(raw) ? raw.map(id => String(id || '').trim()).filter(Boolean) : [];
    } catch (_) {
      return [];
    }
  }

  function recordRecentWidgetTxIds(ids) {
    if (!Array.isArray(ids) || ids.length === 0) return;
    try {
      const next = [...new Set([...getRecentWidgetTxIds(), ...ids.map(id => String(id || '').trim()).filter(Boolean)])];
      const capped = next.length > 100 ? next.slice(next.length - 100) : next;
      localStorage.setItem(RECENT_WIDGET_TX_IDS_KEY, JSON.stringify(capped));
    } catch (_) {}
  }

  async function drainPendingWidgetTransactions(options = {}) {
    if (!isAndroidNative()) return 0;
    const bridge = getPlugin('FinTrackWidgetBridge');
    if (!bridge) return 0;

    try {
      const res = await bridge.getPendingTransactions();
      const pending = Array.isArray(res?.transactions) ? res.transactions : [];
      if (pending.length === 0) return 0;

      if (typeof transactions === 'undefined' || !Array.isArray(transactions)) return 0;
      const existingIds = new Set(transactions.map(t => String(t.id || '')));
      const existingWidgetIds = new Set(transactions.map(t => String(t.widgetTxId || '')).filter(Boolean));
      const existingDeletedIds = new Set(
        (typeof deletedTransactions !== 'undefined' && Array.isArray(deletedTransactions))
          ? deletedTransactions.map(d => String(d?.id || '')).filter(Boolean)
          : []
      );

      const ackIds = [];
      let addedCount = 0;
      let recurringUpdatedCount = 0;

      const drainBaseMs = Date.now();
      let drainSeq = 0;

      for (const raw of pending) {
        if (!raw || !raw.id) continue;
        const txId = String(raw.id);
        const wId = String(raw.widgetTxId || txId);
        ackIds.push(txId);
        if (existingIds.has(txId) || existingWidgetIds.has(wId) || existingDeletedIds.has(txId)) continue;

        const cleanType = ['income', 'expense', 'transfer'].includes(raw.type) ? raw.type : 'expense';
        const amount = parseFloat(raw.amount) || 0;
        if (amount <= 0) continue;

        const rawCreatedAtNum = Number(raw.createdAt);
        const createdAt = (Number.isFinite(rawCreatedAtNum) && rawCreatedAtNum > 0)
          ? rawCreatedAtNum
          : (drainBaseMs + (drainSeq++));
        const rawUpdatedAtStr = typeof raw.updatedAt === 'string' ? raw.updatedAt.trim() : '';
        const updatedAt = (rawUpdatedAtStr && !Number.isNaN(Date.parse(rawUpdatedAtStr)))
          ? rawUpdatedAtStr
          : new Date(createdAt).toISOString();

        const txObj = {
          id: txId,
          widgetTxId: wId,
          type: cleanType,
          amount,
          adminFee: cleanType === 'transfer' ? (parseFloat(raw.adminFee) || 0) : 0,
          date: raw.date ? String(raw.date).slice(0, 10) : (typeof getLocalDateStr === 'function' ? getLocalDateStr() : new Date().toISOString().slice(0, 10)),
          accountId: String(raw.accountId || ''),
          toAccountId: cleanType === 'transfer' ? (raw.toAccountId ? String(raw.toAccountId) : null) : null,
          categoryId: cleanType === 'transfer' ? '' : String(raw.categoryId || ''),
          subcategory: cleanType === 'transfer' ? '' : String(raw.subcategory || ''),
          tags: Array.isArray(raw.tags) ? raw.tags : [],
          note: (typeof toSmartTitleCase === 'function'
            ? String(raw.note || '').split('\n').map(line => line.trimStart().startsWith('• ') ? line : toSmartTitleCase(line)).join('\n')
            : String(raw.note || '')),
          createdAt,
          updatedAt
        };

        transactions.unshift(txObj);
        existingIds.add(txId);
        existingWidgetIds.add(wId);
        addedCount++;

        // Integrasi Tagihan/Reminder: Majukan jadwal tagihan jika ditandai atau cocok
        if (cleanType === 'expense' && typeof recurringBills !== 'undefined' && Array.isArray(recurringBills)) {
          let matchedBill = null;
          if (raw.payingRecurringBillId) {
            matchedBill = recurringBills.find(b => String(b.id) === String(raw.payingRecurringBillId));
          }
          if (!matchedBill && txObj.categoryId) {
            const todayD = new Date();
            todayD.setHours(0, 0, 0, 0);
            const normSub = String(txObj.subcategory || '').trim().toLowerCase();
            const candidates = recurringBills.filter(r => {
              if (String(r.categoryId) !== String(txObj.categoryId)) return false;
              if (String(r.subcategory || '').trim().toLowerCase() !== normSub) return false;
              if (Math.abs((parseFloat(r.amount) || 0) - amount) >= 0.01) return false;
              const resolved = typeof resolveRecurringCycleInfo === 'function' ? resolveRecurringCycleInfo(r) : { cycleType: r.cycleType || 'monthly', dueDay: r.dueDay || 1 };
              const dueDateStr = r.customDueDate || (typeof calcDueDateStr === 'function'
                ? calcDueDateStr(r.lastPaidDate, resolved.validityDays, resolved.cycleType, resolved.dueDay, resolved.cycleInterval, resolved.dueMonth)
                : (r.dueDate || ''));
              if (!dueDateStr) return false;
              const dDate = typeof parseLocalDate === 'function' ? parseLocalDate(dueDateStr) : new Date(dueDateStr);
              const diffDays = Math.round((dDate.getTime() - todayD.getTime()) / 86400000);
              return diffDays <= 7;
            });
            if (candidates.length === 1) {
              matchedBill = candidates[0];
            }
          }

          if (matchedBill && typeof advanceRecurringBillSchedule === 'function') {
            advanceRecurringBillSchedule(matchedBill, txObj.date, amount, txObj.accountId);
            recurringUpdatedCount++;
          }
        }
      }

      if (ackIds.length > 0) {
        await bridge.ackPendingTransactions({ ids: ackIds });
      }

      if (addedCount > 0) {
        const importedIds = [];
        pending.forEach((raw) => {
          if (!raw || !raw.id) return;
          importedIds.push(String(raw.id));
          if (raw.widgetTxId) importedIds.push(String(raw.widgetTxId));
        });
        recordRecentWidgetTxIds(importedIds);
        if (typeof persistState === 'function') persistState(true);
        if (!options.skipRender && typeof renderAll === 'function') renderAll();
        if (!options.silent && typeof showAppToast === 'function') {
          const detail = recurringUpdatedCount > 0
            ? `${addedCount} transaksi widget disinkronkan & ${recurringUpdatedCount} jadwal tagihan berhasil diperbarui.`
            : 'Transaksi dari tombol + Catat widget telah disinkronkan ke riwayat FinTrack.';
          showAppToast(
            `${addedCount} Transaksi Widget Masuk`,
            detail,
            { tone: 'emerald', duration: 4500, dedupeKey: 'widget-drain' }
          );
        }
      }
      return addedCount;
    } catch (err) {
      console.warn('Gagal mengambil transaksi dari antrean widget:', err);
      return 0;
    }
  }

  // ==================== HARDWARE BACK BUTTON & LIFECYCLE ====================
  function handleNativeHardwareBack() {
    // 1. Dialog Konfirmasi / Alert Global
    const appDialogEl = document.getElementById('app-dialog-modal');
    if (appDialogEl && !appDialogEl.classList.contains('hidden')) {
      const cancelBtn = document.getElementById('app-dialog-cancel');
      const okBtn = document.getElementById('app-dialog-ok');
      if (cancelBtn && !cancelBtn.classList.contains('hidden')) cancelBtn.click();
      else if (okBtn) okBtn.click();
      return;
    }

    // 2. App Lock Overlay
    const appLockOverlayEl = document.getElementById('app-lock-overlay');
    if (appLockOverlayEl && !appLockOverlayEl.classList.contains('hidden')) {
      const resetModalEl = document.getElementById('applock-reset-modal');
      if (resetModalEl && !resetModalEl.classList.contains('hidden') && typeof closeModal === 'function') {
        closeModal('applock-reset-modal');
      }
      return;
    }

    // 3. In-app Numpad
    const numpadEl = document.getElementById('global-inapp-numpad');
    if (numpadEl && !numpadEl.classList.contains('hidden') && typeof closeInAppNumpad === 'function') {
      closeInAppNumpad(true);
      return;
    }

    // 4. Interactive Tour
    const tourEl = document.getElementById('ft-page-tour-overlay');
    if (tourEl && !tourEl.classList.contains('hidden') && typeof closePageTour === 'function') {
      closePageTour();
      return;
    }

    // 5. Highest Visible Modal
    if (typeof allModalIds !== 'undefined' && Array.isArray(allModalIds)) {
      const getZ = (el) => {
        try {
          const z = parseInt(window.getComputedStyle(el).zIndex, 10);
          if (!isNaN(z)) return z;
        } catch (_) {}
        return 50;
      };
      const openModals = allModalIds
        .map((id, idx) => {
          const el = document.getElementById(id);
          return (el && !el.classList.contains('hidden')) ? { id, idx, z: getZ(el) } : null;
        })
        .filter(Boolean)
        .sort((a, b) => (a.z - b.z) || (a.idx - b.idx));
      if (openModals.length > 0 && typeof closeModal === 'function') {
        closeModal(openModals[openModals.length - 1].id);
        return;
      }
    }

    // 6. Mobile Drawer
    const mobMenu = document.getElementById('mobile-menu');
    if (mobMenu && !mobMenu.classList.contains('hidden') && typeof closeMobileMenu === 'function') {
      closeMobileMenu();
      return;
    }

    // 7. Exit Confirmation
    const exitModalEl = document.getElementById('exit-confirm-modal');
    if (exitModalEl && !exitModalEl.classList.contains('hidden') && typeof closeExitConfirmModal === 'function') {
      closeExitConfirmModal();
      return;
    }

    // 8. Kembali ke Dashboard sebelum konfirmasi keluar
    if (typeof currentActiveTab !== 'undefined' && currentActiveTab !== 'dashboard' && typeof switchTab === 'function') {
      switchTab('dashboard', true);
      return;
    }

    if (typeof showExitConfirmModal === 'function') {
      showExitConfirmModal();
    }
  }

  // ==================== GITHUB RELEASE APK IN-PLACE UPDATE CHECKER ====================
  function getAndroidRepoSlug() {
    try {
      return (localStorage.getItem(DEFAULT_GITHUB_REPO_KEY) || '').trim();
    } catch (_) {
      return '';
    }
  }

  function isAutoApkUpdateCheckEnabled() {
    try {
      return localStorage.getItem(AUTO_CHECK_APK_KEY) !== 'false';
    } catch (_) {
      return true;
    }
  }

  function setAutoApkUpdateCheckEnabled(enabled) {
    try {
      localStorage.setItem(AUTO_CHECK_APK_KEY, enabled ? 'true' : 'false');
    } catch (_) {}
    renderAndroidNativeSettingsUI();
    return Boolean(enabled);
  }

  function parseApkSemver(verStr) {
    const m = String(verStr || '').trim().match(/(\d+)\.(\d+)(?:\.(\d+))?/);
    if (!m) return null;
    return [parseInt(m[1], 10) || 0, parseInt(m[2], 10) || 0, parseInt(m[3] || '0', 10) || 0];
  }

  function compareApkSemver(a, b) {
    if (typeof compareSemver === 'function') return compareSemver(a, b);
    const pa = parseApkSemver(a);
    const pb = parseApkSemver(b);
    if (!pa || !pb) return String(a || '').localeCompare(String(b || ''));
    for (let i = 0; i < 3; i++) {
      if (pa[i] > pb[i]) return 1;
      if (pa[i] < pb[i]) return -1;
    }
    return 0;
  }

  function isCandidateReleaseNewer(candidate, baseline) {
    if (typeof isNewerVersion === 'function') return isNewerVersion(candidate, baseline);
    const pa = parseApkSemver(candidate);
    const pb = parseApkSemver(baseline);
    if (!pa || !pb) return false;
    return compareApkSemver(candidate, baseline) > 0;
  }

  async function resolveInstalledAndroidVersion() {
    try {
      const App = getPlugin('App');
      if (App && typeof App.getInfo === 'function') {
        const info = await App.getInfo();
        const nativeVer = String(info?.version || '').trim();
        if (nativeVer && parseApkSemver(nativeVer)) {
          return nativeVer.startsWith('v') ? nativeVer : `v${nativeVer}`;
        }
      }
    } catch (_) {}
    let installedVer = typeof APP_VERSION !== 'undefined' ? String(APP_VERSION).trim() : 'v1.5.13';
    return installedVer.startsWith('v') ? installedVer : `v${installedVer}`;
  }

  function setAndroidRepoSlug(slug) {
    let clean = String(slug || '')
      .trim()
      .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
      .replace(/\.git$/i, '')
      .replace(/^\/+|\/+$/g, '');
    const parts = clean.split('/').filter(Boolean);
    if (parts.length >= 2) {
      clean = `${parts[0]}/${parts[1]}`;
    }
    try {
      if (clean) localStorage.setItem(DEFAULT_GITHUB_REPO_KEY, clean);
      else localStorage.removeItem(DEFAULT_GITHUB_REPO_KEY);
    } catch (_) {}
    renderAndroidNativeSettingsUI();
    return clean;
  }

  function pickNewestGitHubRelease(releases) {
    if (!Array.isArray(releases) || releases.length === 0) return null;
    const candidates = releases.filter(r => r && !r.draft && String(r.tag_name || '').trim());
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => {
      const tagCmp = compareApkSemver(b.tag_name, a.tag_name);
      if (tagCmp !== 0) return tagCmp;
      if (Boolean(a.prerelease) !== Boolean(b.prerelease)) return a.prerelease ? 1 : -1;
      const aHasApk = Array.isArray(a.assets) && a.assets.some(as => /\.apk$/i.test(as?.name || ''));
      const bHasApk = Array.isArray(b.assets) && b.assets.some(as => /\.apk$/i.test(as?.name || ''));
      if (aHasApk !== bHasApk) return bHasApk ? 1 : -1;
      return new Date(b.published_at || 0).getTime() - new Date(a.published_at || 0).getTime();
    });
    return candidates[0];
  }

  let apkDownloadState = {
    status: 'idle',
    isDownloading: false,
    progressPct: 0,
    downloadedBytes: 0,
    totalBytes: -1,
    speedBps: 0,
    fileName: '',
    filePath: '',
    tag: '',
    error: '',
    canInstall: true
  };

  function formatApkBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return '0 B';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  function applyApkDownloadStatus(nextState) {
    if (!nextState || typeof nextState !== 'object') return;
    apkDownloadState = {
      status: String(nextState.status || 'idle'),
      isDownloading: Boolean(nextState.isDownloading),
      progressPct: Math.max(0, Math.min(100, parseInt(nextState.progressPct, 10) || 0)),
      downloadedBytes: Number(nextState.downloadedBytes) || 0,
      totalBytes: Number(nextState.totalBytes ?? -1),
      speedBps: Number(nextState.speedBps) || 0,
      fileName: String(nextState.fileName || ''),
      filePath: String(nextState.filePath || ''),
      tag: String(nextState.tag || ''),
      error: String(nextState.error || ''),
      canInstall: nextState.canInstall !== false
    };
    renderApkDownloadUI();
  }

  function renderApkDownloadUI() {
    const actionWrap = document.getElementById('android-apk-download-wrap');
    if (!actionWrap) return;

    const release = cachedLatestApkRelease;
    if (!release || (!release.hasNewer && !apkDownloadState.isDownloading) || !release.downloadUrl) {
      actionWrap.classList.add('hidden');
      return;
    }

    actionWrap.classList.remove('hidden');

    const fileTitleEl = document.getElementById('android-apk-file-title');
    const sizeSubEl = document.getElementById('android-apk-size-subtitle');
    const badgeEl = document.getElementById('android-apk-state-badge');
    const progWrap = document.getElementById('android-apk-progress-wrap');
    const progBar = document.getElementById('android-apk-progress-bar');
    const progDetail = document.getElementById('android-apk-progress-detail');
    const progPct = document.getElementById('android-apk-progress-pct');
    const btnInApp = document.getElementById('btn-android-apk-inapp');
    const lblInApp = document.getElementById('android-apk-download-label');
    const btnCancel = document.getElementById('btn-android-apk-cancel');
    const btnPerm = document.getElementById('btn-android-apk-perm');
    const linkBrowser = document.getElementById('btn-android-apk-download');

    if (fileTitleEl) fileTitleEl.textContent = release.apkName || `FinTrack-${release.tag}.apk`;
    if (linkBrowser) {
      linkBrowser.setAttribute('href', release.downloadUrl);
      linkBrowser.setAttribute('download', release.apkName || 'FinTrack.apk');
    }

    const st = apkDownloadState.status;
    const matchesCurrentTag = !apkDownloadState.tag || apkDownloadState.tag === release.tag;
    const activeStatus = matchesCurrentTag ? st : 'idle';

    if (activeStatus === 'downloading') {
      if (badgeEl) {
        badgeEl.textContent = 'Mengunduh';
        badgeEl.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 shrink-0';
      }
      if (sizeSubEl) {
        sizeSubEl.textContent = `Versi ${release.tag} • Mengunduh paket instalasi langsung di aplikasi...`;
      }
      if (progWrap) progWrap.classList.remove('hidden');
      const pct = apkDownloadState.totalBytes > 0 ? apkDownloadState.progressPct : 0;
      if (progBar) progBar.style.width = `${apkDownloadState.totalBytes > 0 ? pct : 35}%`;
      if (progPct) progPct.textContent = apkDownloadState.totalBytes > 0 ? `${pct}%` : formatApkBytes(apkDownloadState.downloadedBytes);
      if (progDetail) {
        const downloadedTxt = formatApkBytes(apkDownloadState.downloadedBytes);
        const totalTxt = apkDownloadState.totalBytes > 0 ? ` / ${formatApkBytes(apkDownloadState.totalBytes)}` : '';
        const speedTxt = apkDownloadState.speedBps > 0 ? ` • ${formatApkBytes(apkDownloadState.speedBps)}/dtk` : '';
        progDetail.textContent = `Terunduh ${downloadedTxt}${totalTxt}${speedTxt}`;
      }
      if (btnInApp) btnInApp.disabled = true;
      if (lblInApp) lblInApp.textContent = apkDownloadState.totalBytes > 0 ? `Mengunduh (${pct}%)` : 'Mengunduh...';
      if (btnCancel) btnCancel.classList.remove('hidden');
      if (btnPerm) btnPerm.classList.add('hidden');
    } else if (activeStatus === 'ready') {
      if (badgeEl) {
        badgeEl.textContent = 'Siap Dipasang';
        badgeEl.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 shrink-0';
      }
      if (sizeSubEl) {
        sizeSubEl.textContent = `Berhasil diunduh (${formatApkBytes(apkDownloadState.downloadedBytes || release.apkSize)}).` +
          (apkDownloadState.canInstall ? ' Ketuk Pasang APK untuk memperbarui.' : ' Aktifkan izin "Pasang aplikasi tidak dikenal" bila diminta sistem.');
      }
      if (progWrap) progWrap.classList.remove('hidden');
      if (progBar) progBar.style.width = '100%';
      if (progPct) progPct.textContent = '100%';
      if (progDetail) progDetail.textContent = `Berkas siap: ${apkDownloadState.fileName || release.apkName}`;
      if (btnInApp) btnInApp.disabled = false;
      if (lblInApp) lblInApp.textContent = 'Pasang APK Sekarang';
      if (btnCancel) btnCancel.classList.add('hidden');
      if (btnPerm) btnPerm.classList.toggle('hidden', apkDownloadState.canInstall);
    } else if (activeStatus === 'error') {
      if (badgeEl) {
        badgeEl.textContent = 'Gagal Unduh';
        badgeEl.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 shrink-0';
      }
      if (sizeSubEl) {
        sizeSubEl.textContent = `Gagal mengunduh: ${apkDownloadState.error || 'Kesalahan jaringan'}`;
      }
      if (progWrap) progWrap.classList.add('hidden');
      if (btnInApp) btnInApp.disabled = false;
      if (lblInApp) lblInApp.textContent = 'Coba Unduh Lagi';
      if (btnCancel) btnCancel.classList.add('hidden');
      if (btnPerm) btnPerm.classList.add('hidden');
    } else {
      if (badgeEl) {
        badgeEl.textContent = activeStatus === 'cancelled' ? 'Dibatalkan' : 'Tersedia';
        badgeEl.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0';
      }
      if (sizeSubEl) {
        const sizeNote = release.apkSize > 0 ? ` • Ukuran ${formatApkBytes(release.apkSize)}` : '';
        sizeSubEl.textContent = `Rilis ${release.tag}${sizeNote} • Siap diunduh langsung di aplikasi`;
      }
      if (progWrap) progWrap.classList.add('hidden');
      if (progBar) progBar.style.width = '0%';
      if (btnInApp) btnInApp.disabled = false;
      if (lblInApp) lblInApp.textContent = `Unduh & Pasang ${release.tag}`;
      if (btnCancel) btnCancel.classList.add('hidden');
      if (btnPerm) btnPerm.classList.add('hidden');
    }
  }

  async function startInAppApkDownload() {
    if (!isAndroidNative()) return false;
    const release = cachedLatestApkRelease;
    if (!release || !release.downloadUrl) {
      if (typeof showAppAlert === 'function') {
        showAppAlert('Silakan klik "Cek Update APK" terlebih dahulu.');
      }
      return false;
    }

    const bridge = getPlugin('FinTrackWidgetBridge');
    const isApkDirect = /\.apk(\?|$)/i.test(release.downloadUrl);
    if (!bridge || typeof bridge.downloadApk !== 'function' || !isApkDirect) {
      const a = document.createElement('a');
      a.href = release.downloadUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return true;
    }

    try {
      const res = await bridge.downloadApk({
        url: release.downloadUrl,
        fileName: release.apkName || `FinTrack-${release.tag}.apk`,
        tag: release.tag || '',
        autoInstall: true
      });
      if (res && res.started === false && res.error) {
        applyApkDownloadStatus({ ...apkDownloadState, status: 'error', isDownloading: false, error: res.error });
        if (typeof showAppAlert === 'function') showAppAlert(res.error);
        return false;
      }
      if (res) applyApkDownloadStatus(res);
      return true;
    } catch (err) {
      const msg = err?.message || 'Gagal memulai unduhan APK.';
      applyApkDownloadStatus({ ...apkDownloadState, status: 'error', isDownloading: false, error: msg });
      if (typeof showAppAlert === 'function') showAppAlert(msg);
      return false;
    }
  }

  async function cancelInAppApkDownload() {
    const bridge = getPlugin('FinTrackWidgetBridge');
    if (bridge && typeof bridge.cancelApkDownload === 'function') {
      try { await bridge.cancelApkDownload(); } catch (_) {}
    }
  }

  async function installDownloadedApk() {
    const bridge = getPlugin('FinTrackWidgetBridge');
    if (!bridge || typeof bridge.installDownloadedApk !== 'function') return false;
    try {
      const res = await bridge.installDownloadedApk({ filePath: apkDownloadState.filePath || '' });
      if (res) {
        applyApkDownloadStatus({ ...apkDownloadState, canInstall: res.canInstall !== false });
        if (!res.launched && res.error && typeof showAppAlert === 'function') {
          showAppAlert(res.error);
        }
      }
      return Boolean(res && res.launched);
    } catch (err) {
      if (typeof showAppAlert === 'function') {
        showAppAlert(err?.message || 'Gagal membuka pemasang APK Android.');
      }
      return false;
    }
  }

  async function openApkInstallPermissionSettings() {
    const bridge = getPlugin('FinTrackWidgetBridge');
    if (!bridge || typeof bridge.openInstallPermissionSettings !== 'function') return false;
    try {
      const res = await bridge.openInstallPermissionSettings();
      return Boolean(res && res.opened);
    } catch (_) {
      return false;
    }
  }

  function handleInAppApkAction() {
    const release = cachedLatestApkRelease;
    if (apkDownloadState.status === 'ready' && release && apkDownloadState.tag === release.tag) {
      return installDownloadedApk();
    }
    return startInAppApkDownload();
  }

  async function refreshApkDownloadStatus() {
    if (!isAndroidNative()) return;
    const bridge = getPlugin('FinTrackWidgetBridge');
    if (!bridge || typeof bridge.getApkDownloadStatus !== 'function') return;
    try {
      const st = await bridge.getApkDownloadStatus();
      if (st) applyApkDownloadStatus(st);
    } catch (_) {}
  }

  async function checkAndroidApkUpdate(silent = true, options = {}) {
    if (!isAndroidNative()) return null;
    const bypassCooldown = Boolean(options && options.bypassCooldown);
    const repoInp = document.getElementById('android-github-repo-input');
    const liveVal = repoInp ? repoInp.value.trim() : '';
    let repo = liveVal ? setAndroidRepoSlug(liveVal) : getAndroidRepoSlug();
    const statusEl = document.getElementById('android-apk-update-status');

    if (!repo || !repo.includes('/')) {
      if (statusEl && !silent) {
        statusEl.textContent = 'Isi nama repositori GitHub (contoh: namauser/fintrack) untuk mengaktifkan cek pembaruan APK otomatis.';
      }
      if (!silent && typeof showAppAlert === 'function') {
        showAppAlert('Masukkan repositori GitHub Anda (format: owner/nama-repo) terlebih dahulu di kolom Pengaturan Android.');
      }
      return null;
    }

    if (!bypassCooldown && silent && Date.now() - lastApkCheckAt < 30 * 60 * 1000) {
      return cachedLatestApkRelease;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (!silent && typeof showAppAlert === 'function') showAppAlert('Perangkat sedang offline.');
      return null;
    }

    lastApkCheckAt = Date.now();
    if (statusEl) statusEl.textContent = 'Memeriksa rilis APK terbaru di GitHub...';

    try {
      let newestFromList = null;
      let latestEndpointRelease = null;
      let fallbackRelease = null;
      let usedNativeCheck = false;

      const bridge = getPlugin('FinTrackWidgetBridge');
      if (bridge && typeof bridge.checkGitHubRelease === 'function') {
        try {
          const nativeRes = await bridge.checkGitHubRelease({ repo });
          if (nativeRes) {
            usedNativeCheck = true;
            if (!nativeRes.success) {
              throw new Error(nativeRes.error || 'Gagal memeriksa rilis GitHub.');
            }
            if (nativeRes.releasesJson) {
              try {
                const listParsed = JSON.parse(nativeRes.releasesJson);
                newestFromList = pickNewestGitHubRelease(listParsed);
              } catch (_) {}
            }
            if (nativeRes.latestJson) {
              try {
                latestEndpointRelease = JSON.parse(nativeRes.latestJson);
              } catch (_) {}
            }
            if (nativeRes.fallbackReleaseJson) {
              try {
                fallbackRelease = JSON.parse(nativeRes.fallbackReleaseJson);
              } catch (_) {}
            }
          }
        } catch (nativeErr) {
          if (usedNativeCheck) throw nativeErr;
        }
      }

      if (!usedNativeCheck) {
        // Fallback WebView fetch (tanpa header Cache-Control/Pragma agar tidak ditolak CORS preflight GitHub API)
        const headers = { Accept: 'application/vnd.github+json' };
        const cacheBust = `_nocache=${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        let lastErr = null;
        let sawEmptyArray = false;

        try {
          const listRes = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=20&${cacheBust}`, { headers });
          if (listRes.ok) {
            const listJson = await listRes.json();
            if (Array.isArray(listJson) && listJson.length === 0) sawEmptyArray = true;
            newestFromList = pickNewestGitHubRelease(listJson);
          } else {
            lastErr = new Error(listRes.status === 404 ? `Repositori GitHub (${repo}) tidak ditemukan (HTTP 404).` : `HTTP ${listRes.status}`);
            if (listRes.status === 404) throw lastErr;
          }
        } catch (listErr) {
          if (String(listErr?.message || '').includes('404')) throw listErr;
          lastErr = listErr;
        }

        try {
          const latestRes = await fetch(`https://api.github.com/repos/${repo}/releases/latest?${cacheBust}`, { headers });
          if (latestRes.ok) {
            latestEndpointRelease = await latestRes.json();
          } else if (!lastErr && !(sawEmptyArray && latestRes.status === 404)) {
            lastErr = new Error(`HTTP ${latestRes.status}`);
          }
        } catch (latestErr) {
          if (!lastErr) lastErr = latestErr;
        }

        if (!newestFromList && !latestEndpointRelease) {
          if (sawEmptyArray) {
            throw new Error('Belum ada rilis yang dipublikasikan di repositori ini');
          }
          throw (lastErr || new Error('Gagal menghubungi GitHub Releases'));
        }
      }

      let data = null;
      if (newestFromList && latestEndpointRelease) {
        data = isCandidateReleaseNewer(newestFromList.tag_name, latestEndpointRelease.tag_name)
          ? newestFromList
          : latestEndpointRelease;
      } else {
        data = newestFromList || latestEndpointRelease || fallbackRelease;
      }

      if (!data) {
        throw new Error('Belum ada rilis yang dipublikasikan di repositori ini');
      }

      const canonicalMatch = String(data.html_url || '').match(/^https?:\/\/github\.com\/([^/]+\/[^/]+)\//i);
      if (canonicalMatch && canonicalMatch[1] && canonicalMatch[1].toLowerCase() === repo.toLowerCase() && canonicalMatch[1] !== repo) {
        setAndroidRepoSlug(canonicalMatch[1]);
      }

      const latestTag = String(data.tag_name || '').trim();
      const apkAsset = Array.isArray(data.assets)
        ? (data.assets.find(a => /\.apk$/i.test(a.name || '')) || null)
        : null;
      const downloadUrl = apkAsset?.browser_download_url || data.html_url || '';

      const installedVer = await resolveInstalledAndroidVersion();
      const hasNewer = Boolean(latestTag && isCandidateReleaseNewer(latestTag, installedVer));

      cachedLatestApkRelease = {
        tag: latestTag,
        hasNewer,
        downloadUrl,
        htmlUrl: data.html_url || '',
        apkName: apkAsset?.name || `FinTrack-${latestTag}.apk`,
        apkSize: Number(apkAsset?.size) || 0
      };

      await refreshApkDownloadStatus();

      if (hasNewer && downloadUrl) {
        if (statusEl) {
          statusEl.textContent = `Versi baru tersedia: ${latestTag} (Terpasang: ${installedVer})`;
        }
        renderApkDownloadUI();
        if (typeof showAppToast === 'function') {
          showAppToast(
            `Pembaruan APK Tersedia (${latestTag})`,
            `Versi baru ${cachedLatestApkRelease.apkName} siap diunduh dan dipasang langsung tanpa kehilangan data.`,
            {
              tone: 'emerald',
              duration: 9000,
              dedupeKey: `apk-upd-${latestTag}`,
              actionLabel: 'Unduh & Pasang',
              onAction: () => {
                if (typeof switchTab === 'function') switchTab('settings');
                setTimeout(() => {
                  const card = document.getElementById('setting-android-native-card');
                  if (card && typeof card.scrollIntoView === 'function') {
                    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }
                  startInAppApkDownload();
                }, 150);
              }
            }
          );
        }
      } else {
        if (statusEl) {
          statusEl.textContent = `Aplikasi sudah paling baru (${installedVer}${latestTag ? ' • Rilis GitHub: ' + latestTag : ''}).`;
        }
        renderApkDownloadUI();
        if (!silent && typeof showAppToast === 'function') {
          showAppToast('Versi Sudah Terbaru', `FinTrack ${installedVer} sudah merupakan versi terbaru.`, { tone: 'emerald', duration: 3500 });
        }
      }
      return cachedLatestApkRelease;
    } catch (err) {
      if (statusEl) {
        statusEl.textContent = `Gagal memeriksa GitHub Releases (${err.message || 'Jaringan'}).`;
      }
      if (!silent && typeof showAppAlert === 'function') {
        showAppAlert(`Tidak dapat memeriksa rilis di GitHub (${repo}): ${err.message || err}`);
      }
      return null;
    }
  }

  async function renderAndroidNativeSettingsUI() {
    const card = document.getElementById('setting-android-native-card');
    if (!card) return;

    const native = isAndroidNative();
    const profile = typeof getFinTrackRuntimeProfile === 'function'
      ? getFinTrackRuntimeProfile()
      : { label: 'Web App / Browser', shortLabel: 'Web / Browser' };
    const envBadge = document.getElementById('android-native-env-badge');
    const notifBadge = document.getElementById('android-notif-perm-badge');
    const btnNotif = document.getElementById('btn-android-notif-perm');
    const btnSyncHeader = document.getElementById('btn-android-sync-widget-header');
    const btnSyncBody = document.getElementById('btn-android-sync-widget');
    const repoInput = document.getElementById('android-github-repo-input');
    const btnCheckApk = document.getElementById('btn-android-check-update');
    const autoCheckChk = document.getElementById('android-auto-check-update-chk');
    const autoCheckLabel = document.getElementById('label-android-auto-check-update');
    const apkStatusEl = document.getElementById('android-apk-update-status');
    const btnApkInApp = document.getElementById('btn-android-apk-inapp');
    const btnApkCancel = document.getElementById('btn-android-apk-cancel');
    const btnApkPerm = document.getElementById('btn-android-apk-perm');

    if (repoInput && document.activeElement !== repoInput) {
      repoInput.value = getAndroidRepoSlug();
    }
    if (autoCheckChk) {
      autoCheckChk.checked = isAutoApkUpdateCheckEnabled();
    }

    if (envBadge) {
      envBadge.textContent = native
        ? 'Android APK Aktif'
        : `Khusus Android APK · Aktif: ${profile.shortLabel}`;
      envBadge.className = native
        ? 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 whitespace-nowrap shrink-0'
        : 'text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap shrink-0';
    }

    [btnSyncHeader, btnSyncBody, btnNotif, repoInput, btnCheckApk, autoCheckChk, btnApkInApp, btnApkCancel, btnApkPerm].forEach((el) => {
      if (el) el.disabled = !native;
    });
    if (autoCheckLabel) {
      autoCheckLabel.classList.toggle('opacity-60', !native);
      autoCheckLabel.classList.toggle('cursor-not-allowed', !native);
      autoCheckLabel.classList.toggle('cursor-pointer', native);
    }

    const verBadge = document.getElementById('android-version-label');
    const resolvedVer = await resolveInstalledAndroidVersion();
    if (verBadge && resolvedVer) verBadge.textContent = resolvedVer;
    if (native && resolvedVer) {
      const footerVer = document.getElementById('app-installed-version');
      if (footerVer) footerVer.textContent = resolvedVer;
      const clVer = document.getElementById('changelog-current-version-label');
      if (clVer) clVer.textContent = resolvedVer;
    }

    if (native) {
      const granted = await ensureNativeNotificationPermission(false);
      if (notifBadge) {
        notifBadge.textContent = granted ? 'Izin Notifikasi Aktif' : 'Izin Notifikasi Belum Aktif';
        notifBadge.className = granted
          ? 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 shrink-0'
          : 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300 shrink-0';
      }
      if (btnNotif) btnNotif.classList.toggle('hidden', granted);
      renderApkDownloadUI();
    } else {
      if (notifBadge) {
        notifBadge.textContent = 'Khusus APK Android';
        notifBadge.className = 'px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-500 border border-slate-300 shrink-0';
      }
      if (btnNotif) btnNotif.classList.add('hidden');
      if (apkStatusEl) {
        apkStatusEl.textContent = `Fitur Android Native & pembaruan APK otomatis dinonaktifkan karena Anda membuka dari ${profile.label}.`;
      }
    }
    if (typeof renderSettingsDeviceIndicator === 'function') {
      renderSettingsDeviceIndicator();
    }
  }

  async function requestAndroidNotificationPermissionUI() {
    if (!isAndroidNative()) {
      if (typeof showAppAlert === 'function') {
        showAppAlert('Notifikasi native Android hanya aktif saat aplikasi dipasang melalui APK Android.');
      }
      return false;
    }
    const granted = await ensureNativeNotificationPermission(true);
    if (granted) {
      await ensureNotificationChannels();
      await syncNativeScheduledNotifications();
      if (typeof checkDueRecurringNotifications === 'function') checkDueRecurringNotifications();
      if (typeof showAppToast === 'function') {
        showAppToast('Notifikasi Android Aktif', 'Pengingat tagihan H-1/H-0, rekonsiliasi mingguan, dan over-budget aktif secara real-time.', { tone: 'emerald', duration: 4000 });
      }
    } else if (typeof showAppAlert === 'function') {
      showAppAlert('Izin notifikasi ditolak. Aktifkan izin notifikasi FinTrack melalui Pengaturan Sistem Android.');
    }
    renderAndroidNativeSettingsUI();
    return granted;
  }

  let pendingLaunchTab = '';

  function normalizeLaunchTabName(rawTab) {
    const t = String(rawTab || '').trim().toLowerCase();
    const allowed = new Set(['dashboard', 'transactions', 'analysis', 'trends', 'budgets', 'settings']);
    return allowed.has(t) ? t : '';
  }

  function handleDeepLinkTab(tabName) {
    const cleanTab = normalizeLaunchTabName(tabName);
    if (!cleanTab) return false;
    if (typeof switchTab === 'function' && document.getElementById(`view-${cleanTab}`)) {
      pendingLaunchTab = '';
      setTimeout(() => {
        if (typeof switchTab === 'function') switchTab(cleanTab, false);
      }, 40);
      return true;
    }
    pendingLaunchTab = cleanTab;
    return false;
  }

  function applyPendingLaunchTab() {
    if (!pendingLaunchTab) return false;
    const t = pendingLaunchTab;
    pendingLaunchTab = '';
    return handleDeepLinkTab(t);
  }

  async function init() {
    try {
      document.documentElement.classList.add('ft-native-android');
      if (document.body) document.body.classList.add('ft-native-android');
    } catch (_) {}

    const bridge = getPlugin('FinTrackWidgetBridge');
    // Ambil transaksi widget lebih dulu sebelum memulihkan config/menjalankan auto-pull
    // agar tidak terjadi balapan antara impor antrean widget dan pengecekan konflik Cloud.
    const importedCount = await drainPendingWidgetTransactions({ skipRender: true, silent: true }).catch(() => 0);
    const [launchRes, restoredCloudCfg] = await Promise.all([
      bridge && typeof bridge.getLaunchTab === 'function'
        ? bridge.getLaunchTab().catch(() => null)
        : Promise.resolve(null),
      restoreCloudConfigFromNative().catch(() => false),
      syncStatusBarTheme(),
      hideSplashIfReady()
    ]);

    if (launchRes && launchRes.tab) {
      handleDeepLinkTab(launchRes.tab);
    }
    if (importedCount > 0 && typeof renderAll === 'function') {
      renderAll();
    }
    if (restoredCloudCfg) {
      if (typeof ensureDailySyncBeforeReady === 'function') {
        ensureDailySyncBeforeReady({ reason: 'native_config_restored' });
      } else if (typeof triggerInitialCloudAutoSync === 'function') {
        triggerInitialCloudAutoSync();
      }
    }

    if (!nativeListenersInitialized) {
      nativeListenersInitialized = true;

      if (bridge && typeof bridge.addListener === 'function') {
        try {
          bridge.addListener('apkDownloadProgress', (st) => {
            applyApkDownloadStatus(st);
          });
        } catch (_) {}
      }

      const App = getPlugin('App');
      if (App && typeof App.addListener === 'function') {
        App.addListener('backButton', () => {
          handleNativeHardwareBack();
        });
        App.addListener('appStateChange', async (state) => {
          if (state && state.isActive) {
            try {
              const b = getPlugin('FinTrackWidgetBridge');
              if (b && typeof b.getLaunchTab === 'function') {
                const res = await b.getLaunchTab();
                if (res && res.tab) {
                  handleDeepLinkTab(res.tab);
                }
              }
            } catch (_) {}
            await drainPendingWidgetTransactions({ skipRender: false, silent: false });
            syncWidgetSnapshotNow();
            const needsDailyGate = (typeof isCloudSyncConfiguredForDailyGate === 'function'
              && isCloudSyncConfiguredForDailyGate()
              && typeof isTodayDailySyncDone === 'function'
              && !isTodayDailySyncDone()
              && typeof ensureDailySyncBeforeReady === 'function');
            if (needsDailyGate) {
              await ensureDailySyncBeforeReady({ reason: 'capacitor_resume' });
            } else {
              if (typeof handleAppReturnCloudSync === 'function') {
                await handleAppReturnCloudSync('capacitor_resume');
              }
              if (typeof checkDueRecurringNotifications === 'function') checkDueRecurringNotifications();
              if (typeof checkWeeklyReconcileNotification === 'function') checkWeeklyReconcileNotification();
              scheduleNotificationSync(400);
            }
            refreshApkDownloadStatus();
            if (isAutoApkUpdateCheckEnabled()) {
              checkAndroidApkUpdate(true);
            }
          } else {
            if (typeof flushPendingCloudPush === 'function') flushPendingCloudPush();
            syncWidgetSnapshotNow();
            syncNativeScheduledNotifications();
          }
        });
      }

      const Network = getPlugin('Network');
      if (Network && typeof Network.addListener === 'function') {
        Network.addListener('networkStatusChange', (status) => {
          if (status && status.connected) {
            if (typeof ensureDailySyncBeforeReady === 'function'
              && typeof isDailySyncPending === 'function'
              && typeof isCloudSyncConfiguredForDailyGate === 'function'
              && isCloudSyncConfiguredForDailyGate()
              && (isDailySyncPending() || (typeof isTodayDailySyncDone === 'function' && !isTodayDailySyncDone()))) {
              ensureDailySyncBeforeReady({
                reason: 'network_reconnect',
                silentIfFallbackAlreadyShown: true
              });
            } else if (typeof triggerInitialCloudAutoSync === 'function') {
              triggerInitialCloudAutoSync();
            }
          }
        });
      }

      const LN = getPlugin('LocalNotifications');
      if (LN && typeof LN.addListener === 'function') {
        LN.addListener('localNotificationActionPerformed', (evt) => {
          const extra = evt?.notification?.extra || {};
          if (extra.action === 'bill' && extra.billId && typeof payRecurringBillQuick === 'function') {
            setTimeout(() => payRecurringBillQuick(extra.billId), 250);
          } else if (extra.action === 'reconcile' && typeof switchTab === 'function') {
            if (typeof clearWeeklyReconcileDeferred === 'function') clearWeeklyReconcileDeferred();
            setTimeout(() => switchTab('settings'), 200);
          } else if (extra.action === 'budget' && typeof switchTab === 'function') {
            setTimeout(() => switchTab('budgets'), 200);
          }
        });
      }
    }

    ensureNotificationChannels().then(() => {
      if (localStorage.getItem('vf_android_notif_prompted') !== 'true') {
        localStorage.setItem('vf_android_notif_prompted', 'true');
        return ensureNativeNotificationPermission(true);
      }
      return false;
    }).catch(() => {});

    scheduleWidgetSync(200);
    scheduleNotificationSync(800);
    refreshApkDownloadStatus();
    renderAndroidNativeSettingsUI();
    setTimeout(() => {
      if (isAutoApkUpdateCheckEnabled()) {
        checkAndroidApkUpdate(true, { bypassCooldown: true });
      }
    }, 4500);
  }

  global.NativeBridge = {
    isCapacitorNative,
    isAndroidNative,
    getPlugin,
    init,
    syncStatusBarTheme,
    hideSplashIfReady,
    nativeGoogleGetStatus,
    nativeGoogleSignIn,
    nativeGoogleGetAccessToken,
    nativeGoogleSignOut,
    ensureNativeNotificationPermission,
    sendNativeImmediateNotification,
    syncNativeScheduledNotifications,
    scheduleNotificationSync,
    saveAndShareExportFile,
    writeNativeAutoBackup,
    buildWidgetSnapshotPayload,
    restoreCloudConfigFromNative,
    syncCloudConfigNow,
    syncWidgetSnapshotNow,
    scheduleWidgetSync,
    drainPendingWidgetTransactions,
    handleDeepLinkTab,
    applyPendingLaunchTab,
    getAndroidRepoSlug,
    setAndroidRepoSlug,
    isAutoApkUpdateCheckEnabled,
    setAutoApkUpdateCheckEnabled,
    checkAndroidApkUpdate,
    startInAppApkDownload,
    cancelInAppApkDownload,
    installDownloadedApk,
    openApkInstallPermissionSettings,
    handleInAppApkAction,
    refreshApkDownloadStatus,
    renderAndroidNativeSettingsUI,
    resolveInstalledAndroidVersion,
    requestAndroidNotificationPermissionUI
  };

  if (typeof global.saveAndroidRepoSetting !== 'function') {
    global.saveAndroidRepoSetting = function () {
      const inp = document.getElementById('android-github-repo-input');
      const val = inp ? inp.value.trim() : '';
      if (val) {
        setAndroidRepoSlug(val);
      }
    };
  }
  if (typeof global.toggleAndroidAutoCheckUpdateSetting !== 'function') {
    global.toggleAndroidAutoCheckUpdateSetting = function (checked) {
      setAutoApkUpdateCheckEnabled(Boolean(checked));
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
