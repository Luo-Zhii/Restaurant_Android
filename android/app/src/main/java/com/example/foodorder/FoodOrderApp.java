package com.example.foodorder;

import android.app.Application;

import com.example.foodorder.data.Session;

/** Chạy đầu tiên khi mở app: chuẩn bị nơi lưu dữ liệu nhỏ (SharedPreferences). */
public class FoodOrderApp extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        Session.init(this);
    }
}

