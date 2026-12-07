import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Neo vào thư mục server/ (không phụ thuộc thư mục đang đứng khi chạy node)
const SERVER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
import nodemailer from "nodemailer";
import { q } from "../db.js";

const OUTBOX = path.resolve(process.env.MAIL_OUTBOX || path.join(SERVER_ROOT, "data/outbox"));

let transporter;
function getTransport() {
  if (transporter) return transporter;
  if (process.env.SMTP_HOST) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  } else {
    // Chưa cấu hình SMTP: ghi thư ra file .eml trong data/outbox để demo/kiểm tra
    fs.mkdirSync(OUTBOX, { recursive: true });
    transporter = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "unix" });
  }
  return transporter;
}

/**
 * Gửi email; attachments theo định dạng nodemailer ({ filename, content | path }).
 * Không bao giờ ném lỗi ra ngoài — ghi vào mail_log.
 */
export async function sendMail({ to, subject, html, attachments = [], kind = "other" }) {
  try {
    const info = await getTransport().sendMail({
      from: process.env.MAIL_FROM || "Bếp Ấm <no-reply@bepam.local>",
      to,
      subject,
      html,
      attachments,
    });
    if (info.message) {
      const file = path.join(OUTBOX, `${Date.now()}-${kind}.eml`);
      await fs.promises.writeFile(file, info.message);
    }
    await q("INSERT INTO mail_log(to_email, subject, kind, ok) VALUES ($1,$2,$3,true)", [to, subject, kind]);
    return { ok: true, outbox: !process.env.SMTP_HOST };
  } catch (e) {
    await q("INSERT INTO mail_log(to_email, subject, kind, ok, error) VALUES ($1,$2,$3,false,$4)", [
      to, subject, kind, String(e.message).slice(0, 500),
    ]);
    return { ok: false, error: e.message };
  }
}
