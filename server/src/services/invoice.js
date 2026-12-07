import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";

// Font có dấu tiếng Việt: dùng DejaVu nếu có (Docker image cài fonts-dejavu-core)
const FONT_CANDIDATES = [
  process.env.PDF_FONT,
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  "/usr/share/fonts/TTF/DejaVuSans.ttf",
].filter(Boolean);
const FONT = FONT_CANDIDATES.find((f) => fs.existsSync(f));

const vnd = (n) => `${Number(n).toLocaleString("vi-VN")} đ`;

/** Hoá đơn PDF → Buffer (đính kèm email) */
export function invoicePdf(order, items) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A5", margin: 36 });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    if (FONT) doc.font(FONT);

    doc.fontSize(18).text(order.restaurant_name || "BẾP ẤM", { align: "center" });
    doc.fontSize(9).text("Hoá đơn bán hàng", { align: "center" }).moveDown();
    doc.fontSize(10)
      .text(`Mã đơn: ${order.code}`)
      .text(`Bàn: ${order.table_code || "Mang về"}`)
      .text(`Thời gian: ${new Date(order.created_at).toLocaleString("vi-VN")}`)
      .moveDown(0.5);

    const x = { name: 36, qty: 230, price: 270, sum: 340 };
    doc.fontSize(9).text("Món", x.name).moveUp().text("SL", x.qty).moveUp().text("Đơn giá", x.price).moveUp().text("Thành tiền", x.sum);
    doc.moveTo(36, doc.y + 2).lineTo(384, doc.y + 2).stroke().moveDown(0.4);
    for (const it of items.filter((i) => i.status !== "cancelled")) {
      const y = doc.y;
      const opt = (it.options || []).map((o) => o.name).join(", ");
      doc.text(opt ? `${it.name} (${opt})` : it.name, x.name, y, { width: 190 });
      const after = doc.y;
      doc.text(String(it.qty), x.qty, y).text(vnd(it.unit_price), x.price, y).text(vnd(it.unit_price * it.qty), x.sum, y);
      doc.y = Math.max(after, doc.y);
    }
    doc.moveDown(0.5).moveTo(36, doc.y).lineTo(384, doc.y).stroke().moveDown(0.4);
    doc.text(`Tạm tính: ${vnd(order.subtotal)}`, { align: "right" });
    if (order.discount) doc.text(`Giảm giá: -${vnd(order.discount)}`, { align: "right" });
    if (order.service_charge) doc.text(`Phí phục vụ: ${vnd(order.service_charge)}`, { align: "right" });
    if (order.vat) doc.text(`VAT: ${vnd(order.vat)}`, { align: "right" });
    doc.fontSize(12).text(`TỔNG: ${vnd(order.total)}`, { align: "right" });
    doc.fontSize(9);
    const METHOD = { cash: "Tiền mặt", card: "Thẻ", transfer: "Chuyển khoản", deposit: "Tiền cọc", voucher: "Voucher" };
    for (const p of order.payments || [])
      doc.text(`${METHOD[p.method] || p.method}: ${vnd(p.amount)}${p.tip ? ` (+ tip ${vnd(p.tip)})` : ""}`, { align: "right" });
    if (order.tip) doc.text(`Tip cho nhân viên: ${vnd(order.tip)}`, { align: "right" });
    doc.moveDown().text(`Điểm cộng: +${order.points_earned}`, { align: "right" });
    doc.moveDown().text("Cảm ơn quý khách và hẹn gặp lại!", { align: "center" });
    doc.end();
  });
}

export const vndText = vnd;
export const _fontFound = () => (FONT ? path.basename(FONT) : null);
