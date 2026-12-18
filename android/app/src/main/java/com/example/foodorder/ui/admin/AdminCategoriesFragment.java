package com.example.foodorder.ui.admin;

import android.os.Bundle;
import android.text.InputType;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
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
import com.example.foodorder.data.model.Category;
import com.example.foodorder.util.InputDialog;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;

import java.util.List;

/** Quản lý danh mục: thêm, đổi tên, xóa (danh mục còn món thì server không cho xóa) */
public class AdminCategoriesFragment extends Fragment {

    private static final int NAME_INPUT = InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES;

    private CategoryAdapter adapter;
    private SwipeRefreshLayout swipeRefresh;
    private TextView emptyText;

    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container,
                             @Nullable Bundle savedInstanceState) {
        return inflater.inflate(R.layout.fragment_admin_categories, container, false);
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        swipeRefresh = view.findViewById(R.id.swipe_refresh);
        emptyText = view.findViewById(R.id.empty_text);

        adapter = new CategoryAdapter(new CategoryAdapter.Listener() {
            @Override
            public void onEdit(Category category) {
                renameCategory(category);
            }

            @Override
            public void onDelete(Category category) {
                confirmDelete(category);
            }
        });
        RecyclerView recycler = view.findViewById(R.id.recycler);
        recycler.setLayoutManager(new LinearLayoutManager(requireContext()));
        recycler.setAdapter(adapter);

        swipeRefresh.setOnRefreshListener(this::loadCategories);
        view.findViewById(R.id.fab_add).setOnClickListener(v -> addCategory());
    }

    @Override
    public void onResume() {
        super.onResume();
        loadCategories();
    }

    private void loadCategories() {
        swipeRefresh.setRefreshing(true);
        ApiClient.get().getCategories().enqueue(new ApiCallback<List<Category>>(getViewLifecycleOwner()) {
            @Override
            protected void onSuccess(List<Category> categories) {
                swipeRefresh.setRefreshing(false);
                adapter.setCategories(categories);
                emptyText.setText("Chưa có danh mục nào");
                emptyText.setVisibility(categories.isEmpty() ? View.VISIBLE : View.GONE);
            }

            @Override
            protected void onError(String message) {
                swipeRefresh.setRefreshing(false);
                emptyText.setText(message);
                emptyText.setVisibility(View.VISIBLE);
            }
        });
    }

    private void addCategory() {
        InputDialog.show(requireContext(), "Thêm danh mục", "Tên danh mục", "", NAME_INPUT, name -> {
            if (name.isEmpty()) return;
            ApiClient.get().createCategory(new Category(name)).enqueue(saveCallback("Đã thêm " + name));
        });
    }

    private void renameCategory(Category category) {
        InputDialog.show(requireContext(), "Đổi tên danh mục", "Tên danh mục", category.name, NAME_INPUT, name -> {
            if (name.isEmpty() || name.equals(category.name)) return;
            ApiClient.get().updateCategory(category.id, new Category(name)).enqueue(saveCallback("Đã đổi tên"));
        });
    }

    private ApiCallback<Category> saveCallback(String successMessage) {
        return new ApiCallback<Category>(getViewLifecycleOwner()) {
            @Override
            protected void onSuccess(Category data) {
                Toast.makeText(requireContext(), successMessage, Toast.LENGTH_SHORT).show();
                loadCategories();
            }

            @Override
            protected void onError(String message) {
                showError(message);
            }
        };
    }

    private void confirmDelete(Category category) {
        new MaterialAlertDialogBuilder(requireContext())
                .setTitle("Xóa danh mục?")
                .setMessage("Xóa danh mục \"" + category.name + "\".")
                .setNegativeButton("Hủy", null)
                .setPositiveButton("Xóa", (dialog, which) ->
                        ApiClient.get().deleteCategory(category.id).enqueue(new ApiCallback<Void>(getViewLifecycleOwner()) {
                            @Override
                            protected void onSuccess(Void data) {
                                Toast.makeText(requireContext(), "Đã xóa " + category.name, Toast.LENGTH_SHORT).show();
                                loadCategories();
                            }

                            @Override
                            protected void onError(String message) {
                                showError(message);
                            }
                        }))
                .show();
    }

    private void showError(String message) {
        new MaterialAlertDialogBuilder(requireContext())
                .setTitle("Không thực hiện được")
                .setMessage(message)
                .setPositiveButton("OK", null)
                .show();
    }
}