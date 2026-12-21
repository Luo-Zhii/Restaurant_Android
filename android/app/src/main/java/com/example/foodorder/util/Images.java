package com.example.foodorder.util;

import android.widget.ImageView;

import com.bumptech.glide.Glide;
import com.example.foodorder.R;
import com.example.foodorder.data.Session;

/** Tải ảnh món ăn bằng Glide. Không có ảnh thì hiện hình mặc định. */
public final class Images {

    private Images() {
    }

    public static void loadFood(ImageView view, String imageUrl) {
        if (imageUrl == null || imageUrl.trim().isEmpty()) {
            Glide.with(view).clear(view);
            view.setImageResource(R.drawable.food_placeholder);
            return;
        }
        // "/images/pho.jpg" là ảnh nằm trong thư mục server/public/images
        String url = imageUrl.startsWith("/") ? Session.getServerUrl() + imageUrl.substring(1) : imageUrl;
        Glide.with(view)
                .load(url)
                .placeholder(R.drawable.food_placeholder)
                .error(R.drawable.food_placeholder)
                .centerCrop()
                .into(view);
    }
}