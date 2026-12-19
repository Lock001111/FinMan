package com.fintrack.finance;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.SystemClock;
import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.Data;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.util.concurrent.TimeUnit;

public class CloudSyncWorker extends Worker {
    public static final String PERIODIC_WORK_NAME = "fintrack_widget_cloud_periodic_sync";
    public static final String ONETIME_WORK_NAME = "fintrack_widget_cloud_onetime_sync";
    public static final String KEY_FORCE = "force";
    private static final int ALARM_REQ_CODE = 78051;
    private static final long AUTO_TICK_INTERVAL_MS = 5L * 60L * 1000L;

    public CloudSyncWorker(@NonNull Context context, @NonNull WorkerParameters workerParams) {
        super(context, workerParams);
    }

    @NonNull
    @Override
    public Result doWork() {
        boolean force = getInputData().getBoolean(KEY_FORCE, false);
        Context appCtx = getApplicationContext();
        int res = CloudWidgetSyncHelper.syncFromCloudBlocking(appCtx, force);
        if (res == CloudWidgetSyncHelper.RESULT_UPDATED || res == CloudWidgetSyncHelper.RESULT_UP_TO_DATE) {
            NativeNotificationHelper.clearCloudSyncFailureStreak(appCtx);
        } else if (res == CloudWidgetSyncHelper.RESULT_NEED_LOGIN
                || res == CloudWidgetSyncHelper.RESULT_ERROR
                || res == CloudWidgetSyncHelper.RESULT_NO_NETWORK) {
            NativeNotificationHelper.notifyCloudSyncIssueIfNeeded(appCtx, res);
        }
        NativeNotificationHelper.checkAndNotifyApkUpdateIfDue(appCtx, WidgetDataStore.loadSnapshot(appCtx));
        if ((res == CloudWidgetSyncHelper.RESULT_ERROR || res == CloudWidgetSyncHelper.RESULT_NO_NETWORK)
                && WidgetDataStore.getPendingTransactions(appCtx).length() > 0) {
            return Result.retry();
        }
        return Result.success();
    }

    public static void ensurePeriodicScheduled(Context context) {
        if (context == null) return;
        Context appCtx = context.getApplicationContext();
        String pin = WidgetDataStore.getCloudPin(appCtx);
        if (pin == null || pin.trim().isEmpty()) {
            cancelInexactScreenWakeSync(appCtx);
            return;
        }

        Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();

        PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(CloudSyncWorker.class, 15, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .build();

        WorkManager.getInstance(appCtx)
                .enqueueUniquePeriodicWork(PERIODIC_WORK_NAME, ExistingPeriodicWorkPolicy.KEEP, req);

        ensureInexactScreenWakeSync(appCtx);
    }

    public static void ensureInexactScreenWakeSync(Context context) {
        if (context == null) return;
        Context appCtx = context.getApplicationContext();
        String pin = WidgetDataStore.getCloudPin(appCtx);
        if (pin == null || pin.trim().isEmpty() || !hasAnyInstalledWidget(appCtx)) {
            cancelInexactScreenWakeSync(appCtx);
            return;
        }

        AlarmManager am = (AlarmManager) appCtx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = buildAutoSyncTickPendingIntent(appCtx);
        long firstTrigger = SystemClock.elapsedRealtime() + AUTO_TICK_INTERVAL_MS;
        am.setInexactRepeating(AlarmManager.ELAPSED_REALTIME, firstTrigger, AUTO_TICK_INTERVAL_MS, pi);
    }

    public static void cancelInexactScreenWakeSync(Context context) {
        if (context == null) return;
        Context appCtx = context.getApplicationContext();
        AlarmManager am = (AlarmManager) appCtx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = PendingIntent.getBroadcast(
                appCtx,
                ALARM_REQ_CODE,
                new Intent(appCtx, FinTrackSummaryWidgetProvider.class).setAction(FinTrackSummaryWidgetProvider.ACTION_AUTO_SYNC_TICK),
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
        );
        if (pi != null) {
            am.cancel(pi);
            pi.cancel();
        }
    }

    private static PendingIntent buildAutoSyncTickPendingIntent(Context appCtx) {
        Intent intent = new Intent(appCtx, FinTrackSummaryWidgetProvider.class);
        intent.setAction(FinTrackSummaryWidgetProvider.ACTION_AUTO_SYNC_TICK);
        return PendingIntent.getBroadcast(
                appCtx,
                ALARM_REQ_CODE,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    public static boolean hasAnyInstalledWidget(Context context) {
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context.getApplicationContext());
            Class<?>[] providers = new Class<?>[]{
                    FinTrackSummaryWidgetProvider.class,
                    FinTrackTransactionsWidgetProvider.class,
                    FinTrackAnalysisWidgetProvider.class,
                    FinTrackQuickAddWidgetProvider.class
            };
            for (Class<?> cls : providers) {
                int[] ids = mgr.getAppWidgetIds(new ComponentName(context, cls));
                if (ids != null && ids.length > 0) return true;
            }
        } catch (Exception ignored) {}
        return false;
    }

    public static void triggerImmediateSync(Context context, boolean force) {
        if (context == null) return;
        Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();

        Data input = new Data.Builder()
                .putBoolean(KEY_FORCE, force)
                .build();

        OneTimeWorkRequest req = new OneTimeWorkRequest.Builder(CloudSyncWorker.class)
                .setConstraints(constraints)
                .setInputData(input)
                .build();

        WorkManager.getInstance(context.getApplicationContext())
                .enqueueUniqueWork(ONETIME_WORK_NAME, ExistingWorkPolicy.REPLACE, req);
    }
}
