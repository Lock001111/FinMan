package com.fintrack.finance;

import android.accounts.Account;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.GoogleAuthUtil;
import com.google.android.gms.auth.UserRecoverableAuthException;
import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInClient;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;
import com.google.android.gms.tasks.Task;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "FinTrackGoogleAuth")
public class FinTrackGoogleAuthPlugin extends Plugin {
    private static final String DRIVE_APPDATA_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
    private static final Scope SCOPE_DRIVE_APPFOLDER = new Scope(DRIVE_APPDATA_SCOPE);
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private GoogleSignInAccount pendingRecoveryAccount = null;

    private GoogleSignInClient buildSignInClient() {
        GoogleSignInOptions gso = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
                .requestEmail()
                .requestScopes(SCOPE_DRIVE_APPFOLDER)
                .build();
        return GoogleSignIn.getClient(getActivity(), gso);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        Context ctx = getContext();
        GoogleSignInAccount account = GoogleSignIn.getLastSignedInAccount(ctx);
        boolean hasEmail = account != null && account.getEmail() != null && !account.getEmail().trim().isEmpty();
        boolean signedIn = account != null && (account.getAccount() != null || hasEmail);
        boolean hasDriveScope = signedIn && GoogleSignIn.hasPermissions(account, SCOPE_DRIVE_APPFOLDER);
        JSObject ret = new JSObject();
        ret.put("signedIn", signedIn);
        ret.put("hasDriveScope", hasDriveScope);
        ret.put("email", signedIn && account.getEmail() != null ? account.getEmail() : "");
        call.resolve(ret);
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        boolean forceSelect = Boolean.TRUE.equals(call.getBoolean("forceSelectAccount", false));
        GoogleSignInClient client = buildSignInClient();
        if (forceSelect) {
            client.signOut().addOnCompleteListener(task -> {
                Intent signInIntent = client.getSignInIntent();
                startActivityForResult(call, signInIntent, "handleSignInResult");
            });
        } else {
            Intent signInIntent = client.getSignInIntent();
            startActivityForResult(call, signInIntent, "handleSignInResult");
        }
    }

    @PluginMethod
    public void getAccessToken(PluginCall call) {
        boolean interactive = Boolean.TRUE.equals(call.getBoolean("interactive", false));
        boolean forceRefresh = Boolean.TRUE.equals(call.getBoolean("forceRefresh", false));
        String oldToken = call.getString("oldToken", "");

        Context ctx = getContext();
        GoogleSignInAccount existing = GoogleSignIn.getLastSignedInAccount(ctx);
        boolean existingValid = existing != null && (existing.getAccount() != null || (existing.getEmail() != null && !existing.getEmail().trim().isEmpty()));
        if (existingValid && GoogleSignIn.hasPermissions(existing, SCOPE_DRIVE_APPFOLDER)) {
            fetchDriveAccessTokenAsync(call, existing, interactive, forceRefresh, oldToken);
            return;
        }

        GoogleSignInClient client = buildSignInClient();
        client.silentSignIn().addOnCompleteListener(task -> {
            if (task.isSuccessful()) {
                GoogleSignInAccount acct = task.getResult();
                boolean acctValid = acct != null && (acct.getAccount() != null || (acct.getEmail() != null && !acct.getEmail().trim().isEmpty()));
                if (acctValid && GoogleSignIn.hasPermissions(acct, SCOPE_DRIVE_APPFOLDER)) {
                    fetchDriveAccessTokenAsync(call, acct, interactive, forceRefresh, oldToken);
                    return;
                }
            }
            if (interactive) {
                startActivityForResult(call, client.getSignInIntent(), "handleSignInResult");
            } else {
                JSObject ret = new JSObject();
                ret.put("signedIn", false);
                ret.put("accessToken", JSObject.NULL);
                ret.put("needsConsent", true);
                call.resolve(ret);
            }
        });
    }

    @PluginMethod
    public void signOut(PluginCall call) {
        String oldToken = call.getString("oldToken", "");
        GoogleSignInClient client = buildSignInClient();
        executor.execute(() -> {
            if (oldToken != null && !oldToken.trim().isEmpty()) {
                try {
                    GoogleAuthUtil.clearToken(getContext(), oldToken);
                } catch (Exception ignored) {
                }
            }
            if (getActivity() != null) {
                getActivity().runOnUiThread(() -> client.signOut().addOnCompleteListener(task -> {
                    JSObject ret = new JSObject();
                    ret.put("success", true);
                    call.resolve(ret);
                }));
            } else {
                JSObject ret = new JSObject();
                ret.put("success", true);
                call.resolve(ret);
            }
        });
    }

    @ActivityCallback
    private void handleSignInResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() == Activity.RESULT_CANCELED && result.getData() == null) {
            call.reject("Login Google dibatalkan.", "cancelled");
            return;
        }
        Task<GoogleSignInAccount> task = GoogleSignIn.getSignedInAccountFromIntent(result.getData());
        try {
            GoogleSignInAccount account = task.getResult(ApiException.class);
            boolean hasAcct = account != null && (account.getAccount() != null || (account.getEmail() != null && !account.getEmail().trim().isEmpty()));
            if (!hasAcct) {
                call.reject("Akun Google tidak ditemukan setelah proses login.", "no_account");
                return;
            }
            fetchDriveAccessTokenAsync(call, account, true, false, "");
        } catch (ApiException e) {
            int code = e.getStatusCode();
            if (code == 12501) {
                call.reject("Login Google dibatalkan pengguna.", "cancelled");
            } else if (code == 10) {
                call.reject("Konfigurasi OAuth Android Google Cloud belum cocok (Error 10 / SHA-1 & Package Name com.fintrack.finance).", "developer_error");
            } else {
                call.reject("Gagal login Google Native (kode " + code + "). Pastikan Google Play Services aktif & Client ID Android terdaftar.", "api_error_" + code);
            }
        }
    }

    @ActivityCallback
    private void handleRecoverAuthResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() == Activity.RESULT_OK && pendingRecoveryAccount != null) {
            GoogleSignInAccount acct = pendingRecoveryAccount;
            pendingRecoveryAccount = null;
            fetchDriveAccessTokenAsync(call, acct, false, false, "");
        } else {
            pendingRecoveryAccount = null;
            call.reject("Izin akses Google Drive dibatalkan.", "consent_denied");
        }
    }

    private void fetchDriveAccessTokenAsync(
            PluginCall call,
            GoogleSignInAccount gsAccount,
            boolean interactive,
            boolean forceRefresh,
            String oldToken
    ) {
        executor.execute(() -> {
            try {
                Context ctx = getContext();
                Account androidAcct = gsAccount.getAccount();
                if (androidAcct == null && gsAccount.getEmail() != null && !gsAccount.getEmail().trim().isEmpty()) {
                    androidAcct = new Account(gsAccount.getEmail().trim(), "com.google");
                }
                if (androidAcct == null) {
                    call.reject("Akun sistem Google tidak tersedia.", "no_account");
                    return;
                }
                if (forceRefresh && oldToken != null && !oldToken.trim().isEmpty()) {
                    try {
                        GoogleAuthUtil.clearToken(ctx, oldToken);
                    } catch (Exception ignored) {
                    }
                }
                String scopeStr = "oauth2:" + DRIVE_APPDATA_SCOPE;
                String token = GoogleAuthUtil.getToken(ctx, androidAcct, scopeStr);
                JSObject ret = new JSObject();
                ret.put("signedIn", true);
                ret.put("accessToken", token);
                ret.put("email", gsAccount.getEmail() != null ? gsAccount.getEmail() : "");
                ret.put("expiresInSec", 3300);
                ret.put("needsConsent", false);
                call.resolve(ret);
            } catch (UserRecoverableAuthException recoverable) {
                if (interactive && getActivity() != null) {
                    pendingRecoveryAccount = gsAccount;
                    Intent recoverIntent = recoverable.getIntent();
                    getActivity().runOnUiThread(() ->
                            startActivityForResult(call, recoverIntent, "handleRecoverAuthResult"));
                } else {
                    JSObject ret = new JSObject();
                    ret.put("signedIn", true);
                    ret.put("accessToken", JSObject.NULL);
                    ret.put("email", gsAccount.getEmail() != null ? gsAccount.getEmail() : "");
                    ret.put("needsConsent", true);
                    call.resolve(ret);
                }
            } catch (Exception ex) {
                call.reject("Gagal mengambil token Google Drive: " + ex.getMessage(), "token_error");
            }
        });
    }
}
