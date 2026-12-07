// VietQR (chuẩn EMVCo QR của NAPAS) — mã QR chuyển khoản ngân hàng có sẵn số tiền + nội dung.
import QRCode from "qrcode";

/** CRC16-CCITT (CCITT-FALSE): poly 0x1021, init 0xFFFF, không đảo bit, xorout 0. "123456789" → 29B1 */
export function crc16ccitt(str) {
  let crc = 0xffff;
  for (const byte of Buffer.from(str, "utf8")) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Trường TLV: id 2 ký tự + độ dài 2 chữ số + giá trị */
export const tlv = (id, value) => {
  const v = String(value);
  if (v.length > 99) throw new Error(`Trường ${id} quá dài`);
  return `${id}${String(v.length).padStart(2, "0")}${v}`;
};

/** Nội dung chuyển khoản: bỏ dấu, chỉ giữ chữ số/chữ cái/khoảng trắng, tối đa 25 ký tự */
export function cleanContent(s) {
  return String(s || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D")
    .replace(/[^A-Za-z0-9 ]/g, "").replace(/\s+/g, " ").trim().slice(0, 25);
}

/**
 * Dựng payload VietQR. bank: { bank_bin, account_no }, amount: số nguyên VND (>0 → QR động), content: nội dung.
 */
export function buildPayload({ bank_bin, account_no }, amount, content) {
  if (!/^\d{6}$/.test(String(bank_bin))) throw new Error("Mã BIN ngân hàng phải 6 chữ số");
  if (!/^[0-9A-Za-z]{4,19}$/.test(String(account_no))) throw new Error("Số tài khoản không hợp lệ");
  const amt = Math.max(0, Math.round(Number(amount) || 0));
  const beneficiary = tlv("00", bank_bin) + tlv("01", account_no);
  const merchant = tlv("00", "A000000727") + tlv("01", beneficiary) + tlv("02", "QRIBFTTA");
  const note = cleanContent(content);
  let p = tlv("00", "01") + tlv("01", amt > 0 ? "12" : "11") + tlv("38", merchant) + tlv("53", "704");
  if (amt > 0) p += tlv("54", String(amt));
  p += tlv("58", "VN");
  if (note) p += tlv("62", tlv("08", note));
  p += "6304";
  return p + crc16ccitt(p);
}

/** Payload + ảnh PNG (data URL) để hiện trên web/app */
export async function vietqr(bank, amount, content) {
  const payload = buildPayload(bank, amount, content);
  const png = await QRCode.toDataURL(payload, { width: 360, margin: 2, errorCorrectionLevel: "M" });
  return {
    payload, png, amount: Math.round(Number(amount) || 0), content: cleanContent(content),
    bank_bin: bank.bank_bin, bank_name: bank.bank_name, account_no: bank.account_no, account_name: bank.account_name,
  };
}
