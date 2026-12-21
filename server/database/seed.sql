-- =============================================================
--  Dữ liệu mẫu: danh mục, món ăn, 10 bàn và đơn cũ để có số liệu thống kê
-- =============================================================

INSERT INTO categories (name) VALUES
  ('Món nước'), ('Cơm'), ('Ăn vặt'), ('Đồ uống'), ('Tráng miệng');

INSERT INTO foods (category_id, name, description, price, is_available) VALUES
  (1, 'Phở bò tái',          'Bánh phở mềm, bò tái, nước dùng hầm xương 8 tiếng', 55000, TRUE),
  (1, 'Bún bò Huế',          'Bún sợi to, giò heo, chả cua, sả ớt thơm cay',      55000, TRUE),
  (1, 'Hủ tiếu Nam Vang',    'Tôm, thịt bằm, gan, trứng cút, nước dùng ngọt thanh', 50000, TRUE),
  (1, 'Mì Quảng gà',         'Sợi mì vàng, gà ta, đậu phộng, bánh tráng mè',      50000, TRUE),
  (2, 'Cơm tấm sườn bì chả', 'Sườn nướng than, bì, chả trứng, mỡ hành',           55000, TRUE),
  (2, 'Cơm gà xối mỡ',       'Đùi gà chiên giòn, cơm chiên, dưa leo',             50000, TRUE),
  (2, 'Bò lúc lắc cơm',      'Bò Úc xào bơ tỏi, khoai tây, salad',                75000, TRUE),
  (2, 'Cơm chiên dương châu','Cơm chiên trứng, lạp xưởng, tôm, đậu Hà Lan',       45000, TRUE),
  (3, 'Gỏi cuốn tôm thịt',   '2 cuốn, kèm nước chấm tương đậu phộng',             35000, TRUE),
  (3, 'Chả giò',             '5 cuốn chiên giòn, rau sống, nước mắm chua ngọt',   40000, TRUE),
  (3, 'Bánh xèo',            'Vỏ giòn, nhân tôm thịt giá, cuốn rau rừng',         45000, FALSE),
  (3, 'Khoai tây chiên',     'Khoai chiên giòn, sốt cà chua',                     30000, TRUE),
  (4, 'Trà đá',              'Ly lớn',                                             5000, TRUE),
  (4, 'Cà phê sữa đá',       'Cà phê phin pha với sữa đặc',                       25000, TRUE),
  (4, 'Nước cam ép',         'Cam tươi ép nguyên chất',                           30000, TRUE),
  (4, 'Trà đào cam sả',      'Trà đen, đào miếng, cam, sả',                       35000, TRUE),
  (4, 'Nước ngọt có ga',     'Lon 330ml',                                         15000, TRUE),
  (5, 'Chè ba màu',          'Đậu xanh, đậu đỏ, thạch lá dứa, nước cốt dừa',      25000, TRUE),
  (5, 'Bánh flan',           'Flan trứng sữa, cà phê, đá bào',                    20000, TRUE),
  (5, 'Sữa chua nếp cẩm',    'Sữa chua nhà làm, nếp cẩm dẻo',                     25000, TRUE);

-- 10 bàn, mỗi bàn một mã QR riêng
INSERT INTO dining_tables (name, qr_token) VALUES
  ('Bàn 1', 'NR7SAF'), ('Bàn 2', '7N268D'), ('Bàn 3', 'GFPSSQ'), ('Bàn 4', 'DQQ9BN'),
  ('Bàn 5', 'K8SY3Y'), ('Bàn 6', 'RYGFKT'), ('Bàn 7', '837P94'), ('Bàn 8', 'ZD3KRA'),
  ('Bàn 9', '76KGH2'), ('Bàn 10', 'BGRYAH');

-- Đơn cũ trong 14 ngày trước để màn Thống kê có dữ liệu ngay khi demo
DO $$
DECLARE
  d INT; n INT; qty INT; new_id INT; total INT; t TIMESTAMPTZ; f RECORD;
BEGIN
  PERFORM setseed(0.42);
  FOR d IN 1..14 LOOP
    FOR n IN 1..(4 + floor(random() * 6))::INT LOOP
      t := date_trunc('day', NOW()) - make_interval(days => d)
           + make_interval(hours => 10 + floor(random() * 11)::INT, mins => floor(random() * 60)::INT);
      INSERT INTO orders (table_id, device_id, status, created_at, updated_at)
      VALUES (1 + floor(random() * 10)::INT, 'du-lieu-mau',
              CASE WHEN random() < 0.1 THEN 'CANCELLED' ELSE 'DONE' END, t, t)
      RETURNING id INTO new_id;

      total := 0;
      FOR f IN SELECT id, name, price FROM foods WHERE is_available
               ORDER BY random() LIMIT (1 + floor(random() * 4))::INT LOOP
        qty := 1 + floor(random() * 2)::INT;
        INSERT INTO order_items (order_id, food_id, food_name, quantity, unit_price)
        VALUES (new_id, f.id, f.name, qty, f.price);
        total := total + qty * f.price;
      END LOOP;
      UPDATE orders SET total_amount = total WHERE id = new_id;
    END LOOP;
  END LOOP;
END $$;