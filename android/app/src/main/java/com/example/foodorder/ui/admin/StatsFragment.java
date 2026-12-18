package com.example.foodorder.ui.admin;

import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.fragment.app.Fragment;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;

import com.example.foodorder.R;
import com.example.foodorder.data.api.ApiCallback;
import com.example.foodorder.data.api.ApiClient;
import com.example.foodorder.data.model.DailyRevenue;
import com.example.foodorder.data.model.StatsSummary;
import com.example.foodorder.data.model.TopFood;
import com.example.foodorder.util.Formats;
import com.google.android.material.button.MaterialButtonToggleGroup;

import java.util.ArrayList;
import java.util.List;

/** Thống kê: tổng doanh thu, số đơn, biểu đồ doanh thu theo ngày, top món bán chạy */
public class StatsFragment extends Fragment {

    private int days = 7;

    private SwipeRefreshLayout swipeRefresh;
    private TextView revenueValue;
    private TextView doneValue;
    private TextView cancelledValue;
    private TextView averageValue;
    private TextView chartTitle;
    private BarChartView chart;
    private LinearLayout topFoodsContainer;

    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container,
                             @Nullable Bundle savedInstanceState) {
        return inflater.inflate(R.layout.fragment_stats, container, false);
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        swipeRefresh = view.findViewById(R.id.swipe_refresh);
        chartTitle = view.findViewById(R.id.chart_title);
        chart = view.findViewById(R.id.chart);
        topFoodsContainer = view.findViewById(R.id.top_foods_container);

        // 4 ô số liệu dùng chung layout item_stat_card
        revenueValue = setupCard(view, R.id.card_revenue, "Doanh thu");
        doneValue = setupCard(view, R.id.card_done, "Đơn hoàn thành");
        cancelledValue = setupCard(view, R.id.card_cancelled, "Đơn hủy / từ chối");
        averageValue = setupCard(view, R.id.card_average, "Trung bình mỗi đơn");

        MaterialButtonToggleGroup rangeGroup = view.findViewById(R.id.range_group);
        rangeGroup.addOnButtonCheckedListener((group, checkedId, isChecked) -> {
            if (!isChecked) return;
            if (checkedId == R.id.range_today) days = 1;
            else if (checkedId == R.id.range_30) days = 30;
            else days = 7;
            loadAll();
        });

        swipeRefresh.setOnRefreshListener(this::loadAll);
        loadAll();
    }

    private TextView setupCard(View root, int cardId, String label) {
        View card = root.findViewById(cardId);
        ((TextView) card.findViewById(R.id.stat_label)).setText(label);
        return card.findViewById(R.id.stat_value);
    }

    private void loadAll() {
        swipeRefresh.setRefreshing(true);
        chartTitle.setText(days == 1 ? "Doanh thu hôm nay" : "Doanh thu " + days + " ngày gần nhất");
        loadSummary();
        loadRevenue();
        loadTopFoods();
    }

    private void loadSummary() {
        ApiClient.get().getSummary(days).enqueue(new ApiCallback<StatsSummary>(getViewLifecycleOwner()) {
            @Override
            protected void onSuccess(StatsSummary data) {
                swipeRefresh.setRefreshing(false);
                revenueValue.setText(Formats.money(data.revenue));
                doneValue.setText(String.valueOf(data.doneOrders));
                cancelledValue.setText(String.valueOf(data.cancelledOrders));
                averageValue.setText(Formats.money(data.averageOrderValue));
            }

            @Override
            protected void onError(String message) {
                swipeRefresh.setRefreshing(false);
                Toast.makeText(requireContext(), message, Toast.LENGTH_LONG).show();
            }
        });
    }

    private void loadRevenue() {
        ApiClient.get().getRevenue(days).enqueue(new ApiCallback<List<DailyRevenue>>(getViewLifecycleOwner()) {
            @Override
            protected void onSuccess(List<DailyRevenue> data) {
                List<String> labels = new ArrayList<>();
                List<Long> values = new ArrayList<>();
                for (DailyRevenue day : data) {
                    labels.add(Formats.dayMonth(day.date));
                    values.add(day.revenue);
                }
                chart.setData(labels, values);
            }

            @Override
            protected void onError(String message) {
                // đã báo lỗi ở loadSummary
            }
        });
    }

    private void loadTopFoods() {
        ApiClient.get().getTopFoods(days, 5).enqueue(new ApiCallback<List<TopFood>>(getViewLifecycleOwner()) {
            @Override
            protected void onSuccess(List<TopFood> foods) {
                topFoodsContainer.removeAllViews();
                if (foods.isEmpty()) {
                    TextView empty = new TextView(requireContext());
                    empty.setText("Chưa bán được món nào trong khoảng thời gian này");
                    empty.setPadding(0, 16, 0, 16);
                    topFoodsContainer.addView(empty);
                    return;
                }
                LayoutInflater inflater = getLayoutInflater();
                for (int i = 0; i < foods.size(); i++) {
                    TopFood food = foods.get(i);
                    View row = inflater.inflate(R.layout.item_top_food, topFoodsContainer, false);
                    ((TextView) row.findViewById(R.id.top_rank)).setText(String.valueOf(i + 1));
                    ((TextView) row.findViewById(R.id.top_name)).setText(food.name);
                    ((TextView) row.findViewById(R.id.top_detail))
                            .setText(food.quantity + " phần · " + Formats.money(food.revenue));
                    topFoodsContainer.addView(row);
                }
            }

            @Override
            protected void onError(String message) {
                // đã báo lỗi ở loadSummary
            }
        });
    }
}