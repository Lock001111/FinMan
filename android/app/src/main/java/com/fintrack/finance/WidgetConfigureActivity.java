package com.fintrack.finance;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.RadioGroup;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import org.json.JSONObject;

public class WidgetConfigureActivity extends AppCompatActivity {
    public static final String EXTRA_WIDGET_TYPE = "com.fintrack.finance.EXTRA_WIDGET_TYPE";

    private int appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID;
    private String widgetType = "summary";

    private CheckBox chkSummary;
    private CheckBox chkCash;
    private CheckBox chkToday;
    private CheckBox chkTransactions;
    private CheckBox chkAnalysis;
    private RadioGroup rgTxFilter;
    private Spinner spinnerLimit;
    private RadioGroup rgTheme;
    private RadioGroup rgPrivacy;

    private static final int[] LIMIT_VALUES = {3, 5, 7, 10, 15};

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), true);
        getWindow().setStatusBarColor(Color.parseColor("#F8FAFC"));
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(true);
        }

        setResult(RESULT_CANCELED);
        setContentView(R.layout.activity_widget_configure);

        View rootView = findViewById(R.id.config_scroll_root);
        if (rootView != null) {
            final int extraHorizontal = Math.round(8f * getResources().getDisplayMetrics().density);
            final int extraTop = Math.round(4f * getResources().getDisplayMetrics().density);
            final int extraBottom = Math.round(8f * getResources().getDisplayMetrics().density);
            ViewCompat.setOnApplyWindowInsetsListener(rootView, (v, insets) -> {
                Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
                v.setPadding(
                        bars.left + extraHorizontal,
                        bars.top + extraTop,
                        bars.right + extraHorizontal,
                        bars.bottom + extraBottom
                );
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(rootView);
        }

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                closeConfiguratorHeadless();
            }
        });

        Intent intent = getIntent();
        if (intent != null) {
            appWidgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
            widgetType = intent.getStringExtra(EXTRA_WIDGET_TYPE);
        }

        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            closeConfiguratorHeadless();
            return;
        }

        AppWidgetManager mgr = AppWidgetManager.getInstance(this);
        if (widgetType == null || widgetType.trim().isEmpty()) {
            AppWidgetProviderInfo info = mgr.getAppWidgetInfo(appWidgetId);
            if (info != null && info.provider != null) {
                String clsName = info.provider.getClassName();
                if (FinTrackTransactionsWidgetProvider.class.getName().equals(clsName)) {
                    widgetType = "transactions";
                } else if (FinTrackAnalysisWidgetProvider.class.getName().equals(clsName)) {
                    widgetType = "analysis";
                } else {
                    widgetType = "summary";
                }
            } else {
                widgetType = "summary";
            }
        }

        TextView badge = findViewById(R.id.cfg_widget_type_badge);
        if ("transactions".equals(widgetType)) {
            badge.setText("Widget Daftar Transaksi Bulan Ini — sesuaikan bagian yang tampil");
        } else if ("analysis".equals(widgetType)) {
            badge.setText("Widget Analisa Transaksi — sesuaikan bagian yang tampil");
        } else {
            badge.setText("Widget Ringkasan Keuangan — sesuaikan bagian yang tampil");
        }

        chkSummary = findViewById(R.id.cfg_chk_summary);
        chkCash = findViewById(R.id.cfg_chk_cash);
        chkToday = findViewById(R.id.cfg_chk_today);
        chkTransactions = findViewById(R.id.cfg_chk_transactions);
        chkAnalysis = findViewById(R.id.cfg_chk_analysis);
        rgTxFilter = findViewById(R.id.cfg_rg_tx_filter);
        spinnerLimit = findViewById(R.id.cfg_spinner_limit);
        rgTheme = findViewById(R.id.cfg_rg_theme);
        rgPrivacy = findViewById(R.id.cfg_rg_privacy);

        String[] limitLabels = {"3 baris", "5 baris (Disarankan)", "7 baris", "10 baris", "15 baris"};
        ArrayAdapter<String> limitAdapter = new ArrayAdapter<>(this, R.layout.spinner_item_dark_text, limitLabels);
        limitAdapter.setDropDownViewResource(R.layout.spinner_dropdown_item_dark_text);
        spinnerLimit.setAdapter(limitAdapter);

        JSONObject cfg = WidgetDataStore.getWidgetConfig(this, appWidgetId, widgetType);
        chkSummary.setChecked(cfg.optBoolean("showSummary", "summary".equals(widgetType)));
        chkCash.setChecked(cfg.optBoolean("showCashBalance", "summary".equals(widgetType)));
        chkToday.setChecked(cfg.optBoolean("showTodaySpend", "summary".equals(widgetType)));
        chkTransactions.setChecked(cfg.optBoolean("showTransactions", "transactions".equals(widgetType)));
        chkAnalysis.setChecked(cfg.optBoolean("showAnalysis", "analysis".equals(widgetType)));

        String txFilter = cfg.optString("txFilter", "all");
        if ("expense".equals(txFilter)) {
            rgTxFilter.check(R.id.cfg_rb_tx_expense);
        } else if ("income".equals(txFilter)) {
            rgTxFilter.check(R.id.cfg_rb_tx_income);
        } else {
            rgTxFilter.check(R.id.cfg_rb_tx_all);
        }

        int maxItems = cfg.optInt("maxItems", 5);
        int selIdx = 1;
        for (int i = 0; i < LIMIT_VALUES.length; i++) {
            if (LIMIT_VALUES[i] == maxItems) {
                selIdx = i;
                break;
            }
        }
        spinnerLimit.setSelection(selIdx);

        String theme = cfg.optString("theme", "auto");
        if ("light".equals(theme)) {
            rgTheme.check(R.id.cfg_rb_theme_light);
        } else if ("dark".equals(theme)) {
            rgTheme.check(R.id.cfg_rb_theme_dark);
        } else {
            rgTheme.check(R.id.cfg_rb_theme_auto);
        }

        String priv = cfg.optString("privacyMask", "follow");
        if ("show".equals(priv)) {
            rgPrivacy.check(R.id.cfg_rb_priv_show);
        } else if ("hide".equals(priv)) {
            rgPrivacy.check(R.id.cfg_rb_priv_hide);
        } else {
            rgPrivacy.check(R.id.cfg_rb_priv_follow);
        }

        Button btnCancel = findViewById(R.id.cfg_btn_cancel);
        Button btnSave = findViewById(R.id.cfg_btn_save);
        btnCancel.setOnClickListener(v -> closeConfiguratorHeadless());
        btnSave.setOnClickListener(v -> saveAndApplyConfig());
    }

    private void saveAndApplyConfig() {
        boolean anyChecked = chkSummary.isChecked() || chkCash.isChecked() || chkToday.isChecked()
                || chkTransactions.isChecked() || chkAnalysis.isChecked();
        if (!anyChecked) {
            Toast.makeText(this, "Pilih minimal 1 bagian untuk ditampilkan di widget.", Toast.LENGTH_SHORT).show();
            return;
        }

        JSONObject cfg = new JSONObject();
        try {
            cfg.put("widgetType", widgetType);
            cfg.put("showSummary", chkSummary.isChecked());
            cfg.put("showCashBalance", chkCash.isChecked());
            cfg.put("showTodaySpend", chkToday.isChecked());
            cfg.put("showTransactions", chkTransactions.isChecked());
            cfg.put("showAnalysis", chkAnalysis.isChecked());

            int checkedTx = rgTxFilter.getCheckedRadioButtonId();
            cfg.put("txFilter", checkedTx == R.id.cfg_rb_tx_expense ? "expense"
                    : (checkedTx == R.id.cfg_rb_tx_income ? "income" : "all"));

            int limitIdx = Math.max(0, Math.min(LIMIT_VALUES.length - 1, spinnerLimit.getSelectedItemPosition()));
            cfg.put("maxItems", LIMIT_VALUES[limitIdx]);

            int checkedTheme = rgTheme.getCheckedRadioButtonId();
            cfg.put("theme", checkedTheme == R.id.cfg_rb_theme_light ? "light"
                    : (checkedTheme == R.id.cfg_rb_theme_dark ? "dark" : "auto"));

            int checkedPriv = rgPrivacy.getCheckedRadioButtonId();
            cfg.put("privacyMask", checkedPriv == R.id.cfg_rb_priv_show ? "show"
                    : (checkedPriv == R.id.cfg_rb_priv_hide ? "hide" : "follow"));
        } catch (Exception ignored) {}

        WidgetDataStore.saveWidgetConfig(this, appWidgetId, cfg);

        AppWidgetManager mgr = AppWidgetManager.getInstance(this);
        if ("transactions".equals(widgetType)) {
            FinTrackTransactionsWidgetProvider.updateAppWidget(this, mgr, appWidgetId);
        } else if ("analysis".equals(widgetType)) {
            FinTrackAnalysisWidgetProvider.updateAppWidget(this, mgr, appWidgetId);
        } else {
            FinTrackSummaryWidgetProvider.updateAppWidget(this, mgr, appWidgetId);
        }

        Intent resultValue = new Intent();
        resultValue.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        setResult(RESULT_OK, resultValue);
        closeConfiguratorHeadless();
    }

    private void closeConfiguratorHeadless() {
        finishAndRemoveTask();
    }
}
