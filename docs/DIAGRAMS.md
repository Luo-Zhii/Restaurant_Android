# Sơ đồ hệ thống Bếp Ấm Fine Dining

Các sơ đồ viết bằng Mermaid: GitHub và VS Code hiển thị trực tiếp. Bản ảnh PNG/SVG để chèn vào báo cáo nằm ở `docs/diagrams/`; muốn sinh lại thì chạy `node docs/render-diagrams.mjs`.

---

## 1. Kiến trúc tổng thể

```mermaid
flowchart LR
  subgraph Client["Thiết bị người dùng"]
    A1["📱 App Android<br/>Kotlin · Jetpack Compose<br/>CameraX · ML Kit · TFLite MobileFaceNet"]
    A2["🖥️ Web bếp / admin / POS<br/>React · Vite · Recharts"]
    A3["🌐 Trang công khai<br/>/dat-ban · /may-cham-cong (MediaPipe)"]
  end
  subgraph Server["Máy chủ (Docker)"]
    B1["API REST<br/>Node.js · Express"]
    B2["Realtime<br/>Socket.IO"]
    B3["Dịch vụ: kho · hoá đơn PDF<br/>email · ảnh · đặt bàn"]
  end
  subgraph Data["Lưu trữ"]
    C1[("PostgreSQL 16")]
    C2["Ổ đĩa uploads/<br/>hoặc Cloudinary"]
    C3["Firebase Storage<br/>+ Firestore"]
  end
  D1["SMTP (Gmail)"]
  D2["Claude API<br/>(trợ lý AI, tuỳ chọn)"]

  A1 -- "HTTPS JSON / multipart" --> B1
  A2 -- "HTTPS JSON" --> B1
  A3 --> B1
  A1 <-. "WebSocket" .-> B2
  A2 <-. "WebSocket" .-> B2
  B1 --> B3
  B3 --> C1
  B3 --> C2
  A1 -- "ảnh album (đề 10)" --> C3
  B3 -- "hoá đơn PDF, .ics, CSV" --> D1
  B3 -. "ANTHROPIC_API_KEY" .-> D2
```

## 2. Use case

```mermaid
flowchart LR
  KH(("👤 Khách"))
  PV(("🧑‍🍳 Phục vụ"))
  BEP(("👨‍🍳 Bếp"))
  QL(("💼 Quản lý"))
  AD(("🔑 Admin"))

  subgraph SYS["Hệ thống Bếp Ấm"]
    U1["Đăng ký / đăng nhập"]
    U2["Xem, tìm, lọc thực đơn<br/>(tránh chất dị ứng)"]
    U3["Đặt bàn · đổi · huỷ"]
    U4["Quét QR bàn, gọi món,<br/>chọn tuỳ chọn"]
    U5["Theo dõi đơn realtime"]
    U6["Gọi phục vụ / xin hoá đơn"]
    U7["Đánh giá món & trải nghiệm"]
    U8["Album ảnh, gửi email kèm ảnh"]
    U9["Chấm công bằng mặt + QR"]
    U10["Sơ đồ bàn, nhận bàn,<br/>gọi món hộ (POS)"]
    U11["Lên món theo course"]
    U12["Thanh toán, chia hoá đơn, tip"]
    U13["Màn bếp theo trạm"]
    U14["Kiểm kê, ghi huỷ NVL"]
    U15["Thực đơn · định mức · tuỳ chọn"]
    U16["Phiếu nhập · NCC · công nợ"]
    U17["Gợi ý đặt hàng"]
    U18["Khách hàng CRM · khuyến mãi"]
    U19["Thống kê · báo cáo email"]
    U20["Nhân viên · thẻ QR · cài đặt"]
  end

  KH --- U1 & U2 & U3 & U4 & U5 & U6 & U7 & U8
  PV --- U9 & U10 & U11 & U12 & U3
  BEP --- U9 & U13 & U14
  QL --- U15 & U16 & U17 & U18 & U19 & U14
  AD --- U20
  QL -. "kế thừa" .-> PV
  AD -. "kế thừa" .-> QL
```

## 3. Sơ đồ thực thể (ERD)

```mermaid
erDiagram
  users ||--o{ orders : "đặt (khách)"
  users ||--o{ orders : "phục vụ (waiter)"
  users ||--o{ reservations : "đặt bàn"
  users ||--o{ attendance : "chấm công"
  users ||--o{ dish_reviews : "đánh giá"
  users ||--o{ photos : "tải ảnh"
  categories ||--o{ dishes : "gồm"
  dishes ||--o{ dish_options : "có tuỳ chọn"
  dishes ||--o{ recipes : "định mức"
  dishes |o--o| dishes : "gợi ý rượu"
  materials ||--o{ recipes : "dùng trong"
  materials ||--o{ stock_moves : "sổ kho"
  suppliers ||--o{ materials : "cung cấp"
  suppliers ||--o{ receipts : "giao hàng"
  receipts ||--|{ receipt_lines : "gồm"
  materials ||--o{ receipt_lines : ""
  stocktakes ||--|{ stocktake_lines : "gồm"
  materials ||--o{ stocktake_lines : ""
  dining_tables ||--o{ orders : "tại bàn"
  dining_tables ||--o{ reservations : "giữ bàn"
  dining_tables ||--o{ service_requests : "gọi từ bàn"
  reservations |o--o{ orders : "sinh ra"
  orders ||--|{ order_items : "gồm"
  dishes ||--o{ order_items : ""
  orders ||--o{ payments : "thanh toán"
  orders ||--o| feedback : "đánh giá"
  order_items ||--o{ stock_moves : "xuất kho"

  users {
    int id PK
    text role "admin|manager|kitchen|staff|customer"
    text email UK
    text qr_token UK "thẻ NV"
    text face_photo_url
    int points
    bool vip
    date birthday
    text allergies
  }
  dishes {
    int id PK
    int category_id FK
    text name
    int price
    text course "amuse..dessert|drink"
    text station "hot|cold|bar|pastry"
    text_arr allergens
    bool is_signature
    int pairing_dish_id FK
  }
  orders {
    int id PK
    text code UK
    int table_id FK
    int customer_id FK
    int waiter_id FK
    int reservation_id FK
    text status
    bool coursed
    int subtotal
    int discount
    int service_charge
    int vat
    int total
    int paid_amount
    int tip
  }
  order_items {
    int id PK
    int order_id FK
    int dish_id FK
    int unit_price
    int qty
    jsonb options
    text course
    text status "held|pending|cooking|done|cancelled"
  }
  reservations {
    int id PK
    text code UK
    timestamptz reserved_at
    int party_size
    int table_id FK
    text status
    int deposit_amount
    bool deposit_paid
  }
  materials {
    int id PK
    text code UK
    text unit
    numeric min_stock
    numeric avg_cost
  }
  stock_moves {
    int id PK
    int material_id FK
    text kind "receipt|issue_order|adjust|stocktake|waste|reverse"
    numeric qty "+ nhập / - xuất"
    numeric unit_cost
  }
  payments {
    int id PK
    int order_id FK
    int amount
    int tip
    text method
  }
```

## 4. Tuần tự: khách gọi món → bếp → trừ kho → thanh toán

```mermaid
sequenceDiagram
  autonumber
  actor KH as Khách (App)
  participant API as API Express
  participant DB as PostgreSQL
  participant WS as Socket.IO
  actor BEP as Bếp (Web KDS)
  actor PV as Phục vụ (POS)

  KH->>API: GET /tables/by-token/{qr} (quét QR bàn)
  API-->>KH: bàn S04
  KH->>API: POST /orders {items, options, coursed}
  API->>DB: kiểm tra món, tuỳ chọn bắt buộc, đủ NVL (can_make)
  API->>DB: INSERT order + items (course sau = held)
  API->>DB: tính tạm tính, giảm, phí phục vụ, VAT
  API-->>KH: 201 đơn + allergy_alerts
  API-)WS: order:new
  WS-)BEP: hiện thẻ đơn + âm báo
  BEP->>API: PATCH /orders/items/{id} {done}
  API->>DB: stock_moves: −định mức × SL (giá vốn BQ)
  API-)WS: order:updated
  WS-)KH: tiến trình món
  PV->>API: POST /orders/{id}/fire (lên món chính)
  API->>DB: held → pending
  API-)WS: order:new → bếp
  PV->>API: POST /orders/{id}/split-preview {ways:3}
  PV->>API: POST /orders/{id}/pay {payments[], tip}
  API->>DB: payments, trừ cọc, cộng điểm, đóng đơn
  API->>API: tạo hoá đơn PDF
  API-)KH: email hoá đơn (SMTP)
```

## 5. Tuần tự: đặt bàn online

```mermaid
sequenceDiagram
  autonumber
  actor KH as Khách
  participant API as API
  participant DB as PostgreSQL
  actor PV as Lễ tân

  KH->>API: GET /reservations/availability?date&party&area
  API->>DB: bàn đủ chỗ (≤ khách+4) & không trùng giờ đặt khác
  API-->>KH: các khung 30 phút: còn/kín, tiền cọc
  KH->>API: POST /reservations {date, time, party, occasion}
  API->>DB: advisory lock theo ngày (chống 2 người lấy 1 bàn)
  alt còn bàn
    API->>DB: INSERT (confirmed, hoặc pending nếu cần cọc)
    API-->>KH: mã DB-… + email kèm file .ics
  else hết bàn và khách chọn chờ
    API->>DB: INSERT status=waitlist
  else hết bàn
    API-->>KH: 409 kín bàn
  end
  PV->>API: POST /reservations/{id}/deposit (đã nhận cọc)
  PV->>API: POST /reservations/{id}/seat (khách đến)
  Note over API,DB: đơn tạo tại bàn tự gắn reservation_id,<br/>cọc tự trừ khi thanh toán
```

## 6. Tuần tự: chấm công bằng nhận diện khuôn mặt + QR (đề 11)

```mermaid
sequenceDiagram
  autonumber
  actor NV as Nhân viên
  participant APP as App (CameraX + ML Kit + TFLite)
  participant API as API
  participant DB as PostgreSQL

  NV->>APP: mở "Máy chấm công"
  APP->>APP: ML Kit Face Detection: đúng 1 mặt, đủ lớn
  APP->>APP: chống ảnh giả: chớp mắt (eyeOpen > 0.7 → < 0.3 → > 0.7)
  APP->>APP: cắt mặt 112×112 → MobileFaceNet → embedding 192 chiều (chuẩn hoá L2)
  alt chế độ "Mặt + QR"
    APP->>APP: ML Kit Barcode đọc QR thẻ
    APP->>API: POST /attendance/scan (photo, qr_token, embedding)
    API->>DB: lấy face_embedding của chủ thẻ
    alt chưa đăng ký mặt
      API->>DB: lưu embedding (tự đăng ký)
    else cosine < 0.75
      API-->>APP: 403 "Khuôn mặt không khớp với chủ thẻ"
    end
  else chế độ "Chỉ khuôn mặt"
    APP->>API: POST /attendance/scan (photo, embedding)
    API->>DB: so 1:N với mọi nhân viên đã đăng ký
    alt không ai ≥ 0.75
      API-->>APP: 404 "Không nhận ra nhân viên"
    end
  end
  API->>DB: vào ca / ra ca (method, match_score)
  API-->>APP: tên, giờ, điểm khớp
```

## 6b. Tuần tự: trợ lý AI

```mermaid
sequenceDiagram
  autonumber
  actor U as Khách / Quản lý
  participant C as App / Web
  participant API as API /ai/chat
  participant DB as PostgreSQL
  participant CL as Claude API

  U->>C: "Gợi ý bữa tối 2 người dưới 2 triệu, không hải sản"
  C->>API: POST {messages, mode}
  API->>DB: thực đơn còn bán (guest) hoặc số liệu doanh thu, kho, đặt bàn (manager)
  alt có ANTHROPIC_API_KEY
    API->>CL: system prompt kèm dữ liệu thật (không gửi email, SĐT khách)
    CL-->>API: câu trả lời
  else không có key hoặc lỗi / timeout 20 giây
    API->>API: luật dự phòng tiếng Việt: ngân sách, số người, dị ứng, course, rượu hợp món
  end
  API-->>C: {reply, dishes[], source}
  C-->>U: câu trả lời + thẻ món "Thêm vào giỏ"
```

## 7. Trạng thái đơn hàng

```mermaid
stateDiagram-v2
  [*] --> pending: tạo đơn
  pending --> cooking: bếp nhận món
  cooking --> ready: tất cả món xong
  ready --> cooking: gọi thêm / lên course mới
  ready --> served: phục vụ mang ra
  served --> cooking: gọi thêm
  ready --> paid: thanh toán đủ
  served --> paid: thanh toán đủ
  pending --> cancelled: khách/NV huỷ
  cooking --> cancelled: huỷ hết món
  paid --> [*]
  cancelled --> [*]
```

## 8. Trạng thái món trong đơn (course)

```mermaid
stateDiagram-v2
  [*] --> held: course sau (đơn coursed)
  [*] --> pending: course đầu / đồ uống
  held --> pending: phục vụ "Lên món"
  pending --> cooking: bếp bắt đầu
  cooking --> done: xong → xuất kho theo định mức
  done --> cooking: làm lại → hoàn kho
  held --> cancelled
  pending --> cancelled
  cooking --> cancelled
  done --> cancelled: huỷ → hoàn kho
```

## 9. Trạng thái đặt bàn

```mermaid
stateDiagram-v2
  [*] --> confirmed: còn bàn, không cần cọc
  [*] --> pending: nhóm ≥ 6 khách, chờ cọc
  [*] --> waitlist: hết bàn
  pending --> confirmed: nhận cọc
  waitlist --> confirmed: đổi giờ có bàn
  confirmed --> seated: khách đến, nhận bàn
  pending --> seated
  seated --> completed: đơn thanh toán xong
  confirmed --> no_show: không đến
  pending --> cancelled
  confirmed --> cancelled
  waitlist --> cancelled
```

## 10. Hoạt động: kiểm kê kho

```mermaid
flowchart TD
  S([Bắt đầu]) --> A[Quản lý tạo phiếu kiểm kê]
  A --> B[Hệ thống chụp tồn sổ sách<br/>của mọi NVL đang dùng]
  B --> C[Nhân viên đếm thực tế<br/>nhập số trên điện thoại/web]
  C --> D{Đã nhập đủ<br/>mọi dòng?}
  D -- Chưa --> C
  D -- Rồi --> E[Xem chênh lệch + giá trị lệch]
  E --> F{Quản lý duyệt?}
  F -- Sửa --> C
  F -- Ghi sổ --> G[Mỗi dòng lệch → stock_moves 'stocktake'<br/>theo giá vốn bình quân]
  G --> H[Tồn kho = số đếm thực tế]
  H --> E2([Kết thúc])
```

## 11. Hoạt động: gợi ý đặt hàng NVL

```mermaid
flowchart TD
  A[Tiêu hao 14 ngày gần nhất<br/>từ stock_moves 'issue_order'] --> B[Tiêu hao TB/ngày]
  B --> C[Số ngày còn đủ = tồn / TB ngày]
  C --> D["Gợi ý = TB ngày × 7 + tồn tối thiểu − tồn hiện tại"]
  D --> E{Gợi ý > 0?}
  E -- Có --> F[Gom theo NCC → phiếu nhập nháp]
  F --> G[Gửi email đơn đặt hàng CSV cho NCC]
  G --> H[Nhận hàng → ghi sổ phiếu nhập<br/>→ cập nhật giá vốn bình quân]
  E -- Không --> I[Bỏ qua]
```

## 12. Triển khai

```mermaid
flowchart LR
  subgraph Host["Máy chủ Linux (VPS)"]
    subgraph DC["docker compose"]
      APP["container app<br/>node:22-alpine<br/>API + web dist :4000"]
      DB[("container db<br/>postgres:16-alpine :5432")]
      V1[["volume appdata<br/>uploads, outbox"]]
      V2[["volume dbdata"]]
    end
    RP["Reverse proxy (Caddy/Nginx)<br/>HTTPS :443"]
  end
  Phone["📱 APK Android"] -->|HTTPS| RP
  Browser["🖥️ Trình duyệt"] -->|HTTPS| RP
  RP --> APP
  APP --> DB
  APP --- V1
  DB --- V2
  APP -->|SMTP 587| Mail["Gmail SMTP"]
  APP -->|HTTPS| CDN["Cloudinary (tuỳ chọn)"]
  Phone -->|HTTPS| FB["Firebase Storage / Firestore"]
```
