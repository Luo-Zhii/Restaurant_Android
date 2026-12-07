// Unit test các hàm thuần (không cần DB): VietQR, so khớp khuôn mặt, phân tích ngân sách.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { crc16ccitt, buildPayload, tlv, cleanContent } from "../src/services/vietqr.js";
import { cosine, l2normalize, mergeEmbedding, parseEmbedding } from "../src/services/face.js";
import { parseBudget, norm } from "../src/services/ai.js";

describe("VietQR (EMVCo)", () => {
  test("TC-UNIT-01 CRC16-CCITT đúng giá trị kiểm chuẩn", () => {
    assert.equal(crc16ccitt("123456789"), "29B1");
  });
  test("TC-UNIT-02 payload đúng cấu trúc + CRC tự kiểm", () => {
    const p = buildPayload({ bank_bin: "970436", account_no: "0011004455667" }, 150000, "DH-261108-001");
    assert.ok(p.startsWith("000201010212"));
    assert.ok(p.includes("0010A000000727") && p.includes("0006970436") && p.includes("0208QRIBFTTA"));
    assert.ok(p.includes("5303704") && p.includes("5406150000") && p.includes("5802VN"));
    assert.ok(p.includes("0811DH261108001"));
    assert.equal(p.slice(-8, -4), "6304");
    assert.equal(crc16ccitt(p.slice(0, -4)), p.slice(-4));
    // QR tĩnh (không số tiền): tag 01 = 11, không có tag 54
    const s = buildPayload({ bank_bin: "970436", account_no: "0011004455667" }, 0, "");
    assert.ok(s.startsWith("000201010211") && !s.includes("5406"));
  });
  test("TC-UNIT-03 TLV + làm sạch nội dung + kiểm BIN", () => {
    assert.equal(tlv("00", "01"), "000201");
    assert.equal(cleanContent("Cọc đặt bàn DB-001!"), "Coc dat ban DB001");
    assert.throws(() => buildPayload({ bank_bin: "97", account_no: "1" }, 1, ""));
  });
});

describe("So khớp khuôn mặt", () => {
  const v = l2normalize(Array.from({ length: 192 }, (_, i) => Math.sin(i + 1)));
  test("TC-UNIT-04 cosine + chuẩn hoá L2", () => {
    assert.ok(Math.abs(cosine(v, v) - 1) < 1e-9);
    assert.ok(Math.abs(Math.hypot(...v) - 1) < 1e-9);
    assert.equal(cosine(v, v.slice(1)), -1, "khác số chiều → -1");
  });
  test("TC-UNIT-05 gộp embedding theo số mẫu, kết quả vẫn chuẩn hoá", () => {
    const w = l2normalize(Array.from({ length: 192 }, (_, i) => Math.cos(i)));
    const m = mergeEmbedding(v, 3, w, 1);
    assert.equal(m.samples, 4);
    assert.ok(Math.abs(Math.hypot(...m.embedding) - 1) < 1e-9);
    assert.ok(cosine(m.embedding, v) > cosine(m.embedding, w), "nghiêng về embedding nhiều mẫu hơn");
  });
  test("TC-UNIT-06 từ chối embedding sai định dạng / số chiều", () => {
    assert.equal(parseEmbedding(undefined), null);
    assert.throws(() => parseEmbedding("không phải json"), /JSON/);
    assert.throws(() => parseEmbedding(JSON.stringify([1, 2, 3])), /192/);
    assert.throws(() => parseEmbedding(JSON.stringify(Array(192).fill("x"))), /không hợp lệ/);
    assert.throws(() => parseEmbedding(JSON.stringify(Array(192).fill(0))), /số 0/);
    assert.equal(parseEmbedding(JSON.stringify(v)).length, 192);
  });
});

describe("Trợ lý AI — phân tích câu tiếng Việt", () => {
  test("TC-UNIT-07 đọc ngân sách", () => {
    assert.equal(parseBudget(norm("dưới 500k")), 500000);
    assert.equal(parseBudget(norm("khoảng 1,5 triệu")), 1500000);
    assert.equal(parseBudget(norm("300 nghìn")), 300000);
    assert.equal(parseBudget(norm("2 người")), null);
  });
});
