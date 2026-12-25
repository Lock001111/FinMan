package com.fintrack.finance;

import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private Boolean lastImeVisible = null;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        setTheme(R.style.AppTheme_NoActionBar);
        registerPlugin(FinTrackGoogleAuthPlugin.class);
        registerPlugin(FinTrackWidgetBridgePlugin.class);
        super.onCreate(savedInstanceState);
        if (getWindow() != null) {
            boolean isNight = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                    == Configuration.UI_MODE_NIGHT_YES;
            getWindow().setBackgroundDrawable(new ColorDrawable(Color.parseColor(isNight ? "#0B1120" : "#F8FAFC")));
            getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
            WindowCompat.setDecorFitsSystemWindows(getWindow(), true);
        }
        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (v, insets) -> {
                Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
                Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
                int bottomInset = Math.max(bars.bottom, ime.bottom);
                v.setPadding(bars.left, bars.top, bars.right, bottomInset);

                boolean imeVisible = insets.isVisible(WindowInsetsCompat.Type.ime()) || ime.bottom > bars.bottom + 48;
                if (lastImeVisible == null || lastImeVisible != imeVisible) {
                    lastImeVisible = imeVisible;
                    notifyWebViewImeState(imeVisible);
                }
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(contentView);
        }
        captureLaunchTab(getIntent(), false);
    }

    private void notifyWebViewImeState(boolean imeVisible) {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        final String jsFlag = imeVisible ? "true" : "false";
        getBridge().getWebView().post(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(
                        "window.__ftNativeImeOpen = " + jsFlag + "; if (typeof syncViewportKeyboardInset === 'function') syncViewportKeyboardInset();",
                        null
                );
            }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureLaunchTab(intent, true);
    }

    private void captureLaunchTab(Intent intent, boolean dispatchImmediately) {
        if (intent == null) return;
        String tab = intent.getStringExtra("tab");
        if (tab == null || tab.trim().isEmpty()) {
            tab = intent.getStringExtra("fintrack_tab");
        }
        if (tab == null || tab.trim().isEmpty()) return;
        final String cleanTab = tab.trim();
        WidgetDataStore.setLaunchTab(this, cleanTab);
        intent.removeExtra("tab");
        intent.removeExtra("fintrack_tab");

        if (dispatchImmediately && getBridge() != null && getBridge().getWebView() != null) {
            final String safeJsTab = cleanTab.replaceAll("[^a-zA-Z0-9_-]", "");
            getBridge().getWebView().post(() -> getBridge().getWebView().evaluateJavascript(
                    "if (window.NativeBridge && typeof window.NativeBridge.handleDeepLinkTab === 'function') { window.NativeBridge.handleDeepLinkTab('" + safeJsTab + "'); }",
                    null
            ));
        }
    }
}
