package com.example.foodorder.data.model;

import java.util.ArrayList;
import java.util.List;

/** Đơn gọi món. status: PENDING, COOKING, DONE, CANCELLED, REJECTED */
public class Order {
    public static final String PENDING = "PENDING";
    public static final String COOKING = "COOKING";

    public int id;
    public String status;
    public String note;
    public String kitchenNote;
    public long totalAmount;
    public String createdAt;
    public String updatedAt;
    public int tableId;
    public String tableName;
    public List<OrderItem> items = new ArrayList<>();

    /** Bếp chưa nhận đơn thì khách còn sửa / hủy được */
    public boolean isPending() {
        return PENDING.equals(status);
    }

    /** Đơn đã kết thúc (xong / hủy / bị từ chối), không cần tải lại nữa */
    public boolean isFinished() {
        return !PENDING.equals(status) && !COOKING.equals(status);
    }

    public int getTotalQuantity() {
        int total = 0;
        for (OrderItem item : items) total += item.quantity;
        return total;
    }

    /** Ví dụ: "2× Phở bò tái, 1× Trà đá" */
    public String getItemsSummary() {
        StringBuilder text = new StringBuilder();
        for (OrderItem item : items) {
            if (text.length() > 0) text.append(", ");
            text.append(item.quantity).append("× ").append(item.foodName);
        }
        return text.toString();
    }
}