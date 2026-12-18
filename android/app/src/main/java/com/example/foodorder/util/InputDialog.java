package com.example.foodorder.util;

import android.content.Context;
import android.view.LayoutInflater;
import android.view.View;
import android.widget.EditText;

import com.example.foodorder.R;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.google.android.material.textfield.TextInputLayout;

/** Hộp thoại có 1 ô nhập chữ: nhập mã bàn, mã PIN, tên danh mục, địa chỉ server... */
public final class InputDialog {

    public interface OnInput {
        void onInput(String text);
    }

    private InputDialog() {
    }

    public static void show(Context context, String title, String hint, String initialText,
                            int inputType, OnInput onInput) {
        View view = LayoutInflater.from(context).inflate(R.layout.dialog_input, null);
        TextInputLayout layout = view.findViewById(R.id.input_layout);
        EditText input = view.findViewById(R.id.input_text);

        layout.setHint(hint);
        input.setInputType(inputType);
        if (initialText != null) {
            input.setText(initialText);
            input.setSelection(initialText.length());
        }

        new MaterialAlertDialogBuilder(context)
                .setTitle(title)
                .setView(view)
                .setNegativeButton("Hủy", null)
                .setPositiveButton("OK", (dialog, which) -> onInput.onInput(input.getText().toString().trim()))
                .show();
        input.requestFocus();
    }
}