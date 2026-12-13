import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const resDir = path.join(rootDir, 'android', 'app', 'src', 'main', 'res');
const tmpDir = path.join(rootDir, '.tmp_assets');
const srcIcon = path.join(rootDir, 'icon-512.png');

fs.mkdirSync(tmpDir, { recursive: true });

function runConvert(args) {
  execFileSync('convert', args, { stdio: 'inherit' });
}

// 1. Prepare master adaptive foreground (white wallet inside safe zone on transparent canvas)
// icon-512.png has #059669 background; extract white wallet foreground cleanly or composite on emerald
const masterFg = path.join(tmpDir, 'master_fg.png');
const masterRound = path.join(tmpDir, 'master_round.png');
const roundMask = path.join(tmpDir, 'round_mask.png');
const masterSquare = path.join(tmpDir, 'master_square.png');

// Square launcher: rounded-rect clip on icon-512
runConvert([
  '-size', '512x512', 'xc:none',
  '-fill', 'white',
  '-draw', 'roundrectangle 16,16 496,496 108,108',
  path.join(tmpDir, 'square_mask.png')
]);
runConvert([
  srcIcon, '-alpha', 'on',
  path.join(tmpDir, 'square_mask.png'),
  '-compose', 'DstIn', '-composite',
  masterSquare
]);

// Round launcher: circle clip on icon-512
runConvert([
  '-size', '512x512', 'xc:none',
  '-fill', 'white',
  '-draw', 'circle 256,256 256,16',
  roundMask
]);
runConvert([
  srcIcon, '-alpha', 'on',
  roundMask,
  '-compose', 'DstIn', '-composite',
  masterRound
]);

// Adaptive foreground: scale icon-512 to 64% inside 512x512 and keep bright white wallet strokes transparent background
runConvert([
  srcIcon,
  '-colorspace', 'Gray',
  '-threshold', '60%',
  path.join(tmpDir, 'wallet_alpha.png')
]);
runConvert([
  '-size', '512x512', 'xc:white',
  path.join(tmpDir, 'wallet_alpha.png'),
  '-compose', 'CopyOpacity', '-composite',
  '-resize', '330x330',
  '-gravity', 'center',
  '-background', 'none',
  '-extent', '512x512',
  masterFg
]);

// Write mipmap icons for all densities
const densities = [
  { name: 'mdpi', legacy: 48, fg: 108 },
  { name: 'hdpi', legacy: 72, fg: 162 },
  { name: 'xhdpi', legacy: 96, fg: 216 },
  { name: 'xxhdpi', legacy: 144, fg: 324 },
  { name: 'xxxhdpi', legacy: 192, fg: 432 }
];

for (const d of densities) {
  const dir = path.join(resDir, `mipmap-${d.name}`);
  fs.mkdirSync(dir, { recursive: true });
  runConvert([masterSquare, '-resize', `${d.legacy}x${d.legacy}`, path.join(dir, 'ic_launcher.png')]);
  runConvert([masterRound, '-resize', `${d.legacy}x${d.legacy}`, path.join(dir, 'ic_launcher_round.png')]);
  runConvert([masterFg, '-resize', `${d.fg}x${d.fg}`, path.join(dir, 'ic_launcher_foreground.png')]);
}

const FONT_BOLD = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
const FONT_REG = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf';

// 2. Splash screens (#059669 emerald background + centered icon + FinTrack title)
function makeSplash(outPath, w, h) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const iconSize = Math.round(Math.min(w, h) * 0.24);
  const iconResized = path.join(tmpDir, `splash_icon_${iconSize}.png`);
  if (!fs.existsSync(iconResized)) {
    runConvert([masterSquare, '-resize', `${iconSize}x${iconSize}`, iconResized]);
  }
  const offsetY = Math.round(-h * 0.05);
  const textY = Math.round(h / 2 + iconSize / 2 + Math.min(w, h) * 0.03);
  const fontSize = Math.max(28, Math.round(Math.min(w, h) * 0.055));
  runConvert([
    '-size', `${w}x${h}`, 'xc:#059669',
    iconResized, '-gravity', 'center', '-geometry', `+0${offsetY}`, '-composite',
    '-gravity', 'North',
    '-font', FONT_BOLD,
    '-fill', '#ffffff', '-pointsize', String(fontSize),
    '-annotate', `+0+${textY}`, 'FinTrack',
    outPath
  ]);
}

makeSplash(path.join(resDir, 'drawable', 'splash.png'), 1080, 1080);
for (const d of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
  const pDir = path.join(resDir, `drawable-port-${d}`);
  const lDir = path.join(resDir, `drawable-land-${d}`);
  if (fs.existsSync(pDir)) makeSplash(path.join(pDir, 'splash.png'), 720, 1280);
  if (fs.existsSync(lDir)) makeSplash(path.join(lDir, 'splash.png'), 1280, 720);
}

// 3. Crisp Widget Picker Previews (drawable-nodpi)
const nodpiDir = path.join(resDir, 'drawable-nodpi');
fs.mkdirSync(nodpiDir, { recursive: true });

// Summary Widget Preview (640x340)
runConvert([
  '-size', '640x340', 'xc:none',
  '-fill', '#ffffff', '-stroke', '#cbd5e1', '-strokewidth', '3',
  '-draw', 'roundrectangle 8,8 632,332 28,28',
  '-stroke', 'none',
  '-fill', '#059669', '-draw', 'roundrectangle 24,22 60,58 10,10',
  '-fill', '#059669', '-draw', 'roundrectangle 496,22 616,58 18,18',
  '-fill', '#ecfdf5', '-stroke', '#a7f3d0', '-strokewidth', '2', '-draw', 'roundrectangle 24,76 212,148 14,14',
  '-fill', '#fff1f2', '-stroke', '#fecdd3', '-strokewidth', '2', '-draw', 'roundrectangle 226,76 414,148 14,14',
  '-fill', '#f8fafc', '-stroke', '#cbd5e1', '-strokewidth', '2', '-draw', 'roundrectangle 428,76 616,148 14,14',
  '-fill', '#f8fafc', '-stroke', '#e2e8f0', '-strokewidth', '1.5', '-draw', 'roundrectangle 24,186 616,244 12,12',
  '-fill', '#f8fafc', '-stroke', '#e2e8f0', '-strokewidth', '1.5', '-draw', 'roundrectangle 24,254 616,312 12,12',
  '-stroke', 'none',
  '-font', FONT_BOLD,
  '-fill', '#ffffff', '-pointsize', '16', '-annotate', '+31+46', 'FT',
  '-fill', '#0f172a', '-pointsize', '18', '-annotate', '+74+41', 'FinTrack Ringkasan',
  '-font', FONT_REG, '-fill', '#64748b', '-pointsize', '12', '-annotate', '+74+58', 'Bulan Berjalan • Ringkas',
  '-font', FONT_BOLD, '-fill', '#ffffff', '-pointsize', '15', '-annotate', '+523+45', '+ Catat',
  '-font', FONT_REG, '-fill', '#065f46', '-pointsize', '12', '-annotate', '+38+100', 'Pemasukan',
  '-font', FONT_BOLD, '-fill', '#047857', '-pointsize', '16', '-annotate', '+38+130', 'Rp 8.500.000',
  '-font', FONT_REG, '-fill', '#9f1239', '-pointsize', '12', '-annotate', '+240+100', 'Pengeluaran',
  '-font', FONT_BOLD, '-fill', '#be123c', '-pointsize', '16', '-annotate', '+240+130', 'Rp 2.450.000',
  '-font', FONT_REG, '-fill', '#475569', '-pointsize', '12', '-annotate', '+442+100', 'Saldo Kas',
  '-font', FONT_BOLD, '-fill', '#0f172a', '-pointsize', '16', '-annotate', '+442+130', 'Rp 6.050.000',
  '-fill', '#64748b', '-pointsize', '11', '-annotate', '+28+174', 'TRANSAKSI TERBARU BULAN INI',
  '-fill', '#0f172a', '-pointsize', '14', '-annotate', '+40+210', 'Makan Siang Kantor',
  '-font', FONT_REG, '-fill', '#64748b', '-pointsize', '11', '-annotate', '+40+231', 'Makanan & Minuman • Hari ini',
  '-font', FONT_BOLD, '-fill', '#be123c', '-pointsize', '15', '-annotate', '+505+221', '-Rp 45.000',
  '-fill', '#0f172a', '-pointsize', '14', '-annotate', '+40+278', 'Isi Bensin',
  '-font', FONT_REG, '-fill', '#64748b', '-pointsize', '11', '-annotate', '+40+299', 'Transportasi • Kemarin',
  '-font', FONT_BOLD, '-fill', '#be123c', '-pointsize', '15', '-annotate', '+505+289', '-Rp 75.000',
  path.join(nodpiDir, 'widget_preview_summary.png')
]);

// Transactions List Widget Preview (640x400)
runConvert([
  '-size', '640x400', 'xc:none',
  '-fill', '#ffffff', '-stroke', '#cbd5e1', '-strokewidth', '3',
  '-draw', 'roundrectangle 8,8 632,392 28,28',
  '-stroke', 'none',
  '-fill', '#059669', '-draw', 'roundrectangle 24,22 60,58 10,10',
  '-fill', '#059669', '-draw', 'roundrectangle 496,22 616,58 18,18',
  '-fill', '#f8fafc', '-stroke', '#e2e8f0', '-strokewidth', '1.5',
  '-draw', 'roundrectangle 24,78 616,144 14,14',
  '-draw', 'roundrectangle 24,154 616,220 14,14',
  '-draw', 'roundrectangle 24,230 616,296 14,14',
  '-draw', 'roundrectangle 24,306 616,372 14,14',
  '-stroke', 'none',
  '-font', FONT_BOLD,
  '-fill', '#ffffff', '-pointsize', '16', '-annotate', '+31+46', 'Rp',
  '-fill', '#0f172a', '-pointsize', '18', '-annotate', '+74+41', 'Transaksi Bulan Ini',
  '-font', FONT_REG, '-fill', '#64748b', '-pointsize', '12', '-annotate', '+74+58', 'Daftar Transaksi Siklus Aktif',
  '-font', FONT_BOLD, '-fill', '#ffffff', '-pointsize', '15', '-annotate', '+523+45', '+ Catat',
  '-fill', '#0f172a', '-pointsize', '15', '-annotate', '+40+106', 'Gaji Bulanan',
  '-font', FONT_REG, '-fill', '#64748b', '-pointsize', '12', '-annotate', '+40+129', 'Pemasukan • Bank BCA • 01 Des',
  '-font', FONT_BOLD, '-fill', '#059669', '-pointsize', '15', '-annotate', '+480+117', '+Rp 8.500.000',
  '-fill', '#0f172a', '-pointsize', '15', '-annotate', '+40+182', 'Tagihan WiFi Rumah',
  '-font', FONT_REG, '-fill', '#64748b', '-pointsize', '12', '-annotate', '+40+205', 'Utilitas • Bank BCA • 04 Des',
  '-font', FONT_BOLD, '-fill', '#be123c', '-pointsize', '15', '-annotate', '+495+193', '-Rp 450.000',
  '-fill', '#0f172a', '-pointsize', '15', '-annotate', '+40+258', 'Makan Bersama Tim',
  '-font', FONT_REG, '-fill', '#64748b', '-pointsize', '12', '-annotate', '+40+281', 'Makanan • GoPay • 08 Des',
  '-font', FONT_BOLD, '-fill', '#be123c', '-pointsize', '15', '-annotate', '+495+269', '-Rp 150.000',
  '-fill', '#0f172a', '-pointsize', '15', '-annotate', '+40+334', 'Isi Bensin Mobil',
  '-font', FONT_REG, '-fill', '#64748b', '-pointsize', '12', '-annotate', '+40+357', 'Transportasi • Dompet • 12 Des',
  '-font', FONT_BOLD, '-fill', '#be123c', '-pointsize', '15', '-annotate', '+505+345', '-Rp 75.000',
  path.join(nodpiDir, 'widget_preview_transactions.png')
]);

// Analysis Widget Preview (640x360)
runConvert([
  '-size', '640x360', 'xc:none',
  '-fill', '#ffffff', '-stroke', '#cbd5e1', '-strokewidth', '3',
  '-draw', 'roundrectangle 8,8 632,352 28,28',
  '-stroke', 'none',
  '-fill', '#0284c7', '-draw', 'roundrectangle 24,22 60,58 10,10',
  '-fill', '#059669', '-draw', 'roundrectangle 496,22 616,58 18,18',
  '-fill', '#f0f9ff', '-stroke', '#bae6fd', '-strokewidth', '2', '-draw', 'roundrectangle 24,78 312,144 14,14',
  '-fill', '#ecfdf5', '-stroke', '#a7f3d0', '-strokewidth', '2', '-draw', 'roundrectangle 328,78 616,144 14,14',
  '-stroke', 'none',
  '-fill', '#e2e8f0', '-draw', 'roundrectangle 28,214 612,226 6,6',
  '-fill', '#059669', '-draw', 'roundrectangle 28,214 270,226 6,6',
  '-fill', '#e2e8f0', '-draw', 'roundrectangle 28,266 612,278 6,6',
  '-fill', '#0284c7', '-draw', 'roundrectangle 28,266 210,278 6,6',
  '-fill', '#e2e8f0', '-draw', 'roundrectangle 28,318 612,330 6,6',
  '-fill', '#f59e0b', '-draw', 'roundrectangle 28,318 145,330 6,6',
  '-font', FONT_BOLD,
  '-fill', '#ffffff', '-pointsize', '18', '-annotate', '+34+46', '%',
  '-fill', '#0f172a', '-pointsize', '18', '-annotate', '+74+41', 'Analisa Transaksi',
  '-font', FONT_REG, '-fill', '#64748b', '-pointsize', '12', '-annotate', '+74+58', 'Rasio Belanja & Top Kategori',
  '-font', FONT_BOLD, '-fill', '#ffffff', '-pointsize', '15', '-annotate', '+523+45', '+ Catat',
  '-font', FONT_REG, '-fill', '#0369a1', '-pointsize', '12', '-annotate', '+40+100', 'Rasio Keluar / Masuk',
  '-font', FONT_BOLD, '-fill', '#0c4a6e', '-pointsize', '18', '-annotate', '+40+130', '28,8% (Sehat)',
  '-font', FONT_REG, '-fill', '#047857', '-pointsize', '12', '-annotate', '+344+100', 'Rata-rata Harian',
  '-font', FONT_BOLD, '-fill', '#065f46', '-pointsize', '18', '-annotate', '+344+130', 'Rp 188.460 / hr',
  '-fill', '#64748b', '-pointsize', '11', '-annotate', '+28+174', 'TOP KATEGORI PENGELUARAN BULAN INI',
  '-fill', '#0f172a', '-pointsize', '14', '-annotate', '+28+204', '1. Makanan & Minuman',
  '-fill', '#0f172a', '-pointsize', '14', '-annotate', '+465+204', 'Rp 980.000 (40%)',
  '-fill', '#0f172a', '-pointsize', '14', '-annotate', '+28+256', '2. Utilitas & Tagihan',
  '-fill', '#0f172a', '-pointsize', '14', '-annotate', '+465+256', 'Rp 735.000 (30%)',
  '-fill', '#0f172a', '-pointsize', '14', '-annotate', '+28+308', '3. Transportasi',
  '-fill', '#0f172a', '-pointsize', '14', '-annotate', '+465+308', 'Rp 490.000 (20%)',
  path.join(nodpiDir, 'widget_preview_analysis.png')
]);

fs.rmSync(tmpDir, { recursive: true, force: true });
console.log('Successfully generated all FinTrack Android icons, splash screens, and widget previews.');
