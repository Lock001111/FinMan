package com.fintrack.finance;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

public class FinTrackTransactionsWidgetProvider extends AppWidgetProvider {

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent == null) return;
        String action = intent.getAction();
        if (FinTrackSummaryWidgetProvider.ACTION_SYNC_CLOUD_NOW.equals(action)) {
            CloudSyncWorker.ensurePeriodicScheduled(context);
            CloudWidgetSyncHelper.syncFromCloudWithPendingResult(context, goAsync(), true, true);
        } else if (FinTrackSummaryWidgetProvider.ACTION_AUTO_SYNC_TICK.equals(action)) {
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

    public static void updateAppWidget(Context context, AppWidgetManager mgr, int appWidgetId) {
        JSONObject snap = WidgetDataStore.loadSnapshot(context);
        JSONObject cfg = WidgetDataStore.getWidgetConfig(context, appWidgetId, "transactions");
        boolean isDark = WidgetDataStore.resolveDarkTheme(context, cfg, snap);
        boolean masked = WidgetDataStore.resolvePrivacyMask(cfg, snap);

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_transactions);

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
        views.setInt(R.id.tx_widget_summary_strip, "setBackgroundResource", cardRes);
        views.setInt(R.id.tx_widget_cash_strip, "setBackgroundResource", cardRes);
        views.setInt(R.id.tx_widget_analysis_strip, "setBackgroundResource", cardRes);

        JSONObject metrics = snap.optJSONObject("metrics");
        String cycleLabel = metrics != null ? metrics.optString("cycleLabel", "Bulan Ini") : "Bulan Ini";
        double income = metrics != null ? metrics.optDouble("income", 0d) : 0d;
        double expense = metrics != null ? metrics.optDouble("expense", 0d) : 0d;
        double cash = metrics != null ? metrics.optDouble("cashBalance", 0d) : 0d;
        double todaySpend = metrics != null ? metrics.optDouble("todaySpend", 0d) : 0d;
        int totalCount = metrics != null ? metrics.optInt("txCount", 0) : 0;

        views.setTextViewText(R.id.widget_subtitle, cycleLabel + " • " + totalCount + " transaksi");

        boolean showSummary = cfg.optBoolean("showSummary", false);
        boolean showCash = cfg.optBoolean("showCashBalance", false);
        boolean showToday = cfg.optBoolean("showTodaySpend", false);
        boolean showTxList = cfg.optBoolean("showTransactions", true);
        boolean showAnalysis = cfg.optBoolean("showAnalysis", false);

        views.setViewVisibility(R.id.tx_widget_summary_strip, showSummary ? View.VISIBLE : View.GONE);
        views.setTextViewText(R.id.tx_strip_in, "+" + WidgetDataStore.formatRupiah(income, masked));
        views.setTextViewText(R.id.tx_strip_out, "-" + WidgetDataStore.formatRupiah(expense, masked));

        views.setViewVisibility(R.id.tx_widget_cash_strip, (showCash || showToday) ? View.VISIBLE : View.GONE);
        views.setTextColor(R.id.tx_strip_cash, textPrimary);
        views.setTextViewText(R.id.tx_strip_cash, showCash ? ("Kas: " + WidgetDataStore.formatRupiah(cash, masked)) : "");
        views.setTextViewText(R.id.tx_strip_today, showToday ? ("Hari ini: " + WidgetDataStore.formatRupiah(todaySpend, masked)) : "");

        if (showAnalysis) {
            views.setViewVisibility(R.id.tx_widget_analysis_strip, View.VISIBLE);
            views.setTextColor(R.id.tx_widget_analysis_strip, textMuted);
            JSONArray topCats = snap.optJSONArray("topExpenseCategories");
            if (topCats != null && topCats.length() > 0) {
                JSONObject top = topCats.optJSONObject(0);
                views.setTextViewText(R.id.tx_widget_analysis_strip,
                        "Terbesar: " + top.optString("name", "-") + " (" + top.optInt("pct", 0) + "% • "
                                + WidgetDataStore.formatRupiah(top.optDouble("amount", 0d), masked) + ")");
            } else {
                views.setTextViewText(R.id.tx_widget_analysis_strip, "Analisa: Belum ada pengeluaran bulan ini");
            }
        } else {
            views.setViewVisibility(R.id.tx_widget_analysis_strip, View.GONE);
        }

        // Scrollable ListView Adapter
        if (showTxList) {
            views.setViewVisibility(R.id.widget_tx_list, View.VISIBLE);
            Intent svcIntent = new Intent(context, FinTrackTxWidgetService.class);
            svcIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
            svcIntent.setData(Uri.parse(svcIntent.toUri(Intent.URI_INTENT_SCHEME)));
            views.setRemoteAdapter(R.id.widget_tx_list, svcIntent);
            views.setEmptyView(R.id.widget_tx_list, R.id.widget_tx_empty);
            views.setTextColor(R.id.widget_tx_empty, textMuted);
        } else {
            views.setViewVisibility(R.id.widget_tx_list, View.GONE);
            views.setViewVisibility(R.id.widget_tx_empty, View.GONE);
        }

        // Open matching menu tab on specific content tap (do NOT bind widget_header!)
        PendingIntent dashPi = FinTrackSummaryWidgetProvider.createTabIntent(context, appWidgetId, 11, "dashboard");
        PendingIntent txPi = FinTrackSummaryWidgetProvider.createTabIntent(context, appWidgetId, 12, "transactions");
        PendingIntent anPi = FinTrackSummaryWidgetProvider.createTabIntent(context, appWidgetId, 13, "analysis");

        views.setOnClickPendingIntent(R.id.widget_logo, txPi);
        views.setOnClickPendingIntent(R.id.widget_header_info, txPi);
        views.setOnClickPendingIntent(R.id.tx_widget_summary_strip, dashPi);
        views.setOnClickPendingIntent(R.id.tx_widget_cash_strip, dashPi);
        views.setOnClickPendingIntent(R.id.tx_widget_analysis_strip, anPi);
        views.setOnClickPendingIntent(R.id.widget_tx_empty, txPi);
        views.setPendingIntentTemplate(R.id.widget_tx_list, txPi);

        // Background Cloud Sync button (↻)
        views.setOnClickPendingIntent(R.id.widget_btn_sync,
                FinTrackSummaryWidgetProvider.createCloudSyncIntent(context, appWidgetId, 14));

        // Configure button
        Intent cfgIntent = new Intent(context, WidgetConfigureActivity.class);
        cfgIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        cfgIntent.putExtra(WidgetConfigureActivity.EXTRA_WIDGET_TYPE, "transactions");
        cfgIntent.setAction("com.fintrack.finance.CONFIG_WIDGET_" + appWidgetId);
        cfgIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NO_HISTORY);
        PendingIntent cfgPi = PendingIntent.getActivity(context, appWidgetId * 100 + 15, cfgIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_btn_config, cfgPi);

        // + Catat Quick-Add floating overlay
        Intent qaIntent = new Intent(context, QuickAddTransactionActivity.class);
        qaIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        qaIntent.setAction("com.fintrack.finance.QUICK_ADD_" + appWidgetId);
        qaIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NO_HISTORY);
        PendingIntent qaPi = PendingIntent.getActivity(context, appWidgetId * 100 + 16, qaIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_btn_quick_add, qaPi);

        // Sync / disconnected / pending status banner
        WidgetDataStore.applySyncStatusBanner(
                context, views, appWidgetId, R.id.widget_sync_banner, R.id.widget_sync_banner_text, isDark, 17);

        mgr.updateAppWidget(appWidgetId, views);
        mgr.notifyAppWidgetViewDataChanged(appWidgetId, R.id.widget_tx_list);
    }
}
