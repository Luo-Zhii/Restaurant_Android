package com.example.foodorder.ui.customer;

import android.annotation.SuppressLint;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import com.example.foodorder.R;
import com.example.foodorder.data.Cart;
import com.example.foodorder.data.model.Food;
import com.example.foodorder.util.Formats;
import com.example.foodorder.util.Images;
import com.google.android.material.button.MaterialButton;

import java.util.ArrayList;
import java.util.List;

/*  Hiển thị danh sách món trong tab thực đơn */
public class FoodAdapter extends RecyclerView.Adapter<FoodAdapter.Holder> {

    public interface Listener {
        void onAdd(Food food); // bấm "Thêm"

        void onOpen(Food food); // bấm vào xem chi tiết món
    }

    private final List<Food> foods = new ArrayList<>();
    private final Listener listener;

    public FoodAdapter(Listener listener) {
        this.listener = listener;
    }

    @SuppressLint("NotifyDataSetChanged")
    public void setFoods(List<Food> newFoods) {
        foods.clear();
        foods.addAll(newFoods);
        notifyDataSetChanged();
    }

    public void notifyFoodChanged(int foodId) {
        for (int i = 0; i < foods.size(); i++) {
            if (foods.get(i).id == foodId) notifyItemChanged(i);
        }
    }

    @NonNull
    @Override
    public Holder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View view = LayoutInflater.from(parent.getContext()).inflate(R.layout.item_food, parent, false);
        return new Holder(view);
    }

    @Override
    public void onBindViewHolder(@NonNull Holder holder, int position) {
        Food food = foods.get(position);
        holder.name.setText(food.name);
        holder.description.setText(food.description);
        holder.price.setText(Formats.money(food.price));
        Images.loadFood(holder.image, food.imageUrl);

        int inCart = Cart.get().getQuantity(food.id);
        holder.inCart.setVisibility(inCart > 0 ? View.VISIBLE : View.GONE);
        holder.inCart.setText("Đã chọn " + inCart);

        holder.addButton.setEnabled(food.isAvailable);
        holder.addButton.setText(food.isAvailable ? "Thêm" : "Tạm hết");
        holder.itemView.setAlpha(food.isAvailable ? 1f : 0.55f);

        holder.addButton.setOnClickListener(v -> listener.onAdd(food));
        holder.itemView.setOnClickListener(v -> listener.onOpen(food));
    }

    @Override
    public int getItemCount() {
        return foods.size();
    }

    static class Holder extends RecyclerView.ViewHolder {
        final ImageView image;
        final TextView name;
        final TextView description;
        final TextView price;
        final TextView inCart;
        final MaterialButton addButton;

        Holder(View view) {
            super(view);
            image = view.findViewById(R.id.food_image);
            name = view.findViewById(R.id.food_name);
            description = view.findViewById(R.id.food_description);
            price = view.findViewById(R.id.food_price);
            inCart = view.findViewById(R.id.food_in_cart);
            addButton = view.findViewById(R.id.btn_add);
        }
    }
}