// Api thống kê
const express = require('express');
const { query } = require('../db');
const config = require('../config');

// API THỐNG KÊ (đã được bảo vệ bằng mã PIN ở server.js). Chỉ tính đơn "Hoàn thành" vào doanh thu.
const router = express.Router();

// ?days=1 là hôm nay, ?days=7 là 7 ngày gần nhất (tính cả hôm nay)
function readDays(value) {
    const days = Number(value ?? 7);
    return Number.isInteger(days) && days >= 1 && days <= 90 ? days : 7;
}

// Điều kiện "đơn đặt trong N ngày gần nhất" theo giờ Việt Nam. $1 = múi giờ, $2 = số ngày
const IN_RANGE = `o.created_at >= ((NOW() AT TIME ZONE $1)::date - ($2::int - 1))::timestamp AT TIME ZONE $1`;

// GET /api/stats/summary?days=7  -> tổng doanh thu, số đơn
router.get('/summary', async (req, res) => {
    const days = readDays(req.query.days);
    const rows = await query(
        `SELECT
            COALESCE(SUM(o.total_amount) FILTER (WHERE o.status = 'DONE'), 0) AS revenue,
            COUNT(*) FILTER (WHERE o.status = 'DONE')                         AS "doneOrders",
            COUNT(*) FILTER (WHERE o.status IN ('CANCELLED', 'REJECTED'))     AS "cancelledOrders",
            COUNT(*) FILTER (WHERE o.status IN ('PENDING', 'COOKING'))        AS "activeOrders"
        FROM orders o
        WHERE ${IN_RANGE}`,
        [config.timeZone, days],
    );
    const summary = rows[0];
    summary.averageOrderValue = summary.doneOrders ? Math.round(summary.revenue / summary.doneOrders) : 0;
    summary.days = days;
    res.json(summary);
});

// GET /api/stats/revenue?days=7  -> doanh thu từng ngày (ngày không có đơn vẫn trả về 0)
router.get('/revenue', async (req, res) => {
    const days = readDays(req.query.days);
    const rows = await query(
        `WITH day_list AS (
            SELECT generate_series(
                ((NOW() AT TIME ZONE $1)::date - ($2::int - 1))::timestamp,
                (NOW() AT TIME ZONE $1)::date::timestamp,
                INTERVAL '1 day')::date AS day
        )
        SELECT to_char(d.day, 'YYYY-MM-DD')    AS date,
            COALESCE(SUM(o.total_amount), 0) AS revenue,
            COUNT(o.id)                      AS orders
        FROM day_list d
        LEFT JOIN orders o ON o.status = 'DONE' AND (o.created_at AT TIME ZONE $1)::date = d.day
        GROUP BY d.day
        ORDER BY d.day`,
        [config.timeZone, days],
    );
    res.json(rows);
});

// GET /api/stats/top-foods?days=7&limit=5  -> món bán chạy nhất
router.get('/top-foods', async (req, res) => {
    const days = readDays(req.query.days);
    const limit = Math.min(Math.max(Number(req.query.limit) || 5, 1), 20);
    const rows = await query(
        `SELECT i.food_name                    AS name,
            SUM(i.quantity)                AS quantity,
            SUM(i.quantity * i.unit_price) AS revenue
        FROM order_items i
        JOIN orders o ON o.id = i.order_id
        WHERE o.status = 'DONE' AND ${IN_RANGE}
        GROUP BY i.food_name
        ORDER BY quantity DESC, revenue DESC
        LIMIT $3`,
        [config.timeZone, days, limit],
    );
    res.json(rows);
});

module.exports = router;