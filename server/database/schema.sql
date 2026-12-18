-- CSDL cho app gọi món bằng QR tại bàn (PostgreSQL)

DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS dining_tables;
DROP TABLE IF EXISTS foods;
DROP TABLE IF EXISTS categories;

-- Bỏ dấu tiếng Việt để tìm kiếm: vn_unaccent('Phở Bò') = 'pho bo'
CREATE OR REPLACE FUNCTION vn_unaccent(input TEXT) RETURNS TEXT AS $$
  SELECT lower(translate(input,
    'àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ',
    'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyydaaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd'));
$$ LANGUAGE SQL IMMUTABLE;

-- Danh mục món:
CREATE TABLE categories (
    id      SERIAL PRIMARY KEY,
    name    VARCHAR(100) NOT NULL UNIQUE
);

-- Món ăn và giá cả: (Giá lưu bằng số nguyên đơn vị: đồng)
CREATE TABLE foods (
    id              SERIAL PRIMARY KEY,
    category_id     INT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
    name            VARCHAR(150) NOT NULL,
    description     TEXT NOT NULL DEFAULT '',
    price           INT NOT NULL CHECK (price >= 0),
    image_url       TEXT NOT NULL DEFAULT '',
    is_available    BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Bàn ăn (qr_token là mã ngẫu nhiên in trong mã QR dán trên bàn)
CREATE TABLE dining_tables (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(50) NOT NULL UNIQUE,
    qr_token    VARCHAR(16) NOT NULL UNIQUE
);

-- Đơn gọi món. device_id cho biết đơn được đặt từ điện thoại nào
--   PENDING   : chờ bếp xác nhận (khách còn sửa / hủy được)
--   COOKING   : bếp đang chế biến
--   DONE      : đã xong, mang ra cho khách
--   CANCELLED : khách tự hủy
--   REJECTED  : bếp từ chối (ví dụ hết món)
CREATE TABLE orders (
    id              SERIAL PRIMARY KEY,
    table_id        INT NOT NULL REFERENCES dining_tables(id) ON DELETE RESTRICT,
    device_id       VARCHAR(64) NOT NULL,
    status          VARCHAR(20) NOT NULL DEFAULT 'PENDING'
                CHECK (status IN ('PENDING', 'COOKING', 'DONE', 'CANCELLED', 'REJECTED')),
    note            TEXT NOT NULL DEFAULT '',
    kitchen_note    TEXT NOT NULL DEFAULT '',
    total_amount    INT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Chi tiết đơn. Lưu lại tên và giá TẠI THỜI ĐIỂM ĐẶT,
-- nên đổi giá hay xóa món sau này cũng không làm sai đơn cũ / thống kê.
CREATE TABLE order_items (
    id          SERIAL PRIMARY KEY,
    order_id    INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    food_id     INT REFERENCES foods(id) ON DELETE SET NULL,
    food_name   VARCHAR(150) NOT NULL,
    quantity    INT NOT NULL CHECK (quantity > 0),
    unit_price  INT NOT NULL CHECK (unit_price >= 0)
);

CREATE INDEX idx_foods_category     ON foods(category_id);
CREATE INDEX idx_orders_status     ON orders(status);
CREATE INDEX idx_orders_device     ON orders(device_id);
CREATE INDEX idx_orders_created     ON orders(created_at);
CREATE INDEX idx_order_items_order     ON order_items(order_id);
