// ==================== Interactive On-Page Spotlight Tour ("Jelaskan Halaman Ini") ====================

let activePageTourState = null;

function _findVisibleTourElement(selectorList) {
  if (typeof document === 'undefined' || !selectorList) return null;
  const parts = String(selectorList).split(',').map(s => s.trim()).filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    const candidates = document.querySelectorAll(parts[i]);
    for (let j = 0; j < candidates.length; j++) {
      const el = candidates[j];
      if (!el || el.classList?.contains('hidden')) continue;
      let hiddenAncestor = false;
      let p = el.parentElement;
      while (p && p !== document.body) {
        if (p.classList?.contains('hidden')) {
          hiddenAncestor = true;
          break;
        }
        p = p.parentElement;
      }
      if (hiddenAncestor) continue;
      if (typeof el.getBoundingClientRect === 'function') {
        const rect = el.getBoundingClientRect();
        if (rect && rect.width > 0 && rect.height > 0) return el;
      } else {
        return el;
      }
    }
  }
  return null;
}

function getPageTourStepsForCurrentContext(forcedContext = null) {
  const txModal = typeof document !== 'undefined' ? document.getElementById('transaction-modal') : null;
  const isTxOpen = txModal && !txModal.classList.contains('hidden');
  const ctx = forcedContext || (isTxOpen ? 'transaction-modal' : (typeof currentActiveTab !== 'undefined' ? currentActiveTab : 'dashboard'));

  const catalogs = {
    'transaction-modal': {
      contextLabel: 'Pop-up Catat Transaksi',
      steps: [
        { selector: '#tx-modal-templates-wrap, #tx-tpl-chips-container', title: 'Template Cepat & Saran Diabaikan', desc: 'Klik chip template untuk mengisi form dalam 1 detik. Saran transaksi rutin yang Anda tolak tersimpan aman di tombol Saran Diabaikan.' },
        { selector: 'input[name="tx-type"]', title: 'Pilih Tipe Transaksi', desc: 'Tentukan Pengeluaran, Pemasukan, atau Transfer antar rekening (lengkap dengan opsi Biaya Admin Transfer).' },
        { selector: '#tx-amount', title: 'Nominal & Auto-Advance', desc: 'Isi angka nominal di sini. Jika dibuka lewat Long-Press tombol "+", tekan Enter (PC) atau Selesai pada Numpad (HP) untuk melompat otomatis ke Kategori.' },
        { selector: '#tx-account', title: 'Sumber Dana (Rekening)', desc: 'Pilih rekening sumber dana. Nilai default otomatis terisi sesuai pengaturan di Preferensi Default Form.' },
        { selector: '#tx-category', title: 'Kategori & Subkategori', desc: 'Pilih kategori dan subkategori (ketik untuk mencari cepat). Tersedia tombol + Cepat bila perlu membuat kategori baru.' },
        { selector: '#tx-is-split-chk', title: 'Split Transaksi Multi-Kategori', desc: 'Centang opsi ini untuk memecah 1 total pembayaran (misal struk belanja) ke beberapa kategori berbeda sekaligus.' },
        { selector: '#tx-note', title: 'Keterangan & Simpan via Enter', desc: 'Tulis catatan transaksi. Tekan Enter untuk langsung menyimpan transaksi, atau Shift+Enter untuk baris baru.' },
        { selector: '#btn-tx-submit', title: 'Simpan Transaksi', desc: 'Menyimpan mutasi ke penyimpanan lokal secara instan dan menjadwalkan sinkronisasi ke Google Drive.' }
      ]
    },
    dashboard: {
      contextLabel: 'Menu Dashboard',
      steps: [
        { selector: '#btn-global-privacy', title: 'Mode Privasi Global (1-Klik)', desc: 'Menyamarkan atau menampilkan kembali seluruh nominal uang di layar agar aman saat membuka aplikasi di tempat umum.' },
        { selector: '#sync-status-badge-btn', title: 'Indikator Status Cloud Sync', desc: 'Menunjukkan status sinkronisasi Google Drive. Saat bertuliskan Perlu Refresh setelah lama ditinggal, klik pertama di layar otomatis memperbarui token & sinkron.' },
        { selector: '#btn-header-add-tx, #mobile-fab-add', title: 'Catat Transaksi (+ Long-Press Mode Cepat)', desc: 'Klik untuk form biasa, atau tekan tahan (~450ms) untuk mengaktifkan Mode Cepat Auto-Advance dari Nominal → Kategori → Subkategori → Keterangan.' },
        { selector: '#dash-month-selector', title: 'Pemilih Bulan & Siklus Gajian', desc: 'Ubah bulan analisis menggunakan panah kiri/kanan, kalender cepat, atau tombol Bulan Ini (mengikuti jadwal gajian kustom Anda).' },
        { selector: '[onclick="openDashboardLayoutModal()"]', title: 'Kustomisasi Tata Letak Dashboard', desc: 'Atur urutan naik/turun atau sembunyikan kartu widget Dashboard sesuai kebutuhan pemantauan Anda.' },
        { selector: '[data-dash-section="metrics"]', title: '4 Metrik Utama Keuangan', desc: 'Menampilkan Kekayaan Bersih, Pemasukan, Pengeluaran, dan Arus Kas Bersih lengkap dengan saklar privasi per kartu.' },
        { selector: '#dash-daily-spend-widget', title: 'Widget Laju Belanja Harian', desc: 'Memantau rata-rata pengeluaran per hari berjalan dan proyeksi total belanja di akhir periode bulan ini.' },
        { selector: '[data-dash-section="yearly_chart"]', title: 'Grafik Arus Kas Tahunan (12 Bulan)', desc: 'Membandingkan pemasukan dan pengeluaran sepanjang tahun; gunakan pemilih tahun untuk meninjau riwayat tahun sebelumnya.' }
      ]
    },
    transactions: {
      contextLabel: 'Menu Transaksi',
      steps: [
        { selector: '#filter-month', title: 'Filter Periode & Semua Waktu', desc: 'Pilih bulan tertentu atau centang Semua Waktu untuk melihat seluruh riwayat mutasi Anda.' },
        { selector: '[onclick="openExportModal(\'pdf\')"], #btn-mobile-io', title: 'Impor Bank & Ekspor PDF/Excel', desc: 'Ekspor riwayat transaksi (Format Standar atau Per Rekening) ke PDF/Excel beserta pratinjau A4, atau impor mutasi CSV/Excel bank.' },
        { selector: '#tx-quick-templates-bar', title: 'Bar Template Transaksi Cepat', desc: 'Catat pengeluaran rutin dalam 1 klik langsung dari halaman daftar transaksi.' },
        { selector: '#filter-search, #tx-filter-search', title: 'Pencarian & Filter Multi-Kriteria', desc: 'Saring transaksi berdasarkan rekening, kategori, kata kunci keterangan, tag (#liburan), maupun rentang nominal.' },
        { selector: '#btn-tx-edit-mode', title: 'Mode Edit / Aksi Massal', desc: 'Aktifkan untuk memilih banyak transaksi sekaligus lalu ubah rekening, ganti kategori, salin, atur urutan, atau hapus ke Tempat Sampah.' },
        { selector: '#btn-open-tx-edit-log', title: 'Log Edit Transaksi', desc: 'Melihat riwayat singkat perubahan setiap transaksi yang sudah dibuat, baik edit satuan maupun edit massal.' },
        { selector: '#btn-open-trash-bin', title: 'Tempat Sampah (Retensi 30 Hari)', desc: 'Transaksi terhapus disimpan aman selama 30 hari sebelum terhapus permanen, dan dapat dipulihkan kapan saja.' }
      ]
    },
    analysis: {
      contextLabel: 'Menu Analisis Cerdas',
      steps: [
        { selector: '[onclick*="setAnalysisScope"]', title: 'Cakupan Analisis (Bulanan / Tahunan)', desc: 'Pilih mode Bulanan untuk perbandingan MoM/YoY, atau Tahunan untuk meninjau akumulasi kinerja selama 1 tahun penuh.' },
        { selector: '[onclick="openAnalysisExportModal(\'pdf\')"]', title: 'Ekspor Laporan Analisa + Tren Visual', desc: 'Cetak laporan kesehatan finansial ke PDF/Excel dengan opsi menyertakan gambar grafik analisa tren yang sesuai cakupan.' },
        { selector: '#ana-saving-ratio', title: 'Rasio Tabungan & Arus Kas Bersih', desc: 'Mengukur persentase sisa pemasukan terhadap total pendapatan lengkap dengan perbandingan terhadap bulan lalu & tahun lalu.' },
        { selector: '#analysis-ranking-list', title: 'Peringkat Kategori & Drill-Down', desc: 'Klik kategori mana saja pada daftar atau grafik untuk langsung melihat seluruh transaksi penyusunnya di pop-up.' }
      ]
    },
    budgets: {
      contextLabel: 'Menu Anggaran',
      steps: [
        { selector: '#budget-month-selector', title: 'Periode Bulan Anggaran', desc: 'Tentukan bulan target yang ingin Anda pantau atau atur batas pengeluarannya.' },
        { selector: '[onclick="openSetBudgetModal()"]', title: 'Atur Limit & Salin Bulan Lalu', desc: 'Tetapkan batas pengeluaran per kategori atau salin langsung dari anggaran bulan sebelumnya.' },
        { selector: '#budget-search-input', title: 'Cari & Filter Kategori Anggaran', desc: 'Saring kartu anggaran berdasarkan nama kategori, klasifikasi biaya, atau urutkan persentase serapannya.' },
        { selector: '#budget-cards-grid', title: 'Kartu Progres Serapan Anggaran', desc: 'Menampilkan bilah indikator warna (Hijau Aman, Kuning Waspada, Merah Overrun) beserta sisa dana tiap kategori.' }
      ]
    },
    trends: {
      contextLabel: 'Menu Tren',
      steps: [
        { selector: '#view-trends h3', title: '5 Modul Grafik Analisa Tren', desc: 'Menampilkan tren Saldo Sumber Dana, Arus Kas Bersih & Savings Rate, Kategori/Tag, Klasifikasi Biaya, serta Parameter Kustom.' },
        { selector: '#trend-cashflow-body', title: 'Arus Kas Bersih & Savings Rate', desc: 'Bandingkan pemasukan dan pengeluaran dalam mode Rolling 12 Bulan Terakhir atau Tahun Kalender beserta garis YoY.' },
        { selector: '#trend-category-body', title: 'Tren Kategori, Subkategori & Tag', desc: 'Aktifkan garis Rata-Rata, Mode Kumulatif, Top-5 Terbesar, atau Bandingkan 2 Periode secara berdampingan.' }
      ]
    },
    settings: {
      contextLabel: 'Menu Pengaturan',
      steps: [
        { selector: '#setting-account-body, [onclick="toggleSettingAccountCollapse()"]', title: 'Rekening & Sumber Dana + Rekonsiliasi', desc: 'Tambah rekening, ubah saldo awal, sembunyikan dari total kas, atau jalankan Rekonsiliasi Saldo agar sesuai catatan bank.' },
        { selector: '#header-txpref-setting', title: 'Preferensi Default Form Transaksi', desc: 'Atur sumber dana dan kategori bawaan untuk Pengeluaran, Pemasukan, dan Asal/Tujuan Transfer.' },
        { selector: '[onclick="toggleSettingPaydayCollapse()"]', title: 'Jadwal Gajian & Siklus Tutup Buku', desc: 'Atur tanggal mulai periode bulanan (misal tiap tanggal 25 atau H-1 akhir bulan) agar seluruh laporan mengikuti siklus gaji.' },
        { selector: '[onclick="toggleSettingBackupCollapse()"]', title: 'Google Drive E2EE Sync & Auto-Backup', desc: 'Tautkan Google OAuth Client ID & PIN Enkripsi untuk sinkronisasi otomatis antar perangkat serta cadangan File Explorer.' },
        { selector: '#header-manual-setting', title: 'Buku Panduan Aplikasi (Manual Book)', desc: 'Akses panduan interaktif bergambar Lengkap/Ringkas, jalankan tur layar ini, atau unduh dokumen Manual Book dalam bentuk PDF.' }
      ]
    }
  };

  const spec = catalogs[ctx] || catalogs.dashboard;
  const resolved = [];
  spec.steps.forEach((st) => {
    const el = _findVisibleTourElement(st.selector);
    if (el) {
      resolved.push({ ...st, element: el });
    }
  });
  return { context: ctx, contextLabel: spec.contextLabel, steps: resolved };
}

function _ensureTourOverlayElements() {
  if (typeof document === 'undefined') return null;
  let root = document.getElementById('ft-page-tour-overlay');
  if (root) return root;

  root = document.createElement('div');
  root.id = 'ft-page-tour-overlay';
  root.className = 'fixed inset-0 z-[145] pointer-events-auto';
  root.innerHTML = `
    <div id="ft-tour-dim-top" class="fixed bg-slate-950/65 backdrop-blur-[1px] transition-all duration-150"></div>
    <div id="ft-tour-dim-left" class="fixed bg-slate-950/65 backdrop-blur-[1px] transition-all duration-150"></div>
    <div id="ft-tour-dim-right" class="fixed bg-slate-950/65 backdrop-blur-[1px] transition-all duration-150"></div>
    <div id="ft-tour-dim-bottom" class="fixed bg-slate-950/65 backdrop-blur-[1px] transition-all duration-150"></div>
    <div id="ft-tour-ring" class="fixed rounded-2xl border-2 border-emerald-400 shadow-[0_0_0_4px_rgba(16,185,129,0.22)] pointer-events-none transition-all duration-150"></div>
    <div id="ft-tour-popover" class="fixed w-[calc(100vw-24px)] max-w-sm bg-white rounded-2xl border border-slate-200 shadow-2xl p-4 space-y-3 transition-all duration-150">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <div id="ft-tour-step-meta" class="text-[11px] font-bold text-emerald-700">Langkah 1</div>
          <h4 id="ft-tour-step-title" class="text-sm font-extrabold text-slate-900 mt-0.5 leading-snug">-</h4>
        </div>
        <button type="button" onclick="closePageTour()" aria-label="Tutup Tur Panduan" class="w-7 h-7 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition shrink-0">
          <i data-lucide="x" class="w-4 h-4"></i>
        </button>
      </div>
      <p id="ft-tour-step-desc" class="text-xs text-slate-600 leading-relaxed">-</p>
      <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
        <button type="button" onclick="closePageTour(); openManualBookModal();" class="text-[11px] font-semibold text-slate-500 hover:text-emerald-700 transition whitespace-nowrap">
          Buka Manual Book
        </button>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" id="ft-tour-btn-prev" onclick="stepPageTour(-1)" class="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition">Sebelumnya</button>
          <button type="button" id="ft-tour-btn-next" onclick="stepPageTour(1)" class="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition">Berikutnya</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(root);

  ['top', 'left', 'right', 'bottom'].forEach(side => {
    const dim = document.getElementById(`ft-tour-dim-${side}`);
    if (dim) dim.addEventListener('click', closePageTour);
  });

  if (typeof lucide !== 'undefined') lucide.createIcons();
  return root;
}

function _positionActivePageTourStep() {
  if (!activePageTourState || typeof window === 'undefined') return;
  const { steps, index, contextLabel } = activePageTourState;
  const step = steps[index];
  if (!step || !step.element) return;

  const rectRaw = step.element.getBoundingClientRect
    ? step.element.getBoundingClientRect()
    : { top: 80, left: 40, width: 220, height: 48, right: 260, bottom: 128 };
  const vw = window.innerWidth || 1024;
  const vh = window.innerHeight || 768;
  const pad = 6;
  const top = Math.max(4, rectRaw.top - pad);
  const left = Math.max(4, rectRaw.left - pad);
  const right = Math.min(vw - 4, rectRaw.right + pad);
  const bottom = Math.min(vh - 4, rectRaw.bottom + pad);
  const w = Math.max(24, right - left);
  const h = Math.max(24, bottom - top);

  const dimTop = document.getElementById('ft-tour-dim-top');
  const dimLeft = document.getElementById('ft-tour-dim-left');
  const dimRight = document.getElementById('ft-tour-dim-right');
  const dimBottom = document.getElementById('ft-tour-dim-bottom');
  const ring = document.getElementById('ft-tour-ring');
  const pop = document.getElementById('ft-tour-popover');

  if (dimTop) { dimTop.style.top = '0px'; dimTop.style.left = '0px'; dimTop.style.width = `${vw}px`; dimTop.style.height = `${top}px`; }
  if (dimLeft) { dimLeft.style.top = `${top}px`; dimLeft.style.left = '0px'; dimLeft.style.width = `${left}px`; dimLeft.style.height = `${h}px`; }
  if (dimRight) { dimRight.style.top = `${top}px`; dimRight.style.left = `${right}px`; dimRight.style.width = `${Math.max(0, vw - right)}px`; dimRight.style.height = `${h}px`; }
  if (dimBottom) { dimBottom.style.top = `${bottom}px`; dimBottom.style.left = '0px'; dimBottom.style.width = `${vw}px`; dimBottom.style.height = `${Math.max(0, vh - bottom)}px`; }
  if (ring) { ring.style.top = `${top}px`; ring.style.left = `${left}px`; ring.style.width = `${w}px`; ring.style.height = `${h}px`; }

  const metaEl = document.getElementById('ft-tour-step-meta');
  const titleEl = document.getElementById('ft-tour-step-title');
  const descEl = document.getElementById('ft-tour-step-desc');
  const prevBtn = document.getElementById('ft-tour-btn-prev');
  const nextBtn = document.getElementById('ft-tour-btn-next');

  if (metaEl) metaEl.textContent = `${contextLabel} · Langkah ${index + 1} dari ${steps.length}`;
  if (titleEl) titleEl.textContent = step.title;
  if (descEl) descEl.textContent = step.desc;
  if (prevBtn) {
    prevBtn.disabled = index === 0;
    prevBtn.className = index === 0
      ? 'h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-300 text-xs font-semibold cursor-not-allowed'
      : 'h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition';
  }
  if (nextBtn) {
    nextBtn.textContent = (index === steps.length - 1) ? 'Selesai' : 'Berikutnya';
  }

  if (pop) {
    const popW = Math.min(384, vw - 24);
    const popH = 195;
    let popLeft = Math.min(Math.max(12, left), Math.max(12, vw - popW - 12));
    let popTop;
    if (bottom + 14 + popH <= vh - 12) {
      popTop = bottom + 14;
    } else if (top - 14 - popH >= 12) {
      popTop = top - 14 - popH;
    } else {
      popTop = Math.max(12, Math.min(vh - popH - 12, Math.round((vh - popH) / 2)));
    }
    pop.style.left = `${popLeft}px`;
    pop.style.top = `${popTop}px`;
  }
}

function _renderActivePageTourStep() {
  if (!activePageTourState) return;
  const step = activePageTourState.steps[activePageTourState.index];
  if (!step || !step.element) {
    closePageTour();
    return;
  }
  if (typeof step.element.scrollIntoView === 'function') {
    try { step.element.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' }); } catch (_) {}
  }
  _positionActivePageTourStep();
  if (typeof setTimeout === 'function') {
    setTimeout(_positionActivePageTourStep, 220);
  }
}

function startInteractivePageTour(forcedContext = null) {
  const manualModal = typeof document !== 'undefined' ? document.getElementById('manual-book-modal') : null;
  if (manualModal && !manualModal.classList.contains('hidden') && typeof closeModal === 'function') {
    closeModal('manual-book-modal');
  }

  const built = getPageTourStepsForCurrentContext(forcedContext);
  if (!built.steps || built.steps.length === 0) {
    if (typeof showAppAlert === 'function') {
      showAppAlert('Tidak ada elemen aktif yang dapat disorot di layar ini. Silakan buka salah satu tab menu utama terlebih dahulu.');
    }
    return false;
  }

  _ensureTourOverlayElements();
  activePageTourState = {
    context: built.context,
    contextLabel: built.contextLabel,
    steps: built.steps,
    index: 0
  };
  if (typeof history !== 'undefined' && typeof history.pushState === 'function') {
    if (!history.state || !history.state.ftPageTour) {
      history.pushState({ ftPageTour: true }, '');
    }
  }
  _renderActivePageTourStep();
  return true;
}

function stepPageTour(delta) {
  if (!activePageTourState) return;
  const nextIdx = activePageTourState.index + delta;
  if (nextIdx >= activePageTourState.steps.length) {
    closePageTour();
    return;
  }
  if (nextIdx < 0) return;
  activePageTourState.index = nextIdx;
  _renderActivePageTourStep();
}

function closePageTour(options = {}) {
  activePageTourState = null;
  if (typeof document !== 'undefined') {
    const overlay = document.getElementById('ft-page-tour-overlay');
    if (overlay && overlay.parentNode) {
      overlay.parentNode.removeChild(overlay);
    }
  }
  if (typeof syncBackgroundScrollLock === 'function') {
    syncBackgroundScrollLock();
  }
  if (!options?.skipHistoryBack && typeof history !== 'undefined' && history.state && history.state.ftPageTour) {
    if (typeof suppressNextPopstate !== 'undefined') suppressNextPopstate = true;
    history.back();
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('resize', () => {
    if (activePageTourState) _positionActivePageTourStep();
  });
  window.addEventListener('scroll', () => {
    if (activePageTourState) _positionActivePageTourStep();
  }, { passive: true });
}
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', (e) => {
    if (!activePageTourState) return;
    if (e.key === 'Escape' || e.key === 'Esc') {
      e.preventDefault();
      e.stopPropagation();
      closePageTour();
    } else if (e.key === 'ArrowRight') {
      stepPageTour(1);
    } else if (e.key === 'ArrowLeft') {
      stepPageTour(-1);
    }
  });
}
