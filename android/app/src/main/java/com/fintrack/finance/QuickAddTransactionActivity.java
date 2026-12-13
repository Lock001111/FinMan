package com.fintrack.finance;

import android.graphics.Color;
import android.os.Bundle;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.View;
import android.view.WindowManager;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.RadioGroup;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;
import androidx.appcompat.app.AppCompatActivity;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

public class QuickAddTransactionActivity extends AppCompatActivity {

    private JSONObject snapshot;
    private RadioGroup rgType;
    private EditText etAmount;
    private Spinner spinnerAccount;
    private Spinner spinnerToAccount;
    private Spinner spinnerCategory;
    private Spinner spinnerSubcategory;
    private EditText etNote;
    private LinearLayout toAccountWrap;
    private LinearLayout catWrap;
    private TextView lblAccount;

    private final List<JSONObject> accountItems = new ArrayList<>();
    private final List<JSONObject> allCategoryItems = new ArrayList<>();
    private final List<JSONObject> visibleCategoryItems = new ArrayList<>();
    private final List<String> visibleSubcategories = new ArrayList<>();

    private String currentType = "expense";
    private boolean isFormattingAmount = false;
    private String pendingProgrammaticSubcat = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_quick_add);
        if (getWindow() != null) {
            getWindow().setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT);
            getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        }

        snapshot = WidgetDataStore.loadSnapshot(this);

        rgType = findViewById(R.id.qa_rg_type);
        etAmount = findViewById(R.id.qa_et_amount);
        spinnerAccount = findViewById(R.id.qa_spinner_account);
        spinnerToAccount = findViewById(R.id.qa_spinner_to_account);
        spinnerCategory = findViewById(R.id.qa_spinner_category);
        spinnerSubcategory = findViewById(R.id.qa_spinner_subcategory);
        etNote = findViewById(R.id.qa_et_note);
        toAccountWrap = findViewById(R.id.qa_to_account_wrap);
        catWrap = findViewById(R.id.qa_cat_wrap);
        lblAccount = findViewById(R.id.qa_lbl_account);

        loadSnapshotLists();
        setupQuickTemplates();
        setupAmountFormatter();
        setupListeners();
        applyTypeState("expense", true);
    }

    private void loadSnapshotLists() {
        accountItems.clear();
        JSONArray accs = snapshot.optJSONArray("accounts");
        if (accs != null) {
            for (int i = 0; i < accs.length(); i++) {
                JSONObject a = accs.optJSONObject(i);
                if (a != null && !a.optBoolean("isArchived", false)) {
                    accountItems.add(a);
                }
            }
        }
        List<String> accLabels = new ArrayList<>();
        if (accountItems.isEmpty()) {
            accLabels.add("Buka FinTrack dulu untuk muat rekening");
        } else {
            for (JSONObject a : accountItems) {
                accLabels.add(a.optString("name", "Rekening"));
            }
        }
        ArrayAdapter<String> accAdapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, accLabels);
        accAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinnerAccount.setAdapter(accAdapter);

        ArrayAdapter<String> toAccAdapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, accLabels);
        toAccAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinnerToAccount.setAdapter(toAccAdapter);

        allCategoryItems.clear();
        JSONArray cats = snapshot.optJSONArray("categories");
        if (cats != null) {
            for (int i = 0; i < cats.length(); i++) {
                JSONObject c = cats.optJSONObject(i);
                if (c != null) allCategoryItems.add(c);
            }
        }
    }

    private void setupQuickTemplates() {
        LinearLayout section = findViewById(R.id.qa_templates_section);
        LinearLayout container = findViewById(R.id.qa_templates_container);
        JSONArray tpls = snapshot.optJSONArray("quickTemplates");
        if (tpls == null || tpls.length() == 0) {
            section.setVisibility(View.GONE);
            return;
        }
        section.setVisibility(View.VISIBLE);
        container.removeAllViews();
        int cap = Math.min(8, tpls.length());
        for (int i = 0; i < cap; i++) {
            JSONObject tpl = tpls.optJSONObject(i);
            if (tpl == null) continue;
            TextView chip = new TextView(this);
            chip.setText(tpl.optString("name", "Template"));
            chip.setTextSize(11f);
            chip.setTextColor(Color.parseColor("#064E3B"));
            chip.setBackgroundResource(R.drawable.widget_chip_bg);
            chip.setPadding(24, 12, 24, 12);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
            );
            lp.setMargins(0, 0, 12, 0);
            chip.setLayoutParams(lp);
            chip.setOnClickListener(v -> applyTemplate(tpl));
            container.addView(chip);
        }
    }

    private void applyTemplate(JSONObject tpl) {
        String type = tpl.optString("type", "expense");
        if ("income".equals(type)) {
            rgType.check(R.id.qa_rb_income);
        } else if ("transfer".equals(type)) {
            rgType.check(R.id.qa_rb_transfer);
        } else {
            rgType.check(R.id.qa_rb_expense);
        }
        applyTypeState(type, false);

        double amt = tpl.optDouble("amount", 0d);
        if (amt > 0d) {
            etAmount.setText(formatDots(Math.round(amt)));
        }

        selectSpinnerById(spinnerAccount, accountItems, tpl.optString("accountId", ""));
        if ("transfer".equals(type)) {
            selectSpinnerById(spinnerToAccount, accountItems, tpl.optString("toAccountId", ""));
        } else {
            pendingProgrammaticSubcat = tpl.optString("subcategory", "");
            selectSpinnerById(spinnerCategory, visibleCategoryItems, tpl.optString("categoryId", ""));
            populateSubcategories();
        }
        String note = tpl.optString("note", "");
        if (!note.isEmpty()) etNote.setText(note);
        else etNote.setText(tpl.optString("name", ""));
    }

    private void setupAmountFormatter() {
        etAmount.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {}

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {}

            @Override
            public void afterTextChanged(Editable s) {
                if (isFormattingAmount) return;
                String raw = s.toString().replaceAll("\\D", "");
                if (raw.length() > 13) raw = raw.substring(0, 13);
                String formatted = raw.isEmpty() ? "" : formatDots(Long.parseLong(raw));
                if (!formatted.equals(s.toString())) {
                    isFormattingAmount = true;
                    s.replace(0, s.length(), formatted);
                    isFormattingAmount = false;
                }
            }
        });
    }

    private String formatDots(long val) {
        DecimalFormatSymbols syms = new DecimalFormatSymbols(Locale.US);
        syms.setGroupingSeparator('.');
        return new DecimalFormat("#,##0", syms).format(val);
    }

    private void setupListeners() {
        rgType.setOnCheckedChangeListener((group, checkedId) -> {
            String nextType = checkedId == R.id.qa_rb_income ? "income"
                    : (checkedId == R.id.qa_rb_transfer ? "transfer" : "expense");
            applyTypeState(nextType, true);
        });

        spinnerCategory.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                populateSubcategories();
            }

            @Override
            public void onNothingSelected(AdapterView<?> parent) {}
        });

        Button btnClose = findViewById(R.id.qa_btn_close);
        Button btnCancel = findViewById(R.id.qa_btn_cancel);
        Button btnSave = findViewById(R.id.qa_btn_save);

        View.OnClickListener closeHandler = v -> closeHeadless();
        btnClose.setOnClickListener(closeHandler);
        btnCancel.setOnClickListener(closeHandler);
        btnSave.setOnClickListener(v -> saveQuickTransaction());
    }

    private void applyTypeState(String type, boolean applyDefaults) {
        currentType = type;
        boolean isTransfer = "transfer".equals(type);
        toAccountWrap.setVisibility(isTransfer ? View.VISIBLE : View.GONE);
        catWrap.setVisibility(isTransfer ? View.GONE : View.VISIBLE);
        lblAccount.setText(isTransfer ? "Rekening Asal (Dari)" : "Rekening / Sumber Dana");

        if (!isTransfer) {
            visibleCategoryItems.clear();
            for (JSONObject c : allCategoryItems) {
                if (type.equals(c.optString("type", "expense"))) {
                    visibleCategoryItems.add(c);
                }
            }
            List<String> catLabels = new ArrayList<>();
            if (visibleCategoryItems.isEmpty()) {
                catLabels.add("Lainnya");
            } else {
                for (JSONObject c : visibleCategoryItems) {
                    catLabels.add(c.optString("name", "Kategori"));
                }
            }
            ArrayAdapter<String> catAdapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, catLabels);
            catAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
            spinnerCategory.setAdapter(catAdapter);
        }

        if (applyDefaults) {
            JSONObject prefs = snapshot.optJSONObject("txPreferences");
            if (prefs != null) {
                if (isTransfer) {
                    selectSpinnerById(spinnerAccount, accountItems, prefs.optString("defaultTransferFromAccountId", ""));
                    selectSpinnerById(spinnerToAccount, accountItems, prefs.optString("defaultTransferToAccountId", ""));
                } else if ("income".equals(type)) {
                    selectSpinnerById(spinnerAccount, accountItems, prefs.optString("defaultIncomeAccountId", ""));
                    selectSpinnerById(spinnerCategory, visibleCategoryItems, prefs.optString("defaultIncomeCategoryId", ""));
                } else {
                    selectSpinnerById(spinnerAccount, accountItems, prefs.optString("defaultAccountId", ""));
                    selectSpinnerById(spinnerCategory, visibleCategoryItems, prefs.optString("defaultCategoryId", ""));
                }
            }
            if (isTransfer && accountItems.size() > 1 && spinnerAccount.getSelectedItemPosition() == spinnerToAccount.getSelectedItemPosition()) {
                int nextIdx = (spinnerAccount.getSelectedItemPosition() + 1) % accountItems.size();
                spinnerToAccount.setSelection(nextIdx);
            }
        }
        if (!isTransfer) {
            populateSubcategories();
        }
    }

    private void populateSubcategories() {
        visibleSubcategories.clear();
        visibleSubcategories.add("Tanpa Subkategori");
        int pos = spinnerCategory.getSelectedItemPosition();
        if (pos >= 0 && pos < visibleCategoryItems.size()) {
            JSONObject cat = visibleCategoryItems.get(pos);
            JSONArray subs = cat.optJSONArray("subcategories");
            if (subs != null) {
                for (int i = 0; i < subs.length(); i++) {
                    String s = subs.optString(i, "").trim();
                    if (!s.isEmpty()) visibleSubcategories.add(s);
                }
            }
        }
        ArrayAdapter<String> subAdapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, visibleSubcategories);
        subAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinnerSubcategory.setAdapter(subAdapter);

        if (pendingProgrammaticSubcat != null && !pendingProgrammaticSubcat.isEmpty()) {
            for (int i = 0; i < visibleSubcategories.size(); i++) {
                if (pendingProgrammaticSubcat.equalsIgnoreCase(visibleSubcategories.get(i))) {
                    spinnerSubcategory.setSelection(i);
                    break;
                }
            }
            pendingProgrammaticSubcat = null;
        }
    }

    private void selectSpinnerById(Spinner spinner, List<JSONObject> list, String targetId) {
        if (targetId == null || targetId.isEmpty() || list.isEmpty()) return;
        for (int i = 0; i < list.size(); i++) {
            if (targetId.equals(list.get(i).optString("id", ""))) {
                spinner.setSelection(i);
                return;
            }
        }
    }

    private void saveQuickTransaction() {
        if (accountItems.isEmpty()) {
            Toast.makeText(this, "Buka FinTrack terlebih dahulu untuk inisialisasi rekening.", Toast.LENGTH_LONG).show();
            return;
        }
        String rawDigits = etAmount.getText().toString().replaceAll("\\D", "");
        double amount = rawDigits.isEmpty() ? 0d : Double.parseDouble(rawDigits);
        if (amount <= 0d) {
            Toast.makeText(this, "Masukkan nominal lebih dari Rp 0.", Toast.LENGTH_SHORT).show();
            etAmount.requestFocus();
            return;
        }

        int accPos = spinnerAccount.getSelectedItemPosition();
        JSONObject fromAcc = (accPos >= 0 && accPos < accountItems.size()) ? accountItems.get(accPos) : accountItems.get(0);
        String accountId = fromAcc.optString("id", "");
        String accountName = fromAcc.optString("name", "");

        String toAccountId = null;
        String toAccountName = "";
        String categoryId = "";
        String categoryName = "";
        String subcategory = "";

        if ("transfer".equals(currentType)) {
            int toPos = spinnerToAccount.getSelectedItemPosition();
            if (toPos < 0 || toPos >= accountItems.size()) {
                Toast.makeText(this, "Pilih rekening tujuan transfer.", Toast.LENGTH_SHORT).show();
                return;
            }
            JSONObject toAcc = accountItems.get(toPos);
            toAccountId = toAcc.optString("id", "");
            toAccountName = toAcc.optString("name", "");
            if (accountId.equals(toAccountId)) {
                Toast.makeText(this, "Rekening asal dan tujuan transfer tidak boleh sama.", Toast.LENGTH_SHORT).show();
                return;
            }
        } else {
            int catPos = spinnerCategory.getSelectedItemPosition();
            if (catPos >= 0 && catPos < visibleCategoryItems.size()) {
                JSONObject cat = visibleCategoryItems.get(catPos);
                categoryId = cat.optString("id", "");
                categoryName = cat.optString("name", "");
            } else {
                Toast.makeText(this, "Kategori belum tersedia. Buka FinTrack sekali terlebih dahulu.", Toast.LENGTH_SHORT).show();
                return;
            }
            int subPos = spinnerSubcategory.getSelectedItemPosition();
            if (subPos > 0 && subPos < visibleSubcategories.size()) {
                subcategory = visibleSubcategories.get(subPos);
            }
        }

        String note = etNote.getText().toString().trim();
        long nowMs = System.currentTimeMillis();
        String txId = "tx-w-" + nowMs;
        String todayStr = WidgetDataStore.getTodayLocalDateStr();

        JSONObject txObj = new JSONObject();
        try {
            txObj.put("id", txId);
            txObj.put("widgetTxId", txId);
            txObj.put("type", currentType);
            txObj.put("amount", amount);
            txObj.put("adminFee", 0);
            txObj.put("date", todayStr);
            txObj.put("accountId", accountId);
            txObj.put("toAccountId", toAccountId != null ? toAccountId : JSONObject.NULL);
            txObj.put("categoryId", categoryId);
            txObj.put("subcategory", subcategory);
            JSONArray tags = new JSONArray();
            tags.put("Widget");
            txObj.put("tags", tags);
            txObj.put("note", note);
        } catch (Exception ignored) {}

        WidgetDataStore.enqueuePendingTransaction(this, txObj, accountName, toAccountName, categoryName);
        Toast.makeText(getApplicationContext(), "Transaksi dicatat ke FinTrack", Toast.LENGTH_SHORT).show();
        closeHeadless();
    }

    private void closeHeadless() {
        finishAndRemoveTask();
    }
}
