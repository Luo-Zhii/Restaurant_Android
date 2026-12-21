package com.example.foodorder.data.model;

import androidx.annotation.NonNull;

import java.io.Serializable;

/** Danh mục món. Tên biến trùng tên trường JSON server trả về. */
public class Category implements Serializable {
    public int id;
    public String name;
    public int foodCount;

    public Category() {
    }

    public Category(String name) {
        this.name = name;
    }

    /** Spinner chọn danh mục sẽ hiện chuỗi này */
    @NonNull
    @Override
    public String toString() {
        return name;
    }
}