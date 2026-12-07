// Client gọi API Bếp Ấm. Token JWT lưu localStorage.
const KEY = "bepam.token";

export const getToken = () => {
  try { return localStorage.getItem(KEY); } catch { return null; }
};
export const setToken = (t) => {
  try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); } catch {}
};

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

export async function api(path, { method = "GET", body, form } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const r = await fetch(`/api${path}`, {
    method,
    headers,
    body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  if (r.status === 204) return null;
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!r.ok) {
    if (r.status === 401 && token) onUnauthorized();
    throw new ApiError(r.status, data?.error || `Lỗi ${r.status}`);
  }
  return data;
}

/** URL có kèm token cho ảnh/PDF mở trực tiếp (thẻ <img>, tab mới) */
export const authUrl = (path) => `/api${path}${path.includes("?") ? "&" : "?"}token=${encodeURIComponent(getToken() || "")}`;

/** Mở PDF cần Authorization header trong tab mới */
export async function openBlob(path) {
  const w = window.open("", "_blank");
  const r = await fetch(`/api${path}`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!r.ok) { w?.close(); throw new ApiError(r.status, "Không mở được file"); }
  const url = URL.createObjectURL(await r.blob());
  if (w) w.location.href = url; else window.location.href = url;
}

const fmt = new Intl.NumberFormat("vi-VN");
export const vnd = (n) => `${fmt.format(Math.round(Number(n) || 0))} đ`;
export const num = (n, d = 3) => fmt.format(Number((Number(n) || 0).toFixed(d)));
export const dt = (s) => (s ? new Date(s).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "");
export const dOnly = (s) => (s ? new Date(s).toLocaleDateString("vi-VN") : "");
export const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const daysAgo = (n) => new Date(Date.now() - n * 864e5 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
