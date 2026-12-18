# Quán ăn Phở Cổ Truyền: App gọi món bằng mã QR tại bàn

Bài tập lớn môn Lập trình ứng dụng di động (đề tài 4: ứng dụng đặt món ăn trong một cửa hàng).

Khách ngồi vào bàn và quét mã QR dán trên bàn. Camera điện thoại mở **trang web gọi món**, không cần cài gì; hoặc khách dùng **app Android** để quét. Đơn hiện ngay trên **web nhà bếp**. Bếp bấm nhận nấu, nấu xong hoặc từ chối, và khách thấy trạng thái mới sau vài giây. Nhân viên quản lý món, danh mục và xem thống kê doanh thu trong app.

## Tính năng

- **Khách:** quét QR để vào đúng bàn; xem thực đơn, tìm món không dấu, lọc theo danh mục; giỏ hàng; gửi đơn kèm ghi chú; theo dõi trạng thái; sửa hoặc hủy đơn khi bếp chưa nhận.
- **Nhà bếp (web):** xem đơn mới tự cập nhật mỗi 5 giây, có tiếng báo; nhận nấu / nấu xong / từ chối kèm lý do; in mã QR cho từng bàn, thêm và xóa bàn.
- **Quản lý (app, cần PIN):** thêm, sửa, xóa món và danh mục, bật tắt "tạm hết"; thống kê doanh thu hôm nay / 7 ngày / 30 ngày, biểu đồ cột, top 5 món bán chạy.

## Công nghệ

| Thành phần | Thư mục | Công nghệ |
|---|---|---|
| App Android | `android/` | Java + XML, Material 3, Retrofit, Glide, ZXing; minSdk 24, targetSdk 35 |
| Server REST API | `server/src/` | Node.js 22.9+, Express 5, thư viện `pg` |
| Cơ sở dữ liệu | `server/database/` | PostgreSQL (5 bảng) |
| Web bếp, trang in QR, web gọi món | `server/public/` | HTML + CSS + JavaScript |

## Chạy dự án

**Cần cài:** Node.js 22.9+, PostgreSQL, JDK 17 trở lên (đặt `JAVA_HOME`), Android SDK command-line tools (đặt `ANDROID_HOME`, chạy `sdkmanager platforms/android-35`), VS Code. Đường dẫn tới thư mục project **không được có dấu tiếng Việt**.

```powershell
# 1. Server (thư mục server)
cd server
Copy-Item .env.example .env     # rồi sửa PGPASSWORD cho đúng máy
npm install
npm run db:init                 # tạo database food_order + dữ liệu mẫu (chạy lại = xóa sạch, nạp lại)
npm start                       # in ra địa chỉ web bếp và trang gọi món

# 2. App Android (thư mục android, terminal khác)
cd android
.\build-apk.bat                 # build APK rồi chép sang server/public/download/pho-co-truyen.apk
```

Mở `http://localhost:3000/kitchen/` (PIN `1234`), rồi bấm **Mã QR các bàn**. Điện thoại **bắt cùng Wi-Fi với laptop** thì quét mã bằng camera để gọi món, hoặc bấm **Tải app Android** trên trang gọi món để cài app.

Trong VS Code có sẵn 4 tác vụ (*Terminal → Run Task*): chạy server, tạo lại CSDL, kiểm tra toàn bộ API (`npm run test:api`), build APK (`Ctrl+Shift+B`).

## Dữ liệu mẫu

- PIN nhân viên: `1234` (đổi bằng `STAFF_PIN` trong `server/.env`)
- 5 danh mục, 20 món, khoảng 90 đơn cũ trong 14 ngày gần nhất (để màn thống kê có số liệu)
- 10 bàn, mã cố định. Ví dụ Bàn 1 `NR7SAF`, Bàn 5 `K8SY3Y`; bảng đủ 10 mã nằm trong `HUONGDAN.md`.

## Cấu trúc thư mục

```text
FoodOrder/
├── README.md, HUONGDAN.md     giới thiệu nhanh / tài liệu đầy đủ cho người đọc code
├── .vscode/                   tác vụ, cấu hình, extension gợi ý
├── .gitignore                 bỏ qua node_modules, .env, file build, APK
├── server/
│   ├── database/              schema.sql, seed.sql
│   ├── scripts/               init-db.js, test-api.js
│   ├── requests/              yêu cầu mẫu cho extension REST Client
│   ├── src/                   server.js, config.js, db.js, routes/, middleware/
│   └── public/                kitchen/ (web bếp, in QR), order/ (web gọi món), download/ (APK)
└── android/
    ├── build-apk.bat / .sh
    └── app/src/main/          java/com/example/foodorder/ (data, ui, util), res/
```
