# Hợp đồng API v3: tính năng hiện đại

File này là nguồn chung cho cả 3 nhánh song song (server, Android, web). Nhánh nào cần đổi hợp đồng thì sửa file này và ghi rõ trong báo cáo.

## 1. Nhận diện khuôn mặt thật (đề 11, mức nâng cao)

### Nhắc lại phiên bản cũ
App chỉ kiểm tra "người thật" bằng chớp mắt (ML Kit); danh tính lấy hoàn toàn từ QR.

### Phiên bản này
App tính thêm **vector đặc trưng khuôn mặt (embedding)** ngay trên máy, rồi gửi lên server. Server so vector đó với khuôn mặt đã đăng ký của đúng nhân viên.

**Model và quy ước embedding:**
- Model: MobileFaceNet TFLite (đầu vào 112×112 RGB, chuẩn hoá `(x − 127.5) / 128`, đầu ra 192 chiều), chạy bằng TensorFlow Lite hoặc LiteRT trên Android.
- App chuẩn hoá L2 cho embedding trước khi gửi.
- Trường `face_model` mặc định là `"mobilefacenet-192"`. Server chỉ so hai embedding có cùng `face_model` và cùng số chiều.
- Embedding gửi dạng chuỗi JSON của mảng số thực, trong field multipart `embedding`.

**Ngưỡng so khớp:** cosine ≥ `FACE_MATCH_THRESHOLD` (biến môi trường, mặc định `0.75`).

### Thay đổi CSDL (server)
- `users.face_embedding REAL[]`: trung bình các lần đăng ký, đã chuẩn hoá L2.
- `users.face_model TEXT`
- `users.face_enrolled_at TIMESTAMPTZ`
- `attendance.match_score NUMERIC(5,3)` và `attendance.method TEXT`. `method` nhận một trong: `qr+face`, `face-only`, `qr+liveness`.

### Endpoint
| Method | Đường dẫn | Ai | Mô tả |
|---|---|---|---|
| POST | /api/face/enroll | Nhân viên (cho chính mình) hoặc admin (thêm `user_id`) | multipart: `photo`, `embedding`, `face_model`, `samples` (số khung đã gộp, tuỳ chọn). Nếu đã có embedding thì gộp theo trung bình có trọng số rồi chuẩn hoá lại; ghi `face_photo_url` nếu chưa có. Trả `{enrolled: true, samples}` |
| DELETE | /api/face/enroll/:userId | admin | Xoá dữ liệu khuôn mặt |
| GET | /api/face/status | Nhân viên | `{enrolled, face_model, enrolled_at}` của chính mình |
| POST | /api/face/identify | Công khai (máy chấm công) | multipart hoặc JSON `{embedding, face_model}` → so 1:N với mọi nhân viên đang hoạt động đã đăng ký. Trả `{match: {user_id, full_name, role, score} \| null, best_score}`. Không trả token. Giới hạn 30 lần/phút/IP |

### Mở rộng endpoint cũ (giữ tương thích ngược)
`POST /api/attendance/scan` và `POST /api/auth/qr-login` nhận thêm field tuỳ chọn `embedding` và `face_model`:
- **Có `qr_token` và `embedding`:**
  - Nhân viên đã đăng ký mặt: cosine ≥ ngưỡng thì chấp nhận với `method = qr+face`; dưới ngưỡng thì trả **403** "Khuôn mặt không khớp với chủ thẻ".
  - Nhân viên chưa đăng ký: chấp nhận, **tự đăng ký** bằng embedding này, trả `enrolled_now: true`.
- **Chỉ có `embedding`, không có `qr_token`** (chấm công bằng khuôn mặt): nhận diện 1:N. Khớp thì `method = face-only`; không khớp thì **404** "Không nhận ra nhân viên".
- **Chỉ có `qr_token`, không có `embedding`:** như cũ, `method = qr+liveness` (web kiosk dùng cách này).
- Phản hồi luôn có thêm `face_match: {score, threshold, method}`.

## 2. Thanh toán VietQR (chuẩn EMVCo của NAPAS)
- Thêm cài đặt `payment`: `{bank_bin: "970436", bank_name: "Vietcombank", account_no: "0011004455667", account_name: "CONG TY BEP AM"}`. Admin sửa được bằng `PUT /api/settings/payment`.
- `GET /api/orders/:id/vietqr` (chủ đơn hoặc nhân viên): trả `{payload, amount, content, png: "data:image/png;base64,...", bank_name, account_no, account_name}`.
  - `amount` là số còn phải trả; nội dung chuyển khoản là mã đơn.
  - `payload` theo EMVCo QR, gồm: tag 38 (GUID `A000000727`, BIN, số tài khoản, dịch vụ `QRIBFTTA`), tag 53 = `704`, tag 54 = số tiền, tag 58 = `VN`, tag 62.08 = nội dung, và CRC16-CCITT (poly 0x1021, giá trị đầu 0xFFFF) ở tag 63.
- `GET /api/reservations/:id/vietqr` (chủ hoặc nhân viên): tương tự, cho tiền cọc, nội dung là mã đặt bàn.

## 3. Trợ lý AI
`POST /api/ai/chat` (khách hoặc nhân viên đã đăng nhập; khách vãng lai cũng dùng được ở chế độ `guest`):
- Body: `{messages: [{role: "user" | "assistant", content}], mode: "guest" | "manager"}`. Mode `manager` chỉ dành cho quản lý/admin.
- Có biến môi trường `ANTHROPIC_API_KEY`: gọi Claude API (model đặt qua `AI_MODEL`, mặc định `claude-haiku-5-5`), system prompt kèm dữ liệu thật:
  - `guest`: thực đơn còn bán (tên, giá, course, chất gây dị ứng, signature, gợi ý rượu) và dị ứng của khách nếu đã đăng nhập.
  - `manager`: số liệu hôm nay và 7 ngày (doanh thu, số khách, top món), NVL sắp hết, đặt bàn hôm nay, NPS.
- Không có key: chạy **luật dự phòng** bằng tiếng Việt:
  - `guest`: hiểu ngân sách ("dưới 500k"), số người, tránh chất dị ứng ("không hải sản"), course, "món signature", "rượu hợp với bò"; trả gợi ý món kèm lý do.
  - `manager`: trả lời "doanh thu hôm nay / tuần", "món bán chạy", "NVL sắp hết", "đặt bàn tối nay", "NPS".
- Trả `{reply, dishes: [{id, name, price, image_url}], source: "claude" | "rules"}`.

## 4. Web
- `/may-cham-cong` (công khai, dùng cho máy tính bảng ở quầy):
  - Camera trình duyệt + MediaPipe Tasks Vision `FaceLandmarker` (CDN jsDelivr, ghim phiên bản) kiểm tra người thật bằng blendshape chớp mắt.
  - Đọc QR bằng `BarcodeDetector` hoặc thư viện `jsQR`.
  - Gửi `/api/attendance/scan` với `qr_token`, `face_score`, `photo` (không có embedding).
- Quản lý nhân viên: cột "Khuôn mặt" (đã/chưa đăng ký, ngày đăng ký), nút xoá dữ liệu mặt; bảng chấm công hiện `method` và `match_score`.
- Thanh toán: nút "Mã VietQR", hiện ảnh QR, số tiền và nội dung.
- Trợ lý AI cho quản lý: nút nổi hoặc trang `/tro-ly`, gọi `mode: "manager"`.
- Cài đặt: thêm mục tài khoản nhận tiền VietQR.
- PWA: `manifest.webmanifest` và service worker cache phần khung trang, để cài được màn bếp và máy chấm công lên máy tính bảng.

## 5. Android
- Nhận diện khuôn mặt bằng TFLite MobileFaceNet (model đặt trong `assets/`, ghi nguồn và giấy phép ở `docs/CREDITS.md`).
  - **Đăng ký khuôn mặt:** chụp 3–5 khung đạt chuẩn người thật, gộp embedding, gửi `/api/face/enroll`.
  - **Máy chấm công:** 2 chế độ là "Mặt + QR" và "Chỉ khuôn mặt" (gọi `/api/attendance/scan` không kèm `qr_token`).
  - **Đăng nhập nhân viên:** gửi kèm embedding.
- **Sinh trắc học:** `androidx.biometric`, dùng vân tay hoặc face unlock của máy để mở lại phiên đã lưu.
- **Tìm món bằng giọng nói:** `RecognizerIntent`, `vi-VN`.
- **Thông báo:** khi đơn chuyển sang ready hoặc từng món xong, hoặc đặt bàn đã xác nhận, bắn notification trên máy qua socket (xin quyền `POST_NOTIFICATIONS`).
- **VietQR:** hiện ảnh QR khi trả cọc đặt bàn và khi trả tiền đơn.
- **Trợ lý AI:** màn chat cho khách (mode `guest`), có thẻ món gợi ý để thêm thẳng vào giỏ.
- **Quyền `ACCESS_LOCAL_NETWORK`:** Android 17 bắt buộc, đã có trong `MainActivity`.

## 6. Luật tài nguyên (máy yếu, RAM 15GB dùng chung với phiên khác)
- **Chỉ nhánh Android** được chạy Gradle. Trước khi build phải thấy `free -m` báo available trên 3000MB, chạy bằng `nice`, và `./gradlew --stop` khi xong. Emulator `Small_Phone` đang chạy với RAM 3GB; nếu RAM thiếu thì tắt emulator (`adb emu kill`) rồi mới build.
- **Chỉ nhánh server** chạy `npm test` (`npm test` sẽ seed lại DB dùng chung). Các nhánh khác không chạy seed hay test server; cần server thì dùng container `bep-am-app-1` ở cổng 4000, hoặc nhờ nhánh server.
- **Nhánh web** chỉ chạy `vite build` / `vite dev`, không cài thư viện nặng.
- Không tạo worktree, không commit, không push.
