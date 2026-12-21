package com.example.foodorder.ui.customer;

import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.fragment.app.Fragment;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import com.example.foodorder.R;
import com.example.foodorder.data.Cart;
import com.example.foodorder.data.Session;
import com.example.foodorder.data.api.ApiCallback;
import com.example.foodorder.data.api.ApiClient;
import com.example.foodorder.data.api.OrderRequest;
import com.example.foodorder.data.model.Order;
import com.example.foodorder.data.model.TableInfo;
import com.example.foodorder.util.Formats;
import com.example.foodorder.util.SimpleTextWatcher;
import com.google.android.material.button.MaterialButton;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;

import java.util.List;

/** Tab Giỏ hàng: đổi số lượng, ghi chú cho bếp, gửi đơn */
public class CartFragment extends Fragment {

    private CartAdapter adapter;
    private TextView totalText;
    private View emptyView;
    private View checkoutPanel;
    private MaterialButton orderButton;

    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container,
                             @Nullable Bundle savedInstanceState) {
        return inflater.inflate(R.layout.fragment_cart, container, false);
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        totalText = view.findViewById(R.id.total_text);
        emptyView = view.findViewById(R.id.empty_view);
        checkoutPanel = view.findViewById(R.id.checkout_panel);
        orderButton = view.findViewById(R.id.btn_order);
        EditText noteInput = view.findViewById(R.id.note_input);

        adapter = new CartAdapter((foodId, quantity) -> {
            Cart.get().setQuantity(foodId, quantity);
            refresh();
        });
        RecyclerView recycler = view.findViewById(R.id.recycler);
        recycler.setLayoutManager(new LinearLayoutManager(requireContext()));
        recycler.setAdapter(adapter);

        // Ghi chú được giữ trong giỏ để chuyển tab không bị mất
        noteInput.setText(Cart.get().getNote());
        noteInput.addTextChangedListener(new SimpleTextWatcher(text -> Cart.get().setNote(text)));

        view.findViewById(R.id.btn_browse).setOnClickListener(v -> ((MainActivity) requireActivity()).openMenuTab());
        orderButton.setOnClickListener(v -> confirmOrder());

        refresh();
    }

    private void refresh() {
        List<Cart.Line> lines = Cart.get().getLines();
        adapter.setLines(lines);
        boolean empty = lines.isEmpty();
        emptyView.setVisibility(empty ? View.VISIBLE : View.GONE);
        checkoutPanel.setVisibility(empty ? View.GONE : View.VISIBLE);
        totalText.setText(Formats.money(Cart.get().getTotalAmount()));
    }

    private void confirmOrder() {
        TableInfo table = Session.getTable();
        if (table == null) {
            ((MainActivity) requireActivity()).goToWelcome();
            return;
        }
        new MaterialAlertDialogBuilder(requireContext())
                .setTitle("Gửi đơn tới bếp?")
                .setMessage(table.name + " · " + Cart.get().getTotalQuantity() + " phần · "
                        + Formats.money(Cart.get().getTotalAmount()))
                .setNegativeButton("Xem lại", null)
                .setPositiveButton("Gửi đơn", (dialog, which) -> sendOrder(table))
                .show();
    }

    private void sendOrder(TableInfo table) {
        OrderRequest request = new OrderRequest();
        request.tableToken = table.token;
        request.deviceId = Session.getDeviceId();
        request.note = Cart.get().getNote();
        for (Cart.Line line : Cart.get().getLines()) {
            request.items.add(new OrderRequest.Item(line.food.id, line.quantity));
        }

        orderButton.setEnabled(false);
        ApiClient.get().createOrder(request).enqueue(new ApiCallback<Order>(getViewLifecycleOwner()) {
            @Override
            protected void onSuccess(Order order) {
                Cart.get().clear();
                Toast.makeText(requireContext(), "Đã gửi đơn #" + order.id + " tới bếp", Toast.LENGTH_LONG).show();
                ((MainActivity) requireActivity()).openOrdersTab();
            }

            @Override
            protected void onError(String message) {
                orderButton.setEnabled(true);
                new MaterialAlertDialogBuilder(requireContext())
                        .setTitle("Chưa gửi được đơn")
                        .setMessage(message)
                        .setPositiveButton("OK", null)
                        .show();
            }
        });
    }
}