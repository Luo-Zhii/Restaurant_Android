package com.example.foodorder.ui.customer;

import android.content.Context;
import android.view.LayoutInflater;
import android.view.View;
import android.widget.ImageView;
import android.widget.TextView;

import com.example.foodorder.R;
import com.example.foodorder.data.Cart;
import com.example.foodorder.data.model.Food;
import com.example.foodorder.util.Formats;
import com.example.foodorder.util.Images;
import com.google.android.material.bottomsheet.BottomSheetDialog;
import com.google.android.material.button.MaterialButton;

/** Bảng trượt từ dưới lên: xem chi tiết món, chọn số lượng rồi thêm vào giỏ */
public final class FoodDetailSheet {

    public interface OnAdd {
        void onAdd(int quantity);
    }

    private FoodDetailSheet() {
    }

    public static void show(Context context, Food food, OnAdd onAdd) {
        BottomSheetDialog dialog = new BottomSheetDialog(context);
        View view = LayoutInflater.from(context).inflate(R.layout.sheet_food_detail, null);

        ImageView image = view.findViewById(R.id.food_image);
        TextView name = view.findViewById(R.id.food_name);
        TextView category = view.findViewById(R.id.food_category);
        TextView description = view.findViewById(R.id.food_description);
        TextView price = view.findViewById(R.id.food_price);
        TextView quantityText = view.findViewById(R.id.text_quantity);
        View minusButton = view.findViewById(R.id.btn_minus);
        View plusButton = view.findViewById(R.id.btn_plus);
        MaterialButton addButton = view.findViewById(R.id.btn_add_to_cart);

        Images.loadFood(image, food.imageUrl);
        name.setText(food.name);
        category.setText(food.categoryName);
        description.setText(food.description);
        price.setText(Formats.money(food.price));

        int[] quantity = {1}; // dùng mảng để sửa được số lượng bên trong
        Runnable refresh = () -> {
            quantityText.setText(String.valueOf(quantity[0]));
            addButton.setText("Thêm vào giỏ · " + Formats.money((long) food.price * quantity[0]));
        };
        minusButton.setOnClickListener(v -> {
            if (quantity[0] > 1) {
                quantity[0]--;
                refresh.run();
            }
        });
        plusButton.setOnClickListener(v -> {
            if (quantity[0] < Cart.MAX_QUANTITY) {
                quantity[0]++;
                refresh.run();
            }
        });
        refresh.run();

        if (!food.isAvailable) {
            addButton.setEnabled(false);
            addButton.setText("Món này tạm hết");
            minusButton.setEnabled(false);
            plusButton.setEnabled(false);
        }
        addButton.setOnClickListener(v -> {
            onAdd.onAdd(quantity[0]);
            dialog.dismiss();
        });

        dialog.setContentView(view);
        dialog.show();
    }
}