package com.fintrack.finance;

import android.accounts.Account;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkInfo;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.widget.Toast;
import com.google.android.gms.auth.GoogleAuthUtil;
import com.google.android.gms.auth.UserRecoverableAuthException;
import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.common.api.Scope;
import com.google.android.gms.tasks.Tasks;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.ConnectException;
import java.net.HttpURLConnection;
import java.net.NoRouteToHostException;
import java.net.ProtocolException;
import java.net.SocketException;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.URLEncoder;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.security.spec.KeySpec;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONArray;
import org.json.JSONObject;

public final class CloudWidgetSyncHelper {
    private static final String DRIVE_APPDATA_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
    private static final Scope SCOPE_DRIVE_APPFOLDER = new Scope(DRIVE_APPDATA_SCOPE);
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();
    private static volatile boolean isSyncRunning = false;

    public static final int RESULT_UPDATED = 1;
    public static final int RESULT_UP_TO_DATE = 0;
    public static final int RESULT_NEED_PIN = -1;
    public static final int RESULT_NEED_LOGIN = -2;
    public static final int RESULT_NO_NETWORK = -3;
    public static final int RESULT_ERROR = -4;

    private CloudWidgetSyncHelper() {}

    public static void syncFromCloudAsync(Context context, boolean force, boolean showFeedbackToast) {
        syncFromCloudWithPendingResult(context, null, force, showFeedbackToast);
    }

    public static void syncFromCloudWithPendingResult(
            Context context,
            final BroadcastReceiver.PendingResult pendingResult,
            boolean force,
            boolean showFeedbackToast
    ) {
        final Context appCtx = context.getApplicationContext();
        EXECUTOR.execute(() -> {
            try {
                int res = syncFromCloudBlocking(appCtx, force);
                if (showFeedbackToast) {
                    new Handler(Looper.getMainLooper()).post(() -> {
                        if (res == RESULT_UPDATED) {
                            Toast.makeText(appCtx, "Widget diperbarui dari Google Drive", Toast.LENGTH_SHORT).show();
                        } else if (res == RESULT_UP_TO_DATE) {
                            Toast.makeText(appCtx, "Data widget sudah paling baru", Toast.LENGTH_SHORT).show();
                        } else if (res == RESULT_NEED_PIN) {
                            Toast.makeText(appCtx, "Atur PIN enkripsi Google Drive di FinTrack dulu", Toast.LENGTH_SHORT).show();
                        } else if (res == RESULT_NEED_LOGIN) {
                            Toast.makeText(appCtx, "Hubungkan akun Google Drive di Pengaturan FinTrack dulu", Toast.LENGTH_SHORT).show();
                        } else if (res == RESULT_NO_NETWORK) {
                            Toast.makeText(appCtx, "Tidak ada koneksi internet untuk sinkronisasi", Toast.LENGTH_SHORT).show();
                        } else {
                            Toast.makeText(appCtx, "Gagal menyinkronkan Cloud. Cek koneksi atau coba lagi.", Toast.LENGTH_SHORT).show();
                        }
                    });
                }
            } finally {
                if (pendingResult != null) {
                    try {
                        pendingResult.finish();
                    } catch (Exception ignored) {}
                }
            }
        });
    }

    private static boolean isNetworkFailure(Throwable t, Context ctx) {
        Throwable cur = t;
        while (cur != null) {
            if (cur instanceof UnknownHostException
                    || cur instanceof ConnectException
                    || cur instanceof NoRouteToHostException
                    || cur instanceof SocketTimeoutException
                    || cur instanceof SocketException) {
                return true;
            }
            if (cur instanceof IOException) {
                String msg = cur.getMessage() != null ? cur.getMessage().toLowerCase(Locale.US) : "";
                if (msg.contains("network") || msg.contains("timeout") || msg.contains("timed out")
                        || msg.contains("unable to resolve host") || msg.contains("failed to connect")
                        || msg.contains("connection reset") || msg.contains("enetunreach")) {
                    return true;
                }
                if (!hasLikelyNetwork(ctx)) {
                    return true;
                }
            }
            cur = cur.getCause();
        }
        return false;
    }

    public static synchronized int syncFromCloudBlocking(Context context, boolean force) {
        if (isSyncRunning) return RESULT_UP_TO_DATE;
        isSyncRunning = true;
        Context appCtx = context.getApplicationContext();
        String prevState = WidgetDataStore.getSyncState(appCtx);
        int res = RESULT_ERROR;
        try {
            res = syncFromCloudBlockingInternal(appCtx, force);
            return res;
        } finally {
            String nextState;
            if (res == RESULT_UPDATED || res == RESULT_UP_TO_DATE) {
                nextState = "synced";
            } else if (res == RESULT_NEED_LOGIN) {
                nextState = "need_login";
            } else if (res == RESULT_NEED_PIN) {
                nextState = "need_pin";
            } else if (res == RESULT_NO_NETWORK) {
                nextState = "no_network";
            } else {
                nextState = "error";
            }
            WidgetDataStore.setSyncState(appCtx, nextState);
            isSyncRunning = false;
            if (res != RESULT_UPDATED && !nextState.equals(prevState)) {
                WidgetDataStore.refreshAllWidgets(appCtx);
            }
        }
    }

    private static int syncFromCloudBlockingInternal(Context appCtx, boolean force) {
        try {
            String pin = WidgetDataStore.getCloudPin(appCtx);
            if (pin == null || pin.trim().isEmpty()) {
                return RESULT_NEED_PIN;
            }

            Account androidAcct = resolveGoogleAccount(appCtx);
            if (androidAcct == null) {
                return hasLikelyNetwork(appCtx) ? RESULT_NEED_LOGIN : RESULT_NO_NETWORK;
            }

            String scopeStr = "oauth2:" + DRIVE_APPDATA_SCOPE;
            String token;
            try {
                token = GoogleAuthUtil.getToken(appCtx, androidAcct, scopeStr);
            } catch (UserRecoverableAuthException rec) {
                return RESULT_NEED_LOGIN;
            } catch (IOException ioEx) {
                if (isNetworkFailure(ioEx, appCtx)) {
                    return RESULT_NO_NETWORK;
                }
                throw ioEx;
            }
            if (token == null || token.trim().isEmpty()) {
                return RESULT_ERROR;
            }

            JSONArray pendingTxs = WidgetDataStore.getPendingTransactions(appCtx);
            boolean hasPending = WidgetDataStore.hasPendingTransactionsForCloud(appCtx);

            JSONObject fileMeta = findBackupFile(token);
            if (fileMeta != null && fileMeta.optInt("_httpStatus", 200) == 401) {
                try {
                    GoogleAuthUtil.clearToken(appCtx, token);
                } catch (Exception ignored) {}
                try {
                    token = GoogleAuthUtil.getToken(appCtx, androidAcct, scopeStr);
                } catch (UserRecoverableAuthException rec) {
                    return RESULT_NEED_LOGIN;
                } catch (IOException ioEx) {
                    if (isNetworkFailure(ioEx, appCtx)) {
                        return RESULT_NO_NETWORK;
                    }
                    throw ioEx;
                }
                if (token == null || token.trim().isEmpty()) return RESULT_ERROR;
                fileMeta = findBackupFile(token);
            }

            if (fileMeta == null || !fileMeta.has("id")) {
                return RESULT_UP_TO_DATE;
            }

            String fileId = fileMeta.optString("id", "");
            long cloudModMs = parseIsoTimeMillis(fileMeta.optString("modifiedTime", ""));
            long lastWidgetModMs = WidgetDataStore.getWidgetLastCloudModifiedAt(appCtx);

            if (!force && !hasPending && cloudModMs > 0 && lastWidgetModMs > 0 && cloudModMs <= lastWidgetModMs) {
                return RESULT_UP_TO_DATE;
            }

            String encryptedJson = downloadFileContent(token, fileId);
            if (encryptedJson == null || encryptedJson.trim().isEmpty()) {
                return RESULT_ERROR;
            }

            String decryptedStr = decryptE2EE(encryptedJson, pin.trim());
            JSONObject payload = new JSONObject(decryptedStr);
            JSONObject data = payload.optJSONObject("data");
            if (data == null) {
                return RESULT_ERROR;
            }

            // Check & merge pending quick-add transactions straight to Google Drive in background
            if (hasPending) {
                Set<String> cloudTxIds = new HashSet<>();
                JSONArray cloudAllTxs = data.optJSONArray("transactions");
                if (cloudAllTxs != null) {
                    for (int i = 0; i < cloudAllTxs.length(); i++) {
                        JSONObject t = cloudAllTxs.optJSONObject(i);
                        if (t == null) continue;
                        String tid = t.optString("id", "");
                        String wid = t.optString("widgetTxId", "");
                        if (!tid.isEmpty()) cloudTxIds.add(tid);
                        if (!wid.isEmpty()) cloudTxIds.add(wid);
                    }
                }

                Set<String> cloudDeletedIds = new HashSet<>();
                JSONArray cloudDeletedArr = data.optJSONArray("deletedTransactions");
                if (cloudDeletedArr != null) {
                    for (int i = 0; i < cloudDeletedArr.length(); i++) {
                        JSONObject d = cloudDeletedArr.optJSONObject(i);
                        if (d == null) continue;
                        String did = d.optString("id", "");
                        if (!did.isEmpty()) cloudDeletedIds.add(did);
                    }
                }

                List<String> alreadySyncedIds = new ArrayList<>();
                List<String> invalidIds = new ArrayList<>();
                List<JSONObject> toPushTxs = new ArrayList<>();
                List<String> toPushIds = new ArrayList<>();

                for (int i = 0; i < pendingTxs.length(); i++) {
                    JSONObject raw = pendingTxs.optJSONObject(i);
                    if (raw == null) continue;
                    // Sudah diunggah ke Cloud (tahap 1 selesai); tunggu aplikasi utama menyerap & menghapusnya
                    if (raw.optBoolean("_cloudPushed", false)) continue;
                    String tid = raw.optString("id", "");
                    String wid = raw.optString("widgetTxId", tid);
                    if (tid.isEmpty()) continue;

                    if (cloudTxIds.contains(tid) || (!wid.isEmpty() && cloudTxIds.contains(wid)) || cloudDeletedIds.contains(tid)) {
                        alreadySyncedIds.add(tid);
                        continue;
                    }

                    String cleanType = raw.optString("type", "expense");
                    if (!"income".equals(cleanType) && !"expense".equals(cleanType) && !"transfer".equals(cleanType)) {
                        cleanType = "expense";
                    }
                    double amount = raw.optDouble("amount", 0d);
                    if (amount <= 0d) {
                        invalidIds.add(tid);
                        continue;
                    }

                    JSONObject cleanTx = new JSONObject();
                    cleanTx.put("id", tid);
                    cleanTx.put("widgetTxId", wid.isEmpty() ? tid : wid);
                    cleanTx.put("type", cleanType);
                    cleanTx.put("amount", amount);
                    cleanTx.put("adminFee", "transfer".equals(cleanType) ? raw.optDouble("adminFee", 0d) : 0d);
                    String rawDate = raw.optString("date", WidgetDataStore.getTodayLocalDateStr());
                    cleanTx.put("date", rawDate.length() >= 10 ? rawDate.substring(0, 10) : WidgetDataStore.getTodayLocalDateStr());
                    cleanTx.put("accountId", raw.optString("accountId", ""));
                    String toAcc = raw.optString("toAccountId", "");
                    if ("transfer".equals(cleanType) && !toAcc.isEmpty()) {
                        cleanTx.put("toAccountId", toAcc);
                    } else {
                        cleanTx.put("toAccountId", JSONObject.NULL);
                    }
                    cleanTx.put("categoryId", "transfer".equals(cleanType) ? "" : raw.optString("categoryId", ""));
                    cleanTx.put("subcategory", "transfer".equals(cleanType) ? "" : raw.optString("subcategory", ""));
                    JSONArray rawTags = raw.optJSONArray("tags");
                    cleanTx.put("tags", rawTags != null ? rawTags : new JSONArray());
                    cleanTx.put("note", formatSmartTitleCaseNote(raw.optString("note", "")));
                    long rawCreatedAt = raw.optLong("createdAt", 0L);
                    long effCreatedAt = rawCreatedAt > 0L ? rawCreatedAt : (System.currentTimeMillis() + i);
                    cleanTx.put("createdAt", effCreatedAt);
                    String rawUpdatedAt = raw.optString("updatedAt", "").trim();
                    cleanTx.put("updatedAt", !rawUpdatedAt.isEmpty() ? rawUpdatedAt : formatIsoUtc(effCreatedAt));

                    toPushTxs.add(cleanTx);
                    toPushIds.add(tid);
                    cloudTxIds.add(tid);
                    if (!wid.isEmpty()) cloudTxIds.add(wid);

                    // Majukan jadwal tagihan/reminder langsung di payload Cloud sebelum diunggah
                    if ("expense".equals(cleanType)) {
                        JSONArray cloudBills = data.optJSONArray("recurringBills");
                        if (cloudBills != null && cloudBills.length() > 0) {
                            String payingBillId = raw.optString("payingRecurringBillId", "");
                            if (payingBillId != null && !payingBillId.isEmpty() && !"null".equalsIgnoreCase(payingBillId)) {
                                String txDateClean = cleanTx.optString("date", WidgetDataStore.getTodayLocalDateStr());
                                String txAccClean = cleanTx.optString("accountId", "");
                                JSONArray updatedBills = new JSONArray();
                                for (int bIdx = 0; bIdx < cloudBills.length(); bIdx++) {
                                    JSONObject b = cloudBills.optJSONObject(bIdx);
                                    if (b == null) continue;
                                    if (payingBillId.equals(b.optString("id", ""))) {
                                        boolean removeOnce = WidgetDataStore.advanceBillObject(b, txDateClean, amount, txAccClean);
                                        if (removeOnce) continue;
                                    }
                                    updatedBills.put(b);
                                }
                                data.put("recurringBills", updatedBills);
                            }
                        }
                    }
                }

                if (!invalidIds.isEmpty()) {
                    WidgetDataStore.ackPendingTransactions(appCtx, invalidIds);
                }

                if (!alreadySyncedIds.isEmpty() && toPushTxs.isEmpty()) {
                    WidgetDataStore.markPendingTransactionsCloudPushed(appCtx, alreadySyncedIds);
                }

                if (!toPushTxs.isEmpty()) {
                    JSONArray mergedArr = new JSONArray();
                    // Prepend newest quick-add transactions at index 0
                    for (int i = toPushTxs.size() - 1; i >= 0; i--) {
                        mergedArr.put(toPushTxs.get(i));
                    }
                    if (cloudAllTxs != null) {
                        for (int i = 0; i < cloudAllTxs.length(); i++) {
                            mergedArr.put(cloudAllTxs.get(i));
                        }
                    }
                    data.put("transactions", mergedArr);

                    JSONObject metaObj = payload.optJSONObject("meta");
                    if (metaObj == null) {
                        metaObj = new JSONObject();
                        payload.put("meta", metaObj);
                    }
                    metaObj.put("exportedAt", formatIsoUtcNow());

                    String encryptedUpdated = encryptE2EE(payload.toString(), pin.trim());
                    JSONObject uploadRes = uploadEncryptedBackup(token, fileId, encryptedUpdated);
                    if (uploadRes != null && uploadRes.optInt("_httpStatus", 200) == 401) {
                        try {
                            GoogleAuthUtil.clearToken(appCtx, token);
                        } catch (Exception ignored) {}
                        try {
                            token = GoogleAuthUtil.getToken(appCtx, androidAcct, scopeStr);
                        } catch (UserRecoverableAuthException rec) {
                            return RESULT_NEED_LOGIN;
                        }
                        if (token == null || token.trim().isEmpty()) return RESULT_ERROR;
                        uploadRes = uploadEncryptedBackup(token, fileId, encryptedUpdated);
                    }

                    if (uploadRes == null || !uploadRes.has("id")) {
                        return RESULT_ERROR;
                    }

                    long newCloudModMs = parseIsoTimeMillis(uploadRes.optString("modifiedTime", ""));
                    if (newCloudModMs > 0) cloudModMs = newCloudModMs;

                    List<String> allPushed = new ArrayList<>(alreadySyncedIds);
                    allPushed.addAll(toPushIds);
                    WidgetDataStore.markPendingTransactionsCloudPushed(appCtx, allPushed);
                }
            }

            JSONObject prevSnap = WidgetDataStore.loadSnapshot(appCtx);
            JSONObject nextSnap = buildWidgetSnapshotFromCloudData(appCtx, data, prevSnap);

            // Re-apply any remaining un-acked pending transactions if still queued
            JSONArray remainingPending = WidgetDataStore.getPendingTransactions(appCtx);
            if (remainingPending != null && remainingPending.length() > 0) {
                Set<String> cloudTxIds = new HashSet<>();
                JSONArray cloudAllTxs = data.optJSONArray("transactions");
                if (cloudAllTxs != null) {
                    for (int i = 0; i < cloudAllTxs.length(); i++) {
                        JSONObject t = cloudAllTxs.optJSONObject(i);
                        if (t == null) continue;
                        String tid = t.optString("id", "");
                        String wid = t.optString("widgetTxId", "");
                        if (!tid.isEmpty()) cloudTxIds.add(tid);
                        if (!wid.isEmpty()) cloudTxIds.add(wid);
                    }
                }

                Map<String, String> accNames = new HashMap<>();
                JSONArray accs = data.optJSONArray("accounts");
                if (accs != null) {
                    for (int i = 0; i < accs.length(); i++) {
                        JSONObject a = accs.optJSONObject(i);
                        if (a != null) accNames.put(a.optString("id", ""), a.optString("name", ""));
                    }
                }
                Map<String, String> catNames = new HashMap<>();
                JSONArray cats = data.optJSONArray("categories");
                if (cats != null) {
                    for (int i = 0; i < cats.length(); i++) {
                        JSONObject c = cats.optJSONObject(i);
                        if (c != null) catNames.put(c.optString("id", ""), c.optString("name", ""));
                    }
                }

                for (int i = 0; i < remainingPending.length(); i++) {
                    JSONObject ptx = remainingPending.optJSONObject(i);
                    if (ptx == null) continue;
                    // Jangan terapkan ulang transaksi yang sudah berstatus _cloudPushed (mis. sudah dihapus di Cloud)
                    if (ptx.optBoolean("_cloudPushed", false)) continue;
                    String pid = ptx.optString("id", "");
                    String pwid = ptx.optString("widgetTxId", pid);
                    if (cloudTxIds.contains(pid) || cloudTxIds.contains(pwid)) continue;
                    String aName = accNames.getOrDefault(ptx.optString("accountId", ""), "");
                    String toName = accNames.getOrDefault(ptx.optString("toAccountId", ""), "");
                    String cName = catNames.getOrDefault(ptx.optString("categoryId", ""), "");
                    WidgetDataStore.applyTransactionToSnapshot(nextSnap, ptx, aName, toName, cName);
                }
            }

            if (cloudModMs > 0) {
                WidgetDataStore.setWidgetLastCloudModifiedAt(appCtx, cloudModMs);
            }
            WidgetDataStore.saveSnapshot(appCtx, nextSnap.toString());
            return RESULT_UPDATED;
        } catch (Exception e) {
            if (isNetworkFailure(e, appCtx)) {
                return RESULT_NO_NETWORK;
            }
            return RESULT_ERROR;
        }
    }

    private static Account resolveGoogleAccount(Context appCtx) {
        try {
            GoogleSignInAccount gsAccount = GoogleSignIn.getLastSignedInAccount(appCtx);
            if (gsAccount != null && GoogleSignIn.hasPermissions(gsAccount, SCOPE_DRIVE_APPFOLDER)) {
                if (gsAccount.getAccount() != null) return gsAccount.getAccount();
                String email = gsAccount.getEmail();
                if (email != null && !email.trim().isEmpty()) {
                    return new Account(email.trim(), "com.google");
                }
            }

            String savedEmail = WidgetDataStore.getCloudEmail(appCtx);
            if (savedEmail != null && !savedEmail.trim().isEmpty()) {
                try {
                    GoogleSignInOptions gsoWithEmail = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
                            .requestEmail()
                            .requestScopes(SCOPE_DRIVE_APPFOLDER)
                            .setAccountName(savedEmail.trim())
                            .build();
                    GoogleSignInAccount silent = Tasks.await(
                            GoogleSignIn.getClient(appCtx, gsoWithEmail).silentSignIn(),
                            8,
                            TimeUnit.SECONDS
                    );
                    if (silent != null && GoogleSignIn.hasPermissions(silent, SCOPE_DRIVE_APPFOLDER)) {
                        if (silent.getAccount() != null) return silent.getAccount();
                        if (silent.getEmail() != null && !silent.getEmail().trim().isEmpty()) {
                            return new Account(silent.getEmail().trim(), "com.google");
                        }
                    }
                } catch (Exception ignored) {
                }
            }

            try {
                GoogleSignInOptions gsoAny = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
                        .requestEmail()
                        .requestScopes(SCOPE_DRIVE_APPFOLDER)
                        .build();
                GoogleSignInAccount silentAny = Tasks.await(
                        GoogleSignIn.getClient(appCtx, gsoAny).silentSignIn(),
                        6,
                        TimeUnit.SECONDS
                );
                if (silentAny != null && GoogleSignIn.hasPermissions(silentAny, SCOPE_DRIVE_APPFOLDER)) {
                    if (silentAny.getAccount() != null) return silentAny.getAccount();
                    if (silentAny.getEmail() != null && !silentAny.getEmail().trim().isEmpty()) {
                        return new Account(silentAny.getEmail().trim(), "com.google");
                    }
                }
            } catch (Exception ignored) {
            }

            if (savedEmail != null && !savedEmail.trim().isEmpty()) {
                return new Account(savedEmail.trim(), "com.google");
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private static boolean hasLikelyNetwork(Context context) {
        try {
            ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Network active = cm.getActiveNetwork();
                if (active != null) {
                    NetworkCapabilities caps = cm.getNetworkCapabilities(active);
                    if (caps != null && (
                            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                                    || caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
                                    || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
                                    || caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)
                                    || caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET))) {
                        return true;
                    }
                }
                Network[] all = cm.getAllNetworks();
                if (all != null) {
                    for (Network nw : all) {
                        if (nw == null) continue;
                        NetworkCapabilities caps = cm.getNetworkCapabilities(nw);
                        if (caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) {
                            return true;
                        }
                    }
                }
                return false;
            } else {
                NetworkInfo info = cm.getActiveNetworkInfo();
                return info != null && info.isConnected();
            }
        } catch (Exception e) {
            return true;
        }
    }

    private static JSONObject findBackupFile(String token) throws Exception {
        String q = "name = 'katalog_keuangan_secure.backup' and 'appDataFolder' in parents and trashed = false";
        String urlStr = "https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q="
                + URLEncoder.encode(q, "UTF-8")
                + "&orderBy=modifiedTime%20desc&pageSize=5&fields=files(id,name,modifiedTime)";
        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
        conn.setRequestMethod("GET");
        conn.setUseCaches(false);
        conn.setConnectTimeout(12000);
        conn.setReadTimeout(12000);
        conn.setRequestProperty("Authorization", "Bearer " + token);
        conn.setRequestProperty("Cache-Control", "no-cache");
        int code = conn.getResponseCode();
        if (code == 401) {
            conn.disconnect();
            JSONObject unauth = new JSONObject();
            unauth.put("_httpStatus", 401);
            return unauth;
        }
        if (code < 200 || code >= 300) {
            conn.disconnect();
            return null;
        }
        String body = readStreamFully(conn.getInputStream());
        conn.disconnect();
        JSONObject json = new JSONObject(body);
        JSONArray files = json.optJSONArray("files");
        if (files != null && files.length() > 0) {
            return files.optJSONObject(0);
        }
        return null;
    }

    private static String downloadFileContent(String token, String fileId) throws Exception {
        String urlStr = "https://www.googleapis.com/drive/v3/files/" + URLEncoder.encode(fileId, "UTF-8") + "?alt=media";
        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
        conn.setRequestMethod("GET");
        conn.setUseCaches(false);
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(15000);
        conn.setRequestProperty("Authorization", "Bearer " + token);
        conn.setRequestProperty("Cache-Control", "no-cache");
        int code = conn.getResponseCode();
        if (code < 200 || code >= 300) {
            conn.disconnect();
            return null;
        }
        String body = readStreamFully(conn.getInputStream());
        conn.disconnect();
        return body;
    }

    private static String readStreamFully(InputStream in) throws Exception {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) != -1) {
            bos.write(buf, 0, n);
        }
        return new String(bos.toByteArray(), StandardCharsets.UTF_8);
    }

    private static long parseIsoTimeMillis(String iso) {
        if (iso == null || iso.trim().isEmpty()) return 0L;
        String clean = iso.trim();
        String[] patterns = {
                "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
                "yyyy-MM-dd'T'HH:mm:ss'Z'",
                "yyyy-MM-dd'T'HH:mm:ss.SSSX",
                "yyyy-MM-dd'T'HH:mm:ssX"
        };
        for (String pat : patterns) {
            try {
                SimpleDateFormat sdf = new SimpleDateFormat(pat, Locale.US);
                sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
                Date d = sdf.parse(clean);
                if (d != null) return d.getTime();
            } catch (Exception ignored) {}
        }
        return 0L;
    }

    private static JSONObject uploadEncryptedBackup(String token, String fileId, String encryptedBody) throws Exception {
        String urlStr = "https://www.googleapis.com/upload/drive/v3/files/"
                + URLEncoder.encode(fileId, "UTF-8")
                + "?uploadType=media&fields=id,name,modifiedTime";
        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
        try {
            conn.setRequestMethod("PATCH");
        } catch (ProtocolException pe) {
            conn.setRequestMethod("POST");
            conn.setRequestProperty("X-HTTP-Method-Override", "PATCH");
        }
        conn.setDoOutput(true);
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(20000);
        conn.setRequestProperty("Authorization", "Bearer " + token);
        conn.setRequestProperty("Content-Type", "application/octet-stream");

        byte[] payloadBytes = encryptedBody.getBytes(StandardCharsets.UTF_8);
        conn.setFixedLengthStreamingMode(payloadBytes.length);
        try (OutputStream os = conn.getOutputStream()) {
            os.write(payloadBytes);
            os.flush();
        }

        int code = conn.getResponseCode();
        if (code == 401) {
            conn.disconnect();
            JSONObject unauth = new JSONObject();
            unauth.put("_httpStatus", 401);
            return unauth;
        }
        if (code < 200 || code >= 300) {
            conn.disconnect();
            return null;
        }
        String respBody = readStreamFully(conn.getInputStream());
        conn.disconnect();
        return new JSONObject(respBody);
    }

    private static String formatIsoUtcNow() {
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
        return sdf.format(new Date());
    }

    private static String encryptE2EE(String plainJsonStr, String password) throws Exception {
        SecureRandom rng = new SecureRandom();
        byte[] salt = new byte[16];
        byte[] iv = new byte[12];
        rng.nextBytes(salt);
        rng.nextBytes(iv);

        byte[] keyBytes = deriveAes256Key(password, salt, 100000);
        SecretKeySpec keySpec = new SecretKeySpec(keyBytes, "AES");
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        GCMParameterSpec gcmSpec = new GCMParameterSpec(128, iv);
        cipher.init(Cipher.ENCRYPT_MODE, keySpec, gcmSpec);
        byte[] ciphertext = cipher.doFinal(plainJsonStr.getBytes(StandardCharsets.UTF_8));

        JSONObject pkg = new JSONObject();
        pkg.put("encrypted", true);
        pkg.put("cipher", "AES-GCM-256");
        pkg.put("salt", Base64.encodeToString(salt, Base64.NO_WRAP));
        pkg.put("iv", Base64.encodeToString(iv, Base64.NO_WRAP));
        pkg.put("data", Base64.encodeToString(ciphertext, Base64.NO_WRAP));
        return pkg.toString();
    }

    private static String decryptE2EE(String encryptedJsonStr, String password) throws Exception {
        JSONObject pkg = new JSONObject(encryptedJsonStr);
        if (!pkg.optBoolean("encrypted", false)) {
            throw new IllegalArgumentException("Invalid backup envelope");
        }
        byte[] salt = Base64.decode(pkg.getString("salt"), Base64.DEFAULT);
        byte[] iv = Base64.decode(pkg.getString("iv"), Base64.DEFAULT);
        byte[] ciphertext = Base64.decode(pkg.getString("data"), Base64.DEFAULT);

        byte[] keyBytes = deriveAes256Key(password, salt, 100000);
        SecretKeySpec keySpec = new SecretKeySpec(keyBytes, "AES");
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        GCMParameterSpec gcmSpec = new GCMParameterSpec(128, iv);
        cipher.init(Cipher.DECRYPT_MODE, keySpec, gcmSpec);
        byte[] plain = cipher.doFinal(ciphertext);
        return new String(plain, StandardCharsets.UTF_8);
    }

    private static byte[] deriveAes256Key(String password, byte[] salt, int iterations) throws Exception {
        try {
            SecretKeyFactory factory = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256");
            KeySpec spec = new PBEKeySpec(password.toCharArray(), salt, iterations, 256);
            return factory.generateSecret(spec).getEncoded();
        } catch (Exception e) {
            // Pure-Java fallback for older Android API 23-25
            return pbkdf2HmacSha256(password.getBytes(StandardCharsets.UTF_8), salt, iterations, 32);
        }
    }

    private static byte[] pbkdf2HmacSha256(byte[] password, byte[] salt, int iterations, int keyLen) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(password, "HmacSHA256"));
        byte[] dk = new byte[keyLen];
        byte[] u = new byte[32];
        byte[] t = new byte[32];
        byte[] saltPlusIndex = new byte[salt.length + 4];
        System.arraycopy(salt, 0, saltPlusIndex, 0, salt.length);
        int blocks = (keyLen + 31) / 32;
        int offset = 0;
        for (int block = 1; block <= blocks; block++) {
            saltPlusIndex[salt.length] = (byte) (block >>> 24);
            saltPlusIndex[salt.length + 1] = (byte) (block >>> 16);
            saltPlusIndex[salt.length + 2] = (byte) (block >>> 8);
            saltPlusIndex[salt.length + 3] = (byte) block;
            mac.reset();
            u = mac.doFinal(saltPlusIndex);
            System.arraycopy(u, 0, t, 0, 32);
            for (int iter = 2; iter <= iterations; iter++) {
                mac.reset();
                u = mac.doFinal(u);
                for (int j = 0; j < 32; j++) {
                    t[j] ^= u[j];
                }
            }
            int toCopy = Math.min(32, keyLen - offset);
            System.arraycopy(t, 0, dk, offset, toCopy);
            offset += toCopy;
        }
        return dk;
    }

    // ==================== REPORTING CYCLE & SNAPSHOT BUILDER ====================
    private static final String[] MONTH_NAMES_ID = {
            "Januari", "Februari", "Maret", "April", "Mei", "Juni",
            "Juli", "Agustus", "September", "Oktober", "November", "Desember"
    };
    private static final String[] MONTH_SHORT_ID = {
            "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
            "Jul", "Agu", "Sep", "Okt", "Nov", "Des"
    };

    private static class PeriodRange {
        String monthKey;
        String startDate;
        String endDate;
        String cycleLabel;
    }

    private static PeriodRange resolveCurrentReportingRange(JSONObject uiPrefs, String todayStr) {
        String mode = (uiPrefs != null && "eom".equals(uiPrefs.optString("customPaydayMode", "date"))) ? "eom" : "date";
        int pDate = uiPrefs != null ? uiPrefs.optInt("customPaydayDate", 1) : 1;
        if (pDate < 1 || pDate > 31) pDate = 1;
        int eomOff = uiPrefs != null ? uiPrefs.optInt("customPaydayEomOffset", 1) : 1;
        if (eomOff < 0 || eomOff > 15) eomOff = 1;
        boolean isCustom = "eom".equals(mode) || pDate > 1;

        int ty = Integer.parseInt(todayStr.substring(0, 4));
        int tm = Integer.parseInt(todayStr.substring(5, 7));

        if (!isCustom) {
            return buildRangeForMonth(ty, tm, false, mode, pDate, eomOff);
        }

        PeriodRange cur = buildRangeForMonth(ty, tm, true, mode, pDate, eomOff);
        if (todayStr.compareTo(cur.startDate) >= 0 && todayStr.compareTo(cur.endDate) <= 0) return cur;

        Calendar calNext = Calendar.getInstance();
        calNext.set(ty, tm - 1, 1);
        calNext.add(Calendar.MONTH, 1);
        PeriodRange next = buildRangeForMonth(calNext.get(Calendar.YEAR), calNext.get(Calendar.MONTH) + 1, true, mode, pDate, eomOff);
        if (todayStr.compareTo(next.startDate) >= 0 && todayStr.compareTo(next.endDate) <= 0) return next;

        Calendar calPrev = Calendar.getInstance();
        calPrev.set(ty, tm - 1, 1);
        calPrev.add(Calendar.MONTH, -1);
        PeriodRange prev = buildRangeForMonth(calPrev.get(Calendar.YEAR), calPrev.get(Calendar.MONTH) + 1, true, mode, pDate, eomOff);
        if (todayStr.compareTo(prev.startDate) >= 0 && todayStr.compareTo(prev.endDate) <= 0) return prev;

        return cur;
    }

    private static PeriodRange buildRangeForMonth(int y, int m, boolean isCustom, String mode, int pDate, int eomOff) {
        PeriodRange r = new PeriodRange();
        r.monthKey = String.format(Locale.US, "%04d-%02d", y, m);
        String title = MONTH_NAMES_ID[Math.max(0, Math.min(11, m - 1))] + " " + y;

        Calendar curCal = Calendar.getInstance();
        curCal.set(y, m - 1, 1);
        int lastDayCur = curCal.getActualMaximum(Calendar.DAY_OF_MONTH);

        if (!isCustom) {
            r.startDate = r.monthKey + "-01";
            r.endDate = r.monthKey + "-" + String.format(Locale.US, "%02d", lastDayCur);
            String shortRange = "1–" + lastDayCur + " " + MONTH_SHORT_ID[m - 1] + " " + y;
            r.cycleLabel = title + " (" + shortRange + ")";
            return r;
        }

        Calendar prevCal = (Calendar) curCal.clone();
        prevCal.add(Calendar.MONTH, -1);
        int prevY = prevCal.get(Calendar.YEAR);
        int prevM = prevCal.get(Calendar.MONTH) + 1;
        int lastDayPrev = prevCal.getActualMaximum(Calendar.DAY_OF_MONTH);

        int startDay;
        int endDay;
        if ("eom".equals(mode)) {
            startDay = Math.max(1, lastDayPrev - eomOff);
            int nextStartDay = Math.max(1, lastDayCur - eomOff);
            endDay = Math.max(1, nextStartDay - 1);
        } else {
            startDay = Math.min(pDate, lastDayPrev);
            endDay = Math.max(1, Math.min(pDate, lastDayCur) - 1);
        }

        r.startDate = String.format(Locale.US, "%04d-%02d-%02d", prevY, prevM, startDay);
        r.endDate = String.format(Locale.US, "%04d-%02d-%02d", y, m, endDay);
        String prevYearSuffix = (prevY != y) ? (" " + prevY) : "";
        String shortRange = startDay + " " + MONTH_SHORT_ID[prevM - 1] + prevYearSuffix + " – " + endDay + " " + MONTH_SHORT_ID[m - 1] + " " + y;
        r.cycleLabel = title + " (" + shortRange + ")";
        return r;
    }

    private static JSONObject buildWidgetSnapshotFromCloudData(Context ctx, JSONObject data, JSONObject prevSnap) throws Exception {
        String todayStr = WidgetDataStore.getTodayLocalDateStr();
        JSONObject uiPrefs = data.optJSONObject("uiPrefs");
        PeriodRange range = resolveCurrentReportingRange(uiPrefs, todayStr);

        JSONArray accArr = data.optJSONArray("accounts");
        JSONArray catArr = data.optJSONArray("categories");
        JSONArray txArr = data.optJSONArray("transactions");
        JSONArray tplArr = data.optJSONArray("txTemplates");

        Map<String, JSONObject> accountMap = new HashMap<>();
        Map<String, Double> accountBalances = new HashMap<>();
        if (accArr != null) {
            for (int i = 0; i < accArr.length(); i++) {
                JSONObject a = accArr.optJSONObject(i);
                if (a == null) continue;
                String id = a.optString("id", "");
                if (id.isEmpty()) continue;
                accountMap.put(id, a);
                accountBalances.put(id, a.optDouble("initialBalance", 0d));
            }
        }

        Map<String, JSONObject> catMap = new HashMap<>();
        if (catArr != null) {
            for (int i = 0; i < catArr.length(); i++) {
                JSONObject c = catArr.optJSONObject(i);
                if (c != null && !c.optString("id", "").isEmpty()) {
                    catMap.put(c.optString("id"), c);
                }
            }
        }

        double income = 0d;
        double expense = 0d;
        double todaySpend = 0d;
        Map<String, Double> catSpendMap = new HashMap<>();
        List<JSONObject> monthTxs = new ArrayList<>();

        // Parse global exclusions so background widget sync matches app balances & metrics
        JSONObject exclCfg = data.optJSONObject("exclusionConfig");
        JSONObject globalExcl = exclCfg != null ? exclCfg.optJSONObject("global") : null;
        boolean globalExclActive = globalExcl != null && globalExcl.optBoolean("enabled", true);
        Set<String> exclTxIds = new HashSet<>();
        Set<String> exclCatIds = new HashSet<>();
        Set<String> exclSubKeys = new HashSet<>();
        if (globalExclActive) {
            JSONArray tArr = globalExcl.optJSONArray("txIds");
            if (tArr != null) for (int k = 0; k < tArr.length(); k++) exclTxIds.add(tArr.optString(k, "").trim());
            JSONArray cArr = globalExcl.optJSONArray("categoryIds");
            if (cArr != null) for (int k = 0; k < cArr.length(); k++) exclCatIds.add(cArr.optString(k, "").trim());
            JSONArray sArr = globalExcl.optJSONArray("subcategoryKeys");
            if (sArr != null) for (int k = 0; k < sArr.length(); k++) exclSubKeys.add(sArr.optString(k, "").trim().toLowerCase(Locale.US));
            globalExclActive = !exclTxIds.isEmpty() || !exclCatIds.isEmpty() || !exclSubKeys.isEmpty();
        }

        if (txArr != null) {
            for (int i = 0; i < txArr.length(); i++) {
                JSONObject tx = txArr.optJSONObject(i);
                if (tx == null) continue;
                String type = tx.optString("type", "expense");
                double amt = tx.optDouble("amount", 0d);
                double fee = tx.optDouble("adminFee", 0d);
                JSONArray rawSplits = tx.optJSONArray("splits");
                boolean isSplitTx = rawSplits != null && rawSplits.length() >= 2;
                List<JSONObject> activeSplits = null;

                if (globalExclActive) {
                    String txIdVal = tx.optString("id", "").trim();
                    if (!txIdVal.isEmpty() && exclTxIds.contains(txIdVal)) continue;
                    if (isSplitTx) {
                        activeSplits = new ArrayList<>();
                        double keptSum = 0d;
                        for (int s = 0; s < rawSplits.length(); s++) {
                            JSONObject sp = rawSplits.optJSONObject(s);
                            if (sp == null) continue;
                            String sCatVal = sp.optString("categoryId", "").trim();
                            String sSubVal = sp.optString("subcategory", "").trim().toLowerCase(Locale.US);
                            String sSubKey = (!sCatVal.isEmpty() && !sSubVal.isEmpty()) ? (sCatVal + "::" + sSubVal).toLowerCase(Locale.US) : "";
                            boolean spExcluded = (!sCatVal.isEmpty() && exclCatIds.contains(sCatVal))
                                    || (!sSubKey.isEmpty() && exclSubKeys.contains(sSubKey));
                            if (spExcluded) continue;
                            activeSplits.add(sp);
                            keptSum += sp.optDouble("amount", 0d);
                        }
                        if (activeSplits.isEmpty()) continue;
                        if (activeSplits.size() < rawSplits.length()) {
                            amt = keptSum;
                        }
                    } else {
                        String txCatVal = tx.optString("categoryId", "").trim();
                        String txSubVal = tx.optString("subcategory", "").trim().toLowerCase(Locale.US);
                        String txSubKey = (!txCatVal.isEmpty() && !txSubVal.isEmpty()) ? (txCatVal + "::" + txSubVal).toLowerCase(Locale.US) : "";
                        if ((!txCatVal.isEmpty() && exclCatIds.contains(txCatVal)) || (!txSubKey.isEmpty() && exclSubKeys.contains(txSubKey))) {
                            continue;
                        }
                    }
                }
                String rawDate = tx.optString("date", "");
                String dStr = rawDate.length() >= 10 ? rawDate.substring(0, 10) : rawDate;
                String accId = tx.optString("accountId", "");
                String toAccId = tx.optString("toAccountId", "");

                if ("income".equals(type) && accountBalances.containsKey(accId)) {
                    accountBalances.put(accId, accountBalances.get(accId) + amt);
                } else if ("expense".equals(type) && accountBalances.containsKey(accId)) {
                    accountBalances.put(accId, accountBalances.get(accId) - amt);
                } else if ("transfer".equals(type)) {
                    if (accountBalances.containsKey(accId)) {
                        accountBalances.put(accId, accountBalances.get(accId) - (amt + fee));
                    }
                    if (!toAccId.isEmpty() && accountBalances.containsKey(toAccId)) {
                        accountBalances.put(toAccId, accountBalances.get(toAccId) + amt);
                    }
                }

                boolean inPeriod = dStr.compareTo(range.startDate) >= 0 && dStr.compareTo(range.endDate) <= 0;
                if (inPeriod) {
                    if ("income".equals(type)) income += amt;
                    else if ("expense".equals(type)) expense += amt;
                    else if ("transfer".equals(type) && fee > 0d) expense += fee;

                    if (todayStr.equals(dStr)) {
                        if ("expense".equals(type)) todaySpend += amt;
                        else if ("transfer".equals(type) && fee > 0d) todaySpend += fee;
                    }

                    if ("expense".equals(type)) {
                        if (activeSplits != null) {
                            for (JSONObject sp : activeSplits) {
                                String sCatId = sp.optString("categoryId", tx.optString("categoryId", ""));
                                double sAmt = sp.optDouble("amount", 0d);
                                if (!sCatId.isEmpty()) {
                                    catSpendMap.put(sCatId, catSpendMap.getOrDefault(sCatId, 0d) + sAmt);
                                }
                            }
                        } else if (rawSplits != null && rawSplits.length() > 0) {
                            for (int s = 0; s < rawSplits.length(); s++) {
                                JSONObject sp = rawSplits.optJSONObject(s);
                                if (sp == null) continue;
                                String sCatId = sp.optString("categoryId", tx.optString("categoryId", ""));
                                double sAmt = sp.optDouble("amount", 0d);
                                if (!sCatId.isEmpty()) {
                                    catSpendMap.put(sCatId, catSpendMap.getOrDefault(sCatId, 0d) + sAmt);
                                }
                            }
                        } else {
                            String catId = tx.optString("categoryId", "");
                            if (!catId.isEmpty()) {
                                catSpendMap.put(catId, catSpendMap.getOrDefault(catId, 0d) + amt);
                            }
                        }
                    }

                    JSONObject acc = accountMap.get(accId);
                    JSONObject toAcc = !toAccId.isEmpty() ? accountMap.get(toAccId) : null;
                    String catId = tx.optString("categoryId", "");
                    JSONObject cat = catMap.get(catId);

                    JSONObject mtx = new JSONObject();
                    mtx.put("id", tx.optString("id", ""));
                    mtx.put("createdAt", tx.optLong("createdAt", 0L));
                    mtx.put("date", dStr);
                    mtx.put("type", type);
                    mtx.put("amount", amt);
                    mtx.put("adminFee", fee);
                    mtx.put("accountId", accId);
                    mtx.put("accountName", acc != null ? acc.optString("name", "") : "");
                    mtx.put("toAccountId", toAccId);
                    mtx.put("toAccountName", toAcc != null ? toAcc.optString("name", "") : "");
                    mtx.put("categoryId", catId);
                    mtx.put("categoryName", cat != null ? cat.optString("name", "Kategori") : ("transfer".equals(type) ? "Transfer" : "Kategori"));
                    mtx.put("subcategory", tx.optString("subcategory", ""));
                    mtx.put("note", tx.optString("note", ""));
                    monthTxs.add(mtx);
                }
            }
        }

        Collections.sort(monthTxs, (a, b) -> {
            String da = a.optString("date", "");
            String db = b.optString("date", "");
            if (!da.equals(db)) return db.compareTo(da);
            long ca = a.optLong("createdAt", 0L);
            long cb = b.optLong("createdAt", 0L);
            if (ca != cb) return Long.compare(cb, ca);
            return b.optString("id", "").compareTo(a.optString("id", ""));
        });

        double cashBalance = 0d;
        for (Double v : accountBalances.values()) {
            cashBalance += v;
        }
        double net = income - expense;

        long elapsedDays = 1;
        try {
            SimpleDateFormat df = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            Date sDt = df.parse(range.startDate);
            Date eDt = df.parse(range.endDate);
            Date nDt = df.parse(todayStr);
            if (sDt != null && eDt != null && nDt != null) {
                Date refEnd = nDt.before(eDt) ? nDt : eDt;
                elapsedDays = Math.max(1L, ((refEnd.getTime() - sDt.getTime()) / 86400000L) + 1L);
            }
        } catch (Exception ignored) {}

        double dailyAvg = expense > 0d ? Math.round(expense / (double) elapsedDays) : 0d;
        double ratioPct = income > 0d ? Math.min(999d, Math.round((expense / income) * 100d)) : (expense > 0d ? 100d : 0d);

        JSONObject metrics = new JSONObject();
        metrics.put("cycleLabel", range.cycleLabel);
        metrics.put("income", income);
        metrics.put("expense", expense);
        metrics.put("net", net);
        metrics.put("cashBalance", cashBalance);
        metrics.put("todaySpend", todaySpend);
        metrics.put("dailyAvg", dailyAvg);
        metrics.put("expenseRatioPct", ratioPct);
        metrics.put("txCount", monthTxs.size());

        List<JSONObject> topCatList = new ArrayList<>();
        for (Map.Entry<String, Double> en : catSpendMap.entrySet()) {
            JSONObject cat = catMap.get(en.getKey());
            JSONObject item = new JSONObject();
            item.put("categoryId", en.getKey());
            item.put("name", cat != null ? cat.optString("name", "Lainnya") : "Lainnya");
            item.put("amount", en.getValue());
            item.put("pct", expense > 0d ? Math.round((en.getValue() / expense) * 100d) : 0L);
            topCatList.add(item);
        }
        Collections.sort(topCatList, (a, b) -> Double.compare(b.optDouble("amount", 0d), a.optDouble("amount", 0d)));
        JSONArray topCatsArr = new JSONArray();
        for (int i = 0; i < Math.min(6, topCatList.size()); i++) {
            topCatsArr.put(topCatList.get(i));
        }

        JSONArray activeAccounts = new JSONArray();
        if (accArr != null) {
            for (int i = 0; i < accArr.length(); i++) {
                JSONObject a = accArr.optJSONObject(i);
                if (a == null || a.optBoolean("isArchived", false)) continue;
                JSONObject out = new JSONObject();
                String id = a.optString("id", "");
                out.put("id", id);
                out.put("name", a.optString("name", ""));
                out.put("type", a.optString("type", "Tunai"));
                out.put("balance", accountBalances.getOrDefault(id, 0d));
                out.put("isArchived", false);
                activeAccounts.put(out);
            }
        }

        List<JSONObject> sortedCats = new ArrayList<>();
        if (catArr != null) {
            for (int i = 0; i < catArr.length(); i++) {
                JSONObject c = catArr.optJSONObject(i);
                if (c != null) sortedCats.add(c);
            }
            Collections.sort(sortedCats, (a, b) -> a.optString("name", "").compareToIgnoreCase(b.optString("name", "")));
        }
        JSONArray widgetCats = new JSONArray();
        for (JSONObject c : sortedCats) {
            JSONObject out = new JSONObject();
            out.put("id", c.optString("id", ""));
            out.put("name", c.optString("name", ""));
            out.put("type", c.optString("type", "expense"));
            out.put("subcategories", c.optJSONArray("subcategories") != null ? c.optJSONArray("subcategories") : new JSONArray());
            widgetCats.put(out);
        }

        JSONArray widgetTpls = new JSONArray();
        if (tplArr != null) {
            for (int i = 0; i < Math.min(10, tplArr.length()); i++) {
                JSONObject t = tplArr.optJSONObject(i);
                if (t == null) continue;
                JSONObject out = new JSONObject();
                out.put("id", t.optString("id", ""));
                out.put("name", t.optString("name", ""));
                out.put("type", t.optString("type", "expense"));
                out.put("amount", t.optDouble("amount", 0d));
                out.put("adminFee", t.optDouble("adminFee", 0d));
                out.put("accountId", t.optString("accountId", ""));
                out.put("toAccountId", t.optString("toAccountId", ""));
                out.put("categoryId", t.optString("categoryId", ""));
                out.put("subcategory", t.optString("subcategory", ""));
                out.put("note", t.optString("note", ""));
                out.put("tags", t.optJSONArray("tags") != null ? t.optJSONArray("tags") : new JSONArray());
                widgetTpls.put(out);
            }
        }

        JSONArray cappedTxs = new JSONArray();
        for (int i = 0; i < Math.min(40, monthTxs.size()); i++) {
            cappedTxs.put(monthTxs.get(i));
        }

        boolean cloudDark = (uiPrefs != null && uiPrefs.has("darkMode"))
                ? uiPrefs.optBoolean("darkMode", false)
                : (prevSnap != null && prevSnap.optBoolean("darkMode", false));
        boolean cloudPrivacy = (uiPrefs != null && uiPrefs.has("globalPrivacyMasked"))
                ? uiPrefs.optBoolean("globalPrivacyMasked", false)
                : (data.optBoolean("isNetWorthHidden", false) || (prevSnap != null && prevSnap.optBoolean("privacyMasked", false)));

        JSONArray widgetBudgets = new JSONArray();
        JSONObject allBudgets = data.optJSONObject("budgets");
        JSONObject monthBudgets = (allBudgets != null && range.monthKey != null) ? allBudgets.optJSONObject(range.monthKey) : null;
        if (monthBudgets != null) {
            java.util.Iterator<String> keys = monthBudgets.keys();
            while (keys.hasNext()) {
                String bCatId = keys.next();
                double lim = monthBudgets.optDouble(bCatId, 0d);
                if (lim <= 0d) continue;
                JSONObject bCat = catMap.get(bCatId);
                JSONObject bOut = new JSONObject();
                bOut.put("month", range.monthKey);
                bOut.put("categoryId", bCatId);
                bOut.put("categoryName", bCat != null ? bCat.optString("name", "Kategori") : "Kategori");
                bOut.put("limit", lim);
                bOut.put("spent", catSpendMap.getOrDefault(bCatId, 0d));
                widgetBudgets.put(bOut);
            }
        } else if (prevSnap != null && prevSnap.optJSONArray("budgets") != null) {
            widgetBudgets = prevSnap.optJSONArray("budgets");
        }

        JSONArray widgetBills = new JSONArray();
        JSONArray billsArr = data.optJSONArray("recurringBills");
        if (billsArr != null) {
            for (int i = 0; i < billsArr.length(); i++) {
                JSONObject b = billsArr.optJSONObject(i);
                if (b == null) continue;
                JSONObject out = new JSONObject();
                String computedDue = WidgetDataStore.resolveBillDueDate(b, todayStr);
                out.put("id", b.optString("id", ""));
                out.put("name", b.optString("name", ""));
                out.put("amount", b.optDouble("amount", 0d));
                out.put("categoryId", b.optString("categoryId", ""));
                out.put("subcategory", b.optString("subcategory", ""));
                out.put("accountId", b.optString("accountId", ""));
                out.put("dueDate", computedDue);
                out.put("customDueDate", b.optString("customDueDate", ""));
                out.put("cycleType", b.optString("cycleType", "monthly"));
                out.put("cycleInterval", Math.max(1, b.optInt("cycleInterval", 1)));
                out.put("dueDay", Math.min(31, Math.max(1, b.optInt("dueDay", 1))));
                out.put("dueMonth", Math.min(12, Math.max(1, b.optInt("dueMonth", 1))));
                out.put("validityDays", Math.max(1, b.optInt("validityDays", 28)));
                out.put("lastPaidDate", b.optString("lastPaidDate", ""));
                widgetBills.put(out);
            }
        } else if (prevSnap != null && prevSnap.optJSONArray("recurringBills") != null) {
            widgetBills = prevSnap.optJSONArray("recurringBills");
        }

        JSONArray widgetCustomParams = new JSONArray();
        JSONArray cpArr = data.optJSONArray("customParameters");
        if (cpArr != null) {
            for (int i = 0; i < cpArr.length(); i++) {
                JSONObject cp = cpArr.optJSONObject(i);
                if (cp == null) continue;
                JSONObject out = new JSONObject();
                out.put("id", cp.optString("id", ""));
                out.put("categoryId", cp.optString("categoryId", ""));
                out.put("subcategory", cp.optString("subcategory", ""));
                JSONArray paramsRaw = cp.optJSONArray("parameters");
                JSONArray paramsOut = new JSONArray();
                if (paramsRaw != null) {
                    for (int j = 0; j < paramsRaw.length(); j++) {
                        Object pItem = paramsRaw.opt(j);
                        JSONObject pObj = new JSONObject();
                        if (pItem instanceof String) {
                            pObj.put("name", (String) pItem);
                            pObj.put("unit", "");
                        } else if (pItem instanceof JSONObject) {
                            pObj.put("name", ((JSONObject) pItem).optString("name", ""));
                            pObj.put("unit", ((JSONObject) pItem).optString("unit", ""));
                        } else {
                            continue;
                        }
                        paramsOut.put(pObj);
                    }
                }
                out.put("parameters", paramsOut);
                widgetCustomParams.put(out);
            }
        } else if (prevSnap != null && prevSnap.optJSONArray("customParameters") != null) {
            widgetCustomParams = prevSnap.optJSONArray("customParameters");
        }

        JSONObject root = new JSONObject();
        root.put("metrics", metrics);
        root.put("accounts", activeAccounts);
        root.put("categories", widgetCats);
        root.put("transactions", cappedTxs);
        root.put("quickTemplates", widgetTpls);
        root.put("topExpenseCategories", topCatsArr);
        root.put("recurringBills", widgetBills);
        root.put("customParameters", widgetCustomParams);
        root.put("budgets", widgetBudgets);
        if (prevSnap != null && prevSnap.optJSONObject("appMeta") != null) {
            root.put("appMeta", prevSnap.optJSONObject("appMeta"));
        }
        root.put("txPreferences", data.optJSONObject("txPreferences") != null ? data.optJSONObject("txPreferences") : new JSONObject());
        root.put("darkMode", cloudDark);
        root.put("privacyMasked", cloudPrivacy);
        root.put("updatedAt", System.currentTimeMillis());
        return root;
    }

    private static final Set<String> SMART_LOWERCASE_WORDS = new HashSet<>(java.util.Arrays.asList(
            "di", "ke", "dari", "dan", "atau", "yang", "untuk", "pada", "dengan", "tentang",
            "oleh", "sampai", "hingga", "karena", "sebagai", "dalam", "atas", "terhadap",
            "bagi", "per", "pun", "si", "sang",
            "a", "an", "the", "and", "but", "or", "for", "nor", "on", "at", "to", "from",
            "by", "with", "in", "of", "as", "into", "onto", "off", "via"
    ));
    private static final java.util.regex.Pattern SMART_WORD_PATTERN =
            java.util.regex.Pattern.compile("^([^a-zA-Z0-9]*)([a-zA-Z0-9'-]+)([^a-zA-Z0-9]*)$");
    private static final java.util.regex.Pattern SMART_ACRONYM_PATTERN =
            java.util.regex.Pattern.compile("^[A-Z0-9]{2,5}$");

    private static String formatSmartTitleCaseNote(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        String[] lines = raw.split("\n", -1);
        StringBuilder out = new StringBuilder();
        for (int li = 0; li < lines.length; li++) {
            if (li > 0) out.append('\n');
            String line = lines[li];
            if (line.trim().startsWith("• ")) {
                out.append(line);
                continue;
            }
            String[] tokens = line.split("(?<=\\s)|(?=\\s)");
            boolean isFirstWordInLine = true;
            for (String token : tokens) {
                if (token.isEmpty() || token.trim().isEmpty()) {
                    out.append(token);
                    continue;
                }
                java.util.regex.Matcher m = SMART_WORD_PATTERN.matcher(token);
                if (!m.matches()) {
                    out.append(token);
                    continue;
                }
                String lead = m.group(1);
                String word = m.group(2);
                String trail = m.group(3);
                if (SMART_ACRONYM_PATTERN.matcher(word).matches()) {
                    isFirstWordInLine = false;
                    out.append(lead).append(word).append(trail);
                    continue;
                }
                String lower = word.toLowerCase(Locale.US);
                String formatted;
                if (isFirstWordInLine) {
                    formatted = Character.toUpperCase(lower.charAt(0)) + lower.substring(1);
                    isFirstWordInLine = false;
                } else if (SMART_LOWERCASE_WORDS.contains(lower)) {
                    formatted = lower;
                } else {
                    formatted = Character.toUpperCase(lower.charAt(0)) + lower.substring(1);
                }
                out.append(lead).append(formatted).append(trail);
            }
        }
        return out.toString();
    }

    private static String formatIsoUtc(long epochMs) {
        SimpleDateFormat iso = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        iso.setTimeZone(TimeZone.getTimeZone("UTC"));
        return iso.format(new Date(epochMs));
    }
}

