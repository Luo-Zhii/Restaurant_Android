# BÁO CÁO BÀI TẬP LỚN — LẬP TRÌNH ỨNG DỤNG CHO THIẾT BỊ DI ĐỘNG

## BẾP ẤM FINE DINING — Hệ thống đặt bàn, gọi món, bếp và kho cho nhà hàng cao cấp

**Đề tài chính:** Đề 4, đặt món trực tuyến trong một cửa hàng, có server/web cho nhà bếp.

**Kết hợp công nghệ:** Đề 10 (ảnh trên cloud, email kèm ảnh, Firebase) và Đề 11 (xác thực bằng khuôn mặt + QR để chấm công).

**Giảng viên:** Nguyễn Hùng Cường · **Năm học:** 2025

| Thành viên | Mã SV | Phụ trách |
|---|---|---|
| (Họ tên 1) | (Mã) | App Android (client) |
| (Họ tên 2) | (Mã) | Backend API + web admin/bếp |
| (Họ tên 3) | (Mã) | Kiểm thử, sơ đồ, báo cáo |

---

# Chương 1. Giới thiệu và phân tích yêu cầu

## 1.1. Bài toán

Ở nhà hàng cao cấp, quy trình phục vụ có nhiều bước và đòi hỏi chính xác: khách đặt bàn trước, có khi phải cọc; món lên theo từng course (khai vị → món chính → tráng miệng); bếp chia trạm (nóng, lạnh, bar, bánh); khách có dị ứng phải được cảnh báo; hoá đơn có phí phục vụ, VAT, tip, và đôi khi chia cho nhiều người. Phía sau là kho nguyên vật liệu (NVL) đắt tiền như Wagyu, tôm hùm, truffle, nên cần trừ kho chính xác theo định mức và kiểm kê định kỳ.

Nhóm xây dựng **Bếp Ấm**, gom các chức năng thường nằm rải rác ở nhiều phần mềm (OpenTable cho đặt bàn, Toast cho POS và màn bếp, MISA/ANTOS cho kho) vào một hệ thống thống nhất. Bảng so sánh chi tiết ở `docs/BENCHMARK.md`.

## 1.2. Tác nhân

| Tác nhân | Mô tả |
|---|---|
| Khách | Dùng app Android hoặc trang web `/dat-ban`: đặt bàn, gọi món, theo dõi đơn, đánh giá |
| Phục vụ / lễ tân | Sơ đồ bàn, nhận bàn, gọi món hộ (POS), lên món, thu tiền |
| Bếp | Màn bếp theo trạm, báo món xong, kiểm kê, ghi huỷ NVL |
| Quản lý | Thực đơn, kho, nhà cung cấp, khách hàng, thống kê |
| Admin | Nhân viên, thẻ QR, cài đặt hệ thống |

## 1.3. Yêu cầu chức năng

Đối chiếu với đề 4, Bếp Ấm có đủ các yêu cầu bắt buộc: **List/CRUD/Search, thống kê**, server PostgreSQL, và **web cho nhà bếp hiển thị món khách đặt, xử lý rồi trả kết quả về client**. Các chức năng mở rộng xem trong sơ đồ use case ở mục 2.2.

## 1.4. Yêu cầu phi chức năng

- **Thời gian thực:** đơn mới hiện ở màn bếp dưới 1 giây (Socket.IO).
- **Toàn vẹn dữ liệu:** mọi thao tác nhiều bước (tạo đơn, thanh toán, ghi sổ kho) chạy trong transaction; đặt bàn khoá theo ngày để hai người không lấy cùng một bàn.
- **Bảo mật:** mật khẩu băm bằng bcrypt, xác thực JWT, phân quyền theo vai trò, mọi câu SQL tham số hoá.
- **Giao diện:** web thiết kế cho điện thoại trước (mobile-first), chạy tốt từ 320px tới 1280px; app Android dùng Material 3 và có dark mode.
- **Triển khai:** đóng gói Docker, chạy bằng một lệnh.

---

# Chương 2. Thiết kế hệ thống

## 2.1. Kiến trúc

![Kiến trúc tổng thể](diagrams/01-kien-truc-tong-the.png)

Hệ thống có 3 thành phần giao tiếp qua REST API (JSON) và WebSocket:
- **App Android** cho khách và nhân viên.
- **Web React** cho bếp, POS và quản trị.
- **Server Node.js**, lưu dữ liệu trong PostgreSQL.

Ảnh lưu ở Firebase Storage (từ app), Cloudinary hoặc ổ đĩa server. Email gửi qua SMTP.

## 2.2. Sơ đồ use case

![Use case](diagrams/02-use-case.png)

## 2.3. Cơ sở dữ liệu

![ERD](diagrams/03-so-do-thuc-the-erd.png)

Ba điểm thiết kế đáng chú ý:
1. **Sổ kho `stock_moves`** là nguồn sự thật duy nhất (cách làm của ANTOS và MISA). Không lưu cột "tồn" ở đâu cả: tồn = `SUM(qty)` qua view `material_stock`. Nhập kho, xuất theo món, huỷ, kiểm kê, hoàn kho đều là các dòng ghi thêm vào sổ, nhờ vậy luôn truy vết được.
2. **Giá vốn bình quân gia quyền:** mỗi lần ghi sổ phiếu nhập, `avg_cost = (tồn × giá cũ + SL nhập × giá nhập) / (tồn + SL nhập)`. Khi xuất kho, mỗi dòng sổ lưu luôn `unit_cost` tại thời điểm xuất, nên báo cáo giá vốn không đổi khi giá về sau thay đổi.
3. **Đơn hàng lưu bản chụp:** `order_items` lưu tên, đơn giá và tuỳ chọn (dạng JSONB) tại lúc gọi món, nên đổi giá món sau này không làm sai hoá đơn cũ.

## 2.4. Sơ đồ tuần tự

![Gọi món → bếp → kho → thanh toán](diagrams/04-tuan-tu-khach-goi-mon-bep-tru-kho-thanh-toan.png)

![Đặt bàn](diagrams/05-tuan-tu-dat-ban-online.png)

![Chấm công](diagrams/06-tuan-tu-cham-cong-bang-khuon-mat-qr-de-11.png)

## 2.5. Sơ đồ trạng thái

![Trạng thái đơn](diagrams/07-trang-thai-don-hang.png)

![Trạng thái món](diagrams/08-trang-thai-mon-trong-don-course.png)

![Trạng thái đặt bàn](diagrams/09-trang-thai-dat-ban.png)

## 2.6. Sơ đồ hoạt động

![Kiểm kê](diagrams/10-hoat-dong-kiem-ke-kho.png)

![Gợi ý đặt hàng](diagrams/11-hoat-dong-goi-y-dat-hang-nvl.png)

---

# Chương 3. Các bước xây dựng (step-by-step)

## Bước 1. Chuẩn bị môi trường

| Công cụ | Phiên bản | Dùng cho |
|---|---|---|
| JDK | 17 | Build Android |
| Android Studio / Android SDK | compileSdk mới nhất, build-tools 36 | App |
| Node.js | 22 LTS | Server, web |
| Docker + Docker Compose | 24+ | PostgreSQL, đóng gói |
| VS Code | — | Viết server, web |

```bash
mkdir bep-am && cd bep-am && git init
mkdir server web android docs
```

## Bước 2. Dựng CSDL PostgreSQL

1. Tạo `docker-compose.yml` với service `db` dùng image `postgres:16-alpine`, mở cổng 5433, lưu dữ liệu vào volume `dbdata`.
2. Chạy `docker compose up -d db`.
3. Viết `server/src/schema.sql`, gồm:
   - Extension `unaccent` và hàm `unaccent_vi()` để tìm kiếm tiếng Việt không dấu ("pho bo" khớp "Phở bò").
   - Các bảng như sơ đồ ERD; ràng buộc `CHECK` cho trạng thái và miền giá trị; `UNIQUE` cho mã chứng từ.
   - View `material_stock` tính tồn kho.
4. `server/src/migrate.js` đọc file schema rồi chạy. Mọi câu lệnh đều dạng `IF NOT EXISTS` nên chạy lại bao nhiêu lần cũng an toàn.

## Bước 3. Khởi tạo server Express

```bash
cd server && npm init -y
npm i express pg socket.io jsonwebtoken bcryptjs multer nodemailer pdfkit qrcode cors morgan dotenv
```

Cấu trúc thư mục:

```
server/src/
├── index.js          tạo app, gắn route, error handler, Socket.IO
├── db.js             pool pg, hàm tx() bọc transaction, nextCode() sinh mã chứng từ
├── auth.js           JWT sign/verify, requireAuth(...roles), HttpError
├── routes/           auth, menu, orders, reservations, service, inventory, admin, attendance, photos
└── services/         stock, invoice, mail, storage, realtime, settings
```

**Phân quyền:** middleware `requireAuth("admin","manager")` giải mã JWT, kiểm tra tài khoản còn hoạt động và vai trò đúng, nếu không thì trả 401/403. Mọi lỗi nghiệp vụ đều ném `HttpError(status, "thông báo tiếng Việt")`; error handler chuyển thành JSON `{error}`.

## Bước 4. Thực đơn và tìm kiếm

- `GET /api/dishes` hỗ trợ tìm nhiều từ không dấu, lọc theo course và món signature, bỏ món chứa chất gây dị ứng (`NOT (allergens && $exclude)`), sắp xếp theo độ phổ biến, giá, đánh giá.
- Mỗi món trả thêm **`can_make`**, tức số suất còn nấu được theo tồn kho:

```sql
SELECT r.dish_id, FLOOR(MIN(GREATEST(ms.stock,0) / r.qty))::int AS can_make
FROM recipes r JOIN material_stock ms ON ms.id = r.material_id
GROUP BY r.dish_id
```

  Khi `can_make = 0`, món tự hiện "Hết món", giống tính năng "86" của Toast.
- **Gợi ý "hay được gọi kèm"** dùng luật kết hợp (market basket analysis):
  - confidence(A→B) = số đơn có cả A và B / số đơn có A.
  - Truy vấn chạy thẳng trên bảng `order_items`.

## Bước 5. Đặt món, tuỳ chọn, course và hoá đơn

Hàm `addItems()` (trong `routes/orders.js`) xử lý một lần gọi món theo thứ tự:
1. Kiểm tra món còn bán và đủ nguyên liệu (`can_make`).
2. Kiểm tra tuỳ chọn: mỗi nhóm bắt buộc (ví dụ "Độ chín") phải chọn đúng 1; đơn giá = giá món + giá các tuỳ chọn.
3. Nếu đơn **phục vụ theo course**, chỉ course đầu tiên và đồ uống vào bếp ngay; các course sau có trạng thái `held`. Phục vụ bấm **Lên món** (`POST /orders/:id/fire`) thì món chuyển `held → pending`.

Tiền của đơn tính trong `computeBill()`:

```js
export function computeBill(subtotal, discount, billing) {
  const base = Math.max(0, subtotal - discount);
  const service = Math.round((base * billing.service_charge_pct) / 100);
  const vat = Math.round(((base + service) * billing.vat_pct) / 100);
  return { base, service, vat, total: base + service + vat };
}
```

**Cảnh báo dị ứng:** khi tải đơn, server so mảng `allergens` của từng món với chuỗi dị ứng trong hồ sơ khách, rồi trả về `allergy_alerts` để bếp và phục vụ thấy banner đỏ.

## Bước 6. Bếp và trừ kho tự động

Khi bếp báo món **xong**, `issueForOrderItem()` ghi các dòng xuất kho theo định mức:

```js
for (const r of recipe) {
  const need = Number(r.qty) * item.qty;
  await client.query(
    `INSERT INTO stock_moves(material_id, kind, qty, unit_cost, ref_type, ref_id, note, created_by)
     VALUES ($1,'issue_order',$2,$3,'order_item',$4,$5,$6)`,
    [r.material_id, -need, r.avg_cost, item.id, `Xuất cho ${item.qty} × ${item.name}`, userId]);
}
```

Nếu món đã xong mà bị huỷ, `reverseOrderItem()` ghi dòng `reverse` ngược dấu để hoàn kho. Màn bếp lọc được theo trạm (`?station=bar`) nên quầy bar chỉ thấy đồ uống.

## Bước 7. Realtime bằng Socket.IO

- Khi kết nối, client gửi token. Nhân viên được cho vào phòng `kitchen`; khách vào phòng `order:<id>` bằng sự kiện `watch-order`.
- Mỗi khi đơn thay đổi, server gọi `emitOrder()` để gửi cho bếp, cho người đang xem đơn đó và cho chủ đơn.
- Các sự kiện khác: `service:request` (khách gọi phục vụ), `reservation:new`, `stock:negative`.

## Bước 8. Đặt bàn kiểu OpenTable

- `GET /reservations/availability` duyệt các khung 30 phút từ giờ mở cửa tới lượt nhận khách cuối. Với mỗi khung, server tìm **bàn nhỏ nhất đủ chỗ** (không thừa quá 4 ghế), ưu tiên khu khách chọn, và không trùng thời gian với đặt bàn khác. Điều kiện trùng là hai khoảng `[bắt đầu, bắt đầu + thời lượng)` giao nhau.
- Khi tạo đặt bàn, server lấy `pg_advisory_xact_lock(hashtext('rsv:'+ngày))` để hai yêu cầu cùng lúc không lấy cùng một bàn.
- Nhóm từ 6 khách phải **cọc** (cấu hình trong Cài đặt). Hết bàn thì khách có thể vào **danh sách chờ**.
- Email xác nhận đính kèm file **`.ics`** để khách thêm vào Google/Apple Calendar.
- Khi khách đến, lễ tân bấm **Nhận bàn**. Đơn tạo tại bàn đó tự gắn với đặt bàn, và lần thanh toán đầu tự trừ tiền cọc.

## Bước 9. Thanh toán và chia hoá đơn

- `POST /orders/:id/split-preview` tính trước cách chia: chia đều N người (phần lẻ dồn cho người cuối) hoặc chia theo món (phí và VAT phân bổ theo tỉ lệ).
- `POST /orders/:id/pay` nhận nhiều khoản `{amount, method, tip}`, không cho trả vượt số còn lại. Trả đủ thì đơn đóng, khách được cộng điểm (10.000đ = 1 điểm), và server gửi email **hoá đơn PDF** tạo bằng PDFKit với font DejaVu để hiện đủ dấu tiếng Việt.

## Bước 10. Kho NVL (tham khảo ANTOS)

1. **Phiếu nhập:** tạo nháp nhiều dòng → **ghi sổ**: cộng tồn, cập nhật giá vốn bình quân, tính hạn thanh toán theo điều khoản của NCC. Đánh dấu "đã trả" để theo dõi công nợ.
2. **Kiểm kê:** tạo phiếu thì hệ thống chụp lại tồn sổ của mọi NVL; nhân viên đếm thực tế (nhập được trên điện thoại); ghi sổ thì mỗi dòng lệch thành một bút toán `stocktake`.
3. **Gợi ý đặt hàng:**
   - Tiêu hao TB/ngày tính trên 14 ngày gần nhất.
   - Số ngày còn đủ = tồn / tiêu hao TB.
   - Lượng gợi ý = tiêu hao TB × 7 + tồn tối thiểu − tồn hiện tại.
   - Một nút bấm gom các dòng gợi ý thành phiếu nháp theo từng NCC, rồi gửi email đơn hàng dạng CSV.

## Bước 11. Web bếp, POS và quản trị (React)

```bash
npm create vite@latest web -- --template react
cd web && npm i react-router-dom recharts socket.io-client
```

- `src/api.js` bọc `fetch`, tự gắn token, ném lỗi kèm thông báo tiếng Việt.
- `src/socket.js` kết nối Socket.IO và phát âm báo bằng WebAudio.
- Menu hiện theo vai trò; trang thống kê tải riêng khi mở (lazy-load).
- Bố cục mobile-first: bảng chuyển thành thẻ khi màn hẹp, modal thành bottom sheet, nút cao tối thiểu 44px, ô nhập cỡ chữ 16px để iOS không tự phóng to.

![Sơ đồ bàn](screenshots/web-floor-1280.png)

![POS gọi món](screenshots/web-pos-1280.png)

![Tuỳ chọn món](screenshots/web-pos-options-1280.png)

![Màn bếp](screenshots/web-kds-1280.png)

![Thanh toán chia hoá đơn](screenshots/web-payment-375.png)

![Sổ đặt bàn](screenshots/web-reservations-1280.png)

![Đặt bàn online](screenshots/web-booking-375.png)

![Thống kê](screenshots/web-stats-1280.png)

## Bước 12. App Android (Kotlin + Jetpack Compose)

1. **Tạo project:** Empty Activity (Compose), package `vn.bepam.app`. Thêm thư viện: Retrofit + OkHttp + kotlinx.serialization, Coil, Navigation Compose, DataStore, CameraX, ML Kit (`face-detection`, `barcode-scanning` bản bundled), `socket.io-client`, Firebase Storage + Firestore.
2. **Tầng dữ liệu** (`data/`):
   - `Api.kt` khai báo interface Retrofit cho các endpoint.
   - `Session.kt` lưu token và địa chỉ server bằng DataStore.
   - `Cart.kt` là giỏ hàng.
   - `Realtime.kt` kết nối Socket.IO để theo dõi đơn.
   - `Images.kt` đưa ảnh lên Firebase nếu đã cấu hình, không thì lên server.
3. **Firebase không cần plugin google-services:** khởi tạo bằng `FirebaseOptions` đọc từ `local.properties`. Khi không có khoá, app tự chuyển sang upload ảnh lên server, nên vẫn chạy được ngay.
4. **Đề 11: khuôn mặt + QR** (`camera/Camera.kt`). Ở bước 1, `LivenessAnalyzer` dùng ML Kit Face Detection, kiểm tra đúng 1 khuôn mặt, chiếm ít nhất 35% bề ngang khung hình, và **chớp mắt** (xác suất mắt mở > 0.7 → < 0.3 → > 0.7) để chống dùng ảnh in:

```kotlin
if (eye > 0.7f && !s.sawOpen) s = s.copy(sawOpen = true)
if (eye < 0.3f && s.sawOpen) s = s.copy(sawClosed = true)
if (eye > 0.7f && s.sawOpen && s.sawClosed) {
    val ratio = f.boundingBox.width().toFloat() / width
    s = s.copy(live = true, score = (0.6f + 0.2f * eye + 0.4f * ratio).coerceAtMost(0.99f))
}
```

   Bước 2 dùng ML Kit Barcode Scanning đọc QR thẻ nhân viên, rồi gửi ảnh, mã và điểm tin cậy lên `/auth/qr-login` (đăng nhập không cần mật khẩu) hoặc `/attendance/scan` (máy chấm công, tự đảo vào/ra ca).
5. **Đề 10: album ảnh:** chụp hoặc chọn ảnh, tải lên cloud, xem dạng lưới, chọn nhiều ảnh để gửi email đính kèm qua server, hoặc chia sẻ sang app email của máy bằng `Intent.ACTION_SEND`.
6. **Khách:**
   - Đặt bàn: chọn ngày, số khách, khu, khung giờ; thêm vào lịch bằng `CalendarContract`.
   - Thực đơn có mục Signature, chip chất gây dị ứng, công tắc "ẩn món tôi dị ứng"; bottom sheet tuỳ chọn món.
   - Quét QR bàn để gọi món; theo dõi đơn realtime theo course; gọi phục vụ hoặc xin hoá đơn; đánh giá NPS sau bữa.
7. **Nhân viên:** sơ đồ bàn, đặt bàn hôm nay (nhận bàn, không đến), lên món, kiểm kê nhập số đếm, NVL sắp hết, lịch sử chấm công.

![App — thực đơn](screenshots/android-menu.png)

![App — đặt bàn](screenshots/android-booking.png)

![App — chấm công khuôn mặt](screenshots/android-face.png)

## Bước 13. Email, ảnh trên cloud, PDF

- `services/mail.js` dùng Nodemailer. Khi có `SMTP_*` thì gửi thật qua Gmail App Password; khi chưa có thì ghi file `.eml` vào `data/outbox` để kiểm tra. Mọi lần gửi đều ghi vào bảng `mail_log`.
- `services/storage.js` dùng Multer nhận ảnh vào bộ nhớ, rồi upload lên **Cloudinary** (ký SHA-1) nếu có cấu hình, không thì lưu vào `data/uploads`.
- `services/invoice.js` tạo hoá đơn PDF khổ A5 bằng PDFKit.

## Bước 14. Dữ liệu mẫu

`npm run seed` sinh dữ liệu cho một nhà hàng cao cấp:
- 21 món có ảnh (ảnh CC/Public Domain từ Wikimedia Commons, ghi nguồn ở `docs/CREDITS.md`).
- 23 NVL; 12 bàn chia 3 khu; nhân viên đủ các vai trò; khách VIP có khai dị ứng.
- Khoảng 320 đơn trong 30 ngày, kèm đặt bàn, đánh giá và chấm công.

Phiếu nhập được tính theo đúng tiêu hao thực tế của từng kỳ 5 ngày, nên báo cáo kho hợp lý; kỳ cuối cố ý nhập thiếu Wagyu, tôm hùm, truffle để có cảnh báo tồn thấp.

## Bước 15. Kiểm thử

- Kiểm thử tích hợp bằng `node:test` (có sẵn trong Node 22, không cần cài thư viện): `npm test` seed lại CSDL rồi chạy **60 ca** gọi API thật qua HTTP.
- Bộ **80 test case** (60 tự động + 20 thủ công cho giao diện, Android, bảo mật, hiệu năng) ở `docs/TEST-CASES.xlsx`; kết quả lần chạy gần nhất ở `docs/test-report.txt`.
- Web được kiểm tràn ngang bằng Playwright ở 4 cỡ màn 320/375/768/1280px.

| Nhóm | Số ca tự động | Kết quả |
|---|---|---|
| Xác thực, phân quyền | 8 | Đạt |
| Thực đơn | 7 | Đạt |
| Gọi món, course, bếp, kho | 12 | Đạt |
| Thanh toán, chia hoá đơn | 6 | Đạt |
| Đặt bàn | 10 | Đạt |
| Phục vụ tại bàn, NPS, cài đặt | 6 | Đạt |
| Kho NVL | 6 | Đạt |
| Chấm công, ảnh, thống kê | 5 | Đạt |

## Bước 16. Đóng gói và triển khai

`Dockerfile` build theo nhiều giai đoạn:
1. `node:22-alpine` build web React.
2. Image chạy: cài font DejaVu, chỉ cài thư viện production của server, chép `web/dist` vào để server phục vụ luôn web.

```bash
docker compose up -d --build              # db + app ở cổng 4000
docker compose exec app node src/seed.js  # dữ liệu mẫu
```

Triển khai lên VPS: đặt Caddy hoặc Nginx phía trước để có HTTPS, trỏ tên miền về cổng 4000, sau đó đổi địa chỉ server trong màn Cài đặt của app Android.

![Triển khai](diagrams/12-trien-khai.png)

## Bước 17. Tính năng hiện đại (phiên bản 3)

Hợp đồng API chung của bản này nằm ở `docs/CONTRACT-V3.md`. Nhóm chia việc thành 3 nhánh chạy song song (server, Android, web) và cùng bám theo hợp đồng đó.

### 17.1. Nhận diện khuôn mặt thật bằng embedding (đề 11 nâng cao)

Phiên bản trước mới kiểm tra được "có người thật" bằng cách bắt chớp mắt; danh tính lấy từ QR. Bản này thêm bước **nhận diện đúng người**:

1. **Trên máy (Android):** ML Kit trả khung khuôn mặt → cắt mặt, nới rộng 10% → đổi kích thước về 112×112 → chuẩn hoá `(x − 127.5) / 128` → chạy model **MobileFaceNet** (TensorFlow Lite) ra **vector 192 chiều**, rồi chuẩn hoá L2.
2. **Đăng ký khuôn mặt:** gom 3–5 khung hình đã qua bước kiểm tra người thật, lấy trung bình các vector, gửi `POST /api/face/enroll`.
3. **So khớp trên server** (`services/face.js`) bằng độ tương đồng cosine, ngưỡng mặc định **0,75** (đổi được qua biến môi trường `FACE_MATCH_THRESHOLD`):
   - **Mặt + QR (1:1):** so với khuôn mặt đã đăng ký của chủ thẻ. Không khớp thì trả **403**, nên cầm thẻ của người khác cũng không chấm công hộ được.
   - **Chỉ khuôn mặt (1:N):** so với mọi nhân viên đã đăng ký và lấy người giống nhất; không ai đạt ngưỡng thì trả **404**.
   - Bảng chấm công ghi lại phương thức (`qr+face`, `face-only`, `qr+liveness`) và điểm khớp.
4. **Bảo mật:** server chỉ lưu vector số, ảnh mặt chỉ dùng làm bằng chứng chấm công. Không thể dựng lại khuôn mặt từ vector. Endpoint nhận diện công khai bị giới hạn 30 lần/phút cho mỗi IP.

```js
export function cosine(a, b) {
  if (!a || !b || a.length !== b.length) return -1;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na > 0 && nb > 0 ? dot / Math.sqrt(na * nb) : -1;
}
```

![Chấm công bằng nhận diện khuôn mặt](diagrams/06-tuan-tu-cham-cong-bang-nhan-dien-khuon-mat-qr-de-11.png)

**Máy chấm công trên web** (`/may-cham-cong`, cho máy tính bảng đặt ở quầy):
- Dùng **MediaPipe Face Landmarker** ngay trong trình duyệt để kiểm tra người thật, dựa trên blendshape chớp mắt `eyeBlinkLeft/Right`.
- Đọc QR thẻ bằng `BarcodeDetector`, trình duyệt không hỗ trợ thì dùng thư viện `jsQR`.
- Gửi ảnh và mã QR lên server, ghi nhận theo phương thức `qr+liveness`.

![Máy chấm công web](screenshots/web-kiosk-768.png)

### 17.2. Thanh toán VietQR (chuẩn EMVCo của NAPAS)

`services/vietqr.js` tự dựng chuỗi QR mà mọi app ngân hàng Việt Nam quét được, không cần dịch vụ bên ngoài. Chuỗi gồm các trường:
- Tag 38: GUID `A000000727`, mã BIN ngân hàng, số tài khoản, mã dịch vụ `QRIBFTTA`.
- Tag 53 = `704` (VND), tag 54 = số tiền, tag 58 = `VN`, tag 62.08 = nội dung chuyển khoản (mã đơn hoặc mã đặt bàn).
- Tag 63: mã kiểm **CRC16-CCITT** (đa thức 0x1021, giá trị đầu 0xFFFF). Unit test đối chiếu với giá trị chuẩn `CRC("123456789") = 29B1`.

Mã QR dùng ở 3 chỗ:
- Thanh toán đơn: số tiền là phần còn phải trả.
- Tiền cọc đặt bàn.
- Trang đặt bàn công khai: khách vãng lai xem được QR cọc, nhưng phải nhập đúng số điện thoại đã đặt (chống dò mã).

![VietQR](screenshots/web-vietqr-375.png)

### 17.3. Trợ lý AI

`POST /api/ai/chat`, có 2 chế độ:
- **Khách:** đưa thực đơn còn bán và dị ứng của khách vào ngữ cảnh.
- **Quản lý:** đưa số liệu doanh thu, kho, đặt bàn, NPS vào ngữ cảnh.

Cách trả lời:
- Có `ANTHROPIC_API_KEY` thì gọi **Claude API**, system prompt chứa dữ liệu thật; không bao giờ gửi email hay số điện thoại khách đi.
- Không có key, hoặc API lỗi / quá 20 giây, thì chạy **luật dự phòng tiếng Việt**: hiểu ngân sách ("dưới 2 triệu", "500k"), số người, chất muốn tránh ("không hải sản"), course, món signature, rượu hợp món.
- Với câu hỏi "bữa cho N người trong X đồng", luật dự phòng thử mọi tổ hợp khai vị × súp × món chính × tráng miệng, rồi chọn bữa đủ course và đúng ngân sách đã tính cả phí phục vụ và VAT.

![Trợ lý AI](diagrams/06b-tuan-tu-tro-ly-ai.png)

![Trợ lý AI cho quản lý](screenshots/web-ai-1280.png)

### 17.4. Các tính năng hiện đại khác
- **Sinh trắc học** (`androidx.biometric`): mở lại phiên đã lưu bằng vân tay hoặc face unlock của máy.
- **Tìm món bằng giọng nói** (`RecognizerIntent`, tiếng Việt).
- **Thông báo trên máy** khi món hoặc đơn đã xong, khi đặt bàn được xác nhận (nhận qua Socket.IO, hiện bằng NotificationCompat).
- **PWA:** web cài được lên máy tính bảng; có manifest, service worker giữ sẵn khung trang, và lối tắt mở nhanh Màn bếp / Máy chấm công / Sơ đồ bàn.
- **Android 17:** khai báo và xin quyền runtime `ACCESS_LOCAL_NETWORK`. Thiếu quyền này thì app không gọi được server chạy trong mạng LAN; lỗi này phát hiện khi chạy thử thật trên emulator.

![App: chấm công khuôn mặt](screenshots/android-face.png)

![App: trợ lý AI](screenshots/android-ai.png)

---

# Chương 4. Kết quả và đánh giá

## 4.1. Kết quả đạt được

- Đủ yêu cầu đề 4: CRUD, tìm kiếm, thống kê; web bếp nhận đơn realtime và trả trạng thái về app.
- Có công nghệ của đề 10 (Firebase, Cloudinary, email kèm ảnh) và đề 11: nhận diện đúng người bằng embedding khuôn mặt MobileFaceNet (1:1 với thẻ QR và 1:N chỉ bằng khuôn mặt), chống ảnh giả bằng chớp mắt, kèm máy chấm công trên web dùng MediaPipe.
- Có VietQR chuẩn NAPAS, trợ lý AI (Claude API hoặc luật dự phòng), mở khoá bằng sinh trắc học, tìm món bằng giọng nói, thông báo, PWA.
- Mở rộng theo hướng nhà hàng cao cấp: đặt bàn, course, chia hoá đơn, CRM dị ứng/VIP, NPS, kho kiểu ERP có giá vốn và dự báo đặt hàng.
- Có AI/ML: ML Kit, luật kết hợp gợi ý món, dự báo tiêu hao. Có DevOps: Docker, test tự động. Dùng nhiều thư viện ngoài phạm vi môn học.

## 4.2. Hạn chế

- Nhận diện khuôn mặt dùng MobileFaceNet nhỏ gọn chạy trên điện thoại. Chống ảnh giả mới dừng ở bắt chớp mắt, chưa chống được video phát lại hay mặt nạ 3D (muốn vậy cần camera có cảm biến độ sâu, hoặc model chống giả mạo riêng).
- Thanh toán chỉ ghi nhận phương thức, chưa nối cổng VNPay hay MoMo; chưa xuất hoá đơn điện tử theo quy định của cơ quan thuế.

## 4.3. Hướng phát triển

- Model chống giả mạo khuôn mặt (anti-spoofing) chạy trên máy; tự hiệu chỉnh ngưỡng cosine theo dữ liệu thật của nhà hàng.
- Thanh toán QR VietQR, VNPay.
- Nhiều chi nhánh; dự báo nhu cầu theo mùa bằng mô hình chuỗi thời gian.

## Tài liệu tham khảo

1. Android Developers: Jetpack Compose, CameraX. https://developer.android.com
2. Google ML Kit: Face Detection, Barcode Scanning. https://developers.google.com/ml-kit
3. Express.js, Socket.IO, node-postgres, PDFKit, Nodemailer: tài liệu chính thức.
4. PostgreSQL 16 Documentation: advisory locks, window functions.
5. Tài liệu tính năng OpenTable, Resy, Toast POS, TouchBistro, Odoo Inventory (tham khảo chức năng).
6. Hệ thống ERP ANTOS (nơi thực tập): module kho, phiếu nhập, kiểm kê, giá vốn.
