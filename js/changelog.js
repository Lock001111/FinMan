// ==================== FinTrack Version History & Changelog Engine ====================
// Menggabungkan riwayat versi yang benar-benar terpasang secara lokal pada perangkat,
// catatan rilis bawaan aplikasi, serta cache/metadata rilis GitHub (jika dikonfigurasi).

(function (global) {
  'use strict';

  const HISTORY_STORAGE_KEY = 'vf_app_version_history';
  const GITHUB_CACHE_KEY = 'vf_changelog_github_cache';
  const COLLAPSE_KEY = 'vf_setting_changelog_collapsed';
  const MAX_HISTORY_ITEMS = 60;
  const MAX_GITHUB_CACHE_ITEMS = 25;

  let activeFilter = 'all'; // 'all' | 'installed'
  let isFetchingGithub = false;
  let lastGithubFetchAt = 0;

  // Catatan perubahan bawaan (fallback offline yang selalu tersedia tanpa koneksi)
  const BUILTIN_CHANGELOG_ENTRIES = [
    {
      version: 'v1.5.13',
      date: '',
      title: 'Pengaturan Analisa, Mode Fokus Tren, Sinkronisasi Harian & Log Perubahan',
      notes: [
        'Menambahkan panel **Pengaturan Analisa** (default tertutup) yang menyatukan pencarian teks, filter transaksi (jenis, sumber dana, kategori, subkategori, kelas), dan Pengecualian Analisa — konsisten hingga perbandingan MoM/YoY, breakdown, tag, kalender, serta rincian tanggal/bulan.',
        'Menambahkan **mode fokus legend** (*solo / multi-pilih* dan reset otomatis saat semua tercoret) pada seluruh grafik tren termasuk Tren Tahunan di Dashboard.',
        'Menambahkan **sinkronisasi wajib pertama hari ini** dengan retry 5× jeda 5 detik, sinkronisasi senyap di latar belakang saat *idle* di System Tray, serta penundaan notifikasi hingga data mutakhir.',
        'Menambahkan **Log Perubahan Aplikasi** di Pengaturan & pop-up Update dengan penyaring catatan rilis agar perbedaan tiap versi tampil jelas.',
        'Memperbaiki pop-up **System Tray** yang sempat tertahan menampilkan logo saja setelah sinkronisasi latar belakang.'
      ].join('\n')
    },
    {
      version: 'v1.5.12',
      date: '',
      title: 'Penyempurnaan System Tray Windows & Pop-Up Pembaruan',
      notes: [
        'Memperbaiki ukuran pop-up **Catat Transaksi** dari System Tray agar tampil utuh tanpa terpotong scroll.',
        'Menambahkan splash logo FinTrack saat berpindah antar pop-up System Tray agar transisi lebih halus.',
        'Menyelaraskan privasi nominal **Lihat Saldo** dan **Lihat Tagihan** di System Tray langsung dengan pengaturan aplikasi utama.',
        'Memindahkan notifikasi in-app ke bawah menu bar pojok kanan atas dan merapikan tampilan catatan rilis GitHub.'
      ].join('\n')
    },
    {
      version: 'v1.5.11',
      date: '',
      title: 'Perbaikan Tata Letak Desktop & Stabilitas OAuth',
      notes: [
        'Mengembalikan title bar native Windows dengan sinkronisasi warna tema terang/gelap lewat DWM.',
        'Menggunakan alamat tetap `http://localhost:14200` agar sesi login Google Drive pada aplikasi Windows lebih stabil.'
      ].join('\n')
    },
    {
      version: 'v1.5.10',
      date: '',
      title: 'Aplikasi Windows Desktop (Tauri v2) & Auto-Updater',
      notes: [
        'Menambahkan dukungan penuh Windows Desktop dengan **System Tray**, **Autostart**, *Minimize to Tray*, dan notifikasi **Windows Toast**.',
        'Menambahkan pembaruan 1-klik dari GitHub Releases dengan fallback unduhan Schannel (`curl.exe`) serta dukungan elevasi UAC otomatis.'
      ].join('\n')
    },
    {
      version: 'v1.5.8',
      date: '',
      title: 'Integrasi Android Native, Widget & Notifikasi Lokal',
      notes: [
        'Menambahkan login Google native (Play Services), notifikasi lokal terjadwal real-time, widget layar utama, dan pemeriksa pembaruan APK otomatis.'
      ].join('\n')
    }
  ];

  function normalizeVersionTag(ver) {
    const raw = String(ver || '').trim();
    if (!raw) return '';
    const m = raw.match(/(\d+)\.(\d+)(?:\.(\d+))?/);
    if (!m) return raw.startsWith('v') ? raw : `v${raw}`;
    return `v${parseInt(m[1], 10)}.${parseInt(m[2], 10)}.${parseInt(m[3] || '0', 10)}`;
  }

  function parseSemverTupleLocal(ver) {
    const m = String(ver || '').match(/(\d+)\.(\d+)(?:\.(\d+))?/);
    if (!m) return null;
    return [parseInt(m[1], 10) || 0, parseInt(m[2], 10) || 0, parseInt(m[3] || '0', 10) || 0];
  }

  function compareVersionsDesc(a, b) {
    if (typeof compareSemver === 'function') {
      const cmp = compareSemver(a, b);
      if (cmp !== 0) return -cmp;
    } else {
      const pa = parseSemverTupleLocal(a);
      const pb = parseSemverTupleLocal(b);
      if (pa && pb) {
        for (let i = 0; i < 3; i++) {
          if (pa[i] !== pb[i]) return pb[i] - pa[i];
        }
      }
    }
    return String(b || '').localeCompare(String(a || ''));
  }

  function detectPlatformLabel() {
    try {
      if (typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.isTauriDesktopRuntime === 'function' && DesktopBridge.isTauriDesktopRuntime()) {
        return 'Windows Desktop';
      }
      if (typeof NativeBridge !== 'undefined' && typeof NativeBridge.isAndroidNative === 'function' && NativeBridge.isAndroidNative()) {
        return 'Android';
      }
    } catch (_) {}
    return 'Web / PWA';
  }

  async function detectCurrentVersionTag() {
    try {
      if (typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.isTauriDesktopRuntime === 'function' && DesktopBridge.isTauriDesktopRuntime()) {
        const info = await DesktopBridge.getDesktopInfo();
        if (info && info.version) return normalizeVersionTag(info.version);
      }
    } catch (_) {}
    if (typeof APP_VERSION !== 'undefined' && APP_VERSION) {
      return normalizeVersionTag(APP_VERSION);
    }
    try {
      const stored = localStorage.getItem('vf_installed_version') || '';
      if (stored) return normalizeVersionTag(stored);
    } catch (_) {}
    return 'v1.5.13';
  }

  function escapeTextHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatNotesSafe(rawText) {
    if (typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.formatReleaseNotesHtml === 'function') {
      return DesktopBridge.formatReleaseNotesHtml(rawText);
    }
    const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
    const blocks = [];
    let bullets = [];
    const flushBullets = () => {
      if (bullets.length > 0) {
        blocks.push(`<ul class="list-disc pl-4 space-y-1">${bullets.join('')}</ul>`);
        bullets = [];
      }
    };
    const inline = (s) => escapeTextHtml(s)
      .replace(/`([^`]+)`/g, '<code class="px-1 py-0.5 rounded bg-slate-200/80 text-slate-800 font-mono text-[10px]">$1</code>')
      .replace(/\*\*([^*]+?)\*\*/g, '<strong class="font-semibold text-slate-900">$1</strong>')
      .replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=$|[\s).,;:!?])/g, '$1<em>$2</em>')
      .replace(/\*\*/g, '');

    for (const rawLine of lines) {
      const t = rawLine.trim();
      if (!t) {
        flushBullets();
        continue;
      }
      const hm = t.match(/^#{1,4}\s+(.+)$/);
      if (hm) {
        flushBullets();
        blocks.push(`<div class="font-semibold text-slate-900 text-xs pt-1 first:pt-0">${inline(hm[1].trim())}</div>`);
        continue;
      }
      const bm = t.match(/^[-*•]\s+(.+)$/);
      if (bm) {
        bullets.push(`<li class="leading-relaxed">${inline(bm[1].trim())}</li>`);
        continue;
      }
      flushBullets();
      blocks.push(`<p class="leading-relaxed">${inline(t)}</p>`);
    }
    flushBullets();
    return blocks.join('');
  }

  function formatDateShort(isoOrStr) {
    if (!isoOrStr) return '';
    try {
      const dt = new Date(isoOrStr);
      if (Number.isNaN(dt.getTime())) return '';
      return dt.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch (_) {
      return '';
    }
  }

  function loadInstalledHistory() {
    try {
      const raw = JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter(item => item && item.version) : [];
    } catch (_) {
      return [];
    }
  }

  function saveInstalledHistory(list) {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify((list || []).slice(0, MAX_HISTORY_ITEMS)));
    } catch (_) {}
  }

  function loadGithubCache() {
    try {
      const raw = JSON.parse(localStorage.getItem(GITHUB_CACHE_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter(item => item && item.tagName) : [];
    } catch (_) {
      return [];
    }
  }

  function saveGithubCache(list) {
    try {
      localStorage.setItem(GITHUB_CACHE_KEY, JSON.stringify((list || []).slice(0, MAX_GITHUB_CACHE_ITEMS)));
    } catch (_) {}
  }

  function upsertGithubReleaseCache(releases) {
    if (!Array.isArray(releases) || releases.length === 0) return loadGithubCache();
    const map = new Map();
    for (const existing of loadGithubCache()) {
      const key = normalizeVersionTag(existing.tagName || existing.version);
      if (key) map.set(key, existing);
    }
    for (const rel of releases) {
      if (!rel) continue;
      const tag = normalizeVersionTag(rel.tagName || rel.tag_name || rel.version);
      if (!tag) continue;
      map.set(tag, {
        tagName: tag,
        version: tag.replace(/^v/, ''),
        releaseName: String(rel.releaseName || rel.name || tag),
        body: String(rel.body || ''),
        publishedAt: String(rel.publishedAt || rel.published_at || ''),
        htmlUrl: String(rel.htmlUrl || rel.html_url || '')
      });
    }
    const merged = Array.from(map.values()).sort((a, b) => compareVersionsDesc(a.tagName, b.tagName));
    saveGithubCache(merged);
    renderChangelogSettingsCard();
    if (isModalVisible('changelog-modal')) renderChangelogModalList();
    return merged;
  }

  function isModalVisible(id) {
    const el = document.getElementById(id);
    return Boolean(el && !el.classList.contains('hidden'));
  }

  async function recordInstalledVersion(versionOverride, platformOverride) {
    const version = normalizeVersionTag(versionOverride || await detectCurrentVersionTag());
    const platform = String(platformOverride || detectPlatformLabel());
    const nowIso = new Date().toISOString();
    const list = loadInstalledHistory();

    const existingIdx = list.findIndex(
      (item) => normalizeVersionTag(item.version) === version && String(item.platform || '') === platform
    );
    if (existingIdx === 0) {
      list[0].lastSeenAt = nowIso;
    } else if (existingIdx > 0) {
      const existing = list.splice(existingIdx, 1)[0];
      existing.lastSeenAt = nowIso;
      list.unshift(existing);
    } else {
      list.unshift({
        version,
        platform,
        installedAt: nowIso,
        lastSeenAt: nowIso
      });
    }

    saveInstalledHistory(list);
    return list;
  }

  function getConfiguredRepoSlug() {
    try {
      if (typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.getDesktopRepoSlug === 'function') {
        const s = DesktopBridge.getDesktopRepoSlug();
        if (s) return s;
      }
      if (typeof NativeBridge !== 'undefined' && typeof NativeBridge.getAndroidRepoSlug === 'function') {
        const s = NativeBridge.getAndroidRepoSlug();
        if (s) return s;
      }
      const desk = (localStorage.getItem('vf_desktop_github_repo') || '').trim();
      if (desk) return desk;
      return (localStorage.getItem('vf_android_github_repo') || '').trim();
    } catch (_) {
      return '';
    }
  }

  async function fetchGithubReleasesForChangelog(options = {}) {
    const repo = String(options.repo || getConfiguredRepoSlug() || '').trim();
    const force = Boolean(options.force);
    if (!repo || !repo.includes('/')) return loadGithubCache();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return loadGithubCache();
    if (isFetchingGithub) return loadGithubCache();
    if (!force && lastGithubFetchAt > 0 && Date.now() - lastGithubFetchAt < 5 * 60 * 1000) {
      return loadGithubCache();
    }

    isFetchingGithub = true;
    lastGithubFetchAt = Date.now();
    updateChangelogRefreshBtnState(true);
    try {
      const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=15`, {
        headers: { Accept: 'application/vnd.github+json' }
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (Array.isArray(data)) {
        const cleanList = data.filter(r => r && !r.draft && r.tag_name).map(r => ({
          tagName: r.tag_name,
          releaseName: r.name || r.tag_name,
          body: r.body || '',
          publishedAt: r.published_at || '',
          htmlUrl: r.html_url || ''
        }));
        return upsertGithubReleaseCache(cleanList);
      }
    } catch (err) {
      if (force && typeof showAppToast === 'function') {
        showAppToast('Gagal Memuat Rilis GitHub', String(err?.message || 'Periksa koneksi internet Anda.'), { tone: 'amber', duration: 3500 });
      }
    } finally {
      isFetchingGithub = false;
      updateChangelogRefreshBtnState(false);
    }
    return loadGithubCache();
  }

  function updateChangelogRefreshBtnState(loading) {
    const btn = document.getElementById('btn-changelog-refresh-gh');
    if (btn) {
      btn.disabled = Boolean(loading);
      const span = btn.querySelector('span');
      if (span) span.textContent = loading ? 'Memuat...' : 'Muat Ulang GitHub';
    }
    const cardBtn = document.getElementById('btn-setting-changelog-refresh');
    if (cardBtn) {
      cardBtn.disabled = Boolean(loading);
    }
  }

  function stripBoilerplateFromReleaseNotes(rawBody) {
    const raw = String(rawBody || '').replace(/\r\n/g, '\n');
    if (!raw.trim()) return '';

    const boilerplateLinePatterns = [
      /^#{1,3}\s*FinTrack\s+(Android|Windows Desktop)\s+v?\d+\.\d+/i,
      /^[-*•]?\s*Pembaruan\s+(Windows Desktop\s+)?versi\s+v?\d+\.\d+.*lihat ringkasan perubahan otomatis di bawah\)?\.?$/i,
      /^[-*•]\s*\*\*Unduh APK\*\*:/i,
      /^[-*•]\s*\*\*Package ID\*\*:/i,
      /^[-*•]\s*\*\*Mode Tanda Tangan\*\*:/i,
      /^[-*•]\s*\*\*Pembaruan In-Place\*\*:/i,
      /^[-*•]\s*Installer NSIS\s*\(\.exe\):/i,
      /^[-*•]\s*Installer MSI\s*\(\.msi\):/i,
      /^[-*•]\s*Pembaruan In-App:/i,
      /^\*\*Full Changelog\*\*:/i,
      /^<!--.*-->$/
    ];

    const keptLines = raw.split('\n').filter(line => {
      const trimmed = line.trim();
      if (!trimmed) return true;
      return !boilerplateLinePatterns.some(re => re.test(trimmed));
    });

    // Hapus heading "## What's Changed" bila tidak ada isi/poin di bawahnya
    const finalLines = [];
    for (let i = 0; i < keptLines.length; i++) {
      const trimmed = keptLines[i].trim();
      if (/^#{1,3}\s*What'?s Changed\s*$/i.test(trimmed)) {
        let hasContentBelow = false;
        for (let j = i + 1; j < keptLines.length; j++) {
          const next = keptLines[j].trim();
          if (/^#{1,3}\s+/.test(next)) break;
          if (next) {
            hasContentBelow = true;
            break;
          }
        }
        if (!hasContentBelow) continue;
      }
      finalLines.push(keptLines[i]);
    }

    const cleaned = finalLines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    // Anggap kosong bila tidak ada karakter informatif tersisa selain tanda baca/heading kosong
    const informative = cleaned.replace(/^#+\s*$/gm, '').replace(/[-*•_\s]/g, '');
    return informative.length >= 6 ? cleaned : '';
  }

  function isGenericReleaseTitle(title, verTag) {
    const t = String(title || '').trim();
    if (!t) return true;
    const norm = t.toLowerCase();
    const vNorm = String(verTag || '').toLowerCase();
    if (norm === vNorm || norm === vNorm.replace(/^v/, '')) return true;
    return /^fintrack(\s+(android|windows|desktop))?\s+v?\d+\.\d+/i.test(t);
  }

  function getMergedChangelogEntries() {
    const localHistory = loadInstalledHistory();
    const ghCache = loadGithubCache();
    const map = new Map();

    const ensureEntry = (rawVer) => {
      const ver = normalizeVersionTag(rawVer);
      if (!ver) return null;
      if (!map.has(ver)) {
        map.set(ver, {
          version: ver,
          title: '',
          notes: '',
          publishedAt: '',
          installedAt: '',
          platform: '',
          installedLocally: false,
          source: 'builtin',
          htmlUrl: ''
        });
      }
      return map.get(ver);
    };

    for (const b of BUILTIN_CHANGELOG_ENTRIES) {
      const entry = ensureEntry(b.version);
      if (!entry) continue;
      entry.title = b.title || '';
      entry.notes = b.notes || '';
      if (b.date) entry.publishedAt = b.date;
      entry.source = 'builtin';
    }

    for (const gh of ghCache) {
      const entry = ensureEntry(gh.tagName || gh.version);
      if (!entry) continue;
      const cleanBody = stripBoilerplateFromReleaseNotes(gh.body);
      const hasBuiltinNotes = Boolean(entry.notes && entry.source === 'builtin');
      // Jangan timpa catatan bawaan yang spesifik bila isi rilis GitHub hanya template otomatis
      if (cleanBody) {
        entry.notes = cleanBody;
      } else if (!hasBuiltinNotes) {
        entry.notes = '';
      }
      if (gh.releaseName && (!entry.title || !isGenericReleaseTitle(gh.releaseName, entry.version))) {
        if (!isGenericReleaseTitle(gh.releaseName, entry.version)) {
          entry.title = gh.releaseName;
        } else if (!entry.title) {
          entry.title = `Rilis ${entry.version}`;
        }
      }
      if (gh.publishedAt) entry.publishedAt = gh.publishedAt;
      if (gh.htmlUrl) entry.htmlUrl = gh.htmlUrl;
      entry.source = entry.source === 'builtin' ? 'github_merged' : 'github';
    }

    for (const loc of localHistory) {
      const entry = ensureEntry(loc.version);
      if (!entry) continue;
      entry.installedLocally = true;
      if (!entry.installedAt || loc.installedAt < entry.installedAt) {
        entry.installedAt = loc.installedAt || '';
      }
      entry.platform = loc.platform || entry.platform || detectPlatformLabel();
    }

    for (const entry of map.values()) {
      if (!entry.title) {
        entry.title = entry.installedLocally ? `Versi ${entry.version}` : `Rilis ${entry.version}`;
      }
      if (!entry.notes) {
        const platText = entry.platform ? ` (${entry.platform})` : '';
        entry.notes = entry.htmlUrl
          ? `Rilis pemeliharaan ${entry.version}${platText} belum menyertakan ringkasan perubahan khusus. Ketuk tautan **GitHub** untuk melihat rincian commit/rilis.`
          : `Versi ${entry.version}${platText} tercatat tanpa catatan perubahan khusus pada rilis ini. Muat ulang dari GitHub untuk mengambil ringkasan terbaru.`;
      }
    }

    return Array.from(map.values()).sort((a, b) => compareVersionsDesc(a.version, b.version));
  }

  function renderChangelogEntryRow(entry, isCurrent, compact) {
    const metaParts = [];
    const dateLabel = formatDateShort(entry.installedAt || entry.publishedAt);
    if (dateLabel) metaParts.push(dateLabel);
    if (entry.platform) metaParts.push(entry.platform);
    if (isCurrent) {
      metaParts.push('Terpasang saat ini');
    } else if (entry.installedLocally) {
      metaParts.push('Pernah terpasang');
    } else if (entry.source === 'github' || entry.source === 'github_merged') {
      metaParts.push('GitHub Release');
    } else {
      metaParts.push('Catatan bawaan');
    }

    const linkHtml = (!compact && entry.htmlUrl)
      ? `<button type="button" onclick="ChangelogEngine.openExternalUrl('${escapeTextHtml(entry.htmlUrl)}')" class="text-[11px] font-medium text-emerald-700 hover:text-emerald-800 hover:underline whitespace-nowrap shrink-0">GitHub</button>`
      : '';

    return `
      <div class="py-3 first:pt-0 last:pb-0 space-y-1.5 min-w-0">
        <div class="flex items-baseline justify-between gap-2 min-w-0">
          <div class="min-w-0 flex-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span class="font-mono tabular-nums text-xs font-semibold ${isCurrent ? 'text-emerald-700' : 'text-slate-900'}">${escapeTextHtml(entry.version)}</span>
            ${entry.title ? `<span class="text-xs font-semibold text-slate-800 break-words">${escapeTextHtml(entry.title)}</span>` : ''}
          </div>
          ${linkHtml}
        </div>
        <div class="text-[11px] text-slate-500 tabular-nums">${escapeTextHtml(metaParts.join(' · '))}</div>
        <div class="text-[11.5px] text-slate-600 space-y-1 leading-relaxed break-words [overflow-wrap:anywhere] ${compact ? 'line-clamp-3' : ''}">
          ${formatNotesSafe(entry.notes)}
        </div>
      </div>
    `;
  }

  async function renderChangelogSettingsCard() {
    const verLabelEl = document.getElementById('changelog-current-version-label');
    const summaryEl = document.getElementById('changelog-settings-summary');
    const listEl = document.getElementById('changelog-settings-preview');
    if (!verLabelEl && !summaryEl && !listEl) return;

    const currentVer = await detectCurrentVersionTag();
    const platform = detectPlatformLabel();
    const localHistory = loadInstalledHistory();
    const currentRecord = localHistory.find(i => normalizeVersionTag(i.version) === currentVer);
    const installDate = currentRecord ? formatDateShort(currentRecord.installedAt) : '';

    if (verLabelEl) verLabelEl.textContent = currentVer;
    if (summaryEl) {
      const parts = [currentVer, platform];
      if (installDate) parts.push(`Terpasang ${installDate}`);
      parts.push(`${localHistory.length} versi tercatat lokal`);
      summaryEl.textContent = parts.join(' · ');
    }

    if (listEl) {
      const entries = getMergedChangelogEntries().slice(0, 3);
      if (entries.length === 0) {
        listEl.innerHTML = `<div class="py-3 text-xs text-slate-500">Belum ada riwayat perubahan tercatat.</div>`;
      } else {
        listEl.innerHTML = entries.map((e, i) =>
          renderChangelogEntryRow(e, normalizeVersionTag(e.version) === currentVer || (i === 0 && !currentRecord), true)
        ).join('');
      }
    }
  }

  async function renderChangelogModalList() {
    const listEl = document.getElementById('changelog-modal-list');
    const subtitleEl = document.getElementById('changelog-modal-subtitle');
    const tabAll = document.getElementById('btn-changelog-filter-all');
    const tabLocal = document.getElementById('btn-changelog-filter-local');
    const ghBtn = document.getElementById('btn-changelog-refresh-gh');
    if (!listEl) return;

    const currentVer = await detectCurrentVersionTag();
    const platform = detectPlatformLabel();
    const repo = getConfiguredRepoSlug();
    if (subtitleEl) {
      subtitleEl.textContent = `${currentVer} · ${platform}${repo ? ` · ${repo}` : ''}`;
    }
    if (ghBtn) {
      ghBtn.classList.toggle('hidden', !repo);
    }

    if (tabAll && tabLocal) {
      const activeCls = 'bg-slate-900 text-white border-slate-900';
      const idleCls = 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50';
      tabAll.className = `h-8 px-3 rounded-lg border text-xs font-medium transition whitespace-nowrap ${activeFilter === 'all' ? activeCls : idleCls}`;
      tabLocal.className = `h-8 px-3 rounded-lg border text-xs font-medium transition whitespace-nowrap ${activeFilter === 'installed' ? activeCls : idleCls}`;
    }

    let entries = getMergedChangelogEntries();
    if (activeFilter === 'installed') {
      entries = entries.filter(e => e.installedLocally);
    }

    if (entries.length === 0) {
      listEl.innerHTML = `
        <div class="py-10 text-center text-xs text-slate-500">
          ${activeFilter === 'installed'
            ? 'Belum ada riwayat versi yang tercatat di perangkat ini.'
            : 'Belum ada catatan perubahan yang tersedia.'}
        </div>
      `;
      return;
    }

    listEl.innerHTML = entries.map(e =>
      renderChangelogEntryRow(e, normalizeVersionTag(e.version) === currentVer, false)
    ).join('');
  }

  function setChangelogFilter(filter) {
    activeFilter = filter === 'installed' ? 'installed' : 'all';
    renderChangelogModalList();
  }

  async function openChangelogModal(options = {}) {
    if (options.filter === 'installed' || options.filter === 'all') {
      activeFilter = options.filter;
    }
    await renderChangelogModalList();
    if (typeof openModal === 'function') {
      openModal('changelog-modal');
    } else {
      const modal = document.getElementById('changelog-modal');
      if (modal) modal.classList.remove('hidden');
    }
    if (typeof lucide !== 'undefined') lucide.createIcons({ root: document.getElementById('changelog-modal') });
    if (getConfiguredRepoSlug() && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
      fetchGithubReleasesForChangelog({ force: false }).catch(() => {});
    }
  }

  function openExternalUrl(url) {
    if (!url) return;
    if (typeof DesktopBridge !== 'undefined' && typeof DesktopBridge.openDesktopExternalUrl === 'function') {
      DesktopBridge.openDesktopExternalUrl(url);
      return;
    }
    try {
      const a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
    } catch (_) {}
  }

  function applyCollapseUI() {
    const body = document.getElementById('setting-changelog-body');
    const icon = document.getElementById('icon-chevron-changelog-setting');
    const collapsed = (() => {
      try { return localStorage.getItem(COLLAPSE_KEY) === 'true'; } catch (_) { return false; }
    })();
    if (body) body.classList.toggle('hidden', collapsed);
    if (icon) icon.style.transform = collapsed ? 'rotate(180deg)' : 'rotate(0deg)';
  }

  function toggleCollapse() {
    try {
      const cur = localStorage.getItem(COLLAPSE_KEY) === 'true';
      localStorage.setItem(COLLAPSE_KEY, cur ? 'false' : 'true');
    } catch (_) {}
    applyCollapseUI();
  }

  async function init() {
    await recordInstalledVersion();
    applyCollapseUI();
    await renderChangelogSettingsCard();
    if (getConfiguredRepoSlug() && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
      setTimeout(() => {
        fetchGithubReleasesForChangelog({ force: false }).catch(() => {});
      }, 6500);
    }
  }

  global.ChangelogEngine = {
    init,
    recordInstalledVersion,
    loadInstalledHistory,
    getMergedChangelogEntries,
    stripBoilerplateFromReleaseNotes,
    upsertGithubReleaseCache,
    fetchGithubReleasesForChangelog,
    renderChangelogSettingsCard,
    renderChangelogModalList,
    setChangelogFilter,
    openChangelogModal,
    openExternalUrl,
    toggleCollapse,
    applyCollapseUI
  };
})(typeof window !== 'undefined' ? window : globalThis);
