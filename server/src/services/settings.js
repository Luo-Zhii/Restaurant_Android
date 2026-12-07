import { one, q } from "../db.js";

const DEFAULTS = {
  restaurant: { name: "Bếp Ấm Fine Dining", address: "", phone: "", email: "" },
  billing: { service_charge_pct: 5, vat_pct: 8 },
  payment: { bank_bin: "970436", bank_name: "Vietcombank", account_no: "0011004455667", account_name: "CONG TY BEP AM" },
  reservation: {
    open: "11:00", close: "22:00", slot_minutes: 30, duration_minutes: 120, last_seating: "21:00",
    deposit_min_party: 6, deposit_per_guest: 200000, hold_minutes: 15,
  },
};

export async function getSetting(key, client) {
  const run = client ? (t, p) => client.query(t, p).then((r) => r.rows[0]) : one;
  const row = await run("SELECT value FROM settings WHERE key=$1", [key]);
  return { ...DEFAULTS[key], ...(row?.value || {}) };
}

export async function setSetting(key, value) {
  if (!DEFAULTS[key]) throw new Error("Khoá cài đặt không hợp lệ");
  const merged = { ...(await getSetting(key)), ...value };
  await q("INSERT INTO settings(key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2", [key, merged]);
  return merged;
}

export const SETTING_KEYS = Object.keys(DEFAULTS);

/** Thứ tự lên món (đồ uống ngoài luồng course) */
export const COURSE_ORDER = ["amuse", "starter", "soup", "main", "dessert"];
export const COURSE_LABEL = {
  amuse: "Món chào", starter: "Khai vị", soup: "Súp", main: "Món chính", dessert: "Tráng miệng", drink: "Đồ uống",
};
