package com.fintrack.finance;

import android.content.Intent;
import android.os.Bundle;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FinTrackGoogleAuthPlugin.class);
        registerPlugin(FinTrackWidgetBridgePlugin.class);
        super.onCreate(savedInstanceState);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), true);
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
