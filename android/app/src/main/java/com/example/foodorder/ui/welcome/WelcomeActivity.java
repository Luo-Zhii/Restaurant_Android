package com.example.foodorder.ui.welcome;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.widget.ProgressBar;
import android.widget.Toast;

import androidx.activity.result.ActivityResultLauncher;
import androidx.appcompat.app.AppCompatActivity;

import com.example.foodorder.R;
import com.example.foodorder.data.Cart;
import com.example.foodorder.data.Session;
import com.example.foodorder.data.api.ApiCallback;
import com.example.foodorder.data.api.ApiClient;
import com.example.foodorder.data.model.TableInfo;
import com.example.foodorder.ui.admin.AdminActivity;
import com.example.foodorder.ui.customer.MainActivity;
import com.example.foodorder.util.InputDialog;
import com.google.android.material.button.MaterialButton;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.journeyapps.barcodescanner.ScanContract;
import com.journeyapps.barcodescanner.ScanOptions;

import java.util.Collections;
import java.util.Locale;

/**
 * Màn hình khách quét mã QR dán trên bàn để biết đang ngồi bàn nào.
 * Nội dung QR: http://192.168.1.5:3000/order/?token=K8SY3Y ,
 * (camera thường mở trang web gọi món còn app thì đọc mã bàn và địa chỉ server từ chính link này)
 */
public class WelcomeActivity extends AppCompatActivity {

    private ProgressBar progress;
    private MaterialButton scanButton;

    // Mở màn quét QR của thư viện ZXing, quét xong kết quả trả về
    private final ActivityResultLauncher<ScanOptions> qrScanner =
            registerForActivityResult(new ScanContract(), result -> {
                if (result.getContents() != null) handleQrText(result.getContents());
            });

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_welcome);

        progress = findViewById(R.id.progress);
        scanButton = findViewById(R.id.btn_scan);

        scanButton.setOnClickListener(v -> openScanner());
        findViewById(R.id.btn_enter_code).setOnClickListener(v -> askTableCode());
        View staffButton = findViewById(R.id.btn_staff);
        staffButton.setOnClickListener(v -> askStaffPin());
        staffButton.setOnLongClickListener(v -> {
            askServerUrl();
            return true;
        });

        if (Session.getTable() != null) {
            // Đã quét QR trước đó và vẫn còn hiệu lực -> vào thẳng thực đơn
            openMenu();
        }
    }

    private void openScanner() {
        ScanOptions options = new ScanOptions();
        options.setDesiredBarcodeFormats(ScanOptions.QR_CODE);
        options.setPrompt("Đưa mã QR dán trên bàn vào khung hình");
        options.setBeepEnabled(true);
        options.setOrientationLocked(false);
        qrScanner.launch(options);
    }

    /** Nhận nội dung QR (http://192.168.1.5:3000/order/?token=K8SY3Y) hoặc mã bàn gõ tay (K8SY3Y) */
    private void handleQrText(String text) {
        String value = text.trim();
        String token = null;

        Uri uri = Uri.parse(value);
        if (uri.isHierarchical() && uri.getQueryParameter("token") != null) {
            token = uri.getQueryParameter("token");
            // Link http://192.168.1.5:3000/... chứa luôn địa chỉ server (Em sẽ cải tiến để dùng domain thật sau trên toàn project)
            if ("http".equals(uri.getScheme()) || "https".equals(uri.getScheme())) {
                Session.setServerUrl(uri.getScheme() + "://" + uri.getAuthority() + "/");
            }
        } else if (value.matches("[A-Za-z0-9]{6}")) {
            token = value;
        }

        if (token == null) {
            showError("Đây không phải mã QR gọi món của quán.");
            return;
        }
        verifyTable(token.toUpperCase(Locale.ROOT));
    }

    /** Hỏi server mã bàn có đúng không, đúng thì lưu lại và mở thực đơn */
    private void verifyTable(String token) {
        setLoading(true);
        ApiClient.get().verifyTable(token).enqueue(new ApiCallback<TableInfo>(this) {
            @Override
            protected void onSuccess(TableInfo table) {
                setLoading(false);
                TableInfo oldTable = Session.getTable();
                if (oldTable == null || oldTable.id != table.id) Cart.get().clear(); // sang bàn khác thì làm trống giỏ
                Session.saveTable(table);
                Toast.makeText(WelcomeActivity.this, "Chào mừng bạn đến " + table.name, Toast.LENGTH_SHORT).show();
                openMenu();
            }

            @Override
            protected void onError(String message) {
                setLoading(false);
                showError(message);
            }
        });
    }

    private void openMenu() {
        Intent intent = new Intent(this, MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        startActivity(intent);
        finish();
    }

    /** Dự phòng khi camera không quét được: gõ mã bàn in dưới mã QR */
    private void askTableCode() {
        InputDialog.show(this, "Nhập mã bàn", "Mã 6 ký tự in dưới mã QR", "",
                InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS,
                code -> {
                    if (!code.isEmpty()) handleQrText(code);
                });
    }

    private void askStaffPin() {
        InputDialog.show(this, "Dành cho nhân viên", "Mã PIN", "",
                InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD,
                pin -> {
                    if (pin.isEmpty()) return;
                    setLoading(true);
                    ApiClient.get().verifyPin(Collections.singletonMap("pin", pin)).enqueue(new ApiCallback<Void>(this) {
                        @Override
                        protected void onSuccess(Void data) {
                            setLoading(false);
                            Session.setStaffPin(pin);
                            startActivity(new Intent(WelcomeActivity.this, AdminActivity.class));
                        }

                        @Override
                        protected void onError(String message) {
                            setLoading(false);
                            showError(message);
                        }
                    });
                });
    }

    /** Đổi địa chỉ server bằng tay (thường không cần: quét QR là app tự lấy địa chỉ từ link) */
    private void askServerUrl() {
        InputDialog.show(this, "Địa chỉ máy chủ", "Ví dụ: http://192.168.1.5:3000/", Session.getServerUrl(),
                InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI,
                url -> {
                    if (!url.startsWith("http://") && !url.startsWith("https://")) {
                        showError("Địa chỉ phải bắt đầu bằng http://");
                        return;
                    }
                    Session.setServerUrl(url);
                    Toast.makeText(this, "Đã lưu: " + Session.getServerUrl(), Toast.LENGTH_SHORT).show();
                });
    }

    private void setLoading(boolean loading) {
        progress.setVisibility(loading ? View.VISIBLE : View.GONE);
        scanButton.setEnabled(!loading);
    }

    private void showError(String message) {
        new MaterialAlertDialogBuilder(this)
                .setTitle("Không thực hiện được")
                .setMessage(message)
                .setPositiveButton("OK", null)
                .show();
    }
}