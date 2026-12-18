package com.example.foodorder.ui.customer;

import android.annotation.SuppressLint;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import com.example.foodorder.R;
import com.example.foodorder.data.model.OrderItem;
import com.example.foodorder.util.Formats;

import java.util.ArrayList;
import java.util.List;

/** Các món trong 1 đơn. Khi đơn còn chờ (editable) thì hiện nút - và + để sửa số lượng. */
public class OrderItemAdapter extends RecyclerView.Adapter<OrderItemAdapter.Holder> {

    public interface OnQuantityChange {
        void onChange(OrderItem item, int newQuantity);
    }

    private List<OrderItem> items = new ArrayList<>();
    private boolean editable;
    private final OnQuantityChange onQuantityChange;

    public OrderItemAdapter(OnQuantityChange onQuantityChange) {
        this.onQuantityChange = onQuantityChange;
    }

    @SuppressLint("NotifyDataSetChanged")
    public void setItems(List<OrderItem> items, boolean editable) {
        this.items = items;
        this.editable = editable;
        notifyDataSetChanged();
    }

    @NonNull
    @Override
    public Holder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View view = LayoutInflater.from(parent.getContext()).inflate(R.layout.item_order_item, parent, false);
        return new Holder(view);
    }

    @Override
    public void onBindViewHolder(@NonNull Holder holder, int position) {
        OrderItem item = items.get(position);
        holder.name.setText(item.foodName);
        holder.unitPrice.setText(Formats.money(item.unitPrice) + " / phần");
        holder.lineTotal.setText(Formats.money(item.getLineTotal()));

        // Món đã bị xóa khỏi thực đơn (foodId = null) thì không sửa được
        boolean canEdit = editable && item.foodId != null;
        holder.stepper.setVisibility(canEdit ? View.VISIBLE : View.GONE);
        holder.quantityLabel.setVisibility(canEdit ? View.GONE : View.VISIBLE);
        holder.quantityLabel.setText("x" + item.quantity);
        holder.quantity.setText(String.valueOf(item.quantity));

        holder.minus.setOnClickListener(v -> onQuantityChange.onChange(item, item.quantity - 1));
        holder.plus.setOnClickListener(v -> onQuantityChange.onChange(item, item.quantity + 1));
    }

    @Override
    public int getItemCount() {
        return items.size();
    }

    static class Holder extends RecyclerView.ViewHolder {
        final TextView name;
        final TextView unitPrice;
        final TextView lineTotal;
        final TextView quantityLabel;
        final TextView quantity;
        final View stepper;
        final View minus;
        final View plus;

        Holder(View view) {
            super(view);
            name = view.findViewById(R.id.item_name);
            unitPrice = view.findViewById(R.id.item_unit_price);
            lineTotal = view.findViewById(R.id.item_line_total);
            quantityLabel = view.findViewById(R.id.item_quantity_label);
            quantity = view.findViewById(R.id.text_quantity);
            stepper = view.findViewById(R.id.stepper);
            minus = view.findViewById(R.id.btn_minus);
            plus = view.findViewById(R.id.btn_plus);
        }
    }
}