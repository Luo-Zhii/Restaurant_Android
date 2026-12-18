const express = require('express');
const { query } = require('../db');
const requireStaff = require('../middleware/requireStaff');
const { HttpError, parseId, requireText, optionalText, requireInt } = require('../utils');

const router = express.Router();

// Các cột trả về cho app (đổi tên snake_case -> camelCase cho Java dễ đọc)
const FOOD_COLUMNS = `f.id, f.name, f.description, f.price,
                    f.image_url AS "imageUrl", f.is_available AS "isAvailable",
                    f.category_id AS "categoryId", c.name AS "categoryName"`;

//GET /api/foods?keyword=pho&categoryId=1  -> danh sách + tìm kiếm (không phân biệt dấu)
router.get('/', async (req, res) => {
    const conditions = [];
    const params = [];

    const keyword = String(req.query.keyword ?? '').trim();
    if (keyword) {
        params.push(`%${keyword}%`);
        conditions.push(`vn_unaccent(f.name) LIKE vn_unaccent($${params.length})`);
    }
    if (req.query.categoryId) {
        params.push(parseId(req.query.categoryId));
        conditions.push(`f.category_id = $${params.length}`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = await query(`SELECT ${FOOD_COLUMNS}
                        FROM foods f JOIN categories c ON c.id = f.category_id
                        ${where}
                        ORDER BY f.category_id, f.name`,
        params,
    );
    res.json(rows);
});

//GET /api/foods/:id  -> chi tiết 1 món
router.get('/:id', async (req, res) => {
    res.json(await findFood(parseId(req.params.id)));
});

//POST /api/foods  (nhân viên) -> thêm món
router.post('/', requireStaff, async (req, res) => {
    const food = await readFoodBody(req.body);
    const rows = await query(`INSERT INTO foods (name, category_id, price, description, image_url, is_available)
                        VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
                        [food.name, food.categoryId, food.price, food.description, food.imageUrl, food.isAvailable],
    );
    res.status(201).json(await findFood(rows[0].id));
});

//PUT /api/foods/:id  (nhân viên) -> sửa món
router.put('/:id', requireStaff, async (req, res) => {
    const id = parseId(req.params.id);
    const food = await readFoodBody(req.body);
    const rows = await query(`UPDATE foods SET name = $1, category_id = $2, price = $3, description = $4,
                            image_url = $5, is_available = $6
                            WHERE id = $7 RETURNING id`,
                            [food.name, food.categoryId, food.price, food.description, food.imageUrl, food.isAvailable, id],
    );
    if (rows.length === 0) throw new HttpError(404, 'Không tìm thấy món');
    res.json(await findFood(id));
});

//DELETE /api/foods/:id  (nhân viên) -> xóa món (đơn cũ vẫn giữ tên + giá đã lưu)
router.delete('/:id', requireStaff, async (req, res) => {
    const rows = await query('DELETE FROM foods WHERE id = $1 RETURNING id', [parseId(req.params.id)]);
    if (rows.length === 0) throw new HttpError(404, 'Không tìm thấy món');
    res.status(204).end();
});

async function findFood(id) {
    const rows = await query(`SELECT ${FOOD_COLUMNS} FROM foods f JOIN categories c ON c.id = f.category_id WHERE f.id = $1`,
        [id],
    );
    if (rows.length === 0) throw new HttpError(404, 'Không tìm thấy món');
    return rows[0];
}

// Kiểm tra dữ liệu món gửi lên từ app
async function readFoodBody(body = {}) {
    const food = {
        name: requireText(body.name, 'tên món'),
        categoryId: requireInt(body.categoryId, 'Danh mục', 1, 2147483647),
        price: requireInt(body.price, 'Giá', 0, 100000000),
        description: optionalText(body.description),
        imageUrl: optionalText(body.imageUrl),
        isAvailable: body.isAvailable !== false,
    };
    const category = await query('SELECT id FROM categories WHERE id = $1', [food.categoryId]);
    if (category.length === 0) throw new HttpError(400, 'Danh mục không tồn tại');
    return food;
}

module.exports = router;