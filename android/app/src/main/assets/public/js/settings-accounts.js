// ==================== Settings: Accounts & Categories Management ====================

// ==================== PENGATURAN (ACCOUNTS & CATEGORIES) ====================
function openAccountModal(editId = null) {
  if (editId) {
    const acc = accounts.find(a => a.id === editId);
    if (!acc) return;
    setText('acc-modal-title', 'Ubah Sumber Dana');
    setVal('acc-id', acc.id);
    setVal('acc-name', acc.name);
    setVal('acc-type', acc.type);
    setVal('acc-balance', formatNumberWithDots(acc.initialBalance));
    const chk = document.getElementById('acc-hidden-chk');
    if (chk) chk.checked = acc.isHidden ?? true;
    const chkDash = document.getElementById('acc-show-dash-chk');
    if (chkDash) chkDash.checked = acc.showOnDashboard ?? true;
    const chkArch = document.getElementById('acc-archived-chk');
    if (chkArch) chkArch.checked = Boolean(acc.isArchived);
  } else {
    setText('acc-modal-title', 'Tambah Sumber Dana');
    setVal('acc-id', '');
    setVal('acc-name', '');
    setVal('acc-type', 'Bank');
    setVal('acc-balance', '0');
    const chk = document.getElementById('acc-hidden-chk');
    if (chk) chk.checked = true;
    const chkDash = document.getElementById('acc-show-dash-chk');
    if (chkDash) chkDash.checked = true;
    const chkArch = document.getElementById('acc-archived-chk');
    if (chkArch) chkArch.checked = false;
  }
  openModal('account-modal');
}

function saveAccount(e) {
  e.preventDefault();
  const id = document.getElementById('acc-id')?.value;
  let name = document.getElementById('acc-name')?.value?.trim();
  const type = document.getElementById('acc-type')?.value || 'Bank';
  const initialBalance = parseDotsNumber(document.getElementById('acc-balance')?.value);
  const isHidden = document.getElementById('acc-hidden-chk')?.checked ?? true;
  const showOnDashboard = document.getElementById('acc-show-dash-chk')?.checked ?? true;
  const isArchived = document.getElementById('acc-archived-chk')?.checked ?? false;

  if (!name) return;

  if (id && isArchived) {
    const hasOtherActive = accounts.some(a => !a.isArchived && a.id !== id);
    if (!hasOtherActive) {
      showAppAlert('Minimal harus ada 1 rekening aktif agar pencatatan transaksi tetap dapat dilakukan.');
      return;
    }
  }

  if (id) {
    // Mode Edit: Simpan persis sesuai ketikan user
    const idx = accounts.findIndex(a => a.id === id);
    const prevAcc = idx !== -1 ? { ...accounts[idx] } : null;
    if (idx !== -1) accounts[idx] = { id, name, type, initialBalance, isHidden, showOnDashboard, isArchived };
    if (typeof recordSettingsLog === 'function' && prevAcc) {
      const diffs = [];
      if (prevAcc.name !== name) diffs.push(`Nama: "${prevAcc.name}" → "${name}"`);
      if (prevAcc.type !== type) diffs.push(`Tipe: ${prevAcc.type} → ${type}`);
      if (Number(prevAcc.initialBalance) !== Number(initialBalance)) diffs.push(`Saldo Awal: ${formatCurrency(prevAcc.initialBalance || 0)} → ${formatCurrency(initialBalance)}`);
      if (Boolean(prevAcc.isHidden) !== Boolean(isHidden)) diffs.push(`Sembunyikan Saldo: ${prevAcc.isHidden ? 'Ya' : 'Tidak'} → ${isHidden ? 'Ya' : 'Tidak'}`);
      if (Boolean(prevAcc.showOnDashboard) !== Boolean(showOnDashboard)) diffs.push(`Tampil di Dashboard: ${prevAcc.showOnDashboard ? 'Ya' : 'Tidak'} → ${showOnDashboard ? 'Ya' : 'Tidak'}`);
      if (Boolean(prevAcc.isArchived) !== Boolean(isArchived)) diffs.push(`Arsip: ${prevAcc.isArchived ? 'Ya' : 'Tidak'} → ${isArchived ? 'Ya' : 'Tidak'}`);
      if (diffs.length > 0) recordSettingsLog('Rekening', 'edit', name, diffs);
    }
  } else {
    // Mode Baru: Terapkan Smart Title Case
    const formattedName = toSmartTitleCase(name);
    const accId = typeof generateUniqueTxId === 'function'
      ? generateUniqueTxId('acc')
      : ('acc-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6));
    accounts.push({ id: accId, name: formattedName, type, initialBalance, isHidden, showOnDashboard, isArchived });
    if (typeof recordSettingsLog === 'function') {
      recordSettingsLog('Rekening', 'add', formattedName, [
        `Tipe: ${type}`,
        `Saldo Awal: ${formatCurrency(initialBalance)}`
      ]);
    }
  }

  if (txPreferences && accounts.some(a => !a.isArchived)) {
    const fallbackAccId = accounts.find(a => !a.isArchived)?.id || '';
    const isArchivedOrMissing = (accId) => {
      if (!accId) return false;
      const found = accounts.find(a => a.id === accId);
      return !found || found.isArchived;
    };
    if (!txPreferences.defaultAccountId || isArchivedOrMissing(txPreferences.defaultAccountId)) {
      txPreferences.defaultAccountId = fallbackAccId || accounts[0]?.id || '';
    }
    if (isArchivedOrMissing(txPreferences.defaultIncomeAccountId)) {
      txPreferences.defaultIncomeAccountId = '';
    }
    if (isArchivedOrMissing(txPreferences.defaultTransferFromAccountId)) {
      txPreferences.defaultTransferFromAccountId = '';
    }
    if (isArchivedOrMissing(txPreferences.defaultTransferToAccountId)) {
      txPreferences.defaultTransferToAccountId = '';
    }
  }

  persistState(true);
  closeModal('account-modal');
  renderAll();
}

async function toggleAccountArchive(id) {
  const acc = accounts.find(a => a.id === id);
  if (!acc) return;
  const nextState = !acc.isArchived;

  if (nextState) {
    const activeRemaining = accounts.filter(a => !a.isArchived && a.id !== id);
    if (activeRemaining.length === 0) {
      showAppAlert('Minimal harus ada 1 rekening aktif agar pencatatan transaksi tetap dapat dilakukan.');
      return;
    }
    if (!(await showAppConfirm(`Arsipkan rekening "${acc.name}"? Rekening ini tidak akan muncul di form transaksi baru, tetapi seluruh riwayat & laporannya tetap tersimpan utuh.`, 'Arsipkan Rekening'))) {
      return;
    }
  }

  acc.isArchived = nextState;
  if (txPreferences && nextState) {
    const fallbackAccId = accounts.find(a => !a.isArchived)?.id || '';
    if (txPreferences.defaultAccountId === acc.id) txPreferences.defaultAccountId = fallbackAccId;
    if (txPreferences.defaultIncomeAccountId === acc.id) txPreferences.defaultIncomeAccountId = '';
    if (txPreferences.defaultTransferFromAccountId === acc.id) txPreferences.defaultTransferFromAccountId = '';
    if (txPreferences.defaultTransferToAccountId === acc.id) txPreferences.defaultTransferToAccountId = '';
  }

  if (typeof recordSettingsLog === 'function') {
    recordSettingsLog('Rekening', 'edit', acc.name, [nextState ? 'Dipindahkan ke arsip rekening' : 'Diaktifkan kembali dari arsip']);
  }
  persistState(true);
  renderAll();
  if (typeof showAppToast === 'function') {
    showAppToast(
      nextState ? 'Rekening Diarsipkan' : 'Rekening Diaktifkan Kembali',
      nextState ? `"${acc.name}" dipindahkan ke arsip.` : `"${acc.name}" kembali aktif di pilihan transaksi.`,
      { tone: nextState ? 'amber' : 'emerald', duration: 3500 }
    );
  }
}

async function deleteAccount(id) {
  const targetAcc = accounts.find(a => a.id === id);
  if (!targetAcc) return;
  const remaining = accounts.filter(a => a.id !== id);
  if (remaining.length === 0) {
    showAppAlert('Minimal harus ada 1 rekening di dalam aplikasi. Buat rekening baru terlebih dahulu atau arsipkan rekening ini.');
    return;
  }
  const fallbackAcc = remaining.find(a => !a.isArchived) || remaining[0];
  const activeCount = transactions.filter(t => t.accountId === id || t.toAccountId === id).length;
  const trashCount = (typeof deletedTransactions !== 'undefined' && Array.isArray(deletedTransactions))
    ? deletedTransactions.filter(t => t.accountId === id || t.toAccountId === id).length
    : 0;
  const totalRefs = activeCount + trashCount;

  const confirmMsg = totalRefs > 0
    ? `Rekening "${targetAcc.name}" masih dipakai oleh ${totalRefs} transaksi${trashCount > 0 ? ` (${trashCount} di Tempat Sampah)` : ''}.\n\nJika dihapus, seluruh transaksi tersebut akan dialihkan ke "${fallbackAcc.name}" dan dapat mengubah histori saldonya. Untuk menjaga akurasi histori, lebih aman pilih Arsipkan.\n\nTetap hapus & alihkan ke "${fallbackAcc.name}"?`
    : `Hapus rekening "${targetAcc.name}" secara permanen?`;

  if (await showAppConfirm(confirmMsg, 'Hapus Rekening')) {
    const findFallbackCatForType = (tType) => (
      categories.find(c => c.type === tType) || categories[0] || { id: '', name: 'Lainnya' }
    );
    const pickDistinctRemaining = (excludeAccId) => (
      remaining.find(a => !a.isArchived && a.id !== excludeAccId)
      || remaining.find(a => a.id !== excludeAccId)
      || null
    );
    const remapTxList = (list) => {
      if (!Array.isArray(list)) return [];
      const result = [];
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        if (!t) continue;
        if (t.type !== 'transfer') {
          if (t.accountId === id) t.accountId = fallbackAcc.id;
          result.push(t);
          continue;
        }
        const origFrom = t.accountId;
        const origTo = t.toAccountId;
        let nextFrom = origFrom === id ? (pickDistinctRemaining(origTo)?.id || fallbackAcc.id) : origFrom;
        let nextTo = origTo === id ? (pickDistinctRemaining(nextFrom)?.id || fallbackAcc.id) : origTo;
        if (nextFrom !== nextTo) {
          t.accountId = nextFrom;
          t.toAccountId = nextTo;
          result.push(t);
          continue;
        }
        // Hanya tersisa 1 rekening: konversi transfer agar tidak menjadi self-transfer & saldo rekening tersisa tetap akurat
        const amt = parseFloat(t.amount) || 0;
        const fee = parseFloat(t.adminFee) || 0;
        const deletedWasSender = (origFrom === id && origTo !== id);
        const deletedWasReceiver = (origTo === id && origFrom !== id);
        const nowIso = new Date().toISOString();
        if (deletedWasSender && amt > 0) {
          const cat = findFallbackCatForType('income');
          t.type = 'income';
          t.accountId = fallbackAcc.id;
          t.toAccountId = null;
          t.amount = amt;
          t.adminFee = 0;
          t.categoryId = cat.id;
          t.subcategory = '';
          t.updatedAt = nowIso;
          if (!t.note) t.note = `Transfer masuk dari ${targetAcc.name}`;
          result.push(t);
        } else if (deletedWasReceiver && (amt + fee) > 0) {
          const cat = findFallbackCatForType('expense');
          t.type = 'expense';
          t.accountId = fallbackAcc.id;
          t.toAccountId = null;
          t.amount = amt + fee;
          t.adminFee = 0;
          t.categoryId = cat.id;
          t.subcategory = '';
          t.updatedAt = nowIso;
          if (!t.note) t.note = `Transfer keluar ke ${targetAcc.name}`;
          result.push(t);
        } else if (fee > 0) {
          const cat = findFallbackCatForType('expense');
          t.type = 'expense';
          t.accountId = fallbackAcc.id;
          t.toAccountId = null;
          t.amount = fee;
          t.adminFee = 0;
          t.categoryId = cat.id;
          t.subcategory = '';
          t.updatedAt = nowIso;
          result.push(t);
        }
      }
      return result;
    };
    transactions = remapTxList(transactions);
    if (typeof deletedTransactions !== 'undefined' && Array.isArray(deletedTransactions)) {
      deletedTransactions = remapTxList(deletedTransactions);
    }
    if (typeof recurringBills !== 'undefined' && Array.isArray(recurringBills)) {
      recurringBills.forEach(b => {
        if (b.accountId === id) b.accountId = fallbackAcc.id;
        if (b.lastPaidAccountId === id) delete b.lastPaidAccountId;
      });
    }
    if (typeof txTemplates !== 'undefined' && Array.isArray(txTemplates)) {
      txTemplates = txTemplates.filter(tpl => {
        if (!tpl) return false;
        if (tpl.type !== 'transfer') {
          if (tpl.accountId === id) tpl.accountId = fallbackAcc.id;
          return true;
        }
        const origFrom = tpl.accountId;
        const origTo = tpl.toAccountId;
        const nextFrom = origFrom === id ? (pickDistinctRemaining(origTo)?.id || fallbackAcc.id) : origFrom;
        const nextTo = origTo === id ? (pickDistinctRemaining(nextFrom)?.id || fallbackAcc.id) : origTo;
        if (nextFrom === nextTo) return false;
        tpl.accountId = nextFrom;
        tpl.toAccountId = nextTo;
        return true;
      });
    }
    if (typeof savingsGoals !== 'undefined' && Array.isArray(savingsGoals)) {
      savingsGoals.forEach(g => { if (g.linkedAccountId === id) g.linkedAccountId = ''; });
    }
    if (typeof investmentAssets !== 'undefined' && Array.isArray(investmentAssets)) {
      investmentAssets.forEach(inv => { if (inv.linkedAccountId === id) inv.linkedAccountId = ''; });
    }
    if (txPreferences) {
      if (txPreferences.defaultAccountId === id) txPreferences.defaultAccountId = fallbackAcc.id;
      if (txPreferences.defaultIncomeAccountId === id) txPreferences.defaultIncomeAccountId = '';
      if (txPreferences.defaultTransferFromAccountId === id) txPreferences.defaultTransferFromAccountId = '';
      if (txPreferences.defaultTransferToAccountId === id) txPreferences.defaultTransferToAccountId = '';
    }

    accounts = remaining;
    if (typeof recordSettingsLog === 'function') {
      recordSettingsLog('Rekening', 'delete', targetAcc.name, [
        totalRefs > 0 ? `${totalRefs} transaksi dialihkan ke "${fallbackAcc.name}"` : 'Rekening tanpa transaksi dihapus permanen'
      ]);
    }
    persistState(true);
    renderAll();
  }
}

function openCategoryModal(editId = null) {
  const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
  const setText = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };

  if (editId) {
    const cat = categories.find(c => c.id === editId);
    if (!cat) return;
    setText('cat-modal-title', 'Ubah Kategori');
    setVal('cat-id', cat.id);
    setVal('cat-name', cat.name);
    setVal('cat-type', cat.type);
    setVal('cat-class', cat.expenseClass || 'dynamic');
    setVal('cat-subs', (cat.subcategories || []).join(', '));
  } else {
    setText('cat-modal-title', 'Tambah Kategori');
    setVal('cat-id', '');
    setVal('cat-name', '');
    setVal('cat-type', 'expense');
    setVal('cat-class', 'dynamic');
    setVal('cat-subs', '');
  }
  openModal('category-modal');
}

function saveCategory(e) {
  e.preventDefault();
  const id = document.getElementById('cat-id')?.value;
  let name = document.getElementById('cat-name')?.value?.trim();
  const type = document.getElementById('cat-type')?.value || 'expense';
  const expenseClass = document.getElementById('cat-class')?.value || 'dynamic';
  let subsRaw = document.getElementById('cat-subs')?.value || '';

  if (!name) return;

  if (id) {
    const idx = categories.findIndex(c => c.id === id);
    const prevCat = idx !== -1 ? categories[idx] : null;
    if (prevCat && prevCat.type !== type) {
      const catInUseByTx = (t) => t && t.type !== 'transfer' && (t.categoryId === id || (Array.isArray(t.splits) && t.splits.some(s => s.categoryId === id)));
      const usedTxCount = transactions.filter(catInUseByTx).length
        + ((typeof deletedTransactions !== 'undefined' && Array.isArray(deletedTransactions)) ? deletedTransactions.filter(catInUseByTx).length : 0);
      const usedRecCount = (typeof recurringBills !== 'undefined' && Array.isArray(recurringBills))
        ? recurringBills.filter(b => b.categoryId === id).length : 0;
      const usedTplCount = (typeof txTemplates !== 'undefined' && Array.isArray(txTemplates))
        ? txTemplates.filter(tpl => tpl.categoryId === id).length : 0;
      const usedParamCount = (typeof customParameters !== 'undefined' && Array.isArray(customParameters))
        ? customParameters.filter(p => p.categoryId === id).length : 0;
      if (usedTxCount + usedRecCount + usedTplCount + usedParamCount > 0) {
        showAppAlert(`Tipe kategori "${prevCat.name}" tidak dapat diubah karena sudah dipakai oleh transaksi, tagihan reminder, template, atau parameter kustom.`);
        return;
      }
      if (prevCat.type === 'expense' && budgets && typeof budgets === 'object') {
        Object.keys(budgets).forEach(mKey => {
          if (budgets[mKey] && Object.prototype.hasOwnProperty.call(budgets[mKey], id)) {
            delete budgets[mKey][id];
          }
        });
      }
    }
    // Mode Edit: Biarkan subkategori dan nama persis seperti editan user (deduplikasi case-insensitive)
    const rawSubs = subsRaw ? subsRaw.split(',').map(s => s.trim()).filter(Boolean) : [];
    const seenSubLower = new Set();
    const subcategories = [];
    const subCaseMap = new Map();
    rawSubs.forEach(s => {
      const lower = s.toLowerCase();
      if (!seenSubLower.has(lower)) {
        seenSubLower.add(lower);
        subcategories.push(s);
        subCaseMap.set(lower, s);
      }
    });

    const syncCasingForSubList = () => {
      if (subCaseMap.size === 0) return;
      const syncTxSub = (list) => {
        if (!Array.isArray(list)) return;
        list.forEach(t => {
          if (!t || t.type === 'transfer') return;
          if (t.categoryId === id && t.subcategory) {
            const mapped = subCaseMap.get(String(t.subcategory).trim().toLowerCase());
            if (mapped && mapped !== t.subcategory) t.subcategory = mapped;
          }
          if (Array.isArray(t.splits)) {
            t.splits.forEach(s => {
              if (s && s.categoryId === id && s.subcategory) {
                const mapped = subCaseMap.get(String(s.subcategory).trim().toLowerCase());
                if (mapped && mapped !== s.subcategory) s.subcategory = mapped;
              }
            });
          }
        });
      };
      syncTxSub(transactions);
      if (typeof deletedTransactions !== 'undefined') syncTxSub(deletedTransactions);
      if (typeof recurringBills !== 'undefined' && Array.isArray(recurringBills)) {
        recurringBills.forEach(b => {
          if (b && b.categoryId === id && b.subcategory) {
            const mapped = subCaseMap.get(String(b.subcategory).trim().toLowerCase());
            if (mapped && mapped !== b.subcategory) b.subcategory = mapped;
          }
        });
      }
      if (typeof txTemplates !== 'undefined' && Array.isArray(txTemplates)) {
        txTemplates.forEach(tpl => {
          if (!tpl || tpl.type === 'transfer') return;
          if (tpl.categoryId === id && tpl.subcategory) {
            const mapped = subCaseMap.get(String(tpl.subcategory).trim().toLowerCase());
            if (mapped && mapped !== tpl.subcategory) tpl.subcategory = mapped;
          }
          if (Array.isArray(tpl.splits)) {
            tpl.splits.forEach(s => {
              if (s && s.categoryId === id && s.subcategory) {
                const mapped = subCaseMap.get(String(s.subcategory).trim().toLowerCase());
                if (mapped && mapped !== s.subcategory) s.subcategory = mapped;
              }
            });
          }
        });
      }
      if (typeof customParameters !== 'undefined' && Array.isArray(customParameters)) {
        customParameters.forEach(cp => {
          if (cp && cp.categoryId === id && cp.subcategory) {
            const mapped = subCaseMap.get(String(cp.subcategory).trim().toLowerCase());
            if (mapped && mapped !== cp.subcategory) cp.subcategory = mapped;
          }
        });
      }
    };

    if (idx !== -1) {
      categories[idx] = { id, name, type, expenseClass, subcategories };
      syncCasingForSubList();
    }
    if (typeof recordSettingsLog === 'function' && prevCat) {
      const diffs = [];
      if (prevCat.name !== name) diffs.push(`Nama: "${prevCat.name}" → "${name}"`);
      if (prevCat.type !== type) diffs.push(`Tipe: ${prevCat.type} → ${type}`);
      if ((prevCat.expenseClass || 'dynamic') !== expenseClass) diffs.push(`Klasifikasi: ${prevCat.expenseClass || 'dynamic'} → ${expenseClass}`);
      const oldSubs = (prevCat.subcategories || []).join(', ');
      const newSubs = subcategories.join(', ');
      if (oldSubs !== newSubs) diffs.push(`Subkategori: [${oldSubs || '-'}] → [${newSubs || '-'}]`);
      if (diffs.length > 0) recordSettingsLog('Kategori', 'edit', name, diffs);
    }
  } else {
    // Mode Baru: Terapkan Smart Title Case pada nama dan subkategori (deduplikasi case-insensitive)
    const formattedName = toSmartTitleCase(name);
    const formattedSubs = formatSubcategoriesSmartTitleCase(subsRaw);
    const rawNewSubs = formattedSubs ? formattedSubs.split(',').map(s => s.trim()).filter(Boolean) : [];
    const seenNewSubLower = new Set();
    const subcategories = [];
    rawNewSubs.forEach(s => {
      const lower = s.toLowerCase();
      if (!seenNewSubLower.has(lower)) {
        seenNewSubLower.add(lower);
        subcategories.push(s);
      }
    });

    const catId = typeof generateUniqueTxId === 'function'
      ? generateUniqueTxId('cat')
      : ('cat-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6));
    categories.push({ id: catId, name: formattedName, type, expenseClass, subcategories });
    if (typeof recordSettingsLog === 'function') {
      recordSettingsLog('Kategori', 'add', formattedName, [
        `Tipe: ${type === 'income' ? 'Pemasukan' : 'Pengeluaran'}`,
        subcategories.length > 0 ? `Subkategori: ${subcategories.join(', ')}` : 'Tanpa subkategori'
      ]);
    }
  }

  persistState(true);
  closeModal('category-modal');
  renderAll();
}

async function deleteCategory(id) {
  const targetCat = categories.find(c => c.id === id);
  if (!targetCat) return;
  const remainingAll = categories.filter(c => c.id !== id);
  const sameTypeRemaining = remainingAll.filter(c => c.type === targetCat.type);
  if (sameTypeRemaining.length === 0) {
    showAppAlert(`Minimal harus tersisa 1 kategori bertipe ${targetCat.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}.`);
    return;
  }
  const fallbackCat = sameTypeRemaining[0];
  const txHasCat = (t) => t && t.type !== 'transfer' && (t.categoryId === id || (Array.isArray(t.splits) && t.splits.some(s => s.categoryId === id)));
  const activeCount = transactions.filter(txHasCat).length;
  const trashCount = (typeof deletedTransactions !== 'undefined' && Array.isArray(deletedTransactions))
    ? deletedTransactions.filter(txHasCat).length
    : 0;
  const totalRefs = activeCount + trashCount;

  const confirmMsg = totalRefs > 0
    ? `Kategori "${targetCat.name}" masih digunakan oleh ${totalRefs} transaksi${trashCount > 0 ? ` (${trashCount} di Tempat Sampah)` : ''}.\n\nJika dihapus, transaksi tersebut akan dipindahkan ke kategori "${fallbackCat.name}". Lanjutkan?`
    : `Hapus kategori "${targetCat.name}"?`;

  if (await showAppConfirm(confirmMsg, 'Hapus Kategori')) {
    const remapTxCats = (list) => {
      if (!Array.isArray(list)) return;
      list.forEach(t => {
        if (t.type === 'transfer') return;
        if (t.categoryId === id) {
          t.categoryId = fallbackCat.id;
          t.subcategory = '';
        }
        if (Array.isArray(t.splits)) {
          t.splits.forEach(s => {
            if (s.categoryId === id) {
              s.categoryId = fallbackCat.id;
              s.subcategory = '';
            }
          });
        }
      });
    };
    remapTxCats(transactions);
    if (typeof deletedTransactions !== 'undefined') remapTxCats(deletedTransactions);
    if (typeof recurringBills !== 'undefined' && Array.isArray(recurringBills)) {
      recurringBills.forEach(b => {
        if (b.categoryId === id) { b.categoryId = fallbackCat.id; b.subcategory = ''; }
      });
    }
    if (typeof txTemplates !== 'undefined' && Array.isArray(txTemplates)) {
      txTemplates.forEach(tpl => {
        if (tpl.type === 'transfer') return;
        if (tpl.categoryId === id) { tpl.categoryId = fallbackCat.id; tpl.subcategory = ''; }
        if (Array.isArray(tpl.splits)) {
          tpl.splits.forEach(s => {
            if (s && s.categoryId === id) {
              s.categoryId = fallbackCat.id;
              s.subcategory = '';
            }
          });
        }
      });
    }
    if (typeof customParameters !== 'undefined' && Array.isArray(customParameters)) {
      customParameters = customParameters.filter(cp => cp.categoryId !== id);
    }
    if (typeof budgets === 'object' && budgets !== null) {
      Object.keys(budgets).forEach(monthKey => {
        if (budgets[monthKey] && Object.prototype.hasOwnProperty.call(budgets[monthKey], id)) {
          delete budgets[monthKey][id];
        }
      });
    }
    if (typeof cleanupExclusionsForDeletedCategory === 'function') {
      cleanupExclusionsForDeletedCategory(id);
    }
    if (typeof uiPrefs !== 'undefined' && uiPrefs && Array.isArray(uiPrefs.dismissedTemplateSuggestions)) {
      const catPrefix = `${String(id)}|`;
      uiPrefs.dismissedTemplateSuggestions = uiPrefs.dismissedTemplateSuggestions.filter(k => {
        const str = String(k || '');
        return !str.includes(`|${catPrefix}`) && !str.startsWith(catPrefix);
      });
    }
    if (txPreferences) {
      if (txPreferences.defaultCategoryId === id) txPreferences.defaultCategoryId = '';
      if (txPreferences.defaultIncomeCategoryId === id) txPreferences.defaultIncomeCategoryId = '';
    }

    categories = remainingAll;
    if (typeof recordSettingsLog === 'function') {
      recordSettingsLog('Kategori', 'delete', targetCat.name, [
        totalRefs > 0 ? `${totalRefs} transaksi dialihkan ke "${fallbackCat.name}"` : 'Kategori tanpa transaksi dihapus'
      ]);
    }
    persistState(true);
    renderAll();
  }
}

function changeAccountSort(val) {
  settingAccountSortBy = val;
  renderSettings();
}

function changeAccountFilter(val) {
  settingAccountFilterType = val;
  renderSettings();
}

function changeAccountStatusFilter(val) {
  settingAccountFilterStatus = val || 'active';
  renderSettings();
}

function changeCategorySort(val) {
  settingCategorySortBy = val;
  renderSettings();
}

function changeCategoryFilterType(val) {
  settingCategoryFilterType = val;
  renderSettings();
}

function changeCategoryFilterClass(val) {
  settingCategoryFilterClass = val;
  renderSettings();
}

function resetAccountFilterAndSort() {
  settingAccountFilterType = 'ALL';
  settingAccountFilterStatus = 'active';
  settingAccountSortBy = 'default';
  setVal('setting-account-filter-type', 'ALL');
  setVal('setting-account-filter-status', 'active');
  setVal('setting-account-sort', 'default');
  renderSettings();
}

function clearSettingCategorySearch() {
  setVal('setting-category-search-input', '');
  const clearBtn = document.getElementById('setting-category-search-clear');
  if (clearBtn) clearBtn.classList.add('hidden');
  const searchInput = document.getElementById('setting-category-search-input');
  if (searchInput) searchInput.focus();
  renderSettings();
}

function resetCategoryFilterAndSort() {
  // 1. Kosongkan teks di search box
  setVal('setting-category-search-input', '');
  const clearBtn = document.getElementById('setting-category-search-clear');
  if (clearBtn) clearBtn.classList.add('hidden');

  // 2. Kembalikan filter tipe, klasifikasi, dan urutan ke awal
  settingCategoryFilterType = 'ALL';
  settingCategoryFilterClass = 'ALL';
  settingCategorySortBy = 'default';
  setVal('setting-category-filter-type', 'ALL');
  setVal('setting-category-filter-class', 'ALL');
  setVal('setting-category-sort', 'default');

  renderSettings();
}

function renderSettings() {
  const nwBtn = document.getElementById('btn-settings-nw-toggle');
  if (nwBtn) {
    if (isNetWorthHidden) {
      nwBtn.className = 'h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl text-xs font-bold transition border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 self-start sm:self-auto shrink-0 whitespace-nowrap';
      nwBtn.innerHTML = `<i data-lucide="eye-off" class="w-4 h-4"></i> Status: Disamarkan (Rp ••••••)`;
    } else {
      nwBtn.className = 'h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl text-xs font-bold transition border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 self-start sm:self-auto shrink-0 whitespace-nowrap';
      nwBtn.innerHTML = `<i data-lucide="eye" class="w-4 h-4"></i> Status: Terlihat Terbuka`;
    }
  }

  const billsBtn = document.getElementById('btn-settings-bills-toggle');
  if (billsBtn) {
    const billsHiddenNow = typeof isBillsHidden !== 'undefined' && Boolean(isBillsHidden);
    if (billsHiddenNow) {
      billsBtn.className = 'h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl text-xs font-bold transition border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 self-start sm:self-auto shrink-0 whitespace-nowrap';
      billsBtn.innerHTML = `<i data-lucide="eye-off" class="w-4 h-4"></i> Status: Disamarkan (Rp ••••••)`;
    } else {
      billsBtn.className = 'h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl text-xs font-bold transition border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 self-start sm:self-auto shrink-0 whitespace-nowrap';
      billsBtn.innerHTML = `<i data-lucide="eye" class="w-4 h-4"></i> Status: Terlihat Terbuka`;
    }
  }

  const accStatusFilter = typeof settingAccountFilterStatus === 'string' ? settingAccountFilterStatus : 'active';
  setVal('setting-account-filter-status', accStatusFilter);

  const archivedAccounts = accounts.filter(a => Boolean(a.isArchived));
  const archivedSummaryBar = document.getElementById('archived-accounts-summary-bar');
  if (archivedSummaryBar) {
    if (archivedAccounts.length > 0) {
      const totalArchivedBalance = archivedAccounts.reduce((sum, a) => {
        const bal = typeof getAccountCurrentBalance === 'function' ? getAccountCurrentBalance(a.id) : (parseFloat(a.initialBalance) || 0);
        return sum + bal;
      }, 0);
      const maskedArchivedTotal = typeof formatMoneyDisplay === 'function'
        ? formatMoneyDisplay(totalArchivedBalance, isNetWorthHidden)
        : (isNetWorthHidden ? 'Rp ••••••' : formatCurrency(totalArchivedBalance));
      const isViewingArchived = accStatusFilter === 'archived';
      archivedSummaryBar.classList.remove('hidden');
      archivedSummaryBar.innerHTML = `
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="p-2 rounded-lg bg-amber-100 text-amber-800 shrink-0">
            <i data-lucide="archive" class="w-4 h-4"></i>
          </div>
          <div class="min-w-0">
            <span class="font-bold text-amber-950 block">Total Saldo Rekening Diarsipkan (${archivedAccounts.length} Rekening)</span>
            <span class="text-xs font-extrabold ${totalArchivedBalance >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${maskedArchivedTotal}</span>
          </div>
        </div>
        <button type="button" onclick="changeAccountStatusFilter('${isViewingArchived ? 'active' : 'archived'}')" class="h-9 px-3.5 rounded-xl font-bold text-xs inline-flex items-center gap-1.5 transition shrink-0 whitespace-nowrap ${isViewingArchived ? 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100' : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'}">
          <i data-lucide="${isViewingArchived ? 'arrow-left' : 'eye'}" class="w-4 h-4"></i>
          <span>${isViewingArchived ? 'Kembali ke Rekening Aktif' : 'Lihat & Kelola Arsip'}</span>
        </button>
      `;
    } else {
      archivedSummaryBar.classList.add('hidden');
      archivedSummaryBar.innerHTML = '';
    }
  }

  let displayAccounts = [...accounts];
  if (accStatusFilter === 'active') {
    displayAccounts = displayAccounts.filter(a => !a.isArchived);
  } else if (accStatusFilter === 'archived') {
    displayAccounts = displayAccounts.filter(a => Boolean(a.isArchived));
  }
  if (settingAccountFilterType !== 'ALL') {
    displayAccounts = displayAccounts.filter(a => a.type === settingAccountFilterType);
  }
  if (settingAccountSortBy === 'name-asc') {
    displayAccounts.sort((a, b) => a.name.localeCompare(b.name, 'id'));
  } else if (settingAccountSortBy === 'name-desc') {
    displayAccounts.sort((a, b) => b.name.localeCompare(a.name, 'id'));
  } else if (settingAccountSortBy === 'type-asc') {
    displayAccounts.sort((a, b) => a.type.localeCompare(b.type, 'id') || a.name.localeCompare(b.name, 'id'));
  }

  const accList = document.getElementById('accounts-settings-list');
  if (accList) {
    if (displayAccounts.length === 0) {
      accList.innerHTML = `<div class="col-span-full py-6 text-center text-xs text-slate-400">Tidak ada rekening yang sesuai dengan filter status atau jenis.</div>`;
    } else {
      accList.innerHTML = displayAccounts.map(a => {
        const isHidden = a.isHidden ?? true;
        const isArchived = Boolean(a.isArchived);
        const isShownOnDash = !isArchived && (a.showOnDashboard ?? true);
        const currentBal = typeof getAccountCurrentBalance === 'function' ? getAccountCurrentBalance(a.id) : (parseFloat(a.initialBalance) || 0);
        const effectiveMask = isArchived ? Boolean(isNetWorthHidden) : isHidden;
        const maskedBal = typeof formatMoneyDisplay === 'function'
          ? formatMoneyDisplay(currentBal, effectiveMask)
          : (effectiveMask ? 'Rp ••••••' : formatCurrency(currentBal));
        const maskedInit = typeof formatMoneyDisplay === 'function'
          ? formatMoneyDisplay(a.initialBalance, effectiveMask)
          : (effectiveMask ? 'Rp ••••••' : formatCurrency(a.initialBalance));

        return `
          <div class="p-4 ${isArchived ? 'bg-amber-50/40 border-amber-300' : 'bg-slate-50 border-slate-200'} border rounded-xl flex flex-col justify-between space-y-3">
            <div>
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0 flex-1">
                  <span class="text-[11px] uppercase tracking-wider text-slate-400 font-semibold block">${escapeHtml(a.type)}</span>
                  <h4 class="font-bold text-slate-800 text-sm sm:text-base truncate">${escapeHtml(a.name)}</h4>
                </div>
                <div class="flex flex-col items-end gap-1 shrink-0">
                  ${isArchived
                    ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-amber-100 text-amber-800 border-amber-300">Diarsipkan</span>`
                    : `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${isShownOnDash ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-500 border-slate-200'}">${isShownOnDash ? 'Di Dashboard' : 'Tersembunyi'}</span>`
                  }
                </div>
              </div>
              <div class="text-xs text-slate-500 mt-1.5 space-y-0.5">
                <div>Saldo Aktual: <strong class="${currentBal >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${maskedBal}</strong></div>
                <div class="text-[11px] text-slate-400">Saldo Awal: <span>${maskedInit}</span></div>
              </div>
            </div>
            <div class="flex items-center justify-between gap-1.5 pt-2.5 border-t border-slate-200/70 flex-wrap">
              ${isArchived ? `
                <button type="button" onclick="toggleAccountArchive('${a.id}')" class="h-8 px-2.5 inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-bold transition shrink-0 whitespace-nowrap">
                  <i data-lucide="archive-restore" class="w-3.5 h-3.5"></i>
                  <span>Kembalikan</span>
                </button>
              ` : `<span></span>`}
              <div class="flex items-center justify-end gap-1.5 ml-auto">
                <button type="button" onclick="openReconcileModal('${a.id}')" data-tooltip="Rekonsiliasi / sesuaikan saldo rekening" aria-label="Rekonsiliasi saldo rekening" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 transition shrink-0">
                  <i data-lucide="scale" class="w-4 h-4"></i>
                </button>
                ${!isArchived ? `
                  <button type="button" onclick="toggleAccountArchive('${a.id}')" data-tooltip="Arsipkan rekening (nonaktifkan dari form baru)" aria-label="Arsipkan rekening" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-200 transition shrink-0">
                    <i data-lucide="archive" class="w-4 h-4"></i>
                  </button>
                  <button type="button" onclick="toggleAccountDashboardVisibility('${a.id}')" data-tooltip="${isShownOnDash ? 'Sembunyikan rekening dari Dashboard' : 'Tampilkan rekening di Dashboard'}" aria-label="${isShownOnDash ? 'Sembunyikan rekening dari Dashboard' : 'Tampilkan rekening di Dashboard'}" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border transition shrink-0 ${isShownOnDash ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 hover:border-emerald-300' : 'border-slate-200 bg-white text-slate-400 hover:bg-slate-100 hover:text-slate-700'}">
                    <i data-lucide="layout-dashboard" class="w-4 h-4"></i>
                  </button>
                  <button type="button" onclick="toggleAccountPrivacy('${a.id}')" data-tooltip="${isHidden ? 'Tampilkan saldo rekening' : 'Sembunyikan (samarkan) saldo rekening'}" aria-label="${isHidden ? 'Tampilkan saldo rekening' : 'Sembunyikan saldo rekening'}" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border transition shrink-0 ${isHidden ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 hover:border-amber-300' : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 hover:border-emerald-300'}">
                    <i data-lucide="${isHidden ? 'eye-off' : 'eye'}" class="w-4 h-4"></i>
                  </button>
                ` : ''}
                <button type="button" onclick="openAccountModal('${a.id}')" data-tooltip="Ubah data rekening" aria-label="Ubah data rekening" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 transition shrink-0">
                  <i data-lucide="edit-3" class="w-4 h-4"></i>
                </button>
                <button type="button" onclick="deleteAccount('${a.id}')" data-tooltip="Hapus rekening" aria-label="Hapus rekening" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition shrink-0">
                  <i data-lucide="trash-2" class="w-4 h-4"></i>
                </button>
              </div>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  const accCountEl = document.getElementById('setting-account-count');
  if (accCountEl) {
    const archivedTotal = accounts.filter(a => a.isArchived).length;
    accCountEl.textContent = `Menampilkan ${displayAccounts.length} rekening` + (archivedTotal > 0 ? ` (${archivedTotal} diarsipkan)` : '');
  }

  // Filter Kategori di Pengaturan
  let displayCategories = [...categories];
  if (settingCategoryFilterType !== 'ALL') {
    displayCategories = displayCategories.filter(c => c.type === settingCategoryFilterType);
  }
  if (settingCategoryFilterClass !== 'ALL') {
    displayCategories = displayCategories.filter(c => (c.expenseClass || 'dynamic') === settingCategoryFilterClass);
  }

  // =========================================================================
  // PENCARIAN REAL-TIME KATEGORI & SUBKATEGORI
  // =========================================================================
  const searchInput = document.getElementById('setting-category-search-input');
  const searchQuery = (searchInput?.value || '').trim().toLowerCase();
  const clearBtn = document.getElementById('setting-category-search-clear');
  if (clearBtn) {
    if (searchQuery) clearBtn.classList.remove('hidden');
    else clearBtn.classList.add('hidden');
  }

  if (searchQuery) {
    displayCategories = displayCategories.filter(c => {
      const matchCat = c.name.toLowerCase().includes(searchQuery);
      const matchSub = (c.subcategories || []).some(s => s.toLowerCase().includes(searchQuery));
      return matchCat || matchSub;
    });
  }
  // =========================================================================

  if (settingCategorySortBy === 'name-asc') {
    displayCategories.sort((a, b) => a.name.localeCompare(b.name, 'id'));
  } else if (settingCategorySortBy === 'name-desc') {
    displayCategories.sort((a, b) => b.name.localeCompare(a.name, 'id'));
  } else if (settingCategorySortBy === 'class-fixed') {
    const order = { 'fixed': 1, 'periodic': 2, 'dynamic': 3 };
    displayCategories.sort((a, b) => (order[a.expenseClass || 'dynamic'] - order[b.expenseClass || 'dynamic']) || a.name.localeCompare(b.name, 'id'));
  } else if (settingCategorySortBy === 'class-dynamic') {
    const order = { 'dynamic': 1, 'periodic': 2, 'fixed': 3 };
    displayCategories.sort((a, b) => (order[a.expenseClass || 'dynamic'] - order[b.expenseClass || 'dynamic']) || a.name.localeCompare(b.name, 'id'));
  }

  const catList = document.getElementById('category-settings-list');
  if (catList) {
    if (displayCategories.length === 0) {
      if (searchQuery) {
        catList.innerHTML = `<div class="col-span-full py-8 text-center text-xs text-slate-400">Tidak ada kategori atau subkategori yang cocok dengan pencarian "<strong>${escapeHtml(searchQuery)}</strong>".</div>`;
      } else {
        catList.innerHTML = `<div class="col-span-full py-8 text-center text-xs text-slate-400">Tidak ada kategori yang sesuai dengan filter.</div>`;
      }
    } else {
      catList.innerHTML = displayCategories.map(c => {
        let classLabel = 'Dinamis';
        let classBadge = 'bg-slate-100 text-slate-700';
        if (c.expenseClass === 'fixed') {
          classLabel = 'Tetap (Fixed)';
          classBadge = 'bg-indigo-100 text-indigo-800';
        } else if (c.expenseClass === 'periodic') {
          classLabel = 'Berkala (Periodic)';
          classBadge = 'bg-amber-100 text-amber-800';
        }

        const sortedSubs = [...(c.subcategories || [])].sort((a, b) => a.localeCompare(b, 'id'));

        return `
          <div class="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-between">
            <div>
              <div class="flex items-start justify-between gap-2 mb-1.5">
                <h4 class="font-bold text-slate-800 text-sm min-w-0 break-words">${escapeHtml(c.name)}</h4>
                <div class="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                  <span class="text-[10px] font-bold px-2 py-0.5 rounded-md ${classBadge}">${classLabel}</span>
                  <span class="text-[10px] font-bold px-2 py-0.5 rounded-md ${c.type === 'income' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}">
                    ${c.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}
                  </span>
                </div>
              </div>
              <div class="flex flex-wrap gap-1 mt-2">
                ${sortedSubs.length > 0 
                  ? sortedSubs.map(sub => `<span class="text-[11px] bg-white border border-slate-200 text-slate-600 px-2 py-0.5 rounded-md">${escapeHtml(sub)}</span>`).join('') 
                  : `<span class="text-xs text-slate-400 italic">Belum ada subkategori</span>`}
              </div>
            </div>
            <div class="flex items-center justify-end gap-1.5 mt-3 pt-2.5 border-t border-slate-200/70">
              <button type="button" onclick="openCategoryModal('${c.id}')" data-tooltip="Ubah kategori" aria-label="Ubah kategori" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 transition shrink-0">
                <i data-lucide="edit-3" class="w-4 h-4"></i>
              </button>
              <button type="button" onclick="deleteCategory('${c.id}')" data-tooltip="Hapus kategori" aria-label="Hapus kategori" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition shrink-0">
                <i data-lucide="trash-2" class="w-4 h-4"></i>
              </button>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  const catCountEl = document.getElementById('setting-category-count');
  if (catCountEl) {
    catCountEl.textContent = `Menampilkan ${displayCategories.length} kategori`;
  }

  // Perbarui badge jumlah total kategori pada header
  const headerBadge = document.getElementById('badge-cat-count-header');
  if (headerBadge) {
    headerBadge.textContent = `${categories.length} Kategori`;
  }
	  
	  // Perbarui badge jumlah rekening di header
	  const accHeaderBadge = document.getElementById('badge-acc-count-header');
  if (accHeaderBadge) {
    accHeaderBadge.textContent = `${accounts.length} Akun`;
  }

  // Terapkan status buka/tutup (collapse) yang tersimpan
  applySettingAccountCollapseUI();
  applySettingCategoryCollapseUI();
  applyRecurringCollapseUI();
  applyCustomParamCollapseUI();
  if (typeof applyGoalsCollapseUI === 'function') applyGoalsCollapseUI();
  if (typeof applyInvestmentsCollapseUI === 'function') applyInvestmentsCollapseUI();
  if (typeof applyTemplatesCollapseUI === 'function') applyTemplatesCollapseUI();
  applySettingTxPrefCollapseUI();
  applySettingPaydayCollapseUI();
  applySettingAppLockCollapseUI();
  applySettingBackupCollapseUI();
  applySettingManualCollapseUI();
  applySettingAndroidCollapseUI();
  applySettingDesktopCollapseUI();
	  
  // Render daftar pengingat tagihan, target tabungan, aset investasi & template cepat di pengaturan
  renderRecurringBillsWidget();
  if (typeof renderSavingsGoalsWidgets === 'function') renderSavingsGoalsWidgets();
  if (typeof renderInvestmentAssetsWidgets === 'function') renderInvestmentAssetsWidgets();
  if (typeof renderTxTemplatesWidgets === 'function') renderTxTemplatesWidgets();
  renderCustomParameters();
  if (typeof renderCustomPaydaySettingsUI === 'function') renderCustomPaydaySettingsUI();
  if (typeof renderSettingsDeviceIndicator === 'function') renderSettingsDeviceIndicator();
  renderBackupSettingsView();
  if (typeof NativeBridge !== 'undefined' && typeof NativeBridge.renderAndroidNativeSettingsUI === 'function') {
    NativeBridge.renderAndroidNativeSettingsUI();
  }
  if (typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.renderDesktopSettingsUI === 'function') {
    DesktopBridge.renderDesktopSettingsUI();
  }
  if (typeof updateSettingsLogBadge === 'function') updateSettingsLogBadge();
  lucide.createIcons();
}

function renderSettingsDeviceIndicator() {
  const pill = document.getElementById('settings-active-device-indicator');
  const labelEl = document.getElementById('settings-active-device-label');
  const descEl = document.getElementById('settings-active-device-desc');
  const iconEl = document.getElementById('settings-active-device-icon');
  if (!pill || !labelEl) return;

  const profile = typeof getFinTrackRuntimeProfile === 'function'
    ? getFinTrackRuntimeProfile()
    : {
        platform: 'web',
        label: 'Web App / Browser',
        badgeTone: 'indigo',
        icon: 'globe',
        detail: 'Nomor urut mengikuti posisi tampilan dari atas ke bawah. Fitur khusus perangkat lain otomatis dinonaktifkan.'
      };

  const toneClassMap = {
    emerald: 'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 whitespace-nowrap shrink-0',
    sky: 'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-sky-800 border border-sky-200 whitespace-nowrap shrink-0',
    indigo: 'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 whitespace-nowrap shrink-0'
  };

  pill.className = toneClassMap[profile.badgeTone] || toneClassMap.indigo;
  labelEl.textContent = `Perangkat Aktif: ${profile.label}`;
  if (descEl && profile.detail) {
    descEl.textContent = `Nomor urut mengikuti posisi tampilan dari atas ke bawah. ${profile.detail}`;
  }
  if (iconEl) {
    iconEl.setAttribute('data-lucide', profile.icon || 'globe');
    if (typeof lucide !== 'undefined') lucide.createIcons({ root: pill });
  }
}

// ==================== JADWAL GAJIAN / SIKLUS TUTUP BUKU KUSTOM ====================
function renderCustomPaydaySettingsUI() {
  const select = document.getElementById('pref-custom-payday');
  const previewEl = document.getElementById('pref-payday-preview');
  const resetBtn = document.getElementById('btn-reset-custom-payday');
  const spec = typeof getCustomPaydaySpec === 'function'
    ? getCustomPaydaySpec()
    : { mode: 'date', date: 1, eomOffset: 1, isCustom: false, optionValue: '1', shortLabel: 'Tgl 1' };

  if (select) {
    if (select.options.length < 40) {
      let opts = `<option value="1">Tanggal 1 (Kalender Standar 1 – Akhir Bulan)</option>`;
      opts += `<optgroup label="Akhir Bulan (H-N Sebelum Akhir Bulan)">`;
      opts += `<option value="eom:0">Hari Terakhir Bulan (Akhir Bulan / H-0)</option>`;
      for (let off = 1; off <= 10; off++) {
        opts += `<option value="eom:${off}">H-${off} Sebelum Akhir Bulan (${off} hari sebelum akhir bulan)</option>`;
      }
      opts += `</optgroup>`;
      opts += `<optgroup label="Tanggal Tetap (Tgl 2 – 31)">`;
      for (let d = 2; d <= 31; d++) {
        opts += `<option value="${d}">Setiap Tanggal ${d}${d >= 29 ? ' (menyesuaikan akhir bulan)' : ''}</option>`;
      }
      opts += `</optgroup>`;
      select.innerHTML = opts;
    }
    select.value = spec.optionValue;
    if (typeof syncSearchableSelectDisplay === 'function') {
      syncSearchableSelectDisplay('pref-custom-payday');
    }
  }

  if (resetBtn) {
    resetBtn.classList.toggle('hidden', !spec.isCustom);
  }
  const paydayWrap = document.getElementById('payday-actions-wrap');
  if (paydayWrap) {
    paydayWrap.classList.toggle('hidden', !spec.isCustom);
  }

  if (previewEl && typeof getCurrentReportingMonthStr === 'function' && typeof getReportingPeriodRange === 'function') {
    const activeMonthKey = getCurrentReportingMonthStr(spec);
    const range = getReportingPeriodRange(activeMonthKey, spec);
    if (range.isCustomCycle) {
      previewEl.innerHTML = `
        <span class="font-bold text-emerald-700">Siklus ${escapeHtml(spec.shortLabel)} Aktif (${escapeHtml(range.label)}):</span>
        <span class="font-semibold text-slate-800">${escapeHtml(range.shortRangeLabel)}</span>
        <span class="text-slate-500">(${range.daysInPeriod} hari • Berlaku di Dashboard, Anggaran, & Analisa)</span>
      `;
    } else {
      previewEl.innerHTML = `
        <span class="font-bold text-slate-700">Siklus Standar Kalender (${escapeHtml(range.label)}):</span>
        <span class="font-semibold text-slate-800">${escapeHtml(range.shortRangeLabel)}</span>
        <span class="text-slate-500">(${range.daysInPeriod} hari • Tanggal 1 s/d akhir bulan)</span>
      `;
    }
  }
}

function updateCustomPaydayPreference() {
  const select = document.getElementById('pref-custom-payday');
  if (!select) return;
  const rawVal = String(select.value || '1').trim();
  if (!uiPrefs || typeof uiPrefs !== 'object') {
    uiPrefs = typeof normalizeUiPrefs === 'function'
      ? normalizeUiPrefs({})
      : { customPaydayMode: 'date', customPaydayDate: 1, customPaydayEomOffset: 1 };
  }

  if (rawVal.startsWith('eom:')) {
    const rawOff = parseInt(rawVal.slice(4), 10);
    const nextOff = (!isNaN(rawOff) && rawOff >= 0 && rawOff <= 15) ? rawOff : 1;
    uiPrefs.customPaydayMode = 'eom';
    uiPrefs.customPaydayEomOffset = nextOff;
  } else {
    const raw = parseInt(rawVal, 10);
    const nextPayday = (!isNaN(raw) && raw >= 1 && raw <= 31) ? raw : 1;
    uiPrefs.customPaydayMode = 'date';
    uiPrefs.customPaydayDate = nextPayday;
  }

  const nextSpec = typeof getCustomPaydaySpec === 'function' ? getCustomPaydaySpec() : null;
  const activeMonth = typeof getCurrentReportingMonthStr === 'function'
    ? getCurrentReportingMonthStr(nextSpec)
    : `${curYear}-${curMonth}`;
  dashboardSelectedMonth = activeMonth;
  setVal('dash-month-selector', activeMonth);
  setVal('analysis-month-picker', activeMonth);
  setVal('budget-month-selector', activeMonth);

  if (typeof recordSettingsLog === 'function') {
    const labelText = nextSpec ? nextSpec.shortLabel : `Tgl ${uiPrefs.customPaydayDate}`;
    recordSettingsLog('Siklus Gajian', 'edit', labelText, [`Mode siklus laporan diubah ke ${nextSpec && nextSpec.isCustom ? labelText : 'Kalender Standar (Tgl 1)'}`]);
  }
  persistState(true);
  renderAll();

  const range = typeof getReportingPeriodRange === 'function' ? getReportingPeriodRange(activeMonth, nextSpec) : null;
  if (typeof showAppToast === 'function' && range) {
    const isCustom = nextSpec ? nextSpec.isCustom : (uiPrefs.customPaydayDate > 1);
    const labelText = nextSpec ? nextSpec.shortLabel : `Tgl ${uiPrefs.customPaydayDate}`;
    showAppToast(
      !isCustom ? 'Siklus Laporan Standar (Tgl 1)' : `Siklus ${labelText} Aktif`,
      `Periode aktif saat ini: ${range.label} (${range.shortRangeLabel}).`,
      { tone: 'emerald', duration: 4500 }
    );
  }
}

function resetCustomPaydayPreference() {
  const select = document.getElementById('pref-custom-payday');
  if (select) select.value = '1';
  updateCustomPaydayPreference();
}
	
	// ==================== FITUR BUKA/TUTUP (COLLAPSE) SERAGAM DI PENGATURAN ====================
let isSettingAccountCollapsed = JSON.parse(localStorage.getItem('vf_setting_acc_collapsed') || 'false');
let isSettingTxPrefCollapsed = JSON.parse(localStorage.getItem('vf_setting_txpref_collapsed') || 'false');
let isSettingPaydayCollapsed = JSON.parse(localStorage.getItem('vf_setting_payday_collapsed') || 'false');
let isSettingBackupCollapsed = JSON.parse(localStorage.getItem('vf_setting_backup_collapsed') || 'false');

function syncSettingCardCollapseState(bodyId, iconId, headerId, isCollapsed) {
  const body = document.getElementById(bodyId);
  const icon = document.getElementById(iconId);
  if (!body) return;
  const header = (headerId ? document.getElementById(headerId) : null) || body.previousElementSibling;

  if (isCollapsed) {
    body.classList.add('hidden');
    if (header) {
      header.classList.add('rounded-b-2xl');
      header.classList.remove('border-b');
    }
    if (icon) icon.setAttribute('data-lucide', 'chevron-down');
  } else {
    body.classList.remove('hidden');
    if (header) {
      header.classList.remove('rounded-b-2xl');
      header.classList.add('border-b');
    }
    if (icon) icon.setAttribute('data-lucide', 'chevron-up');
  }
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function toggleSettingAccountCollapse() {
  isSettingAccountCollapsed = !isSettingAccountCollapsed;
  localStorage.setItem('vf_setting_acc_collapsed', JSON.stringify(isSettingAccountCollapsed));
  applySettingAccountCollapseUI();
}

function applySettingAccountCollapseUI() {
  syncSettingCardCollapseState('setting-account-body', 'icon-chevron-acc-setting', 'header-account-setting', isSettingAccountCollapsed);
}

function toggleSettingTxPrefCollapse() {
  isSettingTxPrefCollapsed = !isSettingTxPrefCollapsed;
  localStorage.setItem('vf_setting_txpref_collapsed', JSON.stringify(isSettingTxPrefCollapsed));
  applySettingTxPrefCollapseUI();
}

function applySettingTxPrefCollapseUI() {
  syncSettingCardCollapseState('setting-txpref-body', 'icon-chevron-txpref-setting', 'header-txpref-setting', isSettingTxPrefCollapsed);
}

function toggleSettingPaydayCollapse() {
  isSettingPaydayCollapsed = !isSettingPaydayCollapsed;
  localStorage.setItem('vf_setting_payday_collapsed', JSON.stringify(isSettingPaydayCollapsed));
  applySettingPaydayCollapseUI();
}

function applySettingPaydayCollapseUI() {
  syncSettingCardCollapseState('setting-payday-body', 'icon-chevron-payday-setting', 'header-payday-setting', isSettingPaydayCollapsed);
}

function toggleSettingBackupCollapse() {
  isSettingBackupCollapsed = !isSettingBackupCollapsed;
  localStorage.setItem('vf_setting_backup_collapsed', JSON.stringify(isSettingBackupCollapsed));
  applySettingBackupCollapseUI();
}

function applySettingBackupCollapseUI() {
  syncSettingCardCollapseState('setting-backup-body', 'icon-chevron-backup-setting', 'header-backup-setting', isSettingBackupCollapsed);
}

let isSettingAppLockCollapsed = JSON.parse(localStorage.getItem('vf_setting_applock_collapsed') || 'false');

function toggleSettingAppLockCollapse() {
  isSettingAppLockCollapsed = !isSettingAppLockCollapsed;
  localStorage.setItem('vf_setting_applock_collapsed', JSON.stringify(isSettingAppLockCollapsed));
  applySettingAppLockCollapseUI();
}

function applySettingAppLockCollapseUI() {
  syncSettingCardCollapseState('setting-applock-body', 'icon-chevron-applock-setting', 'header-applock-setting', isSettingAppLockCollapsed);
}

let isSettingManualCollapsed = JSON.parse(localStorage.getItem('vf_setting_manual_collapsed') || 'false');

function toggleSettingManualCollapse() {
  isSettingManualCollapsed = !isSettingManualCollapsed;
  localStorage.setItem('vf_setting_manual_collapsed', JSON.stringify(isSettingManualCollapsed));
  applySettingManualCollapseUI();
}

function applySettingManualCollapseUI() {
  syncSettingCardCollapseState('setting-manual-body', 'icon-chevron-manual-setting', 'header-manual-setting', isSettingManualCollapsed);
}

let isSettingAndroidCollapsed = JSON.parse(localStorage.getItem('vf_setting_android_collapsed') || 'false');

function toggleSettingAndroidCollapse() {
  isSettingAndroidCollapsed = !isSettingAndroidCollapsed;
  localStorage.setItem('vf_setting_android_collapsed', JSON.stringify(isSettingAndroidCollapsed));
  applySettingAndroidCollapseUI();
}

function applySettingAndroidCollapseUI() {
  syncSettingCardCollapseState('setting-android-body', 'icon-chevron-android-setting', 'header-android-setting', isSettingAndroidCollapsed);
}

let isSettingDesktopCollapsed = JSON.parse(localStorage.getItem('vf_setting_desktop_collapsed') || 'false');

function toggleSettingDesktopCollapse() {
  isSettingDesktopCollapsed = !isSettingDesktopCollapsed;
  localStorage.setItem('vf_setting_desktop_collapsed', JSON.stringify(isSettingDesktopCollapsed));
  applySettingDesktopCollapseUI();
}

function applySettingDesktopCollapseUI() {
  syncSettingCardCollapseState('setting-desktop-body', 'icon-chevron-desktop-setting', 'header-desktop-setting', isSettingDesktopCollapsed);
}

