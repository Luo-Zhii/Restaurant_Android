package com.example.foodorder.util;

import java.text.NumberFormat;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/** Định dạng tiền và thời gian về kiểu Việt Nam */
public final class Formats {

    private static final NumberFormat NUMBER = NumberFormat.getInstance(Locale.forLanguageTag("vi-VN"));

    private Formats() {
    }

    /** 55000 -> "55.000đ" */
    public static String money(long amount) {
        return NUMBER.format(amount) + "đ";
    }

    /** Viết gọn cho biểu đồ: 1250000 -> "1,3tr", 350000 -> "350k" */
    public static String shortMoney(long amount) {
        if (amount >= 1_000_000) {
            String text = String.format(Locale.US, "%.1f", amount / 1_000_000.0);
            if (text.endsWith(".0")) text = text.substring(0, text.length() - 2);
            return text.replace('.', ',') + "tr";
        }
        if (amount >= 1000) return (amount / 1000) + "k";
        return String.valueOf(amount);
    }

    /** Server trả giờ dạng "2026-12-04T03:32:10.123Z" (giờ quốc tế) -> "10:32 · 04/12" theo giờ điện thoại */
    public static String time(String isoTime) {
        if (isoTime == null) return "";
        try {
            SimpleDateFormat input = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
            input.setTimeZone(TimeZone.getTimeZone("UTC"));
            Date date = input.parse(isoTime);
            return new SimpleDateFormat("HH:mm · dd/MM", Locale.getDefault()).format(date);
        } catch (ParseException e) {
            return isoTime;
        }
    }

    /** "2026-12-04" -> "04/12" (dùng cho nhãn dưới cột biểu đồ) */
    public static String dayMonth(String date) {
        if (date == null || date.length() < 10) return "";
        return date.substring(8, 10) + "/" + date.substring(5, 7);
    }
} 