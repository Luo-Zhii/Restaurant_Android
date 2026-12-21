package com.example.foodorder.ui.customer;

import android.annotation.SuppressLint;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.widget.EditText;
import android.widget.TextView;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;

import com.example.foodorder.R;
import com.example.foodorder.data.Cart;
import com.example.foodorder.data.Session;
import com.example.foodorder.data.api.ApiCallback;
import com.example.foodorder.data.api.ApiClient;
import com.example.foodorder.data.api.OrderRequest;
import com.example.foodorder.data.model.Order;
import com.example.foodorder.data.model.OrderItem;
import com.example.foodorder.util.Formats;
import com.example.foodorder.util.OrderStatus;
import com.example.foodorder.util.SimpleTextWatcher;
import com.google.android.material.appbar.MaterialToolbar;
import com.google.android.material.button.MaterialButton;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Chi tiết 1 đơn. Tự tải lại mỗi 5 giây để thấy trạng thái bếp cập nhật.
 * Khi đơn còn ở trạng thái "Chờ xác nhận": khách sửa số lượng, bỏ bớt món, sửa ghi chú hoặc hủy đơn.
 */
public class OrderDetailActivity extends AppCompatActivity {

    public static final String EXTRA_ORDER_ID = "order_id";
    private static final long REFRESH_MS = 5000;

    private int orderId;
    private Order order;                                      // dữ liệu mới nhất từ server
    private final List<OrderItem> editItems = new ArrayList<>(); // bản sao để khách sửa
    private boolean dirty = false;                            // khách đã sửa mà chưa lưu

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable autoRefresh = new Runnable() {
        @Override
        public void run() {
            boolean finished = order != null && order.isFinished();
            if (!dirty && !finished) loadOrder();
            handler.postDelayed(this, REFRESH_MS);
        }
    };

    private SwipeRefreshLayout swipeRefresh;
    private TextView statusText;
    private TextView statusDescription;
    private TextView kitchenNoteText;
    private TextView infoText;
    private TextView totalText;
    private View noteLayout;
    private EditText noteInput;
    private View editHint;
    private View actionBar;
    private MaterialButton saveButton;
    private OrderItemAdapter adapter;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_order_detail);

        orderId = getIntent().getIntExtra(EXTRA_ORDER_ID, 0);
        MaterialToolbar toolbar = findViewById(R.id.toolbar);
        setSupportActionBar(toolbar);
        toolbar.setTitle("Đơn #" + orderId);
        toolbar.setNavigationIcon(R.drawable.ic_arrow_back);
        toolbar.setNavigationOnClickListener(v -> finish());

        swipeRefresh = findViewById(R.id.swipe_refresh);
        statusText = findViewById(R.id.status_text);
        statusDescription = findViewById(R.id.status_description);
        kitchenNoteText = findViewById(R.id.kitchen_note);
        infoText = findViewById(R.id.info_text);
        totalText = findViewById(R.id.total_text);
        noteLayout = findViewById(R.id.note_layout);
        noteInput = findViewById(R.id.note_input);
        editHint = findViewById(R.id.edit_hint);
        actionBar = findViewById(R.id.action_bar);
        saveButton = findViewById(R.id.btn_save);

        adapter = new OrderItemAdapter(this::changeQuantity);
        RecyclerView recycler = findViewById(R.id.recycler);
        recycler.setLayoutManager(new LinearLayoutManager(this));
        recycler.setAdapter(adapter);

        swipeRefresh.setOnRefreshListener(() -> {
            if (dirty) {
                swipeRefresh.setRefreshing(false);
                Toast.makeText(this, "Bạn đang sửa đơn, hãy bấm Lưu thay đổi trước", Toast.LENGTH_SHORT).show();
            } else {
                loadOrder();
            }
        });
        noteInput.addTextChangedListener(new SimpleTextWatcher(text -> {
            if (order != null && order.isPending() && !text.equals(order.note)) markDirty();
        }));
        saveButton.setOnClickListener(v -> saveChanges());
        findViewById(R.id.btn_cancel_order).setOnClickListener(v -> confirmCancel());

        swipeRefresh.setRefreshing(true);
    }

    @Override
    protected void onResume() {
        super.onResume();
        handler.post(autoRefresh);
    }

    @Override
    protected void onPause() {
        super.onPause();
        handler.removeCallbacks(autoRefresh);
    }

    private void loadOrder() {
        ApiClient.get().getOrder(orderId).enqueue(new ApiCallback<Order>(this) {
            @Override
            protected void onSuccess(Order data) {
                swipeRefresh.setRefreshing(false);
                showOrder(data);
            }

            @Override
            protected void onError(String message) {
                swipeRefresh.setRefreshing(false);
                Toast.makeText(OrderDetailActivity.this, message, Toast.LENGTH_SHORT).show();
            }
        });
    }

    private void showOrder(Order data) {
        order = data;
        editItems.clear();
        for (OrderItem item : data.items) editItems.add(item.copy());

        OrderStatus.applyTo(statusText, data.status);
        statusDescription.setText(OrderStatus.description(data.status));
        kitchenNoteText.setVisibility(data.kitchenNote.isEmpty() ? View.GONE : View.VISIBLE);
        kitchenNoteText.setText("Bếp nhắn: " + data.kitchenNote);
        infoText.setText(data.tableName + " · đặt lúc " + Formats.time(data.createdAt));

        boolean editable = data.isPending();
        adapter.setItems(editItems, editable);
        noteInput.setText(data.note);
        noteInput.setEnabled(editable);
        noteLayout.setVisibility(editable || !data.note.isEmpty() ? View.VISIBLE : View.GONE);
        editHint.setVisibility(editable ? View.VISIBLE : View.GONE);
        actionBar.setVisibility(editable ? View.VISIBLE : View.GONE);

        dirty = false;
        updateTotalAndButtons();
    }

    @SuppressLint("NotifyDataSetChanged")
    private void changeQuantity(OrderItem item, int newQuantity) {
        if (newQuantity <= 0) {
            if (editItems.size() == 1) {
                confirmCancel(); // bỏ món cuối cùng = hủy đơn
                return;
            }
            editItems.remove(item);
        } else {
            item.quantity = Math.min(newQuantity, Cart.MAX_QUANTITY);
        }
        adapter.notifyDataSetChanged();
        markDirty();
    }

    private void markDirty() {
        dirty = true;
        updateTotalAndButtons();
    }

    private void updateTotalAndButtons() {
        long total = 0;
        for (OrderItem item : editItems) total += item.getLineTotal();
        totalText.setText(Formats.money(total));
        saveButton.setEnabled(dirty);
    }

    private void saveChanges() {
        OrderRequest request = new OrderRequest();
        request.deviceId = Session.getDeviceId();
        request.note = noteInput.getText().toString().trim();
        for (OrderItem item : editItems) {
            if (item.foodId != null) request.items.add(new OrderRequest.Item(item.foodId, item.quantity));
        }

        saveButton.setEnabled(false);
        ApiClient.get().updateOrder(orderId, request).enqueue(new ApiCallback<Order>(this) {
            @Override
            protected void onSuccess(Order data) {
                Toast.makeText(OrderDetailActivity.this, "Đã lưu thay đổi", Toast.LENGTH_SHORT).show();
                showOrder(data);
            }

            @Override
            protected void onError(String message) {
                showError(message);
                dirty = false;
                loadOrder(); // tải lại trạng thái order mới nhất
            }
        });
    }

    private void confirmCancel() {
        new MaterialAlertDialogBuilder(this)
                .setTitle("Hủy đơn #" + orderId + "?")
                .setMessage("Bếp sẽ không làm đơn này nữa.")
                .setNegativeButton("Không", null)
                .setPositiveButton("Hủy đơn", (dialog, which) -> cancelOrder())
                .show();
    }

    private void cancelOrder() {
        ApiClient.get().cancelOrder(orderId, Collections.singletonMap("deviceId", Session.getDeviceId()))
                .enqueue(new ApiCallback<Order>(this) {
                    @Override
                    protected void onSuccess(Order data) {
                        Toast.makeText(OrderDetailActivity.this, "Đã hủy đơn", Toast.LENGTH_SHORT).show();
                        showOrder(data);
                    }

                    @Override
                    protected void onError(String message) {
                        showError(message);
                        loadOrder();
                    }
                });
    }

    private void showError(String message) {
        new MaterialAlertDialogBuilder(this)
                .setTitle("Không thực hiện được")
                .setMessage(message)
                .setPositiveButton("OK", null)
                .show();
    }
}