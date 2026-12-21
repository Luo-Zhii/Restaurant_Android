package com.example.foodorder.data.api;

import java.util.ArrayList;
import java.util.List;

/**
 * Dữ liệu gửi lên khi đặt đơn (POST) hoặc sửa đơn (PUT).
 * Gson đổi thành JSON: {"tableToken":"K8SY3Y","deviceId":"...","note":"...","items":[{"foodId":1,"quantity":2}]}
 */
public class OrderRequest {
    public String tableToken;   // chỉ cần khi đặt đơn mới
    public String deviceId;
    public String note;
    public List<Item> items = new ArrayList<>();

    public static class Item {
        public int foodId;
        public int quantity;

        public Item(int foodId, int quantity) {
            this.foodId = foodId;
            this.quantity = quantity;
        }
    }
}