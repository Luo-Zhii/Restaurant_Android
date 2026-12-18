package com.example.foodorder.ui.admin;

import android.annotation.SuppressLint;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.recyclerview.widget.RecyclerView;

import com.example.foodorder.R;
import com.example.foodorder.data.model.Food;
import com.example.foodorder.util.Formats;
import com.example.foodorder.util.Images;

import java.util.ArrayList;
import java.util.List;

/** Danh sách món ở màn quản lý: bấm vào để sửa, bấm thùng rác để xóa */
public class AdminFoodAdapter extends RecyclerView.Adapter<AdminFoodAdapter.Holder> {

    public interface Listener {
        void onEdit(Food food);

        void onDelete(Food food);
    }

    private final List<Food> foods = new ArrayList<>();
    private final Listener listener;

    public AdminFoodAdapter(Listener listener) {
        this.listener = listener;
    }

    @SuppressLint("NotifyDataSetChanged")
    public void setFoods(List<Food> newFoods) {
        foods.clear();
        foods.addAll(newFoods);
        notifyDataSetChanged();
    }

    @NonNull
    @Override
    public Holder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View view = LayoutInflater.from(parent.getContext()).inflate(R.layout.item_admin_food, parent, false);
        return new Holder(view);
    }

    @Override
    public void onBindViewHolder(@NonNull Holder holder, int position) {
        Food food = foods.get(position);
        holder.name.setText(food.name);
        holder.info.setText(food.categoryName + " · " + Formats.money(food.price));
        Images.loadFood(holder.image, food.imageUrl);

        holder.status.setText(food.isAvailable ? "Đang bán" : "Tạm hết");
        int color = food.isAvailable ? R.color.status_done : R.color.status_rejected;
        holder.status.setTextColor(ContextCompat.getColor(holder.itemView.getContext(), color));

        holder.itemView.setOnClickListener(v -> listener.onEdit(food));
        holder.deleteButton.setOnClickListener(v -> listener.onDelete(food));
    }

    @Override
    public int getItemCount() {
        return foods.size();
    }

    static class Holder extends RecyclerView.ViewHolder {
        final ImageView image;
        final TextView name;
        final TextView info;
        final TextView status;
        final View deleteButton;

        Holder(View view) {
            super(view);
            image = view.findViewById(R.id.food_image);
            name = view.findViewById(R.id.food_name);
            info = view.findViewById(R.id.food_info);
            status = view.findViewById(R.id.food_status);
            deleteButton = view.findViewById(R.id.btn_delete);
        }
    }
}