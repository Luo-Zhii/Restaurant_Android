package com.example.foodorder.data;

import com.example.foodorder.data.model.Food;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Giỏ hàng, giữ trong bộ nhớ. Dùng: Cart.get().add(food, 1) */
public final class Cart {

    public static final int MAX_QUANTITY = 99;

    /** Báo cho màn hình biết giỏ vừa thay đổi (để cập nhật số trên biểu tượng giỏ hàng) */
    public interface Listener {
        void onCartChanged();
    }

    /** Một dòng trong giỏ: món + số lượng */
    public static class Line {
        public final Food food;
        public int quantity;

        Line(Food food, int quantity) {
            this.food = food;
            this.quantity = quantity;
        }

        public long getTotal() {
            return (long) food.price * quantity;
        }
    }

    private static final Cart INSTANCE = new Cart();

    private final Map<Integer, Line> lines = new LinkedHashMap<>();
    private String note = "";
    private Listener listener;

    private Cart() {
    }

    public static Cart get() {
        return INSTANCE;
    }

    public void setListener(Listener listener) {
        this.listener = listener;
    }

    public void removeListener(Listener listener) {
        if (this.listener == listener) this.listener = null;
    }

    public void add(Food food, int quantity) {
        Line line = lines.get(food.id);
        if (line == null) {
            lines.put(food.id, new Line(food, Math.min(quantity, MAX_QUANTITY)));
        } else {
            line.quantity = Math.min(line.quantity + quantity, MAX_QUANTITY);
        }
        notifyChanged();
    }

    /** Đặt lại số lượng, nhỏ hơn 1 thì bỏ món khỏi giỏ */
    public void setQuantity(int foodId, int quantity) {
        if (quantity <= 0) {
            lines.remove(foodId);
        } else {
            Line line = lines.get(foodId);
            if (line != null) line.quantity = Math.min(quantity, MAX_QUANTITY);
        }
        notifyChanged();
    }

    public int getQuantity(int foodId) {
        Line line = lines.get(foodId);
        return line == null ? 0 : line.quantity;
    }

    public List<Line> getLines() {
        return new ArrayList<>(lines.values());
    }

    public int getTotalQuantity() {
        int total = 0;
        for (Line line : lines.values()) total += line.quantity;
        return total;
    }

    public long getTotalAmount() {
        long total = 0;
        for (Line line : lines.values()) total += line.getTotal();
        return total;
    }

    public boolean isEmpty() {
        return lines.isEmpty();
    }

    public String getNote() {
        return note;
    }

    public void setNote(String note) {
        this.note = note == null ? "" : note;
    }

    public void clear() {
        lines.clear();
        note = "";
        notifyChanged();
    }

    private void notifyChanged() {
        if (listener != null) listener.onCartChanged();
    }
}