const path = require('node:path');
const express = require('express');
const config = require('./config');
const { pool } = require('./db');
const requireStaff = require('./middleware/requireStaff');

const app = express();

app.use(express.json());

//In mỗi request ra màn hình để dễ theo dõi
app.use((req, res, next) => {
    if (req.path.startsWith('/api')) console.log(`${new Date().toLocaleTimeString('vi-VN')}  ${req.method} ${req.originalUrl}`);
    next();
});

//Các nhóm API
app.use('/api/staff', require('./routes/staff'));
app.use('/api/tables', require('./routes/tables'));
app.use('/api/categories', require('./routes/categories'));
app.use('/api/foods', require('./routes/foods'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/kitchen', requireStaff, require('./routes/kitchen'));
app.use('/api/stats', requireStaff, require('./routes/stats'));

app.use('/api', (req, res) => res.status(404).json({ message: 'API không tồn tại' }));

//Trang web tĩnh trong thư mục public: web bếp, trang gọi món, file APK
app.use(express.static(path.join(__dirname, '..', 'public')));
app.get('/', (req, res) => res.redirect('/kitchen/'));

//Xử lý lỗi chung: luôn trả về JSON { message }
app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') {
        return res.status(400).json({ message: 'Dữ liệu gửi lên không phải JSON hợp lệ' });
    }
    if (err.status) return res.status(err.status).json({ message: err.message });
    if (err.code === '23505') return res.status(409).json({ message: 'Tên này đã tồn tại' });
    if (err.code === '23503') return res.status(409).json({ message: 'Dữ liệu đang được dùng ở nơi khác nên không xóa được' });
    console.error(err);
    res.status(500).json({ message: 'Lỗi máy chủ, xem cửa sổ server để biết chi tiết' });
});

// Khởi động
async function start() {
    try {
        await pool.query('SELECT 1');
    } catch (err) {
        console.error('Không kết nối được PostgreSQL:', err.message);
        console.error('Kiểm tra lại file .env (PGHOST, PGUSER, PGPASSWORD, PGDATABASE) và chạy "npm run db:init".');
        process.exit(1);
    }

    app.listen(config.port, '0.0.0.0', () => {
        console.log(`Server đang chạy ở cổng ${config.port}`);
        console.log(`  Web nhà bếp (trên máy này):  http://localhost:${config.port}/kitchen/`);
        console.log(`  Trang gọi món (điện thoại):  ${config.publicUrl}/order/`);
        console.log('  Mã QR trên bàn trỏ tới địa chỉ thứ hai. Điện thoại phải dùng cùng Wi-Fi với máy này.');
    });
}

start();