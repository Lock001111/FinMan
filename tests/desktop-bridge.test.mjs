import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function readText(...segments) {
  return fs.readFileSync(path.join(rootDir, ...segments), 'utf8').replace(/\r\n/g, '\n');
}

function assertBundledAssetSynced(rel) {
  const srcNormalized = readText(rel);
  const wwwPath = path.join(rootDir, 'www', rel);
  if (fs.existsSync(wwwPath)) {
    const wwwNormalized = readText('www', rel);
    assert.equal(wwwNormalized, srcNormalized, `Bundled web asset www/${rel} must match root source`);
  }
  const isCi = process.env.GITHUB_ACTIONS === 'true' || process.env.CI === 'true';
  const androidPath = path.join(rootDir, 'android', 'app', 'src', 'main', 'assets', 'public', rel);
  if (!isCi && fs.existsSync(androidPath)) {
    const androidNormalized = readText('android', 'app', 'src', 'main', 'assets', 'public', rel);
    assert.equal(androidNormalized, srcNormalized, `Android web asset ${rel} must be synced with root source`);
  }
}

function loadDesktopBridgeInContext(windowMock) {
  const code = readText('js', 'desktop-bridge.js');
  const ctx = vm.createContext({
    window: windowMock,
    globalThis: windowMock,
    document: {
      getElementById: () => null,
      documentElement: { classList: { add() {} } },
      body: { classList: { add() {} } }
    },
    localStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {}
    },
    console,
    setTimeout,
    clearTimeout,
    fetch: async () => ({ ok: false, status: 500 })
  });
  vm.runInContext(code, ctx);
  return ctx.window;
}

test('isTauriDesktopRuntime() returns false outside Tauri and true inside Tauri v2', () => {
  const webWin = {};
  loadDesktopBridgeInContext(webWin);
  assert.equal(webWin.isTauriDesktopRuntime(), false);
  assert.equal(webWin.DesktopBridge.isTauriDesktopRuntime(), false);

  const tauriWin = { __TAURI_INTERNALS__: { invoke: async () => ({}) } };
  loadDesktopBridgeInContext(tauriWin);
  assert.equal(tauriWin.isTauriDesktopRuntime(), true);
  assert.equal(tauriWin.DesktopBridge.isTauriDesktopRuntime(), true);
});

test('package.json, src-tauri/tauri.conf.json, and src-tauri/Cargo.toml versions match exactly', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const tauriConf = JSON.parse(fs.readFileSync(path.join(rootDir, 'src-tauri', 'tauri.conf.json'), 'utf8'));
  const cargoToml = fs.readFileSync(path.join(rootDir, 'src-tauri', 'Cargo.toml'), 'utf8');
  const cargoMatch = cargoToml.match(/\[package\][\s\S]*?^version\s*=\s*"([^"]+)"/m);

  assert.ok(cargoMatch, 'Cargo.toml must declare [package].version');
  assert.equal(tauriConf.version, pkg.version, 'tauri.conf.json version must match package.json');
  assert.equal(cargoMatch[1], pkg.version, 'Cargo.toml version must match package.json');
});

test('src-tauri/capabilities/default.json uses explicit autostart permissions without wildcards', () => {
  const cap = JSON.parse(fs.readFileSync(path.join(rootDir, 'src-tauri', 'capabilities', 'default.json'), 'utf8'));
  assert.ok(Array.isArray(cap.permissions), 'permissions must be an array');
  for (const required of [
    'core:default',
    'notification:default',
    'opener:default',
    'autostart:allow-enable',
    'autostart:allow-disable',
    'autostart:allow-is-enabled'
  ]) {
    assert.ok(cap.permissions.includes(required), `Missing required permission: ${required}`);
  }
  assert.ok(!cap.permissions.some(p => String(p).includes('autostart:default')), 'Must not use autostart:default wildcard');
  assert.ok(!cap.permissions.some(p => String(p).includes('*')), 'Must not use wildcard permissions');
});

test('tauri.conf.json enables global Tauri, NSIS/MSI bundles, and installMode both', () => {
  const conf = JSON.parse(fs.readFileSync(path.join(rootDir, 'src-tauri', 'tauri.conf.json'), 'utf8'));
  assert.equal(conf.app?.withGlobalTauri, true);
  assert.equal(conf.bundle?.active, true);
  assert.deepEqual(conf.bundle?.targets, ['nsis', 'msi']);
  assert.equal(conf.bundle?.windows?.nsis?.installMode, 'both');
});

test('src-tauri/src/lib.rs contains required Windows anti-error safeguards', () => {
  const rs = fs.readFileSync(path.join(rootDir, 'src-tauri', 'src', 'lib.rs'), 'utf8');
  assert.ok(rs.includes('.disable_drag_drop_handler()'), 'Must disable drag-drop handler for WebView2');
  assert.ok(rs.includes('.on_new_window('), 'Must intercept OAuth popups via on_new_window');
  assert.ok(rs.includes('0x0800_0000'), 'Must hide Windows console windows via CREATE_NO_WINDOW');
  assert.ok(rs.includes('curl.exe'), 'Must include Windows Schannel curl.exe fallback');
  assert.ok(rs.includes('-Verb RunAs'), 'Must elevate installer/restart via PowerShell RunAs');
  assert.ok(rs.includes('#[cfg(target_os = "windows")]'), 'Must cfg-gate Windows helpers');
  assert.ok(rs.includes('window-state.json'), 'Must persist maximized window state');
});

test('all required Tauri icons exist in src-tauri/icons/', () => {
  for (const name of ['32x32.png', '128x128.png', '128x128@2x.png', 'icon.png', 'icon.ico']) {
    const p = path.join(rootDir, 'src-tauri', 'icons', name);
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 0, `Missing or empty icon: ${name}`);
  }
});

test('desktop OAuth uses fixed http://localhost:14200 via tauri-plugin-localhost', () => {
  const cargoToml = fs.readFileSync(path.join(rootDir, 'src-tauri', 'Cargo.toml'), 'utf8');
  const cap = JSON.parse(fs.readFileSync(path.join(rootDir, 'src-tauri', 'capabilities', 'default.json'), 'utf8'));
  const rs = fs.readFileSync(path.join(rootDir, 'src-tauri', 'src', 'lib.rs'), 'utf8');
  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const cloudSync = fs.readFileSync(path.join(rootDir, 'js', 'cloud-sync.js'), 'utf8');
  const appLock = fs.readFileSync(path.join(rootDir, 'js', 'applock-fs.js'), 'utf8');

  assert.ok(cargoToml.includes('tauri-plugin-localhost = "2"'), 'Cargo.toml must include tauri-plugin-localhost');
  assert.ok(cap.remote?.urls?.includes('http://localhost:14200'), 'capabilities must allow http://localhost:14200');
  assert.ok(cap.remote?.urls?.includes('http://localhost:14200/*'), 'capabilities must allow http://localhost:14200/*');
  assert.ok(rs.includes('LOCALHOST_PORT: u16 = 14200'), 'lib.rs must define LOCALHOST_PORT = 14200');
  assert.ok(rs.includes('tauri_plugin_localhost::Builder::new(LOCALHOST_PORT)'), 'lib.rs must register tauri-plugin-localhost');
  assert.ok(html.includes('http://localhost:14200'), 'index.html must mention http://localhost:14200');
  assert.ok(!cloudSync.includes('tauri.localhost'), 'cloud-sync.js must not instruct adding tauri.localhost');
  assert.ok(!appLock.includes('tauri.localhost'), 'applock-fs.js must not instruct adding tauri.localhost');
});

test('all custom Tauri commands are registered in build.rs AppManifest and capabilities ACL', () => {
  const buildRs = fs.readFileSync(path.join(rootDir, 'src-tauri', 'build.rs'), 'utf8');
  const cap = JSON.parse(fs.readFileSync(path.join(rootDir, 'src-tauri', 'capabilities', 'default.json'), 'utf8'));
  const tauriConf = JSON.parse(fs.readFileSync(path.join(rootDir, 'src-tauri', 'tauri.conf.json'), 'utf8'));
  const rs = fs.readFileSync(path.join(rootDir, 'src-tauri', 'src', 'lib.rs'), 'utf8');
  const wf = fs.readFileSync(path.join(rootDir, '.github', 'workflows', 'windows-tauri.yml'), 'utf8');

  const commands = [
    'get_desktop_info',
    'get_autostart_enabled',
    'set_autostart_enabled',
    'get_minimize_to_tray',
    'set_minimize_to_tray',
    'set_window_theme',
    'check_github_release',
    'download_and_install_update',
    'open_installer_folder',
    'restart_desktop_as_admin',
    'send_desktop_notification',
    'open_external_url',
    'open_tray_popup',
    'close_current_window',
    'win_minimize',
    'win_toggle_maximize',
    'win_is_maximized',
    'win_close',
    'notify_main_data_changed',
    'get_main_window_visible',
    'broadcast_daily_sync_state',
    'show_main_window',
    'tray_popup_ready',
    'desktop_oauth_status',
    'desktop_oauth_sign_in',
    'desktop_oauth_get_access_token',
    'desktop_oauth_sign_out'
  ];

  for (const cmd of commands) {
    const perm = `allow-${cmd.replaceAll('_', '-')}`;
    assert.ok(buildRs.includes(`"${cmd}"`), `build.rs AppManifest missing command: ${cmd}`);
    assert.ok(cap.permissions.includes(perm), `capabilities/default.json missing ${perm}`);
  }
  assert.ok(cap.windows.includes('tray-popup') && cap.windows.includes('update'));
  assert.ok(cap.permissions.includes('core:window:allow-start-dragging'));
  assert.ok(!fs.existsSync(path.join(rootDir, 'tray-popup.html')), 'Old tabbed tray-popup.html must be removed');
  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const bridgeJs = fs.readFileSync(path.join(rootDir, 'js', 'desktop-bridge.js'), 'utf8');
  assert.ok(html.includes('id="tray-popup-splash"'), 'index.html must include FinTrack tray splash screen');
  assert.ok(html.includes('id="tray-bills-panel"'), 'index.html must include standalone tray-bills-panel');
  assert.ok(html.includes('id="tray-balances-panel"'), 'index.html must include standalone tray-balances-panel');
  assert.ok(!html.includes('toggleTrayBalancesPrivacy') && !html.includes('toggleTrayBillsPrivacy'), 'Tray popups must follow main app visibility without extra eye toggle buttons');
  assert.ok(!bridgeJs.includes('toggleTrayBalancesPrivacy') && !bridgeJs.includes('toggleTrayBillsPrivacy'), 'DesktopBridge must use main app visibility settings instead of separate tray toggles');
  assert.ok(bridgeJs.includes("localStorage.getItem('vf_ui_prefs')") && bridgeJs.includes("localStorage.getItem('vf_nw_hidden')") && bridgeJs.includes("localStorage.getItem('vf_bills_hidden')"), 'DesktopBridge must reload privacy preferences from localStorage');
  assert.ok(!html.includes('id="ft-desktop-titlebar"'), 'Custom frameless titlebar must be removed in favor of native Windows titlebar');
  assert.equal(tauriConf.bundle?.windows?.nsis?.installerIcon, 'icons/icon.ico');
  assert.ok(rs.includes('PredefinedMenuItem::separator'), 'Tray menu must include separator before Exit');
  assert.ok(rs.includes('"Lihat Tagihan"'), 'Tray menu must include Lihat Tagihan item');
  assert.ok(!rs.includes('.decorations(false)'), 'Windows must restore standard native title bar');
  assert.ok(rs.includes('tray-mode=standby'), 'Tray popup must pre-warm index.html?tray-mode=standby');
  assert.ok(rs.includes('fintrack-tray-show-view'), 'Tray popup must emit fintrack-tray-show-view');
  assert.ok(rs.includes('reveal_tray_popup'), 'Tray popup must defer reveal until rendered view ACK');
  assert.ok(rs.includes('matches!(kind, "quick-add" | "balances" | "bills" | "update")'), 'Update popup must open inside standalone tray-popup window without showing main window');
  assert.ok(html.includes('html.ft-tray-update #desktop-update-modal'), 'index.html must include standalone CSS layout for tray update popup');
  assert.ok(bridgeJs.includes('vf_pending_desktop_update') && bridgeJs.includes("openTrayPopup('update')"), 'DesktopBridge must pass pending update state to standalone tray update popup');
  assert.ok(rs.includes("'/S'"), 'Updater must run NSIS silent in-place install with /S');
  assert.ok(rs.includes('TrayIconEvent::DoubleClick'), 'Tray must open main window on double-click');
  assert.ok(!rs.includes('"Buka FinTrack"'), 'Tray must not include Buka FinTrack item');
  assert.ok(rs.includes('DwmSetWindowAttribute'), 'Must sync Windows title bar color via DWM');
  assert.ok(rs.includes('390.0, 476.0') && rs.includes('442.0, 494.0') && rs.includes('700.0, 532.0') && rs.includes('540.0, 500.0'), 'Tray popup windows must use compact standalone dimensions including update popup');
  assert.ok(html.includes('bg-slate-100/95 border-b-2 border-emerald-500/85'), 'Main header must use soft Slate-100 background with emerald bottom accent');
  assert.ok(html.includes('calc(env(safe-area-inset-top, 0px) + 4.625rem) !important'), 'In-app toast stack must sit cleanly below main header across all breakpoints');
  assert.ok(html.includes('html.ft-tray-popup #app-toast-stack'), 'Tray popups must override toast stack top offset');
  assert.ok(html.includes('id="desktop-update-uac-info"'), 'Update modal must conditionally toggle silent-update info box');
  assert.ok(rs.includes('fintrack-system-wake') && rs.includes('fintrack-main-visibility'), 'Rust backend must emit sleep/wake and main window visibility events');
  assert.ok(wf.includes('workflow_run:'), 'Windows workflow must chain after Android release workflow');
});

test('DesktopBridge.formatReleaseNotesHtml renders Markdown cleanly without raw asterisks or XSS', () => {
  const win = {};
  loadDesktopBridgeInContext(win);
  const formatted = win.DesktopBridge.formatReleaseNotesHtml(
    '### Apa yang Baru\n- **Perbaikan**: tombol & `update`\n- Hapus <script>alert(1)</script> mentah'
  );
  assert.ok(!formatted.includes('**'), 'Rendered release notes must not leave raw ** markers');
  assert.ok(formatted.includes('<strong class="font-bold text-slate-900">Perbaikan</strong>'));
  assert.ok(formatted.includes('<ul class="list-disc'));
  assert.ok(formatted.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

test('Daily mandatory sync gate, 5x5s retry policy, notification gate, and ChangelogEngine are wired across platforms', () => {
  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const cloudSync = fs.readFileSync(path.join(rootDir, 'js', 'cloud-sync.js'), 'utf8');
  const reminders = fs.readFileSync(path.join(rootDir, 'js', 'reminders.js'), 'utf8');
  const sw = fs.readFileSync(path.join(rootDir, 'sw.js'), 'utf8');
  const changelog = fs.readFileSync(path.join(rootDir, 'js', 'changelog.js'), 'utf8');
  const exclusions = fs.readFileSync(path.join(rootDir, 'js', 'exclusions.js'), 'utf8');
  const androidWf = fs.readFileSync(path.join(rootDir, '.github', 'workflows', 'android-release.yml'), 'utf8');
  const winWf = fs.readFileSync(path.join(rootDir, '.github', 'workflows', 'windows-tauri.yml'), 'utf8');

  assert.ok(cloudSync.includes('DAILY_SYNC_MAX_RETRIES = 5'), 'Must retry up to 5 times');
  assert.ok(cloudSync.includes('DAILY_SYNC_RETRY_DELAY_MS = 5000'), 'Must wait 5 seconds between retries');
  assert.ok(cloudSync.includes('isAppVisiblyOpenForDailySync()'), 'Must hide loading overlay when app is idle in System Tray');
  assert.ok(reminders.includes('isDailySyncBlockedForNotifications()'), 'Reminders must wait for daily sync gate');
  assert.ok(html.includes('id="daily-sync-overlay"'), 'index.html must include daily sync loading screen');
  assert.ok(html.includes('id="setting-changelog-card"'), 'index.html must include Settings changelog card');
  assert.ok(html.includes('id="btn-desktop-update-changelog"'), 'Update modal must include Log Perubahan button');
  assert.ok(html.includes('id="changelog-modal"'), 'index.html must include full changelog modal');
  assert.ok(sw.includes('./js/changelog.js'), 'sw.js must precache changelog.js');
  assert.ok(exclusions.includes("id: 'changelog_history'"), 'Settings layout must register changelog_history');
  assert.ok(changelog.includes('vf_app_version_history') && changelog.includes('BUILTIN_CHANGELOG_ENTRIES'), 'ChangelogEngine must merge local history with built-in release notes');
  assert.ok(fs.existsSync(path.join(rootDir, 'scripts', 'generate-release-notes.mjs')), 'Release notes generator script must exist');
  assert.ok(androidWf.includes('scripts/generate-release-notes.mjs') && !androidWf.includes('lihat ringkasan perubahan otomatis di bawah'), 'Android workflow must generate real release notes');
  assert.ok(winWf.includes('scripts/generate-release-notes.mjs') && !winWf.includes('lihat ringkasan perubahan otomatis di bawah'), 'Windows workflow must generate real release notes');

  const clWin = {};
  const clCtx = vm.createContext({ window: clWin, globalThis: clWin, document: { getElementById: () => null }, localStorage: { getItem: () => null, setItem: () => {} }, console, setTimeout, clearTimeout });
  vm.runInContext(changelog, clCtx);
  const strippedLegacy = clWin.ChangelogEngine.stripBoilerplateFromReleaseNotes(
    "## FinTrack Android v1.5.22 (versionCode: `10522`)\n\n- Pembaruan versi v1.5.22 (lihat ringkasan perubahan otomatis di bawah).\n\n## What's Changed\n"
  );
  assert.equal(strippedLegacy, '', 'Legacy empty placeholder release note must be stripped completely');
});

test('System audit safeguards: SW precache, sync modal flush, single desktop refresh path, 7-day native desktop session, and Android notification deep-link', () => {
  const sw = fs.readFileSync(path.join(rootDir, 'sw.js'), 'utf8');
  const cloudSync = fs.readFileSync(path.join(rootDir, 'js', 'cloud-sync.js'), 'utf8');
  const appInit = fs.readFileSync(path.join(rootDir, 'js', 'app-init.js'), 'utf8');
  const mainAct = fs.readFileSync(path.join(rootDir, 'android', 'app', 'src', 'main', 'java', 'com', 'fintrack', 'finance', 'MainActivity.java'), 'utf8');
  const notifHelper = fs.readFileSync(path.join(rootDir, 'android', 'app', 'src', 'main', 'java', 'com', 'fintrack', 'finance', 'NativeNotificationHelper.java'), 'utf8');

  assert.ok(sw.includes('./js/desktop-bridge.js'), 'sw.js must precache desktop-bridge.js for offline PWA');

  const manualFlushMatch = cloudSync.match(/async function triggerManualFlushFromSyncModal\(\) \{[\s\S]*?\n\}/);
  assert.ok(manualFlushMatch, 'triggerManualFlushFromSyncModal must exist');
  assert.ok(!manualFlushMatch[0].includes('shouldForceAccountChooser'), 'triggerManualFlushFromSyncModal must not contain broken copy-pasted desktopOAuthSignIn logic');

  const ensureValidMatch = cloudSync.match(/async function ensureValidGdriveToken\([\s\S]*?\n\}/);
  assert.ok(ensureValidMatch, 'ensureValidGdriveToken must exist');
  const desktopBranchCount = (ensureValidMatch[0].match(/if \(isDesktopNativeCloudAuth\(\)\)/g) || []).length;
  assert.equal(desktopBranchCount, 1, 'ensureValidGdriveToken must have exactly one isDesktopNativeCloudAuth() branch');

  assert.ok(cloudSync.includes('function isCloudAuthSessionActive()'), 'cloud-sync.js must define isCloudAuthSessionActive()');
  assert.ok(cloudSync.includes('return autoPullFromCloud(isInitial, 1, options);'), '401 retry inside autoPullFromCloud must preserve options');
  assert.ok(cloudSync.includes('enterTrayWaitForNetworkDailySync') && cloudSync.includes('postWakeTraySyncPending'), 'cloud-sync.js must defer tray notifications until network & cloud pull succeed');
  assert.ok(appInit.includes('isWindowForegroundActive()'), 'app-init.js must use true desktop/DOM visibility for tray vs foreground sync intervals');
  assert.ok(appInit.includes("lastAutoPullOutcome === 'offline' || lastAutoPullOutcome === 'network_error'"), '5m tray loop must skip notifications when cloud pull failed due to offline/network error');
  assert.ok(mainAct.includes('getStringExtra("fintrack_tab")'), 'MainActivity must read fintrack_tab extra from native notifications');
  assert.ok(!notifHelper.includes('WidgetDataStore.setLaunchTab(context, launchTab)'), 'Posting notifications must not overwrite launcher launchTab before user tap');
});

test('Desktop OAuth secret validation, DPAPI connection indicator, and automatic device detection/disabling', () => {
  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const coreHelpers = fs.readFileSync(path.join(rootDir, 'js', 'core-helpers.js'), 'utf8');
  const cloudSync = fs.readFileSync(path.join(rootDir, 'js', 'cloud-sync.js'), 'utf8');
  const nativeBridge = fs.readFileSync(path.join(rootDir, 'js', 'native-bridge.js'), 'utf8');
  const desktopBridge = fs.readFileSync(path.join(rootDir, 'js', 'desktop-bridge.js'), 'utf8');
  const settingsAccounts = fs.readFileSync(path.join(rootDir, 'js', 'settings-accounts.js'), 'utf8');
  const pwaNumpad = fs.readFileSync(path.join(rootDir, 'js', 'pwa-numpad.js'), 'utf8');

  assert.ok(html.includes('id="gdrive-desktop-auth-badge"'), 'index.html must include gdrive-desktop-auth-badge indicator');
  assert.ok(html.includes('id="btn-gdrive-desktop-activate"') && html.includes('oninput="onGdriveDesktopSecretInput()"'), 'index.html must include #btn-gdrive-desktop-activate and #gdrive-client-secret live input handler');
  assert.ok(html.includes('id="settings-active-device-indicator"'), 'index.html must include settings-active-device-indicator badge');
  assert.ok(html.includes('id="btn-android-sync-widget-header"') && html.includes('id="btn-android-sync-widget"') && html.includes('id="btn-android-check-update"'), 'Android settings buttons must have stable IDs');
  assert.ok(html.includes('id="btn-desktop-check-update"'), 'Desktop update check button must have stable ID');

  assert.ok(cloudSync.includes('Terkoneksi · DPAPI Tray Aktif') && cloudSync.includes('Terhubung · Tray Auto-Sync') && cloudSync.includes('async function activateDesktopNativeOAuth()'), 'cloud-sync.js must show DPAPI tray indicators and expose activateDesktopNativeOAuth()');
  assert.ok(settingsAccounts.includes('function renderSettingsDeviceIndicator()'), 'settings-accounts.js must render active device indicator');
  assert.ok(nativeBridge.includes('el.disabled = !native'), 'native-bridge.js must disable all Android settings controls when not on Android APK');
  assert.ok(desktopBridge.includes('el.disabled = !isDesktop'), 'desktop-bridge.js must disable all Windows Desktop settings controls when not on Windows Desktop');
  assert.ok(pwaNumpad.includes('if (isRunningTauriDesktop())') && pwaNumpad.includes('!isRunningNativeAndroid() && !isRunningTauriDesktop()'), 'pwa-numpad.js must skip web Service Worker update checks on Tauri Windows Desktop');

  // Execute validateDesktopOAuthCredentials in VM
  const valMatch = cloudSync.match(/function validateDesktopOAuthCredentials\([\s\S]*?\n\}/);
  assert.ok(valMatch, 'validateDesktopOAuthCredentials must exist in cloud-sync.js');
  const csCtx = vm.createContext({});
  vm.runInContext(valMatch[0], csCtx);
  const clientIdAsSecret = csCtx.validateDesktopOAuthCredentials('12345.apps.googleusercontent.com', '12345.apps.googleusercontent.com');
  assert.equal(clientIdAsSecret.ok, false, 'Must reject Client ID pasted into Client Secret');
  const otherClientIdAsSecret = csCtx.validateDesktopOAuthCredentials('12345.apps.googleusercontent.com', '99999.apps.googleusercontent.com');
  assert.equal(otherClientIdAsSecret.ok, false, 'Must reject any .apps.googleusercontent.com value in Client Secret');
  const swappedId = csCtx.validateDesktopOAuthCredentials('GOCSPX-abc123', 'GOCSPX-abc123');
  assert.equal(swappedId.ok, false, 'Must reject GOCSPX secret pasted into Client ID');
  const validPair = csCtx.validateDesktopOAuthCredentials('12345.apps.googleusercontent.com', 'GOCSPX-real-secret');
  assert.equal(validPair.ok, true, 'Must accept valid Desktop Client ID and GOCSPX Client Secret');

  // Execute getFinTrackRuntimeProfile in VM across Web, Android, and Windows Desktop
  const rtMatch = coreHelpers.match(/function getFinTrackRuntimeProfile\(\) \{[\s\S]*?\n\}/);
  assert.ok(rtMatch, 'getFinTrackRuntimeProfile must exist in core-helpers.js');

  const webCtx = vm.createContext({
    navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0', platform: 'Win32' },
    window: { matchMedia: () => ({ matches: false }) }
  });
  vm.runInContext(rtMatch[0], webCtx);
  const webProf = webCtx.getFinTrackRuntimeProfile();
  assert.equal(webProf.platform, 'web');
  assert.equal(webProf.hostOsHint, 'Windows');

  const androidCtx = vm.createContext({
    NativeBridge: { isAndroidNative: () => true },
    DesktopBridge: { isTauriDesktopRuntime: () => false },
    navigator: { userAgent: 'Android', platform: 'Linux armv8l' },
    window: {}
  });
  vm.runInContext(rtMatch[0], androidCtx);
  const androidProf = androidCtx.getFinTrackRuntimeProfile();
  assert.equal(androidProf.platform, 'android');
  assert.equal(androidProf.isAndroid, true);

  const winCtx = vm.createContext({
    NativeBridge: { isAndroidNative: () => false },
    DesktopBridge: { isTauriDesktopRuntime: () => true },
    navigator: { userAgent: 'Mozilla/5.0 Windows NT 10.0', platform: 'Win32' },
    window: {}
  });
  vm.runInContext(rtMatch[0], winCtx);
  const winProf = winCtx.getFinTrackRuntimeProfile();
  assert.equal(winProf.platform, 'windows');
  assert.equal(winProf.isWindows, true);
});

test('Quick-add category/subcategory, dropdown refreshes, tx-type switch, recurring auto-fill, and split/template preserve entered form parameters', () => {
  const txJs = fs.readFileSync(path.join(rootDir, 'js', 'transactions.js'), 'utf8');
  const navJs = fs.readFileSync(path.join(rootDir, 'js', 'navigation-ui.js'), 'utf8');
  const bridgeJs = fs.readFileSync(path.join(rootDir, 'js', 'desktop-bridge.js'), 'utf8');
  const remJs = fs.readFileSync(path.join(rootDir, 'js', 'reminders.js'), 'utf8');
  const goalsJs = fs.readFileSync(path.join(rootDir, 'js', 'goals-assets.js'), 'utf8');
  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');

  assert.ok(html.includes('markTxAccountManuallyChosen()') && html.includes('markTxToAccountManuallyChosen()'), 'index.html must track manual account edits on transaction modal');
  assert.ok(txJs.includes('prefillCatName') && txJs.includes('prefillSubName'), 'openQuickAddCatModal must pre-fill unmatched typed category/subcategory names');
  assert.ok(txJs.includes('savedParamValues') && txJs.includes('savedTagInput') && txJs.includes('savedSplits'), 'submitQuickAddCategoryOrSub must snapshot and restore all transaction parameters');
  assert.ok(txJs.includes('onTxTypeChange(false)'), 'submitQuickAddCategoryOrSub must pass applyDefaults=false when syncing tx-type');

  assert.ok(navJs.includes('preservedTxAcc') && navJs.includes('prevBudgetCat'), 'populateDropdowns must preserve open transaction and budget modal selections');
  assert.ok(navJs.includes('__txAccountManuallyChosen'), 'applyDefaultTxPrefsForType must respect manually chosen account when switching tx type');
  assert.ok(bridgeJs.includes('lastSelfNotifyDataMs'), 'DesktopBridge must ignore self-echo fintrack-data-changed events in main window');
  assert.ok(remJs.includes('clearRecAutoFilledFieldIfUnedited') && remJs.includes('setRecAutoFilledField'), 'Recurring auto-fill must preserve manually typed reminder fields');
  assert.ok(goalsJs.includes('commitAllActiveSplitCombos') && goalsJs.includes('commitTxTagInput'), 'saveCurrentTxAsTemplate must commit pending combos and tags');
});

test('Mobile modals prevent left focus-ring clipping and scroll focused fields (including tx-note) above the soft keyboard', () => {
  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const numpadJs = fs.readFileSync(path.join(rootDir, 'js', 'pwa-numpad.js'), 'utf8');
  const coreJs = fs.readFileSync(path.join(rootDir, 'js', 'core-helpers.js'), 'utf8');

  assert.ok(html.includes('id="tx-modal-body" class="flex-1 min-h-0 overflow-y-auto -mx-1.5 px-1.5 py-1"'), '#tx-modal-body must reserve horizontal/vertical ring buffer via -mx-1.5 px-1.5 py-1');
  assert.ok(html.includes('--ft-overlay-top: 0px;'), 'index.html must define --ft-overlay-top for visualViewport offsetTop tracking');
  assert.ok(html.includes('transition-duration: 0ms !important;'), 'ft-kb-open must disable modal max-height transition lag when keyboard opens');
  assert.ok(html.includes('padding-bottom: 1.5rem !important;'), '#tx-modal-body must keep extra bottom scroll room while mobile keyboard is open');
  assert.ok(!/id="tx-modal-body"[^>]*pr-0\.5/.test(html), '#tx-modal-body must not revert to unpadded left edge');

  // Verify compact form modal cards can scroll under mobile keyboard
  for (const modalId of ['account-modal', 'category-modal', 'quick-add-cat-modal', 'budget-modal', 'goal-action-modal', 'bulk-edit-tx-modal', 'applock-reset-modal']) {
    const idx = html.indexOf(`id="${modalId}"`);
    assert.ok(idx !== -1, `Modal ${modalId} must exist`);
    const cardSnippet = html.slice(idx, idx + 320);
    assert.ok(cardSnippet.includes('overflow-y-auto') && cardSnippet.includes('max-h-[92vh]'), `Modal ${modalId} card must allow scrolling under mobile keyboard`);
  }

  assert.ok(numpadJs.includes('findModalScrollParent') && numpadJs.includes('--ft-overlay-top'), 'pwa-numpad.js must track visualViewport offsetTop and resolve actual scrollable modal parents');
  assert.ok(numpadJs.includes('safeVvBottom') && numpadJs.includes('bottomPad = isTextarea ? 32 : 24'), 'ensureElementVisibleInModal must clamp strictly above visualViewport/numpad with extra clearance for textareas');
  assert.ok(numpadJs.includes('repositionAllOpenSearchableSelectDropdowns'), 'syncViewportKeyboardInset must reposition universal searchable select dropdowns');
  assert.ok(coreJs.includes('function repositionAllOpenSearchableSelectDropdowns()') && coreJs.includes('window.visualViewport'), 'core-helpers.js must clamp universal searchable selects to visualViewport');
});

test('Windows Desktop hibernate/wake guards block tray-popup GSI fallbacks and await DPAPI OAuth readiness', () => {
  const bridgeJs = readText('js', 'desktop-bridge.js');
  const cloudSync = readText('js', 'cloud-sync.js');
  const numpadJs = readText('js', 'pwa-numpad.js');
  const appLockJs = readText('js', 'applock-fs.js');

  assert.ok(
    bridgeJs.includes('async function ensureDesktopOAuthStatusReady()')
      && bridgeJs.includes('function isDesktopOAuthStatusResolved()')
      && bridgeJs.includes('ensureDesktopOAuthStatusReady,')
      && bridgeJs.includes('isDesktopOAuthStatusResolved,'),
    'desktop-bridge.js must expose OAuth status readiness helpers'
  );

  assert.ok(
    cloudSync.includes('async function ensureDesktopOAuthReadyIfTauri()')
      && cloudSync.includes('function isDesktopNativeCredentialsConfigured()'),
    'cloud-sync.js must define ensureDesktopOAuthReadyIfTauri and isDesktopNativeCredentialsConfigured'
  );

  for (const fnSig of [
    'async function ensureValidGdriveToken(',
    'async function maybeTriggerGdriveRefreshOnUserGesture(',
    'async function triggerInitialCloudAutoSync()',
    'async function handleAppReturnCloudSync(',
    'async function onTabSwitchCloudSync(',
    'async function attemptSingleDailySync('
  ]) {
    const startIdx = cloudSync.indexOf(fnSig);
    assert.ok(startIdx !== -1, `${fnSig} must exist in cloud-sync.js`);
    const snippet = cloudSync.slice(startIdx, startIdx + 550);
    assert.ok(snippet.includes('isTrayPopupContext()'), `${fnSig} must guard against tray-popup execution`);
    assert.ok(snippet.includes('ensureDesktopOAuthReadyIfTauri()'), `${fnSig} must await desktop OAuth status readiness`);
  }

  assert.ok(
    cloudSync.includes("window.addEventListener('online', async () => {\n    if (isTrayPopupContext()) return;")
      && cloudSync.includes("window.addEventListener('focus', async () => {\n    if (isTrayPopupContext()) return;")
      && cloudSync.includes("window.addEventListener('pageshow', async (e) => {\n    if (isTrayPopupContext()) return;")
      && cloudSync.includes("document.addEventListener(evtName, (e) => {\n      if (isTrayPopupContext()) return;"),
    'cloud-sync.js top-level window/document event listeners must exit early in tray-popup context'
  );

  const ensureValidMatch = cloudSync.match(/async function ensureValidGdriveToken\([\s\S]*?\n\}/);
  assert.ok(ensureValidMatch, 'ensureValidGdriveToken must exist');
  assert.ok(ensureValidMatch[0].includes('if (isDesktopNativeCredentialsConfigured())'), 'ensureValidGdriveToken must block WebView GSI fallback when desktop credentials exist');
  const desktopBranchCount = (ensureValidMatch[0].match(/if \(isDesktopNativeCloudAuth\(\)\)/g) || []).length;
  assert.equal(desktopBranchCount, 1, 'ensureValidGdriveToken must preserve single isDesktopNativeCloudAuth() branch');

  assert.ok(numpadJs.includes('function isDesktopTrayPopupWindow()'), 'pwa-numpad.js must define isDesktopTrayPopupWindow');
  for (const listenerAnchor of [
    "document.addEventListener('visibilitychange', async () => {\n  if (isDesktopTrayPopupWindow()) return;",
    "window.addEventListener('pagehide', () => {\n  if (isDesktopTrayPopupWindow()) return;",
    "window.addEventListener('beforeunload', () => {\n  if (isDesktopTrayPopupWindow()) return;",
    "document.addEventListener('freeze', () => {\n  if (isDesktopTrayPopupWindow()) return;",
    "setInterval(() => {\n  if (isDesktopTrayPopupWindow()) return;"
  ]) {
    assert.ok(numpadJs.includes(listenerAnchor), `pwa-numpad.js must skip tray popups for ${listenerAnchor.split('(')[0]}`);
  }

  assert.ok(
    appLockJs.includes('DesktopBridge.desktopOAuthSignIn') && appLockJs.includes('ensureDesktopOAuthStatusReady'),
    'applock-fs.js must route Forgot PIN Google verification through Windows Desktop native OAuth when configured'
  );
});

test('High-priority audit fixes: split exclusions, persisted cache sync, tx metadata, cascade cleanup, conflict sync, and export consistency', () => {
  const exclusionsJs = readText('js', 'exclusions.js');
  const stateJs = readText('js', 'state-storage.js');
  const bridgeJs = readText('js', 'desktop-bridge.js');
  const txJs = readText('js', 'transactions.js');
  const goalsJs = readText('js', 'goals-assets.js');
  const settingsJs = readText('js', 'settings-accounts.js');
  const cloudJs = readText('js', 'cloud-sync.js');
  const backupJs = readText('js', 'backup-restore.js');
  const exportJs = readText('js', 'import-export.js');
  const remJs = readText('js', 'reminders.js');

  // 1. Verify runtime split-exclusion behavior in VM even without explicit tx.isSplit flag
  const store = {
    vf_exclusion_config: JSON.stringify({
      global: { enabled: true, txIds: [], categoryIds: ['cat-excluded'], subcategoryKeys: [] },
      analysisLocal: { enabled: false, txIds: [], categoryIds: [], subcategoryKeys: [] }
    })
  };
  const exclCfgParsed = JSON.parse(store.vf_exclusion_config);
  const exclCtx = vm.createContext({
    window: {},
    exclusionConfig: exclCfgParsed,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    },
    transactions: [
      {
        id: 'tx-split-1',
        type: 'expense',
        amount: 100000,
        splits: [
          { categoryId: 'cat-excluded', subcategory: '', amount: 40000 },
          { categoryId: 'cat-kept', subcategory: '', amount: 60000 }
        ]
      },
      {
        id: 'tx-split-all-excl',
        type: 'expense',
        amount: 50000,
        splits: [
          { categoryId: 'cat-excluded', subcategory: '', amount: 25000 },
          { categoryId: 'cat-excluded', subcategory: 'Sub', amount: 25000 }
        ]
      }
    ],
    console
  });
  vm.runInContext(exclusionsJs, exclCtx);
  assert.equal(exclCtx.isSplitTransaction(exclCtx.transactions[0]), true);
  const effTxs = exclCtx.getEffectiveTransactions('global');
  assert.equal(effTxs.length, 1, 'Fully excluded split tx must be dropped even without isSplit flag');
  assert.equal(effTxs[0].amount, 60000, 'Partially excluded split tx must subtract excluded leg amount');
  assert.equal(exclCtx.ruleMatchesAnyTx('cat', 'cat-excluded', exclCtx.transactions), true);
  assert.equal(exclCtx.cleanupExclusionsForDeletedCategory('cat-excluded'), true);
  assert.deepEqual(Array.from(exclCtx.exclusionConfig.global.categoryIds), []);

  // 2. Persisted JSON cache helper & cross-window state reload
  assert.ok(stateJs.includes('function syncPersistedJsonCacheFromStorage('), 'state-storage.js must define syncPersistedJsonCacheFromStorage');
  assert.ok(stateJs.includes("setLocalStorageIfChanged('vf_settings_logs', settingsLogs)"), 'recordSettingsLog must update lastPersistedJsonMap via setLocalStorageIfChanged');
  assert.ok(stateJs.includes('accounts.length >= 2 && t.toAccountId === t.accountId'), 'sanitizeTxRecord must guard against self-transfer when >=2 accounts exist');
  assert.ok(
    bridgeJs.includes("localStorage.getItem('vf_savings_goals')")
      && bridgeJs.includes("localStorage.getItem('vf_investment_assets')")
      && bridgeJs.includes("localStorage.getItem('vf_tx_prefs')")
      && bridgeJs.includes('syncPersistedJsonCacheFromStorage()'),
    'DesktopBridge.reloadCoreStateFromLocalStorage must reload all core stores and sync persisted JSON cache'
  );
  assert.ok(backupJs.includes("setLocalStorageIfChanged('vf_backup_snapshots', backupSnapshots)"), 'createSnapshot must update lastPersistedJsonMap');
  assert.ok(backupJs.includes("localStorage.setItem('vf_last_synced_fingerprint', buildCloudDataFingerprint(buildBackupPayload()))"), 'Cloud restore must refresh last synced fingerprint');

  // 3. Transaction metadata preservation, timestamps, unique IDs & budget exclusion parity
  assert.ok(txJs.includes('existingTxSnapshot?.widgetTxId') && txJs.includes('createdAt: existingTxSnapshot?.createdAt || nowTs'), 'saveTransaction must preserve widgetTxId and createdAt on edits');
  assert.ok(txJs.includes('updatedAt: nowIso') && txJs.includes('tx.updatedAt = new Date().toISOString()'), 'Single and bulk tx edits must stamp updatedAt');
  assert.ok(txJs.includes("getEffectiveTransactions('global', [txCandidate])") && txJs.includes("getEffectiveTransactions('global')"), 'evaluateTransactionBudgetImpact must respect global exclusions');
  assert.ok(goalsJs.includes('evaluateTransactionBudgetImpact') && goalsJs.includes('dispatchBudgetNotifications'), 'Goal/reconcile transactions must evaluate budget impact notifications');
  assert.ok(!txJs.includes("id: existingId || ('tx-' + Date.now())") && !goalsJs.includes("id: 'tx-' + Date.now()"), 'Transaction IDs must include random uniqueness suffix');

  // 4. Cascade integrity on account/category delete & cloud conflict / export / reminder fixes
  assert.ok(settingsJs.includes('if (b.lastPaidAccountId === id) delete b.lastPaidAccountId;') && settingsJs.includes('Konversi transfer agar tidak menjadi self-transfer'.replace('Konversi', 'konversi')), 'deleteAccount must prevent self-transfers and clear lastPaidAccountId');
  assert.ok(settingsJs.includes('cleanupExclusionsForDeletedCategory(id)') && settingsJs.includes('Array.isArray(tpl.splits)'), 'deleteCategory must clean exclusions and template splits');
  assert.ok(cloudJs.includes('isSplitTransaction(tx)') && cloudJs.includes("localStorage.setItem('vf_last_synced_fingerprint', cloudFp);\n      saveSyncQueueBaseline(payload);"), 'cloud-sync.js must handle split exclusions accurately and resync fingerprint/baseline after keepCloud');
  assert.ok(exportJs.includes('count: effList.length') && exportJs.includes("else if (t.type === 'transfer' && fee > 0) periodNetFlow -= fee;"), 'import-export.js must align counts, exclusions, and transfer fees across summaries and tables');
  assert.ok(remJs.includes('onTxTypeChange(false)') && remJs.includes("syncSearchableSelectDisplay('tx-account')"), 'payRecurringBillQuick must preserve explicit fields and sync searchable account display');
});

test('Medium-priority audit fixes: orphan exclusion tx cleanup, Trash normalization, custom-param scoping, category casing sync, import validation, and analysis fee filter', () => {
  const exclusionsJs = readText('js', 'exclusions.js');
  const stateJs = readText('js', 'state-storage.js');
  const txJs = readText('js', 'transactions.js');
  const customParamsJs = readText('js', 'custom-params.js');
  const settingsJs = readText('js', 'settings-accounts.js');
  const exportJs = readText('js', 'import-export.js');
  const analysisJs = readText('js', 'analysis.js');
  const trendsJs = readText('js', 'trends.js');
  const budgetsJs = readText('js', 'budgets.js');

  // 1. Orphan txIds cleanup in exclusions (runtime VM + calls in trash purge / permanent delete)
  const exclCtx = vm.createContext({
    window: {},
    exclusionConfig: {
      global: { enabled: true, txIds: ['tx-dead-1', 'tx-alive'], categoryIds: [], subcategoryKeys: [] },
      analysisLocal: { enabled: false, txIds: ['tx-dead-1'], categoryIds: [], subcategoryKeys: [] }
    },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    console
  });
  vm.runInContext(exclusionsJs, exclCtx);
  assert.equal(exclCtx.cleanupExclusionsForDeletedTxIds(['tx-dead-1']), true);
  assert.deepEqual(Array.from(exclCtx.exclusionConfig.global.txIds), ['tx-alive']);
  assert.deepEqual(Array.from(exclCtx.exclusionConfig.analysisLocal.txIds), []);
  assert.ok(stateJs.includes('cleanupExclusionsForDeletedTxIds(removedIds)'), 'purgeExpiredDeletedTransactions must clean up orphaned exclusion txIds');
  assert.ok(txJs.includes('cleanupExclusionsForDeletedTxIds([trashId])') && txJs.includes('cleanupExclusionsForDeletedTxIds(purgedIds)'), 'Permanent trash deletion must clean up orphaned exclusion txIds');

  // 2. Trash restore normalization, budget check, duplicate tx ID & desktop notify
  assert.ok(txJs.includes('function normalizeRestoredTrashTx(') && txJs.includes('evaluateTransactionBudgetImpact(restoredTx, null)'), 'Trash restore must sanitize records and evaluate budget impact');
  assert.ok(txJs.includes('clonedId = typeof generateUniqueTxId'), 'duplicateTransaction must use generateUniqueTxId');
  assert.ok(txJs.includes("parseNoteAndParameters(tx.note || '', tx.categoryId || '', tx.subcategory || '')"), 'openTransactionModal must pass category context to parseNoteAndParameters');

  // 3. Custom params deduplication, orphan pruning & scoped unit parsing (VM test)
  const cpCtx = vm.createContext({
    window: {},
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    categories: [{ id: 'cat-fuel', name: 'BBM', type: 'expense', subcategories: ['Pertamax'] }],
    customParameters: [
      { id: 'cp-orphan', categoryId: 'cat-missing', subcategory: 'Old', parameters: [{ name: 'Volume', unit: 'km' }] },
      { id: 'cp-1', categoryId: 'cat-fuel', subcategory: 'Pertamax', parameters: [{ name: 'Volume', unit: 'Liter' }] },
      { id: 'cp-dup', categoryId: 'cat-fuel', subcategory: 'pertamax', parameters: [{ name: 'volume', unit: 'Liter' }, { name: 'Odometer', unit: 'km' }] }
    ],
    console
  });
  vm.runInContext(customParamsJs, cpCtx);
  cpCtx.normalizeCustomParametersData();
  assert.equal(cpCtx.customParameters.length, 1, 'normalizeCustomParametersData must prune orphaned categories and merge case-insensitive duplicates');
  assert.equal(cpCtx.customParameters[0].parameters.length, 2, 'Merged customParameters entry must deduplicate parameter names');
  const parsedNote = cpCtx.parseNoteAndParameters('Isi penuh\n• Volume: 10 Liter\n• Odometer: 1200 km', 'cat-fuel', 'Pertamax');
  assert.equal(parsedNote.mainNote, 'Isi penuh');
  assert.equal(parsedNote.paramValues.volume, '10');
  assert.equal(parsedNote.paramValues.odometer, '1200');

  // 4. Category edit subcategory deduplication & casing cascade
  assert.ok(settingsJs.includes('syncCasingForSubList') && settingsJs.includes('seenSubLower'), 'saveCategory must deduplicate subcategories case-insensitively and cascade casing changes');

  // 5. Import validation & timestamps
  assert.ok(exportJs.includes('createdAt: nowTs + idx') && exportJs.includes("effType = 'expense'") && exportJs.includes('sanitizeTxRecord(rawTxObj)'), 'executeConfirmedTxImport must guard self-transfers, stamp timestamps, and sanitize records');

  // 6. Analysis transfer adminFee account filter guard + Trends/Budgets effective-tx caching
  assert.ok(analysisJs.includes('String(t.accountId || \'\') === String(filterAccId)'), 'Analysis transfer adminFee outflow must respect sender account filter');
  assert.ok(trendsJs.includes('const effTxs = typeof getEffectiveTransactions') && trendsJs.includes('const cashflowEffTxs = typeof getEffectiveTransactions'), 'Trends charts must cache getEffectiveTransactions outside period loops');
  assert.ok(budgetsJs.includes('calculateCategoryAnalytics(cat.id, month, budgetEffTxs)'), 'Budgets must reuse cached effective transactions during analytics loop');
});

test('Low-priority audit fixes: collision-safe entity IDs, redundant budget_history write removal, throttled resize handler, and calendar picker bounds', () => {
  const coreJs = readText('js', 'core-helpers.js');
  const settingsJs = readText('js', 'settings-accounts.js');
  const txJs = readText('js', 'transactions.js');
  const goalsJs = readText('js', 'goals-assets.js');
  const budgetsJs = readText('js', 'budgets.js');
  const backupJs = readText('js', 'backup-restore.js');
  const analysisJs = readText('js', 'analysis.js');
  const appInitJs = readText('js', 'app-init.js');

  // 1. Verify generateUniqueTxId produces strictly unique IDs in tight synchronous loops
  const idGenMatch = coreJs.match(/let __ftUniqueIdSeq[\s\S]*?function generateUniqueTxId\([\s\S]*?\n\}/);
  assert.ok(idGenMatch, 'core-helpers.js must define __ftUniqueIdSeq and generateUniqueTxId');
  const idCtx = vm.createContext({ Math, Date });
  vm.runInContext(idGenMatch[0], idCtx);
  const generated = new Set();
  for (let i = 0; i < 50; i++) {
    generated.add(idCtx.generateUniqueTxId('acc'));
  }
  assert.equal(generated.size, 50, 'generateUniqueTxId must never collide within the same millisecond');

  // 2. Verify all entity creators use generateUniqueTxId instead of bare timestamp IDs
  assert.ok(settingsJs.includes("generateUniqueTxId('acc')") && settingsJs.includes("generateUniqueTxId('cat')"), 'settings-accounts.js must use generateUniqueTxId for accounts and categories');
  assert.ok(txJs.includes("generateUniqueTxId('cat')"), 'transactions.js quick-add category must use generateUniqueTxId');
  assert.ok(
    goalsJs.includes("generateUniqueTxId('goal')") &&
    goalsJs.includes("generateUniqueTxId('invh')") &&
    goalsJs.includes("generateUniqueTxId('inv')") &&
    goalsJs.includes("generateUniqueTxId('tpl')"),
    'goals-assets.js must use generateUniqueTxId for goals, investments, investment history, and templates'
  );
  assert.ok(budgetsJs.includes("generateUniqueTxId('bh')"), 'budgets.js must use generateUniqueTxId for budget history entries');
  assert.ok(backupJs.includes("generateUniqueTxId('snap')"), 'backup-restore.js must use generateUniqueTxId for snapshot IDs');

  // 3. Redundant vf_budget_history localStorage write removed (handled by persistState)
  assert.ok(!budgetsJs.includes("localStorage.setItem('vf_budget_history'"), 'budgets.js must not duplicate vf_budget_history writes already handled by persistState');

  // 4. Resize listener in analysis.js is throttled via requestAnimationFrame
  assert.ok(analysisJs.includes('habitResizeRafId') && analysisJs.includes('requestAnimationFrame('), 'analysis.js resize handler must throttle syncHabitTrackerHeight via requestAnimationFrame');

  // 5. Calendar picker year bounds (1900-2100) and button type="button" semantics in app-init.js
  assert.ok(
    appInitJs.includes('Math.min(2100, Math.max(1900, curVal + delta))') &&
    appInitJs.includes('Math.min(2100, Math.max(1900, baseYear + delta))') &&
    appInitJs.includes('String(safeYear).padStart(4, \'0\')') &&
    appInitJs.includes('<button type="button" onclick="selectPickerMonth(${idx})"'),
    'app-init.js must clamp picker year bounds (1900-2100) and set type="button" on calendar month buttons'
  );
});

test('Post-update high-priority audit fixes: z-index stacking, Escape stack/AppLock guard, apostrophe-safe onclicks, and widget queue timestamps', () => {
  const html = readText('index.html');
  const stateJs = readText('js', 'state-storage.js');
  const tourJs = readText('js', 'manual-tour.js');
  const analysisJs = readText('js', 'analysis.js');
  const txJs = readText('js', 'transactions.js');
  const quickAddHtml = readText('quick-add.html');
  const nativeJs = readText('js', 'native-bridge.js');

  // 1. Daily sync overlay must stay strictly below AppLock overlay, and tray child modals above z-150 parents
  const dailySyncZ = Number(html.match(/id="daily-sync-overlay"[^>]*z-\[(\d+)\]/)?.[1]);
  const appLockZ = Number(html.match(/id="app-lock-overlay"[^>]*z-\[(\d+)\]/)?.[1]);
  const appDialogZ = Number(html.match(/id="app-dialog-modal"[^>]*z-\[(\d+)\]/)?.[1]);
  assert.ok(Number.isFinite(dailySyncZ) && Number.isFinite(appLockZ) && Number.isFinite(appDialogZ), 'Overlay z-index classes must be numeric');
  assert.ok(dailySyncZ < appLockZ, `daily-sync-overlay (z-${dailySyncZ}) must be below app-lock-overlay (z-${appLockZ})`);
  assert.ok(appLockZ < appDialogZ, `app-lock-overlay (z-${appLockZ}) must be below app-dialog-modal (z-${appDialogZ})`);
  assert.ok(
    html.includes('html.ft-tray-balances #sync-conflict-modal') &&
    html.includes('html.ft-tray-bills #budget-overrun-modal') &&
    html.includes('html.ft-tray-bills #quick-tpl-param-modal') &&
    html.includes('html.ft-tray-bills #quick-add-cat-modal') &&
    html.includes('html.ft-tray-bills #recurring-conflict-modal'),
    'Tray balances/bills child modals must be lifted above parent z-150 modals'
  );

  // 2. Escape key handler must close only topmost modal via closeModal, guard AppLock/dialogs/numpad/tour
  assert.ok(stateJs.includes('function getTopmostOpenModalId()'), 'state-storage.js must extract getTopmostOpenModalId()');
  const escBlock = stateJs.match(/window\.addEventListener\('keydown',\s*\(e\)\s*=>\s*\{[\s\S]*?\n\}\);/)?.[0] || '';
  assert.ok(escBlock && !escBlock.includes('closeAllOpenModals()'), 'Escape handler must not call closeAllOpenModals()');
  assert.ok(escBlock.includes('app-dialog-modal') && escBlock.includes('app-lock-overlay') && escBlock.includes('global-inapp-numpad') && escBlock.includes('closeModal(topModalId)'), 'Escape handler must respect dialog, AppLock, numpad, and close only top modal');
  assert.ok(tourJs.includes('e.stopPropagation();'), 'manual-tour.js Escape handler must stopPropagation to avoid double-closing underlying modals');

  // 3. Inline onclick handlers must avoid single-quote interpolation via data-* attributes
  assert.ok(analysisJs.includes('data-habit-name="${escapeHtml(item.name)}" onclick="toggleHabitHighlight(this.getAttribute(\'data-habit-name\'))"'), 'analysis.js habit card must pass name via data-habit-name');
  assert.ok(txJs.includes('data-tag="${escapeHtml(tg)}" onclick="removeModalTagChip(this.getAttribute(\'data-tag\'))"'), 'transactions.js tag chip remove must pass tag via data-tag');
  assert.ok(txJs.includes('data-tag="${escapeHtml(u)}" onclick="toggleModalTagChip(this.getAttribute(\'data-tag\'))"'), 'transactions.js tag suggestion must pass tag via data-tag');

  // 4. Android quick-add widget yearly label, random-suffix ID, and drain timestamps
  assert.ok(quickAddHtml.includes("bill.cycleType === 'yearly'") && quickAddHtml.includes("'Tahunan'"), 'quick-add.html must label yearly bills as Tahunan');
  assert.ok(quickAddHtml.includes("Math.random().toString(36).slice(2, 8)") && quickAddHtml.includes('createdAt: nowMs') && quickAddHtml.includes('updatedAt: nowIso'), 'quick-add.html must include collision-safe ID suffix and sync timestamps');
  assert.ok(nativeJs.includes('drainBaseMs + (drainSeq++)') && nativeJs.includes('createdAt,') && nativeJs.includes('updatedAt'), 'native-bridge.js drainPendingWidgetTransactions must populate createdAt and updatedAt');
});

test('Post-update medium-priority audit fixes: drill-down split/adminFee/effective source, unified search, trends admin fee series, overdue bills, cloud conflict log push, and version fallback', () => {
  const txJs = readText('js', 'transactions.js');
  const trendsJs = readText('js', 'trends.js');
  const remindersJs = readText('js', 'reminders.js');
  const dashboardJs = readText('js', 'dashboard.js');
  const analysisJs = readText('js', 'analysis.js');
  const cloudJs = readText('js', 'cloud-sync.js');
  const desktopJs = readText('js', 'desktop-bridge.js');

  // 1. Drill-down uses getEffectiveTransactions(fromAnalysis ? 'analysis' : 'global'), supports adminFeeOnly & __ADMIN_FEE__, split matchedRows & badges
  assert.ok(
    txJs.includes("getEffectiveTransactions(params.fromAnalysis ? 'analysis' : 'global')") &&
    txJs.includes('params.adminFeeOnly') &&
    txJs.includes("otherKeysSet.has('__ADMIN_FEE__')") &&
    txJs.includes('const matchedRows = []') &&
    txJs.includes('const buildSplitBadgesHtml = () =>'),
    'transactions.js renderDrillDownContent must use effective tx source, handle transfer admin fees, and compute matched split amounts with badges'
  );
  // Unified keyword search covers account names, resolved effective categories, subcategories, and tags
  assert.ok(
    txJs.includes('const fromAccName =') &&
    txJs.includes('toAccName') &&
    txJs.includes('effCat?.name') &&
    txJs.includes('en.subcategory'),
    'transactions.js getFilteredTransactions must include account names, effective categories, and subcategories in keyword search'
  );

  // 2. Trends category chart includes __ADMIN_FEE__ series when catFilter === 'ALL' and forwards adminFeeOnly on drill-down click
  assert.ok(
    trendsJs.includes("seriesItems.push({ key: '__ADMIN_FEE__', label: 'Biaya Admin Transfer', isAdminFee: true })") &&
    trendsJs.includes('_isAdminFee') &&
    trendsJs.includes('adminFeeOnly = true') &&
    trendsJs.includes('adminFeeOnly,'),
    'trends.js must include transfer admin fees as a category trend series and drill down with adminFeeOnly'
  );

  // 3. Overdue bills included in active-period obligation summary (functional VM check) & surfaced in Dashboard/Analysis UI
  const billFnMatch = remindersJs.match(/function getCurrentMonthBillObligationSummary\([\s\S]*?\n\}/);
  assert.ok(billFnMatch, 'reminders.js must define getCurrentMonthBillObligationSummary');
  const fixedToday = new Date();
  fixedToday.setHours(0, 0, 0, 0);
  const pad2 = n => String(n).padStart(2, '0');
  const fmt = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const activeMonth = `${fixedToday.getFullYear()}-${pad2(fixedToday.getMonth() + 1)}`;
  const overdueDate = new Date(fixedToday.getTime() - 40 * 86400000);
  const dueTodayDate = new Date(fixedToday.getTime());
  const ctx = vm.createContext({
    Date,
    Math,
    parseFloat,
    curYear: fixedToday.getFullYear(),
    curMonth: pad2(fixedToday.getMonth() + 1),
    getCurrentReportingMonthStr: () => activeMonth,
    isDateInReportingPeriod: (ds, m) => String(ds).startsWith(m),
    parseLocalDate: ds => {
      const [y, m, d] = ds.split('-').map(Number);
      return new Date(y, m - 1, d);
    },
    resolveRecurringCycleInfo: () => ({ validityDays: 30, cycleType: 'monthly', dueDay: 1, cycleInterval: 1, dueMonth: 1 }),
    calcDueDateStr: () => '',
    recurringBills: [
      { id: 'b1', name: 'Telat', amount: 150000, customDueDate: fmt(overdueDate) },
      { id: 'b2', name: 'Hari Ini', amount: 100000, customDueDate: fmt(dueTodayDate) }
    ]
  });
  vm.runInContext(billFnMatch[0], ctx);
  const activeSummary = ctx.getCurrentMonthBillObligationSummary(activeMonth);
  assert.equal(activeSummary.overdueCount, 1, 'Active period must count overdue unpaid bills');
  assert.equal(activeSummary.overdueTotal, 150000, 'Active period overdueTotal must sum overdue bill amounts');
  assert.equal(activeSummary.count, 2, 'Active period must include both overdue and current-period bills');
  assert.equal(activeSummary.totalDue, 250000, 'Active period totalDue must sum both overdue and current-period bills');
  const pastSummary = ctx.getCurrentMonthBillObligationSummary('2020-01');
  assert.equal(pastSummary.overdueCount, 0, 'Non-active historical period must not pull in current overdue bills');

  assert.ok(dashboardJs.includes('summary.overdueCount > 0') && dashboardJs.includes('lewat jatuh tempo'), 'dashboard.js must display overdue bill count when > 0');
  assert.ok(analysisJs.includes('billSummary.overdueCount > 0') && analysisJs.includes('lewat jatuh tempo'), 'analysis.js must display overdue bill count when > 0');

  // 4. Cloud sync removes hardcoded '1.5.8' and pushes local conflict audit logs instead of falsely marking synced
  assert.ok(!cloudJs.includes("version: '1.5.8'"), 'cloud-sync.js must not hardcode legacy version 1.5.8');
  assert.ok(
    cloudJs.includes('const cloudFp = buildCloudDataFingerprint(payload)') &&
    cloudJs.includes('const localFpAfterLogs = buildCloudDataFingerprint(buildBackupPayload())') &&
    cloudJs.includes('if (localFpAfterLogs !== cloudFp && typeof scheduleCloudAutoPush === \'function\')'),
    'cloud-sync.js resolveConflictKeepCloud must compare localFpAfterLogs vs cloudFp and schedule push for conflict audit logs'
  );

  // 5. Desktop bridge removes hardcoded 'v1.5.10' fallback
  assert.ok(!desktopJs.includes('v1.5.10'), 'desktop-bridge.js must not hardcode legacy v1.5.10 fallback');
  assert.ok(desktopJs.includes('getInstalledVersionFallback') && desktopJs.includes('APP_VERSION'), 'desktop-bridge.js must derive fallback version from APP_VERSION');
});

test('Post-update low-priority audit fixes: floating tx dropdowns, tray template strip, dark-mode overrides, sw.js cache query alignment, and dead DOM ref cleanup', () => {
  const html = readText('index.html');
  const txJs = readText('js', 'transactions.js');
  const swJs = readText('sw.js');
  const desktopJs = readText('js', 'desktop-bridge.js');

  // 1. Floating fixed tx/split dropdowns with auto-flip, z-index 180, scroll binding, and non-!important .ft-dd-open-up
  assert.ok(
    html.includes('id="tx-category-dropdown" class="hidden absolute left-0 right-0 top-full mt-1 max-h-48 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl z-[180]') &&
    html.includes('id="tx-subcategory-dropdown" class="hidden absolute left-0 right-0 top-full mt-1 max-h-48 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl z-[180]') &&
    txJs.includes('tx-split-${idx}-cat-dropdown" class="hidden absolute z-[180]') &&
    txJs.includes('tx-split-${idx}-sub-dropdown" class="hidden absolute z-[180]') &&
    txJs.includes("dd.style.position = 'fixed'") &&
    txJs.includes("dd.style.zIndex = '180'") &&
    txJs.includes('function ensureTxDropdownScrollBinding()'),
    'transactions.js and index.html must use z-[180] floating fixed dropdowns with scroll sync'
  );
  const openUpRule = html.match(/\.ft-dd-open-up\s*\{[\s\S]*?\}/)?.[0] || '';
  assert.ok(openUpRule && !openUpRule.includes('bottom: 100% !important'), '.ft-dd-open-up must not override fixed inline bottom coordinates with !important');

  // 2. Tray quick-add template strip max-height relaxed
  assert.ok(
    html.includes('html.ft-tray-quick-add #tx-modal-templates-strip {\r\n      max-height: 4.5rem !important;') ||
    html.includes('html.ft-tray-quick-add #tx-modal-templates-strip {\n      max-height: 4.5rem !important;'),
    'Tray quick-add #tx-modal-templates-strip max-height must be relaxed to 4.5rem'
  );

  // 3. Dark-mode hover/active overrides present
  assert.ok(
    html.includes('html.dark .hover\\:bg-slate-300:hover') &&
    html.includes('html.dark .active\\:bg-slate-300:active') &&
    html.includes('html.dark .active\\:bg-slate-400:active') &&
    html.includes('html.dark .hover\\:bg-emerald-50\\/30:hover') &&
    html.includes('html.dark .hover\\:bg-emerald-50\\/40:hover') &&
    html.includes('html.dark .group:hover .group-hover\\:bg-teal-100'),
    'index.html dark-mode stylesheet must override slate-300/400, emerald-50/30 & /40, and group-hover teal-100'
  );

  // 4. Service Worker precache JS URLs aligned with ?v=${ASSET_VERSION}
  assert.ok(
    swJs.includes('const ASSET_VERSION = APP_VERSION.replace(/^v/i, \'\');') &&
    swJs.includes('`./js/core-helpers.js?v=${ASSET_VERSION}`') &&
    swJs.includes('`./js/app-init.js?v=${ASSET_VERSION}`'),
    'sw.js must align precached JS URLs with ?v=${ASSET_VERSION}'
  );

  // 5. Dead DOM references removed
  assert.ok(!desktopJs.includes('ft-tb-max-icon') && !desktopJs.includes('syncTitlebarMaxIcon'), 'desktop-bridge.js must not reference removed #ft-tb-max-icon');
  assert.ok(!txJs.includes('badge-trash-count-mobile'), 'transactions.js must not reference removed #badge-trash-count-mobile');
});

test('Poin 1 data-consistency fixes: widget Smart Title Case, CloudWidgetSyncHelper split exclusions & timestamps, and Android web asset sync', () => {
  const quickAddHtml = readText('quick-add.html');
  const nativeJs = readText('js', 'native-bridge.js');
  const cloudHelperJava = readText('android', 'app', 'src', 'main', 'java', 'com', 'fintrack', 'finance', 'CloudWidgetSyncHelper.java');

  // 1. quick-add.html autocapitalize="words" + functional VM check on toSmartTitleCase
  assert.ok(
    quickAddHtml.includes('id="tx-note-input"') &&
    quickAddHtml.includes('autocapitalize="words"') &&
    quickAddHtml.includes('onblur="formatQaNoteSmartTitleCase()"') &&
    quickAddHtml.includes('const formattedNote = rawNote ? toSmartTitleCase(rawNote) : \'\';'),
    'quick-add.html must enable autocapitalize="words" and Smart Title Case on blur & submit'
  );
  const titleCaseMatch = quickAddHtml.match(/const SMART_LOWERCASE_WORDS = new Set\(\[[\s\S]*?\]\);\s*function toSmartTitleCase\([\s\S]*?\n    \}/);
  assert.ok(titleCaseMatch, 'quick-add.html must define SMART_LOWERCASE_WORDS and toSmartTitleCase');
  const qaCtx = vm.createContext({ Set });
  vm.runInContext(titleCaseMatch[0], qaCtx);
  assert.equal(qaCtx.toSmartTitleCase('beli kopi di SPBU dan makan'), 'Beli Kopi di SPBU dan Makan');
  assert.equal(qaCtx.toSmartTitleCase('isi bensin\n• liter: 10 l'), 'Isi Bensin\n• liter: 10 l');

  // 2. native-bridge.js normalizes drained widget notes while preserving bullet parameter lines
  assert.ok(
    nativeJs.includes("line.trimStart().startsWith('• ') ? line : toSmartTitleCase(line)"),
    'native-bridge.js drainPendingWidgetTransactions must format non-bullet lines with toSmartTitleCase'
  );

  // 3. CloudWidgetSyncHelper.java normalizes note, preserves createdAt/updatedAt, evaluates per-split exclusions, and sorts by createdAt
  assert.ok(
    cloudHelperJava.includes('cleanTx.put("note", formatSmartTitleCaseNote(raw.optString("note", "")));') &&
    cloudHelperJava.includes('cleanTx.put("createdAt", effCreatedAt);') &&
    cloudHelperJava.includes('cleanTx.put("updatedAt", !rawUpdatedAt.isEmpty() ? rawUpdatedAt : formatIsoUtc(effCreatedAt));') &&
    cloudHelperJava.includes('private static String formatSmartTitleCaseNote(') &&
    cloudHelperJava.includes('private static String formatIsoUtc('),
    'CloudWidgetSyncHelper.java must format note casing and preserve createdAt/updatedAt on direct Drive push'
  );
  assert.ok(
    cloudHelperJava.includes('boolean isSplitTx = rawSplits != null && rawSplits.length() >= 2;') &&
    cloudHelperJava.includes('List<JSONObject> activeSplits = null;') &&
    cloudHelperJava.includes('if (activeSplits.isEmpty()) continue;') &&
    cloudHelperJava.includes('mtx.put("createdAt", tx.optLong("createdAt", 0L));') &&
    cloudHelperJava.includes('if (ca != cb) return Long.compare(cb, ca);'),
    'CloudWidgetSyncHelper.java must filter per-split global exclusions and sort same-day widget transactions by createdAt'
  );

  // 4. Bundled web assets stay synced with root source (android copy checked outside CI)
  for (const rel of ['index.html', 'quick-add.html', 'sw.js', path.join('js', 'transactions.js'), path.join('js', 'native-bridge.js')]) {
    assertBundledAssetSynced(rel);
  }
});

test('Poin 2 error/bug fixes: Windows disconnect/streak toast notifications and installer integrity verification', async () => {
  const desktopJs = readText('js', 'desktop-bridge.js');
  const cloudJs = readText('js', 'cloud-sync.js');
  const rustLib = readText('src-tauri', 'src', 'lib.rs');

  // 1. Functional VM test for Windows disconnect & 3-strike sync failure toast notifications
  const notifBlockMatch = desktopJs.match(/  const DESKTOP_SYNC_FAIL_COUNT_KEY =[\s\S]*?\n  function testDesktopNotification|  const DESKTOP_SYNC_FAIL_COUNT_KEY =[\s\S]*?\n  async function testDesktopNotification/);
  assert.ok(notifBlockMatch, 'desktop-bridge.js must define desktop sync notification helpers');
  const snippet = notifBlockMatch[0].replace(/\n  (?:async )?function testDesktopNotification$/, '');

  const store = new Map();
  const sent = [];
  let inTauri = true;
  let inTray = false;
  const ctx = vm.createContext({
    Date,
    Math,
    parseInt,
    Boolean,
    String,
    localStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v))
    },
    getLocalDateStr: () => '2027-01-01',
    isTauriDesktopRuntime: () => inTauri,
    getTrayPopupMode: () => inTray,
    sendDesktopNotification: async (title, body) => {
      sent.push({ title, body });
      return true;
    }
  });
  vm.runInContext(snippet, ctx);

  // Unconfigured & manual logout & non-Tauri & tray popup must stay silent
  assert.equal(await ctx.notifyDesktopCloudSyncIssueIfNeeded('auth', 'Sesi Berakhir'), false);
  store.set('vf_gdrive_owner_email', 'user@example.com');
  store.set('vf_gdrive_manual_logout', 'true');
  assert.equal(await ctx.notifyDesktopCloudSyncIssueIfNeeded('auth', 'Sesi Berakhir'), false);
  store.set('vf_gdrive_manual_logout', 'false');
  inTauri = false;
  assert.equal(await ctx.notifyDesktopCloudSyncIssueIfNeeded('auth', 'Sesi Berakhir'), false);
  inTauri = true;
  inTray = true;
  assert.equal(await ctx.notifyDesktopCloudSyncIssueIfNeeded('auth', 'Sesi Berakhir'), false);
  inTray = false;

  // Auth toast fires immediately, max 1x/day
  assert.equal(await ctx.notifyDesktopCloudSyncIssueIfNeeded('auth', 'Sesi Berakhir'), true);
  assert.equal(await ctx.notifyDesktopCloudSyncIssueIfNeeded('auth', 'Perlu Login Ulang'), false);
  assert.equal(sent.length, 1);
  assert.ok(sent[0].title.includes('Login Google Drive Diperlukan'));

  // Error toast fires only on 3rd consecutive failure, reset clears streak, max 1x/day
  assert.equal(await ctx.notifyDesktopCloudSyncIssueIfNeeded('error', 'Gagal Auto-Pull'), false);
  assert.equal(await ctx.notifyDesktopCloudSyncIssueIfNeeded('error', 'Gagal Auto-Pull'), false);
  ctx.clearDesktopCloudSyncFailureStreak();
  assert.equal(store.get('vf_desktop_sync_fail_count'), '0');
  assert.equal(await ctx.notifyDesktopCloudSyncIssueIfNeeded('error', 'Gagal Auto-Pull'), false);
  assert.equal(await ctx.notifyDesktopCloudSyncIssueIfNeeded('error', 'Gagal Auto-Pull'), false);
  assert.equal(await ctx.notifyDesktopCloudSyncIssueIfNeeded('error', 'Gagal Auto-Pull'), true);
  assert.equal(await ctx.notifyDesktopCloudSyncIssueIfNeeded('error', 'Gagal Auto-Pull'), false);
  assert.equal(sent.length, 2);
  assert.ok(sent[1].title.includes('Sinkronisasi Cloud Tertunda'));

  // 2. DesktopBridge exports & cloud-sync.js wiring
  assert.ok(
    desktopJs.includes('clearDesktopCloudSyncFailureStreak,') &&
    desktopJs.includes('notifyDesktopCloudSyncIssueIfNeeded,') &&
    desktopJs.includes('const raw = String(picked.digest || \'\').trim().replace(/^sha256:/i, \'\');') &&
    desktopJs.includes('expectedSha256: rel.asset.sha256 || null'),
    'desktop-bridge.js must export notification helpers, parse release sha256 digest, and forward expectedSha256'
  );
  assert.ok(
    cloudJs.includes("DesktopBridge.clearDesktopCloudSyncFailureStreak();") &&
    cloudJs.includes("['Sesi Berakhir', 'Perlu Login Ulang', 'Perlu Login'].includes(fullLabel)") &&
    cloudJs.includes("DesktopBridge.notifyDesktopCloudSyncIssueIfNeeded('auth', fullLabel);") &&
    cloudJs.includes("DesktopBridge.notifyDesktopCloudSyncIssueIfNeeded('error', fullLabel);"),
    'cloud-sync.js setSyncBadge must wire Windows disconnect/failure toast and streak reset'
  );

  // 3. src-tauri/src/lib.rs verifies installer size, magic header, and SHA-256 before launching
  assert.ok(
    rustLib.includes('#[serde(default)]\n    sha256: Option<String>,') ||
    rustLib.includes('#[serde(default)]\r\n    sha256: Option<String>,'),
    'ReleaseAssetInfo.sha256 must use #[serde(default)]'
  );
  assert.ok(
    rustLib.includes('fn extract_sha256_digest(') &&
    rustLib.includes('fn compute_sha256_via_certutil(') &&
    rustLib.includes('fn verify_installer_integrity(') &&
    rustLib.includes('use std::io::Read;') &&
    rustLib.includes('const MSI_MAGIC: [u8; 8] = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];') &&
    rustLib.includes("header[0] != b'M' || header[1] != b'Z'") &&
    rustLib.includes('if let Err(ver_err) = verify_installer_integrity(&dest_path, is_msi, expected, expected_sha256.as_deref())') &&
    rustLib.includes('let _ = std::fs::remove_file(&dest_path);'),
    'src-tauri/src/lib.rs must verify installer integrity (size, magic header, SHA-256) and delete bad files before launching'
  );
  const verifyIdx = rustLib.indexOf('verify_installer_integrity(&dest_path');
  const launchIdx = rustLib.indexOf('launch_silent_in_place_update_windows(&dest_path', verifyIdx);
  assert.ok(verifyIdx > 0 && launchIdx > verifyIdx, 'verify_installer_integrity must execute strictly before launch_silent_in_place_update_windows');
  assert.equal(
    (rustLib.match(/const CREATE_NO_WINDOW: u32 = 0x0800_0000;/g) || []).length,
    1,
    'src-tauri/src/lib.rs should keep only the module-level CREATE_NO_WINDOW constant'
  );

  // 4. Bundled web assets stay synced after Poin 2 JS edits (android copy checked outside CI)
  for (const rel of [path.join('js', 'desktop-bridge.js'), path.join('js', 'cloud-sync.js')]) {
    assertBundledAssetSynced(rel);
  }
});

test('Poin 3 & 4 widget consistency and UX fixes: sync status banners, quick-add status dot, shared tx labels, and rose >85% progress bar', () => {
  const widgetDataStore = readText('android', 'app', 'src', 'main', 'java', 'com', 'fintrack', 'finance', 'WidgetDataStore.java');
  const cloudHelper = readText('android', 'app', 'src', 'main', 'java', 'com', 'fintrack', 'finance', 'CloudWidgetSyncHelper.java');
  const bridgePlugin = readText('android', 'app', 'src', 'main', 'java', 'com', 'fintrack', 'finance', 'FinTrackWidgetBridgePlugin.java');
  const summaryProv = readText('android', 'app', 'src', 'main', 'java', 'com', 'fintrack', 'finance', 'FinTrackSummaryWidgetProvider.java');
  const analysisProv = readText('android', 'app', 'src', 'main', 'java', 'com', 'fintrack', 'finance', 'FinTrackAnalysisWidgetProvider.java');
  const txProv = readText('android', 'app', 'src', 'main', 'java', 'com', 'fintrack', 'finance', 'FinTrackTransactionsWidgetProvider.java');
  const txSvc = readText('android', 'app', 'src', 'main', 'java', 'com', 'fintrack', 'finance', 'FinTrackTxWidgetService.java');
  const qaProv = readText('android', 'app', 'src', 'main', 'java', 'com', 'fintrack', 'finance', 'FinTrackQuickAddWidgetProvider.java');
  const summaryXml = readText('android', 'app', 'src', 'main', 'res', 'layout', 'widget_summary.xml');
  const analysisXml = readText('android', 'app', 'src', 'main', 'res', 'layout', 'widget_analysis.xml');
  const txXml = readText('android', 'app', 'src', 'main', 'res', 'layout', 'widget_transactions.xml');
  const qaXml = readText('android', 'app', 'src', 'main', 'res', 'layout', 'widget_quick_add.xml');

  // 1. All 6 new status banner & dot drawables exist
  for (const name of [
    'widget_status_banner_warn_light.xml',
    'widget_status_banner_warn_dark.xml',
    'widget_status_banner_err_light.xml',
    'widget_status_banner_err_dark.xml',
    'widget_status_dot_warn.xml',
    'widget_status_dot_err.xml'
  ]) {
    assert.ok(fs.existsSync(path.join(rootDir, 'android', 'app', 'src', 'main', 'res', 'drawable', name)), `Drawable ${name} must exist`);
  }

  // 2. WidgetDataStore tracks sync state, pending count, shared label formatter, and status banner helper
  assert.ok(
    widgetDataStore.includes('KEY_WIDGET_SYNC_STATE = "widget_sync_state"') &&
    widgetDataStore.includes('public static String getSyncState(Context context)') &&
    widgetDataStore.includes('public static void setSyncState(Context context, String state)') &&
    widgetDataStore.includes('public static synchronized int getPendingCloudCount(Context context)') &&
    widgetDataStore.includes('public static String formatTxDisplayLabel(JSONObject tx)') &&
    widgetDataStore.includes('public static void applySyncStatusBanner(') &&
    widgetDataStore.includes('Login Google terputus • Ketuk untuk login') &&
    widgetDataStore.includes('createTabIntent(context, appWidgetId, piOffset, "settings")'),
    'WidgetDataStore.java must provide sync state, pending count, shared label formatter, and status banner helper'
  );

  // 3. CloudWidgetSyncHelper wraps internal sync and resets isSyncRunning only once in outer finally
  assert.ok(
    cloudHelper.includes('syncFromCloudBlockingInternal(appCtx, force)') &&
    cloudHelper.includes('WidgetDataStore.setSyncState(appCtx, nextState);') &&
    (cloudHelper.match(/^\s*isSyncRunning = false;/gm) || []).length === 1,
    'CloudWidgetSyncHelper.java must update sync state for every exit path and reset isSyncRunning exactly once'
  );
  assert.ok(bridgePlugin.includes('WidgetDataStore.setSyncState(getContext(), "synced");'), 'FinTrackWidgetBridgePlugin.syncSnapshot must mark sync state synced');

  // 4. All 4 widget providers & layouts show status badge/banner, share tx labels, and toggle rose >85% progress bar
  assert.ok(summaryXml.includes('id="@+id/widget_sync_banner"') && summaryProv.includes('applySyncStatusBanner(') && summaryProv.includes('formatTxDisplayLabel(t)'));
  assert.ok(txXml.includes('id="@+id/widget_sync_banner"') && txProv.includes('applySyncStatusBanner(') && txSvc.includes('formatTxDisplayLabel(tx)'));
  assert.ok(
    analysisXml.includes('id="@+id/widget_sync_banner"') &&
    analysisXml.includes('id="@+id/prog_expense_ratio_rose"') &&
    analysisProv.includes('applySyncStatusBanner(') &&
    analysisProv.includes('formatTxDisplayLabel(t)') &&
    analysisProv.includes('boolean isOverRatio = ratioPct > 85d;') &&
    analysisProv.includes('R.id.prog_expense_ratio_rose'),
    'Analysis widget must include sync banner, shared tx labels, and rose >85% progress bar toggle'
  );
  assert.ok(qaXml.includes('id="@+id/widget_quick_add_status_dot"') && qaProv.includes('widget_status_dot_err') && qaProv.includes('widget_status_dot_warn'));

  // 5. quick-add.html matches bundled web assets (android copy checked outside CI)
  assertBundledAssetSynced('quick-add.html');
});

test('Poin 5 security hardening: Tauri/Express CSP, SRI hashes, Android allowBackup=false, and OAuth token migration out of localStorage', () => {
  const tauriConf = JSON.parse(readText('src-tauri', 'tauri.conf.json'));
  const serverJs = readText('server.js');
  const html = readText('index.html');
  const manifestXml = readText('android', 'app', 'src', 'main', 'AndroidManifest.xml');
  const cloudJs = readText('js', 'cloud-sync.js');

  // 1. Tauri CSP is enabled, excludes unsafe-eval, disables nonce injection that breaks Tailwind Play CDN/inline handlers, and enforces object-src/base-uri/frame-ancestors
  const tauriCsp = String(tauriConf?.app?.security?.csp || '');
  const disabledCspMods = tauriConf?.app?.security?.dangerousDisableAssetCspModification;
  assert.ok(
    tauriCsp.includes("default-src 'self'") &&
    !tauriCsp.includes("'unsafe-eval'") &&
    tauriCsp.includes("object-src 'none'") &&
    tauriCsp.includes("base-uri 'self'") &&
    tauriCsp.includes("frame-ancestors 'none'") &&
    tauriCsp.includes('http://tauri.localhost') &&
    tauriCsp.includes('ipc:') &&
    tauriCsp.includes('https://www.googleapis.com') &&
    tauriCsp.includes('https://accounts.google.com') &&
    tauriCsp.includes('https://api.github.com') &&
    tauriCsp.includes('http://localhost:14200') &&
    Array.isArray(disabledCspMods) &&
    disabledCspMods.includes('script-src') &&
    disabledCspMods.includes('style-src'),
    'src-tauri/tauri.conf.json must define a strict CSP with Tauri v2 origins and disable auto-nonce injection for script-src/style-src'
  );

  // 2. Express server emits CSP and COOP headers without breaking iframe preview
  assert.ok(
    serverJs.includes("res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');") &&
    serverJs.includes("'Content-Security-Policy'") &&
    !serverJs.includes("frame-ancestors 'none'"),
    'server.js must emit CSP and COOP headers while allowing preview iframe embedding'
  );

  // 3. index.html includes referrer policy and exact SHA-384 SRI on pinned CDN scripts
  assert.ok(
    html.includes('<meta name="referrer" content="strict-origin-when-cross-origin" />') &&
    html.includes('chart.js@4.6.3/dist/chart.umd.min.js" integrity="sha384-15+MaZPOQzB6LgzespevqKOM2SRE6r5627BhWsFOtm0OQQS0adbw35Gsmt3mxPVE" crossorigin="anonymous"') &&
    html.includes('lucide@1.94.0/dist/umd/lucide.min.js" integrity="sha384-79V7K2ABx1XIcmhJL1nqxIhJIS15boHtocvm5iUGC1xZ+f/rBP81SSy2YJm/k6OG" crossorigin="anonymous"'),
    'index.html must include referrer meta tag and SHA-384 SRI integrity on pinned Chart.js & Lucide scripts'
  );

  // 4. Android disables ADB/cloud backup extraction
  assert.ok(
    manifestXml.includes('android:allowBackup="false"') && !manifestXml.includes('android:allowBackup="true"'),
    'AndroidManifest.xml must set android:allowBackup="false"'
  );

  // 5. cloud-sync.js stores OAuth access tokens in memory/sessionStorage only & migrates legacy localStorage copy
  assert.ok(!cloudJs.includes("localStorage.setItem('vf_gdrive_access_token'"), 'cloud-sync.js must never write OAuth access tokens to persistent localStorage');
  assert.equal((cloudJs.match(/localStorage\.getItem\('vf_gdrive_access_token'\)/g) || []).length, 1, 'Only the one-time migration helper may read legacy vf_gdrive_access_token from localStorage');

  const helperMatch = cloudJs.match(/function getStoredGdriveAccessToken\(\) \{[\s\S]*?\nfunction isGdriveTokenValid\(/);
  assert.ok(helperMatch, 'cloud-sync.js must define centralized OAuth token helpers');
  const helperCode = helperMatch[0].replace(/\nfunction isGdriveTokenValid\($/, '');
  const ls = new Map([['vf_gdrive_access_token', 'legacy-tok']]);
  const ss = new Map();
  const ctx = vm.createContext({
    gdriveAccessToken: null,
    localStorage: { getItem: k => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, v), removeItem: k => ls.delete(k) },
    sessionStorage: { getItem: k => (ss.has(k) ? ss.get(k) : null), setItem: (k, v) => ss.set(k, v), removeItem: k => ss.delete(k) }
  });
  vm.runInContext(helperCode, ctx);
  assert.equal(ctx.getStoredGdriveAccessToken(), 'legacy-tok');
  assert.equal(ss.get('vf_gdrive_access_token'), 'legacy-tok');
  assert.equal(ls.has('vf_gdrive_access_token'), false, 'Legacy token must be removed from localStorage after migration');
  ctx.setStoredGdriveAccessToken('fresh-tok');
  assert.equal(ss.get('vf_gdrive_access_token'), 'fresh-tok');
  assert.equal(ls.has('vf_gdrive_access_token'), false);
  ctx.clearStoredGdriveAccessToken();
  assert.equal(ctx.getStoredGdriveAccessToken(), null);
  assert.equal(ss.has('vf_gdrive_access_token'), false);

  // 6. Bundled web assets stay synced after Poin 5 edits (android copy checked outside CI)
  for (const rel of ['index.html', path.join('js', 'cloud-sync.js')]) {
    assertBundledAssetSynced(rel);
  }
});



