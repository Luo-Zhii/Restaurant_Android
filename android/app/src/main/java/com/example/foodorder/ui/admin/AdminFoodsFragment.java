package com.example.foodorder.ui.admin;

import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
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
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;

import com.example.foodorder.R;
import com.example.foodorder.data.api.ApiCallback;
import com.example.foodorder.data.api.ApiClient;
import com.example.foodorder.data.model.Food;
import com.example.foodorder.util.SimpleTextWatcher;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;

import java.util.List;

/** Quản lý món ăn: xem danh sách, tìm kiếm, thêm / sửa , xóa */
public class AdminFoodsFragment extends Fragment {

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable searchTask = this::loadFoods;

    private AdminFoodAdapter adapter;
    private SwipeRefreshLayout swipeRefresh;
    private TextView emptyText;
    private EditText searchInput;

    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container,
                             @Nullable Bundle savedInstanceState) {
        return inflater.inflate(R.layout.fragment_admin_foods, container, false);
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        swipeRefresh = view.findViewById(R.id.swipe_refresh);
        emptyText = view.findViewById(R.id.empty_text);
        searchInput = view.findViewById(R.id.search_input);

        adapter = new AdminFoodAdapter(new AdminFoodAdapter.Listener() {
            @Override
            public void onEdit(Food food) {
                openForm(food);
            }

            @Override
            public void onDelete(Food food) {
                confirmDelete(food);
            }
        });
        RecyclerView recycler = view.findViewById(R.id.recycler);
        recycler.setLayoutManager(new LinearLayoutManager(requireContext()));
        recycler.setAdapter(adapter);

        swipeRefresh.setOnRefreshListener(this::loadFoods);
        view.findViewById(R.id.fab_add).setOnClickListener(v -> openForm(null));
        searchInput.addTextChangedListener(new SimpleTextWatcher(text -> {
            handler.removeCallbacks(searchTask);
            handler.postDelayed(searchTask, 400);
        }));
    }

    // Tải lại mỗi khi quay về màn này
    @Override
    public void onResume() {
        super.onResume();
        loadFoods();
    }

    @Override
    public void onDestroyView() {
        super.onDestroyView();
        handler.removeCallbacks(searchTask);
    }

    private void loadFoods() {
        swipeRefresh.setRefreshing(true);
        String keyword = searchInput.getText().toString().trim();
        ApiClient.get().getFoods(keyword.isEmpty() ? null : keyword, null)
                .enqueue(new ApiCallback<List<Food>>(getViewLifecycleOwner()) {
                    @Override
                    protected void onSuccess(List<Food> foods) {
                        swipeRefresh.setRefreshing(false);
                        adapter.setFoods(foods);
                        emptyText.setText("Không có món nào");
                        emptyText.setVisibility(foods.isEmpty() ? View.VISIBLE : View.GONE);
                    }

                    @Override
                    protected void onError(String message) {
                        swipeRefresh.setRefreshing(false);
                        emptyText.setText(message);
                        emptyText.setVisibility(View.VISIBLE);
                    }
                });
    }

    private void openForm(@Nullable Food food) {
        Intent intent = new Intent(requireContext(), FoodFormActivity.class);
        if (food != null) intent.putExtra(FoodFormActivity.EXTRA_FOOD, food);
        startActivity(intent);
    }

    private void confirmDelete(Food food) {
        new MaterialAlertDialogBuilder(requireContext())
                .setTitle("Xóa món?")
                .setMessage("Xóa \"" + food.name + "\" khỏi thực đơn. Các đơn cũ vẫn giữ tên và giá đã lưu.")
                .setNegativeButton("Hủy", null)
                .setPositiveButton("Xóa", (dialog, which) -> deleteFood(food))
                .show();
    }

    private void deleteFood(Food food) {
        ApiClient.get().deleteFood(food.id).enqueue(new ApiCallback<Void>(getViewLifecycleOwner()) {
            @Override
            protected void onSuccess(Void data) {
                Toast.makeText(requireContext(), "Đã xóa " + food.name, Toast.LENGTH_SHORT).show();
                loadFoods();
            }

            @Override
            protected void onError(String message) {
                Toast.makeText(requireContext(), message, Toast.LENGTH_LONG).show();
            }
        });
    }
}