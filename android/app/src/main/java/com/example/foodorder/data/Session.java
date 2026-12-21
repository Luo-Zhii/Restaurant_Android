package com.example.foodorder.data;

import android.content.Context;
import android.content.SharedPreferences;

import androidx.annotation.Nullable;

import com.example.foodorder.data.model.TableInfo;

import java.util.UUID;

/**
 * Lưu các thông tin nhỏ của app bằng SharedPreferences:
 * mã thiết bị, bàn đang ngồi, địa chỉ server. Mã PIN nhân viên chỉ giữ trong bộ nhớ.
 */
public final class Session {

    /**
     * Địa chỉ server lúc chưa quét QR. Lần đầu quét mã QR trên bàn (http://192.168.1.5:3000/order/?token=...),
     * app tự lưu địa chỉ thật lấy từ link. Muốn đổi bằng tay thì bấm nút "Máy chủ" ở màn hình đầu.
     */
    public static final String DEFAULT_SERVER_URL = "http://localhost:3000/";

    /** Quét QR xong có hiệu lực 4 tiếng, hết hạn thì phải quét lại (tránh gọi món khi đã rời quán) */
    private static final long TABLE_VALID_MS = 4 * 60 * 60 * 1000L;

    private static final String PREFS_NAME = "food_order";
    private static final String KEY_DEVICE_ID = "device_id";
    private static final String KEY_SERVER_URL = "server_url";
    private static final String KEY_TABLE_ID = "table_id";
    private static final String KEY_TABLE_NAME = "table_name";
    private static final String KEY_TABLE_TOKEN = "table_token";
    private static final String KEY_TABLE_SAVED_AT = "table_saved_at";

    private static SharedPreferences prefs;
    private static String staffPin;

    private Session() {
    }

    public static void init(Context context) {
        prefs = context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    /** Mã ngẫu nhiên tạo 1 lần cho mỗi điện thoại, dùng để biết "đơn của tôi" */
    public static String getDeviceId() {
        String id = prefs.getString(KEY_DEVICE_ID, null);
        if (id == null) {
            id = UUID.randomUUID().toString();
            prefs.edit().putString(KEY_DEVICE_ID, id).apply();
        }
        return id;
    }

    // Địa chỉ server

    public static String getServerUrl() {
        return prefs.getString(KEY_SERVER_URL, DEFAULT_SERVER_URL);
    }

    public static void setServerUrl(String url) {
        String clean = url.trim();
        if (!clean.endsWith("/")) clean = clean + "/";
        prefs.edit().putString(KEY_SERVER_URL, clean).apply();
    }

    // Bàn đang ngồi

    public static void saveTable(TableInfo table) {
        prefs.edit()
                .putInt(KEY_TABLE_ID, table.id)
                .putString(KEY_TABLE_NAME, table.name)
                .putString(KEY_TABLE_TOKEN, table.token)
                .putLong(KEY_TABLE_SAVED_AT, System.currentTimeMillis())
                .apply();
    }

    /** Trả về null nếu chưa quét QR hoặc đã quá 4 tiếng */
    @Nullable
    public static TableInfo getTable() {
        String token = prefs.getString(KEY_TABLE_TOKEN, null);
        long savedAt = prefs.getLong(KEY_TABLE_SAVED_AT, 0);
        if (token == null || System.currentTimeMillis() - savedAt > TABLE_VALID_MS) return null;

        TableInfo table = new TableInfo();
        table.id = prefs.getInt(KEY_TABLE_ID, 0);
        table.name = prefs.getString(KEY_TABLE_NAME, "");
        table.token = token;
        return table;
    }

    public static void clearTable() {
        prefs.edit()
                .remove(KEY_TABLE_ID)
                .remove(KEY_TABLE_NAME)
                .remove(KEY_TABLE_TOKEN)
                .remove(KEY_TABLE_SAVED_AT)
                .apply();
    }

    // Mã PIN nhân viên (không lưu, thoát app là nhân viên phải nhập lại)

    @Nullable
    public static String getStaffPin() {
        return staffPin;
    }

    public static void setStaffPin(@Nullable String pin) {
        staffPin = pin;
    }
}