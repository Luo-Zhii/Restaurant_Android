package com.example.foodorder.ui.admin;

import android.os.Bundle;
import android.view.Menu;
import android.view.MenuItem;

import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.fragment.app.Fragment;

import com.example.foodorder.R;
import com.example.foodorder.data.Session;
import com.google.android.material.appbar.MaterialToolbar;
import com.google.android.material.bottomnavigation.BottomNavigationView;

/** Chế độ nhân viên (đã nhập đúng PIN): quản lý món, danh mục và xem thống kê */
public class AdminActivity extends AppCompatActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (Session.getStaffPin() == null) { // chưa nhập PIN (hoặc app bị tắt rồi mở lại)
            finish();
            return;
        }
        setContentView(R.layout.activity_admin);

        MaterialToolbar toolbar = findViewById(R.id.toolbar);
        setSupportActionBar(toolbar);
        toolbar.setTitle("Quản lý cửa hàng");
        toolbar.setNavigationIcon(R.drawable.ic_arrow_back);
        toolbar.setNavigationOnClickListener(v -> finish());

        BottomNavigationView bottomNav = findViewById(R.id.bottom_nav);
        bottomNav.setOnItemSelectedListener(item -> {
            showTab(item.getItemId());
            return true;
        });
        if (savedInstanceState == null) showTab(R.id.nav_foods);
    }

    private void showTab(int itemId) {
        Fragment fragment;
        if (itemId == R.id.nav_categories) {
            fragment = new AdminCategoriesFragment();
        } else if (itemId == R.id.nav_stats) {
            fragment = new StatsFragment();
        } else {
            fragment = new AdminFoodsFragment();
        }
        getSupportFragmentManager().beginTransaction()
                .replace(R.id.fragment_container, fragment)
                .commit();
    }

    @Override
    public boolean onCreateOptionsMenu(Menu menu) {
        getMenuInflater().inflate(R.menu.menu_admin, menu);
        return true;
    }

    @Override
    public boolean onOptionsItemSelected(@NonNull MenuItem item) {
        if (item.getItemId() == R.id.action_logout) {
            finish();
            return true;
        }
        return super.onOptionsItemSelected(item);
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (isFinishing()) Session.setStaffPin(null); // rời chế độ nhân viên thì quên mã PIN
    }
}