// Nhận diện khuôn mặt bằng embedding (đề 11 nâng cao).
// App tính embedding MobileFaceNet trên máy (192 chiều, đã chuẩn hoá L2); server chỉ so cosine.
import { HttpError } from "../auth.js";
import { all, one } from "../db.js";

export const DEFAULT_MODEL = "mobilefacenet-192";
const MODEL_DIMS = { "mobilefacenet-192": 192 };
export const threshold = () => {
  const t = Number(process.env.FACE_MATCH_THRESHOLD);
  return Number.isFinite(t) && t > 0 && t < 1 ? t : 0.75;
};

export function l2normalize(v) {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  if (!(n > 0)) throw new HttpError(400, "Embedding toàn số 0");
  return v.map((x) => x / n);
}

export function cosine(a, b) {
  if (!a || !b || a.length !== b.length) return -1;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na > 0 && nb > 0 ? dot / Math.sqrt(na * nb) : -1;
}

/**
 * Đọc embedding từ body (chuỗi JSON hoặc mảng). Trả null nếu không gửi.
 * Kiểm tra: mảng số hữu hạn, đúng số chiều của model (nếu biết) hoặc khớp độ dài expectLen.
 */
export function parseEmbedding(raw, model = DEFAULT_MODEL, expectLen = null) {
  if (raw === undefined || raw === null || raw === "") return null;
  let v = raw;
  if (typeof raw === "string") {
    try { v = JSON.parse(raw); } catch { throw new HttpError(400, "Embedding không phải JSON hợp lệ"); }
  }
  if (!Array.isArray(v) || !v.length || v.length > 1024) throw new HttpError(400, "Embedding phải là mảng số");
  v = v.map(Number);
  if (v.some((x) => !Number.isFinite(x))) throw new HttpError(400, "Embedding có giá trị không hợp lệ");
  const dims = MODEL_DIMS[model];
  if (dims && v.length !== dims) throw new HttpError(400, `Embedding ${model} phải có ${dims} chiều`);
  if (expectLen && v.length !== expectLen) throw new HttpError(400, "Embedding khác số chiều với dữ liệu đã đăng ký");
  return l2normalize(v);
}

/** Gộp embedding mới vào embedding cũ theo trung bình có trọng số (số mẫu) rồi chuẩn hoá lại */
export function mergeEmbedding(old, oldSamples, fresh, freshSamples = 1) {
  if (!old || old.length !== fresh.length || !oldSamples) return { embedding: fresh, samples: freshSamples };
  const total = oldSamples + freshSamples;
  const merged = old.map((x, i) => (x * oldSamples + fresh[i] * freshSamples) / total);
  return { embedding: l2normalize(merged), samples: total };
}

/** Đăng ký / bổ sung khuôn mặt cho user (ghi DB). client: pool hoặc client transaction */
export async function enrollFace(userId, embedding, model, samples = 1, photoUrl = null) {
  const u = await one("SELECT face_embedding, face_model, face_samples FROM users WHERE id=$1", [userId]);
  if (!u) throw new HttpError(404, "Không thấy nhân viên");
  const sameModel = u.face_model === model && u.face_embedding?.length === embedding.length;
  const m = sameModel ? mergeEmbedding(u.face_embedding, u.face_samples, embedding, samples) : { embedding, samples };
  await one(
    `UPDATE users SET face_embedding=$2, face_model=$3, face_samples=$4, face_enrolled_at=now(),
       face_photo_url=COALESCE(face_photo_url, $5) WHERE id=$1 RETURNING id`,
    [userId, m.embedding, model, m.samples, photoUrl]);
  return m.samples;
}

/** So 1:N với mọi nhân viên đang hoạt động đã đăng ký cùng model */
export async function identify(embedding, model) {
  const rows = await all(
    `SELECT id, full_name, role, qr_token, face_embedding FROM users
     WHERE active AND role <> 'customer' AND face_embedding IS NOT NULL AND face_model=$1`, [model]);
  let best = null;
  for (const r of rows) {
    const s = cosine(embedding, r.face_embedding);
    if (!best || s > best.score) best = { user_id: r.id, full_name: r.full_name, role: r.role, score: s };
  }
  const t = threshold();
  return {
    match: best && best.score >= t ? { ...best, score: round3(best.score) } : null,
    best_score: best ? round3(best.score) : null,
    threshold: t,
  };
}

export const round3 = (x) => Math.round(x * 1000) / 1000;

/**
 * Kiểm tra khuôn mặt cho 1 nhân viên đã biết (qua QR). Trả face_match:
 * - đã đăng ký + khớp → method qr+face
 * - đã đăng ký + không khớp → ném 403
 * - chưa đăng ký → tự đăng ký, enrolled_now
 * - không gửi embedding → qr+liveness
 */
export async function verifyForUser(user, embedding, model, photoUrl) {
  const t = threshold();
  if (!embedding) return { face_match: { score: null, threshold: t, method: "qr+liveness" }, enrolled_now: false };
  const u = await one("SELECT face_embedding, face_model FROM users WHERE id=$1", [user.id]);
  if (u?.face_embedding && u.face_model === model) {
    const s = cosine(embedding, u.face_embedding);
    if (s < t) throw new HttpError(403, "Khuôn mặt không khớp với chủ thẻ");
    return { face_match: { score: round3(s), threshold: t, method: "qr+face" }, enrolled_now: false };
  }
  await enrollFace(user.id, embedding, model, 1, photoUrl);
  return { face_match: { score: 1, threshold: t, method: "qr+face" }, enrolled_now: true };
}
