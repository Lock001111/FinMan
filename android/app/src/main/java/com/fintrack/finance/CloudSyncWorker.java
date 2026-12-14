package com.fintrack.finance;

import android.content.Context;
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

    public CloudSyncWorker(@NonNull Context context, @NonNull WorkerParameters workerParams) {
        super(context, workerParams);
    }

    @NonNull
    @Override
    public Result doWork() {
        boolean force = getInputData().getBoolean(KEY_FORCE, false);
        Context appCtx = getApplicationContext();
        int res = CloudWidgetSyncHelper.syncFromCloudBlocking(appCtx, force);
        if ((res == CloudWidgetSyncHelper.RESULT_ERROR || res == CloudWidgetSyncHelper.RESULT_NO_NETWORK)
                && WidgetDataStore.getPendingTransactions(appCtx).length() > 0) {
            return Result.retry();
        }
        return Result.success();
    }

    public static void ensurePeriodicScheduled(Context context) {
        if (context == null) return;
        String pin = WidgetDataStore.getCloudPin(context);
        if (pin == null || pin.trim().isEmpty()) return;

        Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();

        PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(CloudSyncWorker.class, 15, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .build();

        WorkManager.getInstance(context.getApplicationContext())
                .enqueueUniquePeriodicWork(PERIODIC_WORK_NAME, ExistingPeriodicWorkPolicy.KEEP, req);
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
