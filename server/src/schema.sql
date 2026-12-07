-- Bếp Ấm — schema PostgreSQL. Chạy lại an toàn (IF NOT EXISTS).

-- Tìm kiếm tiếng Việt không dấu: "pho bo" khớp "Phở bò"
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE OR REPLACE FUNCTION unaccent_vi(t text) RETURNS text
  LANGUAGE sql STABLE AS $$ SELECT lower(unaccent(replace(replace(t, 'đ', 'd'), 'Đ', 'D'))) $$;

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  role          TEXT NOT NULL CHECK (role IN ('admin','manager','kitchen','staff','customer')),
  full_name     TEXT NOT NULL,
  email         TEXT UNIQUE,
  phone         TEXT,
  password_hash TEXT,
  qr_token      TEXT UNIQUE,              -- mã trên thẻ nhân viên (đề 11)
  face_photo_url TEXT,                    -- ảnh mặt đăng ký
  points        INT NOT NULL DEFAULT 0,   -- điểm tích luỹ của khách
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS categories (
  id   SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  sort INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS dishes (
  id           SERIAL PRIMARY KEY,
  category_id  INT REFERENCES categories(id) ON DELETE SET NULL,
  name         TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  price        INT NOT NULL CHECK (price >= 0),
  image_url    TEXT,
  available    BOOLEAN NOT NULL DEFAULT TRUE,
  prep_minutes INT NOT NULL DEFAULT 10,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS dish_reviews (
  id         SERIAL PRIMARY KEY,
  dish_id    INT NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
  user_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating     INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment    TEXT NOT NULL DEFAULT '',
  image_url  TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS dining_tables (
  id       SERIAL PRIMARY KEY,
  code     TEXT NOT NULL UNIQUE,
  seats    INT NOT NULL DEFAULT 4,
  qr_token TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS promotions (
  id        SERIAL PRIMARY KEY,
  code      TEXT NOT NULL UNIQUE,
  percent   INT NOT NULL CHECK (percent BETWEEN 1 AND 100),
  active    BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS orders (
  id             SERIAL PRIMARY KEY,
  code           TEXT NOT NULL UNIQUE,
  table_id       INT REFERENCES dining_tables(id) ON DELETE SET NULL,
  customer_id    INT REFERENCES users(id) ON DELETE SET NULL,
  status         TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','cooking','ready','served','paid','cancelled')),
  note           TEXT NOT NULL DEFAULT '',
  subtotal       INT NOT NULL DEFAULT 0,
  discount       INT NOT NULL DEFAULT 0,
  total          INT NOT NULL DEFAULT 0,
  promo_code     TEXT,
  points_used    INT NOT NULL DEFAULT 0,
  points_earned  INT NOT NULL DEFAULT 0,
  payment_method TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS order_items (
  id         SERIAL PRIMARY KEY,
  order_id   INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  dish_id    INT REFERENCES dishes(id) ON DELETE SET NULL,
  name       TEXT NOT NULL,
  unit_price INT NOT NULL,
  qty        INT NOT NULL CHECK (qty > 0),
  note       TEXT NOT NULL DEFAULT '',
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','cooking','done','cancelled'))
);

-- ===== Kho nguyên vật liệu (tham khảo ANTOS: sổ kho, phiếu nhập, kiểm kê, định mức) =====

CREATE TABLE IF NOT EXISTS suppliers (
  id                SERIAL PRIMARY KEY,
  name              TEXT NOT NULL,
  phone             TEXT,
  email             TEXT,
  address           TEXT,
  payment_term_days INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS materials (
  id          SERIAL PRIMARY KEY,
  code        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  unit        TEXT NOT NULL,                  -- kg, lít, quả, gói...
  min_stock   NUMERIC(12,3) NOT NULL DEFAULT 0,
  avg_cost    NUMERIC(14,2) NOT NULL DEFAULT 0, -- giá vốn bình quân gia quyền
  supplier_id INT REFERENCES suppliers(id) ON DELETE SET NULL,
  active      BOOLEAN NOT NULL DEFAULT TRUE
);

-- Định mức: 1 suất món dùng bao nhiêu NVL
CREATE TABLE IF NOT EXISTS recipes (
  dish_id     INT NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
  material_id INT NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  qty         NUMERIC(12,3) NOT NULL CHECK (qty > 0),
  PRIMARY KEY (dish_id, material_id)
);

-- Sổ kho: mọi biến động tồn đều là 1 dòng. Tồn = SUM(qty).
CREATE TABLE IF NOT EXISTS stock_moves (
  id          SERIAL PRIMARY KEY,
  material_id INT NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('receipt','issue_order','adjust','stocktake','waste','reverse')),
  qty         NUMERIC(12,3) NOT NULL,          -- + nhập, - xuất
  unit_cost   NUMERIC(14,2) NOT NULL DEFAULT 0,
  ref_type    TEXT,                            -- receipt / order_item / stocktake
  ref_id      INT,
  note        TEXT NOT NULL DEFAULT '',
  created_by  INT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stock_moves_material_idx ON stock_moves(material_id, created_at);

CREATE TABLE IF NOT EXISTS receipts (
  id          SERIAL PRIMARY KEY,
  code        TEXT NOT NULL UNIQUE,
  supplier_id INT REFERENCES suppliers(id) ON DELETE SET NULL,
  status      TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','posted','cancelled')),
  note        TEXT NOT NULL DEFAULT '',
  total       NUMERIC(14,2) NOT NULL DEFAULT 0,
  paid        BOOLEAN NOT NULL DEFAULT FALSE,
  due_date    DATE,
  created_by  INT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  posted_at   TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS receipt_lines (
  id          SERIAL PRIMARY KEY,
  receipt_id  INT NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
  material_id INT NOT NULL REFERENCES materials(id),
  qty         NUMERIC(12,3) NOT NULL CHECK (qty > 0),
  unit_cost   NUMERIC(14,2) NOT NULL CHECK (unit_cost >= 0)
);

CREATE TABLE IF NOT EXISTS stocktakes (
  id         SERIAL PRIMARY KEY,
  code       TEXT NOT NULL UNIQUE,
  status     TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','posted')),
  note       TEXT NOT NULL DEFAULT '',
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  posted_at  TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS stocktake_lines (
  id           SERIAL PRIMARY KEY,
  stocktake_id INT NOT NULL REFERENCES stocktakes(id) ON DELETE CASCADE,
  material_id  INT NOT NULL REFERENCES materials(id),
  system_qty   NUMERIC(12,3) NOT NULL,
  counted_qty  NUMERIC(12,3),
  reason       TEXT NOT NULL DEFAULT '',
  UNIQUE (stocktake_id, material_id)
);

-- ===== Chấm công (đề 11) =====
CREATE TABLE IF NOT EXISTS attendance (
  id              SERIAL PRIMARY KEY,
  user_id         INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  work_date       DATE NOT NULL DEFAULT CURRENT_DATE,
  check_in        TIMESTAMPTZ NOT NULL DEFAULT now(),
  check_out       TIMESTAMPTZ,
  check_in_photo  TEXT,
  check_out_photo TEXT,
  face_score      NUMERIC(5,3),          -- độ tin cậy phát hiện mặt (ML Kit) gửi lên
  device          TEXT
);
CREATE INDEX IF NOT EXISTS attendance_user_date_idx ON attendance(user_id, work_date);

-- ===== Thư viện ảnh (đề 10) =====
CREATE TABLE IF NOT EXISTS photos (
  id         SERIAL PRIMARY KEY,
  user_id    INT REFERENCES users(id) ON DELETE CASCADE,
  url        TEXT NOT NULL,
  caption    TEXT NOT NULL DEFAULT '',
  storage    TEXT NOT NULL DEFAULT 'server', -- server | cloudinary | firebase
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mail_log (
  id         SERIAL PRIMARY KEY,
  to_email   TEXT NOT NULL,
  subject    TEXT NOT NULL,
  kind       TEXT NOT NULL,
  ok         BOOLEAN NOT NULL,
  error      TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- View tồn kho hiện tại
CREATE OR REPLACE VIEW material_stock AS
SELECT m.*, COALESCE(SUM(s.qty), 0)::NUMERIC(12,3) AS stock
FROM materials m LEFT JOIN stock_moves s ON s.material_id = m.id
GROUP BY m.id;

-- =====================================================================
-- MỞ RỘNG NHÀ HÀNG CAO CẤP (tham khảo OpenTable/Resy, Toast/TouchBistro)
-- =====================================================================

-- Cài đặt nhà hàng (key/value)
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value JSONB NOT NULL
);
INSERT INTO settings(key, value) VALUES
  ('restaurant', '{"name":"Bếp Ấm Fine Dining","address":"18 Tràng Tiền, Hoàn Kiếm, Hà Nội","phone":"024 3999 8888","email":"datban@bepam.vn"}'),
  ('billing', '{"service_charge_pct":5,"vat_pct":8}'),
  ('reservation', '{"open":"11:00","close":"22:00","slot_minutes":30,"duration_minutes":120,"last_seating":"21:00","deposit_min_party":6,"deposit_per_guest":200000,"hold_minutes":15}')
ON CONFLICT (key) DO NOTHING;

-- Hồ sơ khách (CRM)
ALTER TABLE users ADD COLUMN IF NOT EXISTS birthday DATE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS allergies TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS preferences TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS vip BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS staff_note TEXT NOT NULL DEFAULT '';

-- Thực đơn fine-dining
ALTER TABLE dishes ADD COLUMN IF NOT EXISTS course TEXT NOT NULL DEFAULT 'main'
  CHECK (course IN ('amuse','starter','soup','main','dessert','drink'));
ALTER TABLE dishes ADD COLUMN IF NOT EXISTS station TEXT NOT NULL DEFAULT 'hot'
  CHECK (station IN ('hot','cold','bar','pastry'));
ALTER TABLE dishes ADD COLUMN IF NOT EXISTS allergens TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE dishes ADD COLUMN IF NOT EXISTS is_signature BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE dishes ADD COLUMN IF NOT EXISTS pairing_dish_id INT REFERENCES dishes(id) ON DELETE SET NULL;

-- Tuỳ chọn món (độ chín, thêm topping...) — mỗi nhóm chọn 1 hoặc nhiều
CREATE TABLE IF NOT EXISTS dish_options (
  id          SERIAL PRIMARY KEY,
  dish_id     INT NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
  group_name  TEXT NOT NULL,
  name        TEXT NOT NULL,
  price_delta INT NOT NULL DEFAULT 0,
  required    BOOLEAN NOT NULL DEFAULT FALSE,   -- nhóm bắt buộc chọn đúng 1
  sort        INT NOT NULL DEFAULT 0
);

-- Sơ đồ bàn
ALTER TABLE dining_tables ADD COLUMN IF NOT EXISTS area TEXT NOT NULL DEFAULT 'Sảnh chính';
ALTER TABLE dining_tables ADD COLUMN IF NOT EXISTS pos_x INT NOT NULL DEFAULT 0;
ALTER TABLE dining_tables ADD COLUMN IF NOT EXISTS pos_y INT NOT NULL DEFAULT 0;
ALTER TABLE dining_tables ADD COLUMN IF NOT EXISTS shape TEXT NOT NULL DEFAULT 'square';

-- Đặt bàn
CREATE TABLE IF NOT EXISTS reservations (
  id               SERIAL PRIMARY KEY,
  code             TEXT NOT NULL UNIQUE,
  customer_id      INT REFERENCES users(id) ON DELETE SET NULL,
  guest_name       TEXT NOT NULL,
  guest_phone      TEXT NOT NULL,
  guest_email      TEXT,
  party_size       INT NOT NULL CHECK (party_size BETWEEN 1 AND 30),
  reserved_at      TIMESTAMPTZ NOT NULL,
  duration_minutes INT NOT NULL DEFAULT 120,
  table_id         INT REFERENCES dining_tables(id) ON DELETE SET NULL,
  area_pref        TEXT,
  occasion         TEXT NOT NULL DEFAULT '',     -- Sinh nhật, Kỷ niệm, Công việc...
  special_requests TEXT NOT NULL DEFAULT '',
  status           TEXT NOT NULL DEFAULT 'confirmed'
                   CHECK (status IN ('pending','confirmed','seated','completed','cancelled','no_show','waitlist')),
  deposit_amount   INT NOT NULL DEFAULT 0,
  deposit_paid     BOOLEAN NOT NULL DEFAULT FALSE,
  source           TEXT NOT NULL DEFAULT 'app',  -- app | web | phone | walkin
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reservations_time_idx ON reservations(reserved_at);

-- Đơn: course, phục vụ, phí phục vụ, VAT, tip
ALTER TABLE orders ADD COLUMN IF NOT EXISTS reservation_id INT REFERENCES reservations(id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS waiter_id INT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS guests INT NOT NULL DEFAULT 1;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS coursed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS service_charge INT NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vat INT NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS tip INT NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_amount INT NOT NULL DEFAULT 0;

ALTER TABLE order_items ADD COLUMN IF NOT EXISTS course TEXT NOT NULL DEFAULT 'main';
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS station TEXT NOT NULL DEFAULT 'hot';
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS options JSONB NOT NULL DEFAULT '[]';
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS fired_at TIMESTAMPTZ;
ALTER TABLE order_items DROP CONSTRAINT IF EXISTS order_items_status_check;
ALTER TABLE order_items ADD CONSTRAINT order_items_status_check
  CHECK (status IN ('held','pending','cooking','done','cancelled'));

-- Thanh toán nhiều lần / chia hoá đơn
CREATE TABLE IF NOT EXISTS payments (
  id         SERIAL PRIMARY KEY,
  order_id   INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  amount     INT NOT NULL CHECK (amount > 0),
  tip        INT NOT NULL DEFAULT 0 CHECK (tip >= 0),
  method     TEXT NOT NULL CHECK (method IN ('cash','card','transfer','deposit','voucher')),
  note       TEXT NOT NULL DEFAULT '',
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Khách gọi phục vụ từ bàn
CREATE TABLE IF NOT EXISTS service_requests (
  id          SERIAL PRIMARY KEY,
  table_id    INT REFERENCES dining_tables(id) ON DELETE CASCADE,
  order_id    INT REFERENCES orders(id) ON DELETE SET NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('call_waiter','bill','water','other')),
  note        TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')),
  handled_by  INT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  handled_at  TIMESTAMPTZ
);

-- Đánh giá trải nghiệm sau bữa
CREATE TABLE IF NOT EXISTS feedback (
  id         SERIAL PRIMARY KEY,
  order_id   INT NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  user_id    INT REFERENCES users(id) ON DELETE SET NULL,
  food       INT NOT NULL CHECK (food BETWEEN 1 AND 5),
  service    INT NOT NULL CHECK (service BETWEEN 1 AND 5),
  ambience   INT NOT NULL CHECK (ambience BETWEEN 1 AND 5),
  nps        INT NOT NULL CHECK (nps BETWEEN 0 AND 10),
  comment    TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =====================================================================
-- v3: nhận diện khuôn mặt (embedding), VietQR, trợ lý AI
-- =====================================================================
ALTER TABLE users ADD COLUMN IF NOT EXISTS face_embedding REAL[];
ALTER TABLE users ADD COLUMN IF NOT EXISTS face_model TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS face_samples INT NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS face_enrolled_at TIMESTAMPTZ;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS match_score NUMERIC(5,3);
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS method TEXT;

INSERT INTO settings(key, value) VALUES
  ('payment', '{"bank_bin":"970436","bank_name":"Vietcombank","account_no":"0011004455667","account_name":"CONG TY BEP AM"}')
ON CONFLICT (key) DO NOTHING;
