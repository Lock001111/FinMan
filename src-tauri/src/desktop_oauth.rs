use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

const OAUTH_STORE_FILE: &str = "desktop-oauth.dat";
const GOOGLE_AUTH_URL: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
const GOOGLE_REVOKE_URL: &str = "https://oauth2.googleapis.com/revoke";
const GOOGLE_USERINFO_URL: &str = "https://www.googleapis.com/oauth2/v3/userinfo";
const DRIVE_SCOPE: &str = "https://www.googleapis.com/auth/drive.appdata email";
const CALLBACK_PATH: &str = "/callback";
const LOOPBACK_TIMEOUT_SECS: u64 = 180;
const USER_AGENT: &str = "FinTrack-Desktop-OAuth/1.0";

#[derive(Default)]
pub struct DesktopOAuthState {
    in_progress: AtomicBool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct StoredOAuthCredentials {
    client_id: String,
    #[serde(default)]
    client_secret: String,
    #[serde(default)]
    refresh_token: String,
    #[serde(default)]
    email: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopOAuthStatus {
    pub has_credentials: bool,
    pub has_client_secret: bool,
    pub has_refresh_token: bool,
    pub client_id: String,
    pub email: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopOAuthTokenResult {
    pub access_token: String,
    pub expires_in_sec: u64,
    pub email: String,
    pub needs_reauth: bool,
}

fn oauth_store_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Gagal menemukan folder data aplikasi: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Gagal menyiapkan folder data aplikasi: {e}"))?;
    Ok(dir.join(OAUTH_STORE_FILE))
}

#[cfg(target_os = "windows")]
mod win_dpapi {
    use std::ffi::c_void;
    use std::ptr;

    #[repr(C)]
    struct DataBlob {
        cb_data: u32,
        pb_data: *mut u8,
    }

    const CRYPTPROTECT_UI_FORBIDDEN: u32 = 0x01;
    const BCRYPT_USE_SYSTEM_PREFERRED_RNG: u32 = 0x0000_0002;

    #[link(name = "crypt32")]
    extern "system" {
        fn CryptProtectData(
            p_data_in: *const DataBlob,
            sz_data_descr: *const u16,
            p_optional_entropy: *const DataBlob,
            pv_reserved: *mut c_void,
            p_prompt_struct: *mut c_void,
            dw_flags: u32,
            p_data_out: *mut DataBlob,
        ) -> i32;

        fn CryptUnprotectData(
            p_data_in: *const DataBlob,
            ppsz_data_descr: *mut *mut u16,
            p_optional_entropy: *const DataBlob,
            pv_reserved: *mut c_void,
            p_prompt_struct: *mut c_void,
            dw_flags: u32,
            p_data_out: *mut DataBlob,
        ) -> i32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn LocalFree(h_mem: *mut c_void) -> *mut c_void;
    }

    #[link(name = "bcrypt")]
    extern "system" {
        fn BCryptGenRandom(
            h_algorithm: *mut c_void,
            pb_buffer: *mut u8,
            cb_buffer: u32,
            dw_flags: u32,
        ) -> i32;
    }

    pub fn fill_random(buf: &mut [u8]) -> Result<(), String> {
        let len = u32::try_from(buf.len()).map_err(|_| "Panjang buffer acak tidak valid.".to_string())?;
        let status = unsafe {
            BCryptGenRandom(ptr::null_mut(), buf.as_mut_ptr(), len, BCRYPT_USE_SYSTEM_PREFERRED_RNG)
        };
        if status == 0 {
            Ok(())
        } else {
            Err(format!("Gagal menghasilkan nilai acak aman (kode {status:#x})."))
        }
    }

    pub fn protect(plain: &[u8]) -> Result<Vec<u8>, String> {
        let len = u32::try_from(plain.len()).map_err(|_| "Data terlalu besar.".to_string())?;
        let mut input_copy = plain.to_vec();
        let in_blob = DataBlob {
            cb_data: len,
            pb_data: input_copy.as_mut_ptr(),
        };
        let mut out_blob = DataBlob {
            cb_data: 0,
            pb_data: ptr::null_mut(),
        };
        let ok = unsafe {
            CryptProtectData(
                &in_blob,
                ptr::null(),
                ptr::null(),
                ptr::null_mut(),
                ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        if ok == 0 || out_blob.pb_data.is_null() {
            return Err("Gagal mengenkripsi kredensial OAuth dengan Windows DPAPI.".to_string());
        }
        let result = unsafe {
            std::slice::from_raw_parts(out_blob.pb_data, out_blob.cb_data as usize).to_vec()
        };
        unsafe {
            let _ = LocalFree(out_blob.pb_data as *mut c_void);
        }
        Ok(result)
    }

    pub fn unprotect(cipher: &[u8]) -> Result<Vec<u8>, String> {
        let len = u32::try_from(cipher.len()).map_err(|_| "Data terenkripsi tidak valid.".to_string())?;
        let mut input_copy = cipher.to_vec();
        let in_blob = DataBlob {
            cb_data: len,
            pb_data: input_copy.as_mut_ptr(),
        };
        let mut out_blob = DataBlob {
            cb_data: 0,
            pb_data: ptr::null_mut(),
        };
        let ok = unsafe {
            CryptUnprotectData(
                &in_blob,
                ptr::null_mut(),
                ptr::null(),
                ptr::null_mut(),
                ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        if ok == 0 || out_blob.pb_data.is_null() {
            return Err("Gagal mendekripsi kredensial OAuth Windows DPAPI.".to_string());
        }
        let result = unsafe {
            std::slice::from_raw_parts(out_blob.pb_data, out_blob.cb_data as usize).to_vec()
        };
        unsafe {
            let _ = LocalFree(out_blob.pb_data as *mut c_void);
        }
        Ok(result)
    }
}

#[cfg(not(target_os = "windows"))]
fn fill_random(buf: &mut [u8]) -> Result<(), String> {
    let mut f = fs::File::open("/dev/urandom").map_err(|e| format!("Gagal membuka /dev/urandom: {e}"))?;
    f.read_exact(buf)
        .map_err(|e| format!("Gagal membaca nilai acak aman: {e}"))
}

#[cfg(target_os = "windows")]
fn fill_random(buf: &mut [u8]) -> Result<(), String> {
    win_dpapi::fill_random(buf)
}

fn load_credentials(app: &AppHandle) -> Result<Option<StoredOAuthCredentials>, String> {
    let path = oauth_store_path(app)?;
    if !path.exists() {
        return Ok(None);
    }
    let raw = fs::read(&path).map_err(|e| format!("Gagal membaca file kredensial OAuth: {e}"))?;
    if raw.is_empty() {
        return Ok(None);
    }
    #[cfg(target_os = "windows")]
    {
        let plain = win_dpapi::unprotect(&raw)?;
        let creds: StoredOAuthCredentials = serde_json::from_slice(&plain)
            .map_err(|_| "Format kredensial OAuth tersimpan tidak valid.".to_string())?;
        Ok(Some(creds))
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = raw;
        Err("Penyimpanan aman refresh token native desktop (DPAPI) hanya tersedia di Windows.".to_string())
    }
}

fn save_credentials(app: &AppHandle, creds: &StoredOAuthCredentials) -> Result<(), String> {
    let path = oauth_store_path(app)?;
    let plain = serde_json::to_vec(creds)
        .map_err(|e| format!("Gagal memformat kredensial OAuth: {e}"))?;
    #[cfg(target_os = "windows")]
    {
        let cipher = win_dpapi::protect(&plain)?;
        fs::write(&path, cipher).map_err(|e| format!("Gagal menyimpan kredensial OAuth terenkripsi: {e}"))?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (path, plain);
        Err("Penyimpanan aman refresh token native desktop (DPAPI) hanya tersedia di Windows.".to_string())
    }
}

fn delete_credentials_file(app: &AppHandle) {
    if let Ok(path) = oauth_store_path(app) {
        let _ = fs::remove_file(path);
    }
}

fn validate_client_id(raw: &str) -> Result<String, String> {
    let cleaned = raw.trim();
    if cleaned.is_empty() {
        return Err("Google OAuth Client ID (Desktop app) wajib diisi.".to_string());
    }
    if cleaned.len() > 220
        || !cleaned.ends_with(".apps.googleusercontent.com")
        || !cleaned
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
    {
        return Err(
            "Format Google OAuth Client ID tidak valid. Pastikan berakhiran .apps.googleusercontent.com."
                .to_string(),
        );
    }
    Ok(cleaned.to_string())
}

fn base64url_encode(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = String::with_capacity((input.len() + 2) / 3 * 4);
    let mut i = 0;
    while i < input.len() {
        let b0 = input[i] as u32;
        let b1 = if i + 1 < input.len() { input[i + 1] as u32 } else { 0 };
        let b2 = if i + 2 < input.len() { input[i + 2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3f) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3f) as usize] as char);
        if i + 1 < input.len() {
            out.push(TABLE[((triple >> 6) & 0x3f) as usize] as char);
        }
        if i + 2 < input.len() {
            out.push(TABLE[(triple & 0x3f) as usize] as char);
        }
        i += 3;
    }
    out
}

fn sha256(data: &[u8]) -> [u8; 32] {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
        0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
        0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
        0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
        0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
        0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
        0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
        0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
        0xc67178f2,
    ];

    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
        0x5be0cd19,
    ];

    let bit_len = (data.len() as u64).wrapping_mul(8);
    let mut padded = data.to_vec();
    padded.push(0x80);
    while (padded.len() % 64) != 56 {
        padded.push(0);
    }
    padded.extend_from_slice(&bit_len.to_be_bytes());

    let mut w = [0u32; 64];
    for chunk in padded.chunks_exact(64) {
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }

        let mut a = h[0];
        let mut b = h[1];
        let mut c = h[2];
        let mut d = h[3];
        let mut e = h[4];
        let mut f = h[5];
        let mut g = h[6];
        let mut hh = h[7];

        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);

            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }

        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }

    let mut out = [0u8; 32];
    for (i, word) in h.iter().enumerate() {
        out[i * 4..i * 4 + 4].copy_from_slice(&word.to_be_bytes());
    }
    out
}

fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    for b in input.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push('%');
            let hi = b >> 4;
            let lo = b & 0x0f;
            let hex = |v: u8| match v {
                0..=9 => (b'0' + v) as char,
                _ => (b'A' + (v - 10)) as char,
            };
            out.push(hex(hi));
            out.push(hex(lo));
        }
    }
    out
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(10 + b - b'a'),
        b'A'..=b'F' => Some(10 + b - b'A'),
        _ => None,
    }
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            b'%' if i + 2 < bytes.len() => {
                if let (Some(hi), Some(lo)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2])) {
                    out.push((hi << 4) | lo);
                    i += 3;
                } else {
                    out.push(bytes[i]);
                    i += 1;
                }
            }
            b => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).to_string()
}

fn form_encode(pairs: &[(&str, &str)]) -> String {
    pairs
        .iter()
        .map(|(k, v)| format!("{}={}", percent_encode(k), percent_encode(v)))
        .collect::<Vec<_>>()
        .join("&")
}

fn constant_time_eq(a: &str, b: &str) -> bool {
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    if ab.len() != bb.len() {
        return false;
    }
    let mut diff: u8 = 0;
    for (x, y) in ab.iter().zip(bb.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

fn build_http_agent(timeout_secs: u64) -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(12))
        .timeout_read(Duration::from_secs(timeout_secs))
        .timeout_write(Duration::from_secs(15))
        .build()
}

fn send_http_response(stream: &mut TcpStream, status: &str, body: &str) {
    let resp = format!(
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(resp.as_bytes());
    let _ = stream.flush();
}

fn callback_html(title: &str, message: &str, ok: bool) -> String {
    let accent = if ok { "#059669" } else { "#dc2626" };
    format!(
        "<!doctype html><html lang=\"id\"><head><meta charset=\"utf-8\"><title>{title}</title></head>\
<body style=\"font-family:Segoe UI,system-ui,sans-serif;background:#f8fafc;color:#0f172a;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;\">\
<div style=\"background:#fff;border:1px solid #e2e8f0;border-top:4px solid {accent};border-radius:16px;padding:28px 32px;max-width:420px;text-align:center;box-shadow:0 10px 30px rgba(15,23,42,.08);\">\
<h2 style=\"margin:0 0 8px;font-size:18px;color:{accent};\">{title}</h2>\
<p style=\"margin:0;font-size:13px;line-height:1.6;color:#475569;\">{message}</p>\
</div></body></html>"
    )
}

fn wait_for_oauth_code(listener: TcpListener, expected_state: &str) -> Result<String, String> {
    listener
        .set_nonblocking(true)
        .map_err(|e| format!("Gagal menyiapkan listener callback OAuth: {e}"))?;
    let deadline = Instant::now() + Duration::from_secs(LOOPBACK_TIMEOUT_SECS);

    while Instant::now() < deadline {
        match listener.accept() {
            Ok((mut stream, _addr)) => {
                let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                let mut buf = [0u8; 8192];
                let n = match stream.read(&mut buf) {
                    Ok(v) if v > 0 => v,
                    _ => continue,
                };
                let req = String::from_utf8_lossy(&buf[..n]);
                let first_line = req.lines().next().unwrap_or("");
                let mut parts = first_line.split_whitespace();
                let method = parts.next().unwrap_or("");
                let target = parts.next().unwrap_or("");

                if method != "GET" {
                    send_http_response(&mut stream, "405 Method Not Allowed", "Method not allowed");
                    continue;
                }

                let (path_part, query_part) = match target.split_once('?') {
                    Some((p, q)) => (p, q),
                    None => (target, ""),
                };
                if path_part != CALLBACK_PATH {
                    send_http_response(&mut stream, "404 Not Found", "Not found");
                    continue;
                }

                let mut code: Option<String> = None;
                let mut state: Option<String> = None;
                let mut error: Option<String> = None;

                for kv in query_part.split('&') {
                    if let Some((k, v)) = kv.split_once('=') {
                        let dk = percent_decode(k);
                        let dv = percent_decode(v);
                        match dk.as_str() {
                            "code" => code = Some(dv),
                            "state" => state = Some(dv),
                            "error" => error = Some(dv),
                            _ => {}
                        }
                    }
                }

                if let Some(err_val) = error {
                    let msg = if err_val == "access_denied" {
                        "Akses Google Drive dibatalkan oleh pengguna. Anda dapat menutup tab ini dan kembali ke FinTrack."
                    } else {
                        "Autentikasi Google gagal atau ditolak. Anda dapat menutup tab ini dan mencoba lagi di FinTrack."
                    };
                    send_http_response(
                        &mut stream,
                        "400 Bad Request",
                        &callback_html("Login Google Dibatalkan", msg, false),
                    );
                    return Err(msg.to_string());
                }

                let Some(got_state) = state else {
                    send_http_response(
                        &mut stream,
                        "400 Bad Request",
                        &callback_html(
                            "Permintaan Tidak Valid",
                            "Parameter keamanan state tidak ditemukan. Silakan ulangi login dari FinTrack.",
                            false,
                        ),
                    );
                    return Err("Callback OAuth tidak valid (state tidak ditemukan).".to_string());
                };

                if !constant_time_eq(&got_state, expected_state) {
                    send_http_response(
                        &mut stream,
                        "400 Bad Request",
                        &callback_html(
                            "Validasi Keamanan Gagal",
                            "Sesi login tidak cocok. Silakan ulangi login dari aplikasi FinTrack.",
                            false,
                        ),
                    );
                    return Err("Validasi keamanan state OAuth gagal.".to_string());
                }

                let Some(auth_code) = code.filter(|c| !c.trim().is_empty()) else {
                    send_http_response(
                        &mut stream,
                        "400 Bad Request",
                        &callback_html(
                            "Kode Login Tidak Ditemukan",
                            "Google tidak mengirim kode otorisasi. Silakan ulangi login dari FinTrack.",
                            false,
                        ),
                    );
                    return Err("Kode otorisasi Google tidak diterima.".to_string());
                };

                send_http_response(
                    &mut stream,
                    "200 OK",
                    &callback_html(
                        "FinTrack Berhasil Terhubung",
                        "Akun Google Drive berhasil terhubung dengan mode sinkronisasi latar belakang otomatis. Anda dapat menutup tab browser ini dan kembali ke FinTrack.",
                        true,
                    ),
                );
                return Ok(auth_code);
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(80));
            }
            Err(e) => {
                return Err(format!("Gagal menerima callback OAuth lokal: {e}"));
            }
        }
    }

    Err("Waktu login Google habis (3 menit). Silakan coba lagi dari aplikasi FinTrack.".to_string())
}

fn post_token_form(pairs: &[(&str, &str)]) -> Result<(u16, serde_json::Value), String> {
    let body = form_encode(pairs);
    let agent = build_http_agent(20);
    let mut last_err = String::new();

    for attempt in 0..2 {
        let resp = agent
            .post(GOOGLE_TOKEN_URL)
            .set("Content-Type", "application/x-www-form-urlencoded")
            .set("Accept", "application/json")
            .set("User-Agent", USER_AGENT)
            .set("Connection", "close")
            .send_string(&body);

        match resp {
            Ok(r) => {
                let code = r.status();
                let json = r
                    .into_json::<serde_json::Value>()
                    .map_err(|e| format!("Respon token Google tidak valid: {e}"))?;
                return Ok((code, json));
            }
            Err(ureq::Error::Status(code, r)) => {
                let text = r.into_string().unwrap_or_default();
                let json = serde_json::from_str::<serde_json::Value>(&text)
                    .unwrap_or_else(|_| serde_json::json!({ "error": format!("http_{code}") }));
                return Ok((code, json));
            }
            Err(e) => {
                last_err = e.to_string();
                if attempt == 0 {
                    std::thread::sleep(Duration::from_millis(500));
                }
            }
        }
    }

    Err(format!("Gagal menghubungi server token Google: {last_err}"))
}

fn fetch_google_email(access_token: &str) -> String {
    let agent = build_http_agent(10);
    let resp = agent
        .get(GOOGLE_USERINFO_URL)
        .set("Authorization", &format!("Bearer {access_token}"))
        .set("Accept", "application/json")
        .set("Connection", "close")
        .call();

    match resp {
        Ok(r) => r
            .into_json::<serde_json::Value>()
            .ok()
            .and_then(|v| v.get("email").and_then(|e| e.as_str()).map(|s| s.trim().to_ascii_lowercase()))
            .unwrap_or_default(),
        Err(_) => String::new(),
    }
}

fn revoke_token_best_effort(token: &str) {
    if token.trim().is_empty() {
        return;
    }
    let body = form_encode(&[("token", token.trim())]);
    let agent = build_http_agent(8);
    let _ = agent
        .post(GOOGLE_REVOKE_URL)
        .set("Content-Type", "application/x-www-form-urlencoded")
        .set("Connection", "close")
        .send_string(&body);
}

#[tauri::command]
pub fn desktop_oauth_status(app: AppHandle) -> DesktopOAuthStatus {
    match load_credentials(&app) {
        Ok(Some(c)) => DesktopOAuthStatus {
            has_credentials: !c.client_id.trim().is_empty(),
            has_client_secret: !c.client_secret.trim().is_empty(),
            has_refresh_token: !c.refresh_token.trim().is_empty(),
            client_id: c.client_id,
            email: c.email,
        },
        _ => DesktopOAuthStatus {
            has_credentials: false,
            has_client_secret: false,
            has_refresh_token: false,
            client_id: String::new(),
            email: String::new(),
        },
    }
}

#[tauri::command]
pub async fn desktop_oauth_sign_in(
    app: AppHandle,
    state: tauri::State<'_, DesktopOAuthState>,
    client_id: String,
    client_secret: Option<String>,
    force_select_account: Option<bool>,
) -> Result<DesktopOAuthTokenResult, String> {
    let valid_client_id = validate_client_id(&client_id)?;
    let existing = load_credentials(&app).ok().flatten();
    let submitted_secret = client_secret.unwrap_or_default().trim().to_string();
    let resolved_secret = if !submitted_secret.is_empty() {
        submitted_secret
    } else if let Some(ref prev) = existing {
        if prev.client_id == valid_client_id {
            prev.client_secret.clone()
        } else {
            String::new()
        }
    } else {
        String::new()
    };

    if state
        .in_progress
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("Proses login Google di browser sedang berjalan. Selesaikan atau tutup tab sebelumnya lalu coba lagi.".to_string());
    }

    struct ResetGuard<'a>(&'a AtomicBool);
    impl<'a> Drop for ResetGuard<'a> {
        fn drop(&mut self) {
            self.0.store(false, Ordering::SeqCst);
        }
    }
    let _guard = ResetGuard(&state.in_progress);

    let app_clone = app.clone();
    let force_select = force_select_account.unwrap_or(false);

    tauri::async_runtime::spawn_blocking(move || {
        let listener = TcpListener::bind("127.0.0.1:0")
            .map_err(|e| format!("Gagal membuka port lokal sementara untuk login Google: {e}"))?;
        let port = listener
            .local_addr()
            .map_err(|e| format!("Gagal membaca port lokal callback: {e}"))?
            .port();
        let redirect_uri = format!("http://127.0.0.1:{port}{CALLBACK_PATH}");

        let mut verifier_bytes = [0u8; 32];
        fill_random(&mut verifier_bytes)?;
        let code_verifier = base64url_encode(&verifier_bytes);
        let challenge_bytes = sha256(code_verifier.as_bytes());
        let code_challenge = base64url_encode(&challenge_bytes);

        let mut state_bytes = [0u8; 24];
        fill_random(&mut state_bytes)?;
        let oauth_state = base64url_encode(&state_bytes);

        let prompt_val = if force_select {
            "select_account consent"
        } else {
            "consent"
        };

        let query = form_encode(&[
            ("client_id", &valid_client_id),
            ("redirect_uri", &redirect_uri),
            ("response_type", "code"),
            ("scope", DRIVE_SCOPE),
            ("access_type", "offline"),
            ("prompt", prompt_val),
            ("code_challenge", &code_challenge),
            ("code_challenge_method", "S256"),
            ("state", &oauth_state),
        ]);
        let auth_url = format!("{GOOGLE_AUTH_URL}?{query}");

        app_clone
            .opener()
            .open_url(&auth_url, None::<&str>)
            .map_err(|e| format!("Gagal membuka browser sistem untuk login Google: {e}"))?;

        let auth_code = wait_for_oauth_code(listener, &oauth_state)?;

        let mut form_pairs: Vec<(&str, &str)> = vec![
            ("client_id", &valid_client_id),
            ("code", &auth_code),
            ("code_verifier", &code_verifier),
            ("grant_type", "authorization_code"),
            ("redirect_uri", &redirect_uri),
        ];
        if !resolved_secret.is_empty() {
            form_pairs.push(("client_secret", &resolved_secret));
        }

        let (status, json) = post_token_form(&form_pairs)?;
        if status < 200 || status >= 300 {
            let err_code = json.get("error").and_then(|v| v.as_str()).unwrap_or("token_error");
            let err_desc = json.get("error_description").and_then(|v| v.as_str()).unwrap_or("");
            if err_desc.to_ascii_lowercase().contains("client_secret") || err_code == "invalid_client" {
                return Err(
                    "Google memerlukan Client Secret dari OAuth Client ID bertipe Desktop app Anda. Silakan tempel Client Secret di Pengaturan Google Drive lalu coba lagi."
                        .to_string(),
                );
            }
            return Err(format!(
                "Pertukaran token Google gagal ({err_code}). {}",
                if !err_desc.is_empty() { err_desc } else { "Periksa Client ID & Client Secret Desktop app Anda." }
            ));
        }

        let access_token = json
            .get("access_token")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if access_token.is_empty() {
            return Err("Google tidak mengembalikan access token.".to_string());
        }
        let expires_in_sec = json
            .get("expires_in")
            .and_then(|v| v.as_u64())
            .unwrap_or(3500);
        let refresh_token = json
            .get("refresh_token")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .or_else(|| existing.as_ref().map(|p| p.refresh_token.clone()).filter(|s| !s.is_empty()))
            .unwrap_or_default();

        if refresh_token.is_empty() {
            return Err("Google tidak memberikan refresh token. Pastikan Anda menyetujui izin akses penuh lalu ulangi login.".to_string());
        }

        let email = fetch_google_email(&access_token);
        let saved = StoredOAuthCredentials {
            client_id: valid_client_id,
            client_secret: resolved_secret,
            refresh_token,
            email: email.clone(),
        };
        save_credentials(&app_clone, &saved)?;

        Ok(DesktopOAuthTokenResult {
            access_token,
            expires_in_sec,
            email,
            needs_reauth: false,
        })
    })
    .await
    .map_err(|e| format!("Tugas login Google desktop gagal: {e}"))?
}

#[tauri::command]
pub async fn desktop_oauth_get_access_token(
    app: AppHandle,
    force_refresh: Option<bool>,
) -> Result<DesktopOAuthTokenResult, String> {
    let _ = force_refresh;
    let app_clone = app.clone();

    tauri::async_runtime::spawn_blocking(move || {
        let Some(mut creds) = load_credentials(&app_clone)? else {
            return Ok(DesktopOAuthTokenResult {
                access_token: String::new(),
                expires_in_sec: 0,
                email: String::new(),
                needs_reauth: true,
            });
        };

        if creds.client_id.trim().is_empty() || creds.refresh_token.trim().is_empty() {
            return Ok(DesktopOAuthTokenResult {
                access_token: String::new(),
                expires_in_sec: 0,
                email: creds.email,
                needs_reauth: true,
            });
        }

        let mut form_pairs: Vec<(&str, &str)> = vec![
            ("client_id", &creds.client_id),
            ("refresh_token", &creds.refresh_token),
            ("grant_type", "refresh_token"),
        ];
        if !creds.client_secret.trim().is_empty() {
            form_pairs.push(("client_secret", &creds.client_secret));
        }

        let (status, json) = post_token_form(&form_pairs)?;
        if status < 200 || status >= 300 {
            let err_code = json.get("error").and_then(|v| v.as_str()).unwrap_or("");
            if matches!(err_code, "invalid_grant" | "invalid_client" | "unauthorized_client") {
                if err_code == "invalid_grant" {
                    creds.refresh_token.clear();
                    let _ = save_credentials(&app_clone, &creds);
                }
                return Ok(DesktopOAuthTokenResult {
                    access_token: String::new(),
                    expires_in_sec: 0,
                    email: creds.email,
                    needs_reauth: true,
                });
            }
            return Err(format!("Gagal memperbarui token Google di latar belakang (HTTP {status})."));
        }

        let access_token = json
            .get("access_token")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if access_token.is_empty() {
            return Err("Respon refresh token Google tidak menyertakan access token.".to_string());
        }
        let expires_in_sec = json
            .get("expires_in")
            .and_then(|v| v.as_u64())
            .unwrap_or(3500);

        let mut should_save = false;
        if let Some(new_rt) = json
            .get("refresh_token")
            .and_then(|v| v.as_str())
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
        {
            if new_rt != creds.refresh_token {
                creds.refresh_token = new_rt.to_string();
                should_save = true;
            }
        }
        if creds.email.trim().is_empty() {
            let fetched = fetch_google_email(&access_token);
            if !fetched.is_empty() {
                creds.email = fetched;
                should_save = true;
            }
        }
        if should_save {
            let _ = save_credentials(&app_clone, &creds);
        }

        Ok(DesktopOAuthTokenResult {
            access_token,
            expires_in_sec,
            email: creds.email,
            needs_reauth: false,
        })
    })
    .await
    .map_err(|e| format!("Gagal menjalankan refresh token desktop: {e}"))?
}

#[tauri::command]
pub async fn desktop_oauth_sign_out(
    app: AppHandle,
    clear_credentials: Option<bool>,
) -> Result<bool, String> {
    let app_clone = app.clone();
    let clear_all = clear_credentials.unwrap_or(false);

    tauri::async_runtime::spawn_blocking(move || {
        if let Ok(Some(mut creds)) = load_credentials(&app_clone) {
            let rt = creds.refresh_token.clone();
            revoke_token_best_effort(&rt);
            if clear_all {
                delete_credentials_file(&app_clone);
            } else {
                creds.refresh_token.clear();
                creds.email.clear();
                let _ = save_credentials(&app_clone, &creds);
            }
        } else if clear_all {
            delete_credentials_file(&app_clone);
        }
        Ok(true)
    })
    .await
    .map_err(|e| format!("Gagal memutuskan sesi OAuth desktop: {e}"))?
}
