package com.example.foodorder.util;

import android.text.Editable;
import android.text.TextWatcher;

/** TextWatcher interface theo dõi sự thay đổi nội dung văn bản thời gian thực */
/** TextWatcher rút gọn: chỉ cần viết hàm xử lý khi chữ thay đổi */
public class SimpleTextWatcher implements TextWatcher {

    public interface OnTextChanged {
        void onChanged(String text);
    }

    private final OnTextChanged onTextChanged;

    public SimpleTextWatcher(OnTextChanged onTextChanged) {
        this.onTextChanged = onTextChanged;
    }

    @Override
    public void beforeTextChanged(CharSequence s, int start, int count, int after) {
    }

    @Override
    public void onTextChanged(CharSequence s, int start, int before, int count) {
    }

    @Override
    public void afterTextChanged(Editable s) {
        onTextChanged.onChanged(s.toString());
    }
}