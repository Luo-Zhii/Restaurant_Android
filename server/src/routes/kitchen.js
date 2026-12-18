//Api bếp 
const express = require('express');
const { query } = require('../db');
const { findOrders, findOrderById } = require('../orderQueries');
const { HttpError, parseId, optionalText } = require('../utils');

// API cho NHÀ BẾP (đã được bảo vệ bằng mã PIN ở server.js)
const router = express.Router();

// Trạng thái mới -> các trạng thái cũ được phép chuyển sang
// Chờ xác nhận -> Đang nấu -> Hoàn thành;  Chờ / Đang nấu -> Từ chối
const ALLOWED_FROM = {
    COOKING: ['PENDING'],
    DONE: ['COOKING'],
    REJECTED: ['PENDING', 'COOKING'],
};

const STATUS_LABELS = {
    PENDING: 'Chờ xác nhận',
    COOKING: 'Đang nấu',
    DONE: 'Hoàn thành',
    CANCELLED: 'Khách đã hủy',
    REJECTED: 'Bếp đã từ chối',
};

// GET /api/kitchen/orders  -> đơn đang chờ / đang nấu (cũ nhất lên đầu) + 12 đơn vừa kết thúc
router.get('/orders', async (req, res) => {
    const active = await findOrders("o.status IN ('PENDING', 'COOKING')", [], 'o.created_at ASC', 100);
    const finished = await findOrders(
        "o.status IN ('DONE', 'REJECTED', 'CANCELLED') AND o.updated_at > NOW() - INTERVAL '3 hours'",
        [], 'o.updated_at DESC', 12,
    );
    res.json([...active, ...finished]);
});

// PATCH /api/kitchen/orders/:id/status  { status, kitchenNote }
router.patch('/orders/:id/status', async (req, res) => {
    const id = parseId(req.params.id);
    const status = String(req.body?.status ?? '');
    const allowedFrom = ALLOWED_FROM[status];
    if (!allowedFrom) throw new HttpError(400, 'Trạng thái không hợp lệ');
    const kitchenNote = optionalText(req.body?.kitchenNote);

    // Chỉ cập nhật khi đơn đang ở trạng thái hợp lệ (ví dụ khách vừa hủy thì không nhận được nữa)
    const rows = await query(
        `UPDATE orders
        SET status = $1, updated_at = NOW(),
            kitchen_note = CASE WHEN $2 = '' THEN kitchen_note ELSE $2 END
        WHERE id = $3 AND status = ANY($4::text[])
        RETURNING id`,
        [status, kitchenNote, id, allowedFrom],
    );
    if (rows.length === 0) {
        const order = await findOrderById(id); // báo 404 nếu đơn không tồn tại
        throw new HttpError(409, `Không đổi được vì đơn đang ở trạng thái "${STATUS_LABELS[order.status]}"`);
    }
    res.json(await findOrderById(id));
});

module.exports = router;