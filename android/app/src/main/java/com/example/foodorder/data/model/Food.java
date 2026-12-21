package com.example.foodorder.data.model;

import java.io.Serializable;

/** Một món ăn trong thực đơn. Giá tính bằng đồng. */
public class Food implements Serializable {
    public int id;
    public String name;
    public String description;
    public int price;
    public String imageUrl;
    public boolean isAvailable;
    public int categoryId;
    public String categoryName;
}