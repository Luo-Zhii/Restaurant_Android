import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Neo vào thư mục server/ (không phụ thuộc thư mục đang đứng khi chạy node)
const SERVER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
import crypto from "node:crypto";
import multer from "multer";

export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.join(SERVER_ROOT, "data/uploads"));
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, /^image\//.test(file.mimetype)),
});

const cloudinaryOn = () =>
  process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET;

/**
 * Lưu ảnh lên cloud (Cloudinary, nếu cấu hình) hoặc thư mục uploads của server.
 * Trả { url, storage }.
 */
export async function saveImage(file, folder = "misc") {
  if (!file) return null;
  if (cloudinaryOn()) {
    const ts = Math.floor(Date.now() / 1000);
    const toSign = `folder=bep-am/${folder}&timestamp=${ts}${process.env.CLOUDINARY_API_SECRET}`;
    const signature = crypto.createHash("sha1").update(toSign).digest("hex");
    const form = new FormData();
    form.append("file", new Blob([file.buffer], { type: file.mimetype }), file.originalname || "img.jpg");
    form.append("api_key", process.env.CLOUDINARY_API_KEY);
    form.append("timestamp", String(ts));
    form.append("folder", `bep-am/${folder}`);
    form.append("signature", signature);
    const r = await fetch(`https://api.cloudinary.com/v1_1/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload`, {
      method: "POST",
      body: form,
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message || "Upload Cloudinary lỗi");
    return { url: j.secure_url, storage: "cloudinary" };
  }
  const ext = (file.mimetype.split("/")[1] || "jpg").replace("jpeg", "jpg");
  const name = `${folder}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${ext}`;
  await fs.promises.writeFile(path.join(UPLOAD_DIR, name), file.buffer);
  return { url: `/uploads/${name}`, storage: "server" };
}

/** Đổi url tương đối thành đường dẫn file trên đĩa (để đính kèm email) */
export function localPathOf(url) {
  if (!url?.startsWith("/uploads/")) return null;
  const p = path.join(UPLOAD_DIR, path.basename(url));
  return fs.existsSync(p) ? p : null;
}
