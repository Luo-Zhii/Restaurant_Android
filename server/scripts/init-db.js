// Tạo database (nếu chưa có), tạo bảng và thêm dữ liệu mẫu
// Chạy: npm run db:init mỗi lần chạy lại sẽ xóa dữ liệu cũ
const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');

const dbName = process.env.PGDATABASE || 'food_order';

async function createDatabaseIfMissing() {
    // Kết nối vào database mặc định "postgres" để check / tạo database của app
    const admin = new Client( { database: 'postgres' });
    await admin.connect();
    try {
        const found = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
        if (found.rowCount > 0) {
            console.log(` Database "${dbName}" đã có sẵn `);
            return;
        }
        try {
            await admin.query(`CREATE DATABASE "${dbName}" ENCODING 'UTF8' TEMPLATE template0`);
        } catch {
            await admin.query(`CREATE DATABASE "${dbName}"`);
        }
        console.log(` Đã tạo database "${dbName}"`);
    } finally {
        await admin.end();
    }
}

async function runSqlFile(client, fileName) {
    const sql = fs.readFileSync(path.join(__dirname, '..', 'database', fileName), 'utf8');
    await client.query(sql);
    console.log(` Đã chạy ${fileName}`);
}

async function main() {
    await createDatabaseIfMissing();
    const client = new Client({ database: dbName });
    await client.connect();
    try {
        await runSqlFile(client, 'schema.sql');
        await runSqlFile(client, 'seed.sql');
    } finally {
        await client.end();
    }
    console.log(' Xong! Chạy "npm start" để bật server.');
}

main().catch((err) => {
    console.error('Lỗi:', err.message);
    console.error('Kiểm tra PostgreSQL chạy chưa và thông tin trong file .env đã đúng chưa ?');
    process.exit(1);
});
