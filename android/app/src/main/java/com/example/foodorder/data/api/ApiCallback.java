package com.example.foodorder.data.api;

import androidx.annotation.NonNull;
import androidx.lifecycle.Lifecycle;
import androidx.lifecycle.LifecycleOwner;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import okhttp3.ResponseBody;
import retrofit2.Call;
import retrofit2.Callback;
import retrofit2.Response;

/**
 * Callback dùng chung cho mọi lời gọi API, chỉ còn 2 trường hợp: onSuccess / onError.
 * - Đọc câu báo lỗi tiếng Việt từ server: {"message": "..."}
 * - Bỏ qua kết quả nếu màn hình đã đóng (tránh crash).
 */
public abstract class ApiCallback<T> implements Callback<T> {

    private final LifecycleOwner owner;

    /** owner: Activity (this) hoặc getViewLifecycleOwner() trong Fragment */
    protected ApiCallback(LifecycleOwner owner) {
        this.owner = owner;
    }

    protected abstract void onSuccess(T data);

    protected abstract void onError(String message);

    @Override
    public void onResponse(@NonNull Call<T> call, @NonNull Response<T> response) {
        if (isScreenClosed()) return;
        if (response.isSuccessful()) {
            onSuccess(response.body());
        } else {
            onError(readErrorMessage(response));
        }
    }

    @Override
    public void onFailure(@NonNull Call<T> call, @NonNull Throwable error) {
        if (isScreenClosed() || call.isCanceled()) return;
        onError("Không kết nối được máy chủ. Kiểm tra Wi-Fi và địa chỉ server.");
    }

    private boolean isScreenClosed() {
        return owner.getLifecycle().getCurrentState() == Lifecycle.State.DESTROYED;
    }

    private String readErrorMessage(Response<T> response) {
        try (ResponseBody body = response.errorBody()) {
            if (body != null) {
                JsonObject json = JsonParser.parseString(body.string()).getAsJsonObject();
                if (json.has("message")) return json.get("message").getAsString();
            }
        } catch (Exception ignored) {
            // Server không trả JSON -> dùng câu báo lỗi chung tại return
        }
        return "Lỗi máy chủ (mã " + response.code() + ")";
    }
}