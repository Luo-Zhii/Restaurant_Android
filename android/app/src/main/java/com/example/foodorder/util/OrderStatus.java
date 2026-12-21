package com.example.foodorder.util;

import android.widget.TextView;

import androidx.core.content.ContextCompat;

import com.example.foodorder.R;

/** Chữ và màu hiển thị cho từng trạng thái đơn */
public final class OrderStatus {

    private OrderStatus() {
    }

    public static String label(String status) {
        if ("PENDING".equals(status)) return "Chờ xác nhận";
        if ("COOKING".equals(status)) return "Đang nấu";
        if ("DONE".equals(status)) return "Hoàn thành";
        if ("CANCELLED".equals(status)) return "Đã hủy";
        if ("REJECTED".equals(status)) return "Bếp từ chối";
        return status;
    }

    public static String description(String status) {
        if ("PENDING".equals(status)) return "Bếp chưa nhận đơn. Bạn vẫn có thể sửa số lượng hoặc hủy đơn.";
        if ("COOKING".equals(status)) return "Bếp đã nhận đơn và đang chế biến món cho bạn.";
        if ("DONE".equals(status)) return "Món đã xong, nhân viên sẽ mang ra bàn ngay.";
        if ("CANCELLED".equals(status)) return "Bạn đã hủy đơn này.";
        if ("REJECTED".equals(status)) return "Rất tiếc, bếp không thể làm đơn này.";
        return "";
    }

    public static int colorRes(String status) {
        if ("PENDING".equals(status)) return R.color.status_pending;
        if ("COOKING".equals(status)) return R.color.status_cooking;
        if ("DONE".equals(status)) return R.color.status_done;
        if ("REJECTED".equals(status)) return R.color.status_rejected;
        return R.color.status_cancelled;
    }

    /** Hiện trạng thái thành nhãn bo tròn có màu (TextView phải dùng nền @drawable/bg_pill) */
    public static void applyTo(TextView view, String status) {
        view.setText(label(status));
        int color = ContextCompat.getColor(view.getContext(), colorRes(status));
        view.getBackground().mutate().setTint(color);
    }
}