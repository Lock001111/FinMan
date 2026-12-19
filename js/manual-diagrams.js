// ==================== Annotated Visual UI Diagram Engine for FinTrack Manual Book ====================

const _manualDiagramCache = new Map();

function _drawRoundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function _fillCard(ctx, x, y, w, h, r = 10, fill = '#ffffff', stroke = '#cbd5e1', lineWidth = 1.2) {
  _drawRoundedRectPath(ctx, x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function _drawText(ctx, text, x, y, opts = {}) {
  const {
    size = 12,
    weight = '600',
    color = '#0f172a',
    align = 'left',
    baseline = 'middle',
    maxWidth = null,
    fontFamily = 'sans-serif'
  } = opts;
  ctx.font = `${weight} ${size}px ${fontFamily}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  let str = String(text ?? '');
  if (maxWidth && ctx.measureText(str).width > maxWidth) {
    while (str.length > 3 && ctx.measureText(str + '…').width > maxWidth) {
      str = str.slice(0, -1);
    }
    str += '…';
  }
  ctx.fillText(str, x, y);
}

function _drawPillBtn(ctx, x, y, w, h, label, opts = {}) {
  const {
    fill = '#059669',
    stroke = null,
    textColor = '#ffffff',
    size = 11,
    radius = 8
  } = opts;
  _fillCard(ctx, x, y, w, h, radius, fill, stroke, 1);
  _drawText(ctx, label, x + w / 2, y + h / 2, {
    size,
    weight: '700',
    color: textColor,
    align: 'center',
    maxWidth: w - 12
  });
}

function _drawCalloutBadge(ctx, num, x, y, opts = {}) {
  const {
    bg = '#e11d48',
    ring = '#ffffff',
    pointerTo = null,
    radius = 12
  } = opts;
  if (pointerTo) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(pointerTo[0], pointerTo[1]);
    ctx.strokeStyle = bg;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(pointerTo[0], pointerTo[1], 3.8, 0, Math.PI * 2);
    ctx.fillStyle = bg;
    ctx.fill();
  }
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = ring;
  ctx.stroke();

  _drawText(ctx, String(num), x, y + 0.5, {
    size: 12,
    weight: '800',
    color: '#ffffff',
    align: 'center'
  });
}

function _drawWindowFrame(ctx, W, H, headerLabel, accent = '#059669') {
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, W, H);
  // Subtle frame border
  _fillCard(ctx, 10, 10, W - 20, H - 20, 16, '#f8fafc', '#cbd5e1', 1.4);
  // Top window strip
  _fillCard(ctx, 10, 10, W - 20, 36, 14, '#ffffff', '#e2e8f0', 1);
  // Traffic dots (macOS window chrome)
  ['#f43f5e', '#f59e0b', '#10b981'].forEach((c, idx) => {
    ctx.beginPath();
    ctx.arc(30 + idx * 14, 28, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = c;
    ctx.fill();
  });
  _drawText(ctx, headerLabel, 82, 28, { size: 11.5, weight: '700', color: '#475569' });
  _drawText(ctx, 'FinTrack UI', W - 28, 28, { size: 10.5, weight: '700', color: accent, align: 'right' });
}

function _renderVisualPlateCanvas(plateKey, drawFn, meta) {
  if (typeof document === 'undefined') return '';
  const cacheKey = `${plateKey}|${meta?.version || 'v1.5.10'}|${meta?.stats?.cycleLabel || ''}`;
  if (_manualDiagramCache.has(cacheKey)) {
    return _manualDiagramCache.get(cacheKey);
  }
  const canvas = document.createElement('canvas');
  if (!canvas || typeof canvas.getContext !== 'function') return '';
  const W = 940;
  const H = 470;
  const scale = 2;
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.scale(scale, scale);
  drawFn(ctx, W, H, meta);
  try {
    const url = canvas.toDataURL('image/png');
    _manualDiagramCache.set(cacheKey, url);
    return url;
  } catch (_) {
    return '';
  }
}

/**
 * Menghasilkan daftar diagram visual teranotasi per bab sesuai edisi ('full' | 'compact').
 */
function getChapterVisualPlates(chapterId, edition = 'full', meta = null) {
  const isCompact = edition === 'compact';
  const ver = meta?.version || 'v1.5.10';
  const s = meta?.stats || {};

  const builders = {
    'intro-pwa': () => {
      const plates = [
        {
          id: 'plate-header-footer',
          title: 'Tampilan Header Utama, Navigasi & Akses Panduan di Footer',
          caption: 'Susunan kontrol bar atas, tab navigasi menu, status sinkronisasi Cloud, serta tombol panduan di bagian bawah layar.',
          imageUrl: _renderVisualPlateCanvas('plate-header-footer', (ctx, W, H) => {
            _drawWindowFrame(ctx, W, H, `FinTrack ${ver} — Tampilan Atas & Bawah Layar`, '#059669');
            // Header utama FinTrack
            _fillCard(ctx, 26, 66, W - 52, 68, 12, '#ffffff', '#cbd5e1', 1.4);
            // Logo
            _fillCard(ctx, 40, 82, 36, 36, 9, '#059669', null);
            _drawText(ctx, 'Rp', 58, 100, { size: 13, weight: '800', color: '#ffffff', align: 'center' });
            _drawText(ctx, 'FinTrack', 84, 100, { size: 15, weight: '800', color: '#0f172a' });
            // 6 Nav Tabs
            const tabs = ['Dashboard', 'Transaksi', 'Analisis', 'Anggaran', 'Tren', 'Pengaturan'];
            tabs.forEach((t, i) => {
              const tx = 175 + i * 74;
              _fillCard(ctx, tx, 84, 68, 32, 8, i === 0 ? '#ecfdf5' : '#f8fafc', i === 0 ? '#a7f3d0' : null);
              _drawText(ctx, t, tx + 34, 100, { size: 10.5, weight: '700', color: i === 0 ? '#047857' : '#475569', align: 'center' });
            });
            // Privacy + Dark Mode + Cloud Badge + CTA
            _fillCard(ctx, 632, 84, 32, 32, 8, '#f1f5f9', '#cbd5e1');
            _drawText(ctx, '👁', 648, 100, { size: 12, align: 'center', color: '#334155' });
            _fillCard(ctx, 670, 84, 32, 32, 8, '#f1f5f9', '#cbd5e1');
            _drawText(ctx, '🌙', 686, 100, { size: 12, align: 'center', color: '#334155' });
            _fillCard(ctx, 708, 84, 96, 32, 8, '#ecfdf5', '#a7f3d0');
            _drawText(ctx, '● Tersinkron', 756, 100, { size: 10, weight: '700', color: '#047857', align: 'center' });
            _drawPillBtn(ctx, 812, 84, 92, 32, '+ Catat', { fill: '#059669', size: 11 });

            // Middle content schematic
            _fillCard(ctx, 26, 158, W - 52, 200, 12, '#ffffff', '#e2e8f0', 1);
            _drawText(ctx, 'Area Kerja Menu Aktif (Dashboard / Transaksi / Analisis / Anggaran / Tren / Pengaturan)', W / 2, 240, { size: 12.5, weight: '700', color: '#64748b', align: 'center' });
            _drawText(ctx, 'Semua perubahan data tersimpan instan ke penyimpanan lokal perangkat (Offline-First)', W / 2, 264, { size: 11, weight: '500', color: '#94a3b8', align: 'center' });
            // Offline badge & PWA install banner illustration
            _fillCard(ctx, 180, 294, 580, 42, 10, '#f0fdf4', '#bbf7d0');
            _drawText(ctx, 'PWA Ready: Bisa diinstal di HP (Android/iOS) & PC · Pembaruan versi muncul otomatis', W / 2, 315, { size: 11, weight: '700', color: '#166534', align: 'center' });

            // Footer Bar
            _fillCard(ctx, 26, 376, W - 52, 62, 12, '#ffffff', '#cbd5e1', 1.2);
            _drawText(ctx, 'Bagian Bawah Layar (Footer Aplikasi)', 44, 407, { size: 11, weight: '600', color: '#64748b' });
            _drawPillBtn(ctx, 520, 391, 134, 30, '✨ Jelaskan Halaman Ini', { fill: '#f1f5f9', stroke: '#cbd5e1', textColor: '#0f172a', size: 10.5, radius: 15 });
            _drawPillBtn(ctx, 662, 391, 124, 30, '📖 Buku Panduan', { fill: '#ecfdf5', stroke: '#a7f3d0', textColor: '#047857', size: 10.5, radius: 15 });
            _fillCard(ctx, 796, 391, 102, 30, 15, '#f1f5f9', '#cbd5e1');
            _drawText(ctx, `● ${ver}`, 847, 406, { size: 10.5, weight: '700', color: '#475569', align: 'center' });

            // Callouts
            _drawCalloutBadge(ctx, 1, 96, 56, { bg: '#059669', pointerTo: [96, 86] });
            _drawCalloutBadge(ctx, 2, 385, 56, { bg: '#2563eb', pointerTo: [385, 86] });
            _drawCalloutBadge(ctx, 3, 648, 56, { bg: '#7c3aed', pointerTo: [648, 84] });
            _drawCalloutBadge(ctx, 4, 686, 150, { bg: '#0f172a', pointerTo: [686, 118] });
            _drawCalloutBadge(ctx, 5, 756, 150, { bg: '#0284c7', pointerTo: [756, 118] });
            _drawCalloutBadge(ctx, 6, 858, 150, { bg: '#e11d48', pointerTo: [858, 118] });
            _drawCalloutBadge(ctx, 7, 724, 362, { bg: '#d97706', pointerTo: [724, 391] });
          }, meta),
          callouts: [
            { num: 1, label: 'Logo FinTrack', detail: 'Klik kapan saja untuk kembali langsung ke tampilan Dashboard utama.' },
            { num: 2, label: 'Navigasi 6 Menu Utama', detail: 'Berpindah cepat antara Dashboard, Transaksi, Analisis Cerdas, Anggaran, Tren, dan Pengaturan.' },
            { num: 3, label: 'Tombol Privasi Global (Mata)', detail: 'Menyamarkan atau menampilkan kembali seluruh nominal uang di seluruh layar dalam 1 klik.' },
            { num: 4, label: 'Tombol Tema Gelap / Terang', detail: 'Mengganti tampilan antara Mode Terang (Light) dan Mode Gelap (Dark).' },
            { num: 5, label: 'Lencana Status Cloud Sync', detail: 'Menampilkan kondisi sinkronisasi Google Drive (Tersinkron, Menunggu, Perlu Refresh, Offline). Token kedaluwarsa otomatis diperbarui pada klik pertama saat kembali ke aplikasi.' },
            { num: 6, label: 'Tombol + Catat Transaksi (Support Long-Press)', detail: 'Klik biasa membuka form standar; tekan tahan (Long-Press ~450ms) mengaktifkan Mode Cepat Auto-Advance.' },
            { num: 7, label: 'Akses Panduan & Versi di Footer', detail: 'Buka Buku Panduan (Lengkap/Ringkas), jalankan tur "Jelaskan Halaman Ini", atau cek versi terpasang.' }
          ]
        }
      ];
      if (!isCompact) {
        plates.push({
          id: 'plate-mobile-applock',
          title: 'Navigasi Bawah Mobile (HP) & Layar Kunci PIN (AppLock)',
          caption: 'Tata letak navigasi jempol di layar HP beserta proteksi PIN otomatis dan pemulihan Google.',
          imageUrl: _renderVisualPlateCanvas('plate-mobile-applock', (ctx, W, H) => {
            _drawWindowFrame(ctx, W, H, 'Tampilan Mobile PWA & Layar Kunci PIN AppLock', '#0f172a');
            // Left: Phone Frame
            _fillCard(ctx, 56, 62, 340, 386, 24, '#ffffff', '#94a3b8', 2);
            _fillCard(ctx, 72, 82, 308, 42, 10, '#f8fafc', '#e2e8f0');
            _drawText(ctx, 'FinTrack Mobile', 92, 103, { size: 12, weight: '800', color: '#0f172a' });
            _fillCard(ctx, 336, 90, 32, 26, 7, '#ffffff', '#cbd5e1');
            _drawText(ctx, '☰', 352, 103, { size: 12, weight: '700', align: 'center', color: '#334155' });
            // Swipe cards preview
            _fillCard(ctx, 76, 138, 300, 58, 10, '#ecfdf5', '#a7f3d0');
            _drawText(ctx, 'Total Kekayaan Bersih · Rp xxx.xxx', 92, 167, { size: 11, weight: '700', color: '#065f46' });
            _fillCard(ctx, 76, 208, 300, 152, 10, '#f8fafc', '#e2e8f0');
            _drawText(ctx, 'Konten Menu & Geser Layar (Swipe Kiri/Kanan)', 226, 284, { size: 11, weight: '600', color: '#64748b', align: 'center' });
            // Bottom Nav + Center FAB
            _fillCard(ctx, 64, 382, 324, 54, 14, '#ffffff', '#cbd5e1', 1.2);
            _drawText(ctx, 'Home    Mutasi           Analisis   Lainnya', 226, 416, { size: 10, weight: '700', color: '#475569', align: 'center' });
            ctx.beginPath();
            ctx.arc(226, 384, 24, 0, Math.PI * 2);
            ctx.fillStyle = '#059669';
            ctx.fill();
            _drawText(ctx, '+', 226, 384, { size: 22, weight: '800', color: '#ffffff', align: 'center' });

            // Right: AppLock PIN Card
            _fillCard(ctx, 456, 62, 430, 386, 18, '#0f172a', '#334155', 1.6);
            _drawText(ctx, '🔒 FinTrack Terkunci', 671, 108, { size: 16, weight: '800', color: '#ffffff', align: 'center' });
            _drawText(ctx, 'Masukkan PIN 4–6 digit untuk melanjutkan', 671, 132, { size: 11, weight: '500', color: '#94a3b8', align: 'center' });
            // PIN dots
            for (let i = 0; i < 6; i++) {
              ctx.beginPath();
              ctx.arc(596 + i * 30, 166, 7, 0, Math.PI * 2);
              ctx.fillStyle = i < 4 ? '#10b981' : '#334155';
              ctx.fill();
            }
            // Keypad grid
            const keys = ['1','2','3','4','5','6','7','8','9','⌫','0','OK'];
            keys.forEach((k, idx) => {
              const r = Math.floor(idx / 3);
              const c = idx % 3;
              _fillCard(ctx, 546 + c * 86, 194 + r * 44, 74, 36, 9, k === 'OK' ? '#059669' : '#1e293b', '#334155');
              _drawText(ctx, k, 583 + c * 86, 212 + r * 44, { size: 13, weight: '700', color: '#ffffff', align: 'center' });
            });
            _drawPillBtn(ctx, 558, 382, 226, 32, 'Lupa PIN? Pulihkan via Akun Google', { fill: '#1e293b', stroke: '#475569', textColor: '#93c5fd', size: 10.5 });

            _drawCalloutBadge(ctx, 1, 352, 68, { bg: '#0284c7', pointerTo: [352, 90] });
            _drawCalloutBadge(ctx, 2, 226, 342, { bg: '#e11d48', pointerTo: [226, 368] });
            _drawCalloutBadge(ctx, 3, 128, 424, { bg: '#059669', pointerTo: [128, 412] });
            _drawCalloutBadge(ctx, 4, 780, 166, { bg: '#d97706', pointerTo: [748, 166] });
            _drawCalloutBadge(ctx, 5, 818, 398, { bg: '#7c3aed', pointerTo: [784, 398] });
          }, meta),
          callouts: [
            { num: 1, label: 'Menu Hamburger (Mobile)', detail: 'Membuka daftar lengkap semua tab menu pada layar ponsel.' },
            { num: 2, label: 'Tombol FAB "+" Tengah', detail: 'Ketuk untuk Catat Transaksi baru; tekan tahan (Long-Press) untuk mengaktifkan Auto-Advance.' },
            { num: 3, label: 'Bar Navigasi Bawah & Swipe', detail: 'Pindah menu cepat dengan sentuhan jari atau geser layar kiri/kanan.' },
            { num: 4, label: 'Papan PIN Keamanan (AppLock)', detail: 'Mengunci aplikasi otomatis setelah jeda idle yang dipilih di Pengaturan.' },
            { num: 5, label: 'Reset PIN Aman via Google', detail: 'Jika lupa PIN, verifikasi akun Google Drive tertaut untuk mereset kunci layar tanpa kehilangan data.' }
          ]
        });
      }
      return plates;
    },

    dashboard: () => {
      const plates = [
        {
          id: 'plate-dashboard-main',
          title: 'Layar Utama Dashboard & Widget Ringkasan Bulanan',
          caption: 'Kontrol periode bulan, kustomisasi kartu, 4 metrik utama, laju belanja harian, saldo rekening & grafik tahunan.',
          imageUrl: _renderVisualPlateCanvas('plate-dashboard-main', (ctx, W, H) => {
            _drawWindowFrame(ctx, W, H, `Dashboard Keuangan · Siklus: ${s.cycleLabel || 'Standar'}`, '#059669');
            // Toolbar Month Selector & Layout
            _fillCard(ctx, 26, 56, W - 52, 54, 12, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Ringkasan Keuangan Bulanan', 42, 76, { size: 13.5, weight: '800', color: '#0f172a' });
            _drawText(ctx, `Siklus: ${s.cycleLabel || '1 – Akhir Bulan'}`, 42, 95, { size: 10, weight: '600', color: '#059669' });
            _drawPillBtn(ctx, 535, 68, 28, 30, '‹', { fill: '#f8fafc', stroke: '#cbd5e1', textColor: '#334155', size: 14 });
            _fillCard(ctx, 568, 68, 108, 30, 8, '#ffffff', '#cbd5e1');
            _drawText(ctx, '2026-12  📅', 622, 83, { size: 11, weight: '700', color: '#0f172a', align: 'center' });
            _drawPillBtn(ctx, 681, 68, 28, 30, '›', { fill: '#f8fafc', stroke: '#cbd5e1', textColor: '#334155', size: 14 });
            _drawPillBtn(ctx, 715, 68, 76, 30, 'Bulan Ini', { fill: '#ecfdf5', stroke: '#a7f3d0', textColor: '#047857', size: 10.5 });
            _drawPillBtn(ctx, 797, 68, 104, 30, '⊞ Tata Letak', { fill: '#f1f5f9', stroke: '#cbd5e1', textColor: '#334155', size: 10.5 });

            // 4 KPI Cards
            const kpis = [
              { title: 'Total Pemasukan', val: '+Rp 12.500.000', bg: '#ecfdf5', bd: '#a7f3d0', col: '#047857' },
              { title: 'Total Pengeluaran', val: '-Rp 6.200.000', bg: '#fff1f2', bd: '#fecdd3', col: '#be123c' },
              { title: 'Arus Kas Bersih', val: '+Rp 6.300.000', bg: '#eff6ff', bd: '#bfdbfe', col: '#1d4ed8' },
              { title: 'Kekayaan Bersih', val: 'Rp 84.900.000', bg: '#ffffff', bd: '#cbd5e1', col: '#0f172a' }
            ];
            kpis.forEach((k, i) => {
              const kx = 26 + i * 224;
              _fillCard(ctx, kx, 122, 214, 70, 12, k.bg, k.bd);
              _drawText(ctx, k.title, kx + 14, 142, { size: 10.5, weight: '600', color: '#475569' });
              _drawText(ctx, '👁', kx + 194, 142, { size: 11, align: 'right', color: '#64748b' });
              _drawText(ctx, k.val, kx + 14, 170, { size: 14, weight: '800', color: k.col });
            });

            // Daily spend banner + Accounts + Yearly chart
            _fillCard(ctx, 26, 204, 434, 96, 12, '#047857', null);
            _drawText(ctx, 'Laju Belanja Harian & Proyeksi Bulan Ini', 44, 226, { size: 12, weight: '700', color: '#ffffff' });
            _drawText(ctx, 'Rata-rata Rp 215.000/hari · Estimasi akhir bulan Rp 6.665.000', 44, 250, { size: 10.5, weight: '500', color: '#d1fae5' });
            _fillCard(ctx, 44, 268, 396, 14, 7, 'rgba(255,255,255,0.22)', null);
            _fillCard(ctx, 44, 268, 238, 14, 7, '#a7f3d0', null);

            _fillCard(ctx, 472, 204, 442, 96, 12, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Saldo Sumber Dana & Pengingat Tagihan Terdekat', 488, 224, { size: 11.5, weight: '800', color: '#0f172a' });
            _fillCard(ctx, 488, 240, 198, 46, 8, '#f8fafc', '#e2e8f0');
            _drawText(ctx, 'BCA · Rp 28.400.000', 498, 263, { size: 10.5, weight: '700', color: '#0f172a' });
            _fillCard(ctx, 698, 240, 198, 46, 8, '#fffbeb', '#fde68a');
            _drawText(ctx, 'Listrik PLN · Jatuh Tempo H-2', 708, 263, { size: 10.5, weight: '700', color: '#92400e' });

            // Bottom row: Donut/Budgets & Yearly Bar
            _fillCard(ctx, 26, 312, 434, 134, 12, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Komposisi Pengeluaran, Anggaran & Target Tabungan', 44, 334, { size: 11.5, weight: '800', color: '#0f172a' });
            ctx.beginPath(); ctx.arc(100, 392, 34, 0, Math.PI * 2); ctx.strokeStyle = '#10b981'; ctx.lineWidth = 12; ctx.stroke();
            ctx.beginPath(); ctx.arc(100, 392, 34, 0, 2.2); ctx.strokeStyle = '#f43f5e'; ctx.lineWidth = 12; ctx.stroke();
            _drawText(ctx, 'Makan 42% · Transport 25% · Rumah 18%', 158, 384, { size: 10.5, weight: '600', color: '#475569' });
            _drawText(ctx, 'Progres Target Tabungan & Portofolio Investasi', 158, 408, { size: 10.5, weight: '600', color: '#047857' });

            _fillCard(ctx, 472, 312, 442, 134, 12, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Grafik Arus Kas Tahunan (12 Bulan)', 488, 334, { size: 11.5, weight: '800', color: '#0f172a' });
            for (let b = 0; b < 12; b++) {
              const bx = 492 + b * 33;
              _fillCard(ctx, bx, 358 + (b % 3) * 8, 10, 62 - (b % 3) * 8, 3, '#10b981', null);
              _fillCard(ctx, bx + 12, 376 + (b % 2) * 8, 10, 44 - (b % 2) * 8, 3, '#f43f5e', null);
            }

            _drawCalloutBadge(ctx, 1, 622, 42, { bg: '#0284c7', pointerTo: [622, 68] });
            _drawCalloutBadge(ctx, 2, 848, 42, { bg: '#7c3aed', pointerTo: [848, 68] });
            _drawCalloutBadge(ctx, 3, 210, 124, { bg: '#059669', pointerTo: [210, 148] });
            _drawCalloutBadge(ctx, 4, 240, 206, { bg: '#d97706', pointerTo: [240, 226] });
            _drawCalloutBadge(ctx, 5, 690, 206, { bg: '#e11d48', pointerTo: [690, 228] });
            _drawCalloutBadge(ctx, 6, 700, 314, { bg: '#2563eb', pointerTo: [700, 338] });
          }, meta),
          callouts: [
            { num: 1, label: 'Kontrol Periode & Kalender Cepat', detail: 'Geser bulan (< / >), buka kalender pop-up, atau klik "Bulan Ini" untuk kembali ke siklus laporan aktif.' },
            { num: 2, label: 'Tombol Tata Letak Dashboard', detail: 'Atur urutan naik/turun maupun sembunyikan kartu Dashboard sesuai prioritas Anda.' },
            { num: 3, label: '4 Kartu KPI & Toggle Privasi Lokal', detail: 'Menampilkan Pemasukan, Pengeluaran, Arus Kas, & Kekayaan Bersih beserta ikon mata untuk menyamarkan angka per kartu.' },
            { num: 4, label: 'Widget Laju Belanja Harian', detail: 'Menghitung rata-rata belanja per hari berjalan serta estimasi pengeluaran di akhir periode.' },
            { num: 5, label: 'Kartu Rekening & Pengingat Tagihan', detail: 'Memantau saldo tiap rekening dan tagihan yang mendekati jatuh tempo.' },
            { num: 6, label: 'Ringkasan Anggaran, Target & Grafik 12 Bulan', detail: 'Pantau kategori terbesar, progres target tabungan, nilai aset, dan grafik masuk-keluar setahun penuh.' }
          ]
        }
      ];
      if (!isCompact) {
        plates.push({
          id: 'plate-dashboard-modals',
          title: 'Pop-up Atur Tata Letak Dashboard & Kalender Pemilih Bulan',
          caption: 'Dua pop-up bantu untuk mengustomisasi susunan widget Dashboard serta memilih bulan/tahun dengan cepat.',
          imageUrl: _renderVisualPlateCanvas('plate-dashboard-modals', (ctx, W, H) => {
            _drawWindowFrame(ctx, W, H, 'Pop-up Tata Letak Kartu & Pemilih Kalender Cepat', '#7c3aed');
            // Left Modal: Tata Letak
            _fillCard(ctx, 40, 64, 460, 380, 16, '#ffffff', '#cbd5e1', 1.6);
            _drawText(ctx, 'Atur Tata Letak Dashboard', 64, 94, { size: 14, weight: '800', color: '#0f172a' });
            const cards = ['Ringkasan Arus Kas & KPI', 'Laju Belanja Harian', 'Saldo Rekening & Tagihan', 'Anggaran, Target & Investasi', 'Grafik Tahunan 12 Bulan'];
            cards.forEach((c, idx) => {
              const cy = 120 + idx * 50;
              _fillCard(ctx, 64, cy, 412, 42, 10, '#f8fafc', '#e2e8f0');
              _drawText(ctx, c, 80, cy + 21, { size: 11.5, weight: '700', color: '#1e293b' });
              _drawPillBtn(ctx, 344, cy + 8, 28, 26, '↑', { fill: '#ffffff', stroke: '#cbd5e1', textColor: '#334155', size: 11 });
              _drawPillBtn(ctx, 376, cy + 8, 28, 26, '↓', { fill: '#ffffff', stroke: '#cbd5e1', textColor: '#334155', size: 11 });
              _drawPillBtn(ctx, 410, cy + 8, 56, 26, idx === 4 ? 'Tutup' : 'Tampil', { fill: idx === 4 ? '#f1f5f9' : '#ecfdf5', stroke: '#cbd5e1', textColor: idx === 4 ? '#64748b' : '#047857', size: 10 });
            });
            _drawPillBtn(ctx, 64, 392, 120, 34, 'Reset Default', { fill: '#f1f5f9', stroke: '#cbd5e1', textColor: '#475569', size: 11 });
            _drawPillBtn(ctx, 356, 392, 120, 34, 'Selesai', { fill: '#059669', size: 11.5 });

            // Right Modal: Calendar Picker
            _fillCard(ctx, 540, 86, 356, 336, 16, '#ffffff', '#cbd5e1', 1.6);
            _drawText(ctx, 'Pilih Bulan & Tahun', 564, 116, { size: 14, weight: '800', color: '#0f172a' });
            _fillCard(ctx, 564, 138, 308, 42, 10, '#f8fafc', '#cbd5e1');
            _drawPillBtn(ctx, 574, 145, 32, 28, '‹', { fill: '#ffffff', stroke: '#cbd5e1', textColor: '#334155' });
            _drawText(ctx, '2026', 718, 159, { size: 14, weight: '800', color: '#0f172a', align: 'center' });
            _drawPillBtn(ctx, 830, 145, 32, 28, '›', { fill: '#ffffff', stroke: '#cbd5e1', textColor: '#334155' });
            const mos = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
            mos.forEach((m, i) => {
              const r = Math.floor(i / 4);
              const c = i % 4;
              const active = i === 11;
              _drawPillBtn(ctx, 564 + c * 79, 196 + r * 44, 71, 34, m, {
                fill: active ? '#059669' : '#f8fafc',
                stroke: active ? '#059669' : '#cbd5e1',
                textColor: active ? '#ffffff' : '#334155',
                size: 11
              });
            });
            _drawPillBtn(ctx, 564, 358, 308, 34, 'Pilih Periode Bulan Berjalan', { fill: '#ecfdf5', stroke: '#a7f3d0', textColor: '#047857', size: 11 });

            _drawCalloutBadge(ctx, 1, 360, 96, { bg: '#2563eb', pointerTo: [360, 126] });
            _drawCalloutBadge(ctx, 2, 442, 96, { bg: '#059669', pointerTo: [442, 128] });
            _drawCalloutBadge(ctx, 3, 124, 376, { bg: '#d97706', pointerTo: [124, 392] });
            _drawCalloutBadge(ctx, 4, 718, 118, { bg: '#7c3aed', pointerTo: [718, 146] });
            _drawCalloutBadge(ctx, 5, 796, 338, { bg: '#e11d48', pointerTo: [796, 358] });
          }, meta),
          callouts: [
            { num: 1, label: 'Tombol Urutan Naik / Turun (↑ / ↓)', detail: 'Mengubah posisi tampil kartu Dashboard dari paling atas hingga paling bawah.' },
            { num: 2, label: 'Saklar Tampil / Sembunyikan Kartu', detail: 'Menonaktifkan widget yang jarang dilihat agar Dashboard lebih ringkas.' },
            { num: 3, label: 'Tombol Reset Tata Letak Default', detail: 'Mengembalikan urutan dan visibilitas seluruh kartu Dashboard ke setelan bawaan.' },
            { num: 4, label: 'Pemilih Tahun & Grid 12 Bulan', detail: 'Lompat cepat lintas tahun dan bulan tanpa harus menekan tombol panah berulang kali.' },
            { num: 5, label: 'Tombol Periode Berjalan', detail: 'Langsung memilih bulan laporan aktif mengikuti siklus tanggal gajian Anda.' }
          ]
        });
      }
      return plates;
    },

    transactions: () => {
      const plates = [
        {
          id: 'plate-tx-modal',
          title: 'Pop-up Catat Transaksi (2-Kolom, Long-Press Auto-Advance & Numpad)',
          caption: 'Alur lengkap input transaksi: Template Cepat, Tipe Transaksi, Nominal Auto-Advance, Kategori, Parameter Kustom, Split & Simpan.',
          imageUrl: _renderVisualPlateCanvas('plate-tx-modal', (ctx, W, H) => {
            _drawWindowFrame(ctx, W, H, 'Pop-up Catat Transaksi Baru + Long-Press Auto-Advance', '#2563eb');
            // Main Modal Card
            _fillCard(ctx, 28, 56, 610, 392, 16, '#ffffff', '#cbd5e1', 1.6);
            _drawText(ctx, 'Catat Transaksi Baru', 48, 82, { size: 14, weight: '800', color: '#0f172a' });
            _drawPillBtn(ctx, 444, 68, 174, 28, '⚡ Mode Auto-Advance Aktif', { fill: '#eff6ff', stroke: '#bfdbfe', textColor: '#1d4ed8', size: 10 });

            // Template Chips Bar
            _fillCard(ctx, 46, 104, 574, 34, 9, '#f8fafc', '#e2e8f0');
            _drawPillBtn(ctx, 54, 109, 108, 24, '⚡ Kopi Harian', { fill: '#fffbeb', stroke: '#fde68a', textColor: '#92400e', size: 10 });
            _drawPillBtn(ctx, 168, 109, 114, 24, '⚡ Bensin Motor', { fill: '#fffbeb', stroke: '#fde68a', textColor: '#92400e', size: 10 });
            _drawPillBtn(ctx, 480, 109, 132, 24, 'Saran Diabaikan (2)', { fill: '#f1f5f9', stroke: '#cbd5e1', textColor: '#475569', size: 9.5 });

            // Type Switch
            _drawPillBtn(ctx, 46, 148, 184, 30, 'Pengeluaran', { fill: '#ffe4e6', stroke: '#fda4af', textColor: '#be123c', size: 11 });
            _drawPillBtn(ctx, 238, 148, 184, 30, 'Pemasukan', { fill: '#f8fafc', stroke: '#cbd5e1', textColor: '#475569', size: 11 });
            _drawPillBtn(ctx, 430, 148, 190, 30, 'Transfer (+Admin)', { fill: '#f8fafc', stroke: '#cbd5e1', textColor: '#475569', size: 11 });

            // Left col: Nominal, Rekening, Tanggal
            _fillCard(ctx, 46, 190, 278, 48, 10, '#ffffff', '#2563eb', 1.8);
            _drawText(ctx, 'Nominal (Rp) — Enter/Selesai lanjut →', 58, 204, { size: 9.5, weight: '700', color: '#2563eb' });
            _drawText(ctx, 'Rp 45.000', 58, 224, { size: 14, weight: '800', color: '#0f172a' });

            _fillCard(ctx, 46, 248, 278, 38, 9, '#f8fafc', '#cbd5e1');
            _drawText(ctx, 'Rekening: BCA Utama ▾', 58, 267, { size: 11, weight: '700', color: '#334155' });
            _fillCard(ctx, 46, 294, 278, 38, 9, '#f8fafc', '#cbd5e1');
            _drawText(ctx, 'Tanggal: 2026-12-05   [Tag: #harian]', 58, 313, { size: 10.5, weight: '600', color: '#475569' });

            // Right col: Kategori, Subkategori, Parameter & Note
            _fillCard(ctx, 338, 190, 282, 38, 9, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Kategori: Transportasi ▾   [+ Cepat]', 350, 209, { size: 10.5, weight: '700', color: '#0f172a' });
            _fillCard(ctx, 338, 236, 282, 38, 9, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Subkategori: BBM Motor ▾', 350, 255, { size: 10.5, weight: '700', color: '#0f172a' });
            _fillCard(ctx, 338, 282, 282, 46, 9, '#eef2ff', '#c7d2fe');
            _drawText(ctx, 'Parameter Kustom: Volume = [ 3.2 ] Liter', 350, 305, { size: 10.5, weight: '700', color: '#3730a3' });

            // Split + Note + Save
            _fillCard(ctx, 46, 342, 160, 34, 8, '#f8fafc', '#cbd5e1');
            _drawText(ctx, '☑ Split Transaksi', 58, 359, { size: 10.5, weight: '700', color: '#334155' });
            _fillCard(ctx, 214, 342, 406, 34, 8, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Keterangan (Enter langsung simpan · Shift+Enter baris baru)', 226, 359, { size: 10, weight: '600', color: '#64748b' });
            _drawPillBtn(ctx, 456, 392, 164, 36, 'Simpan Transaksi', { fill: '#059669', size: 11.5 });

            // Right side: Mobile Numpad Preview
            _fillCard(ctx, 656, 128, 258, 320, 16, '#0f172a', '#334155', 1.6);
            _drawText(ctx, 'Numpad In-App (HP)', 785, 152, { size: 12, weight: '800', color: '#ffffff', align: 'center' });
            _fillCard(ctx, 674, 170, 222, 36, 8, '#1e293b', '#334155');
            _drawText(ctx, 'Rp 45.000', 884, 188, { size: 14, weight: '800', color: '#10b981', align: 'right' });
            const np = ['7','8','9','4','5','6','1','2','3','000','0','⌫'];
            np.forEach((k, i) => {
              const r = Math.floor(i / 3); const c = i % 3;
              _fillCard(ctx, 674 + c * 76, 218 + r * 42, 70, 34, 8, '#1e293b', '#334155');
              _drawText(ctx, k, 709 + c * 76, 235 + r * 42, { size: 12, weight: '700', color: '#f8fafc', align: 'center' });
            });
            _drawPillBtn(ctx, 674, 392, 222, 36, '✓ Selesai (Lanjut Kategori)', { fill: '#059669', size: 11 });

            _drawCalloutBadge(ctx, 1, 114, 52, { bg: '#d97706', pointerTo: [114, 108] });
            _drawCalloutBadge(ctx, 2, 330, 52, { bg: '#e11d48', pointerTo: [330, 148] });
            _drawCalloutBadge(ctx, 3, 184, 188, { bg: '#2563eb', pointerTo: [184, 206] });
            _drawCalloutBadge(ctx, 4, 480, 188, { bg: '#059669', pointerTo: [480, 206] });
            _drawCalloutBadge(ctx, 5, 578, 314, { bg: '#7c3aed', pointerTo: [550, 305] });
            _drawCalloutBadge(ctx, 6, 126, 398, { bg: '#0f172a', pointerTo: [126, 376] });
            _drawCalloutBadge(ctx, 7, 785, 444, { bg: '#0284c7', pointerTo: [785, 428] });
          }, meta),
          callouts: [
            { num: 1, label: 'Template Cepat & Saran Diabaikan', detail: 'Klik chip template untuk mengisi form instan. Saran rutin yang pernah ditolak tersimpan di tombol "Saran Diabaikan" untuk diaktifkan kapan saja.' },
            { num: 2, label: 'Tipe Transaksi (Keluar / Masuk / Transfer)', detail: 'Pilih Pengeluaran, Pemasukan, atau Transfer antar rekening (mendukung nominal Biaya Admin Transfer).' },
            { num: 3, label: 'Kolom Nominal (Pemicu Auto-Advance)', detail: 'Saat Mode Long-Press aktif, menekan Enter (PC) atau "Selesai" di Numpad (HP) langsung memindahkan fokus ke Kategori → Subkategori → Keterangan.' },
            { num: 4, label: 'Kategori, Subkategori & "+ Cepat"', detail: 'Dropdown pencarian instan lengkap dengan tombol tambah kategori/subkategori baru langsung dari dalam form.' },
            { num: 5, label: 'Panel Parameter Kustom Otomatis', detail: 'Muncul otomatis jika subkategori punya parameter unit (mis. Liter, kWh) agar tercatat seragam untuk analisa tren.' },
            { num: 6, label: 'Split Transaksi, Tag & Keterangan Enter-Save', detail: 'Centang Split untuk memecah 1 pembayaran ke banyak kategori; tekan Enter di kolom Keterangan untuk langsung menyimpan.' },
            { num: 7, label: 'Numpad In-App & Tombol Selesai (Mobile)', detail: 'Numpad khusus nominal uang di HP agar input lebih cepat dan akurat.' }
          ]
        }
      ];
      if (!isCompact) {
        plates.push({
          id: 'plate-tx-list',
          title: 'Halaman Daftar Transaksi, Filter Multi-Kriteria, Aksi Massal & Tempat Sampah',
          caption: 'Kelola seluruh riwayat mutasi, edit/hapus massal, geser kartu di HP, ekspor, impor, & pemulihan Tempat Sampah.',
          imageUrl: _renderVisualPlateCanvas('plate-tx-list', (ctx, W, H) => {
            _drawWindowFrame(ctx, W, H, 'Menu Transaksi — Filter, Aksi Massal, Impor/Ekspor & Tempat Sampah', '#059669');
            // Toolbar action row
            _fillCard(ctx, 26, 58, W - 52, 48, 12, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Riwayat Transaksi', 44, 82, { size: 13.5, weight: '800', color: '#0f172a' });
            _drawPillBtn(ctx, 412, 68, 108, 28, '☑ Edit Massal', { fill: '#f1f5f9', stroke: '#cbd5e1', textColor: '#334155', size: 10 });
            _drawPillBtn(ctx, 526, 68, 92, 28, '📥 Impor', { fill: '#eff6ff', stroke: '#bfdbfe', textColor: '#1d4ed8', size: 10 });
            _drawPillBtn(ctx, 624, 68, 96, 28, '📄 Ekspor PDF', { fill: '#fff1f2', stroke: '#fecdd3', textColor: '#be123c', size: 10 });
            _drawPillBtn(ctx, 726, 68, 100, 28, '📊 Excel', { fill: '#ecfdf5', stroke: '#a7f3d0', textColor: '#047857', size: 10 });
            _drawPillBtn(ctx, 832, 68, 70, 28, '🗑 30h', { fill: '#fffbeb', stroke: '#fde68a', textColor: '#92400e', size: 10 });

            // Multi-filter bar
            _fillCard(ctx, 26, 118, W - 52, 50, 12, '#ffffff', '#cbd5e1');
            ['Bulan: 2026-12', 'Semua Rekening ▾', 'Semua Kategori ▾', 'Cari Catatan / #Tag...'].forEach((f, i) => {
              _fillCard(ctx, 40 + i * 218, 129, 208, 28, 8, '#f8fafc', '#cbd5e1');
              _drawText(ctx, f, 50 + i * 218, 143, { size: 10.5, weight: '600', color: '#475569' });
            });

            // Transaction Table + Swipe preview
            _fillCard(ctx, 26, 180, 620, 256, 12, '#ffffff', '#cbd5e1');
            _fillCard(ctx, 26, 180, 620, 32, 10, '#f8fafc', '#e2e8f0');
            _drawText(ctx, '☑   Tanggal     Kategori & Catatan                  Rekening        Nominal', 44, 196, { size: 10, weight: '800', color: '#64748b' });
            const rows = [
              ['☑  05 Des   Makan · Nasi Padang + Es Teh     BCA      -Rp 38.000', '#be123c'],
              ['☑  04 Des   Gaji · Gaji Bulanan Kantor         BCA   +Rp 12.500.000', '#047857'],
              ['☐  03 Des   Transfer · BCA → GoPay (+2.500)    GoPay    Rp 500.000', '#1d4ed8'],
              ['☐  02 Des   Split · Belanja Minimarket (3)     Mandiri  -Rp 142.000', '#be123c']
            ];
            rows.forEach(([txt, col], idx) => {
              const ry = 228 + idx * 46;
              _fillCard(ctx, 36, ry - 14, 600, 38, 8, idx < 2 ? '#ecfdf5' : '#ffffff', '#e2e8f0');
              _drawText(ctx, txt, 48, ry + 5, { size: 10.5, weight: '700', color: col });
            });

            // Right: Mobile Swipe card & Bulk bar
            _fillCard(ctx, 662, 180, 252, 120, 12, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Aksi Swipe Kartu (Layar HP)', 678, 202, { size: 11, weight: '800', color: '#0f172a' });
            _fillCard(ctx, 678, 218, 148, 56, 9, '#f8fafc', '#cbd5e1');
            _drawText(ctx, '← Geser Kiri', 752, 246, { size: 10.5, weight: '700', color: '#475569', align: 'center' });
            _drawPillBtn(ctx, 830, 218, 36, 56, 'Edit', { fill: '#2563eb', size: 9.5, radius: 6 });
            _drawPillBtn(ctx, 868, 218, 36, 56, 'Hapus', { fill: '#e11d48', size: 9, radius: 6 });

            _fillCard(ctx, 662, 314, 252, 122, 12, '#0f172a', '#334155');
            _drawText(ctx, 'Bar Aksi Massal (2 Dipilih)', 788, 340, { size: 11, weight: '800', color: '#ffffff', align: 'center' });
            _drawPillBtn(ctx, 678, 358, 106, 28, 'Ubah Rekening', { fill: '#1e293b', stroke: '#475569', size: 9.5 });
            _drawPillBtn(ctx, 792, 358, 106, 28, 'Ubah Kategori', { fill: '#1e293b', stroke: '#475569', size: 9.5 });
            _drawPillBtn(ctx, 678, 394, 220, 28, 'Hapus Massal ke Tempat Sampah', { fill: '#e11d48', size: 9.5 });

            _drawCalloutBadge(ctx, 1, 280, 102, { bg: '#2563eb', pointerTo: [280, 128] });
            _drawCalloutBadge(ctx, 2, 466, 52, { bg: '#0f172a', pointerTo: [466, 68] });
            _drawCalloutBadge(ctx, 3, 672, 52, { bg: '#059669', pointerTo: [672, 68] });
            _drawCalloutBadge(ctx, 4, 868, 52, { bg: '#d97706', pointerTo: [868, 68] });
            _drawCalloutBadge(ctx, 5, 868, 174, { bg: '#e11d48', pointerTo: [868, 216] });
          }, meta),
          callouts: [
            { num: 1, label: 'Filter Multi-Kriteria (Bulan, Rekening, Kategori, Kata/Tag)', detail: 'Menyaring daftar mutasi secara instan termasuk filter rentang nominal min–maks.' },
            { num: 2, label: 'Mode Edit Massal & Bar Aksi Bawah', detail: 'Centang beberapa transaksi untuk memindahkan rekening, mengganti kategori, atau menghapus sekaligus.' },
            { num: 3, label: 'Impor Bank & Ekspor PDF/Excel', detail: 'Buka jendela impor mutasi CSV/Excel atau cetak laporan transaksi standar/per-rekening.' },
            { num: 4, label: 'Tempat Sampah (Retensi 30 Hari)', detail: 'Transaksi terhapus aman disimpan 30 hari untuk dipulihkan kembali atau dihapus permanen.' },
            { num: 5, label: 'Swipe Kiri Kartu Transaksi (HP)', detail: 'Geser kartu transaksi ke kiri pada layar HP untuk memunculkan tombol Edit dan Hapus cepat.' }
          ]
        });
      }
      return plates;
    },

    'accounts-defaults': () => {
      const plates = [
        {
          id: 'plate-accounts-defaults',
          title: 'Pengaturan Rekening, Preferensi Default Form & Rekonsiliasi Saldo',
          caption: 'Kelola sumber dana, atur default Pengeluaran/Pemasukan/Transfer, dan cocokkan saldo bank via Rekonsiliasi.',
          imageUrl: _renderVisualPlateCanvas('plate-accounts-defaults', (ctx, W, H) => {
            _drawWindowFrame(ctx, W, H, 'Pengaturan Rekening, Preferensi Default & Rekonsiliasi', '#0d9488');
            // Left: Rekening Cards
            _fillCard(ctx, 26, 60, 434, 384, 14, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Rekening & Sumber Dana', 44, 86, { size: 13.5, weight: '800', color: '#0f172a' });
            _drawPillBtn(ctx, 326, 72, 118, 28, '+ Tambah Akun', { fill: '#059669', size: 10.5 });

            const accs = [
              ['BCA Utama (Bank)', 'Rp 28.400.000', true],
              ['GoPay (E-Wallet)', 'Rp 1.250.000', true],
              ['Tabungan Deposito', 'Rp 50.000.000 · Tersembunyi', false]
            ];
            accs.forEach(([nm, bal, vis], idx) => {
              const ay = 114 + idx * 72;
              _fillCard(ctx, 42, ay, 402, 62, 10, '#f8fafc', '#cbd5e1');
              _drawText(ctx, nm, 54, ay + 20, { size: 11.5, weight: '800', color: '#0f172a' });
              _drawText(ctx, bal, 54, ay + 42, { size: 11, weight: '700', color: vis ? '#047857' : '#64748b' });
              _drawPillBtn(ctx, 268, ay + 16, 86, 28, '⚖ Rekonsiliasi', { fill: '#ecfdf5', stroke: '#a7f3d0', textColor: '#047857', size: 9.5 });
              _drawPillBtn(ctx, 360, ay + 16, 36, 28, '👁', { fill: '#ffffff', stroke: '#cbd5e1', textColor: '#475569', size: 10 });
              _drawPillBtn(ctx, 400, ay + 16, 36, 28, '✎', { fill: '#ffffff', stroke: '#cbd5e1', textColor: '#475569', size: 10 });
            });
            _fillCard(ctx, 42, 336, 402, 92, 10, '#f0fdfa', '#99f6e4');
            _drawText(ctx, 'Pop-up Rekonsiliasi Saldo & Riwayat Penyesuaian', 54, 358, { size: 11, weight: '800', color: '#115e59' });
            _drawText(ctx, 'Saldo Aplikasi: Rp 28.400.000  |  Saldo Bank Asli: [ 28.450.000 ]', 54, 382, { size: 10.5, weight: '600', color: '#134e4a' });
            _drawText(ctx, 'Selisih +Rp 50.000 → Otomatis buat transaksi penyesuaian & Log.', 54, 404, { size: 10, weight: '600', color: '#0f766e' });

            // Right: Preferensi Default Form Transaksi
            _fillCard(ctx, 474, 60, 440, 384, 14, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Preferensi Default Form Transaksi Baru', 492, 86, { size: 13.5, weight: '800', color: '#0f172a' });
            const blocks = [
              { title: 'Default Pengeluaran', line1: 'Sumber Dana: BCA Utama ▾', line2: 'Kategori: Makan & Minuman ▾', bg: '#fff1f2', bd: '#fecdd3', col: '#9f1239' },
              { title: 'Default Pemasukan', line1: 'Tujuan Dana: BCA Utama ▾', line2: 'Kategori: Gaji & Bonus ▾', bg: '#ecfdf5', bd: '#a7f3d0', col: '#065f46' },
              { title: 'Default Transfer Antar Rekening', line1: 'Rekening Asal: BCA Utama ▾', line2: 'Rekening Tujuan: GoPay ▾', bg: '#eff6ff', bd: '#bfdbfe', col: '#1e40af' }
            ];
            blocks.forEach((b, i) => {
              const by = 114 + i * 104;
              _fillCard(ctx, 492, by, 404, 92, 10, b.bg, b.bd);
              _drawText(ctx, b.title, 506, by + 20, { size: 11.5, weight: '800', color: b.col });
              _fillCard(ctx, 506, by + 36, 184, 42, 8, '#ffffff', b.bd);
              _drawText(ctx, b.line1, 514, by + 57, { size: 10, weight: '700', color: '#334155' });
              _fillCard(ctx, 698, by + 36, 184, 42, 8, '#ffffff', b.bd);
              _drawText(ctx, b.line2, 706, by + 57, { size: 10, weight: '700', color: '#334155' });
            });

            _drawCalloutBadge(ctx, 1, 385, 52, { bg: '#059669', pointerTo: [385, 72] });
            _drawCalloutBadge(ctx, 2, 311, 110, { bg: '#0d9488', pointerTo: [311, 130] });
            _drawCalloutBadge(ctx, 3, 418, 174, { bg: '#64748b', pointerTo: [418, 146] });
            _drawCalloutBadge(ctx, 4, 240, 326, { bg: '#2563eb', pointerTo: [240, 344] });
            _drawCalloutBadge(ctx, 5, 860, 120, { bg: '#e11d48', pointerTo: [860, 150] });
            _drawCalloutBadge(ctx, 6, 860, 328, { bg: '#4f46e5', pointerTo: [860, 358] });
          }, meta),
          callouts: [
            { num: 1, label: 'Tambah Rekening & Saldo Awal', detail: 'Daftarkan bank, e-wallet, dompet tunai, atau tabungan beserta saldo awal.' },
            { num: 2, label: 'Tombol Rekonsiliasi Saldo', detail: 'Cocokkan saldo di aplikasi dengan mutasi asli bank untuk membuat penyesuaian selisih otomatis.' },
            { num: 3, label: 'Privasi Total Saldo & Edit/Nonaktifkan', detail: 'Sembunyikan rekening tertentu dari total kas harian atau nonaktifkan rekening lama tanpa menghapus histori.' },
            { num: 4, label: 'Log Penyesuaian Rekonsiliasi', detail: 'Setiap rekonsiliasi tercatat rapi di riwayat audit saldo.' },
            { num: 5, label: 'Default Pengeluaran & Pemasukan', detail: 'Isi otomatis sumber dana dan kategori favorit setiap kali membuka form Catat Transaksi baru.' },
            { num: 6, label: 'Default Transfer Asal & Tujuan', detail: 'Menetapkan pasangan rekening asal dan tujuan standar saat memilih tipe Transfer.' }
          ]
        }
      ];
      return plates;
    },

    'categories-params': () => {
      return [
        {
          id: 'plate-categories-params',
          title: 'Kategori, Klasifikasi Biaya (3 Pilar) & Parameter Kustom Catatan',
          caption: 'Struktur kategori pengeluaran/pemasukan, label Tetap/Berkala/Dinamis, dan pengaitan Parameter Kustom ke subkategori.',
          imageUrl: _renderVisualPlateCanvas('plate-categories-params', (ctx, W, H) => {
            _drawWindowFrame(ctx, W, H, 'Pengaturan Kategori, Klasifikasi Biaya & Parameter Kustom', '#4f46e5');
            // Left: Categories
            _fillCard(ctx, 26, 60, 456, 384, 14, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Kategori & Subkategori', 44, 86, { size: 13.5, weight: '800', color: '#0f172a' });
            _drawPillBtn(ctx, 280, 72, 92, 28, 'Ekspor .xlsx', { fill: '#ecfdf5', stroke: '#a7f3d0', textColor: '#047857', size: 10 });
            _drawPillBtn(ctx, 378, 72, 88, 28, 'Impor .xlsx', { fill: '#eff6ff', stroke: '#bfdbfe', textColor: '#1d4ed8', size: 10 });

            const cats = [
              ['Cicilan & Kontrakan', 'Tetap (Fixed)', 'Sub: KPR, Kos, Listrik', '#ffe4e6', '#be123c'],
              ['Langganan & Servis', 'Berkala (Periodic)', 'Sub: Internet, Pajak Motor', '#fef3c7', '#92400e'],
              ['Makan & Hiburan', 'Dinamis (Dynamic)', 'Sub: Makan Siang, Kopi, Nonton', '#e0e7ff', '#3730a3'],
              ['Gaji & Freelance', 'Pemasukan', 'Sub: Gaji Pokok, Bonus', '#dcfce7', '#166534']
            ];
            cats.forEach(([nm, cls, sub, bg, col], idx) => {
              const cy = 114 + idx * 78;
              _fillCard(ctx, 44, cy, 420, 68, 10, '#f8fafc', '#cbd5e1');
              _drawText(ctx, nm, 58, cy + 20, { size: 11.5, weight: '800', color: '#0f172a' });
              _drawPillBtn(ctx, 270, cy + 10, 120, 22, cls, { fill: bg, textColor: col, size: 9.5, radius: 11 });
              _drawPillBtn(ctx, 396, cy + 10, 56, 22, '+ Sub', { fill: '#ffffff', stroke: '#cbd5e1', textColor: '#334155', size: 9.5 });
              _drawText(ctx, sub, 58, cy + 46, { size: 10.5, weight: '600', color: '#64748b' });
            });

            // Right: Custom Parameters
            _fillCard(ctx, 496, 60, 418, 384, 14, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Parameter Kustom Panduan Catatan', 514, 86, { size: 13.5, weight: '800', color: '#0f172a' });
            _fillCard(ctx, 514, 114, 382, 140, 10, '#eef2ff', '#c7d2fe');
            _drawText(ctx, 'Buat Parameter Baru', 528, 134, { size: 11.5, weight: '800', color: '#3730a3' });
            _fillCard(ctx, 528, 150, 174, 32, 8, '#ffffff', '#c7d2fe');
            _drawText(ctx, 'Nama: Volume BBM', 538, 166, { size: 10, weight: '700', color: '#334155' });
            _fillCard(ctx, 710, 150, 172, 32, 8, '#ffffff', '#c7d2fe');
            _drawText(ctx, 'Tipe: Angka · Unit: Liter', 720, 166, { size: 10, weight: '700', color: '#334155' });
            _fillCard(ctx, 528, 190, 240, 32, 8, '#ffffff', '#c7d2fe');
            _drawText(ctx, 'Subkategori Terkait: BBM Motor ▾', 538, 206, { size: 10, weight: '700', color: '#334155' });
            _drawPillBtn(ctx, 774, 190, 108, 32, '+ Simpan Param', { fill: '#4f46e5', size: 10 });

            _fillCard(ctx, 514, 270, 382, 154, 10, '#f8fafc', '#cbd5e1');
            _drawText(ctx, 'Output Otomatis di Catatan Transaksi & Menu Tren:', 528, 294, { size: 11, weight: '800', color: '#0f172a' });
            _drawText(ctx, '• Volume BBM: 3.2 Liter  →  Otomatis hitung Rp/Liter!', 528, 322, { size: 11, weight: '700', color: '#059669' });
            _drawText(ctx, '• Token Listrik: 140 kWh  →  Pantau efisiensi biaya per kWh', 528, 350, { size: 10.5, weight: '600', color: '#475569' });
            _drawText(ctx, '• Jarak Tempuh: 120 Km   →  Terbaca di Grafik Parameter Kustom', 528, 376, { size: 10.5, weight: '600', color: '#475569' });

            _drawCalloutBadge(ctx, 1, 376, 52, { bg: '#059669', pointerTo: [376, 72] });
            _drawCalloutBadge(ctx, 2, 330, 104, { bg: '#e11d48', pointerTo: [330, 124] });
            _drawCalloutBadge(ctx, 3, 424, 174, { bg: '#2563eb', pointerTo: [424, 146] });
            _drawCalloutBadge(ctx, 4, 800, 134, { bg: '#4f46e5', pointerTo: [800, 150] });
            _drawCalloutBadge(ctx, 5, 705, 314, { bg: '#d97706', pointerTo: [660, 322] });
          }, meta),
          callouts: [
            { num: 1, label: 'Ekspor & Impor Kategori Excel', detail: 'Cadangkan struktur kategori/subkategori ke Excel atau impor template kategori secara anti-duplikat.' },
            { num: 2, label: 'Label Klasifikasi Biaya (Tetap / Berkala / Dinamis)', detail: 'Menentukan beban wajib bulanan untuk menghitung ketahanan Dana Darurat.' },
            { num: 3, label: 'Tombol + Subkategori', detail: 'Menambah rincian subkategori di bawah kategori induk atau langsung dari form transaksi.' },
            { num: 4, label: 'Definisi Parameter Kustom & Unit', detail: 'Tentukan nama, jenis (angka/teks), satuan ukur, serta subkategori yang memicunya.' },
            { num: 5, label: 'Catatan Terstruktur & Biaya per Satuan', detail: 'Menyisipkan format terstruktur otomatis yang terbaca langsung oleh grafik Analisa Parameter Kustom.' }
          ]
        }
      ];
    },

    'smart-analysis': () => {
      const plates = [
        {
          id: 'plate-analysis-main',
          title: 'Layar Analisis Cerdas, Indikator Kesehatan Finansial & Drill-Down',
          caption: 'Beralih cakupan Bulanan/Tahunan, pantau Rasio Tabungan & Dana Darurat, evaluasi Habit Tracker & klik kategori untuk drill-down.',
          imageUrl: _renderVisualPlateCanvas('plate-analysis-main', (ctx, W, H) => {
            _drawWindowFrame(ctx, W, H, 'Menu Analisis Cerdas — Rasio Keuangan, Habit Tracker & Ekspor Analisa', '#059669');
            // Header controls
            _fillCard(ctx, 26, 56, W - 52, 50, 12, '#ffffff', '#cbd5e1');
            _drawPillBtn(ctx, 40, 66, 86, 30, 'Bulanan', { fill: '#059669', size: 11 });
            _drawPillBtn(ctx, 130, 66, 86, 30, 'Tahunan', { fill: '#f1f5f9', stroke: '#cbd5e1', textColor: '#475569', size: 11 });
            _fillCard(ctx, 232, 66, 134, 30, 8, '#f8fafc', '#cbd5e1');
            _drawText(ctx, '‹  2026-12  ›', 299, 81, { size: 11, weight: '700', color: '#0f172a', align: 'center' });
            _drawPillBtn(ctx, 646, 66, 124, 30, '📄 Ekspor PDF', { fill: '#fff1f2', stroke: '#fecdd3', textColor: '#be123c', size: 10.5 });
            _drawPillBtn(ctx, 776, 66, 124, 30, '📊 Ekspor Excel', { fill: '#ecfdf5', stroke: '#a7f3d0', textColor: '#047857', size: 10.5 });

            // Ratios + Comparisons
            _fillCard(ctx, 26, 118, 286, 118, 12, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Rasio Tabungan (Saving Ratio)', 42, 138, { size: 11, weight: '800', color: '#0f172a' });
            _drawText(ctx, '50.4%  (Sehat & Surplus)', 42, 166, { size: 15, weight: '800', color: '#059669' });
            _drawText(ctx, 'MoM: +4.2% vs Bulan Lalu · YoY: +8.1%', 42, 198, { size: 10, weight: '600', color: '#475569' });

            _fillCard(ctx, 326, 118, 286, 118, 12, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Ketahanan Dana Darurat', 342, 138, { size: 11, weight: '800', color: '#0f172a' });
            _drawText(ctx, '8.4 Bulan Beban Tetap', 342, 166, { size: 15, weight: '800', color: '#2563eb' });
            _drawText(ctx, 'Saldo Likuid / Rata-rata Belanja Tetap', 342, 198, { size: 10, weight: '600', color: '#475569' });

            _fillCard(ctx, 626, 118, 288, 118, 12, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Evaluasi & Habit Tracker', 642, 138, { size: 11, weight: '800', color: '#0f172a' });
            _drawText(ctx, '• 11 Hari Bebas Belanja (No-Spend)', 642, 164, { size: 10.5, weight: '600', color: '#047857' });
            _drawText(ctx, '• Hari Terboros: Sabtu (Rp 1.2jt)', 642, 186, { size: 10.5, weight: '600', color: '#be123c' });
            _drawText(ctx, '• Blok Awal Bulan 45% · Tengah 32%', 642, 208, { size: 10.5, weight: '600', color: '#475569' });

            // Donut & Category Drill-down
            _fillCard(ctx, 26, 248, 444, 196, 12, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Grafik Kategori (Klik Segmen untuk Drill-Down)', 44, 272, { size: 11.5, weight: '800', color: '#0f172a' });
            ctx.beginPath(); ctx.arc(114, 356, 48, 0, Math.PI * 2); ctx.strokeStyle = '#059669'; ctx.lineWidth = 18; ctx.stroke();
            ctx.beginPath(); ctx.arc(114, 356, 48, 0, 2.3); ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 18; ctx.stroke();
            ctx.beginPath(); ctx.arc(114, 356, 48, 2.3, 3.8); ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 18; ctx.stroke();
            _drawText(ctx, '1. Makan & Minuman   Rp 2.6jt (42%)  → Klik!', 188, 326, { size: 10.5, weight: '700', color: '#0f172a' });
            _drawText(ctx, '2. Transportasi      Rp 1.5jt (25%)  → Klik!', 188, 356, { size: 10.5, weight: '700', color: '#334155' });
            _drawText(ctx, '3. Rumah & Tagihan   Rp 1.1jt (18%)  → Klik!', 188, 386, { size: 10.5, weight: '700', color: '#334155' });

            // Drilldown modal schematic + Payday badge
            _fillCard(ctx, 484, 248, 430, 196, 12, '#f8fafc', '#cbd5e1');
            _drawText(ctx, 'Pop-up Drill-Down Transaksi Kategori', 502, 272, { size: 11.5, weight: '800', color: '#1e293b' });
            _fillCard(ctx, 502, 290, 394, 88, 9, '#ffffff', '#cbd5e1');
            _drawText(ctx, '05 Des · Nasi Padang (BCA)                -Rp 38.000', 514, 314, { size: 10.5, weight: '700', color: '#be123c' });
            _drawText(ctx, '03 Des · Kopi Susu (GoPay)               -Rp 24.000', 514, 340, { size: 10.5, weight: '700', color: '#be123c' });
            _drawText(ctx, '01 Des · Belanja Mingguan (Mandiri)     -Rp 310.000', 514, 364, { size: 10.5, weight: '700', color: '#be123c' });
            _fillCard(ctx, 502, 390, 394, 38, 8, '#ecfdf5', '#a7f3d0');
            _drawText(ctx, `Siklus Aktif: ${s.cycleLabel || 'Kalender'} (Atur di Pengaturan)`, 699, 409, { size: 10.5, weight: '700', color: '#065f46', align: 'center' });

            _drawCalloutBadge(ctx, 1, 130, 48, { bg: '#059669', pointerTo: [130, 66] });
            _drawCalloutBadge(ctx, 2, 776, 48, { bg: '#e11d48', pointerTo: [776, 66] });
            _drawCalloutBadge(ctx, 3, 286, 118, { bg: '#2563eb', pointerTo: [240, 148] });
            _drawCalloutBadge(ctx, 4, 770, 118, { bg: '#d97706', pointerTo: [770, 138] });
            _drawCalloutBadge(ctx, 5, 396, 250, { bg: '#7c3aed', pointerTo: [396, 326] });
          }, meta),
          callouts: [
            { num: 1, label: 'Switch Cakupan Bulanan vs Tahunan', detail: 'Mengubah seluruh kalkulasi dan grafik antara laporan 1 bulan berjalan (MoM/YoY) atau agregat setahun penuh.' },
            { num: 2, label: 'Ekspor Analisa PDF / Excel (+ Tren Visual)', detail: 'Membuka opsi ekspor lengkap beserta pilihan menyertakan analisa tren relevan.' },
            { num: 3, label: 'Rasio Tabungan & Ketahanan Dana Darurat', detail: 'Menilai persentase kas tersisa dan daya tahan saldo likuid terhadap beban wajib.' },
            { num: 4, label: 'Habit Tracker & Blok Waktu Belanja', detail: 'Mengidentifikasi hari tanpa belanja, hari/bulan paling boros, serta pola belanja awal/tengah/akhir bulan.' },
            { num: 5, label: 'Drill-Down Transaksi Interaktif', detail: 'Klik segmen grafik atau baris kategori untuk langsung melihat daftar transaksi penyusunnya di pop-up.' }
          ]
        }
      ];
      return plates;
    },

    budgets: () => {
      return [
        {
          id: 'plate-budgets',
          title: 'Halaman Anggaran Bulanan, Riwayat & Pop-up Peringatan Overrun',
          caption: 'Atur batas anggaran tiap kategori, salin anggaran bulan sebelumnya, dan cegah kebocoran lewat Overrun Alert.',
          imageUrl: _renderVisualPlateCanvas('plate-budgets', (ctx, W, H) => {
            _drawWindowFrame(ctx, W, H, 'Menu Anggaran — Limit Kategori, Progres & Peringatan Overrun', '#d97706');
            _fillCard(ctx, 26, 56, W - 52, 50, 12, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Anggaran Bulanan (2026-12)', 44, 81, { size: 13.5, weight: '800', color: '#0f172a' });
            _drawPillBtn(ctx, 530, 66, 174, 30, '📋 Salin Bulan Lalu', { fill: '#f1f5f9', stroke: '#cbd5e1', textColor: '#334155', size: 10.5 });
            _drawPillBtn(ctx, 712, 66, 188, 30, '⚙ Atur / Edit Anggaran', { fill: '#d97706', size: 10.5 });

            // Budget cards
            const bgs = [
              ['Makan & Minuman', 'Rp 2.100.000 / Rp 3.000.000 (70%)', 0.70, '#10b981', 'Aman'],
              ['Belanja Hobi', 'Rp 920.000 / Rp 1.000.000 (92%)', 0.92, '#f59e0b', 'Waspada'],
              ['Hiburan & Jalan', 'Rp 1.250.000 / Rp 1.000.000 (125%)', 1.00, '#e11d48', 'Overrun!']
            ];
            bgs.forEach(([nm, txt, pct, col, st], idx) => {
              const by = 120 + idx * 106;
              _fillCard(ctx, 26, by, 520, 94, 12, '#ffffff', '#cbd5e1');
              _drawText(ctx, nm, 44, by + 24, { size: 12, weight: '800', color: '#0f172a' });
              _drawPillBtn(ctx, 448, by + 12, 82, 24, st, { fill: col, size: 10 });
              _drawText(ctx, txt, 44, by + 48, { size: 10.5, weight: '700', color: '#475569' });
              _fillCard(ctx, 44, by + 64, 484, 14, 7, '#f1f5f9', null);
              _fillCard(ctx, 44, by + 64, Math.round(484 * pct), 14, 7, col, null);
            });

            // Right: Overrun Alert Modal & History
            _fillCard(ctx, 562, 120, 352, 194, 14, '#ffffff', '#fda4af', 1.8);
            _drawText(ctx, '⚠ Peringatan Overrun Anggaran!', 582, 148, { size: 13, weight: '800', color: '#be123c' });
            _drawText(ctx, 'Transaksi ini membuat pengeluaran kategori', 582, 178, { size: 10.5, weight: '600', color: '#475569' });
            _drawText(ctx, '"Hiburan & Jalan" menembus batas 100%.', 582, 198, { size: 10.5, weight: '700', color: '#0f172a' });
            _drawPillBtn(ctx, 582, 256, 134, 34, 'Batal / Edit', { fill: '#f1f5f9', stroke: '#cbd5e1', textColor: '#334155', size: 11 });
            _drawPillBtn(ctx, 726, 256, 168, 34, 'Tetap Simpan', { fill: '#e11d48', size: 11 });

            _fillCard(ctx, 562, 326, 352, 108, 12, '#f8fafc', '#cbd5e1');
            _drawText(ctx, 'Riwayat Perubahan & Realisasi Anggaran', 580, 350, { size: 11.5, weight: '800', color: '#0f172a' });
            _drawText(ctx, 'Nov 2026: Total Serapan 84% (Hemat Rp 800rb)', 580, 378, { size: 10.5, weight: '600', color: '#047857' });
            _drawText(ctx, 'Okt 2026: Total Serapan 91% (Hemat Rp 450rb)', 580, 402, { size: 10.5, weight: '600', color: '#475569' });

            _drawCalloutBadge(ctx, 1, 616, 48, { bg: '#2563eb', pointerTo: [616, 66] });
            _drawCalloutBadge(ctx, 2, 806, 48, { bg: '#d97706', pointerTo: [806, 66] });
            _drawCalloutBadge(ctx, 3, 490, 222, { bg: '#059669', pointerTo: [490, 240] });
            _drawCalloutBadge(ctx, 4, 886, 126, { bg: '#e11d48', pointerTo: [860, 148] });
          }, meta),
          callouts: [
            { num: 1, label: 'Salin Anggaran Bulan Lalu', detail: 'Menyalin seluruh nilai batas anggaran dari bulan sebelumnya dalam 1 klik.' },
            { num: 2, label: 'Tombol Atur / Edit Anggaran', detail: 'Membuka pop-up pengisian nominal limit maksimal untuk masing-masing kategori pengeluaran.' },
            { num: 3, label: 'Bilah Progres Warna Real-Time', detail: 'Hijau (Aman), Kuning (Mendekati batas), Merah (Melebihi 100% anggaran).' },
            { num: 4, label: 'Dialog Peringatan Overrun', detail: 'Muncul otomatis saat mencatat pengeluaran baru yang melewati batas anggaran kategori.' }
          ]
        }
      ];
    },

    trends: () => {
      return [
        {
          id: 'plate-trends-grid',
          title: '5 Modul Analisa Tren Visual & Perbandingan Historis',
          caption: 'Susunan lima grafik tren interaktif untuk saldo rekening, arus kas & YoY, kategori/tag, klasifikasi biaya, & parameter kustom.',
          imageUrl: _renderVisualPlateCanvas('plate-trends-grid', (ctx, W, H) => {
            _drawWindowFrame(ctx, W, H, 'Menu Tren — 5 Grafik Analisa Historis', '#4f46e5');
            const cards = [
              { x: 26, y: 58, w: 436, h: 120, title: '1. Tren Saldo Sumber Dana', desc: 'Pergeseran saldo tiap rekening dari Jan–Des', col: '#0d9488' },
              { x: 478, y: 58, w: 436, h: 120, title: '2. Tren Arus Kas Bersih & Savings Rate', desc: 'Mode Rolling 12 Bln vs Tahunan + YoY & Rasio', col: '#2563eb' },
              { x: 26, y: 192, w: 436, h: 120, title: '3. Tren Kategori, Subkategori & Tag', desc: 'Top-5, Kumulatif, Garis Rata-Rata, & Bandingkan 2 Periode', col: '#059669' },
              { x: 478, y: 192, w: 436, h: 120, title: '4. Tren Klasifikasi Biaya (Tetap/Berkala/Dinamis)', desc: 'Grafik Batang atau Area Bertumpuk proporsi biaya', col: '#d97706' },
              { x: 26, y: 326, w: 888, h: 118, title: '5. Analisa Parameter Kustom & Biaya per Unit (Mis. Rp/Liter, Konsumsi kWh)', desc: 'Grafik garis tren volume unit & rata-rata biaya per satuan sepanjang waktu', col: '#7c3aed' }
            ];
            cards.forEach((c, i) => {
              _fillCard(ctx, c.x, c.y, c.w, c.h, 12, '#ffffff', '#cbd5e1');
              _drawText(ctx, c.title, c.x + 16, c.y + 24, { size: 12, weight: '800', color: '#0f172a' });
              _drawText(ctx, c.desc, c.x + 16, c.y + 44, { size: 10, weight: '600', color: '#64748b' });
              // Mini trend line graphic
              ctx.beginPath();
              const gx = c.x + 18;
              const gy = c.y + c.h - 20;
              ctx.moveTo(gx, gy - 12);
              for (let p = 1; p <= 8; p++) {
                ctx.lineTo(gx + p * ((c.w - 40) / 8), gy - ((p * 11 + i * 7) % 36));
              }
              ctx.strokeStyle = c.col;
              ctx.lineWidth = 2.6;
              ctx.stroke();
            });
            _drawCalloutBadge(ctx, 1, 442, 74, { bg: '#0d9488', pointerTo: [420, 82] });
            _drawCalloutBadge(ctx, 2, 894, 74, { bg: '#2563eb', pointerTo: [872, 82] });
            _drawCalloutBadge(ctx, 3, 442, 208, { bg: '#059669', pointerTo: [420, 216] });
            _drawCalloutBadge(ctx, 4, 894, 208, { bg: '#d97706', pointerTo: [872, 216] });
            _drawCalloutBadge(ctx, 5, 894, 344, { bg: '#7c3aed', pointerTo: [872, 352] });
          }, meta),
          callouts: [
            { num: 1, label: 'Tren Saldo Sumber Dana', detail: 'Memantau pertumbuhan/penurunan saldo setiap rekening dari bulan ke bulan.' },
            { num: 2, label: 'Tren Arus Kas Bersih & Savings Rate', detail: 'Dapat diubah antara Rolling 12 Bulan Terakhir atau Tahun Kalender, lengkap dengan kurva Savings Rate & YoY.' },
            { num: 3, label: 'Tren Kategori, Subkategori & Tag', detail: 'Dilengkapi mode Top-5 Terbesar, Garis Rata-Rata, Kumulatif, serta fitur Bandingkan 2 Periode.' },
            { num: 4, label: 'Tren Klasifikasi Biaya', detail: 'Mengamati pergeseran porsi pengeluaran Tetap, Berkala, dan Dinamis dalam tampilan batang atau area bertumpuk.' },
            { num: 5, label: 'Analisa Parameter Kustom & Biaya per Unit', detail: 'Melacak rata-rata pemakaian unit dan biaya per unit (seperti Rp/Liter BBM atau Rp/kWh) dari waktu ke waktu.' }
          ]
        }
      ];
    },

    'reminders-goals-assets': () => {
      return [
        {
          id: 'plate-reminders-goals-assets',
          title: 'Pengingat Tagihan (+ Kalender Jatuh Tempo), Target Tabungan & Investasi',
          caption: 'Jadwal bayar 1-klik, kalender jatuh tempo tagihan, setor/tarik target tabungan, dan pemantauan nilai aset investasi.',
          imageUrl: _renderVisualPlateCanvas('plate-reminders-goals-assets', (ctx, W, H) => {
            _drawWindowFrame(ctx, W, H, 'Tagihan Pengingat, Kalender Jatuh Tempo, Target & Investasi', '#7c3aed');
            // Left: Reminders + Calendar preview
            _fillCard(ctx, 26, 60, 442, 384, 14, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Pengingat Tagihan Rutin', 44, 86, { size: 13.5, weight: '800', color: '#0f172a' });
            _drawPillBtn(ctx, 326, 72, 126, 28, '📅 Kalender Tagihan', { fill: '#eef2ff', stroke: '#c7d2fe', textColor: '#3730a3', size: 10 });
            _fillCard(ctx, 44, 114, 406, 68, 10, '#fffbeb', '#fde68a');
            _drawText(ctx, 'Internet WiFi Rumah · Rp 385.000', 58, 136, { size: 11.5, weight: '800', color: '#92400e' });
            _drawText(ctx, 'Jatuh Tempo: Tgl 10 · Bulanan · Rekening BCA', 58, 158, { size: 10, weight: '600', color: '#78350f' });
            _drawPillBtn(ctx, 344, 130, 92, 32, '✓ Bayar', { fill: '#059669', size: 11 });

            // Calendar Modal miniature
            _fillCard(ctx, 44, 196, 406, 232, 10, '#f8fafc', '#cbd5e1');
            _drawText(ctx, 'Pop-up Kalender Jatuh Tempo Bulan Ini', 58, 218, { size: 11.5, weight: '800', color: '#0f172a' });
            for (let d = 1; d <= 28; d++) {
              const r = Math.floor((d - 1) / 7);
              const c = (d - 1) % 7;
              const isDue = (d === 10 || d === 20);
              _fillCard(ctx, 60 + c * 54, 240 + r * 44, 46, 36, 7, isDue ? '#fee2e2' : '#ffffff', isDue ? '#f87171' : '#e2e8f0');
              _drawText(ctx, String(d), 83 + c * 54, 258 + r * 44, { size: 10.5, weight: '700', color: isDue ? '#b91c1c' : '#334155', align: 'center' });
            }

            // Right Top: Savings Goals
            _fillCard(ctx, 482, 60, 432, 186, 14, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Target Tabungan (Sinking Funds)', 500, 86, { size: 13.5, weight: '800', color: '#0f172a' });
            _fillCard(ctx, 500, 110, 396, 118, 10, '#eff6ff', '#bfdbfe');
            _drawText(ctx, 'Dana Darurat Keluarga', 516, 134, { size: 12, weight: '800', color: '#1e3a8a' });
            _drawText(ctx, 'Terkumpul Rp 32.000.000 / Rp 50.000.000 (64%)', 516, 158, { size: 10.5, weight: '700', color: '#1d4ed8' });
            _fillCard(ctx, 516, 174, 364, 12, 6, '#dbeafe', null);
            _fillCard(ctx, 516, 174, 232, 12, 6, '#2563eb', null);
            _drawPillBtn(ctx, 516, 196, 106, 24, '+ Setor Dana', { fill: '#2563eb', size: 10 });
            _drawPillBtn(ctx, 630, 196, 106, 24, '− Tarik Dana', { fill: '#ffffff', stroke: '#93c5fd', textColor: '#1e40af', size: 10 });

            // Right Bottom: Investment Assets
            _fillCard(ctx, 482, 260, 432, 184, 14, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Aset Investasi & Non-Likuid', 500, 286, { size: 13.5, weight: '800', color: '#0f172a' });
            _fillCard(ctx, 500, 310, 396, 116, 10, '#f5f3ff', '#ddd6fe');
            _drawText(ctx, 'Reksa Dana Saham & Emas Antam', 516, 334, { size: 12, weight: '800', color: '#4c1d95' });
            _drawText(ctx, 'Modal: Rp 20.000.000  →  Nilai Kini: Rp 23.400.000 (+17%)', 516, 360, { size: 10.5, weight: '700', color: '#047857' });
            _drawPillBtn(ctx, 516, 386, 156, 28, '↻ Update Nilai Terkini', { fill: '#7c3aed', size: 10 });

            _drawCalloutBadge(ctx, 1, 390, 52, { bg: '#4f46e5', pointerTo: [390, 72] });
            _drawCalloutBadge(ctx, 2, 390, 114, { bg: '#059669', pointerTo: [390, 130] });
            _drawCalloutBadge(ctx, 3, 276, 214, { bg: '#e11d48', pointerTo: [244, 284] });
            _drawCalloutBadge(ctx, 4, 570, 232, { bg: '#2563eb', pointerTo: [570, 214] });
            _drawCalloutBadge(ctx, 5, 594, 416, { bg: '#7c3aed', pointerTo: [594, 400] });
          }, meta),
          callouts: [
            { num: 1, label: 'Tombol Kalender Jatuh Tempo', detail: 'Membuka tampilan kalender sebulan penuh untuk memantau jadwal seluruh tagihan & status bayarnya.' },
            { num: 2, label: 'Tombol Bayar Tagihan 1-Klik', detail: 'Otomatis mencatat transaksi pengeluaran dan memajukan jadwal jatuh tempo ke periode berikutnya.' },
            { num: 3, label: 'Penanda Tanggal Tagihan di Kalender', detail: 'Tanggal jatuh tempo ditandai jelas agar tidak ada tagihan yang terlewat.' },
            { num: 4, label: 'Setor & Tarik Target Tabungan', detail: 'Menambah atau menarik progres tabungan tujuan khusus tanpa mengacaukan pencatatan belanja harian.' },
            { num: 5, label: 'Update Valuasi Aset Investasi', detail: 'Memperbarui harga pasar terkini untuk menghitung selisih imbal hasil (gain/loss) dan Total Kekayaan Bersih.' }
          ]
        }
      ];
    },

    'export-sync-security': () => {
      const plates = [
        {
          id: 'plate-export-preview',
          title: 'Pop-up Opsi Ekspor (+ Analisa Tren Visual) & Pratinjau PDF A4',
          caption: 'Pengaturan format ekspor, saklar otomatis Analisa Tren sesuai cakupan, serta jendela Pratinjau PDF A4 & Excel.',
          imageUrl: _renderVisualPlateCanvas('plate-export-preview', (ctx, W, H) => {
            _drawWindowFrame(ctx, W, H, 'Pop-up Opsi Ekspor & Pratinjau Dokumen PDF A4', '#0284c7');
            // Left: Export Modal
            _fillCard(ctx, 26, 60, 406, 384, 14, '#ffffff', '#cbd5e1', 1.6);
            _drawText(ctx, 'Opsi Ekspor Laporan & Analisa', 44, 88, { size: 13.5, weight: '800', color: '#0f172a' });
            _fillCard(ctx, 44, 114, 370, 62, 10, '#f8fafc', '#cbd5e1');
            _drawText(ctx, '1. Cakupan Periode:', 58, 134, { size: 11, weight: '800', color: '#0f172a' });
            _drawText(ctx, 'Bulanan / Tahunan / Tahunan Lengkap 12 Bln / Semua', 58, 156, { size: 10, weight: '600', color: '#475569' });
            _fillCard(ctx, 44, 188, 370, 56, 10, '#f8fafc', '#cbd5e1');
            _drawText(ctx, '2. Format Tabel: Standar vs Per Rekening (+/-)', 58, 216, { size: 10.5, weight: '700', color: '#334155' });
            _fillCard(ctx, 44, 256, 370, 96, 10, '#eef2ff', '#c7d2fe');
            _drawText(ctx, '☑ Sertakan Analisa Tren Sesuai Cakupan', 58, 280, { size: 11, weight: '800', color: '#3730a3' });
            _drawText(ctx, 'Menampilkan Gambar Grafik Visual → Penjelasan →', 58, 304, { size: 10, weight: '600', color: '#4338ca' });
            _drawText(ctx, 'Tabel Rinci secara rapi tanpa tumpang tindih header.', 58, 324, { size: 10, weight: '600', color: '#4338ca' });
            _drawPillBtn(ctx, 236, 388, 178, 36, '👁 Lihat Pratinjau', { fill: '#059669', size: 11.5 });

            // Right: PDF A4 Preview Modal
            _fillCard(ctx, 448, 60, 466, 384, 14, '#ffffff', '#cbd5e1', 1.6);
            _drawText(ctx, 'Pratinjau Dokumen PDF (A4)', 468, 86, { size: 13, weight: '800', color: '#0f172a' });
            _drawPillBtn(ctx, 680, 72, 108, 28, 'Pratinjau Tabel', { fill: '#f1f5f9', stroke: '#cbd5e1', textColor: '#334155', size: 9.5 });
            _drawPillBtn(ctx, 794, 72, 106, 28, 'Pratinjau PDF A4', { fill: '#e11d48', size: 9.5 });
            // Zoom bar
            _fillCard(ctx, 466, 110, 430, 32, 8, '#f1f5f9', '#cbd5e1');
            _drawText(ctx, 'Dokumen A4 • Halaman', 480, 126, { size: 10, weight: '700', color: '#334155' });
            _drawPillBtn(ctx, 792, 114, 26, 24, '−', { fill: '#ffffff', stroke: '#cbd5e1', textColor: '#0f172a' });
            _drawText(ctx, '100%', 840, 126, { size: 10, weight: '700', color: '#0f172a', align: 'center' });
            _drawPillBtn(ctx, 862, 114, 26, 24, '+', { fill: '#ffffff', stroke: '#cbd5e1', textColor: '#0f172a' });
            // A4 Paper Preview
            _fillCard(ctx, 514, 152, 334, 224, 6, '#ffffff', '#94a3b8', 1.4);
            _fillCard(ctx, 514, 152, 334, 28, 4, '#059669', null);
            _drawText(ctx, 'LAPORAN FINTRACK (BEBAS TUMPANG TINDIH)', 681, 166, { size: 9.5, weight: '800', color: '#ffffff', align: 'center' });
            _fillCard(ctx, 534, 192, 294, 82, 6, '#f8fafc', '#cbd5e1');
            _drawText(ctx, '[ Grafik Visual Tren Cakupan Terpilih ]', 681, 233, { size: 10.5, weight: '700', color: '#4f46e5', align: 'center' });
            _drawText(ctx, 'Penjelasan Analisa + Tabel Data Rapi per Halaman', 681, 304, { size: 10, weight: '600', color: '#475569', align: 'center' });
            _drawPillBtn(ctx, 744, 392, 152, 34, '⬇ Unduh File', { fill: '#059669', size: 11 });

            _drawCalloutBadge(ctx, 1, 220, 114, { bg: '#0284c7', pointerTo: [220, 134] });
            _drawCalloutBadge(ctx, 2, 388, 256, { bg: '#4f46e5', pointerTo: [358, 280] });
            _drawCalloutBadge(ctx, 3, 734, 52, { bg: '#e11d48', pointerTo: [734, 72] });
            _drawCalloutBadge(ctx, 4, 840, 102, { bg: '#0f172a', pointerTo: [840, 118] });
            _drawCalloutBadge(ctx, 5, 820, 380, { bg: '#059669', pointerTo: [820, 392] });
          }, meta),
          callouts: [
            { num: 1, label: 'Pilihan Cakupan & Format Kolom Rekening', detail: 'Pilih rentang waktu laporan serta opsi format Standar atau Per Rekening (+/-).' },
            { num: 2, label: 'Centang "Sertakan Analisa Tren"', detail: 'Otomatis memilih tren relevan (Bulanan vs Tahunan) dan menampilkan grafik gambar terlebih dahulu sebelum penjelasan dan tabel.' },
            { num: 3, label: 'Switch Mode Pratinjau (Tabel vs A4 PDF)', detail: 'Beralih antara pratinjau tabel interaktif dan tampilan lembaran A4 persis hasil cetak.' },
            { num: 4, label: 'Kontrol Zoom Pratinjau (− / +)', detail: 'Memperbesar atau memperkecil skala tampilan halaman PDF A4.' },
            { num: 5, label: 'Tombol Unduh File (.pdf / .xlsx)', detail: 'Menyimpan file dokumen final ke perangkat setelah diperiksa di pratinjau.' }
          ]
        }
      ];
      if (!isCompact) {
        plates.push({
          id: 'plate-cloud-import',
          title: 'Cloud Sync Google Drive E2EE, Resolusi Konflik, Snapshot & Impor Bank',
          caption: 'Koneksi Google Drive terenkripsi AES-256, jendela Resolusi Konflik, Rollback 5 Snapshot, & Pemeta Impor CSV/Excel.',
          imageUrl: _renderVisualPlateCanvas('plate-cloud-import', (ctx, W, H) => {
            _drawWindowFrame(ctx, W, H, 'Cloud Sync Google Drive, Resolusi Konflik & Impor Mutasi Bank', '#0284c7');
            // Left: Cloud Sync & Auto-backup
            _fillCard(ctx, 26, 60, 434, 384, 14, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Sinkronisasi Cloud & Cadangan Otomatis', 44, 86, { size: 13, weight: '800', color: '#0f172a' });
            _fillCard(ctx, 44, 110, 398, 128, 10, '#eff6ff', '#bfdbfe');
            _drawText(ctx, 'Google Drive E2EE (AES-256)', 58, 130, { size: 11.5, weight: '800', color: '#1e3a8a' });
            _drawText(ctx, `Status: ${s.cloudStatus || 'Siap Dihubungkan'}`, 58, 152, { size: 10.5, weight: '700', color: '#1d4ed8' });
            _drawPillBtn(ctx, 58, 190, 126, 30, '🔑 Login / Sync', { fill: '#2563eb', size: 10 });
            _drawPillBtn(ctx, 192, 190, 138, 30, '⏪ 5 Snapshot Cloud', { fill: '#ffffff', stroke: '#93c5fd', textColor: '#1e40af', size: 10 });
            // Conflict resolution mini card
            _fillCard(ctx, 44, 252, 398, 92, 10, '#fffbeb', '#fde68a');
            _drawText(ctx, 'Pop-up Resolusi Konflik (Bila Perangkat Berbeda)', 58, 272, { size: 11, weight: '800', color: '#92400e' });
            _drawPillBtn(ctx, 58, 294, 118, 32, 'Pakai Lokal', { fill: '#ffffff', stroke: '#fcd34d', textColor: '#92400e', size: 10 });
            _drawPillBtn(ctx, 184, 294, 118, 32, 'Pakai Cloud', { fill: '#ffffff', stroke: '#fcd34d', textColor: '#92400e', size: 10 });
            _drawPillBtn(ctx, 310, 294, 118, 32, 'Gabung Aman', { fill: '#059669', size: 10 });
            // File explorer auto-backup
            _fillCard(ctx, 44, 356, 398, 72, 10, '#ecfdf5', '#a7f3d0');
            _drawText(ctx, `Auto-Backup File Explorer: ${s.fsBackupStatus || 'Siap'}`, 58, 382, { size: 11, weight: '800', color: '#065f46' });
            _drawText(ctx, 'Menimpa otomatis 1 file .backup di folder PC sesuai jeda waktu', 58, 404, { size: 10, weight: '600', color: '#047857' });

            // Right: External Bank Importer Mapper
            _fillCard(ctx, 476, 60, 438, 384, 14, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Impor Mutasi Bank Eksternal (CSV / Excel)', 494, 86, { size: 13, weight: '800', color: '#0f172a' });
            _fillCard(ctx, 494, 112, 402, 114, 10, '#f8fafc', '#cbd5e1');
            _drawText(ctx, 'Pemetaan Kolom (Column Mapper)', 510, 134, { size: 11, weight: '800', color: '#0f172a' });
            _drawText(ctx, 'Kolom Tanggal: [ Col A ]    Kolom Nominal: [ Col D ]', 510, 160, { size: 10.5, weight: '600', color: '#334155' });
            _drawText(ctx, 'Kolom Catatan: [ Col C ]    Rekening Tujuan: [ BCA ▾ ]', 510, 184, { size: 10.5, weight: '600', color: '#334155' });
            _fillCard(ctx, 494, 240, 402, 136, 10, '#ffffff', '#cbd5e1');
            _drawText(ctx, 'Pratinjau Baris & Deteksi Duplikat Otomatis', 510, 262, { size: 11, weight: '800', color: '#0f172a' });
            _drawText(ctx, '✓ 24 Baris Baru Siap Impor   |   ⚠ 2 Duplikat Dilewati', 510, 290, { size: 10.5, weight: '700', color: '#047857' });
            _drawPillBtn(ctx, 736, 392, 160, 34, 'Lanjut Impor Data', { fill: '#4f46e5', size: 11 });

            _drawCalloutBadge(ctx, 1, 120, 174, { bg: '#2563eb', pointerTo: [120, 190] });
            _drawCalloutBadge(ctx, 2, 260, 174, { bg: '#0284c7', pointerTo: [260, 190] });
            _drawCalloutBadge(ctx, 3, 368, 250, { bg: '#d97706', pointerTo: [368, 294] });
            _drawCalloutBadge(ctx, 4, 412, 366, { bg: '#059669', pointerTo: [370, 382] });
            _drawCalloutBadge(ctx, 5, 816, 376, { bg: '#4f46e5', pointerTo: [816, 392] });
          }, meta),
          callouts: [
            { num: 1, label: 'Login & Sinkronisasi Cloud E2EE', detail: 'Menautkan Google OAuth Client ID & PIN Enkripsi AES-256. Token refresh berjalan otomatis pada klik pertama saat kembali.' },
            { num: 2, label: 'Rollback 5 Snapshot Cloud', detail: 'Mengembalikan data ke salah satu dari 5 titik waktu cadangan terakhir di Google Drive.' },
            { num: 3, label: 'Resolusi Konflik Aman', detail: 'Membandingkan rincian perbedaan transaksi/pengaturan bila data lokal dan Cloud berubah bersamaan.' },
            { num: 4, label: 'Auto-Backup File Explorer (PC)', detail: 'Menghubungkan file .backup di folder komputer untuk pencadangan otomatis terjadwal.' },
            { num: 5, label: 'Pemeta Kolom Impor Mutasi Bank', detail: 'Memetakan kolom CSV/Excel bank dan menyaring transaksi duplikat sebelum disimpan.' }
          ]
        });
      }
      return plates;
    },

    'live-inventory': () => {
      return [
        {
          id: 'plate-live-inventory',
          title: 'Peta Inventaris & Status Konfigurasi Terdeteksi Otomatis',
          caption: 'Diagram ringkasan real-time yang membaca langsung jumlah modul, versi, dan status fitur aktif pada perangkat Anda.',
          imageUrl: _renderVisualPlateCanvas('plate-live-inventory', (ctx, W, H) => {
            _drawWindowFrame(ctx, W, H, `Snapshot Otomatis Perangkat · ${ver} · ${meta?.generatedAt || ''}`, '#0f172a');
            const tiles = [
              ['Versi & Tema', `${ver} · ${s.themeStatus || 'Terang'}`, '#ecfdf5', '#065f46'],
              ['Rekening Aktif', `${s.activeAccCount ?? 0} Aktif (${s.hiddenAccCount ?? 0} Tersembunyi)`, '#eff6ff', '#1e40af'],
              ['Kategori & Param', `${(s.expCatCount ?? 0) + (s.incCatCount ?? 0)} Kategori · ${s.paramCount ?? 0} Param`, '#eef2ff', '#3730a3'],
              ['Template & Saran', `${s.tplCount ?? 0} Template · ${s.dismissedTplCount ?? 0} Diabaikan`, '#fffbeb', '#92400e'],
              ['Tagihan & Target', `${s.billCount ?? 0} Tagihan · ${s.goalCount ?? 0} Target`, '#f5f3ff', '#5b21b6'],
              ['Aset Investasi', `${s.invCount ?? 0} Portofolio Aset`, '#f0fdfa', '#115e59'],
              ['Siklus Laporan', `${s.cycleLabel || 'Standar'}`, '#fff1f2', '#9f1239'],
              ['Cloud & Proteksi', `${s.cloudStatus || 'Lokal'} · ${s.appLockStatus || 'Nonaktif'}`, '#f1f5f9', '#0f172a']
            ];
            tiles.forEach(([k, v, bg, col], idx) => {
              const r = Math.floor(idx / 2);
              const c = idx % 2;
              const tx = 28 + c * 448;
              const ty = 62 + r * 92;
              _fillCard(ctx, tx, ty, 434, 78, 12, bg, '#cbd5e1');
              _drawText(ctx, k, tx + 18, ty + 24, { size: 11.5, weight: '700', color: '#475569' });
              _drawText(ctx, v, tx + 18, ty + 50, { size: 13, weight: '800', color: col, maxWidth: 398 });
            });
            _drawCalloutBadge(ctx, 1, 444, 68, { bg: '#059669', pointerTo: [420, 86] });
            _drawCalloutBadge(ctx, 2, 892, 252, { bg: '#4f46e5', pointerTo: [870, 270] });
            _drawCalloutBadge(ctx, 3, 892, 344, { bg: '#0f172a', pointerTo: [870, 362] });
          }, meta),
          callouts: [
            { num: 1, label: 'Sinkronisasi Versi & Modul', detail: 'Bagian ini selalu membaca versi aplikasi dan jumlah modul Pengaturan/Tren secara langsung.' },
            { num: 2, label: 'Inventaris Data Finansial Saat Ini', detail: 'Mencerminkan jumlah nyata rekening, kategori, parameter, template, tagihan, target & aset.' },
            { num: 3, label: 'Status Keamanan & Sinkronisasi', detail: 'Menampilkan status Cloud Google Drive, AppLock PIN, dan Auto-Backup File Explorer terkini.' }
          ]
        }
      ];
    }
  };

  if (builders[chapterId]) {
    return builders[chapterId]();
  }
  return [];
}
