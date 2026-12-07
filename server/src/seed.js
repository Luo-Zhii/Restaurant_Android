// Dữ liệu mẫu nhà hàng cao cấp: `npm run seed` (XOÁ dữ liệu cũ). Tài khoản demo in ra cuối.
import "dotenv/config";
import bcrypt from "bcryptjs";
import { pool, tx } from "./db.js";
import { migrate } from "./migrate.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeBill } from "./routes/orders.js";
import { UPLOAD_DIR } from "./services/storage.js";

// Ảnh món (Wikimedia Commons, giấy phép tự do — docs/CREDITS.md) → chép vào uploads
const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), "../seed-assets/dishes");
const IMAGE = {
  "Amuse-bouche theo mùa": "amuse", "Gỏi cuốn tôm hùm sốt me": "goi-cuon", "Sò điệp Hokkaido áp chảo bơ tỏi": "so-diep",
  "Gan ngỗng áp chảo sốt sung": "foie-gras", "Salad hoa bí hữu cơ": "salad", "Súp bào ngư vi cá chay": "bao-ngu",
  "Phở bò Wagyu truffle": "pho-bo", "Bò Wagyu A5 nướng lá lốt": "wagyu", "Thăn bò Úc sốt tiêu Phú Quốc": "bo-uc",
  "Tôm hùm nướng bơ tỏi": "tom-hum", "Cá tuyết hấp xì dầu gừng": "ca-tuyet", "Vịt cỏ quay da giòn": "vit-quay",
  "Cơm chiên gạo tám trứng muối": "com-chien", "Bánh flan cà phê Cầu Đất": "flan", "Fondant sô-cô-la chanh dây": "fondant",
  "Chè hạt sen long nhãn": "che-hat-sen", "Vang đỏ Bordeaux (ly)": "vang-do", "Vang trắng Chablis (ly)": "vang-trang",
  "Cà phê phin Arabica": "ca-phe", "Trà Shan tuyết cổ thụ": "tra", "Nước ép chanh dây": "chanh-day",
};
function seedImage(name) {
  const key = IMAGE[name];
  const src = key && path.join(ASSETS, `${key}.jpg`);
  if (!src || !fs.existsSync(src)) return null;
  fs.copyFileSync(src, path.join(UPLOAD_DIR, `dish-seed-${key}.jpg`));
  return `/uploads/dish-seed-${key}.jpg`;
}

const SUPPLIERS = [
  ["Hải sản tươi Hạ Long", "0912000111", "haisan@example.com", "Hạ Long, Quảng Ninh", 7],
  ["Thịt nhập khẩu Prime Meat", "0912000222", "primemeat@example.com", "Long Biên, Hà Nội", 15],
  ["Rau hữu cơ Đà Lạt Farm", "0912000333", "dalatfarm@example.com", "Đà Lạt, Lâm Đồng", 0],
  ["Rượu vang & đồ khô Le Cellier", "0912000444", "lecellier@example.com", "Hoàn Kiếm, Hà Nội", 30],
];

// code, name, unit, min, cost, supplier(1-based)
const MATERIALS = [
  ["WAGYU", "Thăn bò Wagyu A5", "kg", 2, 3200000, 2],
  ["BO-UC", "Thăn bò Úc", "kg", 3, 850000, 2],
  ["VIT", "Vịt cỏ Vân Đình", "con", 4, 280000, 2],
  ["GA-DOI", "Gà đồi", "kg", 3, 160000, 2],
  ["TOM-HUM", "Tôm hùm bông", "kg", 2, 2400000, 1],
  ["CA-TUYET", "Cá tuyết Na Uy", "kg", 2, 1100000, 1],
  ["SO-DIEP", "Sò điệp Hokkaido", "kg", 1, 1300000, 1],
  ["BAO-NGU", "Bào ngư", "con", 10, 180000, 1],
  ["FOIE-GRAS", "Gan ngỗng", "kg", 0.5, 2800000, 2],
  ["NAM-TRUFFLE", "Nấm truffle đen", "g", 50, 9000, 4],
  ["RAU-HC", "Rau hữu cơ các loại", "kg", 3, 90000, 3],
  ["HOA-BI", "Hoa bí, rau thơm", "kg", 1, 120000, 3],
  ["GAO-TAM", "Gạo tám Điện Biên", "kg", 5, 35000, 4],
  ["BO-LAT", "Bơ lạt Pháp", "kg", 1, 420000, 4],
  ["KEM-TUOI", "Kem tươi", "lít", 2, 160000, 4],
  ["SOCOLA", "Sô-cô-la đen 70%", "kg", 1, 650000, 4],
  ["TRUNG", "Trứng gà ta", "quả", 30, 5000, 3],
  ["NUOC-DUNG", "Nước dùng xương (tự nấu)", "lít", 5, 40000, 2],
  ["VANG-DO", "Vang đỏ Bordeaux (ly)", "ly", 12, 180000, 4],
  ["VANG-TRANG", "Vang trắng Chablis (ly)", "ly", 12, 190000, 4],
  ["CA-PHE", "Cà phê Arabica Cầu Đất", "kg", 1, 520000, 4],
  ["TRA-SHAN", "Trà Shan tuyết cổ thụ", "kg", 0.3, 1600000, 4],
  ["CHANH-DAY", "Chanh dây", "kg", 1, 60000, 3],
];

const CATEGORIES = ["Khai vị", "Súp", "Món chính", "Tráng miệng", "Đồ uống & rượu vang"];

// name, cat, price, prep, course, station, allergens, signature, desc, recipe, options [[group, name, delta, required]]
const DISHES = [
  ["Amuse-bouche theo mùa", 1, 0, 3, "amuse", "cold", [], false, "Món chào của bếp trưởng (miễn phí)", [["HOA-BI", 0.01]], []],
  ["Gỏi cuốn tôm hùm sốt me", 1, 380000, 10, "starter", "cold", ["hải sản", "đậu phộng"], true,
    "Tôm hùm bông, rau hữu cơ Đà Lạt, sốt me rang", [["TOM-HUM", 0.08], ["RAU-HC", 0.05]], []],
  ["Sò điệp Hokkaido áp chảo bơ tỏi", 1, 420000, 8, "starter", "hot", ["hải sản", "sữa"], false,
    "Sò điệp áp chảo, bơ lạt Pháp, hoa bí", [["SO-DIEP", 0.09], ["BO-LAT", 0.02], ["HOA-BI", 0.02]], []],
  ["Gan ngỗng áp chảo sốt sung", 1, 520000, 10, "starter", "hot", [], false,
    "Foie gras áp chảo, sốt sung đỏ, bánh mì nướng", [["FOIE-GRAS", 0.06], ["BO-LAT", 0.01]], []],
  ["Salad hoa bí hữu cơ", 1, 220000, 6, "starter", "cold", ["đậu phộng"], false,
    "Rau hữu cơ, hoa bí, sốt chanh dây", [["RAU-HC", 0.12], ["HOA-BI", 0.03], ["CHANH-DAY", 0.02]], []],
  ["Súp bào ngư vi cá chay", 2, 450000, 12, "soup", "hot", ["hải sản"], true,
    "Bào ngư nguyên con, nước dùng hầm 12 giờ", [["BAO-NGU", 1], ["NUOC-DUNG", 0.3]], []],
  ["Phở bò Wagyu truffle", 2, 680000, 10, "soup", "hot", ["gluten"], true,
    "Nước dùng xương hầm, thăn Wagyu A5, truffle đen bào tại bàn", [["WAGYU", 0.06], ["NUOC-DUNG", 0.4], ["NAM-TRUFFLE", 3]],
    [["Thêm", "Thêm 5g truffle", 150000, false]]],
  ["Bò Wagyu A5 nướng lá lốt", 3, 1650000, 18, "main", "hot", ["sữa"], true,
    "Thăn Wagyu A5 150g, lá lốt, khoai nghiền bơ", [["WAGYU", 0.15], ["BO-LAT", 0.03], ["RAU-HC", 0.05]],
    [["Độ chín", "Rare", 0, true], ["Độ chín", "Medium rare", 0, true], ["Độ chín", "Medium", 0, true], ["Độ chín", "Well done", 0, true],
     ["Thêm", "Gan ngỗng áp chảo", 290000, false], ["Thêm", "Truffle đen bào", 150000, false]]],
  ["Thăn bò Úc sốt tiêu Phú Quốc", 3, 890000, 16, "main", "hot", ["sữa"], false,
    "Thăn bò Úc 200g, sốt tiêu xanh Phú Quốc", [["BO-UC", 0.2], ["BO-LAT", 0.02], ["RAU-HC", 0.05]],
    [["Độ chín", "Rare", 0, true], ["Độ chín", "Medium rare", 0, true], ["Độ chín", "Medium", 0, true], ["Độ chín", "Well done", 0, true]]],
  ["Tôm hùm nướng bơ tỏi", 3, 1450000, 18, "main", "hot", ["hải sản", "sữa"], true,
    "Nửa con tôm hùm bông nướng bơ tỏi, cơm gạo tám", [["TOM-HUM", 0.35], ["BO-LAT", 0.03], ["GAO-TAM", 0.08]], []],
  ["Cá tuyết hấp xì dầu gừng", 3, 980000, 15, "main", "hot", ["hải sản", "đậu nành"], false,
    "Cá tuyết Na Uy, gừng non, hành hoa", [["CA-TUYET", 0.18], ["RAU-HC", 0.04]], []],
  ["Vịt cỏ quay da giòn", 3, 760000, 20, "main", "hot", [], false,
    "Nửa con vịt cỏ Vân Đình quay, bánh tráng, sốt mận", [["VIT", 0.5], ["RAU-HC", 0.05]], []],
  ["Cơm chiên gạo tám trứng muối", 3, 260000, 10, "main", "hot", ["trứng"], false,
    "Gạo tám Điện Biên, trứng muối, ruốc tôm", [["GAO-TAM", 0.18], ["TRUNG", 2]], []],
  ["Bánh flan cà phê Cầu Đất", 4, 160000, 3, "dessert", "pastry", ["sữa", "trứng"], false,
    "Flan trứng gà ta, caramel cà phê Arabica", [["TRUNG", 2], ["KEM-TUOI", 0.05], ["CA-PHE", 0.005]], []],
  ["Fondant sô-cô-la chanh dây", 4, 220000, 12, "dessert", "pastry", ["sữa", "trứng", "gluten"], true,
    "Fondant nhân chảy, kem chanh dây", [["SOCOLA", 0.06], ["BO-LAT", 0.02], ["TRUNG", 1], ["CHANH-DAY", 0.02]], []],
  ["Chè hạt sen long nhãn", 4, 140000, 3, "dessert", "pastry", [], false,
    "Hạt sen Huế, long nhãn Hưng Yên", [["RAU-HC", 0.02]], []],
  ["Vang đỏ Bordeaux (ly)", 5, 320000, 1, "drink", "bar", ["sulfite"], false,
    "Château Margaux-style, hợp món bò", [["VANG-DO", 1]], []],
  ["Vang trắng Chablis (ly)", 5, 340000, 1, "drink", "bar", ["sulfite"], false,
    "Chablis Premier Cru, hợp hải sản", [["VANG-TRANG", 1]], []],
  ["Cà phê phin Arabica", 5, 90000, 3, "drink", "bar", [], false,
    "Arabica Cầu Đất pha phin", [["CA-PHE", 0.02]], [["Kiểu", "Đen", 0, true], ["Kiểu", "Sữa", 0, true]]],
  ["Trà Shan tuyết cổ thụ", 5, 120000, 3, "drink", "bar", [], false,
    "Trà Shan tuyết Hà Giang, ấm 2 người", [["TRA-SHAN", 0.008]], []],
  ["Nước ép chanh dây", 5, 80000, 2, "drink", "bar", [], false,
    "Chanh dây Đà Lạt, mật ong rừng", [["CHANH-DAY", 0.1]], []],
];
// Gợi ý rượu: món → tên rượu
const PAIRING = {
  "Bò Wagyu A5 nướng lá lốt": "Vang đỏ Bordeaux (ly)", "Thăn bò Úc sốt tiêu Phú Quốc": "Vang đỏ Bordeaux (ly)",
  "Vịt cỏ quay da giòn": "Vang đỏ Bordeaux (ly)", "Tôm hùm nướng bơ tỏi": "Vang trắng Chablis (ly)",
  "Cá tuyết hấp xì dầu gừng": "Vang trắng Chablis (ly)", "Sò điệp Hokkaido áp chảo bơ tỏi": "Vang trắng Chablis (ly)",
};

// code, seats, area, x, y, shape
const TABLES = [
  ["S01", 2, "Sảnh chính", 1, 1, "round"], ["S02", 2, "Sảnh chính", 2, 1, "round"], ["S03", 4, "Sảnh chính", 3, 1, "square"],
  ["S04", 4, "Sảnh chính", 1, 2, "square"], ["S05", 4, "Sảnh chính", 2, 2, "square"], ["S06", 6, "Sảnh chính", 3, 2, "long"],
  ["V01", 8, "Phòng VIP", 1, 1, "long"], ["V02", 10, "Phòng VIP", 2, 1, "long"], ["V03", 4, "Phòng VIP", 3, 1, "round"],
  ["T01", 2, "Sân thượng", 1, 1, "round"], ["T02", 2, "Sân thượng", 2, 1, "round"], ["T03", 4, "Sân thượng", 3, 1, "square"],
];

const STAFF = [
  ["admin", "Quản trị Bếp Ấm", "admin@bepam.vn", "NV-ADMIN-DEMO"],
  ["manager", "Trần Thu Hà", "quanly@bepam.vn", "NV-QUANLY-DEMO"],
  ["kitchen", "Nguyễn Văn Bếp", "bep@bepam.vn", "NV-BEP-DEMO"],
  ["staff", "Lê Minh Phục Vụ", "phucvu@bepam.vn", "NV-PHUCVU-DEMO"],
  ["staff", "Đinh Hải Sommelier", "sommelier@bepam.vn", "NV-SOMM-DEMO"],
];
// name, email, phone, vip, birthday, allergies, preferences
const CUSTOMERS = [
  ["Phạm Khách Hàng", "khach@bepam.vn", "0987000001", true, "1990-11-20", "hải sản", "Thích bàn sân thượng, vang đỏ"],
  ["Đỗ Thị Lan", "lan@example.com", "0987000002", false, "1995-03-08", "", "Ăn ít cay"],
  ["Hoàng Văn Nam", "nam@example.com", "0987000003", true, "1982-07-15", "đậu phộng", "Khách doanh nghiệp, hay đặt phòng VIP"],
  ["Vũ Minh Anh", "anh@example.com", "0987000004", false, null, "gluten", ""],
];

const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

async function seed() {
  await migrate();
  const pw = await bcrypt.hash("123456", 10);
  const billing = { service_charge_pct: 5, vat_pct: 8 };
  await tx(async (c) => {
    await c.query(`TRUNCATE feedback, service_requests, payments, reservations, dish_options, mail_log, photos, attendance,
      stocktake_lines, stocktakes, receipt_lines, receipts, stock_moves, recipes, materials, suppliers, order_items, orders,
      promotions, dining_tables, dish_reviews, dishes, categories, users RESTART IDENTITY CASCADE`);
    await c.query("DELETE FROM settings WHERE key='billing'");
    await c.query("INSERT INTO settings(key, value) VALUES ('billing', $1)", [billing]);

    for (const [role, name, email, qr] of STAFF)
      await c.query("INSERT INTO users(role, full_name, email, password_hash, qr_token) VALUES ($1,$2,$3,$4,$5)", [role, name, email, pw, qr]);
    const custIds = [];
    for (const [name, email, phone, vip, bday, allergies, pref] of CUSTOMERS)
      custIds.push((await c.query(
        `INSERT INTO users(role, full_name, email, phone, password_hash, vip, birthday, allergies, preferences)
         VALUES ('customer',$1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, [name, email, phone, pw, vip, bday, allergies, pref])).rows[0].id);

    for (const s of SUPPLIERS)
      await c.query("INSERT INTO suppliers(name, phone, email, address, payment_term_days) VALUES ($1,$2,$3,$4,$5)", s);
    const matId = {}, matCost = {};
    for (const [code, name, unit, min, cost, sup] of MATERIALS) {
      matId[code] = (await c.query("INSERT INTO materials(code, name, unit, min_stock, avg_cost, supplier_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
        [code, name, unit, min, cost, sup])).rows[0].id;
      matCost[code] = cost;
    }
    for (const [i, name] of CATEGORIES.entries()) await c.query("INSERT INTO categories(name, sort) VALUES ($1,$2)", [name, i]);
    const dishes = [];
    for (const [name, cat, price, prep, course, station, allergens, sig, desc, recipe, options] of DISHES) {
      const id = (await c.query(
        `INSERT INTO dishes(category_id, name, description, price, prep_minutes, course, station, allergens, is_signature, image_url)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`, [cat, name, desc, price, prep, course, station, allergens, sig, seedImage(name)])).rows[0].id;
      for (const [code, qty] of recipe) await c.query("INSERT INTO recipes(dish_id, material_id, qty) VALUES ($1,$2,$3)", [id, matId[code], qty]);
      const opts = [];
      for (const [i, [group, oname, delta, req]] of options.entries())
        opts.push({ id: (await c.query("INSERT INTO dish_options(dish_id, group_name, name, price_delta, required, sort) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
          [id, group, oname, delta, req, i])).rows[0].id, group, name: oname, price_delta: delta, required: req });
      dishes.push({ id, name, price, course, station, recipe, opts });
    }
    for (const d of dishes) if (PAIRING[d.name])
      await c.query("UPDATE dishes SET pairing_dish_id=$1 WHERE id=$2", [dishes.find((x) => x.name === PAIRING[d.name]).id, d.id]);
    const tableIds = [];
    for (const [i, [code, seats, area, x, y, shape]] of TABLES.entries())
      tableIds.push((await c.query("INSERT INTO dining_tables(code, seats, area, pos_x, pos_y, shape, qr_token) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id",
        [code, seats, area, x, y, shape, `BAN-DEMO-${i + 1}`])).rows[0].id);
    await c.query("INSERT INTO promotions(code, percent) VALUES ('CHAOBAN',10), ('SINHNHAT',15)");

    // ===== Lên kế hoạch 30 ngày đơn (theo khách, mỗi khách 1 khai vị/món chính, có thể súp/tráng miệng/đồ uống) =====
    const days = 30;
    const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - days);
    const at = (d, h, m = 0) => { const t = new Date(start); t.setDate(t.getDate() + d); t.setHours(h, m, rnd(0, 59)); return t; };
    const by = (course) => dishes.filter((d) => d.course === course);
    const optionsFor = (d) => {
      const groups = [...new Set(d.opts.filter((o) => o.required).map((o) => o.group))];
      const chosen = groups.map((g) => pick(d.opts.filter((o) => o.group === g)));
      const extra = d.opts.filter((o) => !o.required);
      if (extra.length && Math.random() < 0.25) chosen.push(pick(extra));
      return chosen;
    };
    const plan = [];
    for (let d = 0; d < days; d++) {
      const isWeekend = [0, 5, 6].includes(at(d, 12).getDay());
      const list = [];
      for (let k = rnd(7, 11) + (isWeekend ? 5 : 0); k > 0; k--) {
        const guests = pick([2, 2, 2, 3, 4, 4, 6]);
        const items = [{ dish: by("amuse")[0], qty: guests }];
        const add = (dish, qty = 1) => {
          const opts = optionsFor(dish);
          const same = items.find((i) => i.dish === dish && JSON.stringify(i.opts) === JSON.stringify(opts));
          if (same) same.qty += qty; else items.push({ dish, qty, opts });
        };
        for (let gi = 0; gi < guests; gi++) {
          if (Math.random() < 0.8) add(pick(by("starter")));
          if (Math.random() < 0.4) add(pick(by("soup")));
          const main = pick(by("main"));
          add(main);
          if (PAIRING[main.name] && Math.random() < 0.5) add(dishes.find((x) => x.name === PAIRING[main.name]));
          else if (Math.random() < 0.6) add(pick(by("drink")));
          if (Math.random() < 0.55) add(pick(by("dessert")));
        }
        list.push({
          when: at(d, pick([11, 12, 12, 13, 18, 18, 19, 19, 19, 20, 20]), rnd(0, 59)),
          guests, items: items.map((i) => ({ ...i, opts: i.opts || [] })),
          cust: Math.random() < 0.45 ? pick(custIds) : null,
          cancelled: Math.random() < 0.02,
        });
      }
      plan.push(list);
    }
    const useIn = (from, to) => {
      const u = Object.fromEntries(MATERIALS.map(([code]) => [code, 0]));
      for (let d = from; d < Math.min(to, days); d++)
        for (const o of plan[d]) if (!o.cancelled) for (const it of o.items) for (const [code, qty] of it.dish.recipe) u[code] += qty * it.qty;
      return u;
    };

    let rcNo = 0, odNo = 0, rsNo = 0;
    const stock = Object.fromEntries(MATERIALS.map(([code]) => [code, 0]));
    async function receipt(day, sup, lines) {
      rcNo++;
      const when = at(day, 7);
      const total = lines.reduce((s, [code, qty]) => s + qty * matCost[code], 0);
      const id = (await c.query(
        `INSERT INTO receipts(code, supplier_id, status, note, total, paid, created_by, created_at, posted_at, due_date)
         VALUES ($1,$2,'posted','Nhập định kỳ',$3,$4,2,$5,$5,$6) RETURNING id`,
        [`PN-SEED-${String(rcNo).padStart(3, "0")}`, sup, total, day < days - 10, when, new Date(when.getTime() + 15 * 864e5)])).rows[0].id;
      for (const [code, qty] of lines) {
        await c.query("INSERT INTO receipt_lines(receipt_id, material_id, qty, unit_cost) VALUES ($1,$2,$3,$4)", [id, matId[code], qty, matCost[code]]);
        await c.query(`INSERT INTO stock_moves(material_id, kind, qty, unit_cost, ref_type, ref_id, note, created_by, created_at)
          VALUES ($1,'receipt',$2,$3,'receipt',$4,$5,2,$6)`, [matId[code], qty, matCost[code], id, `Nhập theo PN-SEED-${rcNo}`, when]);
        stock[code] += qty;
      }
    }

    for (let d = 0; d < days; d++) {
      if (d % 5 === 0) {
        // Nhập đủ dùng 5 ngày + 20% + mức tối thiểu; kỳ cuối cố ý nhập thiếu vài mã để có cảnh báo
        const need5 = useIn(d, d + 5);
        for (const sup of [1, 2, 3, 4]) {
          const lines = MATERIALS.filter((m) => m[5] === sup).map(([code, , , min]) => {
            let q = need5[code] * 1.2 + min - stock[code];
            if (d >= 25 && ["WAGYU", "TOM-HUM", "NAM-TRUFFLE"].includes(code)) q = need5[code] * 1.05 - stock[code];
            return [code, Math.max(0, Math.ceil(q * 10) / 10)];
          }).filter((l) => l[1] > 0);
          if (lines.length) await receipt(d, sup, lines);
        }
      }
      for (const { when, guests, items, cust, cancelled } of plan[d]) {
        odNo++;
        // Đơn có đặt bàn trước (60%)
        let rsvId = null;
        const fits = TABLES.map((t, i) => [t, i]).filter(([t]) => t[1] >= guests && t[1] <= guests + 4).map(([, i]) => i);
        const tIdx = pick(fits.length ? fits : [7]);
        if (Math.random() < 0.6) {
          rsNo++;
          const custRow = cust ? CUSTOMERS[custIds.indexOf(cust)] : null;
          rsvId = (await c.query(
            `INSERT INTO reservations(code, customer_id, guest_name, guest_phone, guest_email, party_size, reserved_at, table_id,
               occasion, status, deposit_amount, deposit_paid, source, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
            [`DB-SEED-${String(rsNo).padStart(4, "0")}`, cust, custRow?.[0] || pick(["Anh Tuấn", "Chị Mai", "Anh Đức", "Chị Hằng"]),
             custRow?.[2] || `09${rnd(10000000, 99999999)}`, custRow?.[1] || null, guests, when, tableIds[tIdx],
             pick(["", "", "", "Sinh nhật", "Kỷ niệm", "Công việc"]), cancelled ? "cancelled" : "completed",
             guests >= 6 ? guests * 200000 : 0, guests >= 6, pick(["app", "app", "phone", "web"]), new Date(when.getTime() - rnd(1, 7) * 864e5)])).rows[0].id;
        }
        const lines = items.map((i) => ({ ...i, unit: i.dish.price + i.opts.reduce((s, o) => s + o.price_delta, 0) }));
        const subtotal = lines.reduce((s, i) => s + i.unit * i.qty, 0);
        const bill = computeBill(subtotal, 0, billing);
        const tip = !cancelled && Math.random() < 0.4 ? Math.round((bill.total * pick([0.03, 0.05, 0.1])) / 10000) * 10000 : 0;
        const o = (await c.query(
          `INSERT INTO orders(code, table_id, customer_id, status, subtotal, service_charge, vat, total, paid_amount, tip, points_earned,
             payment_method, guests, coursed, waiter_id, reservation_id, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,true,$14,$15,$16,$17) RETURNING id`,
          [`DH-SEED-${String(odNo).padStart(4, "0")}`, tableIds[tIdx], cust, cancelled ? "cancelled" : "paid", subtotal, bill.service, bill.vat,
           bill.total, cancelled ? 0 : bill.total, tip, cust && !cancelled ? Math.floor(bill.total / 10000) : 0,
           pick(["card", "card", "transfer", "cash"]), guests, pick([4, 5]), rsvId, when, new Date(when.getTime() + rnd(80, 130) * 60000)])).rows[0].id;
        if (!cancelled) {
          const deposit = guests >= 6 && rsvId ? guests * 200000 : 0;
          if (deposit) await c.query("INSERT INTO payments(order_id, amount, method, note, created_by, created_at) VALUES ($1,$2,'deposit','Tiền cọc',4,$3)", [o, deposit, when]);
          await c.query("INSERT INTO payments(order_id, amount, tip, method, created_by, created_at) VALUES ($1,$2,$3,$4,4,$5)",
            [o, bill.total - deposit, tip, pick(["card", "transfer", "cash"]), new Date(when.getTime() + 110 * 60000)]);
        }
        for (const it of lines) {
          const fired = new Date(when.getTime() + (["amuse", "starter", "drink"].includes(it.dish.course) ? 2 : it.dish.course === "soup" ? 20 : it.dish.course === "main" ? 35 : 70) * 60000);
          const oi = (await c.query(
            `INSERT INTO order_items(order_id, dish_id, name, unit_price, qty, status, course, station, options, fired_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
            [o, it.dish.id, it.dish.name, it.unit, it.qty, cancelled ? "cancelled" : "done", it.dish.course, it.dish.station,
             JSON.stringify(it.opts.map((x) => ({ id: x.id, group: x.group, name: x.name, price_delta: x.price_delta }))), fired])).rows[0].id;
          if (cancelled) continue;
          for (const [code, qty] of it.dish.recipe) {
            const need = qty * it.qty;
            await c.query(`INSERT INTO stock_moves(material_id, kind, qty, unit_cost, ref_type, ref_id, note, created_by, created_at)
              VALUES ($1,'issue_order',$2,$3,'order_item',$4,$5,3,$6)`, [matId[code], -need, matCost[code], oi, `Xuất cho ${it.qty} × ${it.dish.name}`, fired]);
            stock[code] -= need;
          }
        }
        if (cust && !cancelled) await c.query("UPDATE users SET points = points + $1 WHERE id=$2", [Math.floor(bill.total / 10000), cust]);
        if (!cancelled && Math.random() < 0.35) {
          const nps = pick([10, 10, 9, 9, 9, 8, 8, 7, 6, 10]);
          await c.query("INSERT INTO feedback(order_id, user_id, food, service, ambience, nps, comment, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
            [o, cust, nps >= 9 ? 5 : 4, nps >= 8 ? 5 : pick([3, 4]), pick([4, 5, 5]), nps,
             pick(["Wagyu tuyệt hảo", "Phục vụ chu đáo, sommelier tư vấn rượu rất hay", "Không gian sân thượng đẹp", "Món ra hơi chậm", ""]),
             new Date(when.getTime() + 3 * 3600e3)]);
        }
      }
      if (d % 6 === 2) await c.query(`INSERT INTO stock_moves(material_id, kind, qty, unit_cost, note, created_by, created_at)
        VALUES ($1,'waste',-0.3,$2,'Huỷ: rau dập',3,$3)`, [matId["RAU-HC"], matCost["RAU-HC"], at(d, 22)]);
    }
    // Một vài no-show để có số liệu
    for (let k = 0; k < 4; k++) {
      rsNo++;
      await c.query(
        `INSERT INTO reservations(code, guest_name, guest_phone, party_size, reserved_at, table_id, status, source)
         VALUES ($1,$2,$3,$4,$5,$6,'no_show','phone')`,
        [`DB-SEED-${String(rsNo).padStart(4, "0")}`, pick(["Anh Long", "Chị Thảo"]), `09${rnd(10000000, 99999999)}`, 2, at(rnd(3, 27), 19), tableIds[0]]);
    }

    // Đặt bàn sắp tới (để sổ đặt bàn/sơ đồ bàn có dữ liệu)
    const future = [
      [custIds[0], "Phạm Khách Hàng", "0987000001", "khach@bepam.vn", 2, 0, "19:00", 9, "Sinh nhật", "Chuẩn bị bánh + nến, khách dị ứng hải sản", "confirmed", 0, false],
      [custIds[2], "Hoàng Văn Nam", "0987000003", "nam@example.com", 8, 0, "19:30", 6, "Công việc", "Cần máy chiếu phòng VIP", "confirmed", 1600000, true],
      [null, "Chị Ngọc", "0911222333", null, 4, 0, "20:00", 2, "", "", "confirmed", 0, false],
      [custIds[1], "Đỗ Thị Lan", "0987000002", "lan@example.com", 2, 1, "18:30", 10, "Kỷ niệm", "Bàn gần lan can", "confirmed", 0, false],
      [null, "Anh Bình", "0933444555", null, 6, 2, "19:00", 5, "", "", "pending", 1200000, false],
    ];
    const today = new Date();
    for (const [cust, name, phone, email, party, dayOff, hm, tIdx, occ, req, status, dep, paid] of future) {
      rsNo++;
      const d = new Date(today); d.setDate(d.getDate() + dayOff);
      const date = d.toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });
      await c.query(
        `INSERT INTO reservations(code, customer_id, guest_name, guest_phone, guest_email, party_size, reserved_at, table_id, occasion,
           special_requests, status, deposit_amount, deposit_paid, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'app')`,
        [`DB-SEED-${String(rsNo).padStart(4, "0")}`, cust, name, phone, email, party, new Date(`${date}T${hm}:00+07:00`), tableIds[tIdx],
         occ, req, status, dep, paid]);
    }

    // Chấm công mẫu 2 tuần (ca chiều tối của nhà hàng)
    for (let d = days - 14; d < days; d++)
      for (const uid of [2, 3, 4, 5]) {
        if (Math.random() < 0.12) continue;
        const inT = at(d, uid === 3 ? 9 : 10, rnd(0, 25));
        // Lịch sử mẫu: sommelier (5) chấm bằng mặt; người khác lúc QR+mặt, lúc chỉ QR (máy chấm công web)
        const method = uid === 5 ? pick(["qr+face", "face-only"]) : pick(["qr+face", "qr+liveness"]);
        const match = method === "qr+liveness" ? null : (rnd(80, 96) / 100);
        await c.query(
          `INSERT INTO attendance(user_id, work_date, check_in, check_out, face_score, device, method, match_score)
           VALUES ($1,$2,$3,$4,0.97,'seed',$5,$6)`,
          [uid, inT.toISOString().slice(0, 10), inT, new Date(inT.getTime() + rnd(9 * 60, 12 * 60) * 60000), method, match]);
      }
    // Chỉ sommelier có sẵn khuôn mặt mẫu (vector giả, để giao diện có trạng thái "đã đăng ký").
    // Các nhân viên demo khác để trống để đăng ký mặt thật trên app không bị trộn với vector giả.
    const fake = Array.from({ length: 192 }, () => Math.random() - 0.5);
    const len = Math.hypot(...fake);
    await c.query(
      "UPDATE users SET face_embedding=$1, face_model='mobilefacenet-192', face_samples=3, face_enrolled_at=now() - interval '20 days' WHERE email='sommelier@bepam.vn'",
      [fake.map((x) => x / len)]);

    const comments = ["Tuyệt vời, xứng đáng giá tiền", "Trình bày đẹp như tranh", "Hơi mặn một chút", "Phục vụ chuyên nghiệp", "Sẽ quay lại dịp kỷ niệm"];
    for (const d of dishes.filter((x) => x.price > 0).slice(0, 12))
      for (let k = 0; k < rnd(1, 3); k++)
        await c.query("INSERT INTO dish_reviews(dish_id, user_id, rating, comment) VALUES ($1,$2,$3,$4)", [d.id, pick(custIds), rnd(4, 5), pick(comments)]);
  });

  console.log(`Đã nạp dữ liệu mẫu nhà hàng cao cấp. Mật khẩu mọi tài khoản: 123456
  admin@bepam.vn (admin) · quanly@bepam.vn (quản lý) · bep@bepam.vn (bếp) · phucvu@bepam.vn, sommelier@bepam.vn (phục vụ)
  Khách: khach@bepam.vn (VIP, dị ứng hải sản) · nam@example.com (VIP) · lan@example.com · anh@example.com (dị ứng gluten)
  Thẻ QR nhân viên: NV-QUANLY-DEMO, NV-BEP-DEMO, NV-PHUCVU-DEMO, NV-SOMM-DEMO · QR bàn: bepam://table/BAN-DEMO-1 … 12`);
}

await seed();
await pool.end();
