// Kiểm tra nhanh toàn bộ luồng API. Bật server trước (npm start) rồi chạy: npm run test:api
// Script tạo vài đơn thử (Bàn 1) rồi để lại trong CSDL.
const assert = require('node:assert/strict');

const BASE = `http://localhost:${process.env.PORT || 3000}`;
const PIN = process.env.STAFF_PIN || '1234';
const DEVICE = 'test-device-' + Date.now();

async function call(method, path, body, staff = false) {
    const headers = { 'Content-Type': 'application/json' };
    if (staff) headers['x-staff-pin'] = PIN;
    const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const data = res.status === 204 ? null : await res.json();
    return { status: res.status, data };
}

async function step(name, fn) {
    await fn();
    console.log(' ok ' + name);
}

async function main() {
    console.log('Kiểm tra API tại ' + BASE);
    let table, foods, order, foodId, categoryId;

    await step('Quét QR: mã bàn đúng / sai', async () => {
        const ok = await call('GET', '/api/tables/verify?token=NR7SAF');
        assert.equal(ok.status, 200);
        table = ok.data;
        const bad = await call('GET', '/api/tables/verify?token=XXXXXX');
        assert.equal(bad.status, 404);
    });

    await step('Xem thực đơn và tìm kiếm không dấu', async () => {
        foods = (await call('GET', '/api/foods')).data;
        assert.ok(foods.length > 0);
        const search = (await call('GET', '/api/foods?keyword=bun bo')).data;
        assert.ok(search.some((f) => f.name === 'Bún bò Huế'));
    });

    const available = foods.filter((f) => f.isAvailable);
    const soldOut = foods.find((f) => !f.isAvailable);

    await step('Đặt đơn: tổng tiền do server tính', async () => {
        const res = await call('POST', '/api/orders', {
        tableToken: table.token, deviceId: DEVICE, note: 'Ít cay',
        items: [{ foodId: available[0].id, quantity: 2 }, { foodId: available[1].id, quantity: 1 }],
        });
        assert.equal(res.status, 201);
        order = res.data;
        assert.equal(order.status, 'PENDING');
        assert.equal(order.totalAmount, available[0].price * 2 + available[1].price);
    });

    await step('Không đặt được món đã hết / mã bàn sai', async () => {
        if (soldOut) {
        const res = await call('POST', '/api/orders', { tableToken: table.token, deviceId: DEVICE, items: [{ foodId: soldOut.id, quantity: 1 }] });
        assert.equal(res.status, 409);
        }
        const res2 = await call('POST', '/api/orders', { tableToken: 'XXXXXX', deviceId: DEVICE, items: [{ foodId: available[0].id, quantity: 1 }] });
        assert.equal(res2.status, 400);
    });

    await step('Xem "Đơn của tôi" theo điện thoại', async () => {
        const res = await call('GET', `/api/orders?deviceId=${DEVICE}`);
        assert.equal(res.data.length, 1);
        assert.equal(res.data[0].items.length, 2);
    });

    await step('Sửa đơn khi bếp chưa nhận (bỏ 1 món, đổi số lượng)', async () => {
        const res = await call('PUT', `/api/orders/${order.id}`, {
        deviceId: DEVICE, note: 'Không hành', items: [{ foodId: available[0].id, quantity: 3 }],
        });
        assert.equal(res.status, 200);
        assert.equal(res.data.items.length, 1);
        assert.equal(res.data.totalAmount, available[0].price * 3);
        const other = await call('PUT', `/api/orders/${order.id}`, { deviceId: 'may-khac', items: [{ foodId: available[0].id, quantity: 1 }] });
        assert.equal(other.status, 403);
    });

    await step('Bếp xem đơn và nhận nấu', async () => {
        const noPin = await call('GET', '/api/kitchen/orders');
        assert.equal(noPin.status, 401);
        const list = await call('GET', '/api/kitchen/orders', null, true);
        assert.ok(list.data.some((o) => o.id === order.id));
        const res = await call('PATCH', `/api/kitchen/orders/${order.id}/status`, { status: 'COOKING' }, true);
        assert.equal(res.data.status, 'COOKING');
    });

    await step('Khách không hủy được khi bếp đã nhận', async () => {
        const res = await call('PATCH', `/api/orders/${order.id}/cancel`, { deviceId: DEVICE });
        assert.equal(res.status, 409);
    });

    await step('Bếp báo nấu xong, không nhảy trạng thái sai', async () => {
        const res = await call('PATCH', `/api/kitchen/orders/${order.id}/status`, { status: 'DONE' }, true);
        assert.equal(res.data.status, 'DONE');
        const again = await call('PATCH', `/api/kitchen/orders/${order.id}/status`, { status: 'COOKING' }, true);
        assert.equal(again.status, 409);
    });

    await step('Khách hủy đơn khác khi còn chờ, bếp từ chối 1 đơn', async () => {
        const o2 = (await call('POST', '/api/orders', { tableToken: table.token, deviceId: DEVICE, items: [{ foodId: available[2].id, quantity: 1 }] })).data;
        const cancel = await call('PATCH', `/api/orders/${o2.id}/cancel`, { deviceId: DEVICE });
        assert.equal(cancel.data.status, 'CANCELLED');
        const o3 = (await call('POST', '/api/orders', { tableToken: table.token, deviceId: DEVICE, items: [{ foodId: available[3].id, quantity: 1 }] })).data;
        const reject = await call('PATCH', `/api/kitchen/orders/${o3.id}/status`, { status: 'REJECTED', kitchenNote: 'Hết món' }, true);
        assert.equal(reject.data.status, 'REJECTED');
        assert.equal(reject.data.kitchenNote, 'Hết món');
    });

    await step('Quản lý: thêm / sửa / xóa danh mục và món', async () => {
        const cat = await call('POST', '/api/categories', { name: 'Danh mục thử ' + Date.now() }, true);
        assert.equal(cat.status, 201);
        categoryId = cat.data.id;
        const food = await call('POST', '/api/foods', { name: 'Món thử', categoryId, price: 12000, description: '', imageUrl: '', isAvailable: true }, true);
        assert.equal(food.status, 201);
        foodId = food.data.id;
        const edit = await call('PUT', `/api/foods/${foodId}`, { name: 'Món thử (sửa)', categoryId, price: 15000, isAvailable: false }, true);
        assert.equal(edit.data.price, 15000);
        assert.equal(edit.data.isAvailable, false);
        const blocked = await call('DELETE', `/api/categories/${categoryId}`, null, true);
        assert.equal(blocked.status, 409);
        assert.equal((await call('DELETE', `/api/foods/${foodId}`, null, true)).status, 204);
        assert.equal((await call('DELETE', `/api/categories/${categoryId}`, null, true)).status, 204);
        assert.equal((await call('POST', '/api/foods', { name: 'X', categoryId: 1, price: 1 })).status, 401);
    });

    await step('Thống kê: doanh thu hôm nay có đơn vừa hoàn thành', async () => {
        const summary = (await call('GET', '/api/stats/summary?days=1', null, true)).data;
        assert.ok(summary.revenue >= available[0].price * 3);
        const revenue = (await call('GET', '/api/stats/revenue?days=7', null, true)).data;
        assert.equal(revenue.length, 7);
        const top = (await call('GET', '/api/stats/top-foods?days=7&limit=5', null, true)).data;
        assert.ok(top.length > 0);
    });

    await step('Trang in mã QR: danh sách bàn có ảnh QR', async () => {
        const tables = (await call('GET', '/api/tables', null, true)).data;
        assert.ok(tables[0].qrImage.startsWith('data:image/png;base64,'));
        assert.ok(tables[0].qrText.endsWith('/order/?token=' + tables[0].token));
    });

    console.log('Tất cả đều chạy đúng!');
}

main().catch((err) => {
    console.error(' Lỗi:', err.message);
    process.exit(1);
});