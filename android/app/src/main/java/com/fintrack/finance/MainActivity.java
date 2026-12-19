package com.fintrack.finance;

import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FinTrackGoogleAuthPlugin.class);
        registerPlugin(FinTrackWidgetBridgePlugin.class);
        super.onCreate(savedInstanceState);
        if (getWindow() != null) {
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
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(contentView);
        }
        captureLaunchTab(getIntent(), false);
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
        if (tab == null || tab.trim().isEmpty()) return;
        final String cleanTab = tab.trim();
        WidgetDataStore.setLaunchTab(this, cleanTab);
        intent.removeExtra("tab");

        if (dispatchImmediately && getBridge() != null && getBridge().getWebView() != null) {
            final String safeJsTab = cleanTab.replaceAll("[^a-zA-Z0-9_-]", "");
            getBridge().getWebView().post(() -> getBridge().getWebView().evaluateJavascript(
                    "if (window.NativeBridge && typeof window.NativeBridge.handleDeepLinkTab === 'function') { window.NativeBridge.handleDeepLinkTab('" + safeJsTab + "'); }",
                    null
            ));
        }
    }
}
