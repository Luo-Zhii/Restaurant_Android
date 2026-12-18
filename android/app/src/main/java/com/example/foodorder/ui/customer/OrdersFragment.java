package com.example.foodorder.ui.customer;

import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.fragment.app.Fragment;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;

import com.example.foodorder.R;
import com.example.foodorder.data.Session;
import com.example.foodorder.data.api.ApiCallback;
import com.example.foodorder.data.api.ApiClient;
import com.example.foodorder.data.model.Order;

import java.util.List;

/** Tab Đơn của tôi */
public class OrdersFragment extends Fragment {

    private static final long REFRESH_MS = 5000; //tự tải lại mỗi 5 giây để thấy bếp cập nhật trạng thái

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable autoRefresh = new Runnable() {
        @Override
        public void run() {
            loadOrders();
            handler.postDelayed(this, REFRESH_MS);
        }
    };

    private OrderAdapter adapter;
    private SwipeRefreshLayout swipeRefresh;
    private TextView emptyText;

    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container,
                             @Nullable Bundle savedInstanceState) {
        return inflater.inflate(R.layout.fragment_orders, container, false);
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        swipeRefresh = view.findViewById(R.id.swipe_refresh);
        emptyText = view.findViewById(R.id.empty_text);

        adapter = new OrderAdapter(order -> {
            Intent intent = new Intent(requireContext(), OrderDetailActivity.class);
            intent.putExtra(OrderDetailActivity.EXTRA_ORDER_ID, order.id);
            startActivity(intent);
        });
        RecyclerView recycler = view.findViewById(R.id.recycler);
        recycler.setLayoutManager(new LinearLayoutManager(requireContext()));
        recycler.setAdapter(adapter);

        swipeRefresh.setOnRefreshListener(this::loadOrders);
    }

    // Chỉ tự tải lại khi tab đang hiện trên màn hình
    @Override
    public void onResume() {
        super.onResume();
        if (adapter.getItemCount() == 0) swipeRefresh.setRefreshing(true);
        handler.post(autoRefresh);
    }

    @Override
    public void onPause() {
        super.onPause();
        handler.removeCallbacks(autoRefresh);
    }

    private void loadOrders() {
        ApiClient.get().getMyOrders(Session.getDeviceId()).enqueue(new ApiCallback<List<Order>>(getViewLifecycleOwner()) {
            @Override
            protected void onSuccess(List<Order> orders) {
                swipeRefresh.setRefreshing(false);
                adapter.setOrders(orders);
                emptyText.setText("Bạn chưa đặt đơn nào.\nMời chọn món ở tab Thực đơn!");
                emptyText.setVisibility(orders.isEmpty() ? View.VISIBLE : View.GONE);
            }

            @Override
            protected void onError(String message) {
                swipeRefresh.setRefreshing(false);
                if (adapter.getItemCount() == 0) {
                    emptyText.setText(message);
                    emptyText.setVisibility(View.VISIBLE);
                }
            }
        });
    }
}