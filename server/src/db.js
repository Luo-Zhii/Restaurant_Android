import pg from "pg";

// NUMERIC → number (số lượng NVL nhỏ, không cần BigDecimal)
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));
pg.types.setTypeParser(1082, (v) => v); // DATE giữ nguyên "YYYY-MM-DD"

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || "postgres://bepam:bepam@localhost:5433/bepam",
  max: 10,
});

export const q = (text, params) => pool.query(text, params);
export const one = async (text, params) => (await pool.query(text, params)).rows[0] ?? null;
export const all = async (text, params) => (await pool.query(text, params)).rows;

/** Chạy fn trong 1 transaction; fn nhận client có .query */
export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

/** Sinh mã chứng từ kiểu ANTOS: PN-251108-001 */
export async function nextCode(client, table, prefix) {
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const like = `${prefix}-${ymd}-%`;
  const { rows } = await client.query(`SELECT COUNT(*)::int AS n FROM ${table} WHERE code LIKE $1`, [like]);
  return `${prefix}-${ymd}-${String(rows[0].n + 1).padStart(3, "0")}`;
}
