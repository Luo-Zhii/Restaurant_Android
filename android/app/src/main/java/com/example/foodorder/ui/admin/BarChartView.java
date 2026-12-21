package com.example.foodorder.ui.admin;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.util.AttributeSet;
import android.util.TypedValue;
import android.view.View;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.content.ContextCompat;

import com.example.foodorder.R;
import com.example.foodorder.util.Formats;

import java.util.ArrayList;
import java.util.List;

/** Biểu đồ cột vẽ bằng Canvas: mỗi cột là doanh thu 1 ngày */
public class BarChartView extends View {

    private final Paint barPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint textPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint axisPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF bar = new RectF();
    private final float density;

    private List<String> labels = new ArrayList<>();
    private List<Long> values = new ArrayList<>();

    public BarChartView(Context context) {
        this(context, null);
    }

    public BarChartView(Context context, @Nullable AttributeSet attrs) {
        super(context, attrs);
        density = getResources().getDisplayMetrics().density;

        barPaint.setColor(ContextCompat.getColor(context, R.color.brand));
        axisPaint.setColor(ContextCompat.getColor(context, R.color.divider));
        axisPaint.setStrokeWidth(density);
        textPaint.setColor(ContextCompat.getColor(context, R.color.text_secondary));
        textPaint.setTextAlign(Paint.Align.CENTER);
        textPaint.setTextSize(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, 11,
                getResources().getDisplayMetrics()));
    }

    public void setData(List<String> labels, List<Long> values) {
        this.labels = labels;
        this.values = values;
        invalidate(); // yêu cầu vẽ lại
    }

    @Override
    protected void onDraw(@NonNull Canvas canvas) {
        super.onDraw(canvas);
        int count = values.size();
        if (count == 0) return;

        float labelSpace = 20 * density;  // chỗ ghi ngày bên dưới
        float valueSpace = 18 * density;  // chỗ ghi số tiền bên trên cột
        float left = getPaddingLeft();
        float right = getWidth() - getPaddingRight();
        float top = getPaddingTop() + valueSpace;
        float bottom = getHeight() - getPaddingBottom() - labelSpace;

        long max = 1;
        for (long value : values) max = Math.max(max, value);

        float slot = (right - left) / count;  // bề rộng dành cho mỗi cột
        float barWidth = slot * 0.6f;
        canvas.drawLine(left, bottom, right, bottom, axisPaint);

        // 30 ngày thì cột rất hẹp: chỉ ghi nhãn cách vài ngày một lần, không ghi số tiền
        int labelStep = count > 10 ? (int) Math.ceil(count / 6.0) : 1;
        boolean showValues = count <= 10;

        for (int i = 0; i < count; i++) {
            long value = values.get(i);
            float centerX = left + slot * i + slot / 2;
            float barHeight = (bottom - top) * value / max;

            bar.set(centerX - barWidth / 2, bottom - barHeight, centerX + barWidth / 2, bottom);
            canvas.drawRoundRect(bar, 4 * density, 4 * density, barPaint);

            if (showValues && value > 0) {
                canvas.drawText(Formats.shortMoney(value), centerX, bottom - barHeight - 5 * density, textPaint);
            }
            boolean lastLabelTooClose = i != count - 1 && (count - 1 - i) < labelStep;
            if (i % labelStep == 0 && !lastLabelTooClose || i == count - 1) {
                canvas.drawText(labels.get(i), centerX, bottom + labelSpace - 5 * density, textPaint);
            }
        }
    }
}