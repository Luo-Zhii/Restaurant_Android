import jwt from "jsonwebtoken";
import { one } from "./db.js";

const SECRET = process.env.JWT_SECRET || "dev-secret-doi-khi-deploy";

export const sign = (user) =>
  jwt.sign({ id: user.id, role: user.role, name: user.full_name }, SECRET, { expiresIn: "7d" });

export const verify = (token) => jwt.verify(token, SECRET);

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Bắt buộc đăng nhập; roles rỗng = mọi vai trò */
export const requireAuth = (...roles) => async (req, _res, next) => {
  try {
    const h = req.headers.authorization || "";
    const token = h.startsWith("Bearer ") ? h.slice(7) : req.query.token;
    if (!token) throw new HttpError(401, "Chưa đăng nhập");
    const payload = verify(token);
    const user = await one("SELECT id, role, full_name, email, active FROM users WHERE id=$1", [payload.id]);
    if (!user || !user.active) throw new HttpError(401, "Tài khoản không còn hiệu lực");
    if (roles.length && !roles.includes(user.role)) throw new HttpError(403, "Không có quyền");
    req.user = user;
    next();
  } catch (e) {
    next(e instanceof HttpError ? e : new HttpError(401, "Phiên đăng nhập hết hạn"));
  }
};

/** Không bắt buộc đăng nhập nhưng nếu có token thì gắn req.user */
export const optionalAuth = async (req, _res, next) => {
  const h = req.headers.authorization || "";
  if (h.startsWith("Bearer ")) {
    try {
      const p = verify(h.slice(7));
      req.user = await one("SELECT id, role, full_name, email FROM users WHERE id=$1 AND active", [p.id]);
    } catch {}
  }
  next();
};

export const STAFF = ["admin", "manager", "kitchen", "staff"];
export const MANAGERS = ["admin", "manager"];

/** Bọc handler async để lỗi rơi về error middleware */
export const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
