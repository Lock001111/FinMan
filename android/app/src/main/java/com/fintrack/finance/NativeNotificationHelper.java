package com.fintrack.finance;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONObject;

public final class NativeNotificationHelper {
    public static final String CH_BUDGETS = "fintrack_budgets";
    public static final String CH_SYNC = "fintrack_sync";
    public static final String CH_UPDATES = "fintrack_updates";

    private static final String PREF_NAME = "fintrack_native_notif_state";
    private static final String KEY_SYNC_FAIL_COUNT = "sync_fail_count";
    private static final String KEY_SYNC_LAST_NOTIF_DAY = "sync_last_notif_day";
    private static final String KEY_LAST_APK_CHECK_MS = "last_apk_check_ms";
    private static final String KEY_LAST_APK_NOTIFIED_TAG = "last_apk_notified_tag";
    private static final String KEY_BUDGET_STAGE_PREFIX = "budget_stage_";
    private static final long APK_CHECK_INTERVAL_MS = 12L * 60L * 60L * 1000L;

    private NativeNotificationHelper() {}

    public static void ensureChannels(Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        createChannel(nm, CH_BUDGETS, "Peringatan Limit Anggaran",
                "Peringatan real-time saat pengeluaran mendekati atau melewati anggaran.",
                NotificationManager.IMPORTANCE_HIGH, true);
        createChannel(nm, CH_SYNC, "Status Sinkronisasi Cloud",
                "Peringatan jika sinkronisasi latar belakang gagal berulang atau butuh login ulang.",
                NotificationManager.IMPORTANCE_DEFAULT, false);
        createChannel(nm, CH_UPDATES, "Pembaruan Aplikasi (APK)",
                "Pemberitahuan ketika versi baru FinTrack tersedia di GitHub Releases.",
                NotificationManager.IMPORTANCE_DEFAULT, false);
    }

    private static void createChannel(NotificationManager nm, String id, String name, String desc, int importance, boolean vibrate) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationChannel ch = new NotificationChannel(id, name, importance);
        ch.setDescription(desc);
        ch.enableVibration(vibrate);
        nm.createNotificationChannel(ch);
    }

    private static boolean canPostNotifications(Context context) {
        if (context == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                return false;
            }
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    private static void postNotification(Context context, int id, String channelId, String title, String body, String launchTab) {
        if (!canPostNotifications(context)) return;
        ensureChannels(context);

        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (launchTab != null && !launchTab.isEmpty()) {
            intent.putExtra("fintrack_tab", launchTab);
            WidgetDataStore.setLaunchTab(context, launchTab);
        }

        PendingIntent pi = PendingIntent.getActivity(
                context,
                id,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channelId)
                .setSmallIcon(R.drawable.ic_stat_fintrack)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(CH_BUDGETS.equals(channelId) ? NotificationCompat.PRIORITY_HIGH : NotificationCompat.PRIORITY_DEFAULT)
                .setAutoCancel(true)
                .setContentIntent(pi);

        NotificationManagerCompat.from(context).notify(id, builder.build());
    }

    private static SharedPreferences getStatePrefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
    }

    public static void checkAndNotifyBudgetThreshold(Context context, JSONObject snapAfterSave, JSONObject txObj, String categoryName) {
        if (context == null || snapAfterSave == null || txObj == null) return;
        if (!"expense".equals(txObj.optString("type", ""))) return;

        String catId = txObj.optString("categoryId", "");
        if (catId.isEmpty()) return;

        JSONArray budgets = snapAfterSave.optJSONArray("budgets");
        if (budgets == null || budgets.length() == 0) return;

        for (int i = 0; i < budgets.length(); i++) {
            JSONObject b = budgets.optJSONObject(i);
            if (b == null) continue;
            if (!catId.equals(b.optString("categoryId", ""))) continue;

            double limit = b.optDouble("limit", 0d);
            double spent = b.optDouble("spent", 0d);
            if (limit <= 0d) continue;

            String month = b.optString("month", WidgetDataStore.getTodayLocalDateStr().substring(0, 7));
            String resolvedCatName = (categoryName != null && !categoryName.isEmpty())
                    ? categoryName
                    : b.optString("categoryName", "Kategori");
            double pct = (spent / limit) * 100d;
            int stage = pct >= 100d ? 100 : (pct >= 80d ? 80 : 0);
            if (stage == 0) continue;

            SharedPreferences prefs = getStatePrefs(context);
            String stageKey = KEY_BUDGET_STAGE_PREFIX + month + "_" + catId;
            int prevStage = prefs.getInt(stageKey, 0);
            if (stage <= prevStage) continue;

            prefs.edit().putInt(stageKey, stage).apply();
            String spentStr = WidgetDataStore.formatRupiah(spent, false);
            String limitStr = WidgetDataStore.formatRupiah(limit, false);
            int roundedPct = (int) Math.round(pct);

            String title = stage >= 100
                    ? "FinTrack: Anggaran Terlewati (" + resolvedCatName + ")"
                    : "FinTrack: Anggaran Hampir Habis (" + resolvedCatName + ")";
            String body = stage >= 100
                    ? "Pengeluaran " + resolvedCatName + " mencapai " + roundedPct + "% (" + spentStr + " / " + limitStr + ")."
                    : "Pengeluaran " + resolvedCatName + " sudah " + roundedPct + "% dari limit (" + spentStr + " / " + limitStr + ").";

            int notifId = 600000 + Math.abs((month + "_" + catId).hashCode() % 90000);
            postNotification(context, notifId, CH_BUDGETS, title, body, "budgets");
            break;
        }
    }

    public static void clearCloudSyncFailureStreak(Context context) {
        if (context == null) return;
        getStatePrefs(context).edit().putInt(KEY_SYNC_FAIL_COUNT, 0).apply();
    }

    public static void notifyCloudSyncIssueIfNeeded(Context context, int syncResult) {
        if (context == null) return;
        SharedPreferences prefs = getStatePrefs(context);
        int failCount = prefs.getInt(KEY_SYNC_FAIL_COUNT, 0) + 1;
        prefs.edit().putInt(KEY_SYNC_FAIL_COUNT, failCount).apply();

        boolean immediateNeedAuth = (syncResult == CloudWidgetSyncHelper.RESULT_NEED_LOGIN);
        if (!immediateNeedAuth && failCount < 3) return;

        String todayStr = WidgetDataStore.getTodayLocalDateStr();
        String lastNotifDay = prefs.getString(KEY_SYNC_LAST_NOTIF_DAY, "");
        if (todayStr.equals(lastNotifDay)) return;

        prefs.edit().putString(KEY_SYNC_LAST_NOTIF_DAY, todayStr).apply();
        String title = immediateNeedAuth
                ? "FinTrack: Login Google Drive Diperlukan"
                : "FinTrack: Sinkronisasi Cloud Tertunda";
        String body = immediateNeedAuth
                ? "Sesi Google Drive perlu diperbarui agar data & widget tetap tersinkronisasi."
                : "Sinkronisasi cloud gagal beberapa kali berturut-turut. Buka aplikasi untuk memeriksa koneksi atau konflik data.";
        postNotification(context, 710001, CH_SYNC, title, body, "settings");
    }

    public static void checkAndNotifyApkUpdateIfDue(Context context, JSONObject snap) {
        if (context == null || snap == null) return;
        JSONObject meta = snap.optJSONObject("appMeta");
        if (meta == null) return;
        if (!meta.optBoolean("autoCheckUpdate", true)) return;

        String repo = meta.optString("androidRepo", "").trim();
        if (repo.isEmpty() || !repo.contains("/")) return;

        SharedPreferences prefs = getStatePrefs(context);
        long now = System.currentTimeMillis();
        long lastCheck = prefs.getLong(KEY_LAST_APK_CHECK_MS, 0L);
        if (now - lastCheck < APK_CHECK_INTERVAL_MS) return;
        prefs.edit().putLong(KEY_LAST_APK_CHECK_MS, now).apply();

        HttpURLConnection conn = null;
        try {
            URL url = new URL("https://api.github.com/repos/" + repo + "/releases/latest");
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(7000);
            conn.setReadTimeout(7000);
            conn.setRequestProperty("Accept", "application/vnd.github+json");
            conn.setRequestProperty("User-Agent", "FinTrack-Android-Worker");

            if (conn.getResponseCode() != 200) return;
            BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) sb.append(line);
            br.close();

            JSONObject rel = new JSONObject(sb.toString());
            String latestTag = rel.optString("tag_name", "").trim();
            if (latestTag.isEmpty()) return;

            String installedVer = resolveInstalledVersion(context, meta.optString("installedVersion", "v1.0.0"));
            if (!isVersionNewer(latestTag, installedVer)) return;

            String lastNotifiedTag = prefs.getString(KEY_LAST_APK_NOTIFIED_TAG, "");
            if (latestTag.equalsIgnoreCase(lastNotifiedTag)) return;

            prefs.edit().putString(KEY_LAST_APK_NOTIFIED_TAG, latestTag).apply();
            postNotification(
                    context,
                    720001,
                    CH_UPDATES,
                    "FinTrack: Pembaruan " + latestTag + " Tersedia",
                    "Versi baru siap diunduh dari Pengaturan tanpa menghapus data Anda (terpasang: " + installedVer + ").",
                    "settings"
            );
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static String resolveInstalledVersion(Context context, String fallback) {
        try {
            PackageInfo pi = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            if (pi != null && pi.versionName != null && !pi.versionName.trim().isEmpty()) {
                return pi.versionName.trim();
            }
        } catch (Exception ignored) {}
        return fallback;
    }

    private static boolean isVersionNewer(String candidate, String baseline) {
        int[] a = parseSemver(candidate);
        int[] b = parseSemver(baseline);
        if (a == null || b == null) return false;
        for (int i = 0; i < 3; i++) {
            if (a[i] > b[i]) return true;
            if (a[i] < b[i]) return false;
        }
        return false;
    }

    private static int[] parseSemver(String raw) {
        if (raw == null) return null;
        String clean = raw.trim().replaceFirst("^[vV]", "");
        int dash = clean.indexOf('-');
        if (dash >= 0) clean = clean.substring(0, dash);
        String[] parts = clean.split("\\.");
        if (parts.length == 0) return null;
        try {
            int major = Integer.parseInt(parts[0].replaceAll("[^0-9]", ""));
            int minor = parts.length > 1 ? Integer.parseInt(parts[1].replaceAll("[^0-9]", "")) : 0;
            int patch = parts.length > 2 ? Integer.parseInt(parts[2].replaceAll("[^0-9]", "")) : 0;
            return new int[]{major, minor, patch};
        } catch (Exception e) {
            return null;
        }
    }
}
