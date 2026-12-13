package com.fintrack.finance;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

public class FinTrackTxWidgetService extends RemoteViewsService {
    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        int appWidgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        return new TxRemoteViewsFactory(getApplicationContext(), appWidgetId);
    }

    private static class TxRemoteViewsFactory implements RemoteViewsFactory {
        private final Context context;
        private final int appWidgetId;
        private final List<JSONObject> items = new ArrayList<>();
        private boolean isDark = false;
        private boolean masked = false;

        TxRemoteViewsFactory(Context context, int appWidgetId) {
            this.context = context;
            this.appWidgetId = appWidgetId;
        }

        @Override
        public void onCreate() {
            loadData();
        }

        @Override
        public void onDataSetChanged() {
            loadData();
        }

        private void loadData() {
            items.clear();
            JSONObject snap = WidgetDataStore.loadSnapshot(context);
            JSONObject cfg = WidgetDataStore.getWidgetConfig(context, appWidgetId, "transactions");
            isDark = WidgetDataStore.resolveDarkTheme(context, cfg, snap);
            masked = WidgetDataStore.resolvePrivacyMask(cfg, snap);

            String txFilter = cfg.optString("txFilter", "all");
            int limit = Math.max(1, Math.min(25, cfg.optInt("maxItems", 7)));

            JSONArray arr = snap.optJSONArray("transactions");
            if (arr != null) {
                for (int i = 0; i < arr.length() && items.size() < limit; i++) {
                    JSONObject obj = arr.optJSONObject(i);
                    if (obj == null) continue;
                    String t = obj.optString("type", "expense");
                    if (!"all".equals(txFilter) && !txFilter.equals(t)) continue;
                    items.add(obj);
                }
            }
        }

        @Override
        public void onDestroy() {
            items.clear();
        }

        @Override
        public int getCount() {
            return items.size();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            if (position < 0 || position >= items.size()) return null;
            JSONObject tx = items.get(position);

            RemoteViews row = new RemoteViews(context.getPackageName(), R.layout.widget_tx_item);
            int cardRes = isDark ? R.drawable.widget_card_dark : R.drawable.widget_card_light;
            int textPrimary = context.getResources().getColor(isDark ? R.color.widget_text_primary_dark : R.color.widget_text_primary_light);
            int textMuted = context.getResources().getColor(isDark ? R.color.widget_text_muted_dark : R.color.widget_text_muted_light);

            row.setInt(R.id.tx_item_row, "setBackgroundResource", cardRes);
            row.setTextColor(R.id.tx_item_title, textPrimary);
            row.setTextColor(R.id.tx_item_meta, textMuted);

            String type = tx.optString("type", "expense");
            String catName = tx.optString("categoryName", "transfer".equals(type) ? "Transfer" : "Transaksi");
            String subcat = tx.optString("subcategory", "");
            String note = tx.optString("note", "");

            String title = !note.trim().isEmpty()
                    ? note.split("\\r?\\n")[0]
                    : (subcat.isEmpty() ? catName : (catName + " • " + subcat));
            if ("transfer".equals(type) && note.trim().isEmpty()) {
                String fromAcc = tx.optString("accountName", "");
                String toAcc = tx.optString("toAccountName", "");
                title = "Transfer: " + fromAcc + " → " + toAcc;
            }

            String dateShort = WidgetDataStore.formatShortDate(tx.optString("date", ""));
            String accName = tx.optString("accountName", "");
            String meta = dateShort + (accName.isEmpty() ? "" : " • " + accName) + (!note.trim().isEmpty() && !catName.isEmpty() ? " • " + catName : "");

            double amount = tx.optDouble("amount", 0d);
            String amtText = WidgetDataStore.formatSignedRupiah(type, amount, masked);
            int amtColor = "income".equals(type) ? 0xFF059669 : ("transfer".equals(type) ? 0xFF2563EB : 0xFFE11D48);

            row.setTextViewText(R.id.tx_item_title, title);
            row.setTextViewText(R.id.tx_item_meta, meta);
            row.setTextViewText(R.id.tx_item_amount, amtText);
            row.setTextColor(R.id.tx_item_amount, amtColor);

            Intent fillIntent = new Intent();
            fillIntent.putExtra("tx_id", tx.optString("id", ""));
            row.setOnClickFillInIntent(R.id.tx_item_row, fillIntent);
            return row;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int position) {
            return position;
        }

        @Override
        public boolean hasStableIds() {
            return false;
        }
    }
}
