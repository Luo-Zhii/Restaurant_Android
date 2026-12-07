import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./db.js";

const here = path.dirname(fileURLToPath(import.meta.url));

export async function migrate() {
  const sql = fs.readFileSync(path.join(here, "schema.sql"), "utf8");
  await pool.query(sql);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await import("dotenv/config");
  await migrate();
  console.log("Đã tạo/cập nhật schema");
  await pool.end();
}
