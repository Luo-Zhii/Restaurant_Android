# So sánh Bếp Ấm với các phần mềm nhà hàng phổ biến

Mục đích: lấy các tính năng tốt nhất của từng nhóm phần mềm và gom vào một app duy nhất ("one for all") cho nhà hàng cao cấp. Mỗi nhóm có tên đại diện:

- **Đặt bàn:** OpenTable, Resy, SevenRooms
- **POS + màn bếp:** Toast, Square for Restaurants, TouchBistro, Lightspeed Restaurant
- **ERP / kho:** Odoo POS + Inventory, MISA CukCuk, KiotViet
- **Kho nội bộ ANTOS:** hệ thống ERP của công ty nơi thực tập

Cột "Bếp Ấm" ghi tính năng tương ứng đã làm. Cột "Nguồn ý tưởng" cho biết tính năng đó lấy cảm hứng từ app nào.

## 1. Đặt bàn và khách hàng
| Tính năng | Nguồn ý tưởng | Bếp Ấm |
|---|---|---|
| Khung giờ trống theo số khách, tự xếp bàn | OpenTable, Resy | ✅ Khung 30 phút; chọn bàn nhỏ nhất đủ chỗ (không thừa quá 4 ghế); ưu tiên khu khách chọn |
| Chống đặt trùng khi nhiều người đặt cùng lúc | Mọi hệ thống đặt bàn | ✅ Khoá theo ngày (`pg_advisory_xact_lock`) |
| Cọc cho nhóm đông, đánh dấu không đến | Resy, SevenRooms | ✅ Nhóm ≥ 6 khách cọc 200.000đ/người; trạng thái no-show; thống kê tỉ lệ no-show |
| Danh sách chờ | OpenTable, Yelp Waitlist | ✅ Trạng thái `waitlist`; đổi giờ có bàn thì tự xác nhận |
| Email xác nhận + thêm vào lịch | OpenTable | ✅ Email kèm file `.ics`; Android có nút thêm vào lịch |
| Dịp đặc biệt, yêu cầu riêng | SevenRooms | ✅ Sinh nhật / Kỷ niệm / Công việc, hiện trên sơ đồ bàn và đơn |
| Hồ sơ khách: VIP, dị ứng, sở thích, ghi chú nhân viên | SevenRooms | ✅ Kèm số lần đến, số lần no-show, món hay gọi, lịch sử đánh giá |
| Đặt bàn qua web không cần app | Resy widget | ✅ Trang `/dat-ban` |

## 2. Gọi món và phục vụ
| Tính năng | Nguồn ý tưởng | Bếp Ấm |
|---|---|---|
| Khách quét QR tại bàn để gọi món | Toast Mobile Order & Pay, Sunday | ✅ QR dạng `bepam://table/<token>` |
| Tuỳ chọn món (độ chín, thêm topping có giá) | Toast, Square | ✅ Nhóm bắt buộc / không bắt buộc, giá cộng thêm |
| Lên món theo course (hold & fire) | Toast, TouchBistro | ✅ Course sau ở trạng thái "giữ"; phục vụ bấm "Lên món" |
| Màn bếp chia theo trạm | Toast KDS, Lightspeed | ✅ Nóng / Lạnh / Bar / Bánh; đếm thời gian chờ đổi màu; âm báo |
| Cảnh báo dị ứng cho bếp | Toast (allergen modifiers) | ✅ Tự so chất gây dị ứng của món với hồ sơ khách |
| Gợi ý rượu theo món | Fine dining, sommelier | ✅ `pairing_dish_id` |
| Gợi ý món hay gọi kèm | Upsell của Square/Toast | ✅ Luật kết hợp (market basket) tính từ lịch sử đơn |
| Khách gọi phục vụ / xin hoá đơn | Sunday, các app QR ở Việt Nam | ✅ Có chống bấm trùng; sơ đồ bàn hiện trạng thái "Chờ tính tiền" |
| Sơ đồ bàn theo khu | TouchBistro, Lightspeed | ✅ Sảnh / VIP / Sân thượng; kéo thả xếp bàn |

## 3. Thanh toán
| Tính năng | Nguồn ý tưởng | Bếp Ấm |
|---|---|---|
| Phí phục vụ + VAT tách dòng | Hoá đơn nhà hàng Việt Nam | ✅ % chỉnh được trong Cài đặt (mặc định 5% và 8%) |
| Chia hoá đơn đều hoặc theo món | Toast, Square | ✅ Xem trước cách chia, rồi thanh toán nhiều lần |
| Tip theo từng lần trả | Toast, Square | ✅ Tổng hợp tip trong thống kê |
| Trừ cọc đặt bàn tự động | SevenRooms | ✅ |
| Hoá đơn điện tử qua email | Square | ✅ PDF tiếng Việt |
| Tích điểm, mã giảm giá, hạng thành viên | KiotViet, CukCuk | ✅ 10.000đ = 1 điểm; hạng Thường / Bạc / Vàng |

## 4. Kho và giá vốn (tham khảo ANTOS, Odoo, CukCuk)
| Tính năng | Nguồn ý tưởng | Bếp Ấm |
|---|---|---|
| Định mức NVL cho từng món | CukCuk, Odoo | ✅ Món xong thì tự xuất kho; huỷ món thì hoàn kho |
| Sổ kho chi tiết, luỹ kế tồn | ANTOS, MISA | ✅ Bảng `stock_moves` là nguồn sự thật duy nhất |
| Giá vốn bình quân gia quyền | ANTOS, MISA | ✅ Cập nhật khi ghi sổ phiếu nhập |
| Phiếu nhập nháp → ghi sổ, công nợ NCC, hạn thanh toán | ANTOS | ✅ |
| Kiểm kê: chụp tồn sổ, đếm thực tế, ghi sổ chênh lệch | ANTOS, Odoo | ✅ Đếm được trên điện thoại |
| Món tự báo hết khi thiếu NVL | Toast (86'd items) | ✅ Tính `can_make` theo tồn kho |
| Dự báo và gợi ý đặt hàng | Odoo (reordering rules) | ✅ Theo tiêu hao 14 ngày, giữ đủ 7 ngày, gom phiếu theo NCC, gửi email CSV |

## 5. Nhân sự, báo cáo, công nghệ
| Tính năng | Nguồn ý tưởng | Bếp Ấm |
|---|---|---|
| Chấm công bằng khuôn mặt | Máy chấm công AI | ✅ ML Kit phát hiện mặt + bắt chớp mắt để chống ảnh giả, rồi quét QR thẻ |
| Báo cáo theo chỉ số ngành nhà hàng | Toast Analytics | ✅ Covers, chi tiêu/khách, giá vốn, lãi gộp, NPS, thời gian ra món theo trạm |
| Thu thập đánh giá sau bữa (NPS) | SevenRooms | ✅ 3 tiêu chí + NPS; điểm thấp thì báo ngay cho quản lý |
| Realtime | Mọi hệ thống POS | ✅ Socket.IO |
| Triển khai Docker | — | ✅ `docker compose up -d --build` |

## Phần chưa làm (hướng phát triển)
- Cổng thanh toán thật (VNPay, MoMo): hiện chỉ ghi nhận phương thức thanh toán.
- Nhận diện danh tính bằng khuôn mặt (face embedding như MobileFaceNet): hiện danh tính xác định bằng QR thẻ, khuôn mặt chỉ dùng để chống ảnh giả.
- Xuất hoá đơn điện tử theo quy định của cơ quan thuế (Nghị định 123).
- Nhiều chi nhánh, đa ngôn ngữ.
