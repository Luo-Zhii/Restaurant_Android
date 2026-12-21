package com.example.foodorder.data.api;

import com.example.foodorder.data.model.Category;
import com.example.foodorder.data.model.DailyRevenue;
import com.example.foodorder.data.model.Food;
import com.example.foodorder.data.model.Order;
import com.example.foodorder.data.model.StatsSummary;
import com.example.foodorder.data.model.TableInfo;
import com.example.foodorder.data.model.TopFood;

import java.util.List;
import java.util.Map;

import retrofit2.Call;
import retrofit2.http.Body;
import retrofit2.http.DELETE;
import retrofit2.http.GET;
import retrofit2.http.PATCH;
import retrofit2.http.POST;
import retrofit2.http.PUT;
import retrofit2.http.Path;
import retrofit2.http.Query;

/** Khai báo các API của server. Retrofit tự sinh code gọi HTTP từ interface này. */
public interface ApiService {

    // Bàn: kiểm tra mã QR 
    @GET("api/tables/verify")
    Call<TableInfo> verifyTable(@Query("token") String token);

    // Thực đơn
    @GET("api/categories")
    Call<List<Category>> getCategories();

    /** keyword, categoryId có thể null (bỏ qua điều kiện đó) */
    @GET("api/foods")
    Call<List<Food>> getFoods(@Query("keyword") String keyword, @Query("categoryId") Integer categoryId);

    // Đơn của khách
    @POST("api/orders")
    Call<Order> createOrder(@Body OrderRequest body);

    @GET("api/orders")
    Call<List<Order>> getMyOrders(@Query("deviceId") String deviceId);

    @GET("api/orders/{id}")
    Call<Order> getOrder(@Path("id") int id);

    @PUT("api/orders/{id}")
    Call<Order> updateOrder(@Path("id") int id, @Body OrderRequest body);

    @PATCH("api/orders/{id}/cancel")
    Call<Order> cancelOrder(@Path("id") int id, @Body Map<String, String> body);

    // Nhân viên (cần mã PIN, ApiClient tự gắn header x-staff-pin)
    @POST("api/staff/verify")
    Call<Void> verifyPin(@Body Map<String, String> body);

    @POST("api/categories")
    Call<Category> createCategory(@Body Category category);

    @PUT("api/categories/{id}")
    Call<Category> updateCategory(@Path("id") int id, @Body Category category);

    @DELETE("api/categories/{id}")
    Call<Void> deleteCategory(@Path("id") int id);

    @POST("api/foods")
    Call<Food> createFood(@Body Food food);

    @PUT("api/foods/{id}")
    Call<Food> updateFood(@Path("id") int id, @Body Food food);

    @DELETE("api/foods/{id}")
    Call<Void> deleteFood(@Path("id") int id);

    // Thống kê
    @GET("api/stats/summary")
    Call<StatsSummary> getSummary(@Query("days") int days);

    @GET("api/stats/revenue")
    Call<List<DailyRevenue>> getRevenue(@Query("days") int days);

    @GET("api/stats/top-foods")
    Call<List<TopFood>> getTopFoods(@Query("days") int days, @Query("limit") int limit);
}