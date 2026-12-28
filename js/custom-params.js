// ==================== Custom Transaction Parameters & Form Integration ====================

	// ==================== PENGENDALI PARAMETER KUSTOM DI PENGATURAN ====================
let isCustomParamCollapsed = JSON.parse(localStorage.getItem('vf_setting_param_collapsed') || 'false');

function toggleCustomParamCollapse() {
  isCustomParamCollapsed = !isCustomParamCollapsed;
  localStorage.setItem('vf_setting_param_collapsed', JSON.stringify(isCustomParamCollapsed));
  applyCustomParamCollapseUI();
}

function applyCustomParamCollapseUI() {
  if (typeof syncSettingCardCollapseState === 'function') {
    syncSettingCardCollapseState('setting-custom-param-body', 'icon-chevron-param-setting', 'header-param-setting', isCustomParamCollapsed);
    return;
  }
  const body = document.getElementById('setting-custom-param-body');
  const icon = document.getElementById('icon-chevron-param-setting');
  const header = document.getElementById('header-param-setting');
  if (!body) return;

  if (isCustomParamCollapsed) {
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

function clearCustomParamSearch() {
  setVal('param-search-input', '');
  const btn = document.getElementById('param-search-clear');
  if (btn) btn.classList.add('hidden');
  renderCustomParameters();
}

function resetCustomParamFilterAndSort() {
  setVal('param-search-input', '');
  const btn = document.getElementById('param-search-clear');
  if (btn) btn.classList.add('hidden');
  setVal('param-filter-category', 'ALL');
  setVal('param-sort', 'subcat-asc');
  renderCustomParameters();
}

function renderCustomParameters() {
  const container = document.getElementById('custom-parameters-list');
  const headerBadge = document.getElementById('badge-param-count-header');
  const filterCountEl = document.getElementById('param-filter-count');
  const catFilterSelect = document.getElementById('param-filter-category');

  normalizeCustomParametersData();

  if (headerBadge) headerBadge.textContent = `${customParameters.length} Parameter`;

  if (catFilterSelect) {
    const prevFilterVal = catFilterSelect.value || 'ALL';
    const uniqueCats = Array.from(new Set(customParameters.map(cp => cp.categoryId)))
      .map(cId => categories.find(cat => cat.id === cId))
      .filter(Boolean)
      .sort((a, b) => compareLabelsAsc(a.name, b.name));
    catFilterSelect.innerHTML = `<option value="ALL">Semua Kategori</option>` +
      uniqueCats.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
    catFilterSelect.value = uniqueCats.some(c => c.id === prevFilterVal) ? prevFilterVal : 'ALL';
    if (typeof syncSearchableSelectDisplay === 'function') {
      syncSearchableSelectDisplay('param-filter-category');
    }
  }

  if (!container) return;

  const searchInput = document.getElementById('param-search-input');
  const query = (searchInput?.value || '').trim().toLowerCase();
  const clearBtn = document.getElementById('param-search-clear');
  if (clearBtn) {
    if (query) clearBtn.classList.remove('hidden');
    else clearBtn.classList.add('hidden');
  }

  const selectedCatFilter = catFilterSelect?.value || 'ALL';
  const sortOpt = document.getElementById('param-sort')?.value || 'subcat-asc';

  let items = customParameters.map(cp => {
    const cat = categories.find(c => c.id === cp.categoryId);
    return { ...cp, catName: cat?.name || 'Kategori' };
  });

  if (selectedCatFilter !== 'ALL') {
    items = items.filter(it => it.categoryId === selectedCatFilter);
  }

  if (query) {
    items = items.filter(it => 
      it.subcategory.toLowerCase().includes(query) ||
      it.catName.toLowerCase().includes(query) ||
      it.parameters.some(p => p.name.toLowerCase().includes(query) || (p.unit && p.unit.toLowerCase().includes(query)))
    );
  }

  if (sortOpt === 'subcat-asc') items.sort((a, b) => a.subcategory.localeCompare(b.subcategory, 'id'));
  else if (sortOpt === 'subcat-desc') items.sort((a, b) => b.subcategory.localeCompare(a.subcategory, 'id'));
  else if (sortOpt === 'count-desc') items.sort((a, b) => b.parameters.length - a.parameters.length);

  if (filterCountEl) filterCountEl.textContent = `Menampilkan ${items.length} parameter`;

  if (items.length === 0) {
    if (customParameters.length === 0) {
      container.innerHTML = `
        <div class="col-span-full p-5 sm:p-6 text-center space-y-3 border border-dashed border-slate-200 rounded-xl bg-slate-50/70">
          <div class="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-200 flex items-center justify-center mx-auto">
            <i data-lucide="gauge" class="w-5 h-5"></i>
          </div>
          <div class="space-y-1">
            <p class="text-xs sm:text-sm font-bold text-slate-800">Belum ada Parameter Kustom Transaksi</p>
            <p class="text-xs text-slate-500 max-w-md mx-auto">Tambahkan kolom detail khusus (seperti Liter BBM, kWh Listrik, atau Jumlah Porsi) agar grafik di menu Tren bisa menghitung biaya per unit otomatis.</p>
          </div>
          <div class="max-w-md mx-auto p-3 rounded-xl bg-white border border-slate-200 text-left text-[11px] text-slate-600 space-y-1 shadow-2xs">
            <span class="text-[10px] font-bold uppercase tracking-wider text-indigo-600 block">Contoh Pengisian</span>
            <div>• Subkategori: <strong>Bensin</strong> &rarr; Kolom: <code>Volume (Liter)</code> &amp; <code>Odometer (km)</code></div>
            <div>• Saat catat transaksi Rp 100.000 &amp; isi 10 Liter, otomatis dianalisa sebagai <code>Rp 10.000/Liter</code>.</div>
          </div>
          <div class="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button type="button" onclick="openCustomParamStarterPreset('bensin')" class="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition">
              <i data-lucide="sparkles" class="w-3.5 h-3.5"></i> Contoh: BBM (Liter)
            </button>
            <button type="button" onclick="openCustomParamStarterPreset('listrik')" class="h-8 px-3 rounded-lg bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-semibold inline-flex items-center gap-1 transition">
              + Listrik (kWh)
            </button>
            <button type="button" onclick="openCustomParamModal()" class="h-8 px-3 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-semibold inline-flex items-center gap-1 transition">
              + Atur Sendiri
            </button>
          </div>
        </div>
      `;
    } else {
      container.innerHTML = `<div class="col-span-full py-8 text-center text-xs text-slate-400 italic">Tidak ada parameter kustom yang cocok dengan pencarian atau filter.</div>`;
    }
    lucide.createIcons();
    return;
  }

  container.innerHTML = items.map(item => `
    <div class="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-between space-y-3">
      <div>
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0 flex-1">
            <h4 class="font-bold text-slate-900 text-sm truncate">${escapeHtml(item.subcategory)}</h4>
            <span class="text-[11px] text-slate-400 block truncate">${escapeHtml(item.catName)}</span>
          </div>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border border-indigo-200 bg-indigo-50 text-indigo-700 shrink-0">
            ${item.parameters.length} Kolom
          </span>
        </div>

        <!-- TAGS PARAMETER DENGAN SATUAN -->
        <div class="flex flex-wrap gap-1 mt-2.5">
          ${item.parameters.map(p => `
            <span class="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 font-medium text-[11px] flex items-center gap-1 shadow-2xs">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              <span>${escapeHtml(p.name)}${p.unit ? ` <strong class="text-slate-400">(${escapeHtml(p.unit)})</strong>` : ''}</span>
            </span>
          `).join('')}
        </div>
      </div>

      <div class="flex items-center justify-end gap-1.5 pt-2.5 border-t border-slate-200/70">
        <button type="button" onclick="openCustomParamModal('${item.id}')" data-tooltip="Ubah parameter" aria-label="Ubah parameter" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 transition shrink-0">
          <i data-lucide="edit-3" class="w-4 h-4"></i>
        </button>
        <button type="button" onclick="deleteCustomParameter('${item.id}')" data-tooltip="Hapus parameter" aria-label="Hapus parameter" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition shrink-0">
          <i data-lucide="trash-2" class="w-4 h-4"></i>
        </button>
      </div>
    </div>
  `).join('');
  lucide.createIcons();
}

// Modal Create / Edit Parameter
function openCustomParamModal(editId = null) {
  const catSelect = document.getElementById('param-modal-category');
  const subSelect = document.getElementById('param-modal-subcategory');
  const fieldsList = document.getElementById('param-modal-fields-list');

  if (catSelect) {
    const sortedCats = [...categories].sort((a, b) => compareLabelsAsc(a.name, b.name));
    catSelect.innerHTML = `<option value="">-- Pilih Kategori --</option>` + 
      sortedCats.map(c => `<option value="${c.id}">${escapeHtml(c.name)} (${c.type === 'income' ? 'Pemasukan' : 'Pengeluaran'})</option>`).join('');
  }

  if (fieldsList) fieldsList.innerHTML = '';

  if (editId) {
    const item = customParameters.find(cp => String(cp.id) === String(editId));
    if (!item) return;

    setText('param-modal-title', 'Ubah Parameter Kustom');
    setVal('param-id', item.id);
    setVal('param-modal-category', item.categoryId);

    onParamModalCategoryChange(item.subcategory);

    (item.parameters || []).forEach(p => {
      const pName = typeof p === 'string' ? p : (p.name || '');
      const pUnit = typeof p === 'string' ? '' : (p.unit || '');
      addParamInputField(pName, pUnit);
    });
  } else {
    setText('param-modal-title', 'Tambah Parameter Kustom');
    setVal('param-id', '');
    if (catSelect) catSelect.value = '';
    if (subSelect) subSelect.innerHTML = `<option value="">-- Pilih Kategori Dahulu --</option>`;
    addParamInputField('', '');
  }

  if (typeof syncSearchableSelectDisplay === 'function') {
    syncSearchableSelectDisplay('param-modal-category');
    syncSearchableSelectDisplay('param-modal-subcategory');
  }
  openModal('custom-parameter-modal');
  lucide.createIcons();
}

function openCustomParamStarterPreset(presetKey) {
  const presets = {
    bensin: {
      subHints: ['bensin', 'bbm', 'bahan bakar', 'transport'],
      fields: [
        { name: 'Volume', unit: 'Liter' },
        { name: 'Odometer', unit: 'km' }
      ]
    },
    listrik: {
      subHints: ['listrik', 'pln', 'token'],
      fields: [
        { name: 'Energi', unit: 'kWh' }
      ]
    },
    kuliner: {
      subHints: ['makan siang', 'restoran', 'groceries', 'kopi'],
      fields: [
        { name: 'Jumlah', unit: 'Porsi' }
      ]
    }
  };
  const cfg = presets[presetKey] || presets.bensin;
  openCustomParamModal(null);

  let matchedCatId = '';
  let matchedSub = '';
  for (const hint of cfg.subHints) {
    for (const c of (categories || [])) {
      if (c.type !== 'expense') continue;
      const sub = (c.subcategories || []).find(s => String(s).toLowerCase().includes(hint));
      if (sub) {
        matchedCatId = c.id;
        matchedSub = sub;
        break;
      }
    }
    if (matchedCatId) break;
  }

  if (matchedCatId) {
    setVal('param-modal-category', matchedCatId);
    onParamModalCategoryChange(matchedSub);
  }

  const fieldsList = document.getElementById('param-modal-fields-list');
  if (fieldsList) fieldsList.innerHTML = '';
  cfg.fields.forEach(f => addParamInputField(f.name, f.unit));

  if (typeof syncSearchableSelectDisplay === 'function') {
    syncSearchableSelectDisplay('param-modal-category');
    syncSearchableSelectDisplay('param-modal-subcategory');
  }
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function onParamModalCategoryChange(selectedSub = '') {
  const catId = document.getElementById('param-modal-category')?.value;
  const subSelect = document.getElementById('param-modal-subcategory');
  if (!subSelect) return;

  const cat = categories.find(c => c.id === catId);
  if (cat && cat.subcategories && cat.subcategories.length > 0) {
    const sortedSubs = [...cat.subcategories].sort((a, b) => compareLabelsAsc(a, b));
    subSelect.innerHTML = `<option value="">-- Pilih Subkategori --</option>` + 
      sortedSubs.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
    if (selectedSub) subSelect.value = selectedSub;
  } else {
    subSelect.innerHTML = `<option value="">Tidak ada subkategori pada kategori ini</option>`;
    subSelect.value = '';
  }
  if (typeof syncSearchableSelectDisplay === 'function') {
    syncSearchableSelectDisplay('param-modal-subcategory');
  }
}
	
// Sanitasi data lama (jika sebelumnya parameter berupa string biasa, ubah ke objek { name, unit })
function normalizeCustomParametersData() {
  if (!Array.isArray(customParameters)) {
    customParameters = [];
    return;
  }
  const hasCatRegistry = typeof categories !== 'undefined' && Array.isArray(categories) && categories.length > 0;
  const validCatIds = hasCatRegistry ? new Set(categories.map(c => String(c.id))) : null;
  const dedupedByKey = new Map();

  customParameters.forEach((cp, idx) => {
    if (!cp || typeof cp !== 'object') return;
    const catId = String(cp.categoryId || '').trim();
    const subcat = String(cp.subcategory || '').trim();
    if (!catId || !subcat) return;
    if (validCatIds && !validCatIds.has(catId)) return;

    const normParams = [];
    const seenParamNames = new Set();
    (Array.isArray(cp.parameters) ? cp.parameters : []).forEach(p => {
      const pName = String(typeof p === 'string' ? p : (p && p.name ? p.name : '')).trim();
      const pUnit = String(typeof p === 'string' ? '' : (p && p.unit ? p.unit : '')).trim();
      const pLower = pName.toLowerCase();
      if (!pName || seenParamNames.has(pLower)) return;
      seenParamNames.add(pLower);
      normParams.push({ name: pName, unit: pUnit });
    });
    if (normParams.length === 0) return;

    const key = `${catId}::${subcat.toLowerCase()}`;
    if (!dedupedByKey.has(key)) {
      dedupedByKey.set(key, {
        id: cp.id || ('param-' + Date.now() + '-' + idx),
        categoryId: catId,
        subcategory: subcat,
        parameters: normParams
      });
    } else {
      const existing = dedupedByKey.get(key);
      const existingNames = new Set(existing.parameters.map(p => p.name.toLowerCase()));
      normParams.forEach(p => {
        if (!existingNames.has(p.name.toLowerCase())) {
          existingNames.add(p.name.toLowerCase());
          existing.parameters.push(p);
        }
      });
    }
  });

  customParameters = Array.from(dedupedByKey.values());
}

// ==================== PENGATUR URUTAN POSISI PARAMETER KUSTOM ====================
function moveParamFieldRow(btn, direction) {
  const row = btn.closest('.param-row-item');
  if (!row) return;

  if (direction === 'up') {
    const prev = row.previousElementSibling;
    if (prev && prev.classList.contains('param-row-item')) {
      row.parentNode.insertBefore(row, prev);
    }
  } else if (direction === 'down') {
    const next = row.nextElementSibling;
    if (next && next.classList.contains('param-row-item')) {
      row.parentNode.insertBefore(next, row);
    }
  }
  lucide.createIcons();
}

function addParamInputField(name = '', unit = '') {
  const container = document.getElementById('param-modal-fields-list');
  if (!container) return;

  const rowId = 'param-row-' + Date.now() + '-' + Math.random().toString().slice(2, 6);
  const div = document.createElement('div');
  div.id = rowId;
  div.className = 'param-row-item flex items-center gap-1.5 p-1 bg-slate-50 rounded-xl border border-slate-200/80';
  div.innerHTML = `
    <!-- Tombol Pengatur Posisi Urutan Naik/Turun -->
    <div class="flex flex-col gap-0.5 shrink-0">
      <button type="button" onclick="moveParamFieldRow(this, 'up')" data-tooltip="Geser ke atas" aria-label="Geser ke atas" class="w-6 h-6 inline-flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 transition">
        <i data-lucide="chevron-up" class="w-3.5 h-3.5"></i>
      </button>
      <button type="button" onclick="moveParamFieldRow(this, 'down')" data-tooltip="Geser ke bawah" aria-label="Geser ke bawah" class="w-6 h-6 inline-flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 transition">
        <i data-lucide="chevron-down" class="w-3.5 h-3.5"></i>
      </button>
    </div>

    <div class="relative flex-1 min-w-0">
      <input type="text" value="${escapeHtml(name)}" placeholder="Nama Parameter (misal: SPBU)" class="param-input-name w-full h-9 px-2.5 border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500 font-semibold text-xs bg-white" required />
    </div>
    <div class="w-20 shrink-0">
      <input type="text" value="${escapeHtml(unit)}" placeholder="Satuan (km)" class="param-input-unit w-full h-9 px-2 border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500 font-medium text-xs text-center bg-white" />
    </div>
    <button type="button" onclick="document.getElementById('${rowId}').remove()" data-tooltip="Hapus kolom parameter" aria-label="Hapus kolom parameter" class="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition shrink-0">
      <i data-lucide="trash-2" class="w-4 h-4"></i>
    </button>
  `;
  container.appendChild(div);
  lucide.createIcons();
}

function saveCustomParameter(e) {
  e.preventDefault();
  const id = document.getElementById('param-id')?.value;
  const categoryId = document.getElementById('param-modal-category')?.value;
  const subcategory = document.getElementById('param-modal-subcategory')?.value;

  if (!categoryId || !subcategory) {
    showAppAlert('Harap pilih Kategori dan Subkategori terlebih dahulu!');
    return;
  }

  const rows = document.querySelectorAll('#param-modal-fields-list > div');
  const paramsList = [];

  rows.forEach(r => {
    const nameInp = r.querySelector('.param-input-name');
    const unitInp = r.querySelector('.param-input-unit');
    const nameVal = nameInp ? toSmartTitleCase(nameInp.value.trim()) : '';
    const unitVal = unitInp ? unitInp.value.trim() : '';

    if (nameVal) {
      paramsList.push({ name: nameVal, unit: unitVal });
    }
  });

  if (paramsList.length === 0) {
    showAppAlert('Harap masukkan setidaknya satu nama parameter!');
    return;
  }

  const duplicate = customParameters.find(cp => 
    String(cp.id) !== String(id) && 
    cp.categoryId === categoryId && 
    cp.subcategory.toLowerCase() === subcategory.toLowerCase()
  );

  if (duplicate) {
    showAppAlert(`Subkategori "${subcategory}" sudah memiliki pengaturan parameter. Gunakan tombol ubah untuk mengeditnya.`);
    return;
  }

  const catObj = Array.isArray(categories) ? categories.find(c => c.id === categoryId) : null;
  const paramLabel = `${catObj ? catObj.name : categoryId} • ${subcategory}`;
  if (id && id.trim() !== '') {
    const idx = customParameters.findIndex(cp => String(cp.id) === String(id));
    if (idx !== -1) {
      const prevParams = (customParameters[idx].parameters || []).map(p => (typeof p === 'string' ? p : `${p.name}${p.unit ? ` (${p.unit})` : ''}`)).join(', ');
      customParameters[idx] = {
        id: String(id),
        categoryId,
        subcategory,
        parameters: paramsList
      };
      if (typeof recordSettingsLog === 'function') {
        const nextParams = paramsList.map(p => (typeof p === 'string' ? p : `${p.name}${p.unit ? ` (${p.unit})` : ''}`)).join(', ');
        recordSettingsLog('Parameter Kustom', 'edit', paramLabel, [`Parameter: [${prevParams || '-'}] → [${nextParams || '-'}]`]);
      }
    }
  } else {
    customParameters.unshift({
      id: 'param-' + Date.now() + '-' + Math.random().toString().slice(2, 6),
      categoryId,
      subcategory,
      parameters: paramsList
    });
    if (typeof recordSettingsLog === 'function') {
      const nextParams = paramsList.map(p => (typeof p === 'string' ? p : `${p.name}${p.unit ? ` (${p.unit})` : ''}`)).join(', ');
      recordSettingsLog('Parameter Kustom', 'add', paramLabel, [`Parameter: ${nextParams || '-'}`]);
    }
  }

  persistState(true);
  closeModal('custom-parameter-modal');
  renderCustomParameters();
  showAppAlert('Parameter kustom berhasil disimpan!', 'Berhasil');
}

async function deleteCustomParameter(id) {
  const target = customParameters.find(cp => String(cp.id) === String(id));
  if (await showAppConfirm('Hapus pengaturan parameter kustom untuk subkategori ini?', 'Hapus Parameter')) {
    customParameters = customParameters.filter(cp => String(cp.id) !== String(id));
    if (typeof recordSettingsLog === 'function' && target) {
      const catObj = Array.isArray(categories) ? categories.find(c => c.id === target.categoryId) : null;
      recordSettingsLog('Parameter Kustom', 'delete', `${catObj ? catObj.name : target.categoryId} • ${target.subcategory}`, ['Konfigurasi parameter dihapus']);
    }
    persistState(true);
    renderCustomParameters();
  }
}
	
	// ==================== INTEGRASI PARAMETER DI FORM TRANSAKSI ====================
// ==================== INTEGRASI PARAMETER RESPONSIF & ANTI-DUPLIKASI ====================
let isTxParamPanelOpen = false;

function getConfiguredCustomParamNamesSet() {
  const names = new Set();
  if (Array.isArray(customParameters)) {
    customParameters.forEach(cp => {
      (cp.parameters || []).forEach(p => {
        const n = (typeof p === 'string' ? p : (p && p.name ? p.name : '')).trim().toLowerCase();
        if (n) names.add(n);
      });
    });
  }
  return names;
}

// Bersihkan catatan hanya dari baris parameter kustom agar bullet catatan biasa user tidak terhapus
function stripBulletParameters(text) {
  if (!text) return '';
  const knownNames = getConfiguredCustomParamNamesSet();
  return text
    .split('\n')
    .filter(line => {
      const trimmed = line.trim();
      const m = trimmed.match(/^([•\-*])\s*([^:]+):\s*(.*)$/);
      if (!m) return true;
      const key = m[2].trim().toLowerCase();
      // Hapus hanya jika memakai bullet khusus FinTrack (•) atau namanya cocok dengan parameter kustom yang terdaftar
      return !(m[1] === '•' || knownNames.has(key));
    })
    .join('\n')
    .trim();
}

function getCustomParamConfigForTx(catId, subcat) {
  const cleanCat = String(catId || '').trim();
  const cleanSub = String(subcat || '').trim().toLowerCase();
  if (!cleanCat || !cleanSub || !Array.isArray(customParameters)) return null;
  const config = customParameters.find(cp =>
    String(cp.categoryId) === cleanCat &&
    String(cp.subcategory || '').trim().toLowerCase() === cleanSub
  );
  return (config && Array.isArray(config.parameters) && config.parameters.length > 0) ? config : null;
}

function toggleTxCustomParamsPanel() {
  isTxParamPanelOpen = !isTxParamPanelOpen;
  applyTxParamPanelState();
}

function applyTxParamPanelState() {
  const modalCard = document.getElementById('tx-modal-card');
  const col1 = document.getElementById('tx-col-1');
  const col2 = document.getElementById('tx-col-2');
  const tagNoteGroup = document.getElementById('tx-tag-note-group');
  const panel = document.getElementById('tx-custom-params-panel');
  const icon = document.getElementById('icon-tx-param-chevron');
  const toggleBtn = document.getElementById('btn-tx-param-toggle');
  const splitChk = document.getElementById('tx-is-split-chk');
  const txType = document.querySelector('input[name="tx-type"]:checked')?.value || 'expense';
  const splitActive = Boolean(splitChk && splitChk.checked && txType !== 'transfer');
  const isMobile = window.innerWidth < 768;

  if (!panel || !modalCard) return;

  if (tagNoteGroup) {
    if (splitActive && col1 && tagNoteGroup.parentNode !== col1) {
      col1.appendChild(tagNoteGroup);
    } else if (!splitActive && col2 && tagNoteGroup.parentNode !== col2) {
      col2.appendChild(tagNoteGroup);
    }
  }

  if (splitActive) {
    panel.classList.add('hidden');
    if (toggleBtn) toggleBtn.classList.add('hidden');
    modalCard.classList.remove('md:max-w-4xl');
    modalCard.classList.add('max-w-md', 'md:max-w-2xl');
    if (icon) icon.setAttribute('data-lucide', isMobile ? 'chevron-down' : 'chevron-right');
  } else if (isTxParamPanelOpen) {
    panel.classList.remove('hidden');
    if (toggleBtn) toggleBtn.classList.remove('animate-pulse');

    if (isMobile) {
      // DI HP: Panel membuka ke bawah
      modalCard.classList.remove('md:max-w-2xl', 'md:max-w-4xl');
      modalCard.classList.add('max-w-md');
      if (icon) icon.setAttribute('data-lucide', 'chevron-up');
    } else {
      // DI PC: Kolom ke-3 muncul khusus hanya saat kategori memiliki parameter kustom
      modalCard.classList.remove('max-w-md', 'md:max-w-2xl');
      modalCard.classList.add('md:max-w-4xl');
      if (icon) icon.setAttribute('data-lucide', 'chevron-left');
    }
  } else {
    panel.classList.add('hidden');
    modalCard.classList.remove('md:max-w-4xl');
    modalCard.classList.add('max-w-md', 'md:max-w-2xl');

    if (icon) icon.setAttribute('data-lucide', isMobile ? 'chevron-down' : 'chevron-right');
  }
  lucide.createIcons();
}

function updateTxCustomParameterFields(existingParamValues = {}) {
  const catId = document.getElementById('tx-category')?.value;
  const subVal = (document.getElementById('tx-subcategory')?.value || '').trim();
  const toggleBtn = document.getElementById('btn-tx-param-toggle');
  const panel = document.getElementById('tx-custom-params-panel');
  const subNameEl = document.getElementById('tx-custom-params-subname');
  const fieldsContainer = document.getElementById('tx-custom-params-fields');

  if (!fieldsContainer) return;

  if (!catId || !subVal) {
    if (toggleBtn) toggleBtn.classList.add('hidden');
    if (panel) panel.classList.add('hidden');
    fieldsContainer.innerHTML = '';
    isTxParamPanelOpen = false;
    applyTxParamPanelState();
    return;
  }

  const config = customParameters.find(cp => 
    cp.categoryId === catId && 
    cp.subcategory.toLowerCase() === subVal.toLowerCase()
  );

  if (config && config.parameters && config.parameters.length > 0) {
    if (subNameEl) subNameEl.textContent = config.subcategory;
    if (toggleBtn) {
      toggleBtn.classList.remove('hidden');
      toggleBtn.classList.add('animate-pulse');
    }

    // Susun kolom parameter SELALU MENURUN (1 kolom per baris)
    fieldsContainer.innerHTML = config.parameters.map((p) => {
      const pName = typeof p === 'string' ? p : (p.name || '');
      const pUnit = typeof p === 'string' ? '' : (p.unit || '');
      const cleanKey = pName.toLowerCase().trim();
      const val = existingParamValues[cleanKey] || '';

      return `
        <div>
          <label class="font-bold text-slate-700 block mb-1 text-[11px] truncate">
            ${escapeHtml(pName)} ${pUnit ? `<span class="text-slate-400 font-normal">(${escapeHtml(pUnit)})</span>` : ''}
          </label>
          <div class="relative">
            <input type="text" data-param-name="${escapeHtml(pName)}" data-param-unit="${escapeHtml(pUnit)}" value="${escapeHtml(val)}" placeholder="Isi ${escapeHtml(pName)}..." class="tx-param-field-val w-full h-9 ${pUnit ? 'pr-9' : 'pr-3'} pl-2.5 border border-slate-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-indigo-500 bg-white font-medium shadow-2xs" />
            ${pUnit ? `<span class="absolute right-2.5 top-2.5 text-[11px] text-slate-400 font-bold pointer-events-none">${escapeHtml(pUnit)}</span>` : ''}
          </div>
        </div>
      `;
    }).join('');
    lucide.createIcons();

    // Buka panel otomatis agar kolom langsung terlihat
    isTxParamPanelOpen = true;
    applyTxParamPanelState();
  } else {
    if (toggleBtn) toggleBtn.classList.add('hidden');
    if (panel) panel.classList.add('hidden');
    fieldsContainer.innerHTML = '';
    isTxParamPanelOpen = false;
    applyTxParamPanelState();
  }
}

function parseNoteAndParameters(fullNote, catId = '', subcat = '') {
  if (!fullNote) return { mainNote: '', paramValues: {} };

  const knownNames = getConfiguredCustomParamNamesSet();
  const activeCfg = (catId && subcat) ? getCustomParamConfigForTx(catId, subcat) : null;
  const lines = fullNote.split(/\r?\n/);
  const mainLines = [];
  const paramValues = {};

  lines.forEach(line => {
    const trimmed = line.trim();
    const match = trimmed.match(/^([•\-*])\s*([^:]+):\s*(.*)$/);
    if (match && (match[1] === '•' || knownNames.has(match[2].trim().toLowerCase()))) {
      const pName = match[2].trim().toLowerCase();
      let pVal = match[3].trim();

      // Bersihkan satuan: prioritaskan konfigurasi parameter aktif agar tidak salah potong satuan milik kategori lain
      let stripped = false;
      if (activeCfg && Array.isArray(activeCfg.parameters)) {
        const activeParam = activeCfg.parameters.find(p => {
          const n = (typeof p === 'string' ? p : (p && p.name ? p.name : '')).trim().toLowerCase();
          return n === pName;
        });
        if (activeParam) {
          const unit = typeof activeParam === 'string' ? '' : (activeParam.unit || '').trim();
          if (unit && pVal.toLowerCase().endsWith(' ' + unit.toLowerCase())) {
            pVal = pVal.slice(0, -(unit.length + 1)).trim();
          }
          stripped = true;
        }
      }

      if (!stripped && !activeCfg) {
        (Array.isArray(customParameters) ? customParameters : []).some(cp => {
          return (cp.parameters || []).some(p => {
            const n = (typeof p === 'string' ? p : (p && p.name ? p.name : '')).trim().toLowerCase();
            const unit = typeof p === 'string' ? '' : (p.unit || '').trim();
            if (n === pName && unit && pVal.toLowerCase().endsWith(' ' + unit.toLowerCase())) {
              pVal = pVal.slice(0, -(unit.length + 1)).trim();
              return true;
            }
            return false;
          });
        });
      }

      paramValues[pName] = pVal;
    } else {
      if (trimmed) {
        mainLines.push(line);
      }
    }
  });

  return {
    mainNote: mainLines.join('\n').trim(),
    paramValues
  };
}
