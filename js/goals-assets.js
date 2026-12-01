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
  const body = document.getElementById('setting-goals-body');
  const icon = document.getElementById('icon-chevron-goals-setting');
  if (!body) return;
  if (isSettingGoalsCollapsed) {
    body.classList.add('hidden');
    if (icon) icon.setAttribute('data-lucide', 'chevron-down');
  } else {
    body.classList.remove('hidden');
    if (icon) icon.setAttribute('data-lucide', 'chevron-up');
  }
}

function toggleSettingInvestmentsCollapse() {
  isSettingInvestmentsCollapsed = !isSettingInvestmentsCollapsed;
  localStorage.setItem('vf_setting_inv_collapsed', JSON.stringify(isSettingInvestmentsCollapsed));
  applyInvestmentsCollapseUI();
}

function applyInvestmentsCollapseUI() {
  const body = document.getElementById('setting-inv-body');
  const icon = document.getElementById('icon-chevron-inv-setting');
  if (!body) return;
  if (isSettingInvestmentsCollapsed) {
    body.classList.add('hidden');
    if (icon) icon.setAttribute('data-lucide', 'chevron-down');
  } else {
    body.classList.remove('hidden');
    if (icon) icon.setAttribute('data-lucide', 'chevron-up');
  }
}

function toggleSettingTemplatesCollapse() {
  isSettingTemplatesCollapsed = !isSettingTemplatesCollapsed;
  localStorage.setItem('vf_setting_tpl_collapsed', JSON.stringify(isSettingTemplatesCollapsed));
  applyTemplatesCollapseUI();
}

function applyTemplatesCollapseUI() {
  const body = document.getElementById('setting-tpl-body');
  const icon = document.getElementById('icon-chevron-tpl-setting');
  if (!body) return;
  if (isSettingTemplatesCollapsed) {
    body.classList.add('hidden');
    if (icon) icon.setAttribute('data-lucide', 'chevron-down');
  } else {
    body.classList.remove('hidden');
    if (icon) icon.setAttribute('data-lucide', 'chevron-up');
  }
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
    id: id || ('goal-' + Date.now()),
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

  if (syncTx && accId) {
    const txType = actionType === 'deposit' ? 'expense' : 'income';
    const cat = ensureCategoryForSystemAction(
      actionType === 'deposit' ? 'Alokasi Tabungan' : 'Pencairan Tabungan',
      txType,
      'periodic',
      goal.name
    );
    transactions.unshift({
      id: 'tx-' + Date.now(),
      type: txType,
      amount,
      adminFee: 0,
      date: getLocalDateStr(),
      accountId: accId,
      toAccountId: null,
      categoryId: cat.id,
      subcategory: goal.name,
      tags: ['TargetTabungan'],
      note: `${actionType === 'deposit' ? 'Setor ke' : 'Tarik dari'} target: ${goal.name}`
    });
  }

  persistState(true);
  closeModal('goal-action-modal');
  renderAll();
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
        <div class="py-5 text-center text-xs text-slate-400 space-y-2">
          <p>Belum ada target tabungan. Buat target dana darurat, liburan, atau barang impian.</p>
          <button type="button" onclick="openSavingsGoalModal()" class="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold text-xs inline-flex items-center gap-1 border border-emerald-200 transition">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i> Buat Target Pertama
          </button>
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
      settingsList.innerHTML = `<div class="col-span-full py-8 text-center text-xs text-slate-400">Belum ada target tabungan terdaftar. Klik "+ Tambah Target" untuk memulai.</div>`;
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
  }

  openModal('investment-asset-modal');
  if (typeof setupMoneyInputsForNumpad === 'function') setupMoneyInputsForNumpad();
  if (typeof lucide !== 'undefined') lucide.createIcons();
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

  if (!nameRaw) {
    showAppAlert('Harap isi nama aset investasi.');
    return;
  }

  const item = {
    id: id || ('inv-' + Date.now()),
    name: id ? nameRaw : toSmartTitleCase(nameRaw),
    assetType,
    initialValue: Math.max(0, initialValue),
    currentValue: Math.max(0, currentValue),
    units,
    linkedAccountId,
    notes,
    updatedAt: new Date().toISOString()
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
        <div class="py-5 text-center text-xs text-slate-400 space-y-2">
          <p>Belum ada aset investasi (Emas, Reksa Dana, Saham, Deposito, Properti) yang dicatat.</p>
          <button type="button" onclick="openInvestmentModal()" class="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-bold text-xs inline-flex items-center gap-1 border border-indigo-200 transition">
            <i data-lucide="plus" class="w-3.5 h-3.5"></i> Tambah Aset Investasi
          </button>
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
              <div class="text-xs sm:text-sm font-extrabold text-slate-900">${isMasked ? 'Rp ••••••' : formatCurrency(a.currentValue)}</div>
              <button type="button" onclick="openInvestmentModal('${a.id}')" class="text-[10px] font-semibold text-indigo-600 hover:underline">Perbarui Nilai</button>
            </div>
          </div>
        `;
      }).join('') + (investmentAssets.length > 4 ? `<div class="text-[11px] text-center text-slate-400 pt-1">+ ${investmentAssets.length - 4} aset lainnya di Pengaturan</div>` : '');
    }
  }

  const settingsList = document.getElementById('settings-investments-list');
  if (settingsList) {
    if (investmentAssets.length === 0) {
      settingsList.innerHTML = `<div class="col-span-full py-8 text-center text-xs text-slate-400">Belum ada aset investasi / non-likuid terdaftar.</div>`;
    } else {
      settingsList.innerHTML = investmentAssets.map(a => {
        const gain = (parseFloat(a.currentValue) || 0) - (parseFloat(a.initialValue) || 0);
        const pct = a.initialValue > 0 ? (gain / a.initialValue) * 100 : 0;
        const sign = gain >= 0 ? '+' : '';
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
                  <strong class="text-slate-700">${isMasked ? 'Rp ••••••' : formatCurrency(a.initialValue)}</strong>
                </div>
                <div class="bg-white p-2 rounded-lg border border-slate-200/70">
                  <span class="text-slate-400 block text-[10px]">Nilai Saat Ini</span>
                  <strong class="text-slate-900">${isMasked ? 'Rp ••••••' : formatCurrency(a.currentValue)}</strong>
                </div>
              </div>
              <div class="text-[11px] flex items-center justify-between px-2 py-1 rounded-lg ${gain >= 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'}">
                <span>Selisih / Gain</span>
                <strong>${isMasked ? 'Rp ••••••' : `${sign}${formatCurrency(gain)} (${sign}${pct.toFixed(1)}%)`}</strong>
              </div>
            </div>
            <div class="flex items-center justify-end gap-1.5 pt-2.5 border-t border-slate-200/70">
              <button type="button" onclick="openInvestmentModal('${a.id}')" class="h-8 px-2.5 inline-flex items-center justify-center rounded-lg bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 border border-slate-200 hover:border-emerald-200 text-[11px] font-bold transition whitespace-nowrap">Update Nilai</button>
              <button type="button" onclick="deleteInvestmentAsset('${a.id}')" data-tooltip="Hapus aset" aria-label="Hapus aset" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition shrink-0">
                <i data-lucide="trash-2" class="w-4 h-4"></i>
              </button>
            </div>
          </div>
        `;
      }).join('');
    }
  }
  applyInvestmentsCollapseUI();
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
    if (idx !== -1) txTemplates[idx] = tpl;
  } else {
    txTemplates.unshift(tpl);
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
    persistState(true);
    renderAll();
  }
}

async function saveCurrentTxAsTemplate() {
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
    id: 'tpl-' + Date.now(),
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

  const newTx = {
    id: 'tx-' + Date.now(),
    type: tpl.type,
    amount: parseFloat(tpl.amount) || 0,
    adminFee: tpl.type === 'transfer' ? (parseFloat(tpl.adminFee) || 0) : 0,
    date: todayStr,
    accountId: tpl.accountId,
    toAccountId: tpl.type === 'transfer' ? tpl.toAccountId : null,
    categoryId: tpl.type === 'transfer' ? '' : tpl.categoryId,
    subcategory: tpl.type === 'transfer' ? '' : (tpl.subcategory || ''),
    tags: Array.isArray(tpl.tags) ? [...tpl.tags] : [],
    note: finalNote
  };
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

  // Buka Transaction Modal lalu isi seluruh field dari template
  const txModal = document.getElementById('transaction-modal');
  const isModalAlreadyOpen = txModal && !txModal.classList.contains('hidden');
  if (!isModalAlreadyOpen && typeof openTransactionModal === 'function') {
    openTransactionModal(null, { skipAutoNumpad: (parseFloat(tpl.amount) || 0) > 0 });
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
    id: 'tpl-' + Date.now(),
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

function renderTxTemplatesWidgets() {
  const badge = document.getElementById('badge-tpl-count-header');
  if (badge) badge.textContent = `${txTemplates.length} Template`;

  cachedTxTemplateSuggestions = computeTxTemplateSuggestions(2, 4);

  const renderQuickChip = (tpl, compact = false) => {
    const colorCls = 'border-slate-200/90 bg-slate-50/85 text-slate-700 hover:bg-slate-100 hover:border-slate-300';
    const dotCls = tpl.type === 'income'
      ? 'bg-emerald-500/80'
      : (tpl.type === 'transfer' ? 'bg-sky-500/80' : 'bg-rose-400/80');
    const fmtAmt = (v) => typeof formatMoneyDisplay === 'function' ? formatMoneyDisplay(v) : formatCurrency(v);
    const amtText = tpl.amount > 0 ? ` • ${fmtAmt(tpl.amount)}` : '';
    return `
      <div class="inline-flex items-center rounded-xl border ${colorCls} transition shrink-0 overflow-hidden shadow-2xs">
        <button type="button" onclick="applyTxTemplate('${tpl.id}', false)" class="px-2.5 py-1.5 text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap">
          <span class="w-1.5 h-1.5 rounded-full ${dotCls} shrink-0"></span>
          <span>${escapeHtml(tpl.name)}${compact ? '' : amtText}</span>
        </button>
        ${tpl.amount > 0 ? `
          <button type="button" onclick="applyTxTemplate('${tpl.id}', true)" data-tooltip="Catat langsung hari ini (${fmtAmt(tpl.amount)})" class="px-2 py-1.5 border-l border-slate-200/80 bg-white/80 hover:bg-emerald-600 hover:text-white text-[10px] font-bold text-slate-600 transition tabular-nums" title="Catat 1-Klik Hari Ini">
            +1
          </button>
        ` : ''}
      </div>
    `;
  };

  const renderSuggestionQuickChip = (sug, idx) => {
    const fmtAmt = (v) => typeof formatMoneyDisplay === 'function' ? formatMoneyDisplay(v) : formatCurrency(v);
    return `
      <div class="inline-flex items-center rounded-xl border border-dashed border-amber-300 bg-amber-50/75 text-amber-900 shrink-0 overflow-hidden shadow-2xs">
        <button type="button" onclick="acceptTxTemplateSuggestion(${idx})" data-tooltip="Klik untuk simpan sebagai Template Cepat (${sug.count}x tercatat)" class="px-2.5 py-1.5 text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap hover:bg-amber-100/80 transition">
          <i data-lucide="sparkles" class="w-3 h-3 text-amber-600 shrink-0"></i>
          <span>Saran: ${escapeHtml(sug.title)} • ${fmtAmt(sug.amount)} (${sug.count}x)</span>
          <span class="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">+ Simpan</span>
        </button>
        <button type="button" onclick="dismissTxTemplateSuggestion(${idx})" data-tooltip="Abaikan saran" aria-label="Abaikan saran" class="px-1.5 py-1.5 border-l border-amber-200/80 text-amber-700 hover:bg-amber-100 transition inline-flex items-center justify-center">
          <i data-lucide="x" class="w-3 h-3"></i>
        </button>
      </div>
    `;
  };

  const quickSugHtml = cachedTxTemplateSuggestions.slice(0, 2).map((sug, idx) => renderSuggestionQuickChip(sug, idx)).join('');

  ['dash-quick-templates', 'tx-quick-templates-bar'].forEach(elId => {
    const container = document.getElementById(elId);
    if (!container) return;
    if (txTemplates.length === 0 && !quickSugHtml) {
      container.innerHTML = `<span class="text-[11px] text-slate-400 italic">Belum ada template cepat. Klik "+ Kelola" atau "Simpan Template" saat mencatat transaksi.</span>`;
    } else {
      const tplHtml = txTemplates.map(tpl => renderQuickChip(tpl, false)).join('');
      container.innerHTML = tplHtml + quickSugHtml;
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
        <button type="button" onclick="applyTxTemplate('${tpl.id}', false)" class="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 text-[11px] font-bold text-slate-700 whitespace-nowrap inline-flex items-center gap-1 transition shrink-0">
          <i data-lucide="zap" class="w-3 h-3 text-amber-500"></i>
          <span>${escapeHtml(tpl.name)}</span>
        </button>
      `).join('');
    }
  }

  renderTxTemplateSuggestionsPanel(cachedTxTemplateSuggestions);

  const settingsList = document.getElementById('settings-templates-list');
  if (settingsList) {
    if (txTemplates.length === 0) {
      settingsList.innerHTML = `<div class="col-span-full py-8 text-center text-xs text-slate-400">Belum ada template transaksi cepat.</div>`;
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
    previewEl.textContent = 'Saldo aplikasi sudah sesuai dengan saldo aktual (selisih Rp 0).';
    if (submitBtn) submitBtn.disabled = true;
  } else if (diff > 0) {
    previewEl.className = 'p-3 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-900 text-xs';
    previewEl.innerHTML = `Selisih <strong>+${formatCurrency(diff)}</strong>. Sistem akan mencatat transaksi <strong>Pemasukan (Penyesuaian Saldo)</strong> agar saldo cocok.`;
    if (submitBtn) submitBtn.disabled = false;
  } else {
    const absDiff = Math.abs(diff);
    previewEl.className = 'p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 text-xs';
    previewEl.innerHTML = `Selisih <strong>-${formatCurrency(absDiff)}</strong>. Sistem akan mencatat transaksi <strong>Pengeluaran (Penyesuaian Saldo)</strong> agar saldo cocok.`;
    if (submitBtn) submitBtn.disabled = false;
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
  if (Math.abs(diff) < 1) {
    closeModal('reconcile-account-modal');
    return;
  }

  const isIncome = diff > 0;
  const absAmount = Math.abs(diff);
  const txType = isIncome ? 'income' : 'expense';
  const cat = ensureCategoryForSystemAction('Penyesuaian Saldo', txType, 'dynamic', 'Rekonsiliasi');
  const noteInput = (document.getElementById('reconcile-note')?.value || '').trim();
  const finalReconcileNote = noteInput ? toSmartTitleCase(noteInput) : `Penyesuaian Saldo ${acc.name}`;

  transactions.unshift({
    id: 'tx-' + Date.now(),
    type: txType,
    amount: absAmount,
    adminFee: 0,
    date: getLocalDateStr(),
    accountId: acc.id,
    toAccountId: null,
    categoryId: cat.id,
    subcategory: 'Rekonsiliasi',
    tags: ['Rekonsiliasi'],
    note: finalReconcileNote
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
  showAppToast(
    'Rekonsiliasi Saldo Berhasil',
    `Saldo ${acc.name} disesuaikan menjadi ${formatCurrency(actualVal)}.`,
    { tone: 'emerald', duration: 5000 }
  );
}
