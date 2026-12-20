// ==================== Interactive & Auto-Updating Manual Book Engine (Full & Compact + PDF Export) ====================

let activeManualBookEdition = 'full'; // 'full' | 'compact'
let manualBookSearchQuery = '';
const registeredCustomManualSections = [];

/**
 * Daftarkan bab/fitur tambahan secara dinamis dari modul lain jika diperlukan.
 */
function registerManualBookChapter(sectionDef) {
  if (!sectionDef || !sectionDef.id || !sectionDef.title) return;
  const idx = registeredCustomManualSections.findIndex(s => s.id === sectionDef.id);
  if (idx >= 0) registeredCustomManualSections[idx] = sectionDef;
  else registeredCustomManualSections.push(sectionDef);
}

/**
 * Membaca versi aplikasi aktual dari runtime/DOM sehingga selalu sinkron setiap kali versi diperbarui.
 */
function getLiveManualAppVersion() {
  if (typeof APP_VERSION !== 'undefined' && APP_VERSION) return String(APP_VERSION);
  const el = typeof document !== 'undefined' ? document.getElementById('app-installed-version') : null;
  if (el && el.textContent) return el.textContent.trim();
  return 'v1.5.13';
}

/**
 * Mengumpulkan metadata & fitur aktif langsung dari aplikasi dan DOM saat ini
 * agar Manual Book selalu mengikuti perubahan fitur, konfigurasi, maupun pembaruan modul.
 */
function collectLiveAppManualMetadata() {
  const version = getLiveManualAppVersion();
  const navTabs = [];
  if (typeof document !== 'undefined') {
    document.querySelectorAll('header nav button.nav-tab').forEach(btn => {
      const lbl = String(btn.textContent || '').replace(/\s+/g, ' ').trim();
      if (lbl) navTabs.push({ id: btn.id || '', label: lbl });
    });
  }

  const settingModules = [];
  if (typeof document !== 'undefined') {
    document.querySelectorAll('#view-settings > div').forEach(card => {
      const h3 = card.querySelector('h3');
      if (!h3) return;
      const title = String(h3.textContent || '').replace(/\s+/g, ' ').trim();
      const descEl = card.querySelector('p.text-xs, p.text-\\[11px\\]');
      const desc = descEl ? String(descEl.textContent || '').replace(/\s+/g, ' ').trim() : '';
      if (title) settingModules.push({ title, desc });
    });
  }

  const trendModules = [];
  if (typeof document !== 'undefined') {
    document.querySelectorAll('#view-trends h3').forEach(h3 => {
      const title = String(h3.textContent || '').replace(/\s+/g, ' ').trim();
      if (title) trendModules.push(title);
    });
  }

  const dashCards = typeof getOrderedDashboardCards === 'function'
    ? getOrderedDashboardCards().map(c => ({ title: c.title || c.id, visible: c.visible !== false }))
    : [];

  const activeAccCount = Array.isArray(typeof accounts !== 'undefined' ? accounts : null)
    ? accounts.filter(a => !a.isArchived).length
    : 0;
  const hiddenAccCount = Array.isArray(typeof accounts !== 'undefined' ? accounts : null)
    ? accounts.filter(a => !a.isArchived && a.showOnDashboard === false).length
    : 0;
  const expCatCount = Array.isArray(typeof categories !== 'undefined' ? categories : null)
    ? categories.filter(c => c.type === 'expense').length
    : 0;
  const incCatCount = Array.isArray(typeof categories !== 'undefined' ? categories : null)
    ? categories.filter(c => c.type === 'income').length
    : 0;
  const paramCount = Array.isArray(typeof customParameters !== 'undefined' ? customParameters : null)
    ? customParameters.length
    : 0;
  const tplCount = Array.isArray(typeof txTemplates !== 'undefined' ? txTemplates : null)
    ? txTemplates.length
    : 0;
  const dismissedTplCount = (typeof uiPrefs !== 'undefined' && Array.isArray(uiPrefs?.dismissedTemplateSuggestions))
    ? uiPrefs.dismissedTemplateSuggestions.length
    : 0;
  const goalCount = Array.isArray(typeof savingsGoals !== 'undefined' ? savingsGoals : null)
    ? savingsGoals.length
    : 0;
  const invCount = Array.isArray(typeof investmentAssets !== 'undefined' ? investmentAssets : null)
    ? investmentAssets.length
    : 0;
  const billCount = Array.isArray(typeof recurringBills !== 'undefined' ? recurringBills : null)
    ? recurringBills.length
    : 0;

  let cycleLabel = 'Tanggal 1 – Akhir Bulan (Kalender Standar)';
  if (typeof uiPrefs !== 'undefined' && uiPrefs) {
    if (uiPrefs.customPaydayMode === 'eom') {
      const off = Number(uiPrefs.customPaydayEomOffset ?? 1);
      cycleLabel = off === 0 ? 'Akhir Bulan' : `H-${off} Sebelum Akhir Bulan`;
    } else if (Number(uiPrefs.customPaydayDate || 1) > 1) {
      cycleLabel = `Siklus Gajian Setiap Tanggal ${uiPrefs.customPaydayDate}`;
    }
  }

  const hasCloudSession = typeof isGdriveSessionActive === 'function' ? isGdriveSessionActive() : false;
  const cloudEmail = typeof getGdriveOwnerEmail === 'function' ? getGdriveOwnerEmail() : '';
  const isAppLockEnabled = typeof appLockConfig !== 'undefined' && Boolean(appLockConfig?.enabled);
  const isFsConnected = (typeof fsFileHandle !== 'undefined' && Boolean(fsFileHandle))
    || Boolean(typeof fsBackupConfig !== 'undefined' && fsBackupConfig?.enabled);

  // Deteksi fitur baru di Pengaturan/Tren yang belum masuk daftar standar agar manual selalu sinkron
  const knownSettingKeywords = [
    'rekening', 'kategori', 'pengingat', 'parameter', 'target tabungan',
    'aset investasi', 'template transaksi', 'preferensi default', 'jadwal gajian',
    'pengecualian', 'kunci layar', 'cadangan', 'backup', 'manual book', 'buku panduan',
    'android', 'widget', 'windows', 'desktop', 'tauri'
  ];
  const newlyDetectedSettings = settingModules.filter(sm => {
    const low = sm.title.toLowerCase();
    return !knownSettingKeywords.some(k => low.includes(k));
  });

  return {
    version,
    generatedAt: new Date().toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' }),
    navTabs,
    settingModules,
    trendModules,
    dashCards,
    newlyDetectedSettings,
    stats: {
      activeAccCount,
      hiddenAccCount,
      expCatCount,
      incCatCount,
      paramCount,
      tplCount,
      dismissedTplCount,
      goalCount,
      invCount,
      billCount,
      cycleLabel,
      cloudStatus: hasCloudSession ? `Terhubung${cloudEmail ? ` (${cloudEmail})` : ''}` : 'Belum Login / Lokal',
      appLockStatus: isAppLockEnabled ? 'Aktif (PIN Terpasang)' : 'Nonaktif',
      fsBackupStatus: isFsConnected ? 'Terhubung ke File Explorer' : 'Belum Dihubungkan',
      themeStatus: (typeof uiPrefs !== 'undefined' && uiPrefs?.darkMode) ? 'Mode Gelap (Dark)' : 'Mode Terang (Light)',
      globalExclCount: (typeof exclusionConfig !== 'undefined' && exclusionConfig?.global)
        ? ((exclusionConfig.global.txIds?.length || 0) + (exclusionConfig.global.categoryIds?.length || 0) + (exclusionConfig.global.subcategoryKeys?.length || 0))
        : 0,
      globalExclEnabled: typeof exclusionConfig !== 'undefined' && Boolean(exclusionConfig?.global?.enabled),
      settingsLogCount: Array.isArray(typeof settingsLogs !== 'undefined' ? settingsLogs : null) ? settingsLogs.length : 0
    }
  };
}

/**
 * Membangun seluruh struktur bab Manual Book sesuai edisi ('full' | 'compact')
 * dengan injeksi otomatis data & fitur terkini aplikasi.
 */
function buildManualBookDocument(edition = 'full') {
  const isCompact = edition === 'compact';
  const meta = collectLiveAppManualMetadata();
  const s = meta.stats;

  const chapters = [
    {
      id: 'intro-pwa',
      number: '01',
      title: 'Pengenalan, Keamanan Data & Instalasi Aplikasi (PWA)',
      accentRgb: [5, 150, 105],
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      summary: 'FinTrack adalah pengelola keuangan pribadi offline-first dengan enkripsi lokal & sinkronisasi Cloud E2EE opsional.',
      full: {
        overview: 'Semua data Anda (rekening, transaksi, anggaran, target, hingga preferensi) disimpan terlebih dahulu secara instan di penyimpanan perangkat agar tetap cepat dan bisa digunakan tanpa internet. Anda dapat memasang FinTrack layaknya aplikasi native di HP Android/iOS maupun PC melalui fitur PWA.',
        steps: [
          ['Penyimpanan Instan', 'Setiap penambahan/perubahan data langsung tersimpan ke memori lokal tanpa menunggu jaringan internet.'],
          ['Instalasi PWA (Android / PC)', 'Buka menu browser (Chrome/Edge) lalu pilih "Install App" atau "Tambahkan ke Layar Utama" agar FinTrack berjalan di jendela terpisah.'],
          ['Instalasi PWA (iOS Safari)', 'Tekan ikon Share di Safari lalu pilih "Add to Home Screen" untuk memasang aplikasi di layar utama iPhone/iPad.'],
          ['Pembaruan Versi Otomatis', `Saat rilis baru tersedia (saat ini ${meta.version}), banner pembaruan akan muncul agar cache lama diganti ke fitur terkini.`],
          ['Navigasi Cepat Aplikasi', `Navigasi utama saat ini mencakup ${meta.navTabs.length || 6} menu (${meta.navTabs.map(t => t.label).join(', ') || 'Dashboard, Transaksi, Analisis Cerdas, Anggaran, Tren, Pengaturan'}).`]
        ],
        tips: [
          'Gunakan tombol ikon Mata (Privasi Global) di header untuk menyembunyikan seluruh nominal uang saat membuka aplikasi di tempat umum.',
          'Gunakan tombol Bulan/Matahari di header untuk beralih cepat antara Mode Terang dan Mode Gelap.',
          'Akses Buku Panduan (Manual Book) maupun tur interaktif "Jelaskan Halaman Ini" melalui bagian bawah layar (Footer) atau menu Pengaturan.'
        ]
      },
      compact: {
        overview: `FinTrack ${meta.version} menyimpan data secara lokal (offline-first) dan mendukung instalasi PWA di HP maupun PC.`,
        steps: [
          ['Pasang PWA', 'Klik Install App di Chrome/Edge atau "Add to Home Screen" di Safari iOS.'],
          ['Kontrol Header', 'Gunakan ikon Mata (Privasi), Bulan/Matahari (Tema), Lencana Status Sync, & tombol + Catat Transaksi.'],
          ['Panduan & Tur Layar', 'Buka Buku Panduan atau klik "Jelaskan Halaman Ini" di Footer bawah layar maupun menu Pengaturan.']
        ],
        tips: [
          'Semua transaksi langsung tersimpan lokal sebelum disinkronkan ke Google Drive.'
        ]
      }
    },
    {
      id: 'dashboard',
      number: '02',
      title: 'Dashboard & Kustomisasi Tata Letak',
      accentRgb: [16, 185, 129],
      badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
      summary: 'Ringkasan kesehatan kas bulanan, laju belanja harian, rekening, tagihan, target tabungan, aset, dan tren tahunan.',
      full: {
        overview: `Dashboard menyajikan potret kondisi finansial periode aktif (${s.cycleLabel}). Anda dapat menavigasi bulan melalui input bulan, tombol panah kiri/kanan, kalender pemilih cepat, atau tombol "Bulan Ini".`,
        steps: [
          ['Pemilih Bulan & Kalender', 'Klik ikon kalender untuk lompat cepat ke bulan/tahun tertentu, atau tekan "Bulan Ini" untuk kembali ke periode laporan aktif.'],
          ['Kartu Ringkasan Utama', 'Menampilkan Total Pemasukan, Total Pengeluaran, Sisa Arus Kas, serta Kekayaan Bersih Likuid & Investasi.'],
          ['Widget Laju Belanja Harian', 'Memantau rata-rata pengeluaran per hari berjalan dan proyeksi total pengeluaran akhir bulan.'],
          ['Ringkasan Anggaran & Target', 'Menampilkan kategori dengan serapan anggaran tertinggi, progres Target Tabungan, dan Nilai Portofolio Investasi.'],
          ['Kustomisasi Tata Letak', `Klik tombol "Tata Letak" di bagian atas Dashboard untuk mengatur urutan naik/turun maupun menyembunyikan kartu sesuai prioritas Anda (${meta.dashCards.filter(c => c.visible).length || 7} kartu aktif saat ini).`]
        ],
        tips: [
          'Klik logo FinTrack di pojok kiri atas kapan saja untuk kembali ke Dashboard.',
          'Jika memiliki rekening investasi atau rekening khusus yang tidak ingin dihitung di total kas harian, tandai sebagai "Sembunyikan dari Total Saldo" di Pengaturan Rekening.'
        ]
      },
      compact: {
        overview: `Pusat pantau saldo, arus kas, proyeksi harian, tagihan, & grafik tahunan sesuai siklus ${s.cycleLabel}.`,
        steps: [
          ['Ganti Periode', 'Pakai tombol panah, Kalender cepat, atau "Bulan Ini".'],
          ['Tata Letak Kartu', 'Klik tombol "Tata Letak" untuk mengurutkan atau menyembunyikan widget Dashboard.'],
          ['Privasi Kartu', 'Gunakan toggle mata di header atau kartu tertentu untuk menyamarkan angka saldo.']
        ],
        tips: ['Kartu Pengingat Tagihan otomatis memberi tanda saat mendekati jatuh tempo.']
      }
    },
    {
      id: 'transactions',
      number: '03',
      title: 'Catat Transaksi, Long-Press Auto-Advance & Fitur Lanjutan',
      accentRgb: [37, 99, 235],
      badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
      summary: 'Input mutasi super cepat dengan Long-Press Auto-Advance, Template Cepat, Split Transaksi, Parameter Kustom, Filter & Tempat Sampah.',
      full: {
        overview: 'FinTrack dirancang agar pencatatan transaksi harian dapat selesai hanya dalam hitungan detik—baik melalui form standar di PC, numpad in-app di HP, maupun mode Long-Press Auto-Advance khusus pencatatan transaksi baru.',
        steps: [
          ['3 Jenis Transaksi', 'Mendukung Pengeluaran, Pemasukan, serta Transfer Antar Rekening (termasuk opsi Biaya Admin Transfer yang otomatis tercatat sebagai beban arus kas keluar).'],
          ['Mode Cepat: Long-Press + Auto-Advance', 'Tekan & tahan (Long-Press ~450ms) tombol "+ Catat Transaksi" (PC atau tombol "+" melayang di HP) saat mencatat transaksi baru. Setelah selesai mengisi Nominal: di HP tekan "Selesai" pada numpad (atau di PC tekan Enter) -> kursor otomatis pindah ke Kategori -> pilih Kategori/Enter pindah ke Subkategori -> pilih Subkategori/Enter pindah ke Keterangan -> tekan Enter terakhir untuk langsung menyimpan transaksi!'],
          ['Pembatalan Auto-Advance Otomatis', 'Jika Anda memilih tipe Transfer, mengaktifkan Split Transaksi, mengisi Tag, atau subkategori memiliki Parameter Kustom, auto-advance otomatis berhenti agar Anda leluasa melengkapi detail terlebih dahulu.'],
          ['Template Cepat & Saran Diabaikan', `Gunakan chip Template Transaksi Cepat di bagian atas form untuk mengisi form dalam 1 klik (${s.tplCount} template aktif). Sistem juga mendeteksi transaksi rutin untuk disarankan jadi template; saran yang Anda abaikan tersimpan rapi di daftar "Saran Template Diabaikan" (${s.dismissedTplCount} tersimpan) bila suatu saat ingin diaktifkan.`],
          ['Split Transaksi (Multi-Kategori)', 'Centang "Split Transaksi" untuk memecah satu nominal pembayaran (misalnya struk minimarket) ke beberapa kategori/subkategori berbeda secara akurat.'],
          ['Parameter Kustom Panduan Catatan', 'Saat memilih subkategori yang terhubung dengan Parameter Kustom, panel panduan otomatis muncul sehingga Anda dapat mengisi angka volume/unit (mis. Liter BBM, kWh Listrik) yang diformat menjadi catatan terstruktur (• Nama: Nilai Unit).'],
          ['Aksi Massal, Swipe & Tempat Sampah', 'Filter daftar transaksi berdasarkan Bulan, Rekening, Kategori, Nominal, atau Kata Kunci/Tag. Centang beberapa transaksi untuk Ubah Rekening/Kategori Massal. Di HP, geser kartu transaksi ke kiri untuk Edit/Hapus cepat. Transaksi yang dihapus masuk ke Tempat Sampah selama 30 hari sebelum dihapus permanen.'],
          ['Keyboard/Numpad & Dropdown Dinamis', 'Saat mengetik nominal di numpad atau membuka daftar pilihan Kategori/Subkategori pada layar HP (maupun Widget Quick-Add), posisi input otomatis bergeser ke atas dan daftar dropdown menyesuaikan arah atas/bawah agar tidak tertutup keyboard.'],
          ['Penanda Pengecualian & Log Konflik', 'Transaksi, kategori, atau subkategori yang masuk daftar Pengecualian Global ditandai ikon mata dicoret kecil (tanpa teks tambahan) pada baris transaksi dan nominalnya otomatis dikeluarkan dari ringkasan & subtotal harian agar serasi dengan menu Analisa. Log Transaksi kini juga mencatat riwayat resolusi Konflik Sync (lencana "Konflik Sync") di samping riwayat edit biasa.']
        ],
        tips: [
          'Di kolom Keterangan, tekan Enter untuk langsung menyimpan transaksi, atau Shift+Enter untuk membuat baris baru.',
          'Gunakan kolom Tag (mis. #liburan, #proyek) untuk mengelompokkan transaksi lintas kategori agar bisa dilacak di menu Tren.'
        ]
      },
      compact: {
        overview: 'Pencatatan cepat via Form 2-Kolom, Numpad Dinamis, Long-Press Auto-Advance, Template, & Split.',
        steps: [
          ['Long-Press Auto-Advance', 'Tekan tahan tombol "+" / Catat Transaksi → Nominal (Selesai/Enter) → Kategori → Subkategori → Keterangan → Enter Simpan otomatis.'],
          ['Template & Saran', `${s.tplCount} template aktif; saran rutin yang ditolak bisa dipulihkan via "Saran Diabaikan".`],
          ['Split & Parameter', 'Aktifkan Split untuk pecah kategori; isi panel Parameter jika subkategori punya unit khusus.'],
          ['Pengecualian & Log', 'Item yang dikecualikan tampil dengan ikon mata dicoret & tidak dihitung di ringkasan. Log Transaksi ikut merekam Konflik Sync.']
        ],
        tips: ['Auto-advance otomatis berhenti jika Anda menyentuh Tag, Split, Transfer, atau Parameter Kustom.']
      }
    },
    {
      id: 'accounts-defaults',
      number: '04',
      title: 'Rekening, Preferensi Default & Rekonsiliasi Saldo',
      accentRgb: [13, 148, 136],
      badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
      summary: 'Atur sumber dana, default form transaksi (Pengeluaran/Pemasukan/Transfer), dan pencocokan saldo rekening aktual.',
      full: {
        overview: `Saat ini tercatat ${s.activeAccCount} rekening aktif (${s.hiddenAccCount} disembunyikan dari total kas). Setiap rekening menghitung saldo real-time dari Saldo Awal ditambah seluruh pemasukan, pengeluaran, dan mutasi transfer.`,
        steps: [
          ['Kelola Rekening', 'Tambah rekening bank, e-wallet, dompet tunai, atau tabungan khusus di Pengaturan → Rekening & Sumber Dana. Anda dapat menonaktifkan rekening lama tanpa menghapus riwayat transaksi.'],
          ['Preferensi Default Form Transaksi', 'Di Pengaturan → Preferensi Default Form Transaksi Baru, atur sumber dana & kategori bawaan untuk Pengeluaran, Pemasukan, serta sumber dana asal & tujuan untuk Transfer agar form baru langsung terisi otomatis.'],
          ['Rekonsiliasi Saldo Aktual', 'Buka menu Pengaturan → tombol Rekonsiliasi pada kartu rekening untuk mencocokkan saldo aplikasi dengan saldo asli di rekening bank/dompet. Jika ada selisih, sistem membuat transaksi penyesuaian dan mencatatnya di Riwayat Rekonsiliasi.']
        ],
        tips: [
          'Aktifkan pengingat rekonsiliasi mingguan agar saldo dompet dan mutasi bank selalu sinkron.',
          'Pada pilihan Preferensi Default, kategori otomatis disaring sesuai jenisnya (Pengeluaran hanya menampilkan kategori pengeluaran, Pemasukan hanya kategori pemasukan).'
        ]
      },
      compact: {
        overview: `${s.activeAccCount} rekening aktif dengan dukungan Preferensi Default per tipe transaksi & Rekonsiliasi Saldo.`,
        steps: [
          ['Rekening', 'Tambah/Edit/Sembunyikan/Nonaktifkan rekening di menu Pengaturan.'],
          ['Default Form', 'Atur Rekening & Kategori default untuk Pengeluaran, Pemasukan, dan Asal/Tujuan Transfer.'],
          ['Rekonsiliasi', 'Cocokkan saldo aplikasi vs saldo nyata rekening; selisih otomatis masuk Log Rekonsiliasi.']
        ],
        tips: ['Rekening yang dinonaktifkan tetap menjaga riwayat transaksi lama tetap utuh.']
      }
    },
    {
      id: 'categories-params',
      number: '05',
      title: 'Kategori, Klasifikasi Biaya & Parameter Kustom',
      accentRgb: [79, 70, 229],
      badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      summary: 'Pengelompokan biaya Tetap/Berkala/Dinamis, subkategori, serta parameter terstruktur untuk analisis per unit.',
      full: {
        overview: `Tersedia ${s.expCatCount} kategori pengeluaran, ${s.incCatCount} kategori pemasukan, dan ${s.paramCount} parameter kustom aktif. Struktur kategori yang rapi menjadi fondasi akurasi Analisis Cerdas dan Analisa Tren.`,
        steps: [
          ['Klasifikasi Biaya (3 Pilar)', 'Setiap kategori pengeluaran diklasifikasikan menjadi Tetap (Fixed: sewa, cicilan, tagihan wajib), Berkala (Periodic: langganan, servis, asuransi), atau Dinamis (Dynamic: makan, hiburan, belanja harian).'],
          ['Subkategori & Tambah Cepat', 'Tambahkan subkategori pada setiap kategori untuk rincian yang lebih tajam. Saat mencatat transaksi, Anda juga bisa menekan "+ Kategori / Subkategori Cepat" tanpa menutup form transaksi.'],
          ['Parameter Kustom (Panduan Catatan)', 'Buat parameter numerik atau teks (mis. Volume BBM [Liter], Meteran Listrik [kWh], Durasi) lalu kaitkan ke subkategori terkait agar muncul otomatis saat pencatatan dan terbaca di grafik Tren Parameter Kustom.'],
          ['Impor / Ekspor Struktur Kategori', 'Anda dapat mengekspor daftar kategori ke Excel atau mengimpor template kategori melalui Pengaturan.']
        ],
        tips: [
          'Klasifikasi Biaya menentukan perhitungan Ketahanan Dana Darurat (Emergency Runway) berdasarkan pengeluaran wajib/tetap Anda.'
        ]
      },
      compact: {
        overview: `${s.expCatCount} kategori pengeluaran, ${s.incCatCount} pemasukan, dan ${s.paramCount} parameter kustom.`,
        steps: [
          ['3 Klasifikasi', 'Tetap (wajib rutin), Berkala (terjadwal), & Dinamis (konsumsi fleksibel).'],
          ['Subkategori', 'Bisa ditambah di Pengaturan atau langsung dari form transaksi (+ Cepat).'],
          ['Parameter Kustom', 'Format "• Nama: Nilai Unit" otomatis dianalisa pada grafik Biaya per Unit.']
        ],
        tips: ['Menetapkan klasifikasi Tetap dengan tepat membuat perhitungan Dana Darurat jauh lebih akurat.']
      }
    },
    {
      id: 'smart-analysis',
      number: '06',
      title: 'Analisis Cerdas, Kesehatan Finansial & Siklus Gajian',
      accentRgb: [16, 185, 129],
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      summary: 'Evaluasi Rasio Tabungan, Ketahanan Dana Darurat, perbandingan MoM/YoY, Habit Tracker, & Siklus Tutup Buku Gajian.',
      full: {
        overview: 'Tab Analisis Cerdas mengolah data mutasi Anda menjadi indikator kesehatan keuangan yang mudah dipahami—baik dalam cakupan Bulanan maupun Tahunan—mengikuti siklus tanggal tutup buku yang Anda pilih.',
        steps: [
          ['Cakupan Bulanan vs Tahunan', 'Pilih mode Bulanan untuk membandingkan kinerja terhadap bulan lalu (MoM) & tahun lalu (YoY), atau mode Tahunan untuk melihat agregat 12 bulan & rincian per kategori.'],
          ['Rasio Tabungan & Dana Darurat', 'Rasio Tabungan mengukur persentase pemasukan yang tersisa setelah pengeluaran. Ketahanan Dana Darurat menghitung berapa bulan saldo likuid Anda mampu menutup rata-rata pengeluaran wajib/tetap.'],
          ['Evaluasi Belanja & Habit Tracker', 'Menampilkan jumlah Hari Bebas Belanja, Hari/Bulan Terboros, rata-rata belanja per hari/bulan aktif, dan distribusi blok waktu kas (awal/tengah/akhir bulan).'],
          ['Drill-Down Interaktif', 'Klik segmen grafik donat/batang atau baris kategori mana pun untuk membuka pop-up daftar transaksi penyusunnya secara langsung.'],
          ['Pengecualian Analisa (Simulasi)', 'Tersedia kontainer khusus "Pengecualian Analisa" untuk menyimulasikan laporan tanpa kategori, subkategori, atau transaksi tertentu secara lokal di tab Analisa. Tekan tombol "Tambah" bertab (Kategori/Subkategori & Transaksi) untuk memilih item. Lencana menampilkan rasio aktif/total (mis. 2/3) dan berubah warna saat fitur sedang nonaktif.'],
          ['Jadwal Gajian & Siklus Tutup Buku Kustom', `Atur di Pengaturan apakah laporan bulanan mengikuti tanggal 1–akhir bulan atau tanggal gajian khusus Anda (saat ini: ${s.cycleLabel}).`]
        ],
        tips: [
          'Jika Anda menerima gaji setiap tanggal 25, atur siklus tutup buku ke Tanggal 25 agar "Bulan Ini" menghitung periode 25 bulan lalu hingga 24 bulan ini.',
          'Pengecualian Analisa bersifat simulasi lokal sementara dan tidak mengubah saldo rekening ataupun data utama.'
        ]
      },
      compact: {
        overview: 'Menghitung Rasio Tabungan, Dana Darurat, perbandingan MoM/YoY, Pengecualian Analisa & Drill-down transaksi.',
        steps: [
          ['Cakupan', 'Beralih antara Bulanan (MoM + YoY) dan Tahunan di bagian atas Analisis Cerdas.'],
          ['Pengecualian Analisa', 'Aktifkan di kontainer khusus; badge menampilkan rasio aktif/total (mis. 2/3) sesuai periode aktif.'],
          ['Siklus Gajian', `Ubah tanggal mulai bulan laporan di Pengaturan (aktif: ${s.cycleLabel}).`]
        ],
        tips: ['Klik grafik atau kategori untuk langsung mengintip transaksi detailnya.']
      }
    },
    {
      id: 'budgets',
      number: '07',
      title: 'Anggaran (Budgeting) & Kontrol Batas Pengeluaran',
      accentRgb: [217, 119, 6],
      badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
      summary: 'Atur batas anggaran bulanan per kategori, pantau progres realisasi, peringatan overrun & riwayat anggaran.',
      full: {
        overview: 'Menu Anggaran membantu membatasi pengeluaran agar tidak melebihi alokasi yang direncanakan pada tiap kategori di periode bulan berjalan.',
        steps: [
          ['Atur Limit Anggaran', 'Pilih bulan sasaran lalu tekan "Atur Anggaran" untuk menetapkan batas nominal per kategori pengeluaran.'],
          ['Salin Anggaran Bulan Sebelumnya', 'Gunakan fitur salin dari bulan lalu agar Anda tidak perlu mengetik ulang batas anggaran rutin setiap bulan.'],
          ['Peringatan Overrun Real-Time', 'Saat mencatat pengeluaran baru yang membuat serapan kategori melewati 100% batas anggaran, FinTrack menampilkan dialog peringatan agar Anda tetap sadar sebelum menyimpan.'],
          ['Riwayat & Tren Serapan Anggaran', 'Pantau persentase serapan tiap kategori lewat bilah warna (Hijau Aman, Kuning Mendekati Batas, Merah Terlampaui) serta Riwayat Anggaran.']
        ],
        tips: [
          'Anggaran yang telah diatur juga otomatis dianalisa dalam lampiran Tren saat mengekspor laporan Analisis Bulanan ke PDF/Excel.'
        ]
      },
      compact: {
        overview: 'Tetapkan batas belanja bulanan per kategori lengkap dengan peringatan saat limit terlampaui.',
        steps: [
          ['Buat Limit', 'Pilih bulan → Atur Anggaran per kategori (bisa salin dari bulan lalu).'],
          ['Pantau Serapan', 'Progress bar berubah warna otomatis saat mendekati/melewati 100%.'],
          ['Overrun Alert', 'Notifikasi otomatis muncul saat input transaksi menembus batas anggaran.']
        ],
        tips: ['Data realisasi anggaran ikut masuk dalam laporan Ekspor Analisa Bulanan.']
      }
    },
    {
      id: 'trends',
      number: '08',
      title: 'Analisa Tren Visual & Perbandingan Historis',
      accentRgb: [79, 70, 229],
      badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      summary: 'Grafik tren saldo rekening, arus kas bersih, kategori/tag, klasifikasi biaya, serta parameter kustom.',
      full: {
        overview: `Menu Tren menghadirkan ${meta.trendModules.length || 5} modul visual interaktif untuk membaca pola jangka pendek maupun jangka panjang dari seluruh riwayat transaksi Anda.`,
        steps: [
          ['1. Tren Saldo Sumber Dana', 'Melacak pergerakan saldo akhir tiap rekening dari bulan ke bulan untuk melihat akumulasi atau penurunan kas per rekening.'],
          ['2. Tren Arus Kas Bersih & Savings Rate', 'Membandingkan Pemasukan vs Pengeluaran dalam mode 12 Bulan Terakhir (Rolling) atau Tahun Kalender, lengkap dengan garis Rasio Tabungan & perbandingan tahun lalu (YoY).'],
          ['3. Tren Pengeluaran Kategori, Subkategori & Tag', 'Membandingkan pergerakan belanja antar periode, melihat Top-5 pengeluaran terbesar, garis rata-rata, dan mode akumulasi/kumulatif.'],
          ['4. Tren Klasifikasi Biaya', 'Melihat pergeseran proporsi pengeluaran Tetap, Berkala, dan Dinamis sepanjang tahun dalam bentuk grafik batang maupun area bertumpuk.'],
          ['5. Analisa Parameter Kustom & Biaya per Unit', 'Mengukur tren rata-rata unit maupun biaya per satuan (misal Rp/Liter atau konsumsi per transaksi) dari subkategori yang memiliki parameter kustom.']
        ],
        tips: [
          'Gunakan mode "Bandingkan 2 Periode" di bagian tren kategori untuk melihat selisih nominal & persentase antar dua bulan/tahun tertentu secara berdampingan.'
        ]
      },
      compact: {
        overview: `${meta.trendModules.length || 5} modul grafik tren untuk saldo, arus kas, kategori/tag, klasifikasi biaya, & parameter kustom.`,
        steps: [
          ['Saldo & Arus Kas', 'Pantau saldo tiap rekening, surplus/defisit bulanan, & Savings Rate (Rolling 12 bln / Tahunan).'],
          ['Kategori & Klasifikasi', 'Lihat tren kategori/tag, Top-5, rata-rata, serta porsi Tetap/Berkala/Dinamis.'],
          ['Parameter Kustom', 'Analisis tren volume dan biaya per unit antar waktu.']
        ],
        tips: ['Grafik Tren juga dapat disertakan otomatis saat mengekspor Laporan Analisa PDF.']
      }
    },
    {
      id: 'reminders-goals-assets',
      number: '09',
      title: 'Pengingat Tagihan, Target Tabungan & Aset Investasi',
      accentRgb: [124, 58, 237],
      badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
      summary: 'Jadwalkan tagihan rutin dengan kalender jatuh tempo, kelola Sinking Funds, dan pantau nilai portofolio investasi.',
      full: {
        overview: `Saat ini tersimpan ${s.billCount} pengingat tagihan, ${s.goalCount} target tabungan, dan ${s.invCount} aset investasi/non-likuid yang terintegrasi dengan pencatatan transaksi & kekayaan bersih.`,
        steps: [
          ['Pengingat Tagihan & Notifikasi Android', 'Catat tagihan rutin (bulanan, mingguan, tahunan, atau sekali bayar) beserta tanggal jatuh tempo dan rekening pembayarannya. Gunakan Kalender Jatuh Tempo untuk melihat jadwal sebulan penuh. Di aplikasi Android native, pengingat latar belakang berjalan otomatis untuk tagihan jatuh tempo (termasuk pengulangan H+1 s.d. H+7) dan pengingat rekonsiliasi mingguan.'],
          ['Bayar Tagihan 1-Klik & Widget 2×1', 'Saat menekan "Bayar" pada kartu reminder jatuh tempo — atau saat mencentang konfirmasi pembayaran tagihan di form Catat Cepat Widget Android — FinTrack mencatat transaksi pengeluaran sekaligus memajukan tanggal jatuh tempo berikutnya secara otomatis (termasuk saat sinkronisasi latar belakang ke Google Drive).'],
          ['Target Tabungan (Sinking Funds)', 'Buat target dana khusus (mis. Dana Darurat, Liburan, Beli Gadget), lalu lakukan Setor/Tarik dana agar progres persentase dan estimasi waktu tercapai selalu terbarui.'],
          ['Aset Investasi & Non-Likuid', 'Catat aset seperti Reksa Dana, Saham, Emas, atau Properti beserta nilai modal awal dan pembaruan nilai terkini untuk menghitung selisih imbal hasil (gain/loss) dan menambahkannya ke Total Kekayaan Bersih.']
        ],
        tips: [
          'Tagihan berulang tipe "Sekali Bayar" akan terhapus otomatis dari daftar pengingat setelah ditandai lunas.'
        ]
      },
      compact: {
        overview: `Kelola ${s.billCount} tagihan rutin (terhubung Widget Android), ${s.goalCount} target tabungan, dan ${s.invCount} aset investasi/non-likuid.`,
        steps: [
          ['Reminder & Widget', 'Jadwalkan jatuh tempo, notifikasi latar belakang (H+1 s.d. H+7), & bayar 1-klik atau via Widget yang langsung memajukan jadwal.'],
          ['Target Tabungan', 'Setor/Tarik dana terpisah dari kas harian untuk memantau progres tiap tujuan.'],
          ['Aset & Investasi', 'Catat modal beli & update valuasi terkini untuk memantau total kekayaan bersih.']
        ],
        tips: ['Gunakan ikon Kalender pada Pengingat Tagihan untuk memantau seluruh jadwal tagihan bulan ini.']
      }
    },
    {
      id: 'export-sync-security',
      number: '10',
      title: 'Ekspor PDF/Excel, Impor Mutasi, Keamanan PIN & Cloud Sync',
      accentRgb: [2, 132, 199],
      badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
      summary: 'Ekspor laporan lengkap dengan visual tren, impor CSV/Excel bank, AppLock PIN, Google Drive E2EE Sync & Auto-Backup.',
      full: {
        overview: 'FinTrack dilengkapi mesin ekspor laporan profesional (PDF A4 & Excel bertata letak rapi), pemeta impor mutasi bank eksternal, kunci PIN aplikasi, serta sinkronisasi Cloud Google Drive terenkripsi AES-256.',
        steps: [
          ['Ekspor Transaksi (PDF & Excel)', 'Pilih cakupan Bulanan, Tahunan, atau Semua Waktu dalam Mode Standar atau Mode Per Rekening (menampilkan mutasi kolom masing-masing rekening).'],
          ['Ekspor Laporan Analisa + Tren Visual', 'Pilih cakupan Bulanan, Tahunan, atau Tahunan Lengkap 12 Bulan, lalu centang opsi "Sertakan Analisa Tren". Sistem otomatis memfilter tren yang relevan dan menampilkannya di PDF dengan urutan: Gambar Grafik Visual → Analisa & Penjelasan → Tabel Data Rinci (bebas tumpang tindih header).'],
          ['Impor Mutasi Bank (CSV / Excel)', 'Impor berkas mutasi CSV/Excel dari aplikasi bank atau catatan lama menggunakan Pemeta Kolom (Mapper) dan pratinjau duplikat sebelum disimpan.'],
          ['Kunci Layar Aplikasi (AppLock PIN)', `Aktifkan PIN 4–6 digit dan jeda kunci otomatis di Pengaturan (status saat ini: ${s.appLockStatus}). Lupa PIN dapat dipulihkan aman melalui verifikasi akun Google terhubung.`],
          ['Pengecualian Global & Penomoran Pengaturan', `Seluruh modul Pengaturan diberi nomor berurutan satu baris rapi (1. Rekening & Sumber Dana s.d. 14. Aplikasi Android Native). Pada bagian 10. Pengecualian Transaksi (Global) (${s.globalExclEnabled ? 'Aktif' : 'Nonaktif'}, ${s.globalExclCount} aturan), gunakan tombol "Tambah" bertab untuk memilih item yang dikecualikan dari Transaksi, Saldo, Anggaran, Analisa, Tren, hingga Ekspor. Tombol hapus semua pada daftar pengecualian tampil ringkas berupa ikon.`],
          ['Sinkronisasi Cloud Google Drive (E2EE) & Konflik Accordion', `Masukkan Google OAuth Client ID & PIN Enkripsi Anda (status saat ini: ${s.cloudStatus}). Perubahan lokal diunggah ke Google Drive pribadi Anda sendiri sehingga data tiap pengguna terpisah aman di akun masing-masing. Saat terjadi konflik, popup perbandingan menampilkan ringkasan satu baris (mis. "1 Trx • 1 Atur") dan accordion yang dapat dibuka untuk membandingkan detail Lokal (HP Ini) vs Cloud (Drive). Pesan hasil Gabung Cerdas membedakan jumlah item yang benar-benar berubah/ditambahkan dari total seluruh transaksi di database.`],
          ['Log Perubahan & Konflik Pengaturan', `Akses ikon Riwayat di header menu Pengaturan (${s.settingsLogCount} catatan saat ini) untuk meninjau setiap penambahan, pengubahan, penghapusan, maupun resolusi konflik pengaturan. Log ini ikut disinkronkan ke Google Drive dan cadangan lokal sama seperti Log Transaksi.`],
          ['Auto-Backup File Explorer & Cadangan Lokal', `Hubungkan 1 file .backup di folder komputer Anda (status: ${s.fsBackupStatus}) untuk penimpaan otomatis berkala, atau unduh cadangan terenkripsi kapan saja secara manual.`]
        ],
        tips: [
          'Selalu periksa Pratinjau PDF A4 atau Tabel HTML sebelum mengunduh laporan ekspor agar hasil cetak sesuai keinginan Anda.',
          'Simpan PIN Enkripsi Google Drive di tempat aman—tanpa PIN yang sama, data terenkripsi di Google Drive tidak dapat didekripsi oleh siapa pun.'
        ]
      },
      compact: {
        overview: 'Ekspor laporan PDF/Excel (+ Grafik Tren), Impor mutasi bank, Pengecualian Global, AppLock PIN, Log Pengaturan & Cloud Sync E2EE.',
        steps: [
          ['Ekspor + Tren', 'Tersedia pratinjau A4 & Excel; opsi "Sertakan Analisa Tren" otomatis menyusun Grafik → Penjelasan → Tabel.'],
          ['Pengecualian & Tata Letak', `Pengaturan 1–14 rapi; Pengecualian Global (${s.globalExclEnabled ? 'Aktif' : 'Nonaktif'}, ${s.globalExclCount} aturan) memakai mode pilihan tombol Tambah.`],
          ['Cloud Sync & Konflik', `Status: ${s.cloudStatus}. Komparasi konflik mendukung accordion Lokal vs Cloud; ringkasan merge memisahkan perubahan vs total DB.`],
          ['Log & Keamanan', `Log Pengaturan: ${s.settingsLogCount} catatan (sinkron Drive) · AppLock: ${s.appLockStatus} · Auto-Backup: ${s.fsBackupStatus}.`]
        ],
        tips: ['Manual Book ini selalu memuat status versi & daftar fitur terbaru aplikasi Anda secara otomatis.']
      }
    }
  ];

  // Tambahkan bab kustom yang didaftarkan secara programatis oleh modul lain (jika ada)
  registeredCustomManualSections.forEach((customSec, idx) => {
    const content = isCompact ? (customSec.compact || customSec.full) : (customSec.full || customSec.compact);
    if (!content) return;
    chapters.push({
      id: customSec.id,
      number: String(chapters.length + 1 + idx).padStart(2, '0'),
      title: customSec.title,
      accentRgb: customSec.accentRgb || [5, 150, 105],
      badgeClass: customSec.badgeClass || 'bg-slate-100 text-slate-700 border-slate-200',
      summary: customSec.summary || '',
      full: customSec.full || content,
      compact: customSec.compact || content
    });
  });

  // Bab Inventaris Fitur & Konfigurasi Live Otomatis (menjamin manual selalu up-to-date saat ada tambahan fitur)
  const autoDiscoveredSteps = [];
  if (meta.newlyDetectedSettings.length > 0) {
    meta.newlyDetectedSettings.forEach(ns => {
      autoDiscoveredSteps.push([`Fitur Baru: ${ns.title}`, ns.desc || 'Modul pengaturan baru terdeteksi aktif di halaman Pengaturan.']);
    });
  }
  autoDiscoveredSteps.push(['Versi & Tema Aplikasi', `${meta.version} · Tampilan: ${s.themeStatus} · Siklus Laporan: ${s.cycleLabel}`]);
  autoDiscoveredSteps.push(['Inventaris Data Aktif', `${s.activeAccCount} Rekening · ${s.expCatCount + s.incCatCount} Kategori · ${s.paramCount} Parameter · ${s.tplCount} Template · ${s.billCount} Pengingat · ${s.goalCount} Target · ${s.invCount} Investasi · ${s.globalExclCount} Aturan Pengecualian · ${s.settingsLogCount} Log Pengaturan`]);
  autoDiscoveredSteps.push(['Menu & Modul Terdeteksi', meta.navTabs.map(t => t.label).join(', ') || 'Semua modul standar aktif']);
  autoDiscoveredSteps.push(['Layanan Sinkronisasi & Proteksi', `Google Drive: ${s.cloudStatus} · AppLock: ${s.appLockStatus} · File Explorer Backup: ${s.fsBackupStatus}`]);

  chapters.push({
    id: 'live-inventory',
    number: String(chapters.length + 1).padStart(2, '0'),
    title: 'Ringkasan Versi, Fitur Terdeteksi & Konfigurasi Aktif',
    accentRgb: [15, 23, 42],
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
    summary: `Daftar otomatis modul, versi terkini (${meta.version}), dan status konfigurasi Anda saat panduan ini dibuka/dicetak.`,
    full: {
      overview: `Bagian ini diperbarui otomatis setiap kali aplikasi mengalami pembaruan versi, penambahan menu/pengaturan baru, atau perubahan preferensi Anda (terakhir diperiksa: ${meta.generatedAt}).`,
      steps: autoDiscoveredSteps,
      tips: [
        `Daftar Pengaturan aktif di aplikasi saat ini (${meta.settingModules.length} bagian): ${meta.settingModules.map(m => m.title).join('; ') || '-'}.`
      ]
    },
    compact: {
      overview: `Snapshot otomatis fitur & status perangkat (${meta.version} · ${meta.generatedAt}).`,
      steps: autoDiscoveredSteps,
      tips: []
    }
  });

  return {
    edition,
    editionLabel: isCompact ? 'Versi Ringkas (Compact)' : 'Versi Lengkap (Detail)',
    meta,
    chapters: chapters.map(ch => {
      const plates = typeof getChapterVisualPlates === 'function'
        ? (getChapterVisualPlates(ch.id, edition, meta) || [])
        : [];
      return {
        ...ch,
        plates,
        activeBody: isCompact ? ch.compact : ch.full
      };
    })
  };
}

function openManualBookModal(defaultEdition = null) {
  if (defaultEdition === 'full' || defaultEdition === 'compact') {
    activeManualBookEdition = defaultEdition;
  }
  const searchInp = document.getElementById('manual-book-search');
  if (searchInp) searchInp.value = '';
  manualBookSearchQuery = '';
  renderManualBookModalContent();
  if (typeof openModal === 'function') openModal('manual-book-modal');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function setManualBookEdition(edition) {
  activeManualBookEdition = edition === 'compact' ? 'compact' : 'full';
  renderManualBookModalContent();
  const pane = document.getElementById('manual-book-reader-pane');
  if (pane) pane.scrollTop = 0;
}

function filterManualBook(query) {
  manualBookSearchQuery = String(query || '').trim().toLowerCase();
  renderManualBookModalContent();
}

function scrollToManualChapter(chapterId) {
  const pane = document.getElementById('manual-book-reader-pane');
  const target = document.getElementById(`manual-ch-${chapterId}`);
  if (!pane || !target) return;
  const topOffset = Math.max(0, target.offsetTop - 12);
  pane.scrollTo({ top: topOffset, behavior: 'smooth' });
}

function highlightManualMatch(text, query) {
  const safe = escapeHtml(String(text || ''));
  if (!query) return safe;
  const escapedQ = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  try {
    return safe.replace(new RegExp(`(${escapedQ})`, 'gi'), '<mark class="bg-amber-200/80 text-slate-900 rounded px-0.5">$1</mark>');
  } catch (_) {
    return safe;
  }
}

function renderManualBookModalContent() {
  const docData = buildManualBookDocument(activeManualBookEdition);
  const meta = docData.meta;
  const q = manualBookSearchQuery;

  // Sync segmented edition buttons
  const btnFull = document.getElementById('btn-manual-edition-full');
  const btnCompact = document.getElementById('btn-manual-edition-compact');
  if (btnFull && btnCompact) {
    const isFull = activeManualBookEdition === 'full';
    btnFull.className = isFull
      ? 'px-3 py-1.5 text-xs font-bold rounded-lg bg-white text-emerald-700 shadow-2xs transition whitespace-nowrap'
      : 'px-3 py-1.5 text-xs font-semibold rounded-lg text-slate-600 hover:text-slate-900 transition whitespace-nowrap';
    btnCompact.className = !isFull
      ? 'px-3 py-1.5 text-xs font-bold rounded-lg bg-white text-emerald-700 shadow-2xs transition whitespace-nowrap'
      : 'px-3 py-1.5 text-xs font-semibold rounded-lg text-slate-600 hover:text-slate-900 transition whitespace-nowrap';
  }

  const metaSubtitle = document.getElementById('manual-book-subtitle');
  if (metaSubtitle) {
    metaSubtitle.textContent = `${meta.version} · ${docData.editionLabel} · ${docData.chapters.length} Bab · Sinkron otomatis dengan fitur aktif`;
  }

  const dlBtnLabel = document.getElementById('btn-manual-download-label');
  if (dlBtnLabel) {
    dlBtnLabel.textContent = activeManualBookEdition === 'compact' ? 'Unduh PDF Ringkas' : 'Unduh PDF Lengkap';
  }

  const filteredChapters = q
    ? docData.chapters.filter(ch => {
        const body = ch.activeBody;
        const plateText = (ch.plates || [])
          .map(pl => `${pl.title || ''} ${pl.caption || ''} ${(pl.callouts || []).map(c => `${c.label || ''} ${c.detail || ''}`).join(' ')}`)
          .join(' ');
        const haystack = [
          ch.number, ch.title, ch.summary, body.overview, plateText,
          ...(body.steps || []).map(st => `${st[0]} ${st[1]}`),
          ...(body.tips || [])
        ].join(' ').toLowerCase();
        return haystack.includes(q);
      })
    : docData.chapters;

  // Render Table of Contents Sidebar
  const tocEl = document.getElementById('manual-book-toc');
  if (tocEl) {
    tocEl.innerHTML = `
      <div class="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-2 mb-1.5">Daftar Bab (${filteredChapters.length})</div>
      <div class="space-y-1">
        ${filteredChapters.map(ch => `
          <button type="button" onclick="scrollToManualChapter('${ch.id}')" class="w-full text-left px-2.5 py-2 rounded-lg text-xs text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 transition flex items-start gap-2">
            <span class="font-mono text-[11px] font-bold text-emerald-700 shrink-0">${ch.number}</span>
            <span class="leading-snug font-medium line-clamp-2">${escapeHtml(ch.title)}</span>
          </button>
        `).join('')}
      </div>
      <div class="mt-4 pt-3 border-t border-slate-200 px-2 space-y-1.5 text-[11px] text-slate-500">
        <div class="font-bold text-slate-700">Info Otomatis Terdeteksi</div>
        <div>Versi Aplikasi: <strong class="text-slate-800">${escapeHtml(meta.version)}</strong></div>
        <div>Menu Aktif: <strong class="text-slate-800">${meta.navTabs.length || 6} tab</strong></div>
        <div>Bagian Setelan: <strong class="text-slate-800">${meta.settingModules.length || 11} modul</strong></div>
        <div>Siklus Laporan: <strong class="text-slate-800">${escapeHtml(meta.stats.cycleLabel)}</strong></div>
      </div>
    `;
  }

  // Render Reader Pane
  const paneEl = document.getElementById('manual-book-reader-pane');
  if (paneEl) {
    if (filteredChapters.length === 0) {
      paneEl.innerHTML = `
        <div class="py-12 px-4 text-center space-y-2">
          <p class="text-sm font-bold text-slate-700">Tidak ditemukan topik panduan untuk "${escapeHtml(manualBookSearchQuery)}".</p>
          <p class="text-xs text-slate-500">Coba kata kunci lain seperti transaksi, long press, anggaran, tren, pdf, atau google drive.</p>
        </div>
      `;
      return;
    }

    const editionBanner = activeManualBookEdition === 'compact'
      ? `
        <div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div>
            <span class="font-bold text-slate-900">Mode Ringkas (Compact Bergambar)</span>
            <p class="text-slate-600 mt-0.5">Menampilkan diagram tampilan utama + legenda nomor tombol &amp; inti pemakaian harian per modul. Pilih <strong>Versi Lengkap</strong> untuk semua diagram pop-up &amp; langkah detail.</p>
          </div>
          <span class="text-[11px] font-semibold text-blue-700 shrink-0">${escapeHtml(meta.version)} · Siap Cetak PDF</span>
        </div>
      `
      : `
        <div class="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div>
            <span class="font-bold text-emerald-950">Mode Lengkap &amp; Detail (Visual Interaktif + Semua Pop-Up)</span>
            <p class="text-emerald-900/80 mt-0.5">Dilengkapi anotasi gambar setiap menu, pop-up &amp; tombol satu per satu, serta panduan langkah demi langkah yang selalu sinkron dengan fitur terkini.</p>
          </div>
          <span class="text-[11px] font-semibold text-emerald-800 shrink-0">${escapeHtml(meta.version)} · Update Otomatis</span>
        </div>
      `;

    const chapterTourMap = {
      'dashboard': 'dashboard',
      'transactions': 'transactions',
      'accounts-defaults': 'settings',
      'categories-params': 'settings',
      'smart-analysis': 'analysis',
      'budgets': 'budgets',
      'trends': 'trends',
      'reminders-goals-assets': 'settings',
      'export-sync-security': 'settings'
    };

    paneEl.innerHTML = `
      <div class="space-y-6 pb-4">
        ${editionBanner}
        ${filteredChapters.map(ch => {
          const body = ch.activeBody;
          const tourTarget = chapterTourMap[ch.id] || '';
          const platesHtml = (ch.plates && ch.plates.length > 0)
            ? ch.plates.map(pl => {
                const calloutsHtml = (pl.callouts || []).map(c => `
                  <div class="flex items-start gap-2.5 p-2.5 rounded-lg bg-slate-50/80 border border-slate-200/80 text-xs">
                    <span class="w-5 h-5 rounded-full bg-slate-900 text-white font-bold text-[11px] inline-flex items-center justify-center shrink-0 mt-0.5">${c.num}</span>
                    <div class="min-w-0">
                      <div class="font-bold text-slate-900 leading-snug">${highlightManualMatch(c.label, q)}</div>
                      <div class="text-[11px] text-slate-600 leading-relaxed mt-0.5">${highlightManualMatch(c.detail, q)}</div>
                    </div>
                  </div>
                `).join('');

                return `
                  <div class="rounded-xl border border-slate-200 bg-slate-50/40 overflow-hidden space-y-2.5 p-3">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div class="text-xs font-bold text-slate-900">${highlightManualMatch(pl.title, q)}</div>
                        ${pl.caption ? `<p class="text-[11px] text-slate-500 mt-0.5">${highlightManualMatch(pl.caption, q)}</p>` : ''}
                      </div>
                      <span class="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600">${(pl.callouts || []).length} Penjelasan Elemen</span>
                    </div>
                    ${pl.imageUrl ? `
                      <div class="rounded-lg border border-slate-200 bg-white overflow-hidden">
                        <img src="${pl.imageUrl}" alt="${escapeHtml(pl.title)}" class="w-full h-auto block" loading="lazy" />
                      </div>
                    ` : ''}
                    ${calloutsHtml ? `<div class="grid grid-cols-1 md:grid-cols-2 gap-2">${calloutsHtml}</div>` : ''}
                  </div>
                `;
              }).join('')
            : '';

          const stepsHtml = (body.steps || []).map(([stepTitle, stepDesc]) => `
            <div class="py-2.5 border-b border-slate-100 last:border-b-0 grid grid-cols-1 sm:grid-cols-12 gap-1.5 sm:gap-4 text-xs">
              <div class="sm:col-span-4 font-bold text-slate-800">${highlightManualMatch(stepTitle, q)}</div>
              <div class="sm:col-span-8 text-slate-600 leading-relaxed">${highlightManualMatch(stepDesc, q)}</div>
            </div>
          `).join('');

          const tipsHtml = (body.tips && body.tips.length > 0) ? `
            <div class="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div class="font-bold text-slate-800">Tips &amp; Catatan Penting</div>
              <ul class="list-disc pl-4 space-y-1 text-slate-600 leading-relaxed">
                ${body.tips.map(t => `<li>${highlightManualMatch(t, q)}</li>`).join('')}
              </ul>
            </div>
          ` : '';

          return `
            <section id="manual-ch-${ch.id}" class="border border-slate-200 rounded-xl bg-white p-4 sm:p-5 space-y-3.5">
              <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <h4 class="text-sm sm:text-base font-extrabold text-slate-900">
                  <span class="font-mono text-emerald-700 mr-1.5">${ch.number}.</span>${highlightManualMatch(ch.title, q)}
                </h4>
                <div class="flex items-center gap-2">
                  ${tourTarget ? `
                    <button type="button" onclick="launchTourFromManual('${tourTarget}')" class="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold inline-flex items-center gap-1 transition">
                      <i data-lucide="sparkles" class="w-3 h-3"></i> Tur Layar Langsung
                    </button>
                  ` : ''}
                  <span class="text-[11px] text-slate-500">${docData.editionLabel}</span>
                </div>
              </div>
              <p class="text-xs text-slate-700 leading-relaxed">${highlightManualMatch(body.overview, q)}</p>
              ${platesHtml ? `<div class="space-y-3">${platesHtml}</div>` : ''}
              <div class="divide-y divide-slate-100 pt-1">${stepsHtml}</div>
              ${tipsHtml}
            </section>
          `;
        }).join('')}
      </div>
    `;
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }
}

function launchTourFromManual(targetTab) {
  if (typeof closeModal === 'function') closeModal('manual-book-modal');
  if (targetTab && typeof switchTab === 'function' && typeof currentActiveTab !== 'undefined' && currentActiveTab !== targetTab) {
    switchTab(targetTab);
  }
  const runTour = () => {
    if (typeof startInteractivePageTour === 'function') {
      startInteractivePageTour(targetTab || null);
    }
  };
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => setTimeout(runTour, 80));
  } else {
    runTour();
  }
}

/**
 * Membangun dokumen PDF A4 Manual Book (Versi Lengkap atau Ringkas)
 * lengkap dengan diagram visual UI ber-anotasi & tabel legenda anti-overlap.
 */
function buildManualBookPdfPackage(edition = 'full') {
  if (!window.jspdf || typeof window.jspdf.jsPDF !== 'function') {
    if (typeof showAppAlert === 'function') {
      showAppAlert('Pustaka pembuat PDF belum termuat. Periksa koneksi internet Anda.');
    }
    return null;
  }
  const { jsPDF } = window.jspdf;
  const docData = buildManualBookDocument(edition);
  const meta = docData.meta;
  const isCompact = edition === 'compact';
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const accentRgb = isCompact ? [37, 99, 235] : [5, 150, 105];
  const margins = typeof PDF_PAGE_MARGINS !== 'undefined'
    ? PDF_PAGE_MARGINS
    : { top: 24, left: 14, right: 14, bottom: 20 };

  const cleanVersionSlug = String(meta.version || 'v1.5.13').replace(/[^a-zA-Z0-9._-]/g, '');
  const title = `Manual Book FinTrack — ${isCompact ? 'Versi Ringkas (Compact)' : 'Versi Lengkap (Detail)'}`;
  const subtitle = `Versi Aplikasi: ${meta.version}  •  Diperbarui Otomatis: ${meta.generatedAt}`;

  let curY = typeof drawPdfHeroHeader === 'function'
    ? drawPdfHeroHeader(doc, title, meta.version, subtitle, accentRgb)
    : 34;

  // Ringkasan Profil Aplikasi Terdeteksi
  if (typeof drawPdfSectionIntro === 'function') {
    curY = drawPdfSectionIntro(
      doc,
      curY,
      'Ringkasan Dokumen & Fitur Terdeteksi Otomatis',
      'Panduan disusun otomatis dari modul aktif, diagram tampilan visual UI ber-anotasi, versi terbaru aplikasi, serta konfigurasi perangkat Anda saat dokumen ini dibuat.',
      accentRgb,
      46
    );
  }

  doc.autoTable({
    startY: curY,
    margin: margins,
    head: [['Atribut Panduan', 'Informasi Terkini']],
    body: [
      ['Edisi Manual Book', docData.editionLabel],
      ['Versi Aplikasi Terpasang', meta.version],
      ['Tanggal Pembuatan PDF', meta.generatedAt],
      ['Jumlah Diagram Visual UI', `${docData.chapters.reduce((a, c) => a + (c.plates?.length || 0), 0)} Gambar Tampilan Ber-anotasi`],
      ['Menu Utama Terdeteksi', meta.navTabs.map(t => t.label).join(', ') || 'Dashboard, Transaksi, Analisis Cerdas, Anggaran, Tren, Pengaturan'],
      ['Siklus Laporan Aktif', meta.stats.cycleLabel],
      ['Sinkronisasi & Keamanan', `Google Drive: ${meta.stats.cloudStatus} | AppLock: ${meta.stats.appLockStatus}`]
    ],
    theme: 'grid',
    rowPageBreak: 'avoid',
    showHead: 'everyPage',
    styles: { fontSize: 8, cellPadding: 2.2, lineColor: [226, 232, 240], lineWidth: 0.2 },
    headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 52, fontStyle: 'bold' } }
  });
  curY = doc.lastAutoTable.finalY + 6;

  // Daftar Isi
  if (typeof drawPdfSectionIntro === 'function') {
    curY = drawPdfSectionIntro(
      doc,
      curY,
      'Daftar Isi Buku Panduan',
      'Navigasi bab sesuai urutan fitur aplikasi FinTrack.',
      [15, 23, 42],
      48
    );
  }

  doc.autoTable({
    startY: curY,
    margin: margins,
    head: [['Bab', 'Judul Pembahasan', 'Ringkasan Cakupan']],
    body: docData.chapters.map(ch => [ch.number, ch.title, ch.summary]),
    theme: 'grid',
    rowPageBreak: 'avoid',
    showHead: 'everyPage',
    styles: { fontSize: 7.5, cellPadding: 2, lineColor: [226, 232, 240], lineWidth: 0.2 },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 12, halign: 'center', fontStyle: 'bold' }, 1: { cellWidth: 66, fontStyle: 'bold' } }
  });
  curY = doc.lastAutoTable.finalY + 7;

  // Konten Setiap Bab (Intro -> Gambar Visual UI + Legenda Nomor -> Langkah & Tips)
  const contentW = 210 - margins.left - margins.right;
  const imgW = contentW - 4;
  const imgH = Number((imgW * 0.5).toFixed(1)); // Canvas 940x470 (2:1)

  docData.chapters.forEach((ch) => {
    const body = ch.activeBody;
    const chRgb = Array.isArray(ch.accentRgb) ? ch.accentRgb : accentRgb;

    if (typeof drawPdfSectionIntro === 'function') {
      curY = drawPdfSectionIntro(
        doc,
        curY,
        `Bab ${ch.number}. ${ch.title}`,
        body.overview,
        chRgb,
        42
      );
    }

    // Sisipkan gambar visual antarmuka ber-anotasi + legenda penomorannya
    if (Array.isArray(ch.plates) && ch.plates.length > 0) {
      ch.plates.forEach((plate) => {
        if (plate.imageUrl) {
          const blockH = imgH + 17;
          if (typeof ensurePdfSpace === 'function') {
            curY = ensurePdfSpace(doc, curY, blockH);
          }

          // Bingkai & header gambar tampilan
          doc.setFillColor(248, 250, 252);
          doc.setDrawColor(203, 213, 225);
          doc.setLineWidth(0.3);
          doc.roundedRect(margins.left, curY, contentW, imgH + 13, 2, 2, 'FD');

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.3);
          doc.setTextColor(15, 23, 42);
          const titleLine = doc.splitTextToSize(`Visual Antarmuka: ${plate.title}`, contentW - 6)[0] || plate.title;
          doc.text(titleLine, margins.left + 3, curY + 5.2);

          if (plate.caption) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7);
            doc.setTextColor(100, 116, 139);
            const capLine = doc.splitTextToSize(plate.caption, contentW - 6)[0] || plate.caption;
            doc.text(capLine, margins.left + 3, curY + 9.2);
          }

          try {
            doc.addImage(plate.imageUrl, 'PNG', margins.left + 2, curY + 11, imgW, imgH, undefined, 'FAST');
          } catch (imgErr) {
            console.warn('Gagal menyematkan gambar plate ke PDF:', plate.id, imgErr);
          }
          curY += imgH + 15.5;
        }

        if (Array.isArray(plate.callouts) && plate.callouts.length > 0) {
          if (typeof ensurePdfSpace === 'function') {
            curY = ensurePdfSpace(doc, curY, 24);
          }
          doc.autoTable({
            startY: curY,
            margin: margins,
            head: [['No.', 'Elemen / Tombol pada Gambar', 'Fungsi & Penjelasan']],
            body: plate.callouts.map(c => [`#${c.num}`, c.label, c.detail]),
            theme: 'grid',
            rowPageBreak: 'avoid',
            showHead: 'everyPage',
            styles: { fontSize: 7.4, cellPadding: 2, lineColor: [226, 232, 240], lineWidth: 0.2, valign: 'top' },
            headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
            columnStyles: {
              0: { cellWidth: 11, halign: 'center', fontStyle: 'bold', textColor: [15, 23, 42] },
              1: { cellWidth: 52, fontStyle: 'bold' }
            }
          });
          curY = doc.lastAutoTable.finalY + 5;
        }
      });
    }

    const tableRows = (body.steps || []).map(st => [st[0], st[1]]);
    if (body.tips && body.tips.length > 0) {
      tableRows.push(['Tips & Catatan', body.tips.map(t => `• ${t}`).join('\n')]);
    }

    if (typeof ensurePdfSpace === 'function') {
      curY = ensurePdfSpace(doc, curY, 26);
    }
    doc.autoTable({
      startY: curY,
      margin: margins,
      head: [[isCompact ? 'Poin / Aksi' : 'Bagian / Fitur', isCompact ? 'Panduan Cepat' : 'Penjelasan & Langkah Penggunaan']],
      body: tableRows,
      theme: 'grid',
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
      styles: { fontSize: 7.7, cellPadding: 2.2, lineColor: [226, 232, 240], lineWidth: 0.2, valign: 'top' },
      headStyles: { fillColor: chRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: { 0: { cellWidth: 46, fontStyle: 'bold' } },
      didParseCell: (hd) => {
        if (hd.section === 'body' && String(hd.row.raw[0] || '') === 'Tips & Catatan') {
          hd.cell.styles.fillColor = [248, 250, 252];
        }
      }
    });
    curY = doc.lastAutoTable.finalY + 6;
  });

  if (typeof applyPdfRunningHeaderAndFooter === 'function') {
    applyPdfRunningHeaderAndFooter(doc, title, meta.version, accentRgb);
  }

  const filename = `FinTrack_Manual_Book_${isCompact ? 'Ringkas' : 'Lengkap'}_${cleanVersionSlug}.pdf`;
  return { doc, filename, docData, title, subtitle };
}

function renderManualBookPreviewTableBody(state, tableWrap) {
  if (!state || !tableWrap || !state.manualDocData) return;
  const md = state.manualDocData;
  tableWrap.innerHTML = `
    <div class="p-4 sm:p-5 space-y-5 bg-slate-50/50">
      ${md.chapters.map(ch => {
        const body = ch.activeBody || ch.full;
        return `
          <div class="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div class="px-4 py-2.5 bg-slate-900 text-white text-xs font-bold flex items-center justify-between gap-2">
              <span>Bab ${escapeHtml(ch.number)}. ${escapeHtml(ch.title)}</span>
              <span class="text-[10px] font-normal text-slate-300">${escapeHtml(md.editionLabel)}</span>
            </div>
            <div class="p-4 space-y-3 text-xs">
              <p class="text-slate-700 leading-relaxed">${escapeHtml(body?.overview || '')}</p>
              ${(ch.plates || []).map(pl => `
                <div class="border border-slate-200 rounded-lg p-3 bg-slate-50/50 space-y-2">
                  <div class="font-bold text-slate-900">${escapeHtml(pl.title)}</div>
                  ${pl.imageUrl ? `<img src="${pl.imageUrl}" alt="${escapeHtml(pl.title)}" class="w-full h-auto rounded border border-slate-200 bg-white" />` : ''}
                  ${(pl.callouts && pl.callouts.length > 0) ? `
                    <table class="w-full text-left border-collapse text-[11px]">
                      <thead class="bg-slate-100 text-slate-700">
                        <tr>
                          <th class="px-2.5 py-1.5 border border-slate-200 w-10 text-center">No.</th>
                          <th class="px-2.5 py-1.5 border border-slate-200 w-1/3">Elemen / Tombol</th>
                          <th class="px-2.5 py-1.5 border border-slate-200">Fungsi &amp; Penjelasan</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-slate-200 bg-white">
                        ${pl.callouts.map(c => `
                          <tr>
                            <td class="px-2.5 py-1.5 border border-slate-200 text-center font-bold">#${c.num}</td>
                            <td class="px-2.5 py-1.5 border border-slate-200 font-bold text-slate-800">${escapeHtml(c.label)}</td>
                            <td class="px-2.5 py-1.5 border border-slate-200 text-slate-600">${escapeHtml(c.detail)}</td>
                          </tr>
                        `).join('')}
                      </tbody>
                    </table>
                  ` : ''}
                </div>
              `).join('')}
              <table class="w-full text-left border-collapse text-[11px]">
                <thead class="bg-emerald-700 text-white">
                  <tr>
                    <th class="px-3 py-2 border border-emerald-800 w-1/3">Bagian / Fitur</th>
                    <th class="px-3 py-2 border border-emerald-800">Penjelasan &amp; Langkah</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-200 bg-white">
                  ${(body?.steps || []).map(([k, v]) => `
                    <tr>
                      <td class="px-3 py-2 border border-slate-200 font-bold text-slate-800 align-top">${escapeHtml(k)}</td>
                      <td class="px-3 py-2 border border-slate-200 text-slate-600 leading-relaxed">${escapeHtml(v)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

async function downloadManualBookPdf(edition = null) {
  const targetEdition = (edition === 'full' || edition === 'compact') ? edition : activeManualBookEdition;
  try {
    if (typeof ensureJsPdfLoaded === 'function') await ensureJsPdfLoaded();
  } catch (_) {}
  const pkg = buildManualBookPdfPackage(targetEdition);
  if (!pkg || !pkg.doc) return;

  if (typeof NativeBridge !== 'undefined' && NativeBridge.isAndroidNative()) {
    try {
      const buf = pkg.doc.output('arraybuffer');
      const res = await NativeBridge.saveAndShareExportFile(pkg.filename, buf, {
        title: pkg.title || 'Buku Panduan FinTrack',
        dialogTitle: 'Simpan / Bagikan Manual Book PDF'
      });
      if (typeof showAppToast === 'function') {
        showAppToast(
          'Manual Book PDF Disimpan',
          `${pkg.filename} (${pkg.docData.editionLabel}) tersimpan di ${res?.locationText || 'Documents/FinTrack'}.`,
          { tone: 'emerald', duration: 4500 }
        );
      }
      return;
    } catch (err) {
      console.error('Gagal menyimpan Manual Book PDF di Android:', err);
      if (typeof showAppAlert === 'function') showAppAlert('Gagal menyimpan Manual Book PDF ke perangkat.');
      return;
    }
  }

  pkg.doc.save(pkg.filename);
  if (typeof showAppToast === 'function') {
    showAppToast(
      'Manual Book PDF Diunduh',
      `${pkg.filename} (${pkg.docData.editionLabel}) berhasil disimpan.`,
      { tone: 'emerald', duration: 3500 }
    );
  }
}

async function previewManualBookPdf(edition = null) {
  const targetEdition = (edition === 'full' || edition === 'compact') ? edition : activeManualBookEdition;
  try {
    if (typeof ensureJsPdfLoaded === 'function') await ensureJsPdfLoaded();
  } catch (_) {}
  const pkg = buildManualBookPdfPackage(targetEdition);
  if (!pkg || !pkg.doc) return;

  if (typeof cleanupPendingExportPreviewUrl === 'function') {
    cleanupPendingExportPreviewUrl();
  }
  const pdfBlob = pkg.doc.output('blob');
  const pdfBlobUrl = URL.createObjectURL(pdfBlob);

  if (typeof pendingExportPreviewState !== 'undefined') {
    if (typeof pdfPreviewZoom !== 'undefined') {
      pdfPreviewZoom = 1.0;
    }
    const zoomLbl = document.getElementById('export-preview-pdf-zoom-label');
    if (zoomLbl) zoomLbl.textContent = '100%';

    const previewState = {
      format: 'pdf',
      isManualBookExport: true,
      layoutMode: 'manual',
      filename: pkg.filename,
      title: pkg.title,
      subtitle: pkg.subtitle,
      doc: pkg.doc,
      pdfBlobUrl,
      viewMode: 'pdf',
      manualEdition: targetEdition,
      manualDocData: pkg.docData
    };
    pendingExportPreviewState = previewState;

    if (typeof closeModal === 'function') {
      closeModal('manual-book-modal', { skipHistoryBack: true });
    }
    if (typeof openModal === 'function') openModal('export-preview-modal');

    if (typeof renderExportPreviewModal === 'function') {
      renderExportPreviewModal();
    } else if (typeof renderPdfPagesPreview === 'function') {
      renderPdfPagesPreview(previewState);
    }

    if (typeof lucide !== 'undefined') lucide.createIcons();
  } else {
    pkg.doc.save(pkg.filename);
  }
}
