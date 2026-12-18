package com.example.foodorder.ui.customer;

import android.content.Intent;
import android.os.Bundle;
import android.view.Menu;
import android.view.MenuItem;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.fragment.app.Fragment;

import com.example.foodorder.R;
import com.example.foodorder.data.Cart;
import com.example.foodorder.data.Session;
import com.example.foodorder.data.model.TableInfo;
import com.example.foodorder.ui.welcome.WelcomeActivity;
import com.google.android.material.appbar.MaterialToolbar;
import com.google.android.material.badge.BadgeDrawable;
import com.google.android.material.bottomnavigation.BottomNavigationView;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;

/** Màn hình chính của khách, gồm 3 tab: Thực đơn, Giỏ hàng, Đơn của tôi */
public class MainActivity extends AppCompatActivity implements Cart.Listener {

    private BottomNavigationView bottomNav;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        TableInfo table = Session.getTable();
        if (table == null) {
            goToWelcome();
            return;
        }
        setContentView(R.layout.activity_main);

        MaterialToolbar toolbar = findViewById(R.id.toolbar);
        setSupportActionBar(toolbar);
        toolbar.setTitle(R.string.app_name);
        toolbar.setSubtitle("Bạn đang ngồi " + table.name);

        bottomNav = findViewById(R.id.bottom_nav);
        bottomNav.setOnItemSelectedListener(item -> {
            showTab(item.getItemId());
            return true;
        });
        if (savedInstanceState == null) showTab(R.id.nav_menu);

        Cart.get().setListener(this);
        onCartChanged();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (Session.getTable() == null) {
            Toast.makeText(this, "Phiên gọi món đã hết hạn, vui lòng quét lại mã QR trên bàn", Toast.LENGTH_LONG).show();
            goToWelcome();
        }
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        Cart.get().removeListener(this);
    }

    private void showTab(int itemId) {
        Fragment fragment;
        if (itemId == R.id.nav_cart) {
            fragment = new CartFragment();
        } else if (itemId == R.id.nav_orders) {
            fragment = new OrdersFragment();
        } else {
            fragment = new MenuFragment();
        }
        getSupportFragmentManager().beginTransaction()
                .replace(R.id.fragment_container, fragment)
                .commit();
    }

    /** Gọi sau khi đặt món thành công */
    public void openOrdersTab() {
        bottomNav.setSelectedItemId(R.id.nav_orders);
    }

    public void openMenuTab() {
        bottomNav.setSelectedItemId(R.id.nav_menu);
    }

    /** Cập nhật con số trên biểu tượng giỏ hàng */
    @Override
    public void onCartChanged() {
        int count = Cart.get().getTotalQuantity();
        BadgeDrawable badge = bottomNav.getOrCreateBadge(R.id.nav_cart);
        badge.setVisible(count > 0);
        badge.setNumber(count);
    }

    @Override
    public boolean onCreateOptionsMenu(Menu menu) {
        getMenuInflater().inflate(R.menu.menu_main, menu);
        return true;
    }

    @Override
    public boolean onOptionsItemSelected(@NonNull MenuItem item) {
        if (item.getItemId() == R.id.action_change_table) {
            new MaterialAlertDialogBuilder(this)
                    .setTitle("Đổi bàn?")
                    .setMessage("Bạn sẽ quét lại mã QR ở bàn mới. Món chưa gửi trong giỏ sẽ bị xóa.")
                    .setNegativeButton("Hủy", null)
                    .setPositiveButton("Quét lại", (dialog, which) -> {
                        Session.clearTable();
                        Cart.get().clear();
                        goToWelcome();
                    })
                    .show();
            return true;
        }
        return super.onOptionsItemSelected(item);
    }

    public void goToWelcome() {
        Intent intent = new Intent(this, WelcomeActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        startActivity(intent);
        finish();
    }
}