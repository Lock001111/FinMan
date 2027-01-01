package com.fintrack.finance;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.view.View;
import android.widget.RemoteViews;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

public final class WidgetDataStore {
    public static final String PREFS_NAME = "fintrack_widget_store";
    private static final String KEY_SNAPSHOT_JSON = "snapshot_json";
    private static final String KEY_PENDING_TX_JSON = "pending_widget_transactions";
    private static final String KEY_CFG_PREFIX = "widget_cfg_";
    private static final String KEY_CLOUD_PIN = "cloud_e2ee_pin";
    private static final String KEY_CLOUD_EMAIL = "cloud_owner_email";
    private static final String KEY_WIDGET_LAST_CLOUD_MOD = "widget_last_cloud_modified_at";
    private static final String KEY_WIDGET_SYNC_STATE = "widget_sync_state";
    private static final String KEY_LAUNCH_TAB = "pending_launch_tab";

    private WidgetDataStore() {}

    public static SharedPreferences getPrefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static void saveCloudConfig(Context context, String pin, long lastModifiedAt, String email) {
        saveCloudConfig(context, pin, lastModifiedAt, email, false);
    }

    public static void saveCloudConfig(Context context, String pin, long lastModifiedAt, String email, boolean explicitClear) {
        SharedPreferences.Editor ed = getPrefs(context).edit();
        if (pin != null && !pin.trim().isEmpty()) {
            ed.putString(KEY_CLOUD_PIN, pin.trim());
        } else if (explicitClear) {
            ed.remove(KEY_CLOUD_PIN);
        }
        if (email != null && !email.trim().isEmpty()) {
            ed.putString(KEY_CLOUD_EMAIL, email.trim().toLowerCase(Locale.US));
        }
        if (lastModifiedAt > 0) {
            long prev = getPrefs(context).getLong(KEY_WIDGET_LAST_CLOUD_MOD, 0L);
            if (lastModifiedAt > prev) {
                ed.putLong(KEY_WIDGET_LAST_CLOUD_MOD, lastModifiedAt);
            }
        }
        ed.apply();
    }

    public static void clearCloudConfig(Context context) {
        getPrefs(context).edit()
                .remove(KEY_CLOUD_PIN)
                .remove(KEY_CLOUD_EMAIL)
                .remove(KEY_WIDGET_LAST_CLOUD_MOD)
                .remove(KEY_WIDGET_SYNC_STATE)
                .apply();
    }

    public static String getCloudPin(Context context) {
        return getPrefs(context).getString(KEY_CLOUD_PIN, "");
    }

    public static String getCloudEmail(Context context) {
        return getPrefs(context).getString(KEY_CLOUD_EMAIL, "");
    }

    public static long getWidgetLastCloudModifiedAt(Context context) {
        return getPrefs(context).getLong(KEY_WIDGET_LAST_CLOUD_MOD, 0L);
    }

    public static void setWidgetLastCloudModifiedAt(Context context, long ts) {
        getPrefs(context).edit().putLong(KEY_WIDGET_LAST_CLOUD_MOD, ts).apply();
    }

    public static String getSyncState(Context context) {
        return getPrefs(context).getString(KEY_WIDGET_SYNC_STATE, "");
    }

    public static void setSyncState(Context context, String state) {
        String safe = state != null ? state.trim() : "";
        getPrefs(context).edit().putString(KEY_WIDGET_SYNC_STATE, safe).apply();
    }

    public static void setLaunchTab(Context context, String tab) {
        if (tab == null || tab.trim().isEmpty()) return;
        getPrefs(context).edit().putString(KEY_LAUNCH_TAB, tab.trim()).apply();
    }

    public static String consumeLaunchTab(Context context) {
        SharedPreferences p = getPrefs(context);
        String val = p.getString(KEY_LAUNCH_TAB, "");
        if (val != null && !val.isEmpty()) {
            p.edit().remove(KEY_LAUNCH_TAB).apply();
            return val;
        }
        return "";
    }

    public static void saveSnapshot(Context context, String jsonString) {
        if (jsonString == null || jsonString.trim().isEmpty()) return;
        getPrefs(context).edit().putString(KEY_SNAPSHOT_JSON, jsonString).apply();
        refreshAllWidgets(context);
    }

    public static JSONObject loadSnapshot(Context context) {
        String raw = getPrefs(context).getString(KEY_SNAPSHOT_JSON, "");
        if (raw == null || raw.trim().isEmpty()) {
            return createEmptySnapshot();
        }
        try {
            return new JSONObject(raw);
        } catch (Exception e) {
            return createEmptySnapshot();
        }
    }

    private static JSONObject createEmptySnapshot() {
        JSONObject root = new JSONObject();
        try {
            JSONObject metrics = new JSONObject();
            metrics.put("cycleLabel", "Siklus Bulan Ini");
            metrics.put("income", 0d);
            metrics.put("expense", 0d);
            metrics.put("net", 0d);
            metrics.put("cashBalance", 0d);
            metrics.put("todaySpend", 0d);
            metrics.put("dailyAvg", 0d);
            metrics.put("expenseRatioPct", 0d);
            metrics.put("txCount", 0);
            root.put("metrics", metrics);
            root.put("accounts", new JSONArray());
            root.put("categories", new JSONArray());
            root.put("transactions", new JSONArray());
            root.put("quickTemplates", new JSONArray());
            root.put("topExpenseCategories", new JSONArray());
            root.put("txPreferences", new JSONObject());
            root.put("darkMode", false);
            root.put("privacyMasked", false);
        } catch (Exception ignored) {}
        return root;
    }

    public static JSONObject getWidgetConfig(Context context, int appWidgetId, String defaultType) {
        String raw = getPrefs(context).getString(KEY_CFG_PREFIX + appWidgetId, "");
        if (raw != null && !raw.trim().isEmpty()) {
            try {
                return new JSONObject(raw);
            } catch (Exception ignored) {}
        }
        return createDefaultConfig(defaultType);
    }

    public static JSONObject createDefaultConfig(String widgetType) {
        JSONObject cfg = new JSONObject();
        String type = widgetType != null ? widgetType : "summary";
        try {
            cfg.put("widgetType", type);
            if ("transactions".equals(type)) {
                cfg.put("showSummary", false);
                cfg.put("showCashBalance", false);
                cfg.put("showTodaySpend", false);
                cfg.put("showTransactions", true);
                cfg.put("showAnalysis", false);
            } else if ("analysis".equals(type)) {
                cfg.put("showSummary", false);
                cfg.put("showCashBalance", false);
                cfg.put("showTodaySpend", false);
                cfg.put("showTransactions", false);
                cfg.put("showAnalysis", true);
            } else {
                cfg.put("showSummary", true);
                cfg.put("showCashBalance", true);
                cfg.put("showTodaySpend", true);
                cfg.put("showTransactions", false);
                cfg.put("showAnalysis", false);
            }
            cfg.put("txFilter", "all");
            cfg.put("maxItems", 5);
            cfg.put("theme", "auto");
            cfg.put("privacyMask", "follow");
        } catch (Exception ignored) {}
        return cfg;
    }

    public static void saveWidgetConfig(Context context, int appWidgetId, JSONObject config) {
        if (config == null) return;
        getPrefs(context).edit().putString(KEY_CFG_PREFIX + appWidgetId, config.toString()).apply();
    }

    public static void deleteWidgetConfigs(Context context, int[] appWidgetIds) {
        if (appWidgetIds == null || appWidgetIds.length == 0) return;
        SharedPreferences.Editor ed = getPrefs(context).edit();
        for (int id : appWidgetIds) {
            ed.remove(KEY_CFG_PREFIX + id);
        }
        ed.apply();
    }

    public static String getTodayLocalDateStr() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    public static synchronized void enqueuePendingTransaction(
            Context context,
            JSONObject txObj,
            String accountName,
            String toAccountName,
            String categoryName
    ) {
        if (txObj == null) return;
        SharedPreferences prefs = getPrefs(context);
        JSONArray queue;
        try {
            String rawQ = prefs.getString(KEY_PENDING_TX_JSON, "[]");
            queue = new JSONArray(rawQ);
        } catch (Exception e) {
            queue = new JSONArray();
        }
        queue.put(txObj);

        JSONObject snap = loadSnapshot(context);
        applyTransactionToSnapshot(snap, txObj, accountName, toAccountName, categoryName);

        prefs.edit()
                .putString(KEY_PENDING_TX_JSON, queue.toString())
                .putString(KEY_SNAPSHOT_JSON, snap.toString())
                .apply();

        refreshAllWidgets(context);
    }

    public static void applyTransactionToSnapshot(
            JSONObject snap,
            JSONObject txObj,
            String accountName,
            String toAccountName,
            String categoryName
    ) {
        if (snap == null || txObj == null) return;
        try {
            JSONObject metrics = snap.optJSONObject("metrics");
            if (metrics == null) metrics = new JSONObject();

            String type = txObj.optString("type", "expense");
            double amount = txObj.optDouble("amount", 0d);
            double adminFee = txObj.optDouble("adminFee", 0d);
            String txDate = txObj.optString("date", getTodayLocalDateStr());
            String accId = txObj.optString("accountId", "");
            String toAccId = txObj.optString("toAccountId", "");
            String catId = txObj.optString("categoryId", "");
            String subcat = txObj.optString("subcategory", "");

            double inc = metrics.optDouble("income", 0d);
            double exp = metrics.optDouble("expense", 0d);
            double cash = metrics.optDouble("cashBalance", 0d);
            double todaySpend = metrics.optDouble("todaySpend", 0d);
            int txCount = metrics.optInt("txCount", 0);

            if ("income".equals(type)) {
                inc += amount;
                cash += amount;
            } else if ("expense".equals(type)) {
                exp += amount;
                cash -= amount;
                if (getTodayLocalDateStr().equals(txDate)) {
                    todaySpend += amount;
                }
            } else if ("transfer".equals(type)) {
                cash -= adminFee;
                if (adminFee > 0) {
                    exp += adminFee;
                    if (getTodayLocalDateStr().equals(txDate)) {
                        todaySpend += adminFee;
                    }
                }
            }

            metrics.put("income", inc);
            metrics.put("expense", exp);
            metrics.put("net", inc - exp);
            metrics.put("cashBalance", cash);
            metrics.put("todaySpend", todaySpend);
            metrics.put("txCount", txCount + 1);
            double ratio = inc > 0d ? Math.min(999d, (exp / inc) * 100d) : (exp > 0d ? 100d : 0d);
            metrics.put("expenseRatioPct", ratio);
            snap.put("metrics", metrics);

            // Prepend to widget transactions array
            JSONObject widgetTx = new JSONObject();
            widgetTx.put("id", txObj.optString("id"));
            widgetTx.put("type", type);
            widgetTx.put("amount", amount);
            widgetTx.put("adminFee", adminFee);
            widgetTx.put("date", txDate);
            widgetTx.put("accountId", accId);
            widgetTx.put("accountName", accountName != null ? accountName : "");
            widgetTx.put("toAccountId", toAccId);
            widgetTx.put("toAccountName", toAccountName != null ? toAccountName : "");
            widgetTx.put("categoryId", catId);
            widgetTx.put("categoryName", categoryName != null ? categoryName : ("transfer".equals(type) ? "Transfer" : "Transaksi"));
            widgetTx.put("subcategory", subcat);
            widgetTx.put("note", txObj.optString("note", ""));

            JSONArray oldTxs = snap.optJSONArray("transactions");
            JSONArray nextTxs = new JSONArray();
            nextTxs.put(widgetTx);
            if (oldTxs != null) {
                int cap = Math.min(oldTxs.length(), 39);
                for (int i = 0; i < cap; i++) {
                    nextTxs.put(oldTxs.get(i));
                }
            }
            snap.put("transactions", nextTxs);

            // Optimistically update topExpenseCategories for expense transactions
            if ("expense".equals(type) && catId != null && !catId.isEmpty()) {
                JSONArray topCats = snap.optJSONArray("topExpenseCategories");
                List<JSONObject> catList = new ArrayList<>();
                boolean updated = false;
                if (topCats != null) {
                    for (int i = 0; i < topCats.length(); i++) {
                        JSONObject item = topCats.optJSONObject(i);
                        if (item == null) continue;
                        if (catId.equals(item.optString("categoryId")) || (categoryName != null && categoryName.equals(item.optString("name")))) {
                            item.put("amount", item.optDouble("amount", 0d) + amount);
                            updated = true;
                        }
                        catList.add(item);
                    }
                }
                if (!updated) {
                    JSONObject added = new JSONObject();
                    added.put("categoryId", catId);
                    added.put("name", categoryName != null && !categoryName.isEmpty() ? categoryName : "Lainnya");
                    added.put("amount", amount);
                    catList.add(added);
                }
                Collections.sort(catList, (a, b) -> Double.compare(b.optDouble("amount", 0d), a.optDouble("amount", 0d)));
                JSONArray sortedCats = new JSONArray();
                for (int i = 0; i < Math.min(catList.size(), 6); i++) {
                    JSONObject item = catList.get(i);
                    double pct = exp > 0d ? (item.optDouble("amount", 0d) / exp) * 100d : 0d;
                    item.put("pct", Math.round(pct));
                    sortedCats.put(item);
                }
                snap.put("topExpenseCategories", sortedCats);

                // Optimistically update budgets spent for instant native threshold alerts
                JSONArray budgetsArr = snap.optJSONArray("budgets");
                if (budgetsArr != null && budgetsArr.length() > 0) {
                    for (int i = 0; i < budgetsArr.length(); i++) {
                        JSONObject b = budgetsArr.optJSONObject(i);
                        if (b == null) continue;
                        if (catId.equals(b.optString("categoryId", ""))) {
                            b.put("spent", b.optDouble("spent", 0d) + amount);
                            break;
                        }
                    }
                }
            }

            // Update recurringBills in snapshot if paid (advance dueDate or remove once-off bills)
            String payingBillId = txObj.optString("payingRecurringBillId", "");
            JSONArray bills = snap.optJSONArray("recurringBills");
            if (bills != null && bills.length() > 0 && "expense".equals(type)) {
                JSONArray nextBills = new JSONArray();
                for (int i = 0; i < bills.length(); i++) {
                    JSONObject b = bills.optJSONObject(i);
                    if (b == null) continue;
                    boolean isMatch = !payingBillId.isEmpty() && payingBillId.equals(b.optString("id", ""));
                    if (!isMatch && payingBillId.isEmpty() && catId != null && !catId.isEmpty()) {
                        String bCat = b.optString("categoryId", "");
                        String bSub = b.optString("subcategory", "").trim();
                        double bAmt = b.optDouble("amount", 0d);
                        if (catId.equals(bCat) && subcat.trim().equalsIgnoreCase(bSub) && Math.abs(bAmt - amount) < 0.01) {
                            isMatch = true;
                        }
                    }
                    if (isMatch) {
                        boolean removed = advanceBillObject(b, txDate, amount, accId);
                        if (removed) continue;
                        String updatedDue = b.optString("customDueDate", b.optString("dueDate", ""));
                        if (!updatedDue.isEmpty()) b.put("dueDate", updatedDue);
                    }
                    nextBills.put(b);
                }
                snap.put("recurringBills", nextBills);
            }
        } catch (Exception ignored) {}
    }

    private static java.util.Calendar parseYmdCalendar(String ymd) {
        if (ymd == null || ymd.length() < 10) return null;
        try {
            String s = ymd.substring(0, 10);
            int y = Integer.parseInt(s.substring(0, 4));
            int m = Integer.parseInt(s.substring(5, 7)) - 1;
            int d = Integer.parseInt(s.substring(8, 10));
            java.util.Calendar cal = java.util.Calendar.getInstance();
            cal.clear();
            cal.set(y, m, d, 0, 0, 0);
            return cal;
        } catch (Exception e) {
            return null;
        }
    }

    private static String formatYmdCalendar(java.util.Calendar cal) {
        return String.format(Locale.US, "%04d-%02d-%02d",
                cal.get(java.util.Calendar.YEAR),
                cal.get(java.util.Calendar.MONTH) + 1,
                cal.get(java.util.Calendar.DAY_OF_MONTH));
    }

    public static String resolveBillDueDate(JSONObject bill, String todayStr) {
        if (bill == null) return "";
        String customDue = bill.optString("customDueDate", "").trim();
        if (customDue.length() >= 10) return customDue.substring(0, 10);

        String cycleType = bill.optString("cycleType", "monthly");
        if (cycleType == null || cycleType.isEmpty()) cycleType = "monthly";
        int interval = Math.max(1, bill.optInt("cycleInterval", 1));
        int dueDay = Math.min(31, Math.max(1, bill.optInt("dueDay", 1)));
        int dueMonth = Math.min(12, Math.max(1, bill.optInt("dueMonth", 1)));
        int validityDays = Math.max(1, bill.optInt("validityDays", 28));
        String lastPaidStr = bill.optString("lastPaidDate", "").trim();
        java.util.Calendar today = parseYmdCalendar(todayStr);
        if (today == null) today = java.util.Calendar.getInstance();

        if ("once".equals(cycleType)) {
            String rawDue = bill.optString("dueDate", "").trim();
            if (rawDue.length() >= 10) return rawDue.substring(0, 10);
            return lastPaidStr.length() >= 10 ? lastPaidStr.substring(0, 10) : formatYmdCalendar(today);
        }

        if ("yearly".equals(cycleType)) {
            int mIdx = dueMonth - 1;
            if (lastPaidStr.length() >= 10) {
                java.util.Calendar lp = parseYmdCalendar(lastPaidStr);
                if (lp != null) {
                    int y = lp.get(java.util.Calendar.YEAR);
                    java.util.Calendar dueInLp = java.util.Calendar.getInstance();
                    dueInLp.clear();
                    dueInLp.set(y, mIdx, 1, 0, 0, 0);
                    int maxD = dueInLp.getActualMaximum(java.util.Calendar.DAY_OF_MONTH);
                    dueInLp.set(java.util.Calendar.DAY_OF_MONTH, Math.min(dueDay, maxD));
                    java.util.Calendar threshold = (java.util.Calendar) dueInLp.clone();
                    threshold.add(java.util.Calendar.DAY_OF_MONTH, -30);
                    if (!lp.before(threshold)) y += interval;
                    java.util.Calendar res = java.util.Calendar.getInstance();
                    res.clear();
                    res.set(y, mIdx, 1, 0, 0, 0);
                    res.set(java.util.Calendar.DAY_OF_MONTH, Math.min(dueDay, res.getActualMaximum(java.util.Calendar.DAY_OF_MONTH)));
                    return formatYmdCalendar(res);
                }
            }
            int y = today.get(java.util.Calendar.YEAR);
            java.util.Calendar cand = java.util.Calendar.getInstance();
            cand.clear();
            cand.set(y, mIdx, 1, 0, 0, 0);
            cand.set(java.util.Calendar.DAY_OF_MONTH, Math.min(dueDay, cand.getActualMaximum(java.util.Calendar.DAY_OF_MONTH)));
            if (cand.before(today)) {
                y += 1;
                cand.clear();
                cand.set(y, mIdx, 1, 0, 0, 0);
                cand.set(java.util.Calendar.DAY_OF_MONTH, Math.min(dueDay, cand.getActualMaximum(java.util.Calendar.DAY_OF_MONTH)));
            }
            return formatYmdCalendar(cand);
        }

        if ("monthly".equals(cycleType)) {
            if (lastPaidStr.length() >= 10) {
                java.util.Calendar lp = parseYmdCalendar(lastPaidStr);
                if (lp != null) {
                    int y = lp.get(java.util.Calendar.YEAR);
                    int m = lp.get(java.util.Calendar.MONTH);
                    java.util.Calendar baseLp = java.util.Calendar.getInstance();
                    baseLp.clear();
                    baseLp.set(y, m, 1, 0, 0, 0);
                    int dayInLpMonth = Math.min(dueDay, baseLp.getActualMaximum(java.util.Calendar.DAY_OF_MONTH));
                    if (lp.get(java.util.Calendar.DAY_OF_MONTH) >= (dayInLpMonth - 7)) {
                        m += interval;
                    }
                    java.util.Calendar res = java.util.Calendar.getInstance();
                    res.clear();
                    res.set(y, m, 1, 0, 0, 0);
                    res.set(java.util.Calendar.DAY_OF_MONTH, Math.min(dueDay, res.getActualMaximum(java.util.Calendar.DAY_OF_MONTH)));
                    return formatYmdCalendar(res);
                }
            }
            int y = today.get(java.util.Calendar.YEAR);
            int m = today.get(java.util.Calendar.MONTH);
            java.util.Calendar cand = java.util.Calendar.getInstance();
            cand.clear();
            cand.set(y, m, 1, 0, 0, 0);
            cand.set(java.util.Calendar.DAY_OF_MONTH, Math.min(dueDay, cand.getActualMaximum(java.util.Calendar.DAY_OF_MONTH)));
            if (cand.before(today)) {
                m += 1;
                cand.clear();
                cand.set(y, m, 1, 0, 0, 0);
                cand.set(java.util.Calendar.DAY_OF_MONTH, Math.min(dueDay, cand.getActualMaximum(java.util.Calendar.DAY_OF_MONTH)));
            }
            return formatYmdCalendar(cand);
        }

        if (lastPaidStr.length() >= 10) {
            java.util.Calendar lp = parseYmdCalendar(lastPaidStr);
            if (lp != null) {
                lp.add(java.util.Calendar.DAY_OF_MONTH, validityDays);
                return formatYmdCalendar(lp);
            }
        }
        String rawDue = bill.optString("dueDate", "").trim();
        return rawDue.length() >= 10 ? rawDue.substring(0, 10) : formatYmdCalendar(today);
    }

    /**
     * Memajukan jadwal tagihan rutin (selaras dengan advanceRecurringBillSchedule di js/reminders.js).
     * Mengembalikan true bila tagihan bersifat 1x bayar (once) dan harus dihapus.
     */
    public static boolean advanceBillObject(JSONObject bill, String txDateStr, double txAmount, String txAccountId) {
        if (bill == null) return false;
        String cycleType = bill.optString("cycleType", "monthly");
        if (cycleType == null || cycleType.isEmpty()) cycleType = "monthly";
        int interval = Math.max(1, bill.optInt("cycleInterval", 1));
        int dueDay = Math.min(31, Math.max(1, bill.optInt("dueDay", 1)));
        int dueMonth = Math.min(12, Math.max(1, bill.optInt("dueMonth", 1)));
        int validityDays = Math.max(1, bill.optInt("validityDays", 28));

        String cleanTxDate = (txDateStr != null && txDateStr.length() >= 10) ? txDateStr.substring(0, 10) : getTodayLocalDateStr();
        String prevDueStr = resolveBillDueDate(bill, cleanTxDate);

        if ("once".equals(cycleType)) {
            return true;
        }

        try {
            bill.put("lastPaidDate", cleanTxDate);
            if (!prevDueStr.isEmpty()) bill.put("lastPaidDueDate", prevDueStr);
            bill.put("lastPaidAt", System.currentTimeMillis());
            if (txAmount > 0d) bill.put("lastPaidAmount", txAmount);
            if (txAccountId != null && !txAccountId.isEmpty()) bill.put("lastPaidAccountId", txAccountId);

            java.util.Calendar txCal = parseYmdCalendar(cleanTxDate);
            if (txCal == null) txCal = java.util.Calendar.getInstance();

            if ("monthly".equals(cycleType)) {
                java.util.Calendar baseDue = parseYmdCalendar(prevDueStr);
                if (baseDue == null) baseDue = (java.util.Calendar) txCal.clone();
                int targetYear = baseDue.get(java.util.Calendar.YEAR);
                int targetMonth = baseDue.get(java.util.Calendar.MONTH) + interval;
                java.util.Calendar nextDue = java.util.Calendar.getInstance();
                nextDue.clear();
                nextDue.set(targetYear, targetMonth, 1, 0, 0, 0);
                nextDue.set(java.util.Calendar.DAY_OF_MONTH, Math.min(dueDay, nextDue.getActualMaximum(java.util.Calendar.DAY_OF_MONTH)));
                int guard = 0;
                while (!nextDue.after(txCal) && guard < 120) {
                    targetMonth += interval;
                    nextDue.clear();
                    nextDue.set(targetYear, targetMonth, 1, 0, 0, 0);
                    nextDue.set(java.util.Calendar.DAY_OF_MONTH, Math.min(dueDay, nextDue.getActualMaximum(java.util.Calendar.DAY_OF_MONTH)));
                    guard++;
                }
                bill.put("customDueDate", formatYmdCalendar(nextDue));
                return false;
            }

            if ("yearly".equals(cycleType)) {
                int mIdx = dueMonth - 1;
                java.util.Calendar baseDue = parseYmdCalendar(prevDueStr);
                if (baseDue == null) baseDue = (java.util.Calendar) txCal.clone();
                int targetYear = baseDue.get(java.util.Calendar.YEAR) + interval;
                java.util.Calendar nextDue = java.util.Calendar.getInstance();
                nextDue.clear();
                nextDue.set(targetYear, mIdx, 1, 0, 0, 0);
                nextDue.set(java.util.Calendar.DAY_OF_MONTH, Math.min(dueDay, nextDue.getActualMaximum(java.util.Calendar.DAY_OF_MONTH)));
                int guard = 0;
                while (!nextDue.after(txCal) && guard < 50) {
                    targetYear += interval;
                    nextDue.clear();
                    nextDue.set(targetYear, mIdx, 1, 0, 0, 0);
                    nextDue.set(java.util.Calendar.DAY_OF_MONTH, Math.min(dueDay, nextDue.getActualMaximum(java.util.Calendar.DAY_OF_MONTH)));
                    guard++;
                }
                bill.put("customDueDate", formatYmdCalendar(nextDue));
                return false;
            }

            // Siklus harian (days)
            java.util.Calendar prevDueCal = parseYmdCalendar(prevDueStr);
            java.util.Calendar baseCal = (prevDueCal != null && !txCal.after(prevDueCal))
                    ? (java.util.Calendar) prevDueCal.clone()
                    : (java.util.Calendar) txCal.clone();
            baseCal.add(java.util.Calendar.DAY_OF_MONTH, validityDays);
            bill.put("customDueDate", formatYmdCalendar(baseCal));
        } catch (Exception ignored) {}
        return false;
    }

    public static synchronized JSONArray getPendingTransactions(Context context) {
        String raw = getPrefs(context).getString(KEY_PENDING_TX_JSON, "[]");
        try {
            return new JSONArray(raw);
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    public static synchronized boolean hasPendingTransactionsForCloud(Context context) {
        return getPendingCloudCount(context) > 0;
    }

    public static synchronized int getPendingCloudCount(Context context) {
        JSONArray cur = getPendingTransactions(context);
        int count = 0;
        for (int i = 0; i < cur.length(); i++) {
            JSONObject obj = cur.optJSONObject(i);
            if (obj == null) continue;
            if (!obj.optBoolean("_cloudPushed", false)) {
                count++;
            }
        }
        return count;
    }

    /**
     * Two-phase ack tahap 1: tandai transaksi widget sudah ada di Google Drive
     * tanpa menghapusnya dari antrean, agar aplikasi utama tetap menerimanya saat dibuka.
     * Transaksi baru dihapus permanen saat aplikasi utama memanggil ackPendingTransactions().
     */
    public static synchronized void markPendingTransactionsCloudPushed(Context context, List<String> pushedIds) {
        if (pushedIds == null || pushedIds.isEmpty()) return;
        Set<String> pushedSet = new HashSet<>(pushedIds);
        JSONArray cur = getPendingTransactions(context);
        JSONArray next = new JSONArray();
        int cloudPushedCount = 0;
        for (int i = 0; i < cur.length(); i++) {
            JSONObject obj = cur.optJSONObject(i);
            if (obj == null) continue;
            String id = obj.optString("id", "");
            String wid = obj.optString("widgetTxId", "");
            if (pushedSet.contains(id) || (!wid.isEmpty() && pushedSet.contains(wid))) {
                try {
                    obj.put("_cloudPushed", true);
                    obj.put("_cloudPushedAt", System.currentTimeMillis());
                } catch (Exception ignored) {}
            }
            if (obj.optBoolean("_cloudPushed", false)) cloudPushedCount++;
            next.put(obj);
        }
        // Jaga ukuran antrean tetap ringkas tanpa pernah membuang transaksi yang belum terunggah ke Cloud
        if (cloudPushedCount > 100) {
            int toDrop = cloudPushedCount - 100;
            JSONArray trimmed = new JSONArray();
            for (int i = 0; i < next.length(); i++) {
                JSONObject obj = next.optJSONObject(i);
                if (obj == null) continue;
                if (toDrop > 0 && obj.optBoolean("_cloudPushed", false)) {
                    toDrop--;
                    continue;
                }
                trimmed.put(obj);
            }
            next = trimmed;
        }
        getPrefs(context).edit().putString(KEY_PENDING_TX_JSON, next.toString()).apply();
    }

    public static synchronized void ackPendingTransactions(Context context, List<String> ackIds) {
        if (ackIds == null || ackIds.isEmpty()) return;
        Set<String> ackSet = new HashSet<>(ackIds);
        JSONArray cur = getPendingTransactions(context);
        JSONArray remaining = new JSONArray();
        for (int i = 0; i < cur.length(); i++) {
            JSONObject obj = cur.optJSONObject(i);
            if (obj == null) continue;
            String id = obj.optString("id", "");
            String wid = obj.optString("widgetTxId", "");
            if (!ackSet.contains(id) && !ackSet.contains(wid)) {
                remaining.put(obj);
            }
        }
        getPrefs(context).edit().putString(KEY_PENDING_TX_JSON, remaining.toString()).apply();
    }

    public static boolean resolveDarkTheme(Context context, JSONObject cfg, JSONObject snap) {
        String pref = cfg != null ? cfg.optString("theme", "auto") : "auto";
        if ("dark".equals(pref)) return true;
        if ("light".equals(pref)) return false;
        if (snap != null && snap.optBoolean("darkMode", false)) return true;
        int uiMode = context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return uiMode == Configuration.UI_MODE_NIGHT_YES;
    }

    public static boolean resolvePrivacyMask(JSONObject cfg, JSONObject snap) {
        String mode = cfg != null ? cfg.optString("privacyMask", "follow") : "follow";
        if ("hide".equals(mode)) return true;
        if ("show".equals(mode)) return false;
        return snap != null && snap.optBoolean("privacyMasked", false);
    }

    public static String formatRupiah(double amount, boolean masked) {
        if (masked) return "Rp ••••••";
        long rounded = Math.round(amount);
        DecimalFormatSymbols syms = new DecimalFormatSymbols(Locale.US);
        syms.setGroupingSeparator('.');
        DecimalFormat df = new DecimalFormat("#,##0", syms);
        if (rounded < 0) {
            return "-Rp " + df.format(Math.abs(rounded));
        }
        return "Rp " + df.format(rounded);
    }

    public static String formatSignedRupiah(String type, double amount, boolean masked) {
        if (masked) return "Rp ••••••";
        String base = formatRupiah(Math.abs(amount), false);
        if ("income".equals(type)) return "+" + base;
        if ("expense".equals(type)) return "-" + base;
        return base;
    }

    public static String formatShortDate(String dateStr) {
        if (dateStr == null || dateStr.length() < 10) return "";
        String[] months = {"Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"};
        try {
            int m = Integer.parseInt(dateStr.substring(5, 7));
            int d = Integer.parseInt(dateStr.substring(8, 10));
            String mLabel = (m >= 1 && m <= 12) ? months[m - 1] : dateStr.substring(5, 7);
            return String.format(Locale.US, "%02d %s", d, mLabel);
        } catch (Exception e) {
            return dateStr;
        }
    }

    public static String formatTxDisplayLabel(JSONObject tx) {
        if (tx == null) return "Transaksi";
        String type = tx.optString("type", "expense");
        String catName = tx.optString("categoryName", "transfer".equals(type) ? "Transfer" : "Transaksi");
        String subcat = tx.optString("subcategory", "").trim();
        String note = tx.optString("note", "").trim();
        if (!note.isEmpty()) {
            return note.split("\\r?\\n")[0].trim();
        }
        if ("transfer".equals(type)) {
            String fromAcc = tx.optString("accountName", "").trim();
            String toAcc = tx.optString("toAccountName", "").trim();
            if (!fromAcc.isEmpty() || !toAcc.isEmpty()) {
                return "Transfer: " + fromAcc + " → " + toAcc;
            }
            return "Transfer";
        }
        return subcat.isEmpty() ? catName : (catName + " • " + subcat);
    }

    public static void applySyncStatusBanner(
            Context context,
            RemoteViews views,
            int appWidgetId,
            int bannerId,
            int textId,
            boolean isDark,
            int piOffset
    ) {
        if (views == null) return;
        String state = getSyncState(context);
        int pendingCount = getPendingCloudCount(context);

        boolean isError = "need_login".equals(state) || "error".equals(state);
        boolean isWarn = "need_pin".equals(state) || "no_network".equals(state) || (!isError && pendingCount > 0);
        if (!isError && !isWarn) {
            views.setViewVisibility(bannerId, View.GONE);
            return;
        }

        String msg;
        boolean openSettings = false;
        if ("need_login".equals(state)) {
            msg = "Login Google terputus • Ketuk untuk login";
            openSettings = true;
        } else if ("error".equals(state)) {
            msg = pendingCount > 0
                    ? ("Sinkronisasi gagal • " + pendingCount + " transaksi tertunda")
                    : "Sinkronisasi gagal • Ketuk untuk coba lagi";
        } else if ("need_pin".equals(state)) {
            msg = "PIN enkripsi Drive belum diatur • Ketuk untuk atur";
            openSettings = true;
        } else if ("no_network".equals(state)) {
            msg = pendingCount > 0
                    ? ("Offline • " + pendingCount + " transaksi menunggu sinkron")
                    : "Offline • Menampilkan data lokal terakhir";
        } else {
            msg = pendingCount + " transaksi menunggu sinkron Cloud";
        }

        int bgRes;
        int textColor;
        if (isError) {
            bgRes = isDark ? R.drawable.widget_status_banner_err_dark : R.drawable.widget_status_banner_err_light;
            textColor = isDark ? 0xFFFECDD3 : 0xFF9F1239;
        } else {
            bgRes = isDark ? R.drawable.widget_status_banner_warn_dark : R.drawable.widget_status_banner_warn_light;
            textColor = isDark ? 0xFFFDE68A : 0xFF92400E;
        }

        views.setViewVisibility(bannerId, View.VISIBLE);
        views.setInt(bannerId, "setBackgroundResource", bgRes);
        views.setTextViewText(textId, msg);
        views.setTextColor(textId, textColor);
        if (openSettings) {
            views.setOnClickPendingIntent(bannerId,
                    FinTrackSummaryWidgetProvider.createTabIntent(context, appWidgetId, piOffset, "settings"));
        } else {
            views.setOnClickPendingIntent(bannerId,
                    FinTrackSummaryWidgetProvider.createCloudSyncIntent(context, appWidgetId, piOffset));
        }
    }

    public static void refreshAllWidgets(Context context) {
        Context appCtx = context.getApplicationContext();
        AppWidgetManager mgr = AppWidgetManager.getInstance(appCtx);

        ComponentName[] providers = new ComponentName[]{
                new ComponentName(appCtx, FinTrackSummaryWidgetProvider.class),
                new ComponentName(appCtx, FinTrackTransactionsWidgetProvider.class),
                new ComponentName(appCtx, FinTrackAnalysisWidgetProvider.class),
                new ComponentName(appCtx, FinTrackQuickAddWidgetProvider.class)
        };

        for (ComponentName cn : providers) {
            int[] ids = mgr.getAppWidgetIds(cn);
            if (ids != null && ids.length > 0) {
                if (FinTrackTransactionsWidgetProvider.class.getName().equals(cn.getClassName())) {
                    mgr.notifyAppWidgetViewDataChanged(ids, R.id.widget_tx_list);
                }
                Intent intent = new Intent(appCtx, getProviderClass(cn.getClassName()));
                intent.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
                intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
                appCtx.sendBroadcast(intent);
            }
        }
    }

    private static Class<?> getProviderClass(String className) {
        if (FinTrackTransactionsWidgetProvider.class.getName().equals(className)) {
            return FinTrackTransactionsWidgetProvider.class;
        }
        if (FinTrackAnalysisWidgetProvider.class.getName().equals(className)) {
            return FinTrackAnalysisWidgetProvider.class;
        }
        if (FinTrackQuickAddWidgetProvider.class.getName().equals(className)) {
            return FinTrackQuickAddWidgetProvider.class;
        }
        return FinTrackSummaryWidgetProvider.class;
    }
}
