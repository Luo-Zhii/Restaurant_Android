package com.example.foodorder.ui.customer;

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
import com.example.foodorder.data.Cart;
import com.example.foodorder.data.api.ApiCallback;
import com.example.foodorder.data.api.ApiClient;
import com.example.foodorder.data.model.Category;
import com.example.foodorder.data.model.Food;
import com.example.foodorder.util.SimpleTextWatcher;
import com.google.android.material.chip.Chip;
import com.google.android.material.chip.ChipGroup;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

import retrofit2.Call;

/** Tab Thực đơn: danh sách món, tìm kiếm theo tên, lọc theo danh mục */
public class MenuFragment extends Fragment {

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable searchTask = this::loadFoods;

    private FoodAdapter adapter;
    private SwipeRefreshLayout swipeRefresh;
    private TextView emptyText;
    private EditText searchInput;
    private ChipGroup chipGroup;

    private Integer selectedCategoryId = null; // null = tất cả danh mục
    private Call<List<Food>> runningCall;

    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container,
                             @Nullable Bundle savedInstanceState) {
        return inflater.inflate(R.layout.fragment_menu, container, false);
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        swipeRefresh = view.findViewById(R.id.swipe_refresh);
        emptyText = view.findViewById(R.id.empty_text);
        searchInput = view.findViewById(R.id.search_input);
        chipGroup = view.findViewById(R.id.chip_group);

        adapter = new FoodAdapter(new FoodAdapter.Listener() {
            @Override
            public void onAdd(Food food) {
                addToCart(food, 1);
            }

            @Override
            public void onOpen(Food food) {
                FoodDetailSheet.show(requireContext(), food, quantity -> addToCart(food, quantity));
            }
        });
        RecyclerView recycler = view.findViewById(R.id.recycler);
        recycler.setLayoutManager(new LinearLayoutManager(requireContext()));
        recycler.setAdapter(adapter);

        swipeRefresh.setOnRefreshListener(this::loadFoods);

        chipGroup.setOnCheckedStateChangeListener((group, checkedIds) -> {
            if (checkedIds.isEmpty()) return;
            Chip chip = group.findViewById(checkedIds.get(0));
            Integer categoryId = (Integer) chip.getTag();
            if (!Objects.equals(categoryId, selectedCategoryId)) {
                selectedCategoryId = categoryId;
                loadFoods();
            }
        });

        // Gõ xong 0,4 giây mới tìm, đỡ gọi server sau mỗi chữ
        searchInput.addTextChangedListener(new SimpleTextWatcher(text -> {
            handler.removeCallbacks(searchTask);
            handler.postDelayed(searchTask, 400);
        }));

        loadCategories();
        loadFoods();
    }

    @Override
    public void onDestroyView() {
        super.onDestroyView();
        handler.removeCallbacks(searchTask);
        if (runningCall != null) runningCall.cancel();
    }

    private void loadCategories() {
        ApiClient.get().getCategories().enqueue(new ApiCallback<List<Category>>(getViewLifecycleOwner()) {
            @Override
            protected void onSuccess(List<Category> categories) {
                chipGroup.removeAllViews();
                addChip("Tất cả", null);
                for (Category category : categories) addChip(category.name, category.id);
            }

            @Override
            protected void onError(String message) {
                // Lỗi kết nối đã được báo ở danh sách món
            }
        });
    }

    private void addChip(String text, Integer categoryId) {
        Chip chip = (Chip) getLayoutInflater().inflate(R.layout.item_chip, chipGroup, false);
        chip.setId(View.generateViewId());
        chip.setText(text);
        chip.setTag(categoryId);
        chipGroup.addView(chip);
        if (Objects.equals(categoryId, selectedCategoryId)) chip.setChecked(true);
    }

    private void loadFoods() {
        if (runningCall != null) runningCall.cancel();
        swipeRefresh.setRefreshing(true);

        String keyword = searchInput.getText().toString().trim();
        runningCall = ApiClient.get().getFoods(keyword.isEmpty() ? null : keyword, selectedCategoryId);
        runningCall.enqueue(new ApiCallback<List<Food>>(getViewLifecycleOwner()) {
            @Override
            protected void onSuccess(List<Food> foods) {
                swipeRefresh.setRefreshing(false);
                adapter.setFoods(foods);
                emptyText.setText("Không tìm thấy món phù hợp");
                emptyText.setVisibility(foods.isEmpty() ? View.VISIBLE : View.GONE);
            }

            @Override
            protected void onError(String message) {
                swipeRefresh.setRefreshing(false);
                adapter.setFoods(new ArrayList<>());
                emptyText.setText(message);
                emptyText.setVisibility(View.VISIBLE);
            }
        });
    }

    private void addToCart(Food food, int quantity) {
        Cart.get().add(food, quantity);
        adapter.notifyFoodChanged(food.id);
        Toast.makeText(requireContext(), "Đã thêm " + quantity + " " + food.name + " vào giỏ", Toast.LENGTH_SHORT).show();
    }
}