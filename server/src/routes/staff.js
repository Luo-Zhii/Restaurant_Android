const express = require('express');
const config = require('../config');
const { HttpError } = require('../utils');

const router = express.Router();

//POST /api/staff/verify { pin } -> kiểm tra mã PIN trước khi vào màn quản lý
router.post('/verify', (req, res) => {
    const pin = String(req.body?.pin ?? '');
    if (pin !== config.staffPin) throw new HttpError(401, 'Sai mã PIN nhân viên');
    res.json({ ok: true });
});

module.exports = router;