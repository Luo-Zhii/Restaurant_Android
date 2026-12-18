const express = require('express');
const { query } = require('../db');
const requireStaff = require('../middleware/requireStaff');
const { HttpError, parseId, requireText } = require('../utils');

const router = express.Router();

//GET /api/categories -> tất cả các danh mục, kèm số món trong mỗi danh mục
router.get('/', async (req, res) => {
    const rows = await query(`SELECT c.id, c.name, COUNT(f.id) AS "foodCount"
                            FROM categories c
                            LEFT JOIN foods f ON f.category_id = c.id
                            GROUP BY c.id
                            ORDER BY c.id`);
    res.json(rows);
});

//POST /api/categories {name} (nhân viên)
router.post('/', requireStaff, async (req, res) => {
    const name = requireText(req.body?.name, 'tên danh mục');
    const rows = await query('INSERT INTO categories (name) VALUES ($1) RETURNING id, name', [name]);
    res.status(201).json({ ...rows[0], foodCount: 0 });
});

//PUT /api/categories/:id {name} (nhân viên)
router.put('/:id', requireStaff, async (req, res) => {
    const name = requireText(req.body?.name, 'tên danh mục');
    const rows = await query(
        'UPDATE categories SET name = $1 WHERE id = $2 RETURNING id, name',
        [name, parseId(req.params.id)],
    );
    if (rows.length === 0) throw new HttpError(404, 'Không tìm thấy danh mục');
    res.json(rows[0]);
});

//DELETE /api/categories/:id (nhân viên) -> danh mục còn món thì không cho xóa
router.delete('/:id', requireStaff, async (req, res) => {
    const id = parseId(req.params.id);
    const used = await query('SELECT COUNT(*) AS count FROM foods WHERE category_id = $1', [id]);
    if (used[0].count > 0) {
        throw new HttpError(409, `Danh mục còn ${used[0].count} món, xóa hoặc chuyển các món sang danh mục khác trước`);
    }
    const rows = await query('DELETE FROM categories WHERE id = $1 RETURNING id', [id]);
    if (rows.length === 0) throw new HttpError(404, 'Không tìm thấy danh mục');
    res.status(204).end();
});

module.exports = router;