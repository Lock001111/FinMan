// ==================== Savings Goals, Investment Assets, Quick Templates & Balance Reconciliation ====================

let isSettingGoalsCollapsed = JSON.parse(localStorage.getItem('vf_setting_goals_collapsed') || 'false');
let isSettingInvestmentsCollapsed = JSON.parse(localStorage.getItem('vf_setting_inv_collapsed') || 'false');
let isSettingTemplatesCollapsed = JSON.parse(localStorage.getItem('vf_setting_tpl_collapsed') || 'false');

function toggleSettingGoalsCollapse() {
  isSettingGoalsCollapsed = !isSettingGoalsCollapsed;
  localStorage.setItem('vf_setting_goals_collapsed', JSON.stringify(isSettingGoalsCollapsed));
  applyGoalsCollapseUI();
}

function applyGoalsCollapseUI() {
  if (typeof syncSettingCardCollapseState === 'function') {
    syncSettingCardCollapseState('setting-goals-body', 'icon-chevron-goals-setting', 'header-goals-setting', isSettingGoalsCollapsed);
    return;
  }
  const body = document.getElementById('setting-goals-body');
  const icon = document.getElementById('icon-chevron-goals-setting');
  const header = document.getElementById('header-goals-setting') || body?.previousElementSibling;
  if (!body) return;
  body.classList.toggle('hidden', isSettingGoalsCollapsed);
  if (header) {
    header.classList.toggle('rounded-b-2xl', isSettingGoalsCollapsed);
    header.classList.toggle('border-b', !isSettingGoalsCollapsed);
  }
  if (icon) icon.setAttribute('data-lucide', isSettingGoalsCollapsed ? 'chevron-down' : 'chevron-up');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function toggleSettingInvestmentsCollapse() {
  isSettingInvestmentsCollapsed = !isSettingInvestmentsCollapsed;
  localStorage.setItem('vf_setting_inv_collapsed', JSON.stringify(isSettingInvestmentsCollapsed));
  applyInvestmentsCollapseUI();
}

function applyInvestmentsCollapseUI() {
  if (typeof syncSettingCardCollapseState === 'function') {
    syncSettingCardCollapseState('setting-inv-body', 'icon-chevron-inv-setting', 'header-inv-setting', isSettingInvestmentsCollapsed);
    return;
  }
  const body = document.getElementById('setting-inv-body');
  const icon = document.getElementById('icon-chevron-inv-setting');
  const header = document.getElementById('header-inv-setting') || body?.previousElementSibling;
  if (!body) return;
  body.classList.toggle('hidden', isSettingInvestmentsCollapsed);
  if (header) {
    header.classList.toggle('rounded-b-2xl', isSettingInvestmentsCollapsed);
    header.classList.toggle('border-b', !isSettingInvestmentsCollapsed);
  }
  if (icon) icon.setAttribute('data-lucide', isSettingInvestmentsCollapsed ? 'chevron-down' : 'chevron-up');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function toggleSettingTemplatesCollapse() {
  isSettingTemplatesCollapsed = !isSettingTemplatesCollapsed;
  localStorage.setItem('vf_setting_tpl_collapsed', JSON.stringify(isSettingTemplatesCollapsed));
  applyTemplatesCollapseUI();
}

function applyTemplatesCollapseUI() {
  if (typeof syncSettingCardCollapseState === 'function') {
    syncSettingCardCollapseState('setting-tpl-body', 'icon-chevron-tpl-setting', 'header-tpl-setting', isSettingTemplatesCollapsed);
    return;
  }
  const body = document.getElementById('setting-tpl-body');
  const icon = document.getElementById('icon-chevron-tpl-setting');
  const header = document.getElementById('header-tpl-setting') || body?.previousElementSibling;
  if (!body) return;
  body.classList.toggle('hidden', isSettingTemplatesCollapsed);
  if (header) {
    header.classList.toggle('rounded-b-2xl', isSettingTemplatesCollapsed);
    header.classList.toggle('border-b', !isSettingTemplatesCollapsed);
  }
  if (icon) icon.setAttribute('data-lucide', isSettingTemplatesCollapsed ? 'chevron-down' : 'chevron-up');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

// ==================== 1. TARGET TABUNGAN (SAVINGS GOALS / SINKING FUNDS) ====================
function computeGoalStats(g) {
  const target = Math.max(0, parseFloat(g.targetAmount) || 0);
  const current = Math.max(0, parseFloat(g.currentAmount) || 0);
  const remaining = Math.max(0, target - current);
  const pct = target > 0 ? Math.min(100, (current / target) * 100) : 0;
  const isCompleted = target > 0 && current >= target;

  let deadlineLabel = 'Tanpa Batas Waktu';
  let monthlyRecommendation = 0;
  let monthsLeft = 0;

  if (g.deadlineDate) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dl = parseLocalDate(g.deadlineDate);
    deadlineLabel = dl.toLocaleDateString('id-ID', { dateStyle: 'medium' });
    const diffDays = Math.max(1, Math.ceil((dl.getTime() - today.getTime()) / 86400000));
    monthsLeft = Math.max(1, Math.ceil(diffDays / 30));
    if (remaining > 0) {
      monthlyRecommendation = Math.ceil(remaining / monthsLeft);
    }
  }

  return { target, current, remaining, pct, isCompleted, deadlineLabel, monthlyRecommendation, monthsLeft };
}

function openSavingsGoalModal(editId = null) {
  const goal = editId ? savingsGoals.find(g => g.id === editId) : null;
  if (editId && !goal) return;

  const accSel = document.getElementById('goal-linked-account');
  if (accSel) {
    const availAccs = typeof getActiveAccounts === 'function'
      ? getActiveAccounts(goal?.linkedAccountId)
      : accounts.filter(a => !a.isArchived || a.id === goal?.linkedAccountId);
    accSel.innerHTML = `<option value="">-- Tanpa Rekening Tertaut --</option>` +
      availAccs.map(a => `<option value="${a.id}">${escapeHtml(a.name)} (${escapeHtml(a.type)})${a.isArchived ? ' [Diarsipkan]' : ''}</option>`).join('');
  }

  if (goal) {
    setText('goal-modal-title', 'Ubah Target Tabungan');
    setVal('goal-id', goal.id);
    setVal('goal-name', goal.name);
    setVal('goal-target-amount', formatNumberWithDots(goal.targetAmount));
    setVal('goal-current-amount', formatNumberWithDots(goal.currentAmount));
    setVal('goal-deadline-date', goal.deadlineDate || '');
    setVal('goal-linked-account', goal.linkedAccountId || '');
    setVal('goal-notes', goal.notes || '');
  } else {
    setText('goal-modal-title', 'Tambah Target Tabungan');
    setVal('goal-id', '');
    setVal('goal-name', '');
    setVal('goal-target-amount', '');
    setVal('goal-current-amount', '0');
    setVal('goal-deadline-date', '');
    setVal('goal-linked-account', '');
    setVal('goal-notes', '');
  }
  openModal('savings-goal-modal');
  if (typeof setupMoneyInputsForNumpad === 'function') setupMoneyInputsForNumpad();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function openSavingsGoalPreset(presetKey) {
  const today = new Date();
  const futureDate = (monthsAhead) => {
    const base = new Date(today.getFullYear(), today.getMonth() + monthsAhead, 1);
    const maxDay = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
    const d = new Date(base.getFullYear(), base.getMonth(), Math.min(today.getDate(), maxDay));
    return getLocalDateStr(d);
  };
  const presets = {
    dana_darurat: {
      name: 'Dana Darurat 6 Bulan',
      target: 15000000,
      current: 0,
      deadline: futureDate(12),
      notes: 'Cadangan biaya hidup keluarga untuk kondisi mendadak'
    },
    liburan: {
      name: 'Dana Liburan Keluarga',
      target: 5000000,
      current: 0,
      deadline: futureDate(6),
      notes: 'Transportasi, akomodasi, dan konsumsi liburan'
    },
    gadget: {
      name: 'Upgrade Laptop / HP Kerja',
      target: 8000000,
      current: 0,
      deadline: futureDate(8),
      notes: 'Tabungan terencana untuk perangkat produktivitas'
    }
  };
  const p = presets[presetKey] || presets.dana_darurat;
  openSavingsGoalModal(null);
  setVal('goal-name', p.name);
  setVal('goal-target-amount', formatNumberWithDots(p.target));
  setVal('goal-current-amount', formatNumberWithDots(p.current));
  setVal('goal-deadline-date', p.deadline);
  setVal('goal-notes', p.notes);
}

function saveSavingsGoal(e) {
  e.preventDefault();
  const id = document.getElementById('goal-id')?.value || '';
  const nameRaw = (document.getElementById('goal-name')?.value || '').trim();
  const targetAmount = parseDotsNumber(document.getElementById('goal-target-amount')?.value);
  const currentAmount = parseDotsNumber(document.getElementById('goal-current-amount')?.value);
  const deadlineDate = (document.getElementById('goal-deadline-date')?.value || '').slice(0, 10);
  const linkedAccountId = document.getElementById('goal-linked-account')?.value || '';
  const notes = (document.getElementById('goal-notes')?.value || '').trim();

  if (!nameRaw || targetAmount <= 0) {
    showAppAlert('Harap isi nama target dan nominal target yang lebih dari 0.');
    return;
  }

  const name = id ? nameRaw : toSmartTitleCase(nameRaw);
  const payload = {
    id: id || (typeof generateUniqueTxId === 'function' ? generateUniqueTxId('goal') : ('goal-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6))),
    name,
    targetAmount,
    currentAmount: Math.max(0, currentAmount),
    deadlineDate,
    linkedAccountId,
    notes,
    createdAt: id ? (savingsGoals.find(g => g.id === id)?.createdAt || new Date().toISOString()) : new Date().toISOString()
  };

  if (id) {
    const idx = savingsGoals.findIndex(g => g.id === id);
    if (idx !== -1) savingsGoals[idx] = payload;
  } else {
    savingsGoals.unshift(payload);
  }

  persistState(true);
  closeModal('savings-goal-modal');
  renderAll();
}

async function deleteSavingsGoal(id) {
  const goal = savingsGoals.find(g => g.id === id);
  if (!goal) return;
  if (await showAppConfirm(`Hapus target tabungan "${goal.name}"?`, 'Hapus Target Tabungan')) {
    savingsGoals = savingsGoals.filter(g => g.id !== id);
    persistState(true);
    renderAll();
  }
}

function openGoalActionModal(goalId, actionType = 'deposit') {
  const goal = savingsGoals.find(g => g.id === goalId);
  if (!goal) return;

  const isDeposit = actionType === 'deposit';
  setVal('goal-action-id', goal.id);
  setVal('goal-action-type', actionType);
  setText('goal-action-title', isDeposit ? `Setor Dana: ${goal.name}` : `Tarik Dana: ${goal.name}`);
  setText('goal-action-subtitle', `Saldo terkumpul saat ini: ${formatCurrency(goal.currentAmount)} / Target: ${formatCurrency(goal.targetAmount)}`);
  setVal('goal-action-amount', '');

  const accSel = document.getElementById('goal-action-account');
  if (accSel) {
    const availAccs = typeof getActiveAccounts === 'function'
      ? getActiveAccounts(goal.linkedAccountId)
      : accounts.filter(a => !a.isArchived || a.id === goal.linkedAccountId);
    const listToUse = availAccs.length > 0 ? availAccs : accounts;
    accSel.innerHTML = listToUse.map(a => `<option value="${a.id}">${escapeHtml(a.name)} (${escapeHtml(a.type)})${a.isArchived ? ' [Diarsipkan]' : ''}</option>`).join('');
    if (goal.linkedAccountId && listToUse.some(a => a.id === goal.linkedAccountId)) {
      accSel.value = goal.linkedAccountId;
    } else if (txPreferences?.defaultAccountId && listToUse.some(a => a.id === txPreferences.defaultAccountId)) {
      accSel.value = txPreferences.defaultAccountId;
    }
    if (typeof syncSearchableSelectDisplay === 'function') syncSearchableSelectDisplay('goal-action-account');
  }

  const syncChk = document.getElementById('goal-action-sync-tx');
  const syncWrap = document.getElementById('goal-action-account-wrap');
  if (syncChk) {
    syncChk.checked = false;
    syncChk.onchange = () => {
      if (syncWrap) syncWrap.classList.toggle('hidden', !syncChk.checked);
    };
  }
  if (syncWrap) syncWrap.classList.add('hidden');
  setText('goal-action-sync-label', isDeposit
    ? 'Catat juga sebagai transaksi pengeluaran (alokasi tabungan) dari rekening'
    : 'Catat juga sebagai pemasukan pencairan dana ke rekening');

  const btn = document.getElementById('btn-goal-action-submit');
  if (btn) {
    btn.textContent = isDeposit ? 'Setor Sekarang' : 'Tarik Dana';
    btn.className = isDeposit
      ? 'px-4 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-sm transition'
      : 'px-4 py-2 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-xl shadow-sm transition';
  }

  openModal('goal-action-modal');
  if (typeof setupMoneyInputsForNumpad === 'function') setupMoneyInputsForNumpad();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function ensureCategoryForSystemAction(name, type, expenseClass = 'periodic', subcatName = '') {
  let cat = categories.find(c => c.type === type && c.name.toLowerCase() === name.toLowerCase());
  if (!cat) {
    cat = {
      id: 'cat-' + Date.now() + Math.floor(Math.random() * 100),
      name,
      type,
      expenseClass,
      subcategories: subcatName ? [subcatName] : []
    };
    categories.push(cat);
  } else if (subcatName && !cat.subcategories.some(s => s.toLowerCase() === subcatName.toLowerCase())) {
    cat.subcategories.push(subcatName);
    cat.subcategories.sort((a, b) => a.localeCompare(b, 'id'));
  }
  return cat;
}

function saveGoalAction(e) {
  e.preventDefault();
  const id = document.getElementById('goal-action-id')?.value;
  const actionType = document.getElementById('goal-action-type')?.value || 'deposit';
  const amount = parseDotsNumber(document.getElementById('goal-action-amount')?.value);
  const syncTx = document.getElementById('goal-action-sync-tx')?.checked || false;
  const accId = document.getElementById('goal-action-account')?.value || (accounts[0]?.id || '');

  const goal = savingsGoals.find(g => g.id === id);
  if (!goal) return;
  if (amount <= 0) {
    showAppAlert('Nominal harus lebih dari 0.');
    return;
  }

  if (actionType === 'deposit') {
    goal.currentAmount = (parseFloat(goal.currentAmount) || 0) + amount;
  } else {
    if (amount > (parseFloat(goal.currentAmount) || 0)) {
      showAppAlert('Nominal penarikan melebihi saldo yang sudah terkumpul di target ini.');
      return;
    }
    goal.currentAmount = Math.max(0, (parseFloat(goal.currentAmount) || 0) - amount);
  }

  let budgetImpact = null;
  if (syncTx && accId) {
    const txType = actionType === 'deposit' ? 'expense' : 'income';
    const cat = ensureCategoryForSystemAction(
      actionType === 'deposit' ? 'Alokasi Tabungan' : 'Pencairan Tabungan',
      txType,
      'periodic',
      goal.name
    );
    const nowTs = Date.now();
    const newTx = {
      id: typeof generateUniqueTxId === 'function' ? generateUniqueTxId() : ('tx-' + nowTs + '-' + Math.random().toString(36).slice(2, 6)),
      type: txType,
      amount,
      adminFee: 0,
      date: getLocalDateStr(),
      accountId: accId,
      toAccountId: null,
      categoryId: cat.id,
      subcategory: goal.name,
      tags: ['TargetTabungan'],
      note: `${actionType === 'deposit' ? 'Setor ke' : 'Tarik dari'} target: ${goal.name}`,
      createdAt: nowTs,
      updatedAt: new Date(nowTs).toISOString()
    };
    if (typeof evaluateTransactionBudgetImpact === 'function') {
      budgetImpact = evaluateTransactionBudgetImpact(newTx, null);
    }
    transactions.unshift(newTx);
  }

  persistState(true);
  closeModal('goal-action-modal');
  renderAll();
  if (budgetImpact && typeof dispatchBudgetNotifications === 'function') {
    dispatchBudgetNotifications(budgetImpact);
  }
  showAppToast(
    actionType === 'deposit' ? 'Setoran Target Berhasil' : 'Penarikan Target Berhasil',
    `${goal.name}: saldo target sekarang ${formatCurrency(goal.currentAmount)}.`,
    { tone: 'emerald', duration: 5000 }
  );
}

function renderSavingsGoalsWidgets() {
  const headerBadge = document.getElementById('badge-goals-count-header');
  if (headerBadge) headerBadge.textContent = `${savingsGoals.length} Target`;

  const totalTarget = savingsGoals.reduce((s, g) => s + (parseFloat(g.targetAmount) || 0), 0);
  const totalSaved = savingsGoals.reduce((s, g) => s + (parseFloat(g.currentAmount) || 0), 0);
  const overallPct = totalTarget > 0 ? Math.min(100, (totalSaved / totalTarget) * 100) : 0;

  const fmtNw = (v) => typeof formatMoneyDisplay === 'function'
    ? formatMoneyDisplay(v, isNetWorthHidden)
    : (isNetWorthHidden ? 'Rp ••••••' : formatCurrency(v));

  const dashBadge = document.getElementById('dash-goals-summary-badge');
  if (dashBadge) {
    dashBadge.textContent = savingsGoals.length > 0
      ? `${overallPct.toFixed(0)}% Tercapai (${fmtNw(totalSaved)})`
      : 'Belum Ada Target';
  }

  const dashList = document.getElementById('dashboard-goals-list');
  if (dashList) {
    if (savingsGoals.length === 0) {
      dashList.innerHTML = `
        <div class="p-4 text-center text-xs space-y-2.5 border border-dashed border-slate-200 rounded-xl bg-slate-50/70">
          <div class="space-y-1">
            <p class="font-bold text-slate-800">Belum ada target tabungan terdaftar</p>
            <p class="text-[11px] text-slate-500 max-w-sm mx-auto">Contoh: <strong>Dana Darurat 6 Bulan</strong> • Target <code>Rp 15.000.000</code> (12 bln) &rarr; saran nabung otomatis <code>Rp 1.250.000/bln</code>.</p>
          </div>
          <div class="flex flex-wrap items-center justify-center gap-1.5">
            <button type="button" onclick="openSavingsGoalPreset('dana_darurat')" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] inline-flex items-center gap-1 transition shadow-2xs">
              <i data-lucide="sparkles" class="w-3 h-3"></i> Pakai Contoh: Dana Darurat
            </button>
            <button type="button" onclick="openSavingsGoalModal()" class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-semibold text-[11px] inline-flex items-center gap-1 transition">
              <i data-lucide="plus" class="w-3 h-3 text-emerald-600"></i> Buat Manual
            </button>
          </div>
        </div>
      `;
    } else {
      dashList.innerHTML = savingsGoals.slice(0, 4).map(g => {
        const st = computeGoalStats(g);
        const barColor = st.isCompleted ? 'bg-emerald-500' : 'bg-blue-600';
        return `
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="text-xs sm:text-sm font-bold text-slate-800 truncate flex items-center gap-1.5">
                  <span>${escapeHtml(g.name)}</span>
                  ${st.isCompleted ? '<span class="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-emerald-100 text-emerald-800">Tercapai</span>' : ''}
                </div>
                <div class="text-[10px] text-slate-500">${escapeHtml(st.deadlineLabel)}${st.monthlyRecommendation > 0 ? ` • Rekomendasi ${fmtNw(st.monthlyRecommendation)}/bln` : ''}</div>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <button type="button" onclick="openGoalActionModal('${g.id}', 'deposit')" data-tooltip="Setor ke target" class="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold transition">+ Setor</button>
              </div>
            </div>
            <div class="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
              <div class="${barColor} h-full transition-all duration-300" style="width: ${st.pct.toFixed(1)}%"></div>
            </div>
            <div class="flex items-center justify-between text-[11px]">
              <span class="font-bold text-slate-700">${fmtNw(st.current)} <span class="font-normal text-slate-400">/ ${fmtNw(st.target)}</span></span>
              <span class="font-extrabold ${st.isCompleted ? 'text-emerald-700' : 'text-blue-700'}">${st.pct.toFixed(1)}%</span>
            </div>
          </div>
        `;
      }).join('') + (savingsGoals.length > 4 ? `<div class="text-[11px] text-center text-slate-400 pt-1">+ ${savingsGoals.length - 4} target lainnya di Pengaturan</div>` : '');
    }
  }

  const settingsList = document.getElementById('settings-goals-list');
  if (settingsList) {
    if (savingsGoals.length === 0) {
      settingsList.innerHTML = `
        <div class="col-span-full p-5 sm:p-6 text-center space-y-3 border border-dashed border-slate-200 rounded-xl bg-slate-50/70">
          <div class="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mx-auto">
            <i data-lucide="target" class="w-5 h-5"></i>
          </div>
          <div class="space-y-1">
            <p class="text-xs sm:text-sm font-bold text-slate-800">Mulai Target Tabungan Pertama Anda</p>
            <p class="text-xs text-slate-500 max-w-md mx-auto">Pisahkan tujuan dana darurat, liburan, atau pembelian besar. FinTrack otomatis menghitung saran setoran bulanan hingga tenggat waktu.</p>
          </div>
          <div class="max-w-md mx-auto p-3 rounded-xl bg-white border border-slate-200 text-left text-[11px] text-slate-600 space-y-1 shadow-2xs">
            <span class="text-[10px] font-bold uppercase tracking-wider text-emerald-600 block">Contoh Pengisian</span>
            <div>• Nama Target: <strong>Dana Darurat 6 Bulan</strong> • Target: <code>Rp 15.000.000</code></div>
            <div>• Tenggat: <strong>12 Bulan dari sekarang</strong> &rarr; Progres terpantau langsung di Dashboard.</div>
          </div>
          <div class="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button type="button" onclick="openSavingsGoalPreset('dana_darurat')" class="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition">
              <i data-lucide="sparkles" class="w-3.5 h-3.5"></i> Contoh: Dana Darurat
            </button>
            <button type="button" onclick="openSavingsGoalPreset('liburan')" class="h-8 px-3 rounded-lg bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold inline-flex items-center gap-1 transition">
              + Dana Liburan
            </button>
            <button type="button" onclick="openSavingsGoalModal()" class="h-8 px-3 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-semibold inline-flex items-center gap-1 transition">
              + Buat Sendiri
            </button>
          </div>
        </div>
      `;
    } else {
      settingsList.innerHTML = savingsGoals.map(g => {
        const st = computeGoalStats(g);
        const linkedAcc = g.linkedAccountId ? accounts.find(a => a.id === g.linkedAccountId)?.name : '';
        return `
          <div class="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-between space-y-3">
            <div class="space-y-2">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <h4 class="font-bold text-slate-900 text-sm truncate">${escapeHtml(g.name)}</h4>
                  <span class="text-[11px] text-slate-500 block">Deadline: <strong>${escapeHtml(st.deadlineLabel)}</strong></span>
                </div>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${st.isCompleted ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-blue-50 text-blue-700 border border-blue-200'}">
                  ${st.pct.toFixed(1)}%
                </span>
              </div>
              <div class="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                <div class="${st.isCompleted ? 'bg-emerald-500' : 'bg-blue-600'} h-full transition-all duration-300" style="width: ${st.pct.toFixed(1)}%"></div>
              </div>
              <div class="text-xs flex justify-between">
                <span class="text-slate-600">Terkumpul: <strong class="text-slate-900">${fmtNw(st.current)}</strong></span>
                <span class="text-slate-500">Target: <strong>${fmtNw(st.target)}</strong></span>
              </div>
              ${st.remaining > 0 ? `
                <div class="text-[11px] text-slate-500 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200/70">
                  Kurang: <strong class="text-rose-600">${fmtNw(st.remaining)}</strong>
                  ${st.monthlyRecommendation > 0 ? `<span class="block text-[10px] text-emerald-700 font-semibold mt-0.5">Saran nabung: ${fmtNw(st.monthlyRecommendation)}/bulan (${st.monthsLeft} bln)</span>` : ''}
                </div>
              ` : `<div class="text-[11px] text-emerald-700 font-bold bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200">Target telah tercapai penuh!</div>`}
              ${linkedAcc ? `<div class="text-[10px] text-slate-400">Rekening tertaut: <strong class="text-slate-600">${escapeHtml(linkedAcc)}</strong></div>` : ''}
            </div>
            <div class="flex items-center justify-between gap-1.5 pt-2.5 border-t border-slate-200/70">
              <div class="flex items-center gap-1.5">
                <button type="button" onclick="openGoalActionModal('${g.id}', 'deposit')" class="h-8 px-2.5 inline-flex items-center justify-center rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-semibold transition whitespace-nowrap shadow-2xs">+ Setor</button>
                <button type="button" onclick="openGoalActionModal('${g.id}', 'withdraw')" class="h-8 px-2.5 inline-flex items-center justify-center rounded-lg bg-white hover:bg-amber-50 text-slate-700 hover:text-amber-700 border border-slate-200 hover:border-amber-200 text-[11px] font-semibold transition whitespace-nowrap">- Tarik</button>
              </div>
              <div class="flex items-center gap-1.5">
                <button type="button" onclick="openSavingsGoalModal('${g.id}')" data-tooltip="Ubah target" aria-label="Ubah target" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 transition shrink-0">
                  <i data-lucide="edit-3" class="w-4 h-4"></i>
                </button>
                <button type="button" onclick="deleteSavingsGoal('${g.id}')" data-tooltip="Hapus target" aria-label="Hapus target" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition shrink-0">
                  <i data-lucide="trash-2" class="w-4 h-4"></i>
                </button>
              </div>
            </div>
          </div>
        `;
      }).join('');
    }
  }
  applyGoalsCollapseUI();
}

// ==================== 2. ASET INVESTASI & NON-LIKUID ====================
function openInvestmentModal(editId = null) {
  const inv = editId ? investmentAssets.find(a => a.id === editId) : null;
  if (editId && !inv) return;

  const accSel = document.getElementById('inv-linked-account');
  if (accSel) {
    const availAccs = typeof getActiveAccounts === 'function'
      ? getActiveAccounts(inv?.linkedAccountId)
      : accounts.filter(a => !a.isArchived || a.id === inv?.linkedAccountId);
    accSel.innerHTML = `<option value="">-- Tidak Tertaut Rekening --</option>` +
      availAccs.map(a => `<option value="${a.id}">${escapeHtml(a.name)}${a.isArchived ? ' [Diarsipkan]' : ''}</option>`).join('');
  }

  if (inv) {
    setText('inv-modal-title', 'Ubah / Perbarui Nilai Aset');
    setVal('inv-id', inv.id);
    setVal('inv-name', inv.name);
    setVal('inv-type', inv.assetType || 'Emas');
    setVal('inv-units', inv.units || '');
    setVal('inv-initial-value', formatNumberWithDots(inv.initialValue));
    setVal('inv-current-value', formatNumberWithDots(inv.currentValue));
    setVal('inv-linked-account', inv.linkedAccountId || '');
    setVal('inv-notes', inv.notes || '');
    setVal('inv-record-date', getLocalDateStr());
    setVal('inv-history-note', '');
  } else {
    setText('inv-modal-title', 'Tambah Aset Investasi / Non-Likuid');
    setVal('inv-id', '');
    setVal('inv-name', '');
    setVal('inv-type', 'Emas');
    setVal('inv-units', '');
    setVal('inv-initial-value', '');
    setVal('inv-current-value', '');
    setVal('inv-linked-account', '');
    setVal('inv-notes', '');
    setVal('inv-record-date', getLocalDateStr());
    setVal('inv-history-note', '');
  }

  openModal('investment-asset-modal');
  if (typeof setupMoneyInputsForNumpad === 'function') setupMoneyInputsForNumpad();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function openInvestmentPreset(presetKey) {
  const presets = {
    emas: {
      name: 'Logam Mulia Antam',
      assetType: 'Emas',
      units: '5 Gram',
      initialValue: 6500000,
      currentValue: 7100000,
      notes: 'Simpanan emas batangan jangka panjang',
      histNote: 'Pencatatan awal aset emas'
    },
    reksadana: {
      name: 'Reksa Dana Pasar Uang',
      assetType: 'Reksa Dana',
      units: '3.200 Unit',
      initialValue: 5000000,
      currentValue: 5250000,
      notes: 'Portofolio likuid berbunga stabil',
      histNote: 'Pencatatan awal reksa dana'
    },
    deposito: {
      name: 'Deposito Berjangka 6 Bulan',
      assetType: 'Deposito',
      units: '1 Bilyet',
      initialValue: 10000000,
      currentValue: 10200000,
      notes: 'Deposito jatuh tempo berkala',
      histNote: 'Pencatatan awal deposito'
    }
  };
  const p = presets[presetKey] || presets.emas;
  openInvestmentModal(null);
  setVal('inv-name', p.name);
  setVal('inv-type', p.assetType);
  setVal('inv-units', p.units);
  setVal('inv-initial-value', formatNumberWithDots(p.initialValue));
  setVal('inv-current-value', formatNumberWithDots(p.currentValue));
  setVal('inv-notes', p.notes);
  setVal('inv-history-note', p.histNote);
}

function saveInvestmentAsset(e) {
  e.preventDefault();
  const id = document.getElementById('inv-id')?.value || '';
  const nameRaw = (document.getElementById('inv-name')?.value || '').trim();
  const assetType = document.getElementById('inv-type')?.value || 'Emas';
  const units = (document.getElementById('inv-units')?.value || '').trim();
  const initialValue = parseDotsNumber(document.getElementById('inv-initial-value')?.value);
  let currentValue = parseDotsNumber(document.getElementById('inv-current-value')?.value);
  if (currentValue <= 0 && initialValue > 0 && !document.getElementById('inv-current-value')?.value.trim()) {
    currentValue = initialValue;
  }
  const linkedAccountId = document.getElementById('inv-linked-account')?.value || '';
  const notes = (document.getElementById('inv-notes')?.value || '').trim();
  const rawRecDate = (document.getElementById('inv-record-date')?.value || '').trim();
  const recordDate = /^\d{4}-\d{2}-\d{2}$/.test(rawRecDate) ? rawRecDate : getLocalDateStr();
  const histNote = (document.getElementById('inv-history-note')?.value || '').trim();

  if (!nameRaw) {
    showAppAlert('Harap isi nama aset investasi.');
    return;
  }

  const safeInit = Math.max(0, initialValue);
  const safeCur = Math.max(0, currentValue);
  const prevAsset = id ? investmentAssets.find(a => a.id === id) : null;
  let history = (prevAsset && Array.isArray(prevAsset.history))
    ? prevAsset.history.map(h => ({ ...h }))
    : [];

  if (prevAsset) {
    const existingIdx = history.findIndex(h => h.date === recordDate);
    const valChanged = Math.abs(safeCur - (parseFloat(prevAsset.currentValue) || 0)) >= 1;
    const initChanged = Math.abs(safeInit - (parseFloat(prevAsset.initialValue) || 0)) >= 1;
    if (existingIdx !== -1) {
      if (valChanged || initChanged || histNote) {
        history[existingIdx] = {
          id: history[existingIdx].id || (typeof generateUniqueTxId === 'function' ? generateUniqueTxId('invh') : ('invh-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6))),
          date: recordDate,
          value: safeCur,
          initialValue: safeInit,
          note: histNote || history[existingIdx].note || 'Pembaruan nilai'
        };
      }
    } else {
      history.push({
        id: typeof generateUniqueTxId === 'function' ? generateUniqueTxId('invh') : ('invh-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
        date: recordDate,
        value: safeCur,
        initialValue: safeInit,
        note: histNote || (valChanged ? 'Pembaruan nilai aset' : 'Pencatatan berkala')
      });
    }
  } else {
    history = [{
      id: typeof generateUniqueTxId === 'function' ? generateUniqueTxId('invh') : ('invh-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
      date: recordDate,
      value: safeCur,
      initialValue: safeInit,
      note: histNote || 'Pencatatan awal aset'
    }];
  }
  history.sort((a, b) => a.date.localeCompare(b.date));

  const item = {
    id: id || (typeof generateUniqueTxId === 'function' ? generateUniqueTxId('inv') : ('inv-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6))),
    name: id ? nameRaw : toSmartTitleCase(nameRaw),
    assetType,
    initialValue: safeInit,
    currentValue: safeCur,
    units,
    linkedAccountId,
    notes,
    updatedAt: new Date().toISOString(),
    history
  };

  if (id) {
    const idx = investmentAssets.findIndex(a => a.id === id);
    if (idx !== -1) investmentAssets[idx] = item;
  } else {
    investmentAssets.unshift(item);
  }

  persistState(true);
  closeModal('investment-asset-modal');
  renderAll();
}

async function deleteInvestmentAsset(id) {
  const inv = investmentAssets.find(a => a.id === id);
  if (!inv) return;
  if (await showAppConfirm(`Hapus aset investasi "${inv.name}"?`, 'Hapus Aset Investasi')) {
    investmentAssets = investmentAssets.filter(a => a.id !== id);
    persistState(true);
    renderAll();
  }
}

function renderInvestmentAssetsWidgets() {
  const headerBadge = document.getElementById('badge-inv-count-header');
  if (headerBadge) headerBadge.textContent = `${investmentAssets.length} Aset`;

  const totalCost = investmentAssets.reduce((s, a) => s + (parseFloat(a.initialValue) || 0), 0);
  const totalCur = investmentAssets.reduce((s, a) => s + (parseFloat(a.currentValue) || 0), 0);
  const totalGain = totalCur - totalCost;
  const gainPct = totalCost > 0 ? ((totalGain / totalCost) * 100) : 0;

  const isMasked = typeof isMaskActive === 'function' ? isMaskActive(isNetWorthHidden) : isNetWorthHidden;
  setText('inv-portfolio-total', isMasked ? 'Rp ••••••' : formatCurrency(totalCur));
  const gainEl = document.getElementById('inv-portfolio-gain');
  if (gainEl) {
    const sign = totalGain >= 0 ? '+' : '';
    gainEl.textContent = isMasked
      ? 'Rp ••••••'
      : `${sign}${formatCurrency(totalGain)} (${sign}${gainPct.toFixed(1)}%)`;
    gainEl.className = `font-extrabold ${totalGain >= 0 ? 'text-emerald-700' : 'text-rose-600'}`;
  }

  const dashBadge = document.getElementById('dash-inv-summary-badge');
  if (dashBadge) {
    dashBadge.textContent = isMasked ? 'Rp ••••••' : formatCurrency(totalCur);
  }

  const dashList = document.getElementById('dashboard-investments-list');
  if (dashList) {
    if (investmentAssets.length === 0) {
      dashList.innerHTML = `
        <div class="p-4 text-center text-xs space-y-2.5 border border-dashed border-slate-200 rounded-xl bg-slate-50/70">
          <div class="space-y-1">
            <p class="font-bold text-slate-800">Belum ada aset investasi tercatat</p>
            <p class="text-[11px] text-slate-500 max-w-sm mx-auto">Contoh: <strong>Logam Mulia Antam (5 Gram)</strong> • Modal <code>Rp 6.500.000</code> &rarr; Nilai Kini <code>Rp 7.100.000</code> (+9,2%).</p>
          </div>
          <div class="flex flex-wrap items-center justify-center gap-1.5">
            <button type="button" onclick="openInvestmentPreset('emas')" class="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] inline-flex items-center gap-1 transition shadow-2xs">
              <i data-lucide="sparkles" class="w-3 h-3"></i> Pakai Contoh: Emas
            </button>
            <button type="button" onclick="openInvestmentModal()" class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-semibold text-[11px] inline-flex items-center gap-1 transition">
              <i data-lucide="plus" class="w-3 h-3 text-indigo-600"></i> Tambah Aset
            </button>
          </div>
        </div>
      `;
    } else {
      dashList.innerHTML = investmentAssets.slice(0, 4).map(a => {
        const gain = (parseFloat(a.currentValue) || 0) - (parseFloat(a.initialValue) || 0);
        const pct = a.initialValue > 0 ? (gain / a.initialValue) * 100 : 0;
        const sign = gain >= 0 ? '+' : '';
        return `
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[9px] font-bold uppercase shrink-0">${escapeHtml(a.assetType)}</span>
                <span class="text-xs sm:text-sm font-bold text-slate-800 truncate">${escapeHtml(a.name)}</span>
              </div>
              <div class="text-[10px] text-slate-500 mt-0.5">
                ${a.units ? `${escapeHtml(a.units)} • ` : ''}Imbal Hasil: <strong class="${gain >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${isMasked ? '•••' : `${sign}${pct.toFixed(1)}%`}</strong>
              </div>
            </div>
            <div class="text-right shrink-0">
              <div class="text-xs sm:text-sm font-extrabold text-slate-900 tabular-nums">${isMasked ? 'Rp ••••••' : formatCurrency(a.currentValue)}</div>
              <div class="flex items-center justify-end gap-2 mt-0.5">
                <button type="button" onclick="openInvestmentHistoryModal('${a.id}')" class="text-[10px] font-semibold text-slate-500 hover:text-indigo-600 hover:underline">Riwayat (${Array.isArray(a.history) ? a.history.length : 1})</button>
                <button type="button" onclick="openInvestmentModal('${a.id}')" class="text-[10px] font-semibold text-indigo-600 hover:underline">Perbarui</button>
              </div>
            </div>
          </div>
        `;
      }).join('') + (investmentAssets.length > 4 ? `<div class="text-[11px] text-center text-slate-400 pt-1">+ ${investmentAssets.length - 4} aset lainnya di Pengaturan</div>` : '');
    }
  }

  const settingsList = document.getElementById('settings-investments-list');
  if (settingsList) {
    if (investmentAssets.length === 0) {
      settingsList.innerHTML = `
        <div class="col-span-full p-5 sm:p-6 text-center space-y-3 border border-dashed border-slate-200 rounded-xl bg-slate-50/70">
          <div class="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-200 flex items-center justify-center mx-auto">
            <i data-lucide="trending-up" class="w-5 h-5"></i>
          </div>
          <div class="space-y-1">
            <p class="text-xs sm:text-sm font-bold text-slate-800">Belum ada portofolio investasi atau aset non-likuid</p>
            <p class="text-xs text-slate-500 max-w-md mx-auto">Catat Emas, Reksa Dana, Saham, Deposito, atau Properti. Setiap kali nilai diperbarui, FinTrack otomatis menyimpan kurva riwayat pertumbuhan (return).</p>
          </div>
          <div class="max-w-md mx-auto p-3 rounded-xl bg-white border border-slate-200 text-left text-[11px] text-slate-600 space-y-1 shadow-2xs">
            <span class="text-[10px] font-bold uppercase tracking-wider text-indigo-600 block">Contoh Pengisian</span>
            <div>• Aset: <strong>Logam Mulia Antam</strong> (5 Gram) • Modal: <code>Rp 6.500.000</code></div>
            <div>• Nilai Kini: <code>Rp 7.100.000</code> &rarr; Kekayaan Bersih &amp; kurva return otomatis tercatat.</div>
          </div>
          <div class="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button type="button" onclick="openInvestmentPreset('emas')" class="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition">
              <i data-lucide="sparkles" class="w-3.5 h-3.5"></i> Contoh: Emas Antam
            </button>
            <button type="button" onclick="openInvestmentPreset('reksadana')" class="h-8 px-3 rounded-lg bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-semibold inline-flex items-center gap-1 transition">
              + Reksa Dana
            </button>
            <button type="button" onclick="openInvestmentModal()" class="h-8 px-3 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-semibold inline-flex items-center gap-1 transition">
              + Input Manual
            </button>
          </div>
        </div>
      `;
    } else {
      settingsList.innerHTML = investmentAssets.map(a => {
        const gain = (parseFloat(a.currentValue) || 0) - (parseFloat(a.initialValue) || 0);
        const pct = a.initialValue > 0 ? (gain / a.initialValue) * 100 : 0;
        const sign = gain >= 0 ? '+' : '';
        const histCount = Array.isArray(a.history) ? a.history.length : 1;
        return `
          <div class="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-between space-y-3">
            <div class="space-y-1.5">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <span class="text-[10px] font-bold uppercase tracking-wider text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full inline-block">${escapeHtml(a.assetType)}</span>
                  <h4 class="font-bold text-slate-900 text-sm mt-1 truncate">${escapeHtml(a.name)}</h4>
                </div>
                ${a.units ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600 shrink-0">${escapeHtml(a.units)}</span>` : ''}
              </div>
              <div class="grid grid-cols-2 gap-2 text-[11px] pt-1">
                <div class="bg-white p-2 rounded-lg border border-slate-200/70">
                  <span class="text-slate-400 block text-[10px]">Modal / Beli</span>
                  <strong class="text-slate-700 tabular-nums">${isMasked ? 'Rp ••••••' : formatCurrency(a.initialValue)}</strong>
                </div>
                <div class="bg-white p-2 rounded-lg border border-slate-200/70">
                  <span class="text-slate-400 block text-[10px]">Nilai Saat Ini</span>
                  <strong class="text-slate-900 tabular-nums">${isMasked ? 'Rp ••••••' : formatCurrency(a.currentValue)}</strong>
                </div>
              </div>
              <div class="text-[11px] flex items-center justify-between px-2 py-1 rounded-lg ${gain >= 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'}">
                <span>Selisih / Gain</span>
                <strong class="tabular-nums">${isMasked ? 'Rp ••••••' : `${sign}${formatCurrency(gain)} (${sign}${pct.toFixed(1)}%)`}</strong>
              </div>
            </div>
            <div class="flex items-center justify-between gap-1.5 pt-2.5 border-t border-slate-200/70">
              <button type="button" onclick="openInvestmentHistoryModal('${a.id}')" class="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold transition whitespace-nowrap shrink-0">
                <i data-lucide="trending-up" class="w-3.5 h-3.5"></i> Riwayat (${histCount})
              </button>
              <div class="flex items-center gap-1.5">
                <button type="button" onclick="openInvestmentModal('${a.id}')" class="h-8 px-2.5 inline-flex items-center justify-center rounded-lg bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 border border-slate-200 hover:border-emerald-200 text-[11px] font-bold transition whitespace-nowrap">Update Nilai</button>
                <button type="button" onclick="deleteInvestmentAsset('${a.id}')" data-tooltip="Hapus aset" aria-label="Hapus aset" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition shrink-0">
                  <i data-lucide="trash-2" class="w-4 h-4"></i>
                </button>
              </div>
            </div>
          </div>
        `;
      }).join('');
    }
  }
  applyInvestmentsCollapseUI();
}

function openInvestmentHistoryModal(assetId = 'ALL') {
  const selectEl = document.getElementById('inv-history-asset-select');
  if (selectEl) {
    const optionsHtml = `<option value="ALL">Semua Aset (Agregat Portofolio)</option>` +
      investmentAssets.map(a => `<option value="${a.id}">${escapeHtml(a.name)} (${escapeHtml(a.assetType)})</option>`).join('');
    selectEl.innerHTML = optionsHtml;
    const validTarget = (assetId && assetId !== 'ALL' && investmentAssets.some(a => a.id === assetId)) ? assetId : 'ALL';
    selectEl.value = validTarget;
    if (typeof syncSearchableSelectDisplay === 'function') syncSearchableSelectDisplay('inv-history-asset-select');
  }
  renderInvestmentHistoryModal();
  openModal('investment-history-modal');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function renderInvestmentHistoryModal() {
  const selectEl = document.getElementById('inv-history-asset-select');
  const selectedAssetId = selectEl?.value || 'ALL';
  const canvas = document.getElementById('investmentHistoryChart');
  const chartWrap = document.getElementById('inv-history-chart-wrap');
  const listEl = document.getElementById('inv-history-list');
  const subtitleEl = document.getElementById('inv-history-subtitle');
  if (!listEl) return;

  const isMasked = typeof isMaskActive === 'function' ? isMaskActive(isNetWorthHidden) : isNetWorthHidden;
  let timeline = [];

  if (selectedAssetId === 'ALL') {
    if (subtitleEl) subtitleEl.textContent = 'Akumulasi modal vs nilai pasar seluruh portofolio investasi dari waktu ke waktu.';
    const dateSet = new Set();
    investmentAssets.forEach(a => {
      (a.history || []).forEach(h => {
        if (h && h.date) dateSet.add(h.date);
      });
    });
    const sortedDates = Array.from(dateSet).sort((a, b) => a.localeCompare(b));
    timeline = sortedDates.map(d => {
      let sumVal = 0;
      let sumCost = 0;
      const updatedNames = [];
      investmentAssets.forEach(a => {
        const hist = (a.history || []).slice().sort((x, y) => x.date.localeCompare(y.date));
        let latestOnOrBefore = null;
        for (let i = 0; i < hist.length; i++) {
          if (hist[i].date <= d) latestOnOrBefore = hist[i];
          else break;
        }
        if (latestOnOrBefore) {
          sumVal += (parseFloat(latestOnOrBefore.value) || 0);
          sumCost += (parseFloat(latestOnOrBefore.initialValue) || 0);
          if (latestOnOrBefore.date === d) updatedNames.push(a.name);
        }
      });
      return {
        id: null,
        date: d,
        value: sumVal,
        initialValue: sumCost,
        gain: sumVal - sumCost,
        note: updatedNames.length > 0 ? `Diperbarui: ${updatedNames.join(', ')}` : 'Valuasi portofolio',
        assetId: null
      };
    });
  } else {
    const asset = investmentAssets.find(a => a.id === selectedAssetId);
    if (subtitleEl) subtitleEl.textContent = asset ? `${asset.name} (${asset.assetType})${asset.units ? ' • ' + asset.units : ''}` : 'Riwayat aset';
    const rawHist = (asset && Array.isArray(asset.history)) ? asset.history.slice() : [];
    rawHist.sort((a, b) => a.date.localeCompare(b.date));
    timeline = rawHist.map(h => {
      const val = parseFloat(h.value) || 0;
      const cost = parseFloat(h.initialValue) || 0;
      return {
        id: h.id,
        date: h.date,
        value: val,
        initialValue: cost,
        gain: val - cost,
        note: h.note || '-',
        assetId: asset.id
      };
    });
  }

  if (timeline.length === 0) {
    if (investmentHistoryChartInstance) {
      investmentHistoryChartInstance.destroy();
      investmentHistoryChartInstance = null;
    }
    if (chartWrap) chartWrap.classList.add('hidden');
    setText('inv-hist-kpi-cost', isMasked ? 'Rp ••••••' : formatCurrency(0));
    setText('inv-hist-kpi-cur', isMasked ? 'Rp ••••••' : formatCurrency(0));
    setText('inv-hist-kpi-gain', isMasked ? 'Rp ••••••' : 'Rp 0 (0.0%)');
    setText('inv-hist-kpi-count', '0 Titik');
    listEl.innerHTML = `<div class="py-10 text-center text-xs text-slate-400">Belum ada catatan riwayat investasi. Tambah atau perbarui aset investasi untuk mulai merekam kurva pertumbuhan.</div>`;
    return;
  }

  if (chartWrap) chartWrap.classList.remove('hidden');

  const latestPt = timeline[timeline.length - 1];
  const latestGainPct = latestPt.initialValue > 0 ? ((latestPt.gain / latestPt.initialValue) * 100) : 0;
  const gainSign = latestPt.gain >= 0 ? '+' : '';

  setText('inv-hist-kpi-cost', isMasked ? 'Rp ••••••' : formatCurrency(latestPt.initialValue));
  setText('inv-hist-kpi-cur', isMasked ? 'Rp ••••••' : formatCurrency(latestPt.value));
  const gainEl = document.getElementById('inv-hist-kpi-gain');
  if (gainEl) {
    gainEl.textContent = isMasked ? 'Rp ••••••' : `${gainSign}${formatCurrency(latestPt.gain)} (${gainSign}${latestGainPct.toFixed(1)}%)`;
    gainEl.className = `text-xs sm:text-sm font-extrabold tabular-nums ${latestPt.gain >= 0 ? 'text-emerald-700' : 'text-rose-600'}`;
  }
  setText('inv-hist-kpi-count', `${timeline.length} Catatan`);

  if (canvas) {
    const ctx = canvas.getContext('2d');
    const chartTheme = typeof getChartThemeColors === 'function'
      ? getChartThemeColors()
      : { textColor: '#475569', gridColor: 'rgba(148,163,184,0.2)' };
    const labels = timeline.map(pt => parseLocalDate(pt.date).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: '2-digit' }));

    if (investmentHistoryChartInstance) investmentHistoryChartInstance.destroy();
    investmentHistoryChartInstance = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Nilai Pasar',
            data: timeline.map(pt => pt.value),
            borderColor: '#4f46e5',
            backgroundColor: 'rgba(79, 70, 229, 0.12)',
            fill: true,
            tension: 0.25,
            borderWidth: 2.5,
            pointRadius: 4,
            pointHoverRadius: 6.5,
            pointBackgroundColor: '#4f46e5'
          },
          {
            label: 'Modal / Harga Beli',
            data: timeline.map(pt => pt.initialValue),
            borderColor: '#64748b',
            borderDash: [5, 5],
            borderWidth: 1.5,
            pointRadius: 2.5,
            fill: false
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'bottom',
            labels: { boxWidth: 10, padding: 8, font: { size: 10 }, color: chartTheme.textColor }
          },
          tooltip: {
            callbacks: {
              label: (item) => ` ${item.dataset.label}: ${isMasked ? 'Rp ••••••' : formatCurrency(item.raw)}`,
              afterBody: (items) => {
                const first = items && items[0];
                if (!first) return [];
                const pt = timeline[first.dataIndex];
                if (!pt) return [];
                const pct = pt.initialValue > 0 ? ((pt.gain / pt.initialValue) * 100) : 0;
                const s = pt.gain >= 0 ? '+' : '';
                return [
                  `Imbal Hasil: ${isMasked ? 'Rp ••••••' : `${s}${formatCurrency(pt.gain)} (${s}${pct.toFixed(1)}%)`}`,
                  pt.note ? `Ket: ${pt.note}` : ''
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
            ticks: {
              color: chartTheme.textColor,
              callback: (val) => isMasked ? 'Rp •••' : 'Rp ' + Math.round(Number(val)).toLocaleString('id-ID')
            },
            grid: { color: chartTheme.gridColor }
          }
        }
      }
    });
  }

  const descTimeline = timeline.slice().reverse();
  const canDeleteSnap = selectedAssetId !== 'ALL' && timeline.length > 1;

  listEl.innerHTML = descTimeline.map((pt, revIdx) => {
    const prevPt = revIdx < descTimeline.length - 1 ? descTimeline[revIdx + 1] : null;
    const stepDiff = prevPt ? (pt.value - prevPt.value) : 0;
    const stepSign = stepDiff >= 0 ? '+' : '';
    const gainPct = pt.initialValue > 0 ? ((pt.gain / pt.initialValue) * 100) : 0;
    const gSign = pt.gain >= 0 ? '+' : '';
    const dateLabel = parseLocalDate(pt.date).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

    return `
      <div class="p-3 rounded-xl border border-slate-200 bg-slate-50/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div class="min-w-0 flex-1 space-y-0.5">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="font-bold text-slate-800">${escapeHtml(dateLabel)}</span>
            ${prevPt ? `<span class="px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums ${stepDiff >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}">${isMasked ? '•••' : `${stepSign}${formatCurrency(stepDiff)} vs sblm`}</span>` : '<span class="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600">Titik Awal</span>'}
          </div>
          <div class="text-[11px] text-slate-500 truncate">${escapeHtml(pt.note || '-')}</div>
        </div>
        <div class="flex items-center justify-between sm:justify-end gap-3 shrink-0">
          <div class="text-left sm:text-right tabular-nums">
            <div class="font-extrabold text-slate-900">${isMasked ? 'Rp ••••••' : formatCurrency(pt.value)}</div>
            <div class="text-[10px] font-semibold ${pt.gain >= 0 ? 'text-emerald-700' : 'text-rose-600'}">
              Modal: ${isMasked ? '•••' : formatCurrency(pt.initialValue)} • Return: ${isMasked ? '•••' : `${gSign}${gainPct.toFixed(1)}%`}
            </div>
          </div>
          ${canDeleteSnap && pt.id ? `
            <button type="button" onclick="deleteInvestmentHistoryEntry('${escapeHtml(pt.assetId)}', '${escapeHtml(pt.id)}')" data-tooltip="Hapus titik riwayat" aria-label="Hapus titik riwayat" class="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-rose-50 hover:text-rose-600 transition shrink-0">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            </button>
          ` : ''}
        </div>
      </div>
    `;
  }).join('');

  if (typeof lucide !== 'undefined') lucide.createIcons();
}

async function deleteInvestmentHistoryEntry(assetId, histId) {
  const asset = investmentAssets.find(a => a.id === assetId);
  if (!asset || !Array.isArray(asset.history) || asset.history.length <= 1) return;
  if (!(await showAppConfirm('Hapus catatan riwayat valuasi ini?', 'Hapus Riwayat Aset'))) return;

  asset.history = asset.history.filter(h => h.id !== histId).sort((a, b) => a.date.localeCompare(b.date));
  const latest = asset.history[asset.history.length - 1];
  if (latest) {
    asset.currentValue = latest.value;
    asset.initialValue = latest.initialValue;
    asset.updatedAt = new Date().toISOString();
  }
  persistState(true);
  renderAll();
  renderInvestmentHistoryModal();
}

// ==================== 3. TEMPLATE TRANSAKSI CEPAT ====================
function syncTxTemplateModalParamToggleVisibility() {
  const wrap = document.getElementById('tpl-prompt-param-wrap');
  if (!wrap) return;
  const type = document.getElementById('tpl-type')?.value || 'expense';
  const catId = document.getElementById('tpl-category')?.value || '';
  const subcat = document.getElementById('tpl-subcategory')?.value || '';
  const hasParams = type !== 'transfer' && typeof getCustomParamConfigForTx === 'function' && Boolean(getCustomParamConfigForTx(catId, subcat));
  wrap.classList.toggle('hidden', !hasParams);
}

function populateTxTemplateCategoryDropdown() {
  const type = document.getElementById('tpl-type')?.value || 'expense';
  const catWrap = document.getElementById('tpl-cat-wrap');
  const toAccWrap = document.getElementById('tpl-to-acc-wrap');
  const catSel = document.getElementById('tpl-category');
  if (type === 'transfer') {
    if (catWrap) catWrap.classList.add('hidden');
    if (toAccWrap) toAccWrap.classList.remove('hidden');
    syncTxTemplateModalParamToggleVisibility();
  } else {
    if (catWrap) catWrap.classList.remove('hidden');
    if (toAccWrap) toAccWrap.classList.add('hidden');
    if (catSel) {
      const filtered = categories
        .filter(c => c.type === type)
        .sort((a, b) => compareLabelsAsc(a.name, b.name));
      catSel.innerHTML = filtered.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
      if (typeof syncSearchableSelectDisplay === 'function') syncSearchableSelectDisplay('tpl-category');
      populateTxTemplateSubcategoryDropdown();
    } else {
      syncTxTemplateModalParamToggleVisibility();
    }
  }
}

function populateTxTemplateSubcategoryDropdown() {
  const catId = document.getElementById('tpl-category')?.value;
  const subSel = document.getElementById('tpl-subcategory');
  if (!subSel) return;
  const cat = categories.find(c => c.id === catId);
  const subs = (cat && Array.isArray(cat.subcategories))
    ? [...cat.subcategories].sort((a, b) => compareLabelsAsc(a, b))
    : [];
  subSel.innerHTML = `<option value="">-- Tanpa Subkategori --</option>` +
    subs.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
  if (typeof syncSearchableSelectDisplay === 'function') syncSearchableSelectDisplay('tpl-subcategory');
  syncTxTemplateModalParamToggleVisibility();
}

function openTxTemplateModal(editId = null) {
  const tpl = editId ? txTemplates.find(t => t.id === editId) : null;
  if (editId && !tpl) return;

  const accSel = document.getElementById('tpl-account');
  const toAccSel = document.getElementById('tpl-to-account');
  const availFrom = typeof getActiveAccounts === 'function' ? getActiveAccounts(tpl?.accountId) : accounts.filter(a => !a.isArchived || a.id === tpl?.accountId);
  const availTo = typeof getActiveAccounts === 'function' ? getActiveAccounts(tpl?.toAccountId) : accounts.filter(a => !a.isArchived || a.id === tpl?.toAccountId);
  const listFrom = availFrom.length > 0 ? availFrom : accounts;
  const listTo = availTo.length > 0 ? availTo : accounts;
  if (accSel) accSel.innerHTML = listFrom.map(a => `<option value="${a.id}">${escapeHtml(a.name)}${a.isArchived ? ' [Diarsipkan]' : ''}</option>`).join('');
  if (toAccSel) toAccSel.innerHTML = listTo.map(a => `<option value="${a.id}">${escapeHtml(a.name)}${a.isArchived ? ' [Diarsipkan]' : ''}</option>`).join('');

  const promptChk = document.getElementById('tpl-prompt-custom-param');
  if (tpl) {
    setText('tpl-modal-title', 'Ubah Template Transaksi');
    setVal('tpl-id', tpl.id);
    setVal('tpl-name', tpl.name);
    setVal('tpl-type', tpl.type);
    populateTxTemplateCategoryDropdown();
    setVal('tpl-account', tpl.accountId || listFrom[0]?.id || '');
    if (tpl.type === 'transfer') {
      setVal('tpl-to-account', tpl.toAccountId || '');
      setVal('tpl-admin-fee', formatNumberWithDots(tpl.adminFee || 0));
    } else {
      setVal('tpl-category', tpl.categoryId || '');
      populateTxTemplateSubcategoryDropdown();
      setVal('tpl-subcategory', tpl.subcategory || '');
    }
    setVal('tpl-amount', tpl.amount > 0 ? formatNumberWithDots(tpl.amount) : '');
    setVal('tpl-tags', (tpl.tags || []).join(', '));
    setVal('tpl-note', tpl.note || '');
    if (promptChk) promptChk.checked = tpl.promptCustomParam !== false;
  } else {
    setText('tpl-modal-title', 'Tambah Template Transaksi Cepat');
    setVal('tpl-id', '');
    setVal('tpl-name', '');
    setVal('tpl-type', 'expense');
    populateTxTemplateCategoryDropdown();
    setVal('tpl-account', txPreferences?.defaultAccountId || accounts[0]?.id || '');
    setVal('tpl-amount', '');
    setVal('tpl-admin-fee', '0');
    setVal('tpl-tags', '');
    setVal('tpl-note', '');
    if (promptChk) promptChk.checked = true;
  }

  if (typeof syncSearchableSelectDisplay === 'function') {
    syncSearchableSelectDisplay('tpl-account');
    syncSearchableSelectDisplay('tpl-to-account');
    syncSearchableSelectDisplay('tpl-category');
    syncSearchableSelectDisplay('tpl-subcategory');
  }
  syncTxTemplateModalParamToggleVisibility();
  openModal('tx-template-modal');
  if (typeof setupMoneyInputsForNumpad === 'function') setupMoneyInputsForNumpad();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function saveTxTemplate(e) {
  e.preventDefault();
  const id = document.getElementById('tpl-id')?.value || '';
  const nameRaw = (document.getElementById('tpl-name')?.value || '').trim();
  const type = document.getElementById('tpl-type')?.value || 'expense';
  const accountId = document.getElementById('tpl-account')?.value || accounts[0]?.id;
  const toAccountId = document.getElementById('tpl-to-account')?.value || null;
  const adminFee = type === 'transfer' ? parseDotsNumber(document.getElementById('tpl-admin-fee')?.value) : 0;
  const categoryId = type === 'transfer' ? '' : (document.getElementById('tpl-category')?.value || '');
  const subcategory = type === 'transfer' ? '' : (document.getElementById('tpl-subcategory')?.value || '');
  const amount = parseDotsNumber(document.getElementById('tpl-amount')?.value);
  const tags = normalizeTxTags(document.getElementById('tpl-tags')?.value || '');
  const note = (document.getElementById('tpl-note')?.value || '').trim();

  if (!nameRaw) {
    showAppAlert('Harap isi nama template.');
    return;
  }
  if (type === 'transfer' && accountId === toAccountId) {
    showAppAlert('Rekening asal dan tujuan transfer pada template tidak boleh sama.');
    return;
  }

  const existing = id ? txTemplates.find(t => t.id === id) : null;
  const promptChk = document.getElementById('tpl-prompt-custom-param');
  const promptCustomParam = promptChk ? Boolean(promptChk.checked) : (existing ? existing.promptCustomParam !== false : true);
  const tpl = {
    id: id || ('tpl-' + Date.now()),
    name: id ? nameRaw : toSmartTitleCase(nameRaw),
    type,
    accountId,
    toAccountId: type === 'transfer' ? toAccountId : null,
    categoryId,
    subcategory,
    amount,
    adminFee,
    tags,
    note,
    promptCustomParam,
    splits: (existing && Array.isArray(existing.splits) && type !== 'transfer') ? existing.splits : undefined
  };

  if (id) {
    const idx = txTemplates.findIndex(t => t.id === id);
    const prevTpl = idx !== -1 ? txTemplates[idx] : null;
    if (idx !== -1) txTemplates[idx] = tpl;
    if (typeof recordSettingsLog === 'function' && prevTpl) {
      const diffs = [];
      if (prevTpl.name !== tpl.name) diffs.push(`Nama: "${prevTpl.name}" → "${tpl.name}"`);
      if (Number(prevTpl.amount || 0) !== Number(tpl.amount || 0)) diffs.push(`Nominal: ${formatCurrency(prevTpl.amount || 0)} → ${formatCurrency(tpl.amount || 0)}`);
      if ((prevTpl.subcategory || '') !== (tpl.subcategory || '')) diffs.push(`Subkategori: "${prevTpl.subcategory || '-'}" → "${tpl.subcategory || '-'}"`);
      if (diffs.length > 0) recordSettingsLog('Template Cepat', 'edit', tpl.name, diffs);
    }
  } else {
    txTemplates.unshift(tpl);
    if (typeof recordSettingsLog === 'function') {
      recordSettingsLog('Template Cepat', 'add', tpl.name, [
        `Tipe: ${tpl.type}`,
        `Nominal: ${formatCurrency(tpl.amount || 0)}`
      ]);
    }
  }

  persistState(true);
  closeModal('tx-template-modal');
  renderAll();
}

async function deleteTxTemplate(id) {
  const tpl = txTemplates.find(t => t.id === id);
  if (!tpl) return;
  if (await showAppConfirm(`Hapus template transaksi "${tpl.name}"?`, 'Hapus Template')) {
    txTemplates = txTemplates.filter(t => t.id !== id);
    if (typeof recordSettingsLog === 'function') {
      recordSettingsLog('Template Cepat', 'delete', tpl.name, ['Template transaksi cepat dihapus']);
    }
    persistState(true);
    renderAll();
  }
}

async function saveCurrentTxAsTemplate() {
  if (typeof txComboSearchActive === 'object' && txComboSearchActive && typeof commitBestTxComboMatch === 'function') {
    if (txComboSearchActive.category) commitBestTxComboMatch('category', false);
    if (txComboSearchActive.subcategory) commitBestTxComboMatch('subcategory', false);
  }
  if (typeof commitAllActiveSplitCombos === 'function') commitAllActiveSplitCombos();
  if (typeof commitTxTagInput === 'function') commitTxTagInput();

  const type = document.querySelector('input[name="tx-type"]:checked')?.value || 'expense';
  const amount = parseDotsNumber(document.getElementById('tx-amount')?.value);
  const accountId = document.getElementById('tx-account')?.value || accounts[0]?.id;
  const toAccountId = document.getElementById('tx-to-account')?.value || null;
  const adminFee = type === 'transfer' ? parseDotsNumber(document.getElementById('tx-admin-fee')?.value) : 0;
  const categoryId = document.getElementById('tx-category')?.value || '';
  const subcategory = document.getElementById('tx-subcategory')?.value || '';
  const note = (document.getElementById('tx-note')?.value || '').trim();
  const isSplitMode = type !== 'transfer' && document.getElementById('tx-is-split-chk')?.checked;
  const splits = (isSplitMode && typeof readTxSplitRowsFromModal === 'function') ? readTxSplitRowsFromModal() : [];
  const tags = (typeof getActiveModalTxTags === 'function') ? getActiveModalTxTags() : [];

  const catName = categories.find(c => c.id === categoryId)?.name || 'Transaksi';
  const defaultTitle = note || subcategory || catName;

  const tplName = await showAppPrompt(
    'Masukkan nama singkat untuk menyimpan form transaksi ini sebagai template cepat:',
    {
      title: 'Simpan sebagai Template',
      inputType: 'text',
      maxLength: 50,
      placeholder: 'Misal: Kopi Pagi, Gaji Bulanan...',
      defaultValue: defaultTitle.slice(0, 50)
    }
  );
  if (tplName === null) return;
  const cleanName = tplName.trim() || defaultTitle;

  txTemplates.unshift({
    id: typeof generateUniqueTxId === 'function' ? generateUniqueTxId('tpl') : ('tpl-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
    name: toSmartTitleCase(cleanName),
    type,
    accountId,
    toAccountId: type === 'transfer' ? toAccountId : null,
    categoryId: type === 'transfer' ? '' : (splits.length >= 2 ? splits[0].categoryId : categoryId),
    subcategory: type === 'transfer' ? '' : (splits.length >= 2 ? splits[0].subcategory : subcategory),
    amount,
    adminFee,
    tags,
    note,
    promptCustomParam: true,
    splits: splits.length >= 2 ? splits : undefined
  });

  persistState(true);
  renderTxTemplatesWidgets();
  showAppToast('Template Tersimpan', `"${cleanName}" siap dipakai untuk pencatatan 1-klik.`, { tone: 'emerald', duration: 4000 });
}

let pendingQuickTemplateId = null;

function isTemplateCustomParamPromptEnabled(tpl) {
  if (!tpl) return true;
  if (tpl.promptCustomParam === undefined) {
    return typeof txPreferences === 'undefined' || txPreferences.promptCustomParamOnQuickTpl !== false;
  }
  return tpl.promptCustomParam !== false;
}

function toggleTemplateCustomParamPrompt(tplId) {
  const tpl = txTemplates.find(t => t.id === tplId);
  if (!tpl) return;
  const nextVal = !isTemplateCustomParamPromptEnabled(tpl);
  tpl.promptCustomParam = nextVal;
  persistState(true);
  renderTxTemplatesWidgets();
  if (typeof lucide !== 'undefined') lucide.createIcons();
  if (typeof showAppToast === 'function') {
    showAppToast(
      nextVal ? `Pop-up Param Aktif (${tpl.name})` : `Pop-up Param Nonaktif (${tpl.name})`,
      nextVal
        ? `Template "${tpl.name}" akan memunculkan pop-up parameter kustom saat +1 diklik.`
        : `Template "${tpl.name}" akan langsung menyimpan transaksi tanpa pop-up parameter.`,
      { tone: nextVal ? 'indigo' : 'slate', duration: 3500, dedupeKey: `tpl-param-toggle-${tpl.id}` }
    );
  }
}

function finalizeQuickTemplateSave(tpl, paramLines = []) {
  if (!tpl) return;
  const todayStr = getLocalDateStr();
  const baseRaw = String(tpl.note || tpl.name || '');
  const cleanMain = (typeof stripBulletParameters === 'function')
    ? toSmartTitleCase(stripBulletParameters(baseRaw))
    : toSmartTitleCase(baseRaw);

  let finalNote = cleanMain;
  if (Array.isArray(paramLines) && paramLines.length > 0) {
    finalNote = cleanMain ? `${cleanMain}\n${paramLines.join('\n')}` : paramLines.join('\n');
  }

  const nowTs = Date.now();
  const newTx = {
    id: typeof generateUniqueTxId === 'function' ? generateUniqueTxId() : ('tx-' + nowTs + '-' + Math.random().toString(36).slice(2, 6)),
    type: tpl.type,
    amount: parseFloat(tpl.amount) || 0,
    adminFee: tpl.type === 'transfer' ? (parseFloat(tpl.adminFee) || 0) : 0,
    date: todayStr,
    accountId: tpl.accountId,
    toAccountId: tpl.type === 'transfer' ? tpl.toAccountId : null,
    categoryId: tpl.type === 'transfer' ? '' : tpl.categoryId,
    subcategory: tpl.type === 'transfer' ? '' : (tpl.subcategory || ''),
    tags: Array.isArray(tpl.tags) ? [...tpl.tags] : [],
    note: finalNote,
    createdAt: nowTs,
    updatedAt: new Date(nowTs).toISOString()
  };
  if (newTx.type === 'transfer' && (!newTx.toAccountId || newTx.toAccountId === newTx.accountId)) {
    if (typeof showAppAlert === 'function') {
      showAppAlert('Template transfer tidak valid karena rekening asal dan tujuan sama.');
    }
    return;
  }
  if (tpl.type !== 'transfer' && Array.isArray(tpl.splits) && tpl.splits.length >= 2) {
    newTx.splits = tpl.splits.map(s => ({ ...s }));
  }

  const budgetCheckResult = typeof evaluateTransactionBudgetImpact === 'function'
    ? evaluateTransactionBudgetImpact(newTx, null)
    : { overruns: [], warnings: [] };

  transactions.unshift(newTx);
  persistState(true);
  renderAll();

  showAppToast(
    'Dicatat via Template Cepat',
    `${tpl.name} (${formatCurrency(newTx.amount)}) berhasil dicatat untuk hari ini.`,
    { tone: 'emerald', duration: 4500 }
  );
  if (typeof dispatchBudgetNotifications === 'function') {
    dispatchBudgetNotifications(budgetCheckResult);
  }
}

function openQuickTemplateCustomParamModal(tpl, paramConfig) {
  const fieldsEl = document.getElementById('quick-tpl-param-fields');
  if (!fieldsEl || !paramConfig || !Array.isArray(paramConfig.parameters) || paramConfig.parameters.length === 0) {
    finalizeQuickTemplateSave(tpl, []);
    return;
  }

  pendingQuickTemplateId = tpl.id;
  setText('quick-tpl-param-title', `Parameter: ${tpl.name}`);
  setText('quick-tpl-param-subtitle', `${tpl.subcategory || 'Kategori'} • ${formatCurrency(tpl.amount)} — Lengkapi parameter atau klik Lewati.`);

  const parsedExisting = (typeof parseNoteAndParameters === 'function')
    ? parseNoteAndParameters(tpl.note || '')
    : { paramValues: {} };

  fieldsEl.innerHTML = paramConfig.parameters.map((p, idx) => {
    const pName = typeof p === 'string' ? p : (p.name || '');
    const pUnit = typeof p === 'string' ? '' : (p.unit || '');
    const val = (parsedExisting.paramValues && parsedExisting.paramValues[pName.toLowerCase().trim()]) || '';
    return `
      <div>
        <label class="font-bold text-slate-700 block mb-1 text-xs">
          ${escapeHtml(pName)} ${pUnit ? `<span class="text-slate-400 font-normal">(${escapeHtml(pUnit)})</span>` : ''}
        </label>
        <div class="relative">
          <input type="text" id="quick-tpl-param-inp-${idx}" data-param-name="${escapeHtml(pName)}" data-param-unit="${escapeHtml(pUnit)}" value="${escapeHtml(val)}" placeholder="Isi ${escapeHtml(pName)}..." class="quick-tpl-param-input w-full ${pUnit ? 'pr-12' : 'pr-3'} pl-3 py-2 border border-slate-300 rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500 bg-white font-medium" />
          ${pUnit ? `<span class="absolute right-3 top-2.5 text-xs text-slate-400 font-bold pointer-events-none">${escapeHtml(pUnit)}</span>` : ''}
        </div>
      </div>
    `;
  }).join('');

  openModal('quick-tpl-param-modal');
  if (typeof lucide !== 'undefined') lucide.createIcons();
  setTimeout(() => {
    const firstInput = document.getElementById('quick-tpl-param-inp-0');
    if (firstInput) firstInput.focus();
  }, 50);
}

function submitQuickTemplateCustomParam(e, skipParams = false) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  const tpl = txTemplates.find(t => t.id === pendingQuickTemplateId);
  const collectedLines = [];
  if (!skipParams) {
    const seen = new Set();
    document.querySelectorAll('.quick-tpl-param-input').forEach(inp => {
      const pName = (inp.getAttribute('data-param-name') || '').trim();
      const pUnit = (inp.getAttribute('data-param-unit') || '').trim();
      const pVal = inp.value.trim();
      const key = pName.toLowerCase();
      if (pName && pVal && !seen.has(key)) {
        seen.add(key);
        collectedLines.push(`• ${pName}: ${pVal}${pUnit ? ' ' + pUnit : ''}`);
      }
    });
  }
  pendingQuickTemplateId = null;
  closeModal('quick-tpl-param-modal');
  if (!tpl) return;
  finalizeQuickTemplateSave(tpl, skipParams ? [] : collectedLines);
}

function applyTxTemplate(tplId, instantSave = false) {
  const tpl = txTemplates.find(t => t.id === tplId);
  if (!tpl) return;

  if (instantSave) {
    if ((parseFloat(tpl.amount) || 0) <= 0) {
      applyTxTemplate(tplId, false);
      showAppAlert('Template ini memiliki nominal 0. Silakan lengkapi nominalnya terlebih dahulu.');
      return;
    }

    const isSingleCatNonTransfer = tpl.type !== 'transfer' && !(Array.isArray(tpl.splits) && tpl.splits.length >= 2);
    const paramConfig = isSingleCatNonTransfer && typeof getCustomParamConfigForTx === 'function'
      ? getCustomParamConfigForTx(tpl.categoryId, tpl.subcategory)
      : null;

    if (paramConfig && isTemplateCustomParamPromptEnabled(tpl)) {
      openQuickTemplateCustomParamModal(tpl, paramConfig);
      return;
    }

    finalizeQuickTemplateSave(tpl, []);
    return;
  }

  if (typeof cancelTxAutoAdvance === 'function') cancelTxAutoAdvance();
  // Buka Transaction Modal lalu isi seluruh field dari template
  const txModal = document.getElementById('transaction-modal');
  const isModalAlreadyOpen = txModal && !txModal.classList.contains('hidden');
  if (!isModalAlreadyOpen && typeof openTransactionModal === 'function') {
    openTransactionModal(null, { skipAutoNumpad: (parseFloat(tpl.amount) || 0) > 0, fromTemplate: true });
  }

  const radio = document.querySelector(`input[name="tx-type"][value="${tpl.type}"]`);
  if (radio) radio.checked = true;
  if (typeof onTxTypeChange === 'function') onTxTypeChange();

  setVal('tx-amount', tpl.amount > 0 ? formatNumberWithDots(tpl.amount) : '');
  setVal('tx-account', tpl.accountId || accounts[0]?.id || '');

  if (tpl.type === 'transfer') {
    setVal('tx-to-account', tpl.toAccountId || '');
    setVal('tx-admin-fee', formatNumberWithDots(tpl.adminFee || 0));
  } else if (Array.isArray(tpl.splits) && tpl.splits.length >= 2 && typeof setTxSplitModeFromData === 'function') {
    setTxSplitModeFromData(tpl.splits);
  } else {
    if (typeof setTxSplitModeFromData === 'function') setTxSplitModeFromData([]);
    setVal('tx-category', tpl.categoryId || '');
    if (typeof populateSubcategoriesDropdown === 'function') populateSubcategoriesDropdown();
    setVal('tx-subcategory', tpl.subcategory || '');
    if (typeof syncTxCatSubcatDisplays === 'function') syncTxCatSubcatDisplays();
    if (typeof updateTxCustomParameterFields === 'function') updateTxCustomParameterFields();
  }

  if (typeof setActiveModalTxTags === 'function') {
    setActiveModalTxTags(tpl.tags || []);
  }
  setVal('tx-note', tpl.note || tpl.name);
}

let cachedTxTemplateSuggestions = [];

function normalizeTxNoteBaseForSuggestion(rawNote) {
  const stripped = (typeof stripBulletParameters === 'function')
    ? stripBulletParameters(String(rawNote || ''))
    : String(rawNote || '');
  return stripped.replace(/\s+/g, ' ').trim();
}

function getTxTemplateSuggestionSignature(tx) {
  if (!tx || typeof tx !== 'object') return null;
  const tType = (tx.type === 'income' || tx.type === 'expense' || tx.type === 'transfer') ? tx.type : null;
  if (!tType) return null;

  const amt = Math.round(parseFloat(tx.amount) || 0);
  if (amt <= 0) return null;

  // Abaikan transaksi sistem penyesuaian rekonsiliasi saldo
  const txTags = Array.isArray(tx.tags) ? tx.tags.map(tg => String(tg || '').toLowerCase()) : [];
  if (txTags.includes('rekonsiliasi')) return null;

  const baseNote = normalizeTxNoteBaseForSuggestion(tx.note || '');
  const normNote = baseNote.toLowerCase();

  if (tType === 'transfer') {
    if (!normNote) return null;
    const fee = Math.round(parseFloat(tx.adminFee) || 0);
    return {
      sigKey: `transfer|${amt}|${fee}|${tx.accountId || ''}|${tx.toAccountId || ''}|${normNote}`,
      type: 'transfer',
      amount: amt,
      adminFee: fee,
      categoryId: '',
      subcategory: '',
      baseNote
    };
  }

  // Untuk transaksi split, kelompokkan berdasarkan kombinasi split kategori & catatan dasar
  if (Array.isArray(tx.splits) && tx.splits.length >= 2) {
    const splitSig = tx.splits
      .map(s => `${s.categoryId || ''}:${String(s.subcategory || '').trim().toLowerCase()}:${Math.round(parseFloat(s.amount) || 0)}`)
      .join('+');
    return {
      sigKey: `${tType}|${amt}|SPLIT:${splitSig}|${normNote}`,
      type: tType,
      amount: amt,
      adminFee: 0,
      categoryId: tx.splits[0]?.categoryId || '',
      subcategory: tx.splits[0]?.subcategory || '',
      baseNote,
      splits: tx.splits.map(s => ({
        categoryId: s.categoryId,
        subcategory: String(s.subcategory || '').trim(),
        amount: Math.round(parseFloat(s.amount) || 0),
        note: String(s.note || '').trim()
      }))
    };
  }

  const catId = String(tx.categoryId || '').trim();
  const subcatRaw = String(tx.subcategory || '').trim();
  const normSubcat = subcatRaw.toLowerCase();
  if (!catId) return null;
  if (!normNote && !normSubcat) return null;

  const catObj = Array.isArray(categories) ? categories.find(c => c.id === catId) : null;
  if (catObj && catObj.name === 'Penyesuaian Saldo' && normSubcat === 'rekonsiliasi') return null;

  return {
    sigKey: `${tType}|${amt}|${catId}|${normSubcat}|${normNote}`,
    type: tType,
    amount: amt,
    adminFee: 0,
    categoryId: catId,
    subcategory: subcatRaw,
    baseNote
  };
}

function isTxSuggestionAlreadyTemplate(sigInfo) {
  if (!sigInfo || !Array.isArray(txTemplates)) return false;
  return txTemplates.some(tpl => {
    if (!tpl || tpl.type !== sigInfo.type) return false;
    if (Math.round(parseFloat(tpl.amount) || 0) !== sigInfo.amount) return false;

    const tplNoteNorm = normalizeTxNoteBaseForSuggestion(tpl.note || '').toLowerCase();
    const tplNameNorm = normalizeTxNoteBaseForSuggestion(tpl.name || '').toLowerCase();
    const sugNoteNorm = (sigInfo.baseNote || '').toLowerCase();

    if (sigInfo.type === 'transfer') {
      return (!sugNoteNorm || tplNoteNorm === sugNoteNorm || tplNameNorm === sugNoteNorm);
    }

    if (Array.isArray(sigInfo.splits) && sigInfo.splits.length >= 2) {
      if (!Array.isArray(tpl.splits) || tpl.splits.length !== sigInfo.splits.length) return false;
      const tplSplitSig = tpl.splits.map(s => `${s.categoryId || ''}:${String(s.subcategory || '').trim().toLowerCase()}:${Math.round(parseFloat(s.amount) || 0)}`).join('+');
      const sugSplitSig = sigInfo.splits.map(s => `${s.categoryId || ''}:${String(s.subcategory || '').trim().toLowerCase()}:${s.amount}`).join('+');
      return tplSplitSig === sugSplitSig;
    }

    const sameCat = (tpl.categoryId || '') === sigInfo.categoryId;
    const sameSub = String(tpl.subcategory || '').trim().toLowerCase() === String(sigInfo.subcategory || '').trim().toLowerCase();
    const sameNote = !sugNoteNorm || tplNoteNorm === sugNoteNorm || tplNameNorm === sugNoteNorm;
    return sameCat && sameSub && sameNote;
  });
}

function computeTxTemplateSuggestions(minCount = 2, maxItems = 4) {
  const txList = Array.isArray(transactions) ? transactions : [];
  if (txList.length < minCount) return [];

  const dismissedArr = Array.isArray(uiPrefs?.dismissedTemplateSuggestions)
    ? uiPrefs.dismissedTemplateSuggestions
    : [];
  const dismissedSet = new Set(dismissedArr.map(k => String(k || '').trim()));

  const groups = new Map();
  txList.forEach(tx => {
    const sig = getTxTemplateSuggestionSignature(tx);
    if (!sig) return;
    if (dismissedSet.has(sig.sigKey)) return;
    if (isTxSuggestionAlreadyTemplate(sig)) return;

    let grp = groups.get(sig.sigKey);
    if (!grp) {
      grp = {
        ...sig,
        count: 0,
        latestDate: '',
        latestTx: tx,
        accountCounts: new Map(),
        tags: []
      };
      groups.set(sig.sigKey, grp);
    }
    grp.count += 1;
    const txDate = String(tx.date || '');
    if (!grp.latestDate || txDate >= grp.latestDate) {
      grp.latestDate = txDate;
      grp.latestTx = tx;
      if (Array.isArray(tx.tags) && tx.tags.length > 0) {
        grp.tags = [...tx.tags];
      }
    }
    const accKey = String(tx.accountId || '');
    if (accKey) {
      grp.accountCounts.set(accKey, (grp.accountCounts.get(accKey) || 0) + 1);
    }
  });

  const results = [];
  groups.forEach(grp => {
    if (grp.count < minCount) return;

    // Pilih rekening paling sering digunakan di kelompok transaksi ini
    let bestAccId = grp.latestTx?.accountId || accounts[0]?.id || '';
    let bestAccCount = -1;
    grp.accountCounts.forEach((cnt, accId) => {
      if (cnt > bestAccCount && accounts.some(a => a.id === accId && !a.isArchived)) {
        bestAccCount = cnt;
        bestAccId = accId;
      }
    });

    const accObj = accounts.find(a => a.id === bestAccId) || accounts[0];
    const toAccId = grp.type === 'transfer' ? (grp.latestTx?.toAccountId || '') : null;
    const toAccObj = toAccId ? accounts.find(a => a.id === toAccId) : null;
    const catObj = grp.categoryId ? categories.find(c => c.id === grp.categoryId) : null;

    const rawTitle = grp.baseNote || grp.subcategory || (catObj ? catObj.name : (grp.type === 'transfer' ? 'Transfer Rutin' : 'Transaksi Rutin'));
    const title = (typeof toSmartTitleCase === 'function' ? toSmartTitleCase(rawTitle) : rawTitle).slice(0, 50);

    results.push({
      sigKey: grp.sigKey,
      count: grp.count,
      latestDate: grp.latestDate,
      type: grp.type,
      amount: grp.amount,
      adminFee: grp.adminFee,
      accountId: accObj ? accObj.id : bestAccId,
      toAccountId: toAccId,
      categoryId: grp.categoryId,
      subcategory: grp.subcategory,
      tags: grp.tags,
      note: grp.baseNote ? (typeof toSmartTitleCase === 'function' ? toSmartTitleCase(grp.baseNote) : grp.baseNote) : '',
      splits: grp.splits,
      title,
      accName: accObj ? accObj.name : '-',
      catLabel: grp.type === 'transfer'
        ? `Transfer -> ${toAccObj ? toAccObj.name : '-'}`
        : (Array.isArray(grp.splits) && grp.splits.length >= 2
            ? `Split (${grp.splits.length} kategori)`
            : `${catObj ? catObj.name : '-'}${grp.subcategory ? ` (${grp.subcategory})` : ''}`)
    });
  });

  results.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return String(b.latestDate || '').localeCompare(String(a.latestDate || ''));
  });

  return results.slice(0, maxItems);
}

function acceptTxTemplateSuggestion(idx) {
  const sug = cachedTxTemplateSuggestions[idx];
  if (!sug) return;
  if (isTxSuggestionAlreadyTemplate(sug)) {
    renderTxTemplatesWidgets();
    return;
  }

  txTemplates.unshift({
    id: typeof generateUniqueTxId === 'function' ? generateUniqueTxId('tpl') : ('tpl-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
    name: sug.title,
    type: sug.type,
    accountId: sug.accountId,
    toAccountId: sug.type === 'transfer' ? sug.toAccountId : null,
    categoryId: sug.type === 'transfer' ? '' : sug.categoryId,
    subcategory: sug.type === 'transfer' ? '' : (sug.subcategory || ''),
    amount: sug.amount,
    adminFee: sug.type === 'transfer' ? (sug.adminFee || 0) : 0,
    tags: Array.isArray(sug.tags) ? [...sug.tags] : [],
    note: sug.note || sug.title,
    promptCustomParam: typeof txPreferences !== 'undefined'
      ? (txPreferences.promptCustomParamOnQuickTpl !== false)
      : true,
    splits: Array.isArray(sug.splits) && sug.splits.length >= 2 ? sug.splits.map(s => ({ ...s })) : undefined
  });

  persistState(true);
  renderTxTemplatesWidgets();
  if (typeof lucide !== 'undefined') lucide.createIcons();
  if (typeof showAppToast === 'function') {
    showAppToast(
      'Template Cepat Ditambahkan',
      `"${sug.title}" berhasil dibuat dari saran riwayat transaksi (${sug.count}x tercatat).`,
      { tone: 'emerald', duration: 4000 }
    );
  }
}

function dismissTxTemplateSuggestion(idx) {
  const sug = cachedTxTemplateSuggestions[idx];
  if (!sug || !sug.sigKey) return;
  if (typeof uiPrefs !== 'undefined') {
    const cur = Array.isArray(uiPrefs.dismissedTemplateSuggestions)
      ? [...uiPrefs.dismissedTemplateSuggestions]
      : [];
    if (!cur.includes(sug.sigKey)) {
      cur.push(sug.sigKey);
      uiPrefs.dismissedTemplateSuggestions = cur;
    }
  }
  persistState(true);
  renderTxTemplatesWidgets();
  if (typeof lucide !== 'undefined') lucide.createIcons();
  if (typeof showAppToast === 'function') {
    showAppToast(
      'Saran Diabaikan',
      `"${sug.title}" disimpan ke daftar Saran Diabaikan agar bisa dipulihkan kapan saja.`,
      { tone: 'slate', duration: 3500, dedupeKey: 'tpl-sug-dismissed' }
    );
  }
}

let cachedDismissedTemplateSuggestions = [];

function getDismissedTemplateSuggestionsCount() {
  const arr = Array.isArray(uiPrefs?.dismissedTemplateSuggestions)
    ? uiPrefs.dismissedTemplateSuggestions
    : [];
  const uniq = new Set(arr.map(k => String(k || '').trim()).filter(Boolean));
  return uniq.size;
}

function parseDismissedSuggestionKeyFallback(sigKey) {
  const rawKey = String(sigKey || '').trim();
  const parts = rawKey.split('|');
  const activeAccounts = Array.isArray(accounts) ? accounts.filter(a => !a.isArchived) : [];
  const defaultAcc = activeAccounts[0] || (Array.isArray(accounts) ? accounts[0] : null);
  const titleFormatter = (str) => (typeof toSmartTitleCase === 'function' ? toSmartTitleCase(str) : str);

  if (parts[0] === 'transfer' && parts.length >= 6) {
    const amt = Math.round(parseFloat(parts[1]) || 0);
    const fee = Math.round(parseFloat(parts[2]) || 0);
    const accId = (parts[3] || '').trim();
    const toAccId = (parts[4] || '').trim();
    const baseNote = parts.slice(5).join('|').trim();
    const accObj = (Array.isArray(accounts) ? accounts.find(a => a.id === accId) : null) || defaultAcc;
    const toAccObj = (Array.isArray(accounts) ? accounts.find(a => a.id === toAccId) : null);
    const rawTitle = baseNote || 'Transfer Rutin';
    const title = titleFormatter(rawTitle).slice(0, 50);
    const sigObj = {
      sigKey: rawKey,
      type: 'transfer',
      amount: amt,
      adminFee: fee,
      categoryId: '',
      subcategory: '',
      baseNote
    };
    return {
      ...sigObj,
      count: 0,
      latestDate: '',
      accountId: accObj ? accObj.id : accId,
      toAccountId: toAccObj ? toAccObj.id : toAccId,
      tags: [],
      note: baseNote ? titleFormatter(baseNote) : '',
      title,
      accName: accObj ? accObj.name : '-',
      catLabel: `Transfer -> ${toAccObj ? toAccObj.name : '-'}`,
      fromHistory: false,
      alreadyTemplate: isTxSuggestionAlreadyTemplate(sigObj)
    };
  }

  const tType = parts[0] === 'income' ? 'income' : 'expense';
  const amt = Math.round(parseFloat(parts[1]) || 0);
  const third = String(parts[2] || '').trim();

  if (third.startsWith('SPLIT:')) {
    const splitTokens = third.slice(6).split('+').filter(Boolean);
    const splits = splitTokens.map(tok => {
      const segs = tok.split(':');
      const sAmt = Math.round(parseFloat(segs.pop()) || 0);
      const sCatId = (segs.shift() || '').trim();
      const sSubNorm = segs.join(':').trim();
      const sCat = Array.isArray(categories) ? categories.find(c => c.id === sCatId) : null;
      const matchedSub = sCat && Array.isArray(sCat.subcategories)
        ? sCat.subcategories.find(sc => String(sc || '').trim().toLowerCase() === sSubNorm.toLowerCase())
        : null;
      return {
        categoryId: sCatId,
        subcategory: matchedSub || sSubNorm,
        amount: sAmt,
        note: ''
      };
    });
    const baseNote = parts.slice(3).join('|').trim();
    const firstCat = splits[0]?.categoryId && Array.isArray(categories)
      ? categories.find(c => c.id === splits[0].categoryId)
      : null;
    const rawTitle = baseNote || splits[0]?.subcategory || (firstCat ? firstCat.name : 'Transaksi Split');
    const title = titleFormatter(rawTitle).slice(0, 50);
    const sigObj = {
      sigKey: rawKey,
      type: tType,
      amount: amt,
      adminFee: 0,
      categoryId: splits[0]?.categoryId || '',
      subcategory: splits[0]?.subcategory || '',
      baseNote,
      splits
    };
    return {
      ...sigObj,
      count: 0,
      latestDate: '',
      accountId: defaultAcc ? defaultAcc.id : '',
      toAccountId: null,
      tags: [],
      note: baseNote ? titleFormatter(baseNote) : '',
      title,
      accName: defaultAcc ? defaultAcc.name : '-',
      catLabel: `Split (${splits.length} kategori)`,
      fromHistory: false,
      alreadyTemplate: isTxSuggestionAlreadyTemplate(sigObj)
    };
  }

  const catId = third;
  const subcatNorm = String(parts[3] || '').trim();
  const baseNote = parts.slice(4).join('|').trim();
  const catObj = Array.isArray(categories) ? categories.find(c => c.id === catId) : null;
  const matchedSub = catObj && Array.isArray(catObj.subcategories)
    ? catObj.subcategories.find(sc => String(sc || '').trim().toLowerCase() === subcatNorm.toLowerCase())
    : null;
  const subcategory = matchedSub || (subcatNorm ? titleFormatter(subcatNorm) : '');
  const rawTitle = baseNote || subcategory || (catObj ? catObj.name : 'Transaksi Rutin');
  const title = titleFormatter(rawTitle).slice(0, 50);
  const sigObj = {
    sigKey: rawKey,
    type: tType,
    amount: amt,
    adminFee: 0,
    categoryId: catId,
    subcategory,
    baseNote
  };
  return {
    ...sigObj,
    count: 0,
    latestDate: '',
    accountId: defaultAcc ? defaultAcc.id : '',
    toAccountId: null,
    tags: [],
    note: baseNote ? titleFormatter(baseNote) : '',
    title,
    accName: defaultAcc ? defaultAcc.name : '-',
    catLabel: `${catObj ? catObj.name : 'Kategori Terhapus'}${subcategory ? ` (${subcategory})` : ''}`,
    fromHistory: false,
    alreadyTemplate: isTxSuggestionAlreadyTemplate(sigObj)
  };
}

function computeDismissedTemplateSuggestions() {
  const rawArr = Array.isArray(uiPrefs?.dismissedTemplateSuggestions)
    ? uiPrefs.dismissedTemplateSuggestions
    : [];
  const orderedKeys = [];
  const seenKeys = new Set();
  for (let i = rawArr.length - 1; i >= 0; i--) {
    const k = String(rawArr[i] || '').trim();
    if (k && !seenKeys.has(k)) {
      seenKeys.add(k);
      orderedKeys.push(k);
    }
  }
  if (orderedKeys.length === 0) return [];

  const groups = new Map();
  const txList = Array.isArray(transactions) ? transactions : [];
  txList.forEach(tx => {
    const sig = getTxTemplateSuggestionSignature(tx);
    if (!sig || !seenKeys.has(sig.sigKey)) return;

    let grp = groups.get(sig.sigKey);
    if (!grp) {
      grp = {
        ...sig,
        count: 0,
        latestDate: '',
        latestTx: tx,
        accountCounts: new Map(),
        tags: []
      };
      groups.set(sig.sigKey, grp);
    }
    grp.count += 1;
    const txDate = String(tx.date || '');
    if (!grp.latestDate || txDate >= grp.latestDate) {
      grp.latestDate = txDate;
      grp.latestTx = tx;
      if (Array.isArray(tx.tags) && tx.tags.length > 0) {
        grp.tags = [...tx.tags];
      }
    }
    const accKey = String(tx.accountId || '');
    if (accKey) {
      grp.accountCounts.set(accKey, (grp.accountCounts.get(accKey) || 0) + 1);
    }
  });

  const activeAccounts = Array.isArray(accounts) ? accounts.filter(a => !a.isArchived) : [];
  const fallbackAcc = activeAccounts[0] || (Array.isArray(accounts) ? accounts[0] : null);

  return orderedKeys.map(sigKey => {
    const grp = groups.get(sigKey);
    if (!grp) {
      return parseDismissedSuggestionKeyFallback(sigKey);
    }

    let bestAccId = grp.latestTx?.accountId || (fallbackAcc ? fallbackAcc.id : '');
    let bestAccCount = -1;
    grp.accountCounts.forEach((cnt, accId) => {
      if (cnt > bestAccCount && accounts.some(a => a.id === accId && !a.isArchived)) {
        bestAccCount = cnt;
        bestAccId = accId;
      }
    });

    const accObj = accounts.find(a => a.id === bestAccId) || fallbackAcc;
    const toAccId = grp.type === 'transfer' ? (grp.latestTx?.toAccountId || '') : null;
    const toAccObj = toAccId ? accounts.find(a => a.id === toAccId) : null;
    const catObj = grp.categoryId ? categories.find(c => c.id === grp.categoryId) : null;

    const rawTitle = grp.baseNote || grp.subcategory || (catObj ? catObj.name : (grp.type === 'transfer' ? 'Transfer Rutin' : 'Transaksi Rutin'));
    const title = (typeof toSmartTitleCase === 'function' ? toSmartTitleCase(rawTitle) : rawTitle).slice(0, 50);

    return {
      sigKey: grp.sigKey,
      count: grp.count,
      latestDate: grp.latestDate,
      type: grp.type,
      amount: grp.amount,
      adminFee: grp.adminFee,
      accountId: accObj ? accObj.id : bestAccId,
      toAccountId: toAccId,
      categoryId: grp.categoryId,
      subcategory: grp.subcategory,
      tags: grp.tags,
      note: grp.baseNote ? (typeof toSmartTitleCase === 'function' ? toSmartTitleCase(grp.baseNote) : grp.baseNote) : '',
      splits: grp.splits,
      title,
      accName: accObj ? accObj.name : '-',
      catLabel: grp.type === 'transfer'
        ? `Transfer -> ${toAccObj ? toAccObj.name : '-'}`
        : (Array.isArray(grp.splits) && grp.splits.length >= 2
            ? `Split (${grp.splits.length} kategori)`
            : `${catObj ? catObj.name : '-'}${grp.subcategory ? ` (${grp.subcategory})` : ''}`),
      fromHistory: true,
      alreadyTemplate: isTxSuggestionAlreadyTemplate(grp)
    };
  });
}

function renderDismissedTemplateSuggestionsModal() {
  cachedDismissedTemplateSuggestions = computeDismissedTemplateSuggestions();
  const listEl = document.getElementById('dismissed-tpl-suggestions-list');
  const countBadge = document.getElementById('dismissed-tpl-suggestions-count-badge');
  const restoreAllBtn = document.getElementById('btn-restore-all-dismissed-sug');
  if (countBadge) countBadge.textContent = `${cachedDismissedTemplateSuggestions.length} Saran`;
  if (restoreAllBtn) restoreAllBtn.classList.toggle('hidden', cachedDismissedTemplateSuggestions.length === 0);
  if (!listEl) return;

  if (cachedDismissedTemplateSuggestions.length === 0) {
    listEl.innerHTML = `
      <div class="p-6 text-center space-y-2.5 border border-dashed border-slate-200 rounded-2xl bg-slate-50/70">
        <div class="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto">
          <i data-lucide="sparkles" class="w-5 h-5"></i>
        </div>
        <p class="text-xs sm:text-sm font-bold text-slate-800">Tidak ada saran template yang diabaikan</p>
        <p class="text-xs text-slate-500 max-w-sm mx-auto">Saran transaksi berulang yang Anda tutup dengan tombol silang (&times;) akan tersimpan di sini agar dapat diaktifkan kembali kapan saja.</p>
      </div>
    `;
    if (typeof lucide !== 'undefined') lucide.createIcons();
    return;
  }

  const fmtAmt = (v) => typeof formatMoneyDisplay === 'function' ? formatMoneyDisplay(v) : formatCurrency(v);
  listEl.innerHTML = cachedDismissedTemplateSuggestions.map((sug, idx) => {
    const typeLabel = sug.type === 'income' ? 'Pemasukan' : (sug.type === 'transfer' ? 'Transfer' : 'Pengeluaran');
    const typeBadgeCls = sug.type === 'income'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : (sug.type === 'transfer' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-rose-50 text-rose-700 border-rose-200');
    const amtColorCls = sug.type === 'income'
      ? 'text-emerald-700'
      : (sug.type === 'transfer' ? 'text-blue-700' : 'text-rose-700');
    const countLabel = sug.count > 0 ? `${sug.count}x tercatat` : 'Riwayat terhapus';

    return `
      <div class="p-3.5 rounded-xl bg-slate-50/75 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-xs sm:text-sm font-bold text-slate-900 truncate">${escapeHtml(sug.title)}</span>
            <span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${typeBadgeCls} shrink-0">${typeLabel}</span>
            <span class="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200/80 shrink-0">${countLabel}</span>
            ${sug.alreadyTemplate ? '<span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">Sudah Jadi Template</span>' : ''}
          </div>
          <div class="text-xs sm:text-sm font-extrabold tabular-nums ${amtColorCls}">${fmtAmt(sug.amount)}</div>
          <div class="text-[11px] text-slate-500 truncate">${escapeHtml(sug.accName)} • ${escapeHtml(sug.catLabel)}</div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0 flex-wrap">
          ${!sug.alreadyTemplate ? `
            <button type="button" onclick="acceptDismissedTemplateSuggestion(${idx})" class="h-8 px-2.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 transition whitespace-nowrap">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i> Jadikan Template
            </button>
          ` : ''}
          <button type="button" onclick="restoreDismissedTemplateSuggestion(${idx})" data-tooltip="${sug.count >= 2 && !sug.alreadyTemplate ? 'Kembalikan ke daftar saran aktif' : 'Hapus dari daftar diabaikan'}" class="h-8 px-2.5 rounded-lg bg-white hover:bg-amber-50 text-slate-700 hover:text-amber-800 border border-slate-200 hover:border-amber-200 text-[11px] font-semibold inline-flex items-center gap-1 transition whitespace-nowrap">
            <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i> ${sug.count >= 2 && !sug.alreadyTemplate ? 'Pulihkan ke Saran' : 'Hapus dari Daftar'}
          </button>
        </div>
      </div>
    `;
  }).join('');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function openDismissedTemplateSuggestionsModal() {
  renderDismissedTemplateSuggestionsModal();
  openModal('dismissed-tpl-suggestions-modal');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function removeSigKeyFromDismissedSuggestions(sigKey) {
  if (typeof uiPrefs === 'undefined') return;
  const cur = Array.isArray(uiPrefs.dismissedTemplateSuggestions)
    ? uiPrefs.dismissedTemplateSuggestions
    : [];
  uiPrefs.dismissedTemplateSuggestions = cur.filter(k => String(k || '').trim() !== sigKey);
}

function acceptDismissedTemplateSuggestion(idx) {
  const sug = cachedDismissedTemplateSuggestions[idx];
  if (!sug || !sug.sigKey) return;

  removeSigKeyFromDismissedSuggestions(sug.sigKey);

  let created = false;
  if (!isTxSuggestionAlreadyTemplate(sug)) {
    const activeAccounts = Array.isArray(accounts) ? accounts.filter(a => !a.isArchived) : [];
    const fallbackAccId = activeAccounts[0]?.id || accounts[0]?.id || '';
    const resolvedAccId = accounts.some(a => a.id === sug.accountId && !a.isArchived)
      ? sug.accountId
      : (accounts.some(a => a.id === sug.accountId) ? sug.accountId : fallbackAccId);
    let resolvedToAccId = null;
    if (sug.type === 'transfer') {
      resolvedToAccId = accounts.some(a => a.id === sug.toAccountId)
        ? sug.toAccountId
        : (activeAccounts.find(a => a.id !== resolvedAccId)?.id || accounts.find(a => a.id !== resolvedAccId)?.id || null);
    }

    txTemplates.unshift({
      id: typeof generateUniqueTxId === 'function' ? generateUniqueTxId('tpl') : ('tpl-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
      name: sug.title,
      type: sug.type,
      accountId: resolvedAccId,
      toAccountId: sug.type === 'transfer' ? resolvedToAccId : null,
      categoryId: sug.type === 'transfer' ? '' : sug.categoryId,
      subcategory: sug.type === 'transfer' ? '' : (sug.subcategory || ''),
      amount: sug.amount,
      adminFee: sug.type === 'transfer' ? (sug.adminFee || 0) : 0,
      tags: Array.isArray(sug.tags) ? [...sug.tags] : [],
      note: sug.note || sug.title,
      promptCustomParam: typeof txPreferences !== 'undefined'
        ? (txPreferences.promptCustomParamOnQuickTpl !== false)
        : true,
      splits: Array.isArray(sug.splits) && sug.splits.length >= 2 ? sug.splits.map(s => ({ ...s })) : undefined
    });
    created = true;
  }

  persistState(true);
  renderTxTemplatesWidgets();
  renderDismissedTemplateSuggestionsModal();
  if (typeof lucide !== 'undefined') lucide.createIcons();
  if (typeof showAppToast === 'function') {
    showAppToast(
      created ? 'Template Cepat Diaktifkan' : 'Template Sudah Ada',
      created
        ? `"${sug.title}" berhasil diaktifkan kembali sebagai Template Cepat.`
        : `"${sug.title}" sudah terdaftar di Template Cepat Anda.`,
      { tone: 'emerald', duration: 3800 }
    );
  }
}

function restoreDismissedTemplateSuggestion(idx) {
  const sug = cachedDismissedTemplateSuggestions[idx];
  if (!sug || !sug.sigKey) return;

  removeSigKeyFromDismissedSuggestions(sug.sigKey);
  persistState(true);
  renderTxTemplatesWidgets();
  renderDismissedTemplateSuggestionsModal();
  if (typeof lucide !== 'undefined') lucide.createIcons();

  if (typeof showAppToast === 'function') {
    const backToSuggestions = sug.count >= 2 && !sug.alreadyTemplate;
    showAppToast(
      backToSuggestions ? 'Saran Dipulihkan' : 'Dihapus dari Diabaikan',
      backToSuggestions
        ? `"${sug.title}" dikembalikan ke daftar Saran Template.`
        : `"${sug.title}" dihapus dari daftar saran yang diabaikan.`,
      { tone: 'amber', duration: 3400 }
    );
  }
}

async function restoreAllDismissedTemplateSuggestions() {
  const total = getDismissedTemplateSuggestionsCount();
  if (total === 0) return;

  const doClear = () => {
    if (typeof uiPrefs !== 'undefined') {
      uiPrefs.dismissedTemplateSuggestions = [];
    }
    persistState(true);
    renderTxTemplatesWidgets();
    renderDismissedTemplateSuggestionsModal();
    if (typeof lucide !== 'undefined') lucide.createIcons();
    if (typeof showAppToast === 'function') {
      showAppToast(
        'Semua Saran Dipulihkan',
        `${total} saran template telah dipulihkan dari daftar yang diabaikan.`,
        { tone: 'emerald', duration: 3400 }
      );
    }
  };

  if (typeof showAppConfirm === 'function') {
    const ok = await showAppConfirm(
      `Pulihkan semua (${total}) saran template yang diabaikan? Saran transaksi yang masih relevan akan muncul kembali di panel Saran Template.`,
      'Pulihkan Saran Template'
    );
    if (ok) doClear();
  } else {
    doClear();
  }
}

function renderTxTemplateSuggestionsPanel(suggestions) {
  const panel = document.getElementById('settings-template-suggestions');
  if (!panel) return;
  if (!Array.isArray(suggestions) || suggestions.length === 0) {
    panel.classList.add('hidden');
    panel.innerHTML = '';
    return;
  }

  const fmtAmt = (v) => typeof formatMoneyDisplay === 'function' ? formatMoneyDisplay(v) : formatCurrency(v);
  panel.classList.remove('hidden');
  panel.innerHTML = `
    <div class="p-3.5 sm:p-4 rounded-xl border border-amber-200/80 bg-amber-50/50 space-y-3">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2 min-w-0">
          <div class="p-1.5 rounded-lg bg-amber-100/80 text-amber-700 shrink-0">
            <i data-lucide="sparkles" class="w-4 h-4"></i>
          </div>
          <div class="min-w-0">
            <h4 class="text-xs sm:text-sm font-bold text-slate-900">Saran Template dari Riwayat Transaksi</h4>
            <p class="text-[11px] text-slate-500">Terdeteksi transaksi berulang dengan nominal, kategori, dan catatan yang sama.</p>
          </div>
        </div>
        <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 shrink-0">${suggestions.length} Saran</span>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        ${suggestions.map((sug, idx) => `
          <div class="p-3 rounded-xl bg-white border border-amber-200/70 flex items-center justify-between gap-2.5 shadow-2xs">
            <div class="min-w-0 flex-1 space-y-0.5">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="text-xs font-bold text-slate-900 truncate">${escapeHtml(sug.title)}</span>
                <span class="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200/80 shrink-0">${sug.count}x tercatat</span>
              </div>
              <div class="text-xs font-extrabold ${sug.type === 'income' ? 'text-emerald-700' : (sug.type === 'transfer' ? 'text-blue-700' : 'text-rose-700')}">${fmtAmt(sug.amount)}</div>
              <div class="text-[11px] text-slate-500 truncate">${escapeHtml(sug.accName)} • ${escapeHtml(sug.catLabel)}</div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" onclick="acceptTxTemplateSuggestion(${idx})" class="h-8 px-2.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 transition whitespace-nowrap">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i> Jadikan Template
              </button>
              <button type="button" onclick="dismissTxTemplateSuggestion(${idx})" data-tooltip="Abaikan saran ini" aria-label="Abaikan saran" class="w-8 h-8 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-500 hover:text-slate-700 border border-slate-200 inline-flex items-center justify-center transition shrink-0">
                <i data-lucide="x" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

let isQuickTplExpanded = false;

function toggleQuickTemplatesExpanded() {
  isQuickTplExpanded = !isQuickTplExpanded;
  renderTxTemplatesWidgets();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function renderTxTemplatesWidgets() {
  const badge = document.getElementById('badge-tpl-count-header');
  if (badge) badge.textContent = `${txTemplates.length} Template`;

  const dashCountBadge = document.getElementById('dash-quick-tpl-count');
  if (dashCountBadge) {
    dashCountBadge.textContent = String(txTemplates.length);
    dashCountBadge.classList.toggle('hidden', txTemplates.length === 0);
  }

  const dismissedCount = getDismissedTemplateSuggestionsCount();
  [
    { btnId: 'btn-dismissed-tpl-suggestions', badgeId: 'badge-dismissed-tpl-count' },
    { btnId: 'btn-dash-dismissed-tpl-suggestions', badgeId: 'badge-dash-dismissed-tpl-count' },
    { btnId: 'btn-tx-dismissed-tpl-suggestions', badgeId: 'badge-tx-dismissed-tpl-count' }
  ].forEach(({ btnId, badgeId }) => {
    const btnEl = document.getElementById(btnId);
    const cntEl = document.getElementById(badgeId);
    if (btnEl) btnEl.classList.toggle('hidden', dismissedCount === 0);
    if (cntEl) cntEl.textContent = String(dismissedCount);
  });

  cachedTxTemplateSuggestions = computeTxTemplateSuggestions(2, 4);

  const renderQuickChip = (tpl, compact = false) => {
    const colorCls = 'border-slate-200/90 bg-slate-50/80 text-slate-700 hover:bg-slate-100 hover:border-slate-300';
    const dotCls = tpl.type === 'income'
      ? 'bg-emerald-500/80'
      : (tpl.type === 'transfer' ? 'bg-sky-500/80' : 'bg-rose-400/80');
    const fmtAmt = (v) => typeof formatMoneyDisplay === 'function' ? formatMoneyDisplay(v) : formatCurrency(v);
    const amtText = tpl.amount > 0 ? ` • ${fmtAmt(tpl.amount)}` : '';
    return `
      <div class="inline-flex items-stretch max-w-full rounded-xl border ${colorCls} transition overflow-hidden shadow-2xs">
        <button type="button" onclick="applyTxTemplate('${tpl.id}', false)" class="px-2.5 py-1.5 text-[11px] font-semibold flex items-center gap-1.5 min-w-0 text-left">
          <span class="w-1.5 h-1.5 rounded-full ${dotCls} shrink-0"></span>
          <span class="truncate">${escapeHtml(tpl.name)}${compact ? '' : amtText}</span>
        </button>
        ${tpl.amount > 0 ? `
          <button type="button" onclick="applyTxTemplate('${tpl.id}', true)" data-tooltip="Catat langsung hari ini (${fmtAmt(tpl.amount)})" class="px-2.5 py-1.5 border-l border-slate-200/80 bg-white hover:bg-emerald-600 hover:text-white text-[10px] font-bold text-slate-600 transition tabular-nums shrink-0 inline-flex items-center">
            +1
          </button>
        ` : ''}
      </div>
    `;
  };

  const renderSuggestionQuickChip = (sug, idx) => {
    const fmtAmt = (v) => typeof formatMoneyDisplay === 'function' ? formatMoneyDisplay(v) : formatCurrency(v);
    return `
      <div class="inline-flex items-stretch max-w-full rounded-xl border border-dashed border-amber-300 bg-amber-50/80 text-amber-900 overflow-hidden shadow-2xs">
        <button type="button" onclick="acceptTxTemplateSuggestion(${idx})" data-tooltip="Klik untuk simpan sebagai Template Cepat (${sug.count}x tercatat)" class="px-2.5 py-1.5 text-[11px] font-semibold inline-flex items-center gap-1.5 min-w-0 hover:bg-amber-100/80 transition text-left">
          <i data-lucide="sparkles" class="w-3 h-3 text-amber-600 shrink-0"></i>
          <span class="truncate">Saran: ${escapeHtml(sug.title)} • ${fmtAmt(sug.amount)} (${sug.count}x)</span>
          <span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold shrink-0">+ Simpan</span>
        </button>
        <button type="button" onclick="dismissTxTemplateSuggestion(${idx})" data-tooltip="Abaikan saran" aria-label="Abaikan saran" class="px-2 py-1.5 border-l border-amber-200/80 text-amber-700 hover:bg-amber-100 transition inline-flex items-center justify-center shrink-0">
          <i data-lucide="x" class="w-3 h-3"></i>
        </button>
      </div>
    `;
  };

  const quickSugHtml = cachedTxTemplateSuggestions.slice(0, 2).map((sug, idx) => renderSuggestionQuickChip(sug, idx)).join('');
  const MAX_COLLAPSED_QUICK_CHIPS = 8;
  const visibleTemplates = (isQuickTplExpanded || txTemplates.length <= MAX_COLLAPSED_QUICK_CHIPS)
    ? txTemplates
    : txTemplates.slice(0, MAX_COLLAPSED_QUICK_CHIPS);
  const hiddenTplCount = Math.max(0, txTemplates.length - visibleTemplates.length);
  const toggleMoreBtnHtml = txTemplates.length > MAX_COLLAPSED_QUICK_CHIPS
    ? `<button type="button" onclick="toggleQuickTemplatesExpanded()" class="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-bold text-emerald-700 inline-flex items-center gap-1 transition whitespace-nowrap">
        <i data-lucide="${isQuickTplExpanded ? 'chevron-up' : 'chevron-down'}" class="w-3.5 h-3.5"></i>
        <span>${isQuickTplExpanded ? 'Ringkas' : `+${hiddenTplCount} Lainnya`}</span>
      </button>`
    : '';

  ['dash-quick-templates', 'tx-quick-templates-bar'].forEach(elId => {
    const container = document.getElementById(elId);
    if (!container) return;
    if (txTemplates.length === 0 && !quickSugHtml) {
      container.innerHTML = `<span class="text-[11px] text-slate-400 italic">Belum ada template cepat. Klik "+ Template" atau "Simpan Template" saat mencatat transaksi.</span>`;
    } else {
      const tplHtml = visibleTemplates.map(tpl => renderQuickChip(tpl, false)).join('');
      container.innerHTML = tplHtml + toggleMoreBtnHtml + quickSugHtml;
    }
  });

  const modalStripWrap = document.getElementById('tx-modal-templates-wrap');
  const modalStrip = document.getElementById('tx-modal-templates-strip');
  if (modalStripWrap && modalStrip) {
    if (txTemplates.length === 0) {
      modalStripWrap.classList.add('hidden');
      modalStrip.innerHTML = '';
    } else {
      modalStripWrap.classList.remove('hidden');
      modalStrip.innerHTML = txTemplates.map(tpl => `
        <button type="button" onclick="applyTxTemplate('${tpl.id}', false)" class="px-2.5 py-1 max-w-full rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 hover:border-emerald-300 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1 transition min-w-0">
          <i data-lucide="zap" class="w-3 h-3 text-amber-500 shrink-0"></i>
          <span class="truncate">${escapeHtml(tpl.name)}</span>
        </button>
      `).join('');
    }
  }

  renderTxTemplateSuggestionsPanel(cachedTxTemplateSuggestions);

  const dismissedModal = document.getElementById('dismissed-tpl-suggestions-modal');
  if (dismissedModal && !dismissedModal.classList.contains('hidden')) {
    renderDismissedTemplateSuggestionsModal();
  }

  const settingsList = document.getElementById('settings-templates-list');
  if (settingsList) {
    if (txTemplates.length === 0) {
      settingsList.innerHTML = `
        <div class="col-span-full p-5 sm:p-6 text-center space-y-3 border border-dashed border-slate-200 rounded-xl bg-slate-50/70">
          <div class="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto">
            <i data-lucide="zap" class="w-5 h-5"></i>
          </div>
          <div class="space-y-1">
            <p class="text-xs sm:text-sm font-bold text-slate-800">Belum ada Template Transaksi Cepat</p>
            <p class="text-xs text-slate-500 max-w-md mx-auto">Simpan transaksi rutin harian seperti kopi pagi, isi bensin, atau parkir agar bisa dicatat ulang dalam 1 klik langsung dari Dashboard.</p>
          </div>
          <div class="max-w-md mx-auto p-3 rounded-xl bg-white border border-slate-200 text-left text-[11px] text-slate-600 space-y-1 shadow-2xs">
            <span class="text-[10px] font-bold uppercase tracking-wider text-amber-600 block">Contoh Pengisian</span>
            <div>• Nama Template: <strong>Kopi Pagi</strong> • Nominal: <code>Rp 25.000</code></div>
            <div>• Rekening: <strong>GoPay / OVO</strong> &rarr; Sekali klik tombol <strong>+1</strong>, langsung tercatat!</div>
          </div>
          <div class="pt-1">
            <button type="button" onclick="openTxTemplateModal()" class="h-8 px-3.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition">
              <i data-lucide="plus" class="w-3.5 h-3.5"></i> Buat Template Pertama
            </button>
          </div>
        </div>
      `;
    } else {
      settingsList.innerHTML = txTemplates.map(tpl => {
        const accName = accounts.find(a => a.id === tpl.accountId)?.name || '-';
        const catName = tpl.type === 'transfer'
          ? `Transfer -> ${accounts.find(a => a.id === tpl.toAccountId)?.name || '-'}`
          : (Array.isArray(tpl.splits) && tpl.splits.length >= 2
              ? `Split (${tpl.splits.length} kategori)`
              : (categories.find(c => c.id === tpl.categoryId)?.name || '-'));
        const typeLabel = tpl.type === 'income' ? 'Pemasukan' : (tpl.type === 'transfer' ? 'Transfer' : 'Pengeluaran');
        const typeBadge = tpl.type === 'income' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : (tpl.type === 'transfer' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-rose-50 text-rose-700 border-rose-200');
        const fmtAmt = typeof formatMoneyDisplay === 'function' ? formatMoneyDisplay(tpl.amount) : formatCurrency(tpl.amount);
        const isSingleCatNonTransfer = tpl.type !== 'transfer' && !(Array.isArray(tpl.splits) && tpl.splits.length >= 2);
        const paramConfig = isSingleCatNonTransfer && typeof getCustomParamConfigForTx === 'function'
          ? getCustomParamConfigForTx(tpl.categoryId, tpl.subcategory)
          : null;
        const paramPromptEnabled = paramConfig ? isTemplateCustomParamPromptEnabled(tpl) : false;
        return `
          <div class="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-between space-y-3">
            <div class="space-y-1.5">
              <div class="flex items-start justify-between gap-2">
                <h4 class="font-bold text-slate-900 text-sm truncate">${escapeHtml(tpl.name)}</h4>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${typeBadge}">${typeLabel}</span>
              </div>
              <div class="text-xs font-extrabold text-slate-800">${tpl.amount > 0 ? fmtAmt : '<span class="text-slate-400 font-normal">Nominal fleksibel</span>'}</div>
              <div class="text-[11px] text-slate-500">${escapeHtml(accName)} • ${escapeHtml(catName)}${tpl.subcategory ? ` (${escapeHtml(tpl.subcategory)})` : ''}</div>
              ${Array.isArray(tpl.tags) && tpl.tags.length > 0 ? `
                <div class="flex flex-wrap gap-1 pt-0.5">
                  ${tpl.tags.map(tg => `<span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold">#${escapeHtml(tg)}</span>`).join('')}
                </div>
              ` : ''}
            </div>
            <div class="flex items-center justify-between gap-1.5 pt-2.5 border-t border-slate-200/70">
              <div class="flex items-center gap-1.5">
                <button type="button" onclick="applyTxTemplate('${tpl.id}', false)" class="h-8 px-2.5 inline-flex items-center justify-center rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold transition whitespace-nowrap">Pakai</button>
                ${tpl.amount > 0 ? `<button type="button" onclick="applyTxTemplate('${tpl.id}', true)" class="h-8 px-2.5 inline-flex items-center justify-center rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-semibold transition whitespace-nowrap shadow-2xs">Catat +1</button>` : ''}
              </div>
              <div class="flex items-center gap-1.5">
                ${paramConfig ? `
                  <button type="button" onclick="toggleTemplateCustomParamPrompt('${tpl.id}')" data-tooltip="${paramPromptEnabled ? 'Pop-up Parameter Kustom: Aktif (Klik untuk simpan langsung tanpa pop-up)' : 'Pop-up Parameter Kustom: Nonaktif (Klik untuk aktifkan pop-up parameter)'}" aria-label="${paramPromptEnabled ? 'Pop-up Parameter Kustom Aktif' : 'Pop-up Parameter Kustom Nonaktif'}" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border transition shrink-0 ${
                    paramPromptEnabled
                      ? 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 hover:border-indigo-300'
                      : 'border-slate-200 bg-white text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                  }">
                    <i data-lucide="sliders" class="w-4 h-4"></i>
                  </button>
                ` : ''}
                <button type="button" onclick="openTxTemplateModal('${tpl.id}')" data-tooltip="Ubah template" aria-label="Ubah template" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 transition shrink-0">
                  <i data-lucide="edit-3" class="w-4 h-4"></i>
                </button>
                <button type="button" onclick="deleteTxTemplate('${tpl.id}')" data-tooltip="Hapus template" aria-label="Hapus template" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition shrink-0">
                  <i data-lucide="trash-2" class="w-4 h-4"></i>
                </button>
              </div>
            </div>
          </div>
        `;
      }).join('');
    }
  }
  applyTemplatesCollapseUI();
}

// ==================== 4. REKONSILIASI / PENYESUAIAN SALDO CEPAT ====================
const RECONCILE_DENOMINATIONS = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100];
let reconcileDenomCounts = {};
let isReconcileDenomOpen = false;

function resetReconcileDenomCounts(updateBalance = true) {
  reconcileDenomCounts = {};
  RECONCILE_DENOMINATIONS.forEach(d => { reconcileDenomCounts[d] = 0; });
  renderReconcileDenomRows();
  if (updateBalance) {
    setVal('reconcile-actual-balance', '0');
    updateReconcileDiffPreview();
  }
}

function toggleReconcileDenomPanel(forceState = null) {
  isReconcileDenomOpen = forceState !== null ? Boolean(forceState) : !isReconcileDenomOpen;
  const panel = document.getElementById('reconcile-denom-panel');
  const btn = document.getElementById('btn-toggle-denom-calc');
  if (panel) panel.classList.toggle('hidden', !isReconcileDenomOpen);
  if (btn) {
    btn.className = isReconcileDenomOpen
      ? 'h-7 px-2.5 rounded-lg bg-amber-600 text-white border border-amber-600 text-[11px] font-bold inline-flex items-center gap-1 transition whitespace-nowrap shadow-xs'
      : 'h-7 px-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold inline-flex items-center gap-1 transition whitespace-nowrap';
  }
  if (isReconcileDenomOpen) {
    renderReconcileDenomRows();
  }
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function getReconcileDenomTotal() {
  return RECONCILE_DENOMINATIONS.reduce((sum, d) => {
    const qty = Math.max(0, parseInt(reconcileDenomCounts[d], 10) || 0);
    return sum + (d * qty);
  }, 0);
}

function syncReconcileDenomTotalToActual() {
  const total = getReconcileDenomTotal();
  setText('reconcile-denom-total', formatCurrency(total));
  setVal('reconcile-actual-balance', total > 0 ? formatNumberWithDots(total) : '0');
  updateReconcileDiffPreview();
}

function onReconcileDenomQtyChange(denom, rawVal) {
  const cleaned = String(rawVal || '').replace(/\D/g, '');
  const qty = cleaned === '' ? 0 : Math.min(999999, Math.max(0, parseInt(cleaned, 10) || 0));
  reconcileDenomCounts[denom] = qty;
  const subEl = document.getElementById(`rec-denom-sub-${denom}`);
  if (subEl) subEl.textContent = formatCurrency(denom * qty);
  syncReconcileDenomTotalToActual();
}

function stepReconcileDenomQty(denom, delta) {
  const cur = Math.max(0, parseInt(reconcileDenomCounts[denom], 10) || 0);
  const next = Math.max(0, Math.min(999999, cur + delta));
  reconcileDenomCounts[denom] = next;
  const inp = document.getElementById(`rec-denom-qty-${denom}`);
  if (inp) inp.value = next > 0 ? String(next) : '';
  const subEl = document.getElementById(`rec-denom-sub-${denom}`);
  if (subEl) subEl.textContent = formatCurrency(denom * next);
  syncReconcileDenomTotalToActual();
}

function renderReconcileDenomRows() {
  const container = document.getElementById('reconcile-denom-rows');
  if (!container) return;
  container.innerHTML = RECONCILE_DENOMINATIONS.map(d => {
    const qty = Math.max(0, parseInt(reconcileDenomCounts[d], 10) || 0);
    const label = 'Rp ' + d.toLocaleString('id-ID');
    const subVal = d * qty;
    return `
      <div class="flex items-center justify-between gap-1.5 bg-white border border-amber-200/80 rounded-lg px-2 py-1.5">
        <div class="min-w-0">
          <div class="text-[11px] font-bold text-slate-800 whitespace-nowrap">${label}</div>
          <div id="rec-denom-sub-${d}" class="text-[10px] font-semibold text-emerald-700 truncate">${formatCurrency(subVal)}</div>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" onclick="stepReconcileDenomQty(${d}, -1)" aria-label="Kurangi ${label}" class="w-6 h-7 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs inline-flex items-center justify-center">-</button>
          <input type="text" inputmode="numeric" id="rec-denom-qty-${d}" value="${qty > 0 ? qty : ''}" placeholder="0" oninput="onReconcileDenomQtyChange(${d}, this.value)" class="w-12 h-7 px-1 text-center border border-slate-300 rounded-md text-xs font-bold text-slate-900 bg-white outline-none focus:ring-2 focus:ring-amber-500" />
          <button type="button" onclick="stepReconcileDenomQty(${d}, 1)" aria-label="Tambah ${label}" class="w-6 h-7 rounded-md bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-xs inline-flex items-center justify-center">+</button>
        </div>
      </div>
    `;
  }).join('');
  setText('reconcile-denom-total', formatCurrency(getReconcileDenomTotal()));
}

function openReconcileModal(accId) {
  const acc = accounts.find(a => a.id === accId);
  if (!acc) return;

  const currentBal = getAccountCurrentBalance(acc.id);
  setVal('rec-acc-id', acc.id);
  setText('reconcile-account-name', `${acc.name} (${acc.type})`);
  setText('reconcile-app-balance', typeof formatMoneyDisplay === 'function' ? formatMoneyDisplay(currentBal) : formatCurrency(currentBal));
  resetReconcileDenomCounts(false);
  toggleReconcileDenomPanel(false);
  setVal('reconcile-actual-balance', currentBal >= 0 ? formatNumberWithDots(currentBal) : '0');
  setVal('reconcile-note', `Penyesuaian Saldo ${acc.name}`);
  updateReconcileDiffPreview();

  openModal('reconcile-account-modal');
  if (typeof setupMoneyInputsForNumpad === 'function') setupMoneyInputsForNumpad();
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function updateReconcileDiffPreview() {
  const accId = document.getElementById('rec-acc-id')?.value;
  const currentBal = getAccountCurrentBalance(accId);
  const actualVal = parseDotsNumber(document.getElementById('reconcile-actual-balance')?.value);
  const diff = actualVal - currentBal;

  const previewEl = document.getElementById('reconcile-diff-preview');
  const submitBtn = document.getElementById('btn-reconcile-submit');
  if (!previewEl) return;

  if (Math.abs(diff) < 1) {
    previewEl.className = 'p-3 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold';
    previewEl.textContent = 'Saldo aplikasi sudah sesuai dengan saldo aktual (selisih Rp 0). Anda tetap dapat menyimpan catatan audit ini ke Riwayat Rekonsiliasi.';
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Catat Sudah Sesuai (Rp 0)';
    }
  } else if (diff > 0) {
    previewEl.className = 'p-3 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-900 text-xs';
    previewEl.innerHTML = `Selisih <strong>+${formatCurrency(diff)}</strong>. Sistem akan mencatat transaksi <strong>Pemasukan (Penyesuaian Saldo)</strong> agar saldo cocok.`;
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Sesuaikan Saldo';
    }
  } else {
    const absDiff = Math.abs(diff);
    previewEl.className = 'p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 text-xs';
    previewEl.innerHTML = `Selisih <strong>-${formatCurrency(absDiff)}</strong>. Sistem akan mencatat transaksi <strong>Pengeluaran (Penyesuaian Saldo)</strong> agar saldo cocok.`;
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Sesuaikan Saldo';
    }
  }
}

function executeReconcileAccount(e) {
  e.preventDefault();
  const accId = document.getElementById('rec-acc-id')?.value;
  const acc = accounts.find(a => a.id === accId);
  if (!acc) return;

  const currentBal = getAccountCurrentBalance(acc.id);
  const actualVal = parseDotsNumber(document.getElementById('reconcile-actual-balance')?.value);
  const diff = actualVal - currentBal;
  const isMatched = Math.abs(diff) < 1;

  const noteInput = (document.getElementById('reconcile-note')?.value || '').trim();
  const finalReconcileNote = noteInput
    ? toSmartTitleCase(noteInput)
    : (isMatched ? `Audit Saldo Sesuai (${acc.name})` : `Penyesuaian Saldo ${acc.name}`);

  let txId = null;
  let budgetImpact = null;
  if (!isMatched) {
    const isIncome = diff > 0;
    const absAmount = Math.abs(diff);
    const txType = isIncome ? 'income' : 'expense';
    const cat = ensureCategoryForSystemAction('Penyesuaian Saldo', txType, 'dynamic', 'Rekonsiliasi');
    const nowTs = Date.now();
    txId = typeof generateUniqueTxId === 'function'
      ? generateUniqueTxId()
      : ('tx-' + nowTs + '-' + Math.random().toString(36).slice(2, 6));

    const recTx = {
      id: txId,
      type: txType,
      amount: absAmount,
      adminFee: 0,
      date: getLocalDateStr(),
      accountId: acc.id,
      toAccountId: null,
      categoryId: cat.id,
      subcategory: 'Rekonsiliasi',
      tags: ['Rekonsiliasi'],
      note: finalReconcileNote,
      createdAt: nowTs,
      updatedAt: new Date(nowTs).toISOString()
    };
    if (typeof evaluateTransactionBudgetImpact === 'function') {
      budgetImpact = evaluateTransactionBudgetImpact(recTx, null);
    }
    transactions.unshift(recTx);
  }

  if (!Array.isArray(reconcileLogs)) reconcileLogs = [];
  reconcileLogs.unshift({
    id: 'reclog-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    timestamp: new Date().toISOString(),
    date: getLocalDateStr(),
    accountId: acc.id,
    accountName: acc.name,
    accountType: acc.type,
    systemBalance: currentBal,
    actualBalance: actualVal,
    diff: isMatched ? 0 : diff,
    note: finalReconcileNote,
    txId
  });

  if (typeof clearWeeklyReconcileDeferred === 'function') {
    clearWeeklyReconcileDeferred();
  } else {
    try { localStorage.removeItem('vf_reconcile_notif_deferred_date'); } catch (_) {}
  }
  try {
    localStorage.setItem('vf_reconcile_notif_last_date', getLocalDateStr());
  } catch (_) {}

  persistState(true);
  closeModal('reconcile-account-modal');
  renderAll();
  if (budgetImpact && typeof dispatchBudgetNotifications === 'function') {
    dispatchBudgetNotifications(budgetImpact);
  }
  if (typeof DesktopBridge !== 'undefined' && DesktopBridge.getActiveTrayMode?.() === 'balances') {
    DesktopBridge.renderTrayBalancesPopup();
  }
  showAppToast(
    isMatched ? 'Audit Saldo Tercatat' : 'Rekonsiliasi Saldo Berhasil',
    isMatched
      ? `Saldo ${acc.name} terkonfirmasi sesuai (${formatCurrency(actualVal)}).`
      : `Saldo ${acc.name} disesuaikan menjadi ${formatCurrency(actualVal)}.`,
    { tone: 'emerald', duration: 5000 }
  );
}

function openReconcileHistoryModal(filterAccId = 'ALL') {
  const selectEl = document.getElementById('rec-history-account-filter');
  if (selectEl) {
    const accMap = new Map();
    accounts.forEach(a => accMap.set(a.id, `${a.name} (${a.type})`));
    (reconcileLogs || []).forEach(l => {
      if (l.accountId && !accMap.has(l.accountId)) {
        accMap.set(l.accountId, `${l.accountName || 'Rekening'}`);
      }
    });
    selectEl.innerHTML = `<option value="ALL">Semua Rekening</option>` +
      Array.from(accMap.entries()).map(([id, label]) => `<option value="${escapeHtml(id)}">${escapeHtml(label)}</option>`).join('');
    selectEl.value = (filterAccId && accMap.has(filterAccId)) ? filterAccId : 'ALL';
    if (typeof syncSearchableSelectDisplay === 'function') syncSearchableSelectDisplay('rec-history-account-filter');
  }
  renderReconcileHistoryModal();
  openModal('reconcile-history-modal');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function renderReconcileHistoryModal() {
  const listEl = document.getElementById('rec-history-list');
  const summaryEl = document.getElementById('rec-history-summary');
  const btnClear = document.getElementById('btn-rec-history-clear');
  const filterAcc = document.getElementById('rec-history-account-filter')?.value || 'ALL';
  if (!listEl) return;

  const allLogs = Array.isArray(reconcileLogs) ? reconcileLogs : [];
  const filtered = filterAcc === 'ALL'
    ? allLogs
    : allLogs.filter(l => l.accountId === filterAcc);

  if (btnClear) btnClear.disabled = allLogs.length === 0;

  const matchedCount = filtered.filter(l => Math.abs(parseFloat(l.diff) || 0) < 1).length;
  const adjustedCount = filtered.length - matchedCount;
  if (summaryEl) {
    summaryEl.textContent = filtered.length > 0
      ? `${filtered.length} catatan audit (${matchedCount} sesuai • ${adjustedCount} penyesuaian saldo)`
      : 'Belum ada riwayat log rekonsiliasi.';
  }

  if (filtered.length === 0) {
    listEl.innerHTML = `
      <div class="py-12 text-center space-y-2">
        <div class="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
          <i data-lucide="clipboard-check" class="w-6 h-6"></i>
        </div>
        <p class="text-sm font-bold text-slate-600">Belum ada log rekonsiliasi</p>
        <p class="text-xs text-slate-400">Setiap kali Anda melakukan rekonsiliasi saldo di menu Pengaturan → Rekening, jejak auditnya akan otomatis tercatat di sini.</p>
      </div>
    `;
    if (typeof lucide !== 'undefined') lucide.createIcons();
    return;
  }

  const isMasked = typeof isGlobalPrivacyActive === 'function' ? isGlobalPrivacyActive() : false;

  listEl.innerHTML = filtered.map(log => {
    const dt = log.timestamp ? new Date(log.timestamp) : parseLocalDate(log.date);
    const dateTimeLabel = !isNaN(dt.getTime())
      ? dt.toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      : (log.date || '-');
    const diff = parseFloat(log.diff) || 0;
    const isZero = Math.abs(diff) < 1;

    let diffBadge = '';
    if (isZero) {
      diffBadge = `<span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">Sesuai (Rp 0)</span>`;
    } else if (diff > 0) {
      diffBadge = `<span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200 whitespace-nowrap tabular-nums">Selisih: ${isMasked ? '•••' : `+${formatCurrency(diff)}`}</span>`;
    } else {
      diffBadge = `<span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap tabular-nums">Selisih: ${isMasked ? '•••' : `-${formatCurrency(Math.abs(diff))}`}</span>`;
    }

    return `
      <div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="font-bold text-slate-800 text-xs sm:text-sm">${escapeHtml(log.accountName || 'Rekening')}</span>
              ${log.accountType ? `<span class="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-semibold text-slate-500">${escapeHtml(log.accountType)}</span>` : ''}
              ${diffBadge}
            </div>
            <div class="text-[11px] text-slate-400 mt-0.5">${escapeHtml(dateTimeLabel)}</div>
          </div>
          <button type="button" onclick="deleteReconcileLog('${escapeHtml(log.id)}')" data-tooltip="Hapus log" aria-label="Hapus log" class="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-rose-50 hover:text-rose-600 transition shrink-0">
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
          </button>
        </div>
        <div class="grid grid-cols-2 gap-2 text-[11px] tabular-nums">
          <div class="p-2 rounded-lg bg-white border border-slate-200/70">
            <span class="text-slate-400 block text-[10px]">Saldo Sistem</span>
            <strong class="text-slate-700">${isMasked ? 'Rp ••••••' : formatCurrency(log.systemBalance)}</strong>
          </div>
          <div class="p-2 rounded-lg bg-white border border-slate-200/70">
            <span class="text-slate-400 block text-[10px]">Saldo Aktual</span>
            <strong class="text-slate-900">${isMasked ? 'Rp ••••••' : formatCurrency(log.actualBalance)}</strong>
          </div>
        </div>
        ${log.note ? `<div class="text-[11px] text-slate-600"><span class="text-slate-400">Catatan:</span> ${escapeHtml(log.note)}</div>` : ''}
      </div>
    `;
  }).join('');

  if (typeof lucide !== 'undefined') lucide.createIcons();
}

async function deleteReconcileLog(id) {
  if (!Array.isArray(reconcileLogs)) return;
  if (!(await showAppConfirm('Hapus catatan log rekonsiliasi ini?', 'Hapus Log Rekonsiliasi'))) return;
  reconcileLogs = reconcileLogs.filter(l => l.id !== id);
  persistState(true);
  renderReconcileHistoryModal();
}

async function clearAllReconcileLogs() {
  if (!Array.isArray(reconcileLogs) || reconcileLogs.length === 0) return;
  if (!(await showAppConfirm(`Hapus seluruh ${reconcileLogs.length} catatan log rekonsiliasi? Transaksi penyesuaian yang sudah tercatat tidak akan terhapus.`, 'Bersihkan Semua Log'))) return;
  reconcileLogs = [];
  persistState(true);
  renderReconcileHistoryModal();
  if (typeof showAppToast === 'function') {
    showAppToast('Log Rekonsiliasi Dibersihkan', 'Seluruh catatan log rekonsiliasi telah dihapus.', { tone: 'slate', duration: 4000 });
  }
}
