package com.example.foodorder.ui.customer;

import android.annotation.SuppressLint;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import com.example.foodorder.R;
import com.example.foodorder.data.Cart;
import com.example.foodorder.util.Formats;

import java.util.ArrayList;
import java.util.List;

/** Danh sách món trong giỏ, mỗi dòng có nút - và + */
public class CartAdapter extends RecyclerView.Adapter<CartAdapter.Holder> {

    public interface OnQuantityChange {
        void onChange(int foodId, int newQuantity);
    }

    private final List<Cart.Line> lines = new ArrayList<>();
    private final OnQuantityChange onQuantityChange;

    public CartAdapter(OnQuantityChange onQuantityChange) {
        this.onQuantityChange = onQuantityChange;
    }

    @SuppressLint("NotifyDataSetChanged")
    public void setLines(List<Cart.Line> newLines) {
        lines.clear();
        lines.addAll(newLines);
        notifyDataSetChanged();
    }

    @NonNull
    @Override
    public Holder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View view = LayoutInflater.from(parent.getContext()).inflate(R.layout.item_cart, parent, false);
        return new Holder(view);
    }

    @Override
    public void onBindViewHolder(@NonNull Holder holder, int position) {
        Cart.Line line = lines.get(position);
        holder.name.setText(line.food.name);
        holder.unitPrice.setText(Formats.money(line.food.price) + " / phần");
        holder.quantity.setText(String.valueOf(line.quantity));
        holder.lineTotal.setText(Formats.money(line.getTotal()));

        // Bớt về 0 là bỏ món khỏi giỏ
        holder.minus.setOnClickListener(v -> onQuantityChange.onChange(line.food.id, line.quantity - 1));
        holder.plus.setOnClickListener(v -> onQuantityChange.onChange(line.food.id, line.quantity + 1));
    }

    @Override
    public int getItemCount() {
        return lines.size();
    }

    static class Holder extends RecyclerView.ViewHolder {
        final TextView name;
        final TextView unitPrice;
        final TextView quantity;
        final TextView lineTotal;
        final View minus;
        final View plus;

        Holder(View view) {
            super(view);
            name = view.findViewById(R.id.item_name);
            unitPrice = view.findViewById(R.id.item_unit_price);
            quantity = view.findViewById(R.id.text_quantity);
            lineTotal = view.findViewById(R.id.item_line_total);
            minus = view.findViewById(R.id.btn_minus);
            plus = view.findViewById(R.id.btn_plus);
        }
    }
}