package com.fintrack.finance;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

public class FinTrackQuickAddWidgetProvider extends AppWidgetProvider {

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent == null) return;
        String action = intent.getAction();
        if (FinTrackSummaryWidgetProvider.ACTION_AUTO_SYNC_TICK.equals(action)
                || FinTrackSummaryWidgetProvider.ACTION_SYNC_CLOUD_NOW.equals(action)) {
            CloudSyncWorker.ensurePeriodicScheduled(context);
            CloudWidgetSyncHelper.syncFromCloudWithPendingResult(
                    context,
                    goAsync(),
                    FinTrackSummaryWidgetProvider.ACTION_SYNC_CLOUD_NOW.equals(action),
                    false
            );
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
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_quick_add);

        Intent qaIntent = new Intent(context, QuickAddTransactionActivity.class);
        qaIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        qaIntent.setAction("com.fintrack.finance.QUICK_ADD_1X1_" + appWidgetId);
        qaIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NO_HISTORY);

        PendingIntent qaPi = PendingIntent.getActivity(
                context,
                appWidgetId * 100 + 36,
                qaIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        views.setOnClickPendingIntent(R.id.widget_quick_add_root, qaPi);

        String syncState = WidgetDataStore.getSyncState(context);
        int pendingCount = WidgetDataStore.getPendingCloudCount(context);
        boolean isError = "need_login".equals(syncState) || "error".equals(syncState);
        boolean isWarn = "need_pin".equals(syncState) || "no_network".equals(syncState) || (!isError && pendingCount > 0);
        if (isError) {
            views.setViewVisibility(R.id.widget_quick_add_status_dot, android.view.View.VISIBLE);
            views.setImageViewResource(R.id.widget_quick_add_status_dot, R.drawable.widget_status_dot_err);
        } else if (isWarn) {
            views.setViewVisibility(R.id.widget_quick_add_status_dot, android.view.View.VISIBLE);
            views.setImageViewResource(R.id.widget_quick_add_status_dot, R.drawable.widget_status_dot_warn);
        } else {
            views.setViewVisibility(R.id.widget_quick_add_status_dot, android.view.View.GONE);
        }

        mgr.updateAppWidget(appWidgetId, views);
    }
}
