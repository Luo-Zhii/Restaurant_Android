const { query } = require('./db');
const { HttpError } = require('./utils');

// Câu SELECT dùng chung : lấy đơn + tên bàn + danh sách món
// gộp thành mảng json

const ORDER_SELECT = `
    SELECT o.id, o.status, o.note, o.kitchen_note AS "kitchenNote",
        o.total_amount AS "totalAmount", o.created_at AS "createdAt", o.updated_at AS "updatedAt",
        o.table_id AS "tableId", t.name AS "tableName",
        COALESCE(
            json_agg(json_build_object(
                'id', i.id, 'foodId', i.food_id, 'foodName', i.food_name,
                'quantity', i.quantity, 'unitPrice', i.unit_price
            ) ORDER BY i.id) FILTER (WHERE i.id IS NOT NULL),
            '[]'
        ) AS items
    FROM orders o
    JOIN dining_tables t ON t.id = o.table_id
    LEFT JOIN order_items i ON i.order_id = o.id`;

// Lấy danh sách đơn theo điều kiện ví dụ: findOrders('o.device_id = $1', [deviceId])
async function findOrders(where, params, orderBy = 'o.created_at DESC', limit = 50) {
    return query(
        `${ORDER_SELECT}
        WHERE ${where}
        GROUP BY o.id, t.name
        ORDER BY ${orderBy}
        LIMIT ${Number(limit)}`,
        params,
    );        
}

//Lấy 1 đơn theo id, không có thì báo lỗi 404
async function findOrderById(id) {
    const rows = await findOrders('o.id = $1', [id], 'o.id', 1);
    if (rows.length === 0) throw new HttpError(404, 'Không tìm thấy đơn');
    return rows[0];
}

module.exports = { findOrders, findOrderById };