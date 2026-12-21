const crypto = require('node:crypto');
const express = require('express');
const QRCode = require('qrcode');
const { query } = require('../db');
const config = require('../config');
const requireStaff = require('../middleware/requireStaff');
const { HttpError, parseId, requireText } = require('../utils');

const router = express.Router();

//Mã bàn 6 ký tự, bỏ các ký tự dễ nhầm (0/O, 1/I/L)
const TOKEN_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function newToken() {
    let token = '';
    for (let i = 0; i < 6; i++) token += TOKEN_CHARS[crypto.randomInt(TOKEN_CHARS.length)];
    return token;
}

//GET /api/tables/verify?token=K8SY3Y  (khách)
// App gọi sau khi quét QR để biết đang ngồi bàn nào
router.get('/verify', async (req, res) => {
    const token = String(req.query.token ?? '').trim().toUpperCase();
    const rows = await query('SELECT id, name FROM dining_tables WHERE qr_token = $1', [token]);
    if (rows.length === 0) throw new HttpError(404, 'Mã QR không hợp lệ hoặc bàn không còn sử dụng');
    res.json({ ...rows[0], token });
});

// Các API bên dưới chỉ dành cho nhân viên
router.use(requireStaff);

//GET /api/tables  -> danh sách bàn kèm ảnh QR (dùng cho trang in mã QR)
router.get('/', async (req, res) => {
    const tables = await query('SELECT id, name, qr_token AS token FROM dining_tables ORDER BY id');
    for (const table of tables) {
        table.qrText = config.orderUrl(table.token);
        table.qrImage = await QRCode.toDataURL(table.qrText, { width: 320, margin: 1 });
    }
    res.json(tables);
});

//POST /api/tables  { name }  -> thêm bàn mới, tự sinh mã QR
router.post('/', async (req, res) => {
    const name = requireText(req.body?.name, 'tên bàn');
    const rows = await query(
        'INSERT INTO dining_tables (name, qr_token) VALUES ($1, $2) RETURNING id, name, qr_token AS token',
        [name, newToken()],
    );
    res.status(201).json(rows[0]);
});

//DELETE /api/tables/:id  -> chỉ xóa được bàn chưa có đơn nào
router.delete('/:id', async (req, res) => {
    const rows = await query('DELETE FROM dining_tables WHERE id = $1 RETURNING id', [parseId(req.params.id)]);
    if (rows.length === 0) throw new HttpError(404, 'Không tìm thấy bàn');
    res.status(204).end();
});

module.exports = router;