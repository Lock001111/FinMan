package com.fintrack.finance;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Color;
import android.os.Bundle;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

public class QuickAddTransactionActivity extends AppCompatActivity {

    private WebView webView;
    private JSONObject snapshot;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_quick_add_webview);

        if (getWindow() != null) {
            getWindow().setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT);
            getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
            getWindow().setBackgroundDrawableResource(android.R.color.transparent);
        }

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                closeHeadless();
            }
        });

        snapshot = WidgetDataStore.loadSnapshot(this);

        webView = findViewById(R.id.quick_add_webview);
        webView.setBackgroundColor(Color.TRANSPARENT);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);

        webView.addJavascriptInterface(new QuickAddBridge(), "AndroidQuickAdd");
        webView.setWebViewClient(new WebViewClient());
        webView.loadUrl("file:///android_asset/public/quick-add.html");
    }

    private final class QuickAddBridge {
        @JavascriptInterface
        public String getSnapshot() {
            JSONObject snap = snapshot != null ? snapshot : WidgetDataStore.loadSnapshot(QuickAddTransactionActivity.this);
            return snap.toString();
        }

        @JavascriptInterface
        public void saveTransaction(String txJson) {
            runOnUiThread(() -> {
                try {
                    JSONObject txObj = new JSONObject(txJson);
                    JSONObject snap = snapshot != null ? snapshot : WidgetDataStore.loadSnapshot(QuickAddTransactionActivity.this);

                    Map<String, String> accMap = new HashMap<>();
                    JSONArray accs = snap.optJSONArray("accounts");
                    if (accs != null) {
                        for (int i = 0; i < accs.length(); i++) {
                            JSONObject a = accs.optJSONObject(i);
                            if (a != null) accMap.put(a.optString("id", ""), a.optString("name", ""));
                        }
                    }

                    Map<String, String> catMap = new HashMap<>();
                    JSONArray cats = snap.optJSONArray("categories");
                    if (cats != null) {
                        for (int i = 0; i < cats.length(); i++) {
                            JSONObject c = cats.optJSONObject(i);
                            if (c != null) catMap.put(c.optString("id", ""), c.optString("name", ""));
                        }
                    }

                    String accId = txObj.optString("accountId", "");
                    String toAccId = txObj.optString("toAccountId", "");
                    String catId = txObj.optString("categoryId", "");
                    String accName = txObj.optString("accountName", accMap.getOrDefault(accId, ""));
                    String toAccName = txObj.optString("toAccountName", accMap.getOrDefault(toAccId, ""));
                    String catName = txObj.optString("categoryName", catMap.getOrDefault(catId, ""));

                    // Clean helper-only fields before queuing into FinTrack transaction array
                    txObj.remove("accountName");
                    txObj.remove("toAccountName");
                    txObj.remove("categoryName");

                    WidgetDataStore.enqueuePendingTransaction(
                            QuickAddTransactionActivity.this,
                            txObj,
                            accName,
                            toAccName,
                            catName
                    );
                    NativeNotificationHelper.checkAndNotifyBudgetThreshold(
                            QuickAddTransactionActivity.this,
                            WidgetDataStore.loadSnapshot(QuickAddTransactionActivity.this),
                            txObj,
                            catName
                    );
                    CloudSyncWorker.triggerImmediateSync(getApplicationContext(), true);
                    Toast.makeText(getApplicationContext(), "Transaksi dicatat ke FinTrack", Toast.LENGTH_SHORT).show();
                    closeHeadless();
                } catch (Exception e) {
                    Toast.makeText(getApplicationContext(), "Gagal mencatat transaksi: " + e.getMessage(), Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void showSoftInput() {
            runOnUiThread(() -> {
                if (webView == null) return;
                try {
                    webView.requestFocus();
                    InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
                    if (imm != null) {
                        imm.showSoftInput(webView, InputMethodManager.SHOW_IMPLICIT);
                    }
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void close() {
            runOnUiThread(QuickAddTransactionActivity.this::closeHeadless);
        }
    }

    private void closeHeadless() {
        finishAndRemoveTask();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.removeJavascriptInterface("AndroidQuickAdd");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
