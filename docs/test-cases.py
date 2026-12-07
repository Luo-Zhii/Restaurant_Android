#!/usr/bin/env python3
"""Sinh bộ test case Bếp Ấm: docs/TEST-CASES.md + docs/TEST-CASES.xlsx.

Kết quả của test tự động lấy từ docs/test-report.txt
(`cd server && npm test > ../docs/test-report.txt 2>&1`).
Chạy: python3 docs/test-cases.py
"""
import re
from pathlib import Path

HERE = Path(__file__).parent

# (ID, Chức năng, Mô tả, Tiền điều kiện, Các bước, Dữ liệu, Kết quả mong đợi, Loại)
# Loại: Tự động = có trong server/test/e2e.test.js · Thủ công = kiểm tra giao diện / thiết bị
CASES = [
  # ===== Xác thực =====
  ("TC-AUTH-01", "Xác thực", "Đăng ký khách mới", "Email chưa dùng",
   "1. Mở màn Đăng ký\n2. Nhập họ tên, email, mật khẩu\n3. Bấm Đăng ký", "Khách Mới / moi@example.com / abcdef",
   "Tạo tài khoản role=customer, trả token, vào thẳng app", "Tự động"),
  ("TC-AUTH-02", "Xác thực", "Đăng ký trùng email", "Đã có khach@bepam.vn",
   "Đăng ký với email đã tồn tại", "khach@bepam.vn", "HTTP 409 \"Email đã được dùng\"", "Tự động"),
  ("TC-AUTH-03", "Xác thực", "Đăng nhập sai mật khẩu", "Tài khoản tồn tại",
   "Nhập email đúng, mật khẩu sai", "khach@bepam.vn / sai", "HTTP 401 \"Sai email hoặc mật khẩu\"", "Tự động"),
  ("TC-AUTH-04", "Đề 11 · Chấm công", "Nhân viên đăng nhập bằng mặt + QR", "Thẻ NV-BEP-DEMO",
   "1. Mở Đăng nhập nhân viên\n2. Nhìn camera, chớp mắt\n3. Quét QR thẻ", "qr=NV-BEP-DEMO, face_score=0.93",
   "Đăng nhập không cần mật khẩu, role=kitchen", "Tự động"),
  ("TC-AUTH-05", "Đề 11 · Chấm công", "QR không thuộc nhân viên nào", "",
   "Quét QR lạ", "qr=KHONG-CO", "HTTP 404 \"Mã QR không thuộc nhân viên nào\"", "Tự động"),
  ("TC-AUTH-06", "Đề 11 · Chấm công", "Khuôn mặt không rõ", "",
   "Gửi ảnh có điểm phát hiện mặt thấp", "face_score=0.2", "HTTP 400 \"Không nhận được khuôn mặt rõ\"", "Tự động"),
  ("TC-AUTH-07", "Hồ sơ khách", "Cập nhật dị ứng, ngày sinh", "Đã đăng nhập khách",
   "Hồ sơ → sửa Dị ứng, Ngày sinh → Lưu", "sữa / 1995-03-08", "Hồ sơ lưu đúng; ngày không lệch múi giờ", "Tự động"),
  ("TC-AUTH-08", "Phân quyền", "Chặn truy cập API quản lý", "",
   "Gọi /api/admin/stats không token, rồi bằng token khách", "", "401 khi chưa đăng nhập, 403 với khách", "Tự động"),
  # ===== Thực đơn =====
  ("TC-MENU-01", "Thực đơn", "Tìm kiếm không dấu, nhiều từ", "Đã seed",
   "Gõ \"bo wagyu nuong\" vào ô tìm", "bo wagyu nuong", "Ra \"Bò Wagyu A5 nướng lá lốt\"", "Tự động"),
  ("TC-MENU-02", "Thực đơn", "Ẩn món chứa chất gây dị ứng", "",
   "Bật lọc tránh \"hải sản\"", "exclude_allergens=hải sản", "Không món nào có nhãn hải sản", "Tự động"),
  ("TC-MENU-03", "Thực đơn", "Lọc Signature và theo course", "",
   "Chọn mục Signature; chọn course Tráng miệng", "signature=1, course=dessert", "Chỉ hiện món đúng điều kiện", "Tự động"),
  ("TC-MENU-04", "Thực đơn", "Chi tiết món có tuỳ chọn + rượu gợi ý", "",
   "Mở Bò Wagyu A5", "", "Nhóm \"Độ chín\" bắt buộc; gợi ý Vang đỏ Bordeaux", "Tự động"),
  ("TC-MENU-05", "Thực đơn · ML", "Gợi ý \"hay được gọi kèm\"", "Có lịch sử đơn",
   "Mở chi tiết món, xem mục gọi kèm", "", "Danh sách món, confidence > 0 (luật kết hợp)", "Tự động"),
  ("TC-MENU-06", "Quản trị thực đơn", "Thêm món + định mức + tuỳ chọn rồi ẩn", "Đăng nhập quản lý",
   "1. Thêm món có ảnh, course, dị ứng\n2. Khai định mức NVL\n3. Thêm tuỳ chọn Size\n4. Xoá", "Món thử nghiệm 500.000đ",
   "Món tạo đúng, can_make > 0; xoá thành công", "Tự động"),
  ("TC-MENU-07", "Phân quyền", "Khách không được thêm món", "", "Khách gọi POST /dishes", "", "HTTP 403", "Tự động"),
  # ===== Gọi món =====
  ("TC-ORD-01", "Gọi món", "Thiếu tuỳ chọn bắt buộc", "",
   "Thêm Bò Wagyu vào giỏ, không chọn độ chín, đặt", "", "HTTP 400 nêu rõ \"Độ chín\"", "Tự động"),
  ("TC-ORD-02", "Gọi món · Hoá đơn", "Giá theo tuỳ chọn + phí phục vụ 5% + VAT 8%", "Bàn S04 trống",
   "Gọi Wagyu Medium rare + truffle", "1.650.000 + 150.000",
   "Tạm tính 1.800.000; phí 90.000; VAT 151.200; tổng 2.041.200", "Tự động"),
  ("TC-ORD-03", "Gọi món · Khuyến mãi", "Mã giảm giá + dùng điểm, huỷ đơn hoàn điểm", "Khách có điểm",
   "Đặt 2 flan, mã CHAOBAN, dùng 10 điểm → huỷ", "", "Giảm 32.000 + 10.000 trước phí/VAT; huỷ trả lại 10 điểm", "Tự động"),
  ("TC-ORD-04", "Course", "Đơn theo course: món chính bị giữ", "Phục vụ, bàn S05",
   "POS: bật course, gọi khai vị + món chính + vang", "",
   "Khai vị và đồ uống = Chờ bếp; món chính = Đang giữ; ghi tên phục vụ", "Tự động"),
  ("TC-ORD-05", "Course · Bếp", "Bếp không nấu món đang giữ", "Có món held", "Bếp bấm Nấu món held", "", "HTTP 409", "Tự động"),
  ("TC-ORD-06", "Màn bếp", "Lọc theo trạm (Bar)", "", "Chọn tab Bar", "station=bar", "Chỉ thấy đồ uống", "Tự động"),
  ("TC-ORD-07", "Course", "Lên món course tiếp theo", "Có món held",
   "Phục vụ bấm \"Lên món\"; bấm lần nữa", "", "Món chính sang Chờ bếp; lần 2 báo 409 hết course", "Tự động"),
  ("TC-ORD-08", "Kho · Định mức", "Món xong tự trừ kho", "",
   "Bếp báo xong 2 phần Cá tuyết", "định mức 0,18kg/phần", "Tồn CA-TUYET giảm 0,36kg", "Tự động"),
  ("TC-ORD-09", "Kho · Định mức", "Huỷ món đã xuất kho → hoàn kho", "Món đã done",
   "Bếp huỷ món", "", "Tồn CA-TUYET tăng lại 0,36kg", "Tự động"),
  ("TC-ORD-10", "Kho · Định mức", "Không cho đặt quá số suất còn đủ NVL", "Wagyu sắp hết",
   "Đặt số lượng = can_make + 1", "", "HTTP 409 \"chỉ còn đủ nguyên liệu cho N suất\"", "Tự động"),
  ("TC-ORD-11", "CRM · An toàn", "Cảnh báo dị ứng", "Khách VIP dị ứng hải sản",
   "Khách gọi Gỏi cuốn tôm hùm", "", "Đơn có allergy_alerts [hải sản]; bếp thấy banner đỏ", "Tự động"),
  ("TC-ORD-12", "Phân quyền", "Khách không tự chuyển đơn sang Xong", "", "Khách PATCH status=ready", "", "HTTP 403", "Tự động"),
  # ===== Thanh toán =====
  ("TC-PAY-01", "Thanh toán", "Chặn thanh toán khi còn món chưa xong", "Đơn có món pending",
   "Bấm Thanh toán", "", "HTTP 409 \"Còn món chưa lên hoặc bếp chưa làm xong\"", "Tự động"),
  ("TC-PAY-02", "Chia hoá đơn", "Chia đều 3 người", "Đơn đã xong",
   "Chọn Chia đều → 3", "ways=3", "3 phần, tổng đúng bằng số còn lại (phần lẻ dồn người cuối)", "Tự động"),
  ("TC-PAY-03", "Thanh toán", "Trả vượt số còn lại", "", "Nhập số tiền quá lớn", "999.999.999", "HTTP 400", "Tự động"),
  ("TC-PAY-04", "Chia hoá đơn", "Thanh toán 3 lần + tip, đóng đơn", "",
   "Lần 1 thẻ + tip 50k; lần 2 tiền mặt + chuyển khoản tip 20k; nhập email", "",
   "Lần 1 còn nợ; lần 2 đóng đơn; tip 70.000; 3 dòng thanh toán; gửi email hoá đơn", "Tự động"),
  ("TC-PAY-05", "Hoá đơn", "Tải hoá đơn PDF", "Đơn đã trả", "Bấm Hoá đơn PDF", "", "File PDF tiếng Việt có phí, VAT, các lần trả", "Tự động"),
  ("TC-PAY-06", "Tích điểm", "Cộng điểm khi thanh toán", "Khách thành viên",
   "Thanh toán đơn của khách", "10.000đ = 1 điểm", "points_earned = floor(total/10.000), hồ sơ cộng đúng", "Tự động"),
  # ===== Đặt bàn =====
  ("TC-RSV-01", "Đặt bàn", "Xem khung giờ trống", "", "Chọn ngày +3, 2 khách", "", "Danh sách khung 30 phút, có khung còn bàn, có khu VIP", "Tự động"),
  ("TC-RSV-02", "Đặt bàn", "Đặt bàn tự xếp bàn + email .ics", "Khách đăng nhập",
   "Chọn 19:00, 2 khách, Sân thượng, dịp Kỷ niệm → Đặt", "", "Trạng thái Đã xác nhận, bàn ở Sân thượng, email kèm file lịch", "Tự động"),
  ("TC-RSV-03", "Đặt bàn", "Hết bàn → danh sách chờ", "Khu kín",
   "Đặt tiếp tới khi kín; chọn Vào danh sách chờ", "", "Báo 409 kín bàn; chọn chờ → status=waitlist", "Tự động"),
  ("TC-RSV-04", "Đặt bàn · Cọc", "Nhóm ≥ 6 khách phải cọc", "",
   "Đặt 6 khách; lễ tân xác nhận nhận cọc", "200.000đ/khách", "Chờ cọc 1.200.000 → Đã xác nhận", "Tự động"),
  ("TC-RSV-05", "Đặt bàn · Kiểm tra dữ liệu", "Giờ đã qua / ngoài giờ / thiếu SĐT", "",
   "Thử 3 trường hợp", "hôm qua; 23:30; không SĐT", "Cả 3 đều HTTP 400", "Tự động"),
  ("TC-RSV-06", "Đặt bàn", "Khách đổi giờ", "Đặt bàn của mình", "Đổi 19:00 → 20:00", "", "Cập nhật giờ, tự đổi bàn nếu bàn cũ bận", "Tự động"),
  ("TC-RSV-07", "Phân quyền", "Không sửa đặt bàn người khác", "", "Khách khác PATCH", "", "HTTP 403", "Tự động"),
  ("TC-RSV-08", "Đặt bàn → Đơn", "Nhận bàn, gọi món, trừ cọc tự động", "Đặt 6 khách đã cọc",
   "Nhận bàn → POS gọi món → bếp xong → thanh toán", "",
   "Đơn gắn mã đặt bàn, 6 khách; dòng thanh toán đầu = cọc 1.200.000; đặt bàn chuyển Hoàn tất", "Tự động"),
  ("TC-RSV-09", "Đặt bàn", "Không đến / huỷ", "", "Đánh dấu không đến; khách huỷ có lý do", "", "no_show; cancelled + email huỷ", "Tự động"),
  ("TC-RSV-10", "Đặt bàn", "Sổ đặt bàn theo ngày", "", "Nhân viên mở Sổ đặt bàn ngày +3", "", "≥ 4 lượt; khách gọi thì 403", "Tự động"),
  # ===== Phục vụ & trải nghiệm =====
  ("TC-SVC-01", "Phục vụ tại bàn", "Khách gọi tính tiền (chống bấm trùng)", "Quét QR bàn S01",
   "Bấm Xin hoá đơn 2 lần", "", "Lần 1 tạo yêu cầu, lần 2 trả duplicate", "Tự động"),
  ("TC-SVC-02", "Sơ đồ bàn", "Bàn hiện trạng thái Chờ tính tiền", "", "Mở Sơ đồ bàn", "", "S01 state=bill; có 3 khu", "Tự động"),
  ("TC-SVC-03", "Phục vụ tại bàn", "Nhân viên xử lý yêu cầu", "", "Bấm Đã xử lý; bấm lại", "", "done; lần 2 báo 409", "Tự động"),
  ("TC-SVC-04", "Đánh giá · NPS", "Đánh giá sau bữa", "",
   "Đánh giá đơn chưa trả; đơn đã trả; điểm sai", "food 9", "409 / 201 / 400; tổng hợp NPS trong [-100, 100]", "Tự động"),
  ("TC-SVC-05", "Cài đặt", "Đổi % VAT", "", "Quản lý đổi; admin đổi 50%; admin đổi 10%", "", "403 / 400 / lưu 10%", "Tự động"),
  ("TC-SVC-06", "POS · CRM", "Phục vụ tra khách quen", "Đăng nhập phục vụ",
   "POS → ô Khách → gõ \"lan\"", "q=lan", "Thấy dị ứng, VIP; không thấy email/chi tiêu; khách gọi API này bị 403", "Tự động"),
  # ===== Kho =====
  ("TC-INV-01", "Kho · Phiếu nhập", "Ghi sổ phiếu nhập, giá vốn bình quân", "",
   "Tạo phiếu 2kg Wagyu giá 3.400.000 → Ghi sổ; ghi sổ lần 2", "",
   "Tồn +2; avg_cost = (tồn cũ×giá cũ + 2×3,4tr)/(tồn cũ+2); lần 2 báo 409", "Tự động"),
  ("TC-INV-02", "Kho · Kiểm kê", "Chênh lệch thành dòng điều chỉnh", "",
   "Tạo phiếu → nhập số đếm (Trứng thiếu 3) → Ghi sổ", "", "Số dòng điều chỉnh = số dòng lệch", "Tự động"),
  ("TC-INV-03", "Kho · Kiểm kê", "Thiếu số đếm không ghi sổ được", "", "Ghi sổ phiếu chưa đếm", "", "HTTP 400", "Tự động"),
  ("TC-INV-04", "Kho · Dự báo", "Gợi ý đặt hàng → phiếu nháp theo NCC", "Có NVL sắp hết",
   "Mở Gợi ý đặt hàng → Tạo phiếu nháp", "", "Có dòng gợi ý > 0; tạo ≥ 1 phiếu nháp", "Tự động"),
  ("TC-INV-05", "Kho", "Ghi huỷ NVL", "Đăng nhập bếp", "Huỷ 0,2kg rau", "", "Tồn giảm 0,2", "Tự động"),
  ("TC-INV-06", "Kho · NCC", "Không xoá NCC đã có phiếu", "", "Xoá NCC #1", "", "HTTP 409", "Tự động"),
  # ===== Khác =====
  ("TC-ATT-01", "Đề 11 · Chấm công", "Vào ca / ra ca", "", "Quét thẻ + mặt 2 lần", "NV-PHUCVU-DEMO", "Lần 1 in, lần 2 out", "Tự động"),
  ("TC-ATT-02", "Chấm công", "Bảng chấm công có tổng giờ", "", "Quản lý mở Chấm công", "", "Tổng hợp có giờ > 0", "Tự động"),
  ("TC-PHO-01", "Đề 10 · Ảnh", "Tải ảnh + gửi email kèm ảnh", "",
   "Album → thêm ảnh → chọn → Gửi email; thử email sai", "ban@example.com", "Email gửi được, đính kèm ảnh; email sai báo 400", "Tự động"),
  ("TC-STA-01", "Thống kê", "Báo cáo đủ chỉ số nhà hàng", "Có dữ liệu 30 ngày",
   "Mở Thống kê", "", "Doanh thu, giá vốn, lãi gộp, khách, chi tiêu/khách, no-show, NPS, thời gian ra món theo trạm", "Tự động"),
  ("TC-STA-02", "Thống kê", "Gửi báo cáo ngày qua email", "", "Bấm Gửi báo cáo", "", "Email kèm CSV NVL sắp hết", "Tự động"),

  # ===== v3: khuôn mặt (embedding), VietQR, trợ lý AI =====
  ("TC-FACE-01", "Đề 11 · Nhận diện mặt", "Nhân viên đăng ký khuôn mặt", "Đăng nhập phục vụ",
   "App: Hồ sơ → Đăng ký khuôn mặt → chụp 3 khung đạt chuẩn người thật → gửi", "embedding MobileFaceNet 192 chiều, samples=3",
   "201, samples=3; /face/status enrolled=true; danh sách NV hiện \"đã đăng ký\" và không lộ vector; khách gọi → 403", "Tự động"),
  ("TC-FACE-02", "Đề 11 · Nhận diện mặt", "Chấm công QR + khuôn mặt khớp", "NV đã đăng ký mặt",
   "Máy chấm công: quét QR thẻ, nhìn camera, chớp mắt", "embedding cùng người (nhiễu nhỏ)",
   "Vào ca; face_match.method = qr+face, score ≥ ngưỡng 0,75; attendance.method lưu qr+face", "Tự động"),
  ("TC-FACE-03", "Đề 11 · Chống gian lận", "Cầm thẻ của người khác", "NV đã đăng ký mặt",
   "Người B quét thẻ QR của nhân viên A", "embedding người khác",
   "HTTP 403 \"Khuôn mặt không khớp với chủ thẻ\", không ghi chấm công", "Tự động"),
  ("TC-FACE-04", "Đề 11 · Nhận diện mặt", "Chấm công chỉ bằng khuôn mặt (1:N)", "NV đã đăng ký mặt",
   "Máy chấm công chế độ \"Chỉ khuôn mặt\" → nhìn camera", "không gửi QR",
   "/face/identify trả đúng nhân viên; scan ra ca với method = face-only", "Tự động"),
  ("TC-FACE-05", "Đề 11 · Nhận diện mặt", "Người lạ / embedding sai", "",
   "Người chưa đăng ký đứng trước máy; gửi embedding 3 chiều", "",
   "identify match = null, best_score < ngưỡng; scan 404 \"Không nhận ra nhân viên\"; sai số chiều → 400", "Tự động"),
  ("TC-FACE-06", "Đề 11 · Nhận diện mặt", "Tự đăng ký lần đầu, admin xoá dữ liệu mặt", "Sommelier chưa đăng ký",
   "Đăng nhập NV bằng QR + mặt 2 lần; lần 3 dùng mặt người khác; admin xoá dữ liệu mặt", "",
   "Lần 1 enrolled_now=true; lần 2 qr+face; lần 3 → 403; admin xoá được, quản lý xoá → 403", "Tự động"),
  ("TC-VQR-01", "Thanh toán · VietQR", "Mã VietQR cho số còn phải trả của đơn", "Đơn chưa trả",
   "Phục vụ bấm \"Mã VietQR\" trên đơn", "Vietcombank 970436",
   "Payload EMVCo hợp lệ (000201, 5303704, 54=số tiền, 5802VN, CRC đúng), ảnh PNG, số tiền = còn lại", "Tự động"),
  ("TC-VQR-02", "Thanh toán · VietQR", "Quyền + cọc đặt bàn + đơn đã đóng", "",
   "Khách khác xem QR đơn; QR cọc nhóm 6 khách; sau khi nhận cọc; đơn đã huỷ; BIN sai", "",
   "403 / 200 số tiền 1.200.000 nội dung \"COC DB…\" / 409 / 409 / 400", "Tự động"),
  ("TC-VQR-03", "Thanh toán · VietQR", "Khách đặt online xem QR cọc", "Không đăng nhập",
   "Đặt bàn 6 khách trên /dat-ban → xem QR với SĐT đúng; SĐT sai; không có SĐT", "0912 345 678",
   "200 (1.200.000đ) / 401 / 401 — chống dò mã đặt bàn", "Tự động"),
  ("TC-AI-01", "Trợ lý AI · Khách", "Tư vấn theo ngân sách và dị ứng", "Không cấu hình ANTHROPIC_API_KEY",
   "Hỏi \"Tư vấn cho 2 người dưới 1 triệu, không ăn hải sản\"", "",
   "Gợi ý món không chứa hải sản, tổng cho 2 người (gồm phí + VAT) ≤ 1 triệu; khách dị ứng đã đăng nhập tự được lọc", "Tự động"),
  ("TC-AI-02", "Trợ lý AI · Quản lý", "Hỏi số liệu kinh doanh", "Đăng nhập quản lý",
   "Hỏi \"Doanh thu tuần này?\", \"NVL nào sắp hết?\"", "", "Trả lời có số doanh thu 7 ngày, danh sách NVL dưới mức tối thiểu", "Tự động"),
  ("TC-AI-03", "Trợ lý AI · Phân quyền", "Khách dùng chế độ quản lý / câu hỏi rỗng", "",
   "Khách gửi mode=manager; gửi messages rỗng", "", "403 / 400", "Tự động"),
  ("TC-AI-04", "Trợ lý AI · Gợi ý bữa", "Bữa trong ngân sách đủ course", "Chưa có ANTHROPIC_API_KEY (luật dự phòng)",
   "Hỏi \"Gợi ý bữa tối 2 người dưới 2 triệu, không hải sản\"", "",
   "Có khai vị + món chính + tráng miệng, không hải sản, tổng gồm phí + VAT ≤ 2 triệu", "Tự động"),
  ("TC-AI-05", "Trợ lý AI · Sommelier", "Rượu hợp món, phân biệt dấu", "",
   "Hỏi \"rượu nào hợp với bò\", \"ruou nao hop voi bo\", \"rượu nào ngon\"", "",
   "Hai câu đầu gợi ý Vang đỏ cho món bò (không nhầm \"bơ\"); câu 3 chỉ liệt kê rượu vang", "Tự động"),
  ("TC-UNIT-01", "Unit · VietQR", "CRC16-CCITT", "", "crc16ccitt(\"123456789\")", "", "\"29B1\" (giá trị kiểm chuẩn)", "Tự động"),
  ("TC-UNIT-02", "Unit · VietQR", "Cấu trúc payload + CRC tự kiểm", "", "buildPayload(970436, 150.000, mã đơn)", "",
   "Đúng các tag 00/01/38/53/54/58/62/63; CRC khớp; QR tĩnh không có tag 54", "Tự động"),
  ("TC-UNIT-03", "Unit · VietQR", "TLV, làm sạch nội dung, kiểm BIN", "", "tlv, cleanContent(\"Cọc đặt bàn DB-001!\")", "",
   "\"000201\"; \"Coc dat ban DB001\"; BIN 2 số → lỗi", "Tự động"),
  ("TC-UNIT-04", "Unit · Khuôn mặt", "Cosine + chuẩn hoá L2", "", "cosine(v, v), |l2normalize(v)|", "", "1; độ dài 1; khác số chiều → -1", "Tự động"),
  ("TC-UNIT-05", "Unit · Khuôn mặt", "Gộp embedding theo số mẫu", "", "mergeEmbedding(v×3, w×1)", "",
   "samples = 4; kết quả chuẩn hoá; gần v hơn w", "Tự động"),
  ("TC-UNIT-06", "Unit · Khuôn mặt", "Từ chối embedding sai", "", "Chuỗi không phải JSON, 3 chiều, chữ, toàn 0", "", "Báo lỗi đúng loại; vector đúng thì nhận", "Tự động"),
  ("TC-UNIT-07", "Unit · Trợ lý AI", "Đọc ngân sách tiếng Việt", "", "\"dưới 500k\", \"1,5 triệu\", \"300 nghìn\", \"2 người\"", "",
   "500.000 / 1.500.000 / 300.000 / không có", "Tự động"),

  # ===== Kiểm thử thủ công: giao diện web / Android / phi chức năng =====
  ("TC-UI-01", "Web · Màn bếp", "Đơn mới hiện tức thì + âm báo", "Bếp mở KDS", "Khách đặt món trên app",
   "", "Thẻ đơn xuất hiện < 1 giây, có âm báo; đổi màu vàng > 10 phút, đỏ > 20 phút", "Thủ công"),
  ("TC-UI-02", "Web · Sơ đồ bàn", "Màu trạng thái bàn", "", "Tạo đơn, đặt bàn, xin hoá đơn ở các bàn khác nhau",
   "", "Trống / Đã đặt / Đang ngồi / Chờ tính tiền có màu khác nhau, cập nhật realtime", "Thủ công"),
  ("TC-UI-03", "Web · POS", "Modal tuỳ chọn món", "", "Chọn Wagyu → modal → không chọn độ chín → Thêm",
   "", "Nút Thêm bị khoá tới khi chọn đủ nhóm bắt buộc; giá cập nhật theo tuỳ chọn", "Thủ công"),
  ("TC-UI-04", "Web · Đặt bàn công khai", "Khách đặt bàn trên web /dat-ban", "Không đăng nhập",
   "Chọn ngày, số khách, khu → khung giờ → điền thông tin", "", "Hiện mã đặt bàn, email xác nhận", "Thủ công"),
  ("TC-UI-05", "Web · Mobile", "Không tràn ngang", "", "Mở các trang ở 320/375/768/1280px",
   "", "Không có thanh cuộn ngang; bảng thành thẻ; menu dạng drawer", "Thủ công"),
  ("TC-UI-06", "Web · Dark mode", "Giao diện tối", "Máy đặt chế độ tối", "Mở web", "", "Màu tối, chữ đủ tương phản", "Thủ công"),
  ("TC-AND-01", "Android · Đề 11", "Kiểm tra người thật bằng chớp mắt", "Máy có camera trước",
   "Mở Máy chấm công, đưa ảnh in ra trước camera", "", "Không qua bước 1 (không chớp mắt)", "Thủ công"),
  ("TC-AND-02", "Android · Đề 11", "Nhiều khuôn mặt", "", "2 người cùng nhìn camera", "", "Báo \"Chỉ một khuôn mặt\"", "Thủ công"),
  ("TC-AND-03", "Android · QR bàn", "Quét QR bàn", "QR in từ web", "Quét QR bepam://table/…", "", "Giỏ hàng gắn số bàn; hiện nút Gọi phục vụ", "Thủ công"),
  ("TC-AND-04", "Android · Đề 10", "Album ảnh lên Firebase", "Đã cấu hình Firebase",
   "Chụp ảnh → tải lên", "", "Ảnh lưu ở Firebase Storage, metadata ở Firestore, hiện trong lưới", "Thủ công"),
  ("TC-AND-05", "Android · Đề 10", "Chia sẻ ảnh qua app email", "", "Chọn ảnh → Chia sẻ", "", "Mở app email với ảnh đính kèm (ACTION_SEND)", "Thủ công"),
  ("TC-AND-06", "Android · Realtime", "Theo dõi đơn", "", "Đặt món, bếp đổi trạng thái", "", "Thanh tiến trình cập nhật không cần kéo làm mới", "Thủ công"),
  ("TC-AND-07", "Android · Đặt bàn", "Thêm vào lịch", "", "Đặt bàn → Thêm vào lịch", "", "Mở Google Calendar với giờ, địa điểm đúng", "Thủ công"),
  ("TC-AND-08", "Android · Quyền", "Từ chối quyền camera", "", "Từ chối khi được hỏi", "", "Hiện hướng dẫn mở cài đặt, không crash", "Thủ công"),
  ("TC-AND-09", "Android · Mạng", "Mất mạng", "", "Tắt wifi → mở thực đơn", "", "Báo lỗi thân thiện + nút Thử lại", "Thủ công"),
  ("TC-NF-01", "Bảo mật", "SQL injection ở ô tìm kiếm", "", "Gõ ' OR 1=1 --", "", "Không lỗi, không lộ dữ liệu (truy vấn tham số hoá)", "Thủ công"),
  ("TC-NF-02", "Bảo mật", "Token hết hạn / sửa token", "", "Gửi JWT bị sửa", "", "HTTP 401", "Thủ công"),
  ("TC-NF-03", "Đồng thời", "2 khách cùng đặt bàn cuối cùng", "", "Gửi 2 yêu cầu cùng lúc", "", "Chỉ 1 thành công (advisory lock theo ngày)", "Thủ công"),
  ("TC-NF-04", "Hiệu năng", "Thời gian phản hồi API", "324 đơn mẫu", "Đo GET /dishes, /orders, /admin/stats", "", "< 300 ms trên máy dev", "Thủ công"),
  ("TC-NF-05", "Triển khai", "Chạy bằng Docker", "Có Docker", "docker compose up -d --build", "", "Truy cập :4000 có web + API, /api/health ok", "Thủ công"),
]

COLS = ["ID", "Chức năng", "Mô tả", "Tiền điều kiện", "Các bước", "Dữ liệu", "Kết quả mong đợi", "Loại", "Kết quả"]


def auto_results():
    rep = HERE / "test-report.txt"
    if not rep.exists():
        return {}
    res = {}
    for line in rep.read_text(encoding="utf-8").splitlines():
        m = re.match(r"\s*([✔✖])\s+(TC-[A-Z]+-\d+)", line)
        if m:
            res[m.group(2)] = "Đạt" if m.group(1) == "✔" else "Không đạt"
    return res


def main():
    res = auto_results()
    rows = [list(c) + [res.get(c[0], "Chưa chạy" if c[7] == "Tự động" else "Kiểm thủ công")] for c in CASES]
    auto = [r for r in rows if r[7] == "Tự động"]
    passed = sum(r[8] == "Đạt" for r in auto)

    md = ["# Bộ test case Bếp Ấm Fine Dining", "",
          f"Tổng **{len(rows)}** ca kiểm thử: **{len(auto)}** ca tự động (`server/test/e2e.test.js`, chạy `cd server && npm test`) "
          f"và **{len(rows) - len(auto)}** ca thủ công cho giao diện web, Android và các yêu cầu phi chức năng.", "",
          f"Lần chạy tự động gần nhất: **{passed}/{len(auto)} đạt** (nhật ký đầy đủ ở `docs/test-report.txt`).", "",
          "Bản Excel: `docs/TEST-CASES.xlsx`. Muốn sinh lại cả hai file thì chạy `python3 docs/test-cases.py`.", ""]
    group = None
    for r in rows:
        g = r[0].split("-")[1]
        if g != group:
            group = g
            md += ["", f"## {g}", "", "| " + " | ".join(COLS) + " |", "|" + "---|" * len(COLS)]
        md.append("| " + " | ".join(str(x).replace("\n", "<br>").replace("|", "\\|") for x in r) + " |")
    (HERE / "TEST-CASES.md").write_text("\n".join(md) + "\n", encoding="utf-8")

    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill, Border, Side
    wb = Workbook()
    ws = wb.active
    ws.title = "Test cases"
    ws.append(COLS)
    for r in rows:
        ws.append(r)
    thin = Side(style="thin", color="BBBBBB")
    for cell in ws[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="7A4E2D")
    for row in ws.iter_rows(min_row=1):
        for cell in row:
            cell.alignment = Alignment(wrap_text=True, vertical="top")
            cell.border = Border(top=thin, bottom=thin, left=thin, right=thin)
    for row in ws.iter_rows(min_row=2):
        v = row[8].value
        row[8].fill = PatternFill("solid", fgColor={"Đạt": "D9F2D9", "Không đạt": "F8D0D0"}.get(v, "FFF4CC"))
    for col, w in zip("ABCDEFGHI", [12, 20, 32, 22, 42, 22, 45, 10, 14]):
        ws.column_dimensions[col].width = w
    ws.freeze_panes = "B2"
    ws.auto_filter.ref = ws.dimensions

    s = wb.create_sheet("Tổng hợp")
    s.append(["Nhóm", "Số ca", "Tự động", "Đạt", "Thủ công"])
    groups = {}
    for r in rows:
        g = groups.setdefault(r[0].split("-")[1], [0, 0, 0, 0])
        g[0] += 1
        g[1] += r[7] == "Tự động"
        g[2] += r[8] == "Đạt"
        g[3] += r[7] == "Thủ công"
    for k, v in groups.items():
        s.append([k, *v])
    s.append(["Tổng", len(rows), len(auto), passed, len(rows) - len(auto)])
    for cell in s[1]:
        cell.font = Font(bold=True)
    wb.save(HERE / "TEST-CASES.xlsx")
    print(f"{len(rows)} ca ({len(auto)} tự động, {passed} đạt) → TEST-CASES.md, TEST-CASES.xlsx")


if __name__ == "__main__":
    main()
