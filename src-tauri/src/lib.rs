use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Mutex,
};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, TrayIconBuilder, TrayIconEvent},
    webview::NewWindowResponse,
    AppHandle, Emitter, LogicalSize, Manager, Theme, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as AutostartManagerExt};
use tauri_plugin_opener::OpenerExt;

mod desktop_oauth;

const MAIN_WINDOW_LABEL: &str = "main";
const TRAY_POPUP_LABEL: &str = "tray-popup";
const APP_NAME: &str = "FinTrack";
const INSTALLER_FILE_PREFIX: &str = "FinTrack";
const AUTOSTART_ARG: &str = "--autostart";
const USER_AGENT: &str = "FinTrack-Desktop-Updater/1.0";
const LOCALHOST_PORT: u16 = 14200;
#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct WindowState {
    maximized: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
struct DesktopPrefs {
    minimize_to_tray: bool,
    dark_mode: bool,
}

impl Default for DesktopPrefs {
    fn default() -> Self {
        Self {
            minimize_to_tray: true,
            dark_mode: false,
        }
    }
}

struct DesktopRuntimeState {
    minimize_to_tray: Mutex<bool>,
    dark_mode: Mutex<bool>,
    is_exiting: Mutex<bool>,
    last_installer_path: Mutex<Option<String>>,
    tray_show_seq: AtomicU64,
    tray_revealed_seq: AtomicU64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopInfo {
    is_tauri: bool,
    os: String,
    arch: String,
    version: String,
    app_name: String,
    identifier: String,
    autostart_enabled: bool,
    minimize_to_tray: bool,
    dark_mode: bool,
    started_hidden: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReleaseAssetInfo {
    name: String,
    download_url: String,
    size: u64,
    kind: String, // "nsis" | "msi"
    #[serde(default)]
    sha256: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GithubReleaseInfo {
    repo: String,
    tag_name: String,
    version: String,
    release_name: String,
    body: String,
    html_url: String,
    published_at: String,
    prerelease: bool,
    asset: Option<ReleaseAssetInfo>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgressEvent {
    status: String, // "checking" | "downloading" | "launching" | "error" | "done"
    progress_pct: u8,
    downloaded_bytes: u64,
    total_bytes: u64,
    message: String,
    file_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct InstallResult {
    ok: bool,
    file_path: String,
    message: String,
}

fn app_data_file(app: &AppHandle, file_name: &str) -> Option<PathBuf> {
    let dir = app.path().app_data_dir().ok()?;
    let _ = fs::create_dir_all(&dir);
    Some(dir.join(file_name))
}

fn load_window_state(app: &AppHandle) -> WindowState {
    app_data_file(app, "window-state.json")
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|raw| serde_json::from_str::<WindowState>(&raw).ok())
        .unwrap_or_default()
}

fn save_window_state(app: &AppHandle, state: &WindowState) {
    if let Some(p) = app_data_file(app, "window-state.json") {
        if let Ok(raw) = serde_json::to_string_pretty(state) {
            let _ = fs::write(p, raw);
        }
    }
}

fn load_desktop_prefs(app: &AppHandle) -> DesktopPrefs {
    app_data_file(app, "desktop-prefs.json")
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|raw| serde_json::from_str::<DesktopPrefs>(&raw).ok())
        .unwrap_or_default()
}

fn save_desktop_prefs(app: &AppHandle, prefs: &DesktopPrefs) {
    if let Some(p) = app_data_file(app, "desktop-prefs.json") {
        if let Ok(raw) = serde_json::to_string_pretty(prefs) {
            let _ = fs::write(p, raw);
        }
    }
}

fn is_allowed_popup_url(url: &tauri::Url) -> bool {
    let raw = url.as_str();
    if raw.eq_ignore_ascii_case("about:blank") || url.scheme() == "about" {
        return true;
    }
    let Some(host) = url.host_str().map(|h| h.to_ascii_lowercase()) else {
        return false;
    };
    matches!(
        host.as_str(),
        "accounts.google.com"
            | "apis.google.com"
            | "firebaseapp.com"
            | "web.app"
            | "tauri.localhost"
            | "localhost"
            | "127.0.0.1"
    ) || host.ends_with(".firebaseapp.com")
        || host.ends_with(".web.app")
}

#[cfg(target_os = "windows")]
#[link(name = "dwmapi")]
extern "system" {
    fn DwmSetWindowAttribute(
        hwnd: *mut std::ffi::c_void,
        dw_attribute: u32,
        pv_attribute: *const std::ffi::c_void,
        cb_attribute: u32,
    ) -> i32;
}

#[cfg(target_os = "windows")]
fn apply_windows_dwm_titlebar(window: &WebviewWindow, dark: bool) {
    if let Ok(hwnd_val) = window.hwnd() {
        let hwnd = hwnd_val.0 as usize as *mut std::ffi::c_void;
        let use_dark: i32 = if dark { 1 } else { 0 };
        // BGR format 0x00BBGGRR: dark #0f172a -> 0x002A170F, light emerald #059669 -> 0x00699605
        let caption_color: u32 = if dark { 0x002A_170F } else { 0x0069_9605 };
        let text_color: u32 = 0x00FF_FFFF;
        unsafe {
            let _ = DwmSetWindowAttribute(
                hwnd,
                20, // DWMWA_USE_IMMERSIVE_DARK_MODE
                &use_dark as *const i32 as *const std::ffi::c_void,
                std::mem::size_of::<i32>() as u32,
            );
            let _ = DwmSetWindowAttribute(
                hwnd,
                35, // DWMWA_CAPTION_COLOR (Windows 11)
                &caption_color as *const u32 as *const std::ffi::c_void,
                std::mem::size_of::<u32>() as u32,
            );
            let _ = DwmSetWindowAttribute(
                hwnd,
                36, // DWMWA_TEXT_COLOR (Windows 11)
                &text_color as *const u32 as *const std::ffi::c_void,
                std::mem::size_of::<u32>() as u32,
            );
        }
    }
}

fn apply_window_titlebar_theme(window: &WebviewWindow, dark: bool) {
    let _ = window.set_theme(Some(if dark { Theme::Dark } else { Theme::Light }));
    #[cfg(target_os = "windows")]
    apply_windows_dwm_titlebar(window, dark);
}

fn build_page_webview_url(page: &str, query: Option<&str>) -> Result<WebviewUrl, String> {
    if cfg!(dev) {
        let rel = match query {
            Some(q) if !q.is_empty() => format!("{page}?{q}"),
            _ => page.to_string(),
        };
        Ok(WebviewUrl::App(rel.into()))
    } else {
        let path_part = if page == "index.html" {
            String::new()
        } else {
            page.to_string()
        };
        let full = match query {
            Some(q) if !q.is_empty() => format!("http://localhost:{LOCALHOST_PORT}/{path_part}?{q}"),
            _ if !path_part.is_empty() => format!("http://localhost:{LOCALHOST_PORT}/{path_part}"),
            _ => format!("http://localhost:{LOCALHOST_PORT}"),
        };
        let parsed = tauri::Url::parse(&full).map_err(|e| format!("URL localhost tidak valid: {e}"))?;
        Ok(WebviewUrl::External(parsed))
    }
}

fn build_app_webview_url(query: Option<&str>) -> Result<WebviewUrl, String> {
    build_page_webview_url("index.html", query)
}

fn tray_popup_spec(kind: &str) -> (&'static str, f64, f64, f64, f64) {
    match kind {
        "balances" => ("Saldo Sumber Dana — FinTrack", 390.0, 476.0, 320.0, 340.0),
        "bills" => ("Tagihan Bulan Ini — FinTrack", 442.0, 494.0, 340.0, 360.0),
        "update" => ("Pembaruan Aplikasi — FinTrack", 540.0, 500.0, 440.0, 380.0),
        _ => ("Catat Transaksi — FinTrack", 700.0, 532.0, 640.0, 490.0),
    }
}

fn reveal_tray_popup(app: &AppHandle, seq: u64) {
    if let Some(st) = app.try_state::<DesktopRuntimeState>() {
        let current_seq = st.tray_show_seq.load(Ordering::SeqCst);
        if seq != current_seq {
            return;
        }
        let prev = st.tray_revealed_seq.swap(seq, Ordering::SeqCst);
        if prev >= seq {
            return;
        }
    }
    let app_main = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(win) = app_main.get_webview_window(TRAY_POPUP_LABEL) {
            let _ = win.unminimize();
            let _ = win.show();
            let _ = win.set_focus();
        }
    });
}

fn reset_tray_popup_to_standby(app: &AppHandle) {
    let dark_mode = app
        .try_state::<DesktopRuntimeState>()
        .map(|s| *s.dark_mode.lock().unwrap_or_else(|e| e.into_inner()))
        .unwrap_or(false);
    let _ = app.emit_to(
        TRAY_POPUP_LABEL,
        "fintrack-tray-show-view",
        serde_json::json!({ "mode": "standby", "darkMode": dark_mode, "seq": 0 }),
    );
}

fn ensure_tray_popup_window(app: &AppHandle, initial_mode: &str, visible: bool) -> Result<WebviewWindow, String> {
    if let Some(existing) = app.get_webview_window(TRAY_POPUP_LABEL) {
        return Ok(existing);
    }

    let (title, width, height, min_w, min_h) = tray_popup_spec(initial_mode);
    let url = build_app_webview_url(Some("tray-mode=standby"))?;
    let dark_mode = app
        .try_state::<DesktopRuntimeState>()
        .map(|s| *s.dark_mode.lock().unwrap_or_else(|e| e.into_inner()))
        .unwrap_or(false);
    let opener_handle = app.clone();

    let mut builder = WebviewWindowBuilder::new(app, TRAY_POPUP_LABEL, url)
        .title(title)
        .inner_size(width, height)
        .min_inner_size(min_w, min_h)
        .center()
        .shadow(true)
        .resizable(true)
        .visible(visible)
        .always_on_top(false)
        .theme(Some(if dark_mode { Theme::Dark } else { Theme::Light }))
        .disable_drag_drop_handler()
        .on_new_window(move |target_url, _features| {
            if is_allowed_popup_url(&target_url) {
                NewWindowResponse::Allow
            } else {
                if matches!(target_url.scheme(), "http" | "https") {
                    let _ = opener_handle.opener().open_url(target_url.as_str(), None::<&str>);
                }
                NewWindowResponse::Deny
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon).map_err(|e| format!("Gagal memasang ikon jendela: {e}"))?;
    }

    let win = builder
        .build()
        .map_err(|e| format!("Gagal menyiapkan jendela tray popup: {e}"))?;
    apply_window_titlebar_theme(&win, dark_mode);
    Ok(win)
}

fn open_or_focus_popup_window(app: &AppHandle, kind: &str) -> Result<(), String> {
    let dark_mode = app
        .try_state::<DesktopRuntimeState>()
        .map(|s| *s.dark_mode.lock().unwrap_or_else(|e| e.into_inner()))
        .unwrap_or(false);

    if matches!(kind, "quick-add" | "balances" | "bills" | "update") {
        let (title, width, height, min_w, min_h) = tray_popup_spec(kind);
        let existed = app.get_webview_window(TRAY_POPUP_LABEL).is_some();
        let seq = app
            .try_state::<DesktopRuntimeState>()
            .map(|s| s.tray_show_seq.fetch_add(1, Ordering::SeqCst) + 1)
            .unwrap_or(1);
        let win = ensure_tray_popup_window(app, kind, false)?;
        if existed {
            let _ = win.hide();
        }
        let _ = win.set_title(title);
        let _ = win.set_min_size(Some(LogicalSize::new(min_w, min_h)));
        let _ = win.set_size(LogicalSize::new(width, height));
        let _ = win.center();
        apply_window_titlebar_theme(&win, dark_mode);
        let _ = win.emit(
            "fintrack-tray-show-view",
            serde_json::json!({ "mode": kind, "darkMode": dark_mode, "seq": seq }),
        );
        // Tampilkan jendela setelah webview selesai merender konten baru lewat tray_popup_ready (fallback max 220ms / 460ms)
        let app_fallback = app.clone();
        let win_clone = win.clone();
        let mode_owned = kind.to_string();
        std::thread::spawn(move || {
            if !existed {
                std::thread::sleep(Duration::from_millis(200));
                let _ = win_clone.emit(
                    "fintrack-tray-show-view",
                    serde_json::json!({ "mode": mode_owned, "darkMode": dark_mode, "seq": seq }),
                );
                std::thread::sleep(Duration::from_millis(260));
            } else {
                std::thread::sleep(Duration::from_millis(220));
            }
            reveal_tray_popup(&app_fallback, seq);
        });
        return Ok(());
    }

    Err("Jenis jendela pop-up tidak dikenal.".to_string())
}

fn emit_main_visibility(app: &AppHandle, visible: bool) {
    let _ = app.emit_to(
        MAIN_WINDOW_LABEL,
        "fintrack-main-visibility",
        serde_json::json!({ "visible": visible }),
    );
}

fn focus_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window(MAIN_WINDOW_LABEL) {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        emit_main_visibility(app, true);
    }
}

fn spawn_system_wake_watchdog(app: AppHandle) {
    std::thread::spawn(move || {
        let mut last_mono = Instant::now();
        let mut last_sys = SystemTime::now();
        let mut last_hour_bucket = last_sys
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs() / 3600)
            .unwrap_or(0);

        loop {
            std::thread::sleep(Duration::from_secs(10));
            let now_mono = Instant::now();
            let now_sys = SystemTime::now();
            let mono_ms = now_mono.saturating_duration_since(last_mono).as_millis() as u64;
            let sys_ms = now_sys
                .duration_since(last_sys)
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            let now_hour_bucket = now_sys
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_secs() / 3600)
                .unwrap_or(last_hour_bucket);

            last_mono = now_mono;
            last_sys = now_sys;

            if sys_ms > 25_000 || mono_ms > 25_000 {
                let _ = app.emit_to(
                    MAIN_WINDOW_LABEL,
                    "fintrack-system-wake",
                    serde_json::json!({
                        "reason": "sleep_or_hibernate",
                        "deltaMs": sys_ms.max(mono_ms)
                    }),
                );
            } else if now_hour_bucket != last_hour_bucket {
                let _ = app.emit_to(
                    MAIN_WINDOW_LABEL,
                    "fintrack-system-wake",
                    serde_json::json!({
                        "reason": "time_boundary",
                        "deltaMs": sys_ms.max(mono_ms)
                    }),
                );
            }
            last_hour_bucket = now_hour_bucket;
        }
    });
}

fn emit_update_progress(
    app: &AppHandle,
    status: &str,
    progress_pct: u8,
    downloaded_bytes: u64,
    total_bytes: u64,
    message: impl Into<String>,
    file_path: Option<String>,
) {
    let _ = app.emit(
        "desktop-update-progress",
        UpdateProgressEvent {
            status: status.to_string(),
            progress_pct: progress_pct.min(100),
            downloaded_bytes,
            total_bytes,
            message: message.into(),
            file_path,
        },
    );
}

fn validate_repo_slug(input: &str) -> Result<String, String> {
    let cleaned = input
        .trim()
        .trim_start_matches("https://github.com/")
        .trim_start_matches("http://github.com/")
        .trim_start_matches("https://www.github.com/")
        .trim_start_matches("http://www.github.com/")
        .trim_end_matches(".git")
        .trim_matches('/');
    let parts: Vec<&str> = cleaned.split('/').filter(|p| !p.is_empty()).collect();
    if parts.len() != 2 {
        return Err("Format repositori GitHub tidak valid. Gunakan format owner/nama-repo.".to_string());
    }
    let valid_part = |s: &str| {
        !s.is_empty()
            && s.len() <= 100
            && s.chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
    };
    if !valid_part(parts[0]) || !valid_part(parts[1]) {
        return Err("Nama owner atau repositori GitHub mengandung karakter yang tidak diizinkan.".to_string());
    }
    Ok(format!("{}/{}", parts[0], parts[1]))
}

fn validate_download_url(raw_url: &str) -> Result<String, String> {
    let trimmed = raw_url.trim();
    let parsed = tauri::Url::parse(trimmed)
        .map_err(|_| "URL unduhan rilis tidak valid.".to_string())?;
    if parsed.scheme() != "https" {
        return Err("URL unduhan wajib menggunakan protokol HTTPS.".to_string());
    }
    let host = parsed
        .host_str()
        .map(|h| h.to_ascii_lowercase())
        .unwrap_or_default();
    let allowed = host == "github.com"
        || host.ends_with(".github.com")
        || host == "githubusercontent.com"
        || host.ends_with(".githubusercontent.com");
    if !allowed {
        return Err(
            "URL unduhan ditolak karena bukan berasal dari domain resmi github.com / githubusercontent.com."
                .to_string(),
        );
    }
    Ok(trimmed.to_string())
}

fn normalize_semver(ver: &str) -> String {
    let s = ver.trim().trim_start_matches(['v', 'V']);
    let mut nums = Vec::new();
    for part in s.split(['.', '-', '+']) {
        if nums.len() >= 3 {
            break;
        }
        if let Ok(n) = part.parse::<u32>() {
            nums.push(n);
        } else {
            break;
        }
    }
    while nums.len() < 3 {
        nums.push(0);
    }
    format!("{}.{}.{}", nums[0], nums[1], nums[2])
}

fn parse_semver_tuple(ver: &str) -> (u32, u32, u32) {
    let norm = normalize_semver(ver);
    let parts: Vec<u32> = norm.split('.').filter_map(|p| p.parse::<u32>().ok()).collect();
    (
        *parts.first().unwrap_or(&0),
        *parts.get(1).unwrap_or(&0),
        *parts.get(2).unwrap_or(&0),
    )
}

fn sanitize_version_for_filename(ver: &str) -> String {
    let v = normalize_semver(ver);
    v.chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '.')
        .collect()
}

fn build_ureq_agent(timeout_secs: u64) -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(12))
        .timeout_read(Duration::from_secs(timeout_secs))
        .timeout_write(Duration::from_secs(15))
        .build()
}

#[cfg(target_os = "windows")]
fn system_curl_path() -> PathBuf {
    let root = std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".to_string());
    let candidate = PathBuf::from(root).join("System32").join("curl.exe");
    if candidate.exists() {
        candidate
    } else {
        PathBuf::from("curl.exe")
    }
}

#[cfg(target_os = "windows")]
fn fetch_json_with_windows_curl(url: &str) -> Result<serde_json::Value, String> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    let output = Command::new(system_curl_path())
        .creation_flags(CREATE_NO_WINDOW)
        .args([
            "-sSLf",
            "--max-time",
            "25",
            "--retry",
            "1",
            "-H",
            "Accept: application/vnd.github+json",
            "-H",
            &format!("User-Agent: {USER_AGENT}"),
            url,
        ])
        .output()
        .map_err(|e| format!("Gagal menjalankan curl.exe sistem: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            format!("Permintaan curl.exe gagal (kode {:?}).", output.status.code())
        } else {
            format!("Permintaan curl.exe gagal: {stderr}")
        });
    }

    serde_json::from_slice::<serde_json::Value>(&output.stdout)
        .map_err(|e| format!("Respon JSON GitHub tidak valid: {e}"))
}

fn fetch_github_json(url: &str) -> Result<serde_json::Value, String> {
    let agent = build_ureq_agent(20);
    let mut last_err = String::new();

    for attempt in 0..2 {
        let resp = agent
            .get(url)
            .set("Accept", "application/vnd.github+json")
            .set("User-Agent", USER_AGENT)
            .set("Connection", "close")
            .call();

        match resp {
            Ok(r) => {
                return r
                    .into_json::<serde_json::Value>()
                    .map_err(|e| format!("Gagal membaca respon JSON GitHub: {e}"));
            }
            Err(ureq::Error::Status(code, r)) => {
                let body = r.into_string().unwrap_or_default();
                if code == 404 {
                    return Err("Rilis GitHub tidak ditemukan (HTTP 404). Pastikan repositori publik & sudah memiliki Release.".to_string());
                }
                if code == 403 {
                    return Err("Akses API GitHub dibatasi sementara (HTTP 403 / rate limit). Coba beberapa menit lagi.".to_string());
                }
                last_err = format!("HTTP {code} dari GitHub API: {}", body.chars().take(180).collect::<String>());
                break;
            }
            Err(e) => {
                last_err = e.to_string();
                if attempt == 0 {
                    std::thread::sleep(Duration::from_millis(650));
                }
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        match fetch_json_with_windows_curl(url) {
            Ok(val) => return Ok(val),
            Err(curl_err) => {
                return Err(format!("{last_err} | Fallback Schannel: {curl_err}"));
            }
        }
    }

    #[cfg(not(target_os = "windows"))]
    Err(format!("Gagal menghubungi GitHub API: {last_err}"))
}

fn extract_sha256_digest(asset_val: &serde_json::Value) -> Option<String> {
    let raw = asset_val.get("digest").and_then(|v| v.as_str()).unwrap_or("").trim();
    let stripped = raw
        .strip_prefix("sha256:")
        .or_else(|| raw.strip_prefix("SHA256:"))
        .unwrap_or(raw)
        .trim();
    if stripped.len() == 64 && stripped.bytes().all(|b| b.is_ascii_hexdigit()) {
        Some(stripped.to_ascii_lowercase())
    } else {
        None
    }
}

fn pick_windows_asset(assets: &[serde_json::Value]) -> Option<ReleaseAssetInfo> {
    let mut nsis_asset: Option<ReleaseAssetInfo> = None;
    let mut msi_asset: Option<ReleaseAssetInfo> = None;

    for a in assets {
        let name = a.get("name").and_then(|v| v.as_str()).unwrap_or("").trim();
        let lower = name.to_ascii_lowercase();
        let url = a
            .get("browser_download_url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim();
        let size = a.get("size").and_then(|v| v.as_u64()).unwrap_or(0);
        let sha256 = extract_sha256_digest(a);
        if name.is_empty() || url.is_empty() || validate_download_url(url).is_err() {
            continue;
        }
        if lower.ends_with(".exe") && nsis_asset.is_none() {
            nsis_asset = Some(ReleaseAssetInfo {
                name: name.to_string(),
                download_url: url.to_string(),
                size,
                kind: "nsis".to_string(),
                sha256,
            });
        } else if lower.ends_with(".msi") && msi_asset.is_none() {
            msi_asset = Some(ReleaseAssetInfo {
                name: name.to_string(),
                download_url: url.to_string(),
                size,
                kind: "msi".to_string(),
                sha256,
            });
        }
    }

    nsis_asset.or(msi_asset)
}

fn pick_best_release(repo: &str, json_val: serde_json::Value) -> Result<GithubReleaseInfo, String> {
    let list: Vec<serde_json::Value> = if let Some(arr) = json_val.as_array() {
        arr.clone()
    } else if json_val.is_object() {
        vec![json_val]
    } else {
        vec![]
    };

    let mut candidates: Vec<&serde_json::Value> = list
        .iter()
        .filter(|r| {
            let is_draft = r.get("draft").and_then(|v| v.as_bool()).unwrap_or(false);
            let tag = r.get("tag_name").and_then(|v| v.as_str()).unwrap_or("").trim();
            !is_draft && !tag.is_empty()
        })
        .collect();

    if candidates.is_empty() {
        return Err("Belum ada GitHub Release publik pada repositori ini.".to_string());
    }

    candidates.sort_by(|a, b| {
        let ta = a.get("tag_name").and_then(|v| v.as_str()).unwrap_or("");
        let tb = b.get("tag_name").and_then(|v| v.as_str()).unwrap_or("");
        let cmp = parse_semver_tuple(tb).cmp(&parse_semver_tuple(ta));
        if cmp != std::cmp::Ordering::Equal {
            return cmp;
        }
        let pa = a.get("prerelease").and_then(|v| v.as_bool()).unwrap_or(false);
        let pb = b.get("prerelease").and_then(|v| v.as_bool()).unwrap_or(false);
        if pa != pb {
            return pa.cmp(&pb);
        }
        let a_win = a
            .get("assets")
            .and_then(|v| v.as_array())
            .and_then(|arr| pick_windows_asset(arr))
            .is_some();
        let b_win = b
            .get("assets")
            .and_then(|v| v.as_array())
            .and_then(|arr| pick_windows_asset(arr))
            .is_some();
        b_win.cmp(&a_win)
    });

    let chosen = candidates[0];
    let tag_name = chosen
        .get("tag_name")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let version = normalize_semver(&tag_name);
    let release_name = chosen
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or(&tag_name)
        .to_string();
    let body = chosen
        .get("body")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let html_url = chosen
        .get("html_url")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let published_at = chosen
        .get("published_at")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let prerelease = chosen
        .get("prerelease")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let asset = chosen
        .get("assets")
        .and_then(|v| v.as_array())
        .and_then(|arr| pick_windows_asset(arr));

    Ok(GithubReleaseInfo {
        repo: repo.to_string(),
        tag_name,
        version,
        release_name,
        body,
        html_url,
        published_at,
        prerelease,
        asset,
    })
}

#[cfg(target_os = "windows")]
fn download_with_windows_curl(
    app: &AppHandle,
    url: &str,
    dest_path: &Path,
    expected_size: u64,
) -> Result<u64, String> {
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};

    let _ = fs::remove_file(dest_path);
    let mut child = Command::new(system_curl_path())
        .creation_flags(CREATE_NO_WINDOW)
        .args([
            "-sSLf",
            "--connect-timeout",
            "15",
            "--max-time",
            "300",
            "--retry",
            "2",
            "-A",
            USER_AGENT,
            "-o",
            &dest_path.to_string_lossy(),
            url,
        ])
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Gagal memulai curl.exe sistem: {e}"))?;

    let mut last_emit = Instant::now();
    loop {
        if let Some(status) = child
            .try_wait()
            .map_err(|e| format!("Gagal memantau unduhan curl.exe: {e}"))?
        {
            if status.success() {
                let final_size = fs::metadata(dest_path).map(|m| m.len()).unwrap_or(0);
                if final_size == 0 {
                    return Err("File installer hasil unduhan kosong.".to_string());
                }
                emit_update_progress(
                    app,
                    "downloading",
                    100,
                    final_size,
                    if expected_size > 0 { expected_size } else { final_size },
                    "Unduhan selesai, menyiapkan pemasangan...",
                    Some(dest_path.to_string_lossy().to_string()),
                );
                return Ok(final_size);
            } else {
                let mut err_text = String::new();
                if let Some(mut stderr) = child.stderr.take() {
                    use std::io::Read;
                    let _ = stderr.read_to_string(&mut err_text);
                }
                let trimmed = err_text.trim();
                return Err(if trimmed.is_empty() {
                    format!("Unduhan via curl.exe gagal (kode {:?}).", status.code())
                } else {
                    format!("Unduhan via curl.exe gagal: {trimmed}")
                });
            }
        }

        if last_emit.elapsed() >= Duration::from_millis(220) {
            let cur_size = fs::metadata(dest_path).map(|m| m.len()).unwrap_or(0);
            let pct = if expected_size > 0 {
                ((cur_size.saturating_mul(100)) / expected_size).min(99) as u8
            } else {
                0
            };
            emit_update_progress(
                app,
                "downloading",
                pct,
                cur_size,
                expected_size,
                "Mengunduh installer Windows (fallback TLS sistem)...",
                Some(dest_path.to_string_lossy().to_string()),
            );
            last_emit = Instant::now();
        }
        std::thread::sleep(Duration::from_millis(180));
    }
}

fn download_installer_to_temp(
    app: &AppHandle,
    url: &str,
    version: &str,
    ext: &str,
    expected_size: u64,
) -> Result<PathBuf, String> {
    let valid_url = validate_download_url(url)?;
    let safe_ext = if ext.eq_ignore_ascii_case("msi") { "msi" } else { "exe" };
    let safe_ver = sanitize_version_for_filename(version);
    let file_name = format!("{INSTALLER_FILE_PREFIX}-v{safe_ver}-windows-setup.{safe_ext}");
    let dest_path = std::env::temp_dir().join(file_name);

    emit_update_progress(
        app,
        "downloading",
        0,
        0,
        expected_size,
        "Menghubungi server GitHub untuk mengunduh installer...",
        Some(dest_path.to_string_lossy().to_string()),
    );

    let agent = build_ureq_agent(120);
    let mut last_err = String::new();

    for attempt in 0..2 {
        let resp = agent
            .get(&valid_url)
            .set("User-Agent", USER_AGENT)
            .set("Connection", "close")
            .call();

        match resp {
            Ok(r) => {
                let header_len = r
                    .header("content-length")
                    .and_then(|v| v.parse::<u64>().ok())
                    .unwrap_or(0);
                let total = if header_len > 0 { header_len } else { expected_size };

                let mut reader = r.into_reader();
                let mut file = fs::File::create(&dest_path)
                    .map_err(|e| format!("Gagal membuat file installer sementara: {e}"))?;
                let mut buf = [0u8; 32 * 1024];
                let mut downloaded: u64 = 0;
                let mut last_emit = Instant::now();
                let mut read_failed: Option<String> = None;

                loop {
                    use std::io::{Read, Write};
                    match reader.read(&mut buf) {
                        Ok(0) => break,
                        Ok(n) => {
                            if let Err(e) = file.write_all(&buf[..n]) {
                                read_failed = Some(format!("Gagal menulis file installer: {e}"));
                                break;
                            }
                            downloaded += n as u64;
                            if last_emit.elapsed() >= Duration::from_millis(160) {
                                let pct = if total > 0 {
                                    ((downloaded.saturating_mul(100)) / total).min(99) as u8
                                } else {
                                    0
                                };
                                emit_update_progress(
                                    app,
                                    "downloading",
                                    pct,
                                    downloaded,
                                    total,
                                    "Mengunduh installer Windows...",
                                    Some(dest_path.to_string_lossy().to_string()),
                                );
                                last_emit = Instant::now();
                            }
                        }
                        Err(e) => {
                            read_failed = Some(e.to_string());
                            break;
                        }
                    }
                }

                if read_failed.is_none() && downloaded > 0 {
                    emit_update_progress(
                        app,
                        "downloading",
                        100,
                        downloaded,
                        if total > 0 { total } else { downloaded },
                        "Unduhan selesai, menyiapkan pemasangan...",
                        Some(dest_path.to_string_lossy().to_string()),
                    );
                    return Ok(dest_path);
                }

                last_err = read_failed.unwrap_or_else(|| "File installer kosong.".to_string());
                if attempt == 0 {
                    std::thread::sleep(Duration::from_millis(700));
                }
            }
            Err(e) => {
                last_err = e.to_string();
                if attempt == 0 {
                    std::thread::sleep(Duration::from_millis(700));
                }
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        match download_with_windows_curl(app, &valid_url, &dest_path, expected_size) {
            Ok(_) => return Ok(dest_path),
            Err(curl_err) => {
                return Err(format!("{last_err} | Fallback Schannel: {curl_err}"));
            }
        }
    }

    #[cfg(not(target_os = "windows"))]
    Err(format!("Gagal mengunduh installer: {last_err}"))
}

#[cfg(target_os = "windows")]
fn compute_sha256_via_certutil(path: &Path) -> Result<String, String> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    let output = Command::new("certutil.exe")
        .creation_flags(CREATE_NO_WINDOW)
        .args(["-hashfile", &path.to_string_lossy(), "SHA256"])
        .output()
        .map_err(|e| format!("Gagal menjalankan pemeriksaan SHA-256: {e}"))?;

    if !output.status.success() {
        return Err("Pemeriksaan SHA-256 installer gagal.".to_string());
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    for line in stdout.lines() {
        let compact: String = line.chars().filter(|c| !c.is_whitespace()).collect();
        if compact.len() == 64 && compact.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Ok(compact.to_ascii_lowercase());
        }
    }
    Err("Format hasil SHA-256 dari sistem tidak dikenali.".to_string())
}

fn verify_installer_integrity(
    path: &Path,
    is_msi: bool,
    expected_size: u64,
    expected_sha256: Option<&str>,
) -> Result<(), String> {
    let meta = std::fs::metadata(path)
        .map_err(|e| format!("File installer tidak dapat dibaca: {e}"))?;
    let actual_size = meta.len();
    if actual_size == 0 {
        return Err("File installer kosong.".to_string());
    }
    if expected_size > 0 && actual_size != expected_size {
        return Err(format!(
            "Ukuran file installer tidak cocok (diunduh {actual_size} byte, seharusnya {expected_size} byte)."
        ));
    }

    let mut header = [0u8; 8];
    let mut f = std::fs::File::open(path)
        .map_err(|e| format!("Gagal membaca header file installer: {e}"))?;
    let n = {
        use std::io::Read;
        f.read(&mut header)
            .map_err(|e| format!("Gagal membaca header file installer: {e}"))?
    };
    if is_msi {
        const MSI_MAGIC: [u8; 8] = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
        if n < 8 || header != MSI_MAGIC {
            return Err("Header file installer .msi tidak valid.".to_string());
        }
    } else if n < 2 || header[0] != b'M' || header[1] != b'Z' {
        return Err("Header file installer .exe tidak valid.".to_string());
    }

    if let Some(raw_exp) = expected_sha256 {
        let clean_exp = raw_exp
            .trim()
            .strip_prefix("sha256:")
            .or_else(|| raw_exp.trim().strip_prefix("SHA256:"))
            .unwrap_or(raw_exp.trim())
            .to_ascii_lowercase();
        if clean_exp.len() == 64 && clean_exp.bytes().all(|b| b.is_ascii_hexdigit()) {
            #[cfg(target_os = "windows")]
            {
                let actual_hash = compute_sha256_via_certutil(path)?;
                if actual_hash != clean_exp {
                    return Err("Verifikasi SHA-256 installer gagal: file tidak cocok dengan rilis GitHub.".to_string());
                }
            }
        }
    }

    Ok(())
}

#[cfg(target_os = "windows")]
fn ps_single_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', "''"))
}

#[cfg(target_os = "windows")]
fn launch_elevated_windows_command(target_path: &Path, args: &[String]) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    let file_quoted = ps_single_quote(&target_path.to_string_lossy());
    let arg_part = if args.is_empty() {
        String::new()
    } else {
        let joined = args
            .iter()
            .map(|a| ps_single_quote(a))
            .collect::<Vec<_>>()
            .join(",");
        format!(" -ArgumentList @({joined})")
    };

    let script = format!(
        "$ErrorActionPreference='Stop'; Start-Process -FilePath {file_quoted}{arg_part} -Verb RunAs"
    );

    let output = Command::new("powershell.exe")
        .creation_flags(CREATE_NO_WINDOW)
        .args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .output()
        .map_err(|e| format!("Gagal memanggil PowerShell untuk izin Administrator (UAC): {e}"))?;

    if output.status.success() {
        return Ok(());
    }

    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let combined = if !stderr.is_empty() { stderr } else { stdout };
    let low = combined.to_ascii_lowercase();

    if low.contains("1223")
        || low.contains("canceled")
        || low.contains("cancelled")
        || low.contains("dibatalkan")
        || low.contains("operation was canceled by the user")
    {
        return Err(
            "Permintaan izin Administrator (UAC) dibatalkan oleh pengguna. Anda dapat mencoba lagi atau membuka lokasi file installer secara manual."
                .to_string(),
        );
    }

    Err(if combined.is_empty() {
        format!(
            "Elevasi Administrator (UAC) gagal dijalankan (kode {:?}).",
            output.status.code()
        )
    } else {
        combined
    })
}

#[cfg(not(target_os = "windows"))]
fn launch_elevated_windows_command(_target_path: &Path, _args: &[String]) -> Result<(), String> {
    Err("Elevasi Administrator (UAC) hanya tersedia pada sistem operasi Windows.".to_string())
}

#[cfg(target_os = "windows")]
fn is_install_dir_writable() -> bool {
    let Ok(exe) = std::env::current_exe() else {
        return false;
    };
    let Some(dir) = exe.parent() else {
        return false;
    };
    let probe = dir.join(format!(".ft-write-check-{}", std::process::id()));
    match fs::write(&probe, b"ok") {
        Ok(()) => {
            let _ = fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

#[cfg(target_os = "windows")]
fn launch_silent_in_place_update_windows(installer_path: &Path, is_msi: bool) -> Result<bool, String> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    let current_exe = std::env::current_exe()
        .map_err(|e| format!("Gagal mendeteksi lokasi FinTrack.exe: {e}"))?;
    let installer_str = ps_single_quote(&installer_path.to_string_lossy());
    let exe_str = ps_single_quote(&current_exe.to_string_lossy());
    let runner_path = if is_msi {
        "'msiexec.exe'".to_string()
    } else {
        installer_str.clone()
    };
    let install_args = if is_msi {
        format!("'/i', {}, '/passive', '/norestart'", installer_str)
    } else {
        "'/S'".to_string()
    };

    let ps_script = format!(
        "$ErrorActionPreference = 'Stop'\r\n\
Start-Sleep -Milliseconds 1200\r\n\
$proc = Start-Process -FilePath {runner_path} -ArgumentList @({install_args}) -Wait -PassThru -WindowStyle Hidden\r\n\
if ($proc.ExitCode -ne 0) {{ exit $proc.ExitCode }}\r\n\
Start-Sleep -Milliseconds 900\r\n\
if (Test-Path {exe_str}) {{\r\n\
  Start-Process -FilePath {exe_str}\r\n\
}}\r\n"
    );

    let script_path = std::env::temp_dir().join("fintrack-apply-update.ps1");
    fs::write(&script_path, ps_script.as_bytes())
        .map_err(|e| format!("Gagal menyiapkan skrip pembaruan otomatis: {e}"))?;

    let need_elevation = !is_install_dir_writable();
    if !need_elevation {
        Command::new("powershell.exe")
            .creation_flags(CREATE_NO_WINDOW)
            .args([
                "-NoProfile",
                "-WindowStyle",
                "Hidden",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                &script_path.to_string_lossy(),
            ])
            .spawn()
            .map_err(|e| format!("Gagal menjalankan pembaruan otomatis: {e}"))?;
        return Ok(false);
    }

    let script_quoted = ps_single_quote(&script_path.to_string_lossy());
    let elevate_cmd = format!(
        "$ErrorActionPreference='Stop'; Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile','-WindowStyle','Hidden','-ExecutionPolicy','Bypass','-File',{script_quoted}) -Verb RunAs"
    );
    let output = Command::new("powershell.exe")
        .creation_flags(CREATE_NO_WINDOW)
        .args(["-NoProfile", "-NonInteractive", "-Command", &elevate_cmd])
        .output()
        .map_err(|e| format!("Gagal memanggil PowerShell untuk izin Administrator (UAC): {e}"))?;

    if output.status.success() {
        return Ok(true);
    }

    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let combined = if !stderr.is_empty() { stderr } else { stdout };
    let low = combined.to_ascii_lowercase();

    if low.contains("1223")
        || low.contains("canceled")
        || low.contains("cancelled")
        || low.contains("dibatalkan")
        || low.contains("operation was canceled by the user")
    {
        return Err(
            "Permintaan izin Administrator (UAC) dibatalkan. Anda dapat mencoba lagi atau membuka folder installer secara manual."
                .to_string(),
        );
    }

    Err(if combined.is_empty() {
        format!(
            "Elevasi Administrator (UAC) gagal dijalankan (kode {:?}).",
            output.status.code()
        )
    } else {
        combined
    })
}

#[cfg(not(target_os = "windows"))]
fn launch_silent_in_place_update_windows(_installer_path: &Path, _is_msi: bool) -> Result<bool, String> {
    Err("Pembaruan otomatis senyap hanya tersedia pada sistem operasi Windows.".to_string())
}

#[tauri::command]
fn get_desktop_info(app: AppHandle, state: tauri::State<'_, DesktopRuntimeState>) -> DesktopInfo {
    let autostart_enabled = app.autolaunch().is_enabled().unwrap_or(false);
    let minimize_to_tray = *state.minimize_to_tray.lock().unwrap_or_else(|e| e.into_inner());
    let dark_mode = *state.dark_mode.lock().unwrap_or_else(|e| e.into_inner());
    let started_hidden = std::env::args().any(|a| a == AUTOSTART_ARG);
    let cfg = app.config();

    DesktopInfo {
        is_tauri: true,
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        version: cfg.version.clone().unwrap_or_else(|| env!("CARGO_PKG_VERSION").to_string()),
        app_name: cfg.product_name.clone().unwrap_or_else(|| APP_NAME.to_string()),
        identifier: cfg.identifier.clone(),
        autostart_enabled,
        minimize_to_tray,
        dark_mode,
        started_hidden,
    }
}

#[tauri::command]
fn get_autostart_enabled(app: AppHandle) -> Result<bool, String> {
    app.autolaunch()
        .is_enabled()
        .map_err(|e| format!("Gagal membaca status Autostart: {e}"))
}

#[tauri::command]
fn set_autostart_enabled(app: AppHandle, enabled: bool) -> Result<bool, String> {
    let mgr = app.autolaunch();
    if enabled {
        mgr.enable()
            .map_err(|e| format!("Gagal mengaktifkan Autostart Windows: {e}"))?;
    } else {
        mgr.disable()
            .map_err(|e| format!("Gagal menonaktifkan Autostart Windows: {e}"))?;
    }
    Ok(mgr.is_enabled().unwrap_or(enabled))
}

#[tauri::command]
fn get_minimize_to_tray(state: tauri::State<'_, DesktopRuntimeState>) -> bool {
    *state.minimize_to_tray.lock().unwrap_or_else(|e| e.into_inner())
}

#[tauri::command]
fn set_minimize_to_tray(
    app: AppHandle,
    state: tauri::State<'_, DesktopRuntimeState>,
    enabled: bool,
) -> Result<bool, String> {
    let dark_mode = {
        let mut guard = state.minimize_to_tray.lock().unwrap_or_else(|e| e.into_inner());
        *guard = enabled;
        *state.dark_mode.lock().unwrap_or_else(|e| e.into_inner())
    };
    save_desktop_prefs(
        &app,
        &DesktopPrefs {
            minimize_to_tray: enabled,
            dark_mode,
        },
    );
    Ok(enabled)
}

#[tauri::command]
fn set_window_theme(
    app: AppHandle,
    state: tauri::State<'_, DesktopRuntimeState>,
    dark: bool,
) -> Result<bool, String> {
    let minimize_to_tray = {
        let mut guard = state.dark_mode.lock().unwrap_or_else(|e| e.into_inner());
        *guard = dark;
        *state.minimize_to_tray.lock().unwrap_or_else(|e| e.into_inner())
    };
    save_desktop_prefs(
        &app,
        &DesktopPrefs {
            minimize_to_tray,
            dark_mode: dark,
        },
    );
    for label in [MAIN_WINDOW_LABEL, TRAY_POPUP_LABEL, "update"] {
        if let Some(win) = app.get_webview_window(label) {
            apply_window_titlebar_theme(&win, dark);
        }
    }
    let _ = app.emit("fintrack-theme-changed", serde_json::json!({ "darkMode": dark }));
    Ok(dark)
}

#[tauri::command]
fn open_tray_popup(app: AppHandle, kind: String) -> Result<(), String> {
    open_or_focus_popup_window(&app, kind.trim())
}

#[tauri::command]
fn close_current_window(window: WebviewWindow) -> Result<(), String> {
    if window.label() == TRAY_POPUP_LABEL {
        let res = window
            .hide()
            .map_err(|e| format!("Gagal menyembunyikan jendela: {e}"));
        reset_tray_popup_to_standby(window.app_handle());
        return res;
    }
    if window.label() == "update" {
        return window
            .hide()
            .map_err(|e| format!("Gagal menyembunyikan jendela: {e}"));
    }
    window
        .close()
        .map_err(|e| format!("Gagal menutup jendela: {e}"))
}

#[tauri::command]
fn tray_popup_ready(app: AppHandle, seq: Option<u64>) {
    let target_seq = seq.unwrap_or_else(|| {
        app.try_state::<DesktopRuntimeState>()
            .map(|s| s.tray_show_seq.load(Ordering::SeqCst))
            .unwrap_or(1)
    });
    reveal_tray_popup(&app, target_seq);
}

#[tauri::command]
fn win_minimize(window: WebviewWindow) -> Result<(), String> {
    window
        .minimize()
        .map_err(|e| format!("Gagal meminimalkan jendela: {e}"))
}

#[tauri::command]
fn win_toggle_maximize(window: WebviewWindow) -> Result<bool, String> {
    let is_max = window.is_maximized().unwrap_or(false);
    if is_max {
        window
            .unmaximize()
            .map_err(|e| format!("Gagal mengembalikan ukuran jendela: {e}"))?;
        Ok(false)
    } else {
        window
            .maximize()
            .map_err(|e| format!("Gagal memaksimalkan jendela: {e}"))?;
        Ok(true)
    }
}

#[tauri::command]
fn win_is_maximized(window: WebviewWindow) -> bool {
    window.is_maximized().unwrap_or(false)
}

#[tauri::command]
fn win_close(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    if window.label() == TRAY_POPUP_LABEL {
        let res = window
            .hide()
            .map_err(|e| format!("Gagal menyembunyikan jendela: {e}"));
        reset_tray_popup_to_standby(&app);
        return res;
    }
    if window.label() == "update" {
        return window
            .hide()
            .map_err(|e| format!("Gagal menyembunyikan jendela: {e}"));
    }
    if window.label() == MAIN_WINDOW_LABEL {
        let st = app.state::<DesktopRuntimeState>();
        let is_exiting = *st.is_exiting.lock().unwrap_or_else(|e| e.into_inner());
        let minimize_to_tray = *st.minimize_to_tray.lock().unwrap_or_else(|e| e.into_inner());
        if let Ok(maximized) = window.is_maximized() {
            save_window_state(&app, &WindowState { maximized });
        }
        if !is_exiting && minimize_to_tray {
            let res = window
                .hide()
                .map_err(|e| format!("Gagal menyembunyikan jendela: {e}"));
            if res.is_ok() {
                emit_main_visibility(&app, false);
            }
            return res;
        }
    }
    window
        .close()
        .map_err(|e| format!("Gagal menutup jendela: {e}"))
}

#[tauri::command]
fn notify_main_data_changed(app: AppHandle) {
    let _ = app.emit("fintrack-data-changed", ());
}

#[tauri::command]
fn get_main_window_visible(app: AppHandle) -> bool {
    app.get_webview_window(MAIN_WINDOW_LABEL)
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false)
}

#[tauri::command]
fn broadcast_daily_sync_state(app: AppHandle, payload: serde_json::Value) {
    let _ = app.emit_to(TRAY_POPUP_LABEL, "fintrack-daily-sync-state", payload);
}

#[tauri::command]
fn show_main_window(app: AppHandle, tab: Option<String>) {
    if let Some(tab_name) = tab.filter(|t| !t.trim().is_empty()) {
        let _ = app.emit_to(MAIN_WINDOW_LABEL, "fintrack-switch-tab", tab_name);
    }
    focus_main_window(&app);
}

#[tauri::command]
async fn check_github_release(repo: String) -> Result<GithubReleaseInfo, String> {
    let clean_repo = validate_repo_slug(&repo)?;
    tauri::async_runtime::spawn_blocking(move || {
        let list_url = format!("https://api.github.com/repos/{clean_repo}/releases?per_page=20");
        match fetch_github_json(&list_url) {
            Ok(val) => pick_best_release(&clean_repo, val),
            Err(list_err) => {
                let latest_url = format!("https://api.github.com/repos/{clean_repo}/releases/latest");
                match fetch_github_json(&latest_url) {
                    Ok(val) => pick_best_release(&clean_repo, val),
                    Err(_) => Err(list_err),
                }
            }
        }
    })
    .await
    .map_err(|e| format!("Tugas pemeriksaan rilis terhenti: {e}"))?
}

#[tauri::command]
async fn download_and_install_update(
    app: AppHandle,
    download_url: String,
    version: String,
    kind: String,
    expected_size: Option<u64>,
    expected_sha256: Option<String>,
) -> Result<InstallResult, String> {
    let app_clone = app.clone();
    let expected = expected_size.unwrap_or(0);
    let ext = if kind.eq_ignore_ascii_case("msi") || download_url.to_ascii_lowercase().ends_with(".msi") {
        "msi".to_string()
    } else {
        "exe".to_string()
    };

    let dest_path = tauri::async_runtime::spawn_blocking(move || {
        download_installer_to_temp(&app_clone, &download_url, &version, &ext, expected)
    })
    .await
    .map_err(|e| format!("Proses unduhan terhenti: {e}"))?
    .map_err(|err| {
        emit_update_progress(&app, "error", 0, 0, expected, err.clone(), None);
        err
    })?;

    let is_msi = dest_path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.eq_ignore_ascii_case("msi"))
        .unwrap_or(false);

    if let Err(ver_err) = verify_installer_integrity(&dest_path, is_msi, expected, expected_sha256.as_deref()) {
        let _ = std::fs::remove_file(&dest_path);
        emit_update_progress(&app, "error", 0, 0, expected, ver_err.clone(), None);
        return Err(ver_err);
    }

    let path_str = dest_path.to_string_lossy().to_string();
    {
        let st = app.state::<DesktopRuntimeState>();
        let mut last = st.last_installer_path.lock().unwrap_or_else(|e| e.into_inner());
        *last = Some(path_str.clone());
    }

    emit_update_progress(
        &app,
        "launching",
        100,
        expected,
        expected,
        "Menyiapkan pembaruan senyap otomatis...",
        Some(path_str.clone()),
    );

    let launch_res = launch_silent_in_place_update_windows(&dest_path, is_msi);

    match launch_res {
        Ok(used_uac) => {
            let msg = if used_uac {
                "Pembaruan senyap dimulai. FinTrack akan menutup sebentar lalu membuka kembali versi terbaru."
            } else {
                "Pembaruan senyap otomatis berjalan tanpa UAC. FinTrack akan membuka kembali versi terbaru."
            };
            emit_update_progress(
                &app,
                "done",
                100,
                expected,
                expected,
                msg,
                Some(path_str.clone()),
            );
            let app_exit = app.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(450));
                app_exit.exit(0);
            });
            Ok(InstallResult {
                ok: true,
                file_path: path_str,
                message: msg.to_string(),
            })
        }
        Err(err) => {
            emit_update_progress(&app, "error", 100, expected, expected, err.clone(), Some(path_str));
            Err(err)
        }
    }
}

#[tauri::command]
fn open_installer_folder(
    state: tauri::State<'_, DesktopRuntimeState>,
    file_path: Option<String>,
) -> Result<String, String> {
    let resolved = file_path
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| state.last_installer_path.lock().unwrap_or_else(|e| e.into_inner()).clone());

    let Some(path_str) = resolved else {
        return Err("Belum ada file installer yang diunduh di sesi ini.".to_string());
    };
    let path = PathBuf::from(&path_str);
    if !path.exists() {
        return Err(format!("File installer tidak ditemukan di: {path_str}"));
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        use std::process::Command;

        Command::new("explorer.exe")
            .creation_flags(CREATE_NO_WINDOW)
            .arg(format!("/select,{path_str}"))
            .spawn()
            .map_err(|e| format!("Gagal membuka Windows Explorer: {e}"))?;
        return Ok(path_str);
    }

    #[cfg(not(target_os = "windows"))]
    {
        Err("Membuka lokasi installer di Explorer hanya tersedia pada Windows.".to_string())
    }
}

#[tauri::command]
fn restart_desktop_as_admin(app: AppHandle) -> Result<(), String> {
    let current_exe = std::env::current_exe()
        .map_err(|e| format!("Gagal mendeteksi lokasi executable aplikasi: {e}"))?;
    launch_elevated_windows_command(&current_exe, &[])?;

    let app_exit = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(500));
        app_exit.exit(0);
    });
    Ok(())
}

#[tauri::command]
fn send_desktop_notification(app: AppHandle, title: String, body: String) -> Result<bool, String> {
    let clean_title = if title.trim().is_empty() {
        APP_NAME.to_string()
    } else {
        title.trim().to_string()
    };
    let clean_body = body.trim().to_string();

    #[cfg(target_os = "windows")]
    {
        use tauri_winrt_notification::{Duration as ToastDuration, Sound, Toast};
        let app_id = app.config().identifier.as_str();
        let primary = Toast::new(app_id)
            .title(&clean_title)
            .text1(&clean_body)
            .sound(Some(Sound::Default))
            .duration(ToastDuration::Short)
            .show();
        if primary.is_ok() {
            return Ok(true);
        }
        Toast::new(Toast::POWERSHELL_APP_ID)
            .title(&clean_title)
            .text1(&clean_body)
            .sound(Some(Sound::Default))
            .duration(ToastDuration::Short)
            .show()
            .map_err(|e| format!("Gagal menampilkan notifikasi Windows: {e:?}"))?;
        return Ok(true);
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, clean_title, clean_body);
        Ok(false)
    }
}

#[tauri::command]
fn open_external_url(app: AppHandle, url: String) -> Result<(), String> {
    let parsed = tauri::Url::parse(url.trim()).map_err(|_| "URL tidak valid.".to_string())?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err("Hanya tautan http:// atau https:// yang diizinkan.".to_string());
    }
    app.opener()
        .open_url(parsed.as_str(), None::<&str>)
        .map_err(|e| format!("Gagal membuka browser eksternal: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();
    #[cfg(not(dev))]
    {
        builder = builder.plugin(tauri_plugin_localhost::Builder::new(LOCALHOST_PORT).build());
    }

    builder
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            focus_main_window(app);
        }))
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec![AUTOSTART_ARG]),
        ))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .manage(DesktopRuntimeState {
            minimize_to_tray: Mutex::new(true),
            dark_mode: Mutex::new(false),
            is_exiting: Mutex::new(false),
            last_installer_path: Mutex::new(None),
            tray_show_seq: AtomicU64::new(0),
            tray_revealed_seq: AtomicU64::new(0),
        })
        .manage(desktop_oauth::DesktopOAuthState::default())
        .setup(|app| {
            let app_handle = app.handle().clone();
            let prefs = load_desktop_prefs(&app_handle);
            {
                let st = app.state::<DesktopRuntimeState>();
                let mut m = st.minimize_to_tray.lock().unwrap_or_else(|e| e.into_inner());
                *m = prefs.minimize_to_tray;
                let mut d = st.dark_mode.lock().unwrap_or_else(|e| e.into_inner());
                *d = prefs.dark_mode;
            }

            let win_state = load_window_state(&app_handle);
            let started_hidden = std::env::args().any(|a| a == AUTOSTART_ARG);
            let opener_handle = app_handle.clone();

            let main_url = build_app_webview_url(None)?;

            let mut win_builder = WebviewWindowBuilder::new(
                app,
                MAIN_WINDOW_LABEL,
                main_url,
            )
            .title(APP_NAME)
            .inner_size(1200.0, 800.0)
            .min_inner_size(420.0, 560.0)
            .center()
            .shadow(true)
            .resizable(true)
            .theme(Some(if prefs.dark_mode { Theme::Dark } else { Theme::Light }))
            .visible(!started_hidden)
            .disable_drag_drop_handler()
            .on_new_window(move |url, _features| {
                if is_allowed_popup_url(&url) {
                    NewWindowResponse::Allow
                } else {
                    if matches!(url.scheme(), "http" | "https") {
                        let _ = opener_handle.opener().open_url(url.as_str(), None::<&str>);
                    }
                    NewWindowResponse::Deny
                }
            });

            if let Some(icon) = app.default_window_icon().cloned() {
                win_builder = win_builder.icon(icon)?;
            }

            let window = win_builder.build()?;
            apply_window_titlebar_theme(&window, prefs.dark_mode);
            if win_state.maximized && !started_hidden {
                let _ = window.maximize();
            }

            // Pre-warm single hidden standby tray-popup window on main thread in background so right-click tray opens instantly
            let prewarm_app = app_handle.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(750));
                let app_main = prewarm_app.clone();
                let _ = prewarm_app.run_on_main_thread(move || {
                    let _ = ensure_tray_popup_window(&app_main, "standby", false);
                });
            });

            // Lightweight sleep/hibernate/time-boundary wake watchdog so hidden tray app runs daily sync silently
            spawn_system_wake_watchdog(app_handle.clone());

            // System Tray (buka aplikasi utama lewat klik 2x icon tray)
            let quick_add_item = MenuItem::with_id(app, "quick_add", "Catat Transaksi", true, None::<&str>)?;
            let balances_item = MenuItem::with_id(app, "balances", "Lihat Saldo", true, None::<&str>)?;
            let bills_item = MenuItem::with_id(app, "bills", "Lihat Tagihan", true, None::<&str>)?;
            let settings_item = MenuItem::with_id(app, "settings", "Pengaturan", true, None::<&str>)?;
            let check_update_item = MenuItem::with_id(app, "check_update", "Cek Update", true, None::<&str>)?;
            let exit_sep = PredefinedMenuItem::separator(app)?;
            let exit_item = MenuItem::with_id(app, "exit", "Exit", true, None::<&str>)?;
            let tray_menu = Menu::with_items(
                app,
                &[
                    &quick_add_item,
                    &balances_item,
                    &bills_item,
                    &settings_item,
                    &check_update_item,
                    &exit_sep,
                    &exit_item,
                ],
            )?;

            let mut tray_builder = TrayIconBuilder::with_id("fintrack-tray")
                .menu(&tray_menu)
                .tooltip("FinTrack - Pengelola Keuangan Pribadi (Klik 2x untuk buka)")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "quick_add" => {
                        let _ = open_or_focus_popup_window(app, "quick-add");
                    }
                    "balances" => {
                        let _ = open_or_focus_popup_window(app, "balances");
                    }
                    "bills" => {
                        let _ = open_or_focus_popup_window(app, "bills");
                    }
                    "settings" => {
                        let was_visible = app
                            .get_webview_window(MAIN_WINDOW_LABEL)
                            .and_then(|w| w.is_visible().ok())
                            .unwrap_or(false);
                        let _ = app.emit_to(MAIN_WINDOW_LABEL, "fintrack-tray-open-settings", ());
                        if was_visible {
                            focus_main_window(app);
                        } else {
                            let app_show = app.clone();
                            std::thread::spawn(move || {
                                std::thread::sleep(Duration::from_millis(80));
                                focus_main_window(&app_show);
                            });
                        }
                    }
                    "check_update" => {
                        let _ = app.emit_to(MAIN_WINDOW_LABEL, "fintrack-tray-check-update", ());
                    }
                    "exit" => {
                        let st = app.state::<DesktopRuntimeState>();
                        let mut exiting = st.is_exiting.lock().unwrap_or_else(|e| e.into_inner());
                        *exiting = true;
                        drop(exiting);
                        if let Some(win) = app.get_webview_window(MAIN_WINDOW_LABEL) {
                            let maximized = win.is_maximized().unwrap_or(false);
                            save_window_state(app, &WindowState { maximized });
                        }
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::DoubleClick {
                        button: MouseButton::Left,
                        ..
                    } = event
                    {
                        focus_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            let _tray = tray_builder.build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            let label = window.label();
            if label == TRAY_POPUP_LABEL || label == "update" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    let st = window.app_handle().state::<DesktopRuntimeState>();
                    let is_exiting = *st.is_exiting.lock().unwrap_or_else(|e| e.into_inner());
                    if !is_exiting {
                        api.prevent_close();
                        let _ = window.hide();
                        if label == TRAY_POPUP_LABEL {
                            reset_tray_popup_to_standby(window.app_handle());
                        }
                    }
                }
                return;
            }
            if label != MAIN_WINDOW_LABEL {
                return;
            }
            match event {
                WindowEvent::Resized(_) => {
                    if let Ok(maximized) = window.is_maximized() {
                        if let Ok(minimized) = window.is_minimized() {
                            if !minimized {
                                save_window_state(window.app_handle(), &WindowState { maximized });
                            }
                        }
                    }
                }
                WindowEvent::CloseRequested { api, .. } => {
                    let app = window.app_handle();
                    let st = app.state::<DesktopRuntimeState>();
                    let is_exiting = *st.is_exiting.lock().unwrap_or_else(|e| e.into_inner());
                    let minimize_to_tray = *st.minimize_to_tray.lock().unwrap_or_else(|e| e.into_inner());

                    if let Ok(maximized) = window.is_maximized() {
                        save_window_state(app, &WindowState { maximized });
                    }

                    if !is_exiting && minimize_to_tray {
                        api.prevent_close();
                        let _ = window.hide();
                        emit_main_visibility(app, false);
                    }
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_desktop_info,
            get_autostart_enabled,
            set_autostart_enabled,
            get_minimize_to_tray,
            set_minimize_to_tray,
            set_window_theme,
            check_github_release,
            download_and_install_update,
            open_installer_folder,
            restart_desktop_as_admin,
            send_desktop_notification,
            open_external_url,
            open_tray_popup,
            close_current_window,
            win_minimize,
            win_toggle_maximize,
            win_is_maximized,
            win_close,
            notify_main_data_changed,
            get_main_window_visible,
            broadcast_daily_sync_state,
            show_main_window,
            tray_popup_ready,
            desktop_oauth::desktop_oauth_status,
            desktop_oauth::desktop_oauth_sign_in,
            desktop_oauth::desktop_oauth_get_access_token,
            desktop_oauth::desktop_oauth_sign_out
        ])
        .run(tauri::generate_context!())
        .expect("error while running FinTrack desktop application");
}
