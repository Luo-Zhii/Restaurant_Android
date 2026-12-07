// Hằng số nghiệp vụ nhà hàng dùng chung
export const COURSES = [
  ["amuse", "Món chào"],
  ["starter", "Khai vị"],
  ["soup", "Súp"],
  ["main", "Món chính"],
  ["dessert", "Tráng miệng"],
  ["drink", "Đồ uống"],
];
export const COURSE = Object.fromEntries(COURSES);

export const STATIONS = [
  ["hot", "Bếp nóng"],
  ["cold", "Bếp lạnh"],
  ["bar", "Bar"],
  ["pastry", "Bánh"],
];
export const STATION = Object.fromEntries(STATIONS);

export const ALLERGENS = ["gluten", "sữa", "trứng", "hải sản", "đậu phộng", "đậu nành", "hạt cây", "mè", "sulfite"];

export const PAY_METHODS = [
  ["cash", "Tiền mặt"],
  ["card", "Thẻ"],
  ["transfer", "Chuyển khoản"],
  ["voucher", "Voucher"],
];
export const PAY_METHOD = { ...Object.fromEntries(PAY_METHODS), deposit: "Tiền cọc" };

export const RSV_STATUS = {
  pending: ["Chờ cọc", "warn"],
  confirmed: ["Đã xác nhận", "info"],
  seated: ["Đã nhận bàn", "primary"],
  completed: ["Hoàn tất", "ok"],
  cancelled: ["Đã huỷ", ""],
  no_show: ["Không đến", "bad"],
  waitlist: ["Danh sách chờ", "warn"],
};

export const TABLE_STATE = {
  free: ["Trống", ""],
  reserved: ["Sắp có khách", "info"],
  seated: ["Đang phục vụ", "primary"],
  bill: ["Xin thanh toán", "bad"],
};

export const REQUEST_KIND = {
  call_waiter: ["🙋", "Gọi phục vụ"],
  bill: ["🧾", "Xin thanh toán"],
  water: ["💧", "Thêm nước"],
  other: ["💬", "Khác"],
};

export const OCCASIONS = ["Sinh nhật", "Kỷ niệm", "Hẹn hò", "Công việc", "Gia đình", "Khác"];

/** Chất dị ứng của món trùng với chuỗi dị ứng khách khai (so khớp như server) */
export function allergyHits(allergens = [], customerAllergies = "") {
  const a = (customerAllergies || "").toLowerCase();
  if (!a) return [];
  return (allergens || []).filter((x) => a.includes(String(x).toLowerCase()));
}

export const hm = (s) => (s ? new Date(s).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", hour12: false }) : "");
export const optText = (opts) => (opts || []).map((o) => o.name).join(" · ");
