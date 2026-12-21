package com.example.foodorder.data.api;

import com.example.foodorder.data.Session;

import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import retrofit2.Retrofit;
import retrofit2.converter.gson.GsonConverterFactory;

/** Tạo (1 lần) đối tượng Retrofit để gọi API. Dùng: ApiClient.get().getFoods(...) */
public final class ApiClient {

    private static ApiService service;
    private static String currentBaseUrl;

    private ApiClient() {
    }

    public static synchronized ApiService get() {
        String baseUrl = Session.getServerUrl();
        // Lần đầu, hoặc người dùng vừa đổi địa chỉ server -> tạo lại
        if (service == null || !baseUrl.equals(currentBaseUrl)) {
            OkHttpClient http = new OkHttpClient.Builder()
                    .connectTimeout(8, TimeUnit.SECONDS)
                    .readTimeout(15, TimeUnit.SECONDS)
                    .addInterceptor(chain -> {
                        // Đang ở chế độ nhân viên thì gắn mã PIN vào mọi request
                        Request.Builder request = chain.request().newBuilder();
                        String pin = Session.getStaffPin();
                        if (pin != null) request.header("x-staff-pin", pin);
                        return chain.proceed(request.build());
                    })
                    .build();

            service = new Retrofit.Builder()
                    .baseUrl(baseUrl)
                    .client(http)
                    .addConverterFactory(GsonConverterFactory.create())
                    .build()
                    .create(ApiService.class);
            currentBaseUrl = baseUrl;
        }
        return service;
    }
}