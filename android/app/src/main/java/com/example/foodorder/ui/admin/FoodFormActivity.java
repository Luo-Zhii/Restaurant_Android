package com.example.foodorder.ui.admin;

import android.os.Bundle;
import android.view.Menu;
import android.view.MenuItem;
import android.widget.ArrayAdapter;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.Spinner;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;

import com.example.foodorder.R;
import com.example.foodorder.data.Session;
import com.example.foodorder.data.api.ApiCallback;
import com.example.foodorder.data.api.ApiClient;
import com.example.foodorder.data.model.Category;
import com.example.foodorder.data.model.Food;
import com.example.foodorder.util.Images;
import com.google.android.material.appbar.MaterialToolbar;
import com.google.android.material.button.MaterialButton;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.google.android.material.materialswitch.MaterialSwitch;
import com.google.android.material.textfield.TextInputLayout;

import java.util.ArrayList;
import java.util.List;

import retrofit2.Call;

/** Form thêm món mới / sửa món. Mở kèm EXTRA_FOOD là sửa, không kèm là thêm mới. */
public class FoodFormActivity extends AppCompatActivity {

    public static final String EXTRA_FOOD = "food";

    private Food editing; // null = đang thêm món mới
    private final List<Category> categories = new ArrayList<>();
    private ArrayAdapter<Category> categoryAdapter;

    private ImageView preview;
    private TextInputLayout nameLayout;
    private TextInputLayout priceLayout;
    private EditText nameInput;
    private EditText priceInput;
    private EditText descriptionInput;
    private EditText imageInput;
    private Spinner categorySpinner;
    private MaterialSwitch availableSwitch;
    private MaterialButton saveButton;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (Session.getStaffPin() == null) {
            finish();
            return;
        }
        setContentView(R.layout.activity_food_form);

        editing = (Food) getIntent().getSerializableExtra(EXTRA_FOOD);

        MaterialToolbar toolbar = findViewById(R.id.toolbar);
        setSupportActionBar(toolbar);
        toolbar.setTitle(editing == null ? "Thêm món" : "Sửa món");
        toolbar.setNavigationIcon(R.drawable.ic_arrow_back);
        toolbar.setNavigationOnClickListener(v -> finish());

        preview = findViewById(R.id.food_image);
        nameLayout = findViewById(R.id.name_layout);
        priceLayout = findViewById(R.id.price_layout);
        nameInput = findViewById(R.id.name_input);
        priceInput = findViewById(R.id.price_input);
        descriptionInput = findViewById(R.id.description_input);
        imageInput = findViewById(R.id.image_input);
        categorySpinner = findViewById(R.id.category_spinner);
        availableSwitch = findViewById(R.id.available_switch);
        saveButton = findViewById(R.id.btn_save);

        categoryAdapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, categories);
        categoryAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        categorySpinner.setAdapter(categoryAdapter);

        if (editing != null) {
            nameInput.setText(editing.name);
            priceInput.setText(String.valueOf(editing.price));
            descriptionInput.setText(editing.description);
            imageInput.setText(editing.imageUrl);
            availableSwitch.setChecked(editing.isAvailable);
        } else {
            availableSwitch.setChecked(true);
        }

        imageInput.setOnFocusChangeListener((v, hasFocus) -> {
            if (!hasFocus) Images.loadFood(preview, imageInput.getText().toString().trim());
        });
        Images.loadFood(preview, editing == null ? null : editing.imageUrl);

        saveButton.setOnClickListener(v -> save());
        loadCategories();
    }

    private void loadCategories() {
        saveButton.setEnabled(false);
        ApiClient.get().getCategories().enqueue(new ApiCallback<List<Category>>(this) {
            @Override
            protected void onSuccess(List<Category> data) {
                categories.clear();
                categories.addAll(data);
                categoryAdapter.notifyDataSetChanged();
                if (categories.isEmpty()) {
                    showError("Chưa có danh mục nào. Hãy tạo danh mục ở tab Danh mục trước.");
                    return;
                }
                if (editing != null) {
                    for (int i = 0; i < categories.size(); i++) {
                        if (categories.get(i).id == editing.categoryId) categorySpinner.setSelection(i);
                    }
                }
                saveButton.setEnabled(true);
            }

            @Override
            protected void onError(String message) {
                showError(message);
            }
        });
    }

    private void save() {
        String name = nameInput.getText().toString().trim();
        nameLayout.setError(name.isEmpty() ? "Nhập tên món" : null);

        int price = -1;
        try {
            price = Integer.parseInt(priceInput.getText().toString().trim());
        } catch (NumberFormatException ignored) {
            // để price = -1, báo lỗi bên dưới
        }
        priceLayout.setError(price < 0 ? "Nhập giá là số, ví dụ 45000" : null);

        Category category = (Category) categorySpinner.getSelectedItem();
        if (name.isEmpty() || price < 0 || category == null) return;

        Food food = new Food();
        food.name = name;
        food.price = price;
        food.categoryId = category.id;
        food.description = descriptionInput.getText().toString().trim();
        food.imageUrl = imageInput.getText().toString().trim();
        food.isAvailable = availableSwitch.isChecked();

        Call<Food> call = editing == null
                ? ApiClient.get().createFood(food)
                : ApiClient.get().updateFood(editing.id, food);

        saveButton.setEnabled(false);
        call.enqueue(new ApiCallback<Food>(this) {
            @Override
            protected void onSuccess(Food saved) {
                Toast.makeText(FoodFormActivity.this, "Đã lưu " + saved.name, Toast.LENGTH_SHORT).show();
                finish();
            }

            @Override
            protected void onError(String message) {
                saveButton.setEnabled(true);
                showError(message);
            }
        });
    }

    @Override
    public boolean onCreateOptionsMenu(Menu menu) {
        if (editing != null) getMenuInflater().inflate(R.menu.menu_food_form, menu);
        return true;
    }

    @Override
    public boolean onOptionsItemSelected(@NonNull MenuItem item) {
        if (item.getItemId() == R.id.action_delete) {
            new MaterialAlertDialogBuilder(this)
                    .setTitle("Xóa món?")
                    .setMessage("Xóa \"" + editing.name + "\" khỏi thực đơn.")
                    .setNegativeButton("Hủy", null)
                    .setPositiveButton("Xóa", (dialog, which) -> deleteFood())
                    .show();
            return true;
        }
        return super.onOptionsItemSelected(item);
    }

    private void deleteFood() {
        ApiClient.get().deleteFood(editing.id).enqueue(new ApiCallback<Void>(this) {
            @Override
            protected void onSuccess(Void data) {
                Toast.makeText(FoodFormActivity.this, "Đã xóa món", Toast.LENGTH_SHORT).show();
                finish();
            }

            @Override
            protected void onError(String message) {
                showError(message);
            }
        });
    }

    private void showError(String message) {
        new MaterialAlertDialogBuilder(this)
                .setTitle("Không thực hiện được")
                .setMessage(message)
                .setPositiveButton("OK", null)
                .show();
    }
}