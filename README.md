# Bếp Ấm Fine Dining

**Bài tập lớn học phần Lập trình ứng dụng cho thiết bị di động (LTUDDD), Trường Đại học Thuỷ Lợi, năm 2025.**

Bếp Ấm là hệ thống "one for all" cho một nhà hàng cao cấp, gồm 3 phần dùng chung một máy chủ:
- **App Android** cho khách và nhân viên.
- **Web** cho màn bếp, POS, quản trị, và trang đặt bàn công khai.
- **Server API** có realtime.

## Đề tài và phạm vi
| Đề trong danh sách BTL | Trong Bếp Ấm |
|---|---|
| **Đề 4** (chính): đặt món trong một cửa hàng, server/web cho nhà bếp xử lý rồi trả kết quả về client | Thực đơn, giỏ hàng, đặt món tại bàn qua QR, màn bếp realtime, trạng thái từng món gửi về app |
| **Đề 10** (công nghệ): upload/xem/lưu ảnh trên cloud, gửi email kèm ảnh, Firebase | Album ảnh lên Firebase Storage/Firestore (hoặc Cloudinary/server), gửi email đính kèm ảnh, ảnh đánh giá món, email hoá đơn PDF |
| **Đề 11** (công nghệ): quét mặt + QR để chấm công, thay cho đăng nhập | ML Kit phát hiện mặt và kiểm tra người thật bằng chớp mắt, quét QR thẻ nhân viên; vừa đăng nhập vừa vào/ra ca |
| **Mở rộng**: kho kiểu ANTOS, CRM, nhà hàng cao cấp | Kho NVL (sổ kho, định mức, phiếu nhập, kiểm kê, giá vốn, gợi ý đặt hàng), đặt bàn, course, chia hoá đơn, NPS (xem [docs/BENCHMARK.md](docs/BENCHMARK.md)) |

## Tính năng chính
- **Khách (Android và web `/dat-ban`):**
  - Đặt bàn theo khung giờ trống, có cọc cho nhóm đông, email kèm file lịch.
  - Thực đơn tìm không dấu, tự ẩn món chứa chất mình dị ứng, mục Signature, gợi ý rượu và món hay gọi kèm.
  - Tuỳ chọn món (độ chín, topping có giá).
  - Quét QR bàn để gọi món, theo dõi đơn realtime theo course, gọi phục vụ hoặc xin hoá đơn.
  - Đánh giá món kèm ảnh, đánh giá trải nghiệm (NPS), tích điểm, album ảnh.
- **Phục vụ / lễ tân:**
  - Sơ đồ bàn theo khu, cập nhật trạng thái realtime.
  - Sổ đặt bàn: nhận cọc, nhận bàn, đánh dấu không đến.
  - POS gọi món hộ có tra khách quen (dị ứng, VIP).
  - Lên món theo course; thanh toán chia hoá đơn nhiều lần, có tip.
- **Bếp:** màn bếp theo trạm (nóng/lạnh/bar/bánh), cảnh báo dị ứng, món xong thì tự trừ kho theo định mức; kiểm kê và ghi huỷ NVL.
- **Quản lý:**
  - Thực đơn, định mức, tuỳ chọn món.
  - Kho: phiếu nhập, giá vốn bình quân, công nợ NCC, kiểm kê, gợi ý đặt hàng gửi email cho NCC.
  - Khách hàng CRM, khuyến mãi.
  - Thống kê: doanh thu, giá vốn, lãi gộp, số khách, chi tiêu/khách, NPS, no-show, thời gian ra món; báo cáo gửi email.
  - Chấm công.
- **Admin:** nhân viên, in thẻ QR, cài đặt (% phí phục vụ, % VAT, giờ mở cửa, mức cọc, tài khoản nhận VietQR).
- **Tính năng hiện đại (v3, xem [docs/CONTRACT-V3.md](docs/CONTRACT-V3.md)):**
  - **Nhận diện khuôn mặt thật:** MobileFaceNet TFLite tạo vector 192 chiều ngay trên điện thoại. Mặt + QR so 1:1 với chủ thẻ; "chỉ khuôn mặt" so 1:N với mọi nhân viên. Máy chấm công trên web dùng MediaPipe.
  - **VietQR chuẩn NAPAS:** thanh toán đơn và cọc đặt bàn.
  - **Trợ lý AI:** dùng Claude API khi có key, không thì chạy luật tiếng Việt; khách hỏi gợi ý bữa theo ngân sách hay rượu hợp món, quản lý hỏi số liệu.
  - **Trên Android:** mở khoá bằng sinh trắc học, tìm món bằng giọng nói, thông báo trên máy.
  - **Web cài được dạng PWA.**

## Công nghệ
| Phần | Công nghệ |
|---|---|
| Android | Kotlin, Jetpack Compose (Material 3), Navigation, Retrofit/OkHttp, Coil, CameraX, ML Kit Face Detection + Barcode Scanning, Socket.IO client, DataStore, Firebase Storage + Firestore |
| Web | React 18, Vite, React Router, Recharts, Socket.IO client |
| Server | Node.js 22, Express, PostgreSQL 16 (`pg`), Socket.IO, JWT, bcrypt, Multer, Nodemailer, PDFKit, qrcode |
| Hạ tầng | Docker, docker compose |
| AI/ML | ML Kit (phát hiện mặt, đọc QR), **MobileFaceNet TFLite** (vector khuôn mặt), MediaPipe Face Landmarker (web), **Claude API** (trợ lý), luật kết hợp gợi ý món, dự báo tiêu hao NVL |

Sơ đồ kiến trúc, use case, ERD, tuần tự, trạng thái và triển khai: [docs/DIAGRAMS.md](docs/DIAGRAMS.md); ảnh PNG/SVG ở [docs/diagrams/](docs/diagrams/).

## Chạy thử

### 1. Server + web (máy dev)
```bash
docker compose up -d db                  # PostgreSQL ở cổng 5433
cd server && cp .env.example .env && npm install
npm run seed                             # dữ liệu mẫu nhà hàng cao cấp, 30 ngày
npm start                                # API + Socket.IO: http://localhost:4000
cd ../web && npm install && npm run dev  # web dev: http://localhost:5180
```
`npm run build` trong `web/` sẽ build ra `web/dist`; sau đó server tự phục vụ web tại `http://localhost:4000`.

### 2. Đóng gói Docker (một lệnh)
```bash
docker compose up -d --build
docker compose exec app node src/seed.js   # nạp dữ liệu mẫu (chỉ lần đầu)
```

### 3. Android
```bash
cd android && cp local.properties.example local.properties   # sdk.dir + (tuỳ chọn) khoá Firebase
./gradlew assembleDebug      # app/build/outputs/apk/debug/app-debug.apk (~61MB)
./gradlew assembleRelease    # bản R8 + shrinkResources (~36MB), ký bằng debug keystore để cài thử
```
APK chỉ build cho ABI `arm64-v8a` (điện thoại thật) và `x86_64` (emulator), để ML Kit bản bundled không làm file phình to.
Trong màn **Cài đặt** của app, đặt địa chỉ server. Mặc định là `http://10.0.2.2:4000`, dùng được ngay trên emulator.

### Tài khoản demo (mật khẩu `123456`)
| Vai trò | Email | Thẻ QR |
|---|---|---|
| Admin | admin@bepam.vn | NV-ADMIN-DEMO |
| Quản lý | quanly@bepam.vn | NV-QUANLY-DEMO |
| Bếp | bep@bepam.vn | NV-BEP-DEMO |
| Phục vụ | phucvu@bepam.vn, sommelier@bepam.vn | NV-PHUCVU-DEMO, NV-SOMM-DEMO |
| Khách VIP, dị ứng hải sản | khach@bepam.vn | — |
| Khách | lan@example.com, nam@example.com, anh@example.com | — |

QR bàn: `bepam://table/BAN-DEMO-1` … `BAN-DEMO-12` (ảnh QR in ở trang Sơ đồ bàn trên web).

### Email và ảnh trên cloud
- **Email:** khi chưa cấu hình SMTP, thư được ghi thành file `.eml` trong `server/data/outbox/`. Điền `SMTP_*` (Gmail App Password) vào `.env` để gửi thật.
- **Ảnh:** khi chưa có `CLOUDINARY_*`, ảnh lưu ở `server/data/uploads/`. App Android dùng Firebase nếu `local.properties` có khoá.

## Kiểm thử
```bash
cd server && npm test     # tự seed lại rồi chạy toàn bộ ca tích hợp + unit (node:test)
```
- Bộ test case đầy đủ (ca tự động + ca thủ công): [docs/TEST-CASES.md](docs/TEST-CASES.md), bản Excel [docs/TEST-CASES.xlsx](docs/TEST-CASES.xlsx).
- Nhật ký lần chạy gần nhất: [docs/test-report.txt](docs/test-report.txt).

## Cấu trúc thư mục
```
bep-am/
├── server/            API Node.js
│   ├── src/routes/    auth, menu, orders, reservations, service, inventory, admin, attendance, photos
│   ├── src/services/  stock (sổ kho), invoice (PDF), mail, storage, realtime, settings
│   ├── src/schema.sql
│   ├── src/seed.js
│   └── test/          kiểm thử tích hợp
├── web/               React: bếp, POS, sơ đồ bàn, đặt bàn, kho, thống kê, /dat-ban
├── android/           Kotlin + Jetpack Compose
├── docs/              API, sơ đồ, test case, so sánh tính năng, ảnh chụp màn hình
├── Dockerfile
└── docker-compose.yml
```
