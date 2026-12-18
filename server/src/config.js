const os = require('node:os')

// Cấu hình chung, đọc từ file .env (npm start tự nạp .env)
const port = Number(process.env.PORT) || 3000;

// Tìm địa chỉ Ip của máy tính trong mạng Wifi/Lan
function lanAddress() {
    const ips = Object.values(os.networkInterfaces())
        .flat()
        .filter((net) => net && net.family === 'IPv4' && !net.internal)
        .map((net) => net.address);
    return ips.find((ip) => ip.startsWith('192.168.')) || ips.find((ip) => ip.startsWith('10.')) || ips[0] || 'localhost';    
}

// Địa chỉ mà điện thoại dùng để vào server:
const publicUrl = (process.env.PUBLIC_URL || `http://${lanAddress()}:${port}`).replace(/\/+$/, '');

module.exports = {
    port,
    staffPin: process.env.STAFF_PIN || '1234',
    timeZone: 'Asia/Ho_Chi_Minh',
    publicUrl,
    // Nội dung mã QR của một bàn, ví dụ http://192.168.1.5:3000/order/?token=K8SY3Y
    // Camera điện thoại quét là mở trang gọi món; app Android cũng đọc được link này.
    orderUrl: (token) => `${publicUrl}/order/?token=${token}`,
};
