package com.fintrack.finance;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;

@CapacitorPlugin(name = "FinTrackWidgetBridge")
public class FinTrackWidgetBridgePlugin extends Plugin {

    @PluginMethod
    public void syncSnapshot(PluginCall call) {
        String snapshotJson = call.getString("snapshot", "");
        if (snapshotJson == null || snapshotJson.trim().isEmpty()) {
            call.reject("Snapshot kosong.");
            return;
        }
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
}
