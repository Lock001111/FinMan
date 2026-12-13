package com.fintrack.finance;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FinTrackGoogleAuthPlugin.class);
        registerPlugin(FinTrackWidgetBridgePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
