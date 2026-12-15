package com.fintrack.finance;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.CompoundButton;
import android.widget.ImageView;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.appcompat.content.res.AppCompatResources;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.core.widget.CompoundButtonCompat;
import org.json.JSONObject;

public class WidgetConfigureActivity extends AppCompatActivity {
    public static final String EXTRA_WIDGET_TYPE = "com.fintrack.finance.EXTRA_WIDGET_TYPE";

    private int appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID;
    private String widgetType = "summary";

    private View rootView;
    private TextView headerTitle;
    private TextView badgeView;
    private View cardSections;
    private View cardFilter;
    private View cardTheme;
    private View spinnerWrap;
    private ImageView spinnerArrow;
    private Button btnCancel;

    private CheckBox chkSummary;
    private CheckBox chkCash;
    private CheckBox chkToday;
    private CheckBox chkTransactions;
    private CheckBox chkAnalysis;
    private RadioGroup rgTxFilter;
    private Spinner spinnerLimit;
    private RadioGroup rgTheme;
    private RadioGroup rgPrivacy;

    private JSONObject cachedSnapshot;
    private boolean currentIsDark = false;
    private ArrayAdapter<String> limitAdapter;

    private static final int[] LIMIT_VALUES = {3, 5, 7, 10, 15};

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), true);

        setResult(RESULT_CANCELED);
        setContentView(R.layout.activity_widget_configure);

        rootView = findViewById(R.id.config_scroll_root);
        if (rootView != null) {
            final int extraHorizontal = dp(8);
            final int extraTop = dp(4);
            final int extraBottom = dp(8);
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

        headerTitle = findViewById(R.id.cfg_header_title);
        badgeView = findViewById(R.id.cfg_widget_type_badge);
        cardSections = findViewById(R.id.cfg_card_sections);
        cardFilter = findViewById(R.id.cfg_card_filter);
        cardTheme = findViewById(R.id.cfg_card_theme);
        spinnerWrap = findViewById(R.id.cfg_spinner_limit_wrap);
        spinnerArrow = findViewById(R.id.cfg_spinner_arrow);

        if ("transactions".equals(widgetType)) {
            badgeView.setText("Widget Daftar Transaksi Bulan Ini — sesuaikan bagian yang tampil");
        } else if ("analysis".equals(widgetType)) {
            badgeView.setText("Widget Analisa Transaksi — sesuaikan bagian yang tampil");
        } else {
            badgeView.setText("Widget Ringkasan Keuangan — sesuaikan bagian yang tampil");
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
        btnCancel = findViewById(R.id.cfg_btn_cancel);
        Button btnSave = findViewById(R.id.cfg_btn_save);

        String[] limitLabels = {"3 baris", "5 baris (Disarankan)", "7 baris", "10 baris", "15 baris"};
        limitAdapter = new ArrayAdapter<String>(this, R.layout.spinner_item_dark_text, limitLabels) {
            @NonNull
            @Override
            public View getView(int position, View convertView, @NonNull ViewGroup parent) {
                View view = super.getView(position, convertView, parent);
                TextView tv = view.findViewById(android.R.id.text1);
                if (tv != null) {
                    tv.setTextColor(currentIsDark ? Color.parseColor("#F8FAFC") : Color.parseColor("#0F172A"));
                    tv.setPadding(dp(12), dp(10), dp(8), dp(10));
                }
                return view;
            }

            @Override
            public View getDropDownView(int position, View convertView, @NonNull ViewGroup parent) {
                View row = convertView;
                if (row == null) {
                    row = LayoutInflater.from(getContext()).inflate(R.layout.spinner_dropdown_row, parent, false);
                }
                TextView tv = row.findViewById(R.id.spinner_row_text);
                TextView chk = row.findViewById(R.id.spinner_row_check);
                View divider = row.findViewById(R.id.spinner_row_divider);

                boolean isSelected = spinnerLimit != null && spinnerLimit.getSelectedItemPosition() == position;
                if (tv != null) {
                    tv.setText(getItem(position));
                    tv.setTextColor(currentIsDark
                            ? (isSelected ? Color.parseColor("#6EE7B7") : Color.parseColor("#F1F5F9"))
                            : (isSelected ? Color.parseColor("#047857") : Color.parseColor("#0F172A")));
                    tv.setTypeface(null, isSelected ? Typeface.BOLD : Typeface.NORMAL);
                }
                if (chk != null) {
                    chk.setVisibility(isSelected ? View.VISIBLE : View.GONE);
                    chk.setTextColor(currentIsDark ? Color.parseColor("#34D399") : Color.parseColor("#059669"));
                }
                if (divider != null) {
                    divider.setVisibility(position == getCount() - 1 ? View.GONE : View.VISIBLE);
                    divider.setBackgroundColor(currentIsDark ? Color.parseColor("#334155") : Color.parseColor("#E2E8F0"));
                }
                if (isSelected) {
                    row.setBackgroundColor(currentIsDark ? Color.parseColor("#064E3B") : Color.parseColor("#ECFDF5"));
                } else {
                    row.setBackgroundColor(currentIsDark ? Color.parseColor("#1E293B") : Color.parseColor("#FFFFFF"));
                }
                return row;
            }
        };
        spinnerLimit.setAdapter(limitAdapter);
        spinnerLimit.setDropDownVerticalOffset(dp(6));

        cachedSnapshot = WidgetDataStore.loadSnapshot(this);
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

        applyConfigureTheme(theme);

        rgTheme.setOnCheckedChangeListener((group, checkedId) -> {
            String nextTheme = checkedId == R.id.cfg_rb_theme_light ? "light"
                    : (checkedId == R.id.cfg_rb_theme_dark ? "dark" : "auto");
            applyConfigureTheme(nextTheme);
        });

        btnCancel.setOnClickListener(v -> closeConfiguratorHeadless());
        btnSave.setOnClickListener(v -> saveAndApplyConfig());
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void applyConfigureTheme(String themeChoice) {
        JSONObject previewCfg = new JSONObject();
        try {
            previewCfg.put("theme", themeChoice != null ? themeChoice : "auto");
        } catch (Exception ignored) {}
        boolean isDark = WidgetDataStore.resolveDarkTheme(this, previewCfg, cachedSnapshot);
        currentIsDark = isDark;

        int pageBg = isDark ? Color.parseColor("#020617") : Color.parseColor("#F8FAFC");
        int textPrimary = isDark ? Color.parseColor("#F8FAFC") : Color.parseColor("#0F172A");
        int textMuted = isDark ? Color.parseColor("#94A3B8") : Color.parseColor("#64748B");
        int textSubLabel = isDark ? Color.parseColor("#CBD5E1") : Color.parseColor("#334155");
        int sectionTitleColor = isDark ? Color.parseColor("#34D399") : Color.parseColor("#059669");
        int cardBgRes = isDark ? R.drawable.widget_bg_dark : R.drawable.widget_bg_light;

        getWindow().setStatusBarColor(pageBg);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(!isDark);
        }

        if (rootView != null) rootView.setBackgroundColor(pageBg);
        if (headerTitle != null) headerTitle.setTextColor(textPrimary);
        if (badgeView != null) badgeView.setTextColor(textMuted);

        if (cardSections != null) cardSections.setBackgroundResource(cardBgRes);
        if (cardFilter != null) cardFilter.setBackgroundResource(cardBgRes);
        if (cardTheme != null) cardTheme.setBackgroundResource(cardBgRes);

        int[] secTitleIds = {R.id.cfg_sec_title_sections, R.id.cfg_sec_title_filter, R.id.cfg_sec_title_theme};
        for (int id : secTitleIds) {
            TextView tv = findViewById(id);
            if (tv != null) tv.setTextColor(sectionTitleColor);
        }

        int[] subLabelIds = {R.id.cfg_lbl_tx_filter, R.id.cfg_lbl_limit, R.id.cfg_lbl_theme, R.id.cfg_lbl_privacy};
        for (int id : subLabelIds) {
            TextView tv = findViewById(id);
            if (tv != null) tv.setTextColor(textSubLabel);
        }

        ColorStateList tintList = AppCompatResources.getColorStateList(
                this,
                isDark ? R.color.btn_tint_selector_dark : R.color.btn_tint_selector
        );

        CompoundButton[] buttons = {
                chkSummary, chkCash, chkToday, chkTransactions, chkAnalysis,
                (RadioButton) findViewById(R.id.cfg_rb_tx_all),
                (RadioButton) findViewById(R.id.cfg_rb_tx_expense),
                (RadioButton) findViewById(R.id.cfg_rb_tx_income),
                (RadioButton) findViewById(R.id.cfg_rb_theme_auto),
                (RadioButton) findViewById(R.id.cfg_rb_theme_light),
                (RadioButton) findViewById(R.id.cfg_rb_theme_dark),
                (RadioButton) findViewById(R.id.cfg_rb_priv_follow),
                (RadioButton) findViewById(R.id.cfg_rb_priv_show),
                (RadioButton) findViewById(R.id.cfg_rb_priv_hide)
        };
        for (CompoundButton cb : buttons) {
            if (cb == null) continue;
            cb.setTextColor(textPrimary);
            if (tintList != null) {
                CompoundButtonCompat.setButtonTintList(cb, tintList);
            }
        }

        if (spinnerWrap != null) {
            spinnerWrap.setBackgroundResource(isDark ? R.drawable.spinner_box_dark : R.drawable.spinner_box_light);
        }
        if (spinnerArrow != null) {
            spinnerArrow.setColorFilter(isDark ? Color.parseColor("#94A3B8") : Color.parseColor("#64748B"));
        }
        if (spinnerLimit != null) {
            spinnerLimit.setPopupBackgroundResource(isDark ? R.drawable.spinner_popup_dark : R.drawable.spinner_popup_light);
        }
        if (limitAdapter != null) {
            limitAdapter.notifyDataSetChanged();
        }

        if (btnCancel != null) {
            btnCancel.setBackgroundResource(isDark ? R.drawable.widget_btn_outline_dark : R.drawable.widget_btn_outline);
            btnCancel.setTextColor(textPrimary);
        }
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
