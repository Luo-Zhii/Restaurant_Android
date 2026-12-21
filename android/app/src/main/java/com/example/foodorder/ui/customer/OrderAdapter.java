package com.example.foodorder.ui.customer;

import android.annotation.SuppressLint;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import com.example.foodorder.R;
import com.example.foodorder.data.model.Order;
import com.example.foodorder.util.Formats;
import com.example.foodorder.util.OrderStatus;

import java.util.ArrayList;
import java.util.List;

/** Danh sách đơn đã đặt từ điện thoại */
public class OrderAdapter extends RecyclerView.Adapter<OrderAdapter.Holder> {

    public interface OnOrderClick {
        void onClick(Order order);
    }

    private final List<Order> orders = new ArrayList<>();
    private final OnOrderClick onOrderClick;

    public OrderAdapter(OnOrderClick onOrderClick) {
        this.onOrderClick = onOrderClick;
    }

    @SuppressLint("NotifyDataSetChanged")
    public void setOrders(List<Order> newOrders) {
        orders.clear();
        orders.addAll(newOrders);
        notifyDataSetChanged();
    }

    @NonNull
    @Override
    public Holder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View view = LayoutInflater.from(parent.getContext()).inflate(R.layout.item_order, parent, false);
        return new Holder(view);
    }

    @Override
    public void onBindViewHolder(@NonNull Holder holder, int position) {
        Order order = orders.get(position);
        holder.title.setText("Đơn #" + order.id);
        holder.info.setText(order.tableName + " · " + Formats.time(order.createdAt));
        holder.items.setText(order.getItemsSummary());
        holder.total.setText(Formats.money(order.totalAmount));
        OrderStatus.applyTo(holder.status, order.status);
        holder.itemView.setOnClickListener(v -> onOrderClick.onClick(order));
    }

    @Override
    public int getItemCount() {
        return orders.size();
    }

    static class Holder extends RecyclerView.ViewHolder {
        final TextView title;
        final TextView status;
        final TextView info;
        final TextView items;
        final TextView total;

        Holder(View view) {
            super(view);
            title = view.findViewById(R.id.order_title);
            status = view.findViewById(R.id.order_status);
            info = view.findViewById(R.id.order_info);
            items = view.findViewById(R.id.order_items);
            total = view.findViewById(R.id.order_total);
        }
    }
}