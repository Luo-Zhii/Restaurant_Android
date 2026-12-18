const { Pool, types } = require('pg');

// COUNT() và SUM() trả về kiểu bigint, pg mặc định đổi chuỗi -> số
types.setTypeParser(20, (value) => parseInt(value, 10));

// Pool tự đọc PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE từ biến môi trường
const pool = new Pool();

//Chạy 1 câu SQL, trả về mảng các dòng
async function query(text, params = []) {
    const result = await pool.query(text, params);
    return result.rows;
}

// Chạy nhiều câu sql trogn 1 transaction(phiên):lỗi ở đâu thì hoàn tác tất cả
async function transaction(work) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const result = await work(client);
        await client.query('COMMIT');
        return result;
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

module.exports = { pool, query, transaction };