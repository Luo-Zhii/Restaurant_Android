// API cho khách hàng

const express = require('express');
const { query, transaction } = require('../db');
const { findOrders, findOrderById } = require('../orderQueries');
const { HttpError, parseId, requireText, optionalText, requireInt } = require('../utils');

//API cho khách: đặt đơn, xem đơn của mình, sửa/ hủy khi bếp chưa xác nhận
const router = express.Router();

//POST /api/orders { tableToken, deviceId, note, items: [{ foodId, quantity }] }
router.post('/', async (req, res) => {
    const body = req.body ?? {};
    const deviceId = requireText(body.deviceId, 'mã thiết bị');
    const table = await findTableByToken(body.tableToken);
    const items = readItems(body.items);
    const note = optionalText(body.note);

    //Lấy tên + giá từ CSDL, không tin giá do app gửi lên
    const foods = await query(
        'SELECT id, name, price, is_available FROM foods WHERE id = ANY($1::int[])',
        [items.map((item) => item.foodId)],
    );
    const foodById = new Map(foods.map((food) => [food.id, food]));
    for (const item of items) {
        const food = foodById.get(item.foodId);
        if (!food) throw new HttpError(400, 'Có món không còn trong thực đơn, vui lòng tải lại');
        if (!food.is_available) throw new HttpError(409, `Món "${food.name}" vừa hết, vui lòng bỏ khỏi giỏ hàng`);
    }
    const total = items.reduce((sum, item) => sum + item.quantity * foodById.get(item.foodId).price, 0);

    // Ghi đơn + chi tiết đơn trong 1 transaction
    const orderId = await transaction(async (client) => {
        const { rows } = await client.query(
        'INSERT INTO orders (table_id, device_id, note, total_amount) VALUES ($1, $2, $3, $4) RETURNING id',
        [table.id, deviceId, note, total],
        );
        for (const item of items) {
            const food = foodById.get(item.foodId);
            await client.query(
                `INSERT INTO order_items (order_id, food_id, food_name, quantity, unit_price)
                VALUES ($1, $2, $3, $4, $5)`,
                [rows[0].id, food.id, food.name, item.quantity, food.price],
            );
        }
        return rows[0].id;
    });

    res.status(201).json(await findOrderById(orderId));
});

// GET /api/orders?deviceId=...  -> các đơn đặt từ điện thoại này (mới nhất trước)
router.get('/', async (req, res) => {
    const deviceId = requireText(req.query.deviceId, 'mã thiết bị');
    res.json(await findOrders('o.device_id = $1', [deviceId]));
});

// GET /api/orders/:id  -> chi tiết 1 đơn
router.get('/:id', async (req, res) => {
    res.json(await findOrderById(parseId(req.params.id)));
});

// PUT /api/orders/:id  { deviceId, note, items }  -> sửa số lượng / bỏ bớt món khi đơn còn chờ
router.put('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const body = req.body ?? {};
    const deviceId = requireText(body.deviceId, 'mã thiết bị');
    const items = readItems(body.items);
    const note = optionalText(body.note);

    await transaction(async (client) => {
        await lockOwnPendingOrder(client, id, deviceId);

        const { rows } = await client.query('SELECT food_id FROM order_items WHERE order_id = $1', [id]);
        const foodIdsInOrder = new Set(rows.map((row) => row.food_id));
        for (const item of items) {
            if (!foodIdsInOrder.has(item.foodId)) {
                throw new HttpError(400, 'Chỉ được sửa số lượng hoặc bỏ bớt món. Muốn thêm món, hãy đặt đơn mới');
            }
        }

        // Bỏ những món không còn trong danh sách, cập nhật số lượng các món còn lại
        await client.query(
            'DELETE FROM order_items WHERE order_id = $1 AND NOT (food_id = ANY($2::int[]))',
            [id, items.map((item) => item.foodId)],
        );
        for (const item of items) {
            await client.query(
                'UPDATE order_items SET quantity = $1 WHERE order_id = $2 AND food_id = $3',
                [item.quantity, id, item.foodId],
            );
        }
        // Tính lại tổng tiền theo giá đã lưu lúc đặt
        await client.query(
            `UPDATE orders SET note = $1, updated_at = NOW(),
                total_amount = (SELECT COALESCE(SUM(quantity * unit_price), 0) FROM order_items WHERE order_id = $2)
            WHERE id = $2`,
            [note, id],
        );
    });

    res.json(await findOrderById(id));
});

// PATCH /api/orders/:id/cancel  { deviceId }  -> khách hủy đơn khi bếp chưa nhận
router.patch('/:id/cancel', async (req, res) => {
    const id = parseId(req.params.id);
    const deviceId = requireText(req.body?.deviceId, 'mã thiết bị');

    await transaction(async (client) => {
        await lockOwnPendingOrder(client, id, deviceId);
        await client.query("UPDATE orders SET status = 'CANCELLED', updated_at = NOW() WHERE id = $1", [id]);
    });

    res.json(await findOrderById(id));
});

//Hàm phụ

async function findTableByToken(token) {
    const rows = await query('SELECT id FROM dining_tables WHERE qr_token = $1', [String(token ?? '').toUpperCase()]);
    if (rows.length === 0) throw new HttpError(400, 'Mã bàn không hợp lệ, vui lòng quét lại mã QR trên bàn');
    return rows[0];
}

// Kiểm tra danh sách món, gộp các dòng trùng món: [{foodId:1,quantity:1},{foodId:1,quantity:2}] -> 1 dòng x3
function readItems(items) {
    if (!Array.isArray(items) || items.length === 0) throw new HttpError(400, 'Đơn phải có ít nhất 1 món');
    const quantityByFood = new Map();
    for (const item of items) {
        const foodId = requireInt(item?.foodId, 'Món', 1, 2147483647);
        const quantity = requireInt(item?.quantity, 'Số lượng', 1, 99);
        quantityByFood.set(foodId, (quantityByFood.get(foodId) ?? 0) + quantity);
    }
    return [...quantityByFood].map(([foodId, quantity]) => ({ foodId, quantity }));
}

// Khóa dòng đơn (FOR UPDATE) để bếp không đổi trạng thái đúng lúc khách đang sửa,
// rồi kiểm tra: đúng điện thoại đã đặt và đơn vẫn đang chờ
async function lockOwnPendingOrder(client, id, deviceId) {
    const { rows } = await client.query('SELECT device_id, status FROM orders WHERE id = $1 FOR UPDATE', [id]);
    if (rows.length === 0) throw new HttpError(404, 'Không tìm thấy đơn');
    if (rows[0].device_id !== deviceId) throw new HttpError(403, 'Bạn chỉ sửa được đơn đặt từ điện thoại này');
    if (rows[0].status !== 'PENDING') throw new HttpError(409, 'Bếp đã nhận đơn nên không sửa hoặc hủy được nữa');
}

module.exports = router;