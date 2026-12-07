# API Bếp Ấm

Gốc: `http://<máy chủ>:4000/api`. Gửi JSON (`Content-Type: application/json`); riêng các API có ảnh thì gửi `multipart/form-data`.
Xác thực: header `Authorization: Bearer <token>`, lấy token từ `/auth/login`, `/auth/register` hoặc `/auth/qr-login`.
Khi lỗi, server trả `{ "error": "thông báo tiếng Việt" }` kèm mã HTTP 400/401/403/404/409.

Vai trò: `admin` > `manager` (gọi là **QL**) > `kitchen`, `staff` (gọi chung là **NV**, gồm cả QL) > `customer`.

## Xác thực
| Method | Đường dẫn | Ai | Ghi chú |
|---|---|---|---|
| POST | /auth/register | ai cũng được | `{full_name, email, phone, password}` → `{token, user}` |
| POST | /auth/login | ai cũng được | `{email, password}` |
| POST | /auth/qr-login | nhân viên | multipart `qr_token, face_score, photo, checkin=1` (đề 11: mặt + QR thay mật khẩu) |
| GET/PUT | /auth/me | đã đăng nhập | xem/sửa hồ sơ |

## Thực đơn
| Method | Đường dẫn | Ai | Ghi chú |
|---|---|---|---|
| GET | /categories | ai cũng được | |
| POST/PUT/DELETE | /categories[/:id] | QL | |
| GET | /dishes?q=&category_id=&sort=popular\|price_asc\|price_desc\|rating&all=1 | ai cũng được | tìm không dấu; trả `can_make` (số suất còn đủ NVL), `sold_out`, `avg_rating`, `sold_30d` |
| GET | /dishes/:id | ai cũng được | kèm `reviews`, `recipe` |
| GET | /dishes/:id/recommend | ai cũng được | "hay được gọi kèm" (luật kết hợp) |
| POST/PUT | /dishes[/:id] | QL | multipart, field ảnh `image` |
| DELETE | /dishes/:id | QL | món đã có đơn thì chỉ ẩn |
| PUT | /dishes/:id/recipe | QL | `{lines:[{material_id, qty}]}`: định mức cho 1 suất |
| POST | /dishes/:id/reviews | đã đăng nhập | multipart `rating, comment, image`; khách chỉ đánh giá được món đã ăn |
| GET | /tables/by-token/:token | ai cũng được | QR dán trên bàn có dạng `bepam://table/<token>` |
| GET | /promotions/:code | ai cũng được | kiểm tra mã giảm giá |

## Đơn hàng
| Method | Đường dẫn | Ai | Ghi chú |
|---|---|---|---|
| POST | /orders | ai cũng được | `{table_token?, items:[{dish_id, qty, note}], note, promo_code, points_use}`; từ chối nếu không đủ NVL |
| POST | /orders/:id/items | chủ đơn / NV | gọi thêm món |
| GET | /orders/mine | đã đăng nhập | |
| GET | /orders?scope=active\|today\|all&status=&q= | NV | màn bếp / thu ngân |
| GET | /orders/:id | chủ đơn / NV | |
| PATCH | /orders/items/:itemId | NV | `{status: pending\|cooking\|done\|cancelled}`; `done` tự xuất kho theo định mức, huỷ món đã xuất thì hoàn kho |
| PATCH | /orders/:id/status | NV (khách chỉ được huỷ khi đơn còn pending) | `{status: cooking\|ready\|served\|cancelled}` |
| POST | /orders/:id/pay | NV | `{payment_method, email?}`: cộng điểm, gửi email hoá đơn PDF |
| POST | /orders/:id/email-invoice | chủ đơn / NV | `{email?}` |
| GET | /orders/:id/invoice.pdf | chủ đơn / NV | |

Điểm thưởng: cứ 10.000đ được 1 điểm; dùng lại thì 1 điểm = 1.000đ.

## Kho NVL (`/inventory`)
| Method | Đường dẫn | Ai | Ghi chú |
|---|---|---|---|
| GET | /materials?q=&low=1 | NV | trả `stock`, `avg_cost`, `low`, `stock_value` |
| POST/PUT | /materials[/:id] | QL | |
| GET | /materials/:id/ledger | NV | sổ chi tiết có luỹ kế tồn |
| POST | /materials/:id/waste | NV | `{qty, reason}`: xuất huỷ |
| GET | /reorder | NV | gợi ý đặt hàng (tiêu hao 14 ngày, giữ đủ 7 ngày) |
| POST | /reorder/draft | QL | tạo phiếu nhập nháp, gom theo NCC |
| GET/POST/PUT | /receipts[/:id] | đọc: NV; ghi: QL | phiếu nhập `{supplier_id, note, lines:[{material_id, qty, unit_cost}], post?}` |
| POST | /receipts/:id/post \| cancel \| paid \| email-supplier | QL | ghi sổ (giá vốn bình quân) / huỷ / đánh dấu đã trả / gửi đơn cho NCC kèm CSV |
| GET/POST | /stocktakes | đọc: NV; tạo: QL | tạo phiếu kiểm kê thì chụp lại tồn sổ lúc đó |
| GET | /stocktakes/:id | NV | trả `diff`, `diff_value` |
| PUT | /stocktakes/:id/counts | NV | `{lines:[{material_id, counted_qty, reason}]}` |
| POST | /stocktakes/:id/post | QL | phần chênh lệch ghi thành dòng điều chỉnh trong sổ kho |
| GET/POST/PUT/DELETE | /suppliers[/:id] | đọc: NV; ghi: QL | kèm `debt` (công nợ) |
| GET | /moves?kind= | QL | toàn bộ biến động kho |

## Quản trị (`/admin`)
| Method | Đường dẫn | Ai | Ghi chú |
|---|---|---|---|
| GET/POST/PUT | /staff[/:id] | xem: QL; sửa: admin | tạo nhân viên thì tự cấp `qr_token` |
| POST | /staff/:id/reset-qr \| reset-face | admin | |
| GET | /staff/:id/qr.png?token= | QL | ảnh QR thẻ nhân viên |
| GET/PUT | /customers[/:id] | QL | hạng thành viên, điểm, chi tiêu, món hay gọi |
| GET/POST/PUT/DELETE | /tables[/:id] | đọc: NV; ghi: QL | kèm đơn đang mở của bàn |
| GET | /tables/:id/qr.png?token= | QL | |
| GET/POST/PUT | /promotions[/:id] | QL | |
| GET | /stats?period=day\|week\|month&from=&to= | QL | doanh thu, giá vốn, lãi gộp, top món, theo giờ, theo danh mục, giá trị tồn, huỷ hàng |
| POST | /stats/email | QL | báo cáo ngày, đính kèm CSV các NVL sắp hết |
| GET | /mail-log | QL | |

## Chấm công (`/attendance`)
| Method | Đường dẫn | Ai | Ghi chú |
|---|---|---|---|
| POST | /scan | máy chấm công | multipart `qr_token, face_score, photo`: quét lần 1 vào ca, lần 2 ra ca |
| GET | /me | NV | |
| GET | /?from=&to=&user_id= | QL | `{rows, summary}` |

## Ảnh (`/photos`, đề 10)
| Method | Đường dẫn | Ai | Ghi chú |
|---|---|---|---|
| POST | / | đã đăng nhập | multipart `image, caption`, hoặc `{url, storage:'firebase'}` nếu app đã tự upload |
| POST | /upload | đã đăng nhập | chỉ upload, trả `{url, storage}` |
| GET | /?all=1 | đã đăng nhập | |
| DELETE | /:id | chủ ảnh / QL | |
| POST | /email | đã đăng nhập | `{to, message, photo_ids}`: gửi email đính kèm ảnh |

## Realtime (Socket.IO, cùng cổng)
Khi kết nối, gửi `auth: { token }`. Nhân viên được tự cho vào phòng `kitchen`.

- Bếp nhận các sự kiện: `order:new`, `order:updated`, `stock:negative`, `attendance`.
- Khách gửi `watch-order <id>` thì nhận `order:updated` mỗi khi đơn đó đổi trạng thái.

---

# Mở rộng cho nhà hàng cao cấp

## Thực đơn fine-dining
- Mỗi món có thêm các trường: `course` (amuse | starter | soup | main | dessert | drink), `station` (hot | cold | bar | pastry), `allergens[]`, `is_signature`, `pairing_dish_id`.
- `GET /dishes?course=&signature=1&exclude_allergens=hải sản,gluten`: tìm nhiều từ không dấu, và bỏ các món chứa chất gây dị ứng được liệt kê.
- `GET /dishes/:id`: trả thêm `options[]` (nhóm, tên, giá cộng thêm, có bắt buộc không) và `pairing` (rượu gợi ý).
- `PUT /dishes/:id/options` (QL): `{options:[{group_name, name, price_delta, required}]}`. Nhóm bắt buộc thì khách phải chọn đúng 1.

## Đơn theo course, chia hoá đơn
- `POST /orders`: mỗi món nhận thêm `options:[option_id]`; nhân viên gửi được thêm `table_id, guests, coursed, customer_id`.
  - Đơn `coursed`: chỉ course đầu tiên và đồ uống vào bếp ngay; các course sau ở trạng thái `held` (đang giữ).
  - Tiền: (tạm tính − giảm giá) + phí phục vụ % + VAT % (VAT tính trên cả phí phục vụ).
  - Trả kèm `allergy_alerts`: các món chứa chất mà khách đã khai dị ứng.
- `GET /orders?station=bar`: màn bếp theo trạm, chỉ trả món của trạm đó.
- `POST /orders/:id/fire` (NV) `{course?}`: lên món course tiếp theo, chuyển `held` sang `pending`.
- `POST /orders/:id/split-preview` (NV): `{ways}` chia đều, hoặc `{item_ids}` chia theo món.
- `POST /orders/:id/pay` (NV): `{payments:[{amount, method, tip}], email}`.
  - Thanh toán được nhiều lần; cọc đặt bàn tự trừ ở lần đầu.
  - Trả đủ thì đóng đơn, cộng điểm, gửi email hoá đơn PDF.

## Đặt bàn (`/reservations`)
| Method | Đường dẫn | Ai | Ghi chú |
|---|---|---|---|
| GET | /availability?date&party_size&area | ai cũng được | các khung giờ còn/kín, tiền cọc |
| POST | / | ai cũng được | `{date, time, party_size, area, occasion, special_requests, guest_*, waitlist}`; tự chọn bàn nhỏ nhất đủ chỗ; email kèm `.ics` |
| GET | /mine | khách | |
| GET | /?date&status&q | NV | sổ đặt bàn |
| GET/PATCH | /:id | chủ / NV | khách chỉ đổi được trước giờ hẹn 2 tiếng |
| POST | /:id/deposit \| seat \| no-show \| cancel | NV (khách được huỷ đặt bàn của mình) | |

## Phục vụ tại bàn, đánh giá, cài đặt
| Method | Đường dẫn | Ai | Ghi chú |
|---|---|---|---|
| GET | /settings | ai cũng được | `restaurant`, `billing`, `reservation` |
| PUT | /settings/:key | admin | % phí phục vụ và VAT trong khoảng 0–30 |
| GET | /floor | NV | trạng thái từng bàn: free / reserved / seated / bill |
| PUT | /floor/:tableId | QL | lưu vị trí, khu, hình dạng bàn |
| POST | /service-requests | ai cũng được | `{table_token, kind: call_waiter\|bill\|water\|other}`; bấm trùng thì trả lại yêu cầu cũ |
| GET/PATCH | /service-requests[/:id] | NV | |
| POST | /feedback | khách | `{order_id, food, service, ambience, nps, comment}`, chỉ sau khi đơn đã thanh toán |
| GET | /feedback | QL | NPS = % khách chấm 9–10 trừ % khách chấm 0–6 |
| GET | /admin/customers/lookup?q= | NV | tra khách quen ở POS (dị ứng, VIP), không lộ chi tiêu |

Sự kiện realtime mới: `reservation:new`, `reservation:updated`, `service:request`, `service:done`, `feedback:detractor`.

---

# v3: Nhận diện khuôn mặt, VietQR, trợ lý AI

Đặc tả chi tiết: `docs/CONTRACT-V3.md`.

## Khuôn mặt (`/face`)
- App tính embedding MobileFaceNet (192 chiều, `face_model = "mobilefacenet-192"`) ngay trên máy và gửi dạng chuỗi JSON.
- Server chuẩn hoá L2 rồi so cosine với ngưỡng `FACE_MATCH_THRESHOLD` (mặc định 0.75).

| Method | Đường dẫn | Ai | Ghi chú |
|---|---|---|---|
| POST | /face/enroll | NV (cho chính mình); admin (`user_id`) | multipart `photo, embedding, face_model, samples`. Đã có dữ liệu cũ thì gộp trung bình theo số mẫu. Trả `{enrolled, samples}` |
| DELETE | /face/enroll/:userId | admin | xoá dữ liệu khuôn mặt |
| GET | /face/status | NV | `{enrolled, face_model, samples, enrolled_at}` |
| POST | /face/identify | công khai, 30 lần/phút/IP | `{embedding, face_model}` → `{match: {user_id, full_name, role, score} \| null, best_score, threshold}` |

`POST /attendance/scan` và `POST /auth/qr-login` nhận thêm field tuỳ chọn `embedding` và `face_model`:

| Gửi lên | Kết quả | `method` |
|---|---|---|
| `qr_token` + `embedding`, nhân viên đã đăng ký | khớp thì nhận; không khớp thì **403** "Khuôn mặt không khớp với chủ thẻ" | `qr+face` |
| `qr_token` + `embedding`, nhân viên chưa đăng ký | tự đăng ký luôn (`enrolled_now: true`) | `qr+face` |
| chỉ `embedding` | nhận diện 1:N; không ai khớp thì **404** | `face-only` |
| chỉ `qr_token` | như cũ (kiểm tra người thật ở máy) | `qr+liveness` |

Phản hồi có thêm `face_match: {score, threshold, method}`. Bảng chấm công lưu `method` và `match_score`. `GET /admin/staff` trả thêm `face_enrolled`, `face_samples`, `face_enrolled_at` (không bao giờ trả vector).

## VietQR (chuẩn EMVCo của NAPAS)
| Method | Đường dẫn | Ai | Ghi chú |
|---|---|---|---|
| GET | /orders/:id/vietqr | chủ đơn / NV (đơn khách vãng lai: ai có mã đơn) | QR động với số còn phải trả; nội dung chuyển khoản là mã đơn |
| GET | /reservations/:id/vietqr | chủ đặt bàn / NV | tiền cọc; nội dung `COC <mã đặt bàn>` |
| PUT | /settings/payment | admin | `{bank_bin (6 số), bank_name, account_no, account_name}` |

- Phản hồi: `{payload, png (data URL), amount, content, bank_bin, bank_name, account_no, account_name}`.
- Payload gồm: tag 38 (GUID `A000000727`, BIN, số tài khoản, `QRIBFTTA`), 53 = `704`, 54 = số tiền, 58 = `VN`, 62.08 = nội dung, và CRC16-CCITT (0x1021, giá trị đầu 0xFFFF) ở tag 63.
- Khi đơn đã trả hoặc cọc đã nhận, API trả **409**.

## Trợ lý AI
`POST /ai/chat`: `{messages: [{role, content}], mode: "guest" | "manager"}` → `{reply, dishes: [{id, name, price, image_url}], source: "claude" | "rules"}`. Giới hạn 20 lần/phút/IP.
- `guest`: ai cũng dùng được. Khách đã đăng nhập thì món chứa chất họ đã khai dị ứng tự bị loại.
- `manager`: chỉ quản lý/admin dùng được; người khác gọi thì trả **403**.
- **Có `ANTHROPIC_API_KEY`:** gọi Claude qua `@anthropic-ai/sdk` (model `AI_MODEL`, mặc định `claude-opus-5-5`, effort `low`, có fallback phía server khi model từ chối, timeout 20 giây). System prompt kèm thực đơn hoặc số liệu thật, **không bao giờ** kèm email, số điện thoại hay tên khách. Lỗi hoặc bị từ chối thì chuyển sang luật dự phòng.
- **Không có key:** luật tiếng Việt.
  - Khách: hiểu ngân sách ("dưới 500k", "2 người dưới 1 triệu" là tổng cả bàn), số người, tránh chất dị ứng ("không hải sản"), course, signature, rượu hợp món.
  - Quản lý: doanh thu hôm nay/tuần/tháng, món bán chạy, NVL sắp hết, đặt bàn hôm nay, NPS.
