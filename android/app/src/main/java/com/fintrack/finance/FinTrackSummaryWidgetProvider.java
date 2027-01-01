package com.fintrack.finance;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

public class FinTrackSummaryWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_SYNC_CLOUD_NOW = "com.fintrack.finance.ACTION_SYNC_CLOUD_NOW";
    public static final String ACTION_AUTO_SYNC_TICK = "com.fintrack.finance.ACTION_AUTO_SYNC_TICK";

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent == null) return;
        String action = intent.getAction();
        if (ACTION_SYNC_CLOUD_NOW.equals(action)) {
            CloudSyncWorker.ensurePeriodicScheduled(context);
            CloudWidgetSyncHelper.syncFromCloudWithPendingResult(context, goAsync(), true, true);
        } else if (ACTION_AUTO_SYNC_TICK.equals(action)) {
            CloudSyncWorker.ensurePeriodicScheduled(context);
            CloudWidgetSyncHelper.syncFromCloudWithPendingResult(context, goAsync(), false, false);
        }
    }

    @Override
    public void onEnabled(Context context) {
        super.onEnabled(context);
        CloudSyncWorker.ensurePeriodicScheduled(context);
        CloudWidgetSyncHelper.syncFromCloudWithPendingResult(context, goAsync(), false, false);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager appWidgetManager, int appWidgetId, android.os.Bundle newOptions) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions);
        updateAppWidget(context, appWidgetManager, appWidgetId);
        CloudSyncWorker.ensurePeriodicScheduled(context);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId);
        }
        CloudSyncWorker.ensurePeriodicScheduled(context);
        CloudWidgetSyncHelper.syncFromCloudWithPendingResult(context, goAsync(), false, false);
    }

    @Override
    public void onDeleted(Context context, int[] appWidgetIds) {
        WidgetDataStore.deleteWidgetConfigs(context, appWidgetIds);
        if (!CloudSyncWorker.hasAnyInstalledWidget(context)) {
            CloudSyncWorker.cancelInexactScreenWakeSync(context);
        }
    }

    public static PendingIntent createTabIntent(Context context, int appWidgetId, int offset, String tab) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        intent.setAction("com.fintrack.finance.NAV_" + tab + "_" + appWidgetId + "_" + offset);
        intent.putExtra("tab", tab);
        return PendingIntent.getActivity(context, appWidgetId * 100 + offset, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    public static PendingIntent createCloudSyncIntent(Context context, int appWidgetId, int offset) {
        Intent syncIntent = new Intent(context, FinTrackSummaryWidgetProvider.class);
        syncIntent.setAction(ACTION_SYNC_CLOUD_NOW);
        syncIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        return PendingIntent.getBroadcast(context, appWidgetId * 100 + offset, syncIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    public static void updateAppWidget(Context context, AppWidgetManager mgr, int appWidgetId) {
        JSONObject snap = WidgetDataStore.loadSnapshot(context);
        JSONObject cfg = WidgetDataStore.getWidgetConfig(context, appWidgetId, "summary");
        boolean isDark = WidgetDataStore.resolveDarkTheme(context, cfg, snap);
        boolean masked = WidgetDataStore.resolvePrivacyMask(cfg, snap);

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_summary);

        int bgRes = isDark ? R.drawable.widget_bg_dark : R.drawable.widget_bg_light;
        int cardRes = isDark ? R.drawable.widget_card_dark : R.drawable.widget_card_light;
        int btnOutlineRes = isDark ? R.drawable.widget_btn_outline_dark : R.drawable.widget_btn_outline;
        int textPrimary = context.getResources().getColor(isDark ? R.color.widget_text_primary_dark : R.color.widget_text_primary_light);
        int textMuted = context.getResources().getColor(isDark ? R.color.widget_text_muted_dark : R.color.widget_text_muted_light);

        views.setInt(R.id.widget_root, "setBackgroundResource", bgRes);
        views.setTextColor(R.id.widget_title, textPrimary);
        views.setTextColor(R.id.widget_subtitle, textMuted);
        views.setInt(R.id.widget_btn_sync, "setBackgroundResource", btnOutlineRes);
        views.setInt(R.id.widget_btn_config, "setBackgroundResource", btnOutlineRes);
        views.setTextColor(R.id.widget_btn_sync, textPrimary);
        views.setTextColor(R.id.widget_btn_config, textPrimary);

        int[] cardIds = {R.id.card_income, R.id.card_expense, R.id.card_net, R.id.card_cash, R.id.card_today, R.id.sec_recent_wrap, R.id.sec_mini_analysis_wrap};
        for (int cid : cardIds) {
            views.setInt(cid, "setBackgroundResource", cardRes);
        }
        int[] mutedLabels = {R.id.lbl_income, R.id.lbl_expense, R.id.lbl_net, R.id.lbl_cash, R.id.lbl_today, R.id.lbl_recent_title, R.id.lbl_mini_analysis};
        for (int lid : mutedLabels) {
            views.setTextColor(lid, textMuted);
        }

        JSONObject metrics = snap.optJSONObject("metrics");
        String cycleLabel = metrics != null ? metrics.optString("cycleLabel", "Siklus Bulan Ini") : "Siklus Bulan Ini";
        double income = metrics != null ? metrics.optDouble("income", 0d) : 0d;
        double expense = metrics != null ? metrics.optDouble("expense", 0d) : 0d;
        double net = metrics != null ? metrics.optDouble("net", income - expense) : 0d;
        double cash = metrics != null ? metrics.optDouble("cashBalance", 0d) : 0d;
        double todaySpend = metrics != null ? metrics.optDouble("todaySpend", 0d) : 0d;

        views.setTextViewText(R.id.widget_subtitle, cycleLabel);
        views.setTextViewText(R.id.val_income, WidgetDataStore.formatRupiah(income, masked));
        views.setTextViewText(R.id.val_expense, WidgetDataStore.formatRupiah(expense, masked));
        views.setTextViewText(R.id.val_net, WidgetDataStore.formatRupiah(net, masked));
        views.setTextColor(R.id.val_net, net >= 0 ? textPrimary : 0xFFE11D48);
        views.setTextViewText(R.id.val_cash, WidgetDataStore.formatRupiah(cash, masked));
        views.setTextColor(R.id.val_cash, textPrimary);
        views.setTextViewText(R.id.val_today, WidgetDataStore.formatRupiah(todaySpend, masked));

        boolean showSummary = cfg.optBoolean("showSummary", true);
        boolean showCash = cfg.optBoolean("showCashBalance", true);
        boolean showToday = cfg.optBoolean("showTodaySpend", true);
        boolean showRecent = cfg.optBoolean("showTransactions", false);
        boolean showAnalysis = cfg.optBoolean("showAnalysis", false);

        views.setViewVisibility(R.id.sec_summary_wrap, showSummary ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.sec_cash_today_wrap, (showCash || showToday) ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.card_cash, showCash ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.card_today, showToday ? View.VISIBLE : View.GONE);

        if (showRecent) {
            views.setViewVisibility(R.id.sec_recent_wrap, View.VISIBLE);
            views.setTextColor(R.id.val_recent_lines, textPrimary);
            String txFilter = cfg.optString("txFilter", "all");
            int limit = Math.min(3, Math.max(1, cfg.optInt("maxItems", 3)));
            JSONArray txs = snap.optJSONArray("transactions");
            StringBuilder sb = new StringBuilder();
            int added = 0;
            if (txs != null) {
                for (int i = 0; i < txs.length() && added < limit; i++) {
                    JSONObject t = txs.optJSONObject(i);
                    if (t == null) continue;
                    String tType = t.optString("type", "expense");
                    if (!"all".equals(txFilter) && !txFilter.equals(tType)) continue;
                    if (sb.length() > 0) sb.append("\n");
                    String label = WidgetDataStore.formatTxDisplayLabel(t);
                    sb.append(WidgetDataStore.formatShortDate(t.optString("date", "")))
                            .append(" • ").append(label)
                            .append(" (").append(WidgetDataStore.formatSignedRupiah(tType, t.optDouble("amount", 0d), masked)).append(")");
                    added++;
                }
            }
            views.setTextViewText(R.id.val_recent_lines, sb.length() > 0 ? sb.toString() : "Belum ada transaksi bulan ini.");
        } else {
            views.setViewVisibility(R.id.sec_recent_wrap, View.GONE);
        }

        if (showAnalysis) {
            views.setViewVisibility(R.id.sec_mini_analysis_wrap, View.VISIBLE);
            views.setTextColor(R.id.val_mini_analysis, textPrimary);
            JSONArray topCats = snap.optJSONArray("topExpenseCategories");
            StringBuilder sb = new StringBuilder();
            if (topCats != null && topCats.length() > 0) {
                for (int i = 0; i < Math.min(2, topCats.length()); i++) {
                    JSONObject c = topCats.optJSONObject(i);
                    if (c == null) continue;
                    if (sb.length() > 0) sb.append(" • ");
                    sb.append(c.optString("name", "-"))
                            .append(" ").append(c.optInt("pct", 0)).append("% (")
                            .append(WidgetDataStore.formatRupiah(c.optDouble("amount", 0d), masked)).append(")");
                }
            }
            views.setTextViewText(R.id.val_mini_analysis, sb.length() > 0 ? sb.toString() : "Belum ada pengeluaran bulan ini.");
        } else {
            views.setViewVisibility(R.id.sec_mini_analysis_wrap, View.GONE);
        }

        // Open matching menu tab on specific content click (do NOT bind widget_header!)
        PendingIntent dashPi = createTabIntent(context, appWidgetId, 1, "dashboard");
        PendingIntent txPi = createTabIntent(context, appWidgetId, 2, "transactions");
        PendingIntent anPi = createTabIntent(context, appWidgetId, 3, "analysis");

        views.setOnClickPendingIntent(R.id.widget_logo, dashPi);
        views.setOnClickPendingIntent(R.id.widget_header_info, dashPi);
        views.setOnClickPendingIntent(R.id.sec_summary_wrap, dashPi);
        views.setOnClickPendingIntent(R.id.card_cash, dashPi);
        views.setOnClickPendingIntent(R.id.card_today, txPi);
        views.setOnClickPendingIntent(R.id.sec_recent_wrap, txPi);
        views.setOnClickPendingIntent(R.id.sec_mini_analysis_wrap, anPi);

        // Background Cloud Sync button (↻)
        views.setOnClickPendingIntent(R.id.widget_btn_sync, createCloudSyncIntent(context, appWidgetId, 4));

        // Configure button (isolated task, never launches MainActivity)
        Intent cfgIntent = new Intent(context, WidgetConfigureActivity.class);
        cfgIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        cfgIntent.putExtra(WidgetConfigureActivity.EXTRA_WIDGET_TYPE, "summary");
        cfgIntent.setAction("com.fintrack.finance.CONFIG_WIDGET_" + appWidgetId);
        cfgIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NO_HISTORY);
        PendingIntent cfgPi = PendingIntent.getActivity(context, appWidgetId * 100 + 5, cfgIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_btn_config, cfgPi);

        // + Catat Quick-Add floating overlay (never launches MainActivity)
        Intent qaIntent = new Intent(context, QuickAddTransactionActivity.class);
        qaIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        qaIntent.setAction("com.fintrack.finance.QUICK_ADD_" + appWidgetId);
        qaIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NO_HISTORY);
        PendingIntent qaPi = PendingIntent.getActivity(context, appWidgetId * 100 + 6, qaIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_btn_quick_add, qaPi);

        // Sync / disconnected / pending status banner
        WidgetDataStore.applySyncStatusBanner(
                context, views, appWidgetId, R.id.widget_sync_banner, R.id.widget_sync_banner_text, isDark, 7);

        mgr.updateAppWidget(appWidgetId, views);
    }
}
