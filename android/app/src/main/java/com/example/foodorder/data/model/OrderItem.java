package com.example.foodorder.data.model;

/** Một dòng trong đơn: món nào, bao nhiêu phần, giá lúc đặt. */
public class OrderItem {
    public int id;
    public Integer foodId;   // null nếu món đã bị xóa khỏi thực đơn
    public String foodName;
    public int quantity;
    public int unitPrice;

    public long getLineTotal() {
        return (long) unitPrice * quantity;
    }

    /** Tạo bản sao để khách sửa số lượng mà chưa ảnh hưởng dữ liệu gốc */
    public OrderItem copy() {
        OrderItem item = new OrderItem();
        item.id = id;
        item.foodId = foodId;
        item.foodName = foodName;
        item.quantity = quantity;
        item.unitPrice = unitPrice;
        return item;
    }
}