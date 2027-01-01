package com.fintrack.finance;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "FinTrackWidgetBridge")
public class FinTrackWidgetBridgePlugin extends Plugin {

    private static final ExecutorService NETWORK_EXECUTOR = Executors.newCachedThreadPool();
    private static final AtomicBoolean CANCEL_DOWNLOAD_FLAG = new AtomicBoolean(false);
    private static final Pattern REPO_PATTERN = Pattern.compile("^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$");
    private static final Pattern TAG_URL_PATTERN = Pattern.compile("https?://github\\.com/([^/]+/[^/]+)/releases/tag/([^/?#]+)", Pattern.CASE_INSENSITIVE);
    private static final Pattern APK_HREF_PATTERN = Pattern.compile("href=[\"']([^\"']+?/releases/download/[^\"']+?\\.apk)[\"']", Pattern.CASE_INSENSITIVE);

    private static volatile boolean isDownloading = false;
    private static volatile String downloadStatus = "idle";
    private static volatile int downloadProgressPct = 0;
    private static volatile long downloadedBytes = 0L;
    private static volatile long totalBytes = -1L;
    private static volatile long downloadSpeedBps = 0L;
    private static volatile String downloadFileName = "";
    private static volatile String downloadFilePath = "";
    private static volatile String downloadTag = "";
    private static volatile String downloadError = "";

    @PluginMethod
    public void syncSnapshot(PluginCall call) {
        String snapshotJson = call.getString("snapshot", "");
        if (snapshotJson == null || snapshotJson.trim().isEmpty()) {
            call.reject("Snapshot kosong.");
            return;
        }
        WidgetDataStore.setSyncState(getContext(), "synced");
        WidgetDataStore.saveSnapshot(getContext(), snapshotJson);
        JSObject ret = new JSObject();
        ret.put("success", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void getPendingTransactions(PluginCall call) {
        JSONArray pending = WidgetDataStore.getPendingTransactions(getContext());
        JSObject ret = new JSObject();
        try {
            ret.put("transactions", new JSArray(pending.toString()));
        } catch (Exception e) {
            ret.put("transactions", new JSArray());
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void ackPendingTransactions(PluginCall call) {
        JSArray idsArr = call.getArray("ids");
        List<String> ids = new ArrayList<>();
        if (idsArr != null) {
            for (int i = 0; i < idsArr.length(); i++) {
                try {
                    String id = idsArr.getString(i);
                    if (id != null && !id.trim().isEmpty()) ids.add(id.trim());
                } catch (Exception ignored) {}
            }
        }
        WidgetDataStore.ackPendingTransactions(getContext(), ids);
        JSObject ret = new JSObject();
        ret.put("success", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void refreshWidgets(PluginCall call) {
        WidgetDataStore.refreshAllWidgets(getContext());
        JSObject ret = new JSObject();
        ret.put("success", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void getLaunchTab(PluginCall call) {
        String tab = WidgetDataStore.consumeLaunchTab(getContext());
        JSObject ret = new JSObject();
        ret.put("tab", tab != null ? tab : "");
        call.resolve(ret);
    }

    @PluginMethod
    public void syncCloudConfig(PluginCall call) {
        String pin = call.getString("pin", "");
        String email = call.getString("email", "");
        boolean explicitClear = Boolean.TRUE.equals(call.getBoolean("explicitClear", false));
        long lastModifiedAt = 0L;
        try {
            Double d = call.getDouble("lastModifiedAt", 0d);
            if (d != null && d > 0d) lastModifiedAt = d.longValue();
        } catch (Exception ignored) {}

        WidgetDataStore.saveCloudConfig(getContext(), pin, lastModifiedAt, email, explicitClear);
        if (pin != null && !pin.trim().isEmpty()) {
            CloudSyncWorker.ensurePeriodicScheduled(getContext());
        }
        JSObject ret = new JSObject();
        ret.put("success", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void getCloudConfig(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("pin", WidgetDataStore.getCloudPin(getContext()));
        ret.put("email", WidgetDataStore.getCloudEmail(getContext()));
        ret.put("lastModifiedAt", WidgetDataStore.getWidgetLastCloudModifiedAt(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void clearCloudConfig(PluginCall call) {
        WidgetDataStore.clearCloudConfig(getContext());
        JSObject ret = new JSObject();
        ret.put("success", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void syncWidgetsFromCloudNow(PluginCall call) {
        boolean force = Boolean.TRUE.equals(call.getBoolean("force", true));
        CloudWidgetSyncHelper.syncFromCloudAsync(getContext(), force, false);
        JSObject ret = new JSObject();
        ret.put("started", true);
        call.resolve(ret);
    }

    // ==================== NATIVE GITHUB RELEASE CHECK & IN-APP APK UPDATER ====================

    private static final class HttpResult {
        int code = -1;
        String finalUrl = "";
        String body = "";
        String error = "";
    }

    private HttpResult fetchHttpWithRedirects(String rawUrl, String acceptHeader) {
        HttpResult result = new HttpResult();
        String currentUrl = rawUrl;
        HttpURLConnection conn = null;
        try {
            for (int hop = 0; hop < 8; hop++) {
                URL url = new URL(currentUrl);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(20000);
                conn.setUseCaches(false);
                conn.setRequestProperty("User-Agent", "FinTrack-Android");
                if (acceptHeader != null && !acceptHeader.isEmpty()) {
                    conn.setRequestProperty("Accept", acceptHeader);
                }
                conn.setRequestProperty("Cache-Control", "no-cache, no-store, must-revalidate");
                conn.setRequestProperty("Pragma", "no-cache");

                int code = conn.getResponseCode();
                if (code == HttpURLConnection.HTTP_MOVED_PERM
                        || code == HttpURLConnection.HTTP_MOVED_TEMP
                        || code == HttpURLConnection.HTTP_SEE_OTHER
                        || code == 307
                        || code == 308) {
                    String location = conn.getHeaderField("Location");
                    conn.disconnect();
                    if (location == null || location.trim().isEmpty()) {
                        result.code = code;
                        result.finalUrl = currentUrl;
                        return result;
                    }
                    currentUrl = new URL(url, location).toString();
                    continue;
                }

                result.code = code;
                result.finalUrl = conn.getURL() != null ? conn.getURL().toString() : currentUrl;
                InputStream stream = (code >= 200 && code < 400) ? conn.getInputStream() : conn.getErrorStream();
                if (stream != null) {
                    try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                        StringBuilder sb = new StringBuilder();
                        String line;
                        while ((line = reader.readLine()) != null) {
                            sb.append(line).append('\n');
                        }
                        result.body = sb.toString();
                    }
                }
                conn.disconnect();
                return result;
            }
            result.error = "Terlalu banyak pengalihan URL.";
        } catch (Exception e) {
            result.error = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
        } finally {
            if (conn != null) {
                try { conn.disconnect(); } catch (Exception ignored) {}
            }
        }
        return result;
    }

    private JSONObject fetchWebFallbackRelease(String repo) {
        try {
            HttpResult latestWeb = fetchHttpWithRedirects(
                    "https://github.com/" + repo + "/releases/latest",
                    "text/html,application/xhtml+xml"
            );
            if (latestWeb.finalUrl == null) return null;
            Matcher m = TAG_URL_PATTERN.matcher(latestWeb.finalUrl);
            if (!m.find()) return null;

            String canonicalRepo = m.group(1);
            String tag = m.group(2);
            if (tag == null || tag.trim().isEmpty()) return null;

            JSONObject obj = new JSONObject();
            obj.put("tag_name", tag);
            obj.put("html_url", "https://github.com/" + canonicalRepo + "/releases/tag/" + tag);
            obj.put("draft", false);
            obj.put("prerelease", false);

            JSONArray assetsArr = new JSONArray();
            try {
                String encodedTag = URLEncoder.encode(tag, "UTF-8");
                HttpResult assetsRes = fetchHttpWithRedirects(
                        "https://github.com/" + canonicalRepo + "/releases/expanded_assets/" + encodedTag,
                        "text/html"
                );
                if (assetsRes.code >= 200 && assetsRes.code < 400 && assetsRes.body != null) {
                    Matcher hrefMatcher = APK_HREF_PATTERN.matcher(assetsRes.body);
                    while (hrefMatcher.find()) {
                        String href = hrefMatcher.group(1);
                        if (href == null || href.trim().isEmpty()) continue;
                        String fullUrl = href.startsWith("http") ? href : ("https://github.com" + href);
                        String apkName = fullUrl.substring(fullUrl.lastIndexOf('/') + 1);
                        int qIdx = apkName.indexOf('?');
                        if (qIdx > 0) apkName = apkName.substring(0, qIdx);
                        JSONObject assetObj = new JSONObject();
                        assetObj.put("name", apkName);
                        assetObj.put("browser_download_url", fullUrl);
                        assetsArr.put(assetObj);
                    }
                }
            } catch (Exception ignored) {}

            obj.put("assets", assetsArr);
            return obj;
        } catch (Exception ignored) {
            return null;
        }
    }

    @PluginMethod
    public void checkGitHubRelease(PluginCall call) {
        final String repo = call.getString("repo", "").trim();
        if (!REPO_PATTERN.matcher(repo).matches()) {
            JSObject ret = new JSObject();
            ret.put("success", false);
            ret.put("error", "Format repositori GitHub tidak valid (gunakan: owner/nama-repo).");
            call.resolve(ret);
            return;
        }

        NETWORK_EXECUTOR.execute(() -> {
            JSObject ret = new JSObject();
            try {
                String cacheBust = "_t=" + System.currentTimeMillis();
                HttpResult listRes = fetchHttpWithRedirects(
                        "https://api.github.com/repos/" + repo + "/releases?per_page=20&" + cacheBust,
                        "application/vnd.github+json"
                );

                if (listRes.code == 404) {
                    ret.put("success", false);
                    ret.put("status", 404);
                    ret.put("error", "Repositori GitHub (" + repo + ") tidak ditemukan (HTTP 404).");
                    call.resolve(ret);
                    return;
                }

                HttpResult latestRes = fetchHttpWithRedirects(
                        "https://api.github.com/repos/" + repo + "/releases/latest?" + cacheBust,
                        "application/vnd.github+json"
                );

                boolean hasList = listRes.code == 200 && listRes.body != null && !listRes.body.trim().isEmpty();
                boolean hasLatest = latestRes.code == 200 && latestRes.body != null && !latestRes.body.trim().isEmpty();

                if (hasList) {
                    ret.put("releasesJson", listRes.body);
                }
                if (hasLatest) {
                    ret.put("latestJson", latestRes.body);
                }

                // Check if listRes returned [] and latestRes returned 404 -> check web fallback just in case, else truly no releases
                boolean listWasEmptyArray = hasList && listRes.body.trim().equals("[]");
                if (hasList && !listWasEmptyArray || hasLatest) {
                    ret.put("success", true);
                    call.resolve(ret);
                    return;
                }

                // Fallback to GitHub web releases page (handles API rate-limit 403/429 or edge cases)
                JSONObject webFallback = fetchWebFallbackRelease(repo);
                if (webFallback != null) {
                    ret.put("success", true);
                    ret.put("fallbackReleaseJson", webFallback.toString());
                    call.resolve(ret);
                    return;
                }

                if (listWasEmptyArray && (latestRes.code == 404 || latestRes.code == 200)) {
                    ret.put("success", false);
                    ret.put("noReleases", true);
                    ret.put("error", "Belum ada rilis yang dipublikasikan di repositori ini");
                } else {
                    String errMsg = !listRes.error.isEmpty()
                            ? listRes.error
                            : (!latestRes.error.isEmpty()
                                ? latestRes.error
                                : ("HTTP " + (listRes.code > 0 ? listRes.code : latestRes.code)));
                    ret.put("success", false);
                    ret.put("status", listRes.code > 0 ? listRes.code : latestRes.code);
                    ret.put("error", errMsg);
                }
                call.resolve(ret);
            } catch (Exception e) {
                ret.put("success", false);
                ret.put("error", e.getMessage() != null ? e.getMessage() : "Kesalahan jaringan");
                call.resolve(ret);
            }
        });
    }

    private File getApkUpdatesDir(Context ctx) {
        File base = ctx.getExternalFilesDir(null);
        if (base == null) base = ctx.getCacheDir();
        File dir = new File(base, "apk_updates");
        if (!dir.exists()) {
            dir.mkdirs();
        }
        return dir;
    }

    private boolean isAllowedDownloadUrl(String urlStr) {
        try {
            URL u = new URL(urlStr);
            if (!"https".equalsIgnoreCase(u.getProtocol())) return false;
            String host = u.getHost() != null ? u.getHost().toLowerCase(Locale.US) : "";
            return host.equals("github.com")
                    || host.endsWith(".github.com")
                    || host.equals("githubusercontent.com")
                    || host.endsWith(".githubusercontent.com");
        } catch (Exception e) {
            return false;
        }
    }

    private boolean canRequestAppInstalls(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true;
        try {
            return ctx.getPackageManager().canRequestPackageInstalls();
        } catch (Exception e) {
            return false;
        }
    }

    private JSObject buildApkDownloadStatusObj() {
        JSObject obj = new JSObject();
        obj.put("status", downloadStatus);
        obj.put("isDownloading", isDownloading);
        obj.put("progressPct", downloadProgressPct);
        obj.put("downloadedBytes", downloadedBytes);
        obj.put("totalBytes", totalBytes);
        obj.put("speedBps", downloadSpeedBps);
        obj.put("fileName", downloadFileName);
        obj.put("filePath", downloadFilePath);
        obj.put("tag", downloadTag);
        obj.put("error", downloadError);
        obj.put("canInstall", canRequestAppInstalls(getContext()));
        return obj;
    }

    private void emitDownloadProgress() {
        try {
            notifyListeners("apkDownloadProgress", buildApkDownloadStatusObj());
        } catch (Exception ignored) {}
    }

    private JSObject launchApkInstallerInternal(Context ctx, File apkFile) {
        JSObject res = new JSObject();
        boolean canInstall = canRequestAppInstalls(ctx);
        res.put("canInstall", canInstall);

        if (apkFile == null || !apkFile.exists() || apkFile.length() < 102400L) {
            res.put("launched", false);
            res.put("error", "Berkas APK belum tersedia atau tidak lengkap.");
            return res;
        }

        try {
            Uri apkUri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", apkFile);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            ctx.startActivity(intent);
            res.put("launched", true);
            res.put("error", "");
            return res;
        } catch (Exception e) {
            res.put("launched", false);
            res.put("error", e.getMessage() != null ? e.getMessage() : "Gagal membuka pemasang paket Android.");
            return res;
        }
    }

    @PluginMethod
    public void getApkDownloadStatus(PluginCall call) {
        if ("ready".equals(downloadStatus) && !downloadFilePath.isEmpty()) {
            File f = new File(downloadFilePath);
            if (!f.exists() || f.length() < 102400L) {
                downloadStatus = "idle";
                downloadProgressPct = 0;
                downloadedBytes = 0L;
                totalBytes = -1L;
                downloadFilePath = "";
            }
        }
        call.resolve(buildApkDownloadStatusObj());
    }

    @PluginMethod
    public void cancelApkDownload(PluginCall call) {
        CANCEL_DOWNLOAD_FLAG.set(true);
        JSObject ret = new JSObject();
        ret.put("success", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void installDownloadedApk(PluginCall call) {
        String pathArg = call.getString("filePath", "");
        String targetPath = (pathArg != null && !pathArg.trim().isEmpty()) ? pathArg.trim() : downloadFilePath;
        File apkFile = (targetPath != null && !targetPath.isEmpty()) ? new File(targetPath) : null;
        JSObject res = launchApkInstallerInternal(getContext(), apkFile);
        call.resolve(res);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        JSObject res = new JSObject();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent intent = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getContext().getPackageName())
                );
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
                res.put("opened", true);
            } else {
                res.put("opened", false);
            }
        } catch (Exception e) {
            res.put("opened", false);
            res.put("error", e.getMessage() != null ? e.getMessage() : "Gagal membuka pengaturan izin.");
        }
        call.resolve(res);
    }

    @PluginMethod
    public void downloadApk(PluginCall call) {
        final String rawUrl = call.getString("url", "").trim();
        final String rawName = call.getString("fileName", "FinTrack-update.apk").trim();
        final String tag = call.getString("tag", "").trim();
        final boolean autoInstall = !Boolean.FALSE.equals(call.getBoolean("autoInstall", true));

        if (!isAllowedDownloadUrl(rawUrl)) {
            JSObject errRet = new JSObject();
            errRet.put("started", false);
            errRet.put("error", "URL unduhan APK tidak valid atau bukan dari GitHub.");
            call.resolve(errRet);
            return;
        }

        if (isDownloading) {
            JSObject busyRet = buildApkDownloadStatusObj();
            busyRet.put("started", false);
            busyRet.put("alreadyRunning", true);
            call.resolve(busyRet);
            return;
        }

        String safeName = rawName.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!safeName.toLowerCase(Locale.US).endsWith(".apk")) {
            safeName = safeName + ".apk";
        }
        final String finalFileName = safeName;

        CANCEL_DOWNLOAD_FLAG.set(false);
        isDownloading = true;
        downloadStatus = "downloading";
        downloadProgressPct = 0;
        downloadedBytes = 0L;
        totalBytes = -1L;
        downloadSpeedBps = 0L;
        downloadFileName = finalFileName;
        downloadFilePath = "";
        downloadTag = tag;
        downloadError = "";
        emitDownloadProgress();

        JSObject startedRet = buildApkDownloadStatusObj();
        startedRet.put("started", true);
        call.resolve(startedRet);

        final Context appCtx = getContext().getApplicationContext();

        NETWORK_EXECUTOR.execute(() -> {
            HttpURLConnection conn = null;
            File updatesDir = getApkUpdatesDir(appCtx);
            File partFile = new File(updatesDir, finalFileName + ".part");
            File destFile = new File(updatesDir, finalFileName);

            try {
                // Clean old files in updates directory
                File[] existing = updatesDir.listFiles();
                if (existing != null) {
                    for (File f : existing) {
                        if (f != null && f.isFile()) {
                            f.delete();
                        }
                    }
                }

                String currentUrl = rawUrl;
                int responseCode = -1;
                for (int hop = 0; hop < 8; hop++) {
                    if (CANCEL_DOWNLOAD_FLAG.get()) {
                        throw new InterruptedException("Unduhan dibatalkan.");
                    }
                    URL u = new URL(currentUrl);
                    conn = (HttpURLConnection) u.openConnection();
                    conn.setRequestMethod("GET");
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(20000);
                    conn.setReadTimeout(30000);
                    conn.setUseCaches(false);
                    conn.setRequestProperty("User-Agent", "FinTrack-Android");
                    conn.setRequestProperty("Accept", "application/octet-stream,*/*");

                    responseCode = conn.getResponseCode();
                    if (responseCode == HttpURLConnection.HTTP_MOVED_PERM
                            || responseCode == HttpURLConnection.HTTP_MOVED_TEMP
                            || responseCode == HttpURLConnection.HTTP_SEE_OTHER
                            || responseCode == 307
                            || responseCode == 308) {
                        String location = conn.getHeaderField("Location");
                        conn.disconnect();
                        conn = null;
                        if (location == null || location.trim().isEmpty()) {
                            throw new IllegalStateException("Redirect URL kosong (HTTP " + responseCode + ").");
                        }
                        currentUrl = new URL(u, location).toString();
                        continue;
                    }
                    break;
                }

                if (conn == null || responseCode < 200 || responseCode >= 300) {
                    throw new IllegalStateException("Server mengembalikan HTTP " + responseCode);
                }

                long contentLen = conn.getContentLengthLong();
                totalBytes = contentLen > 0 ? contentLen : -1L;

                long lastEmitAt = 0L;
                int lastEmitPct = -1;
                long startAt = System.currentTimeMillis();

                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(partFile)) {
                    byte[] buffer = new byte[16384];
                    int read;
                    long totalRead = 0L;
                    while ((read = in.read(buffer)) != -1) {
                        if (CANCEL_DOWNLOAD_FLAG.get()) {
                            throw new InterruptedException("Unduhan dibatalkan.");
                        }
                        out.write(buffer, 0, read);
                        totalRead += read;
                        downloadedBytes = totalRead;

                        int pct = 0;
                        if (totalBytes > 0L) {
                            pct = (int) Math.min(99L, (totalRead * 100L) / totalBytes);
                        }
                        downloadProgressPct = pct;

                        long now = System.currentTimeMillis();
                        long elapsedMs = Math.max(1L, now - startAt);
                        downloadSpeedBps = (totalRead * 1000L) / elapsedMs;

                        if (now - lastEmitAt >= 180L || pct - lastEmitPct >= 2) {
                            lastEmitAt = now;
                            lastEmitPct = pct;
                            emitDownloadProgress();
                        }
                    }
                    out.flush();
                }

                if (CANCEL_DOWNLOAD_FLAG.get()) {
                    throw new InterruptedException("Unduhan dibatalkan.");
                }

                if (partFile.length() < 102400L) {
                    throw new IllegalStateException("Ukuran file APK terlalu kecil atau rusak.");
                }

                if (destFile.exists()) {
                    destFile.delete();
                }
                if (!partFile.renameTo(destFile)) {
                    throw new IllegalStateException("Gagal menyimpan file APK hasil unduhan.");
                }

                isDownloading = false;
                downloadStatus = "ready";
                downloadProgressPct = 100;
                downloadedBytes = destFile.length();
                if (totalBytes <= 0L) totalBytes = destFile.length();
                downloadFilePath = destFile.getAbsolutePath();
                downloadError = "";
                emitDownloadProgress();

                if (autoInstall) {
                    launchApkInstallerInternal(appCtx, destFile);
                }
            } catch (InterruptedException cancelled) {
                isDownloading = false;
                downloadStatus = "cancelled";
                downloadSpeedBps = 0L;
                downloadError = "Unduhan dibatalkan oleh pengguna.";
                try { if (partFile.exists()) partFile.delete(); } catch (Exception ignored) {}
                emitDownloadProgress();
            } catch (Exception e) {
                isDownloading = false;
                downloadStatus = "error";
                downloadSpeedBps = 0L;
                downloadError = e.getMessage() != null ? e.getMessage() : "Gagal mengunduh APK.";
                try { if (partFile.exists()) partFile.delete(); } catch (Exception ignored) {}
                emitDownloadProgress();
            } finally {
                if (conn != null) {
                    try { conn.disconnect(); } catch (Exception ignored) {}
                }
            }
        });
    }
}
