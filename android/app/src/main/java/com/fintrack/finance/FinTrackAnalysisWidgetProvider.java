package com.fintrack.finance;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

public class FinTrackAnalysisWidgetProvider extends AppWidgetProvider {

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
        JSONObject cfg = WidgetDataStore.getWidgetConfig(context, appWidgetId, "analysis");
        boolean isDark = WidgetDataStore.resolveDarkTheme(context, cfg, snap);
        boolean masked = WidgetDataStore.resolvePrivacyMask(cfg, snap);

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_analysis);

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

        views.setInt(R.id.an_summary_strip, "setBackgroundResource", cardRes);
        views.setInt(R.id.card_analysis_metrics, "setBackgroundResource", cardRes);
        views.setInt(R.id.card_top_categories, "setBackgroundResource", cardRes);
        views.setInt(R.id.an_recent_wrap, "setBackgroundResource", cardRes);

        views.setTextColor(R.id.lbl_ratio_title, textMuted);
        views.setTextColor(R.id.val_daily_avg, textMuted);
        views.setTextColor(R.id.lbl_top_cats_title, textMuted);
        views.setTextColor(R.id.an_lbl_recent, textMuted);

        JSONObject metrics = snap.optJSONObject("metrics");
        String cycleLabel = metrics != null ? metrics.optString("cycleLabel", "Siklus Bulan Ini") : "Siklus Bulan Ini";
        double income = metrics != null ? metrics.optDouble("income", 0d) : 0d;
        double expense = metrics != null ? metrics.optDouble("expense", 0d) : 0d;
        double net = metrics != null ? metrics.optDouble("net", income - expense) : 0d;
        double cash = metrics != null ? metrics.optDouble("cashBalance", 0d) : 0d;
        double dailyAvg = metrics != null ? metrics.optDouble("dailyAvg", 0d) : 0d;
        double ratioPct = metrics != null ? metrics.optDouble("expenseRatioPct", 0d) : 0d;

        views.setTextViewText(R.id.widget_subtitle, cycleLabel);

        boolean showSummary = cfg.optBoolean("showSummary", false);
        boolean showCash = cfg.optBoolean("showCashBalance", false);
        boolean showAnalysis = cfg.optBoolean("showAnalysis", true);
        boolean showRecent = cfg.optBoolean("showTransactions", false);

        views.setViewVisibility(R.id.an_summary_strip, (showSummary || showCash) ? View.VISIBLE : View.GONE);
        views.setTextViewText(R.id.an_strip_left,
                showSummary ? ("+" + WidgetDataStore.formatRupiah(income, masked) + " / -" + WidgetDataStore.formatRupiah(expense, masked)) : "");
        views.setTextColor(R.id.an_strip_right, textPrimary);
        views.setTextViewText(R.id.an_strip_right, showCash ? ("Kas: " + WidgetDataStore.formatRupiah(cash, masked)) : "");

        views.setViewVisibility(R.id.card_analysis_metrics, showAnalysis ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.card_top_categories, showAnalysis ? View.VISIBLE : View.GONE);

        if (showAnalysis) {
            int clampedProgress = Math.max(0, Math.min(100, (int) Math.round(ratioPct)));
            boolean isOverRatio = ratioPct > 85d;
            views.setViewVisibility(R.id.prog_expense_ratio, isOverRatio ? View.GONE : View.VISIBLE);
            views.setViewVisibility(R.id.prog_expense_ratio_rose, isOverRatio ? View.VISIBLE : View.GONE);
            views.setProgressBar(isOverRatio ? R.id.prog_expense_ratio_rose : R.id.prog_expense_ratio, 100, clampedProgress, false);
            views.setTextViewText(R.id.val_ratio_pct, String.format(Locale.US, "%.0f%%", ratioPct));
            views.setTextColor(R.id.val_ratio_pct, isOverRatio ? 0xFFE11D48 : 0xFF059669);
            views.setTextViewText(R.id.val_daily_avg, "Rata2/hari: " + WidgetDataStore.formatRupiah(dailyAvg, masked));
            views.setTextViewText(R.id.val_analysis_surplus,
                    (net >= 0 ? "Surplus: " : "Defisit: ") + WidgetDataStore.formatRupiah(net, masked));
            views.setTextColor(R.id.val_analysis_surplus, net >= 0 ? 0xFF059669 : 0xFFE11D48);

            int[] rowIds = {R.id.cat_row_1, R.id.cat_row_2, R.id.cat_row_3, R.id.cat_row_4};
            int[] nameIds = {R.id.cat_name_1, R.id.cat_name_2, R.id.cat_name_3, R.id.cat_name_4};
            int[] amtIds = {R.id.cat_amt_1, R.id.cat_amt_2, R.id.cat_amt_3, R.id.cat_amt_4};

            JSONArray topCats = snap.optJSONArray("topExpenseCategories");
            int count = topCats != null ? Math.min(4, topCats.length()) : 0;
            for (int i = 0; i < 4; i++) {
                if (i < count) {
                    JSONObject cat = topCats.optJSONObject(i);
                    views.setViewVisibility(rowIds[i], View.VISIBLE);
                    views.setTextColor(nameIds[i], textPrimary);
                    views.setTextColor(amtIds[i], textPrimary);
                    String label = (i + 1) + ". " + cat.optString("name", "-") + " (" + cat.optInt("pct", 0) + "%)";
                    views.setTextViewText(nameIds[i], label);
                    views.setTextViewText(amtIds[i], WidgetDataStore.formatRupiah(cat.optDouble("amount", 0d), masked));
                } else if (i == 0 && count == 0) {
                    views.setViewVisibility(rowIds[0], View.VISIBLE);
                    views.setTextColor(nameIds[0], textMuted);
                    views.setTextViewText(nameIds[0], "Belum ada pengeluaran bulan ini");
                    views.setTextViewText(amtIds[0], "");
                } else {
                    views.setViewVisibility(rowIds[i], View.GONE);
                }
            }
        }

        if (showRecent) {
            views.setViewVisibility(R.id.an_recent_wrap, View.VISIBLE);
            views.setTextColor(R.id.an_val_recent, textPrimary);
            JSONArray txs = snap.optJSONArray("transactions");
            StringBuilder sb = new StringBuilder();
            if (txs != null) {
                for (int i = 0; i < Math.min(2, txs.length()); i++) {
                    JSONObject t = txs.optJSONObject(i);
                    if (t == null) continue;
                    if (sb.length() > 0) sb.append("\n");
                    String label = WidgetDataStore.formatTxDisplayLabel(t);
                    sb.append(WidgetDataStore.formatShortDate(t.optString("date", "")))
                            .append(" • ").append(label).append(" (")
                            .append(WidgetDataStore.formatSignedRupiah(t.optString("type", "expense"), t.optDouble("amount", 0d), masked))
                            .append(")");
                }
            }
            views.setTextViewText(R.id.an_val_recent, sb.length() > 0 ? sb.toString() : "Belum ada transaksi.");
        } else {
            views.setViewVisibility(R.id.an_recent_wrap, View.GONE);
        }

        // Open matching menu tab on specific content tap (do NOT bind widget_header!)
        PendingIntent dashPi = FinTrackSummaryWidgetProvider.createTabIntent(context, appWidgetId, 21, "dashboard");
        PendingIntent txPi = FinTrackSummaryWidgetProvider.createTabIntent(context, appWidgetId, 22, "transactions");
        PendingIntent anPi = FinTrackSummaryWidgetProvider.createTabIntent(context, appWidgetId, 23, "analysis");

        views.setOnClickPendingIntent(R.id.widget_logo, anPi);
        views.setOnClickPendingIntent(R.id.widget_header_info, anPi);
        views.setOnClickPendingIntent(R.id.an_summary_strip, dashPi);
        views.setOnClickPendingIntent(R.id.card_analysis_metrics, anPi);
        views.setOnClickPendingIntent(R.id.card_top_categories, anPi);
        views.setOnClickPendingIntent(R.id.an_recent_wrap, txPi);

        // Background Cloud Sync button (↻)
        views.setOnClickPendingIntent(R.id.widget_btn_sync,
                FinTrackSummaryWidgetProvider.createCloudSyncIntent(context, appWidgetId, 24));

        // Configure button
        Intent cfgIntent = new Intent(context, WidgetConfigureActivity.class);
        cfgIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        cfgIntent.putExtra(WidgetConfigureActivity.EXTRA_WIDGET_TYPE, "analysis");
        cfgIntent.setAction("com.fintrack.finance.CONFIG_WIDGET_" + appWidgetId);
        cfgIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NO_HISTORY);
        PendingIntent cfgPi = PendingIntent.getActivity(context, appWidgetId * 100 + 25, cfgIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_btn_config, cfgPi);

        // + Catat Quick-Add floating overlay
        Intent qaIntent = new Intent(context, QuickAddTransactionActivity.class);
        qaIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        qaIntent.setAction("com.fintrack.finance.QUICK_ADD_" + appWidgetId);
        qaIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NO_HISTORY);
        PendingIntent qaPi = PendingIntent.getActivity(context, appWidgetId * 100 + 26, qaIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_btn_quick_add, qaPi);

        // Sync / disconnected / pending status banner
        WidgetDataStore.applySyncStatusBanner(
                context, views, appWidgetId, R.id.widget_sync_banner, R.id.widget_sync_banner_text, isDark, 27);

        mgr.updateAppWidget(appWidgetId, views);
    }
}
