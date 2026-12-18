package com.example.foodorder.ui.admin;

import android.annotation.SuppressLint;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import com.example.foodorder.R;
import com.example.foodorder.data.model.Category;

import java.util.ArrayList;
import java.util.List;

/** Danh sách danh mục: bấm vào để đổi tên, bấm thùng rác để xóa */
public class CategoryAdapter extends RecyclerView.Adapter<CategoryAdapter.Holder> {

    public interface Listener {
        void onEdit(Category category);

        void onDelete(Category category);
    }

    private final List<Category> categories = new ArrayList<>();
    private final Listener listener;

    public CategoryAdapter(Listener listener) {
        this.listener = listener;
    }

    @SuppressLint("NotifyDataSetChanged")
    public void setCategories(List<Category> newCategories) {
        categories.clear();
        categories.addAll(newCategories);
        notifyDataSetChanged();
    }

    @NonNull
    @Override
    public Holder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View view = LayoutInflater.from(parent.getContext()).inflate(R.layout.item_category, parent, false);
        return new Holder(view);
    }

    @Override
    public void onBindViewHolder(@NonNull Holder holder, int position) {
        Category category = categories.get(position);
        holder.name.setText(category.name);
        holder.count.setText(category.foodCount + " món");
        holder.itemView.setOnClickListener(v -> listener.onEdit(category));
        holder.deleteButton.setOnClickListener(v -> listener.onDelete(category));
    }

    @Override
    public int getItemCount() {
        return categories.size();
    }

    static class Holder extends RecyclerView.ViewHolder {
        final TextView name;
        final TextView count;
        final View deleteButton;

        Holder(View view) {
            super(view);
            name = view.findViewById(R.id.category_name);
            count = view.findViewById(R.id.category_count);
            deleteButton = view.findViewById(R.id.btn_delete);
        }
    }
}