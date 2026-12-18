// Màn hình bếp: cứ 5 giây hỏi server danh sách đơn một lần (polling) rồi vẽ lại 3 cột.

const REFRESH_MS = 5000;
const FINISHED_LABELS = { DONE: 'Hoàn thành', REJECTED: 'Đã từ chối', CANCELLED: 'Khách đã hủy' };

let refreshTimer = null;
let knownPendingIds = null; // id các đơn mới ở lần tải trước, để biết khi nào có đơn mới mà kêu "bíp"

requirePin(startPolling);
setInterval(updateClock, 1000);
updateClock();

function startPolling() {
    clearInterval(refreshTimer);
    loadOrders();
    refreshTimer = setInterval(loadOrders, REFRESH_MS);
}

async function loadOrders() {
    try {
        const orders = await api('/api/kitchen/orders');
        render(orders);
        setConnection(true);
    } catch (err) {
        setConnection(false);
    }
}

function render(orders) {
    const pending = orders.filter((o) => o.status === 'PENDING');
    const cooking = orders.filter((o) => o.status === 'COOKING');
    const finished = orders.filter((o) => o.status !== 'PENDING' && o.status !== 'COOKING');

    fillColumn('pending', pending, 'Chưa có đơn mới');
    fillColumn('cooking', cooking, 'Không có đơn nào đang nấu');
    fillColumn('finished', finished, 'Chưa có đơn nào xong');

    document.getElementById('count-pending').textContent = pending.length;
    document.getElementById('count-cooking').textContent = cooking.length;
    document.title = pending.length ? `(${pending.length}) Phở Cổ Truyền` : 'Phở Cổ Truyền';

    const newOrderArrived = knownPendingIds && pending.some((o) => !knownPendingIds.has(o.id));
    if (newOrderArrived) beep();
    knownPendingIds = new Set(pending.map((o) => o.id));
}

function fillColumn(name, orders, emptyText) {
    const list = document.getElementById('list-' + name);
    list.innerHTML = orders.length ? orders.map(cardHtml).join('') : `<p class="empty">${emptyText}</p>`;
}

function cardHtml(order) {
    const items = order.items
        .map((item) => `<li><b>${item.quantity} ×</b> ${escapeHtml(item.foodName)}</li>`)
        .join('');
    const note = order.note ? `<p class="note">Ghi chú: ${escapeHtml(order.note)}</p>` : '';
    const kitchenNote = order.kitchenNote ? `<p class="kitchen-note">Bếp: ${escapeHtml(order.kitchenNote)}</p>` : '';
    return `
        <article class="card ${order.status.toLowerCase()}">
            <div class="card-head">
                <span class="table-name">${escapeHtml(order.tableName)}</span>
                <span class="meta">#${order.id} · ${timeAgo(order.createdAt)}</span>
            </div>
            <ul class="items">${items}</ul>
            ${note}${kitchenNote}
            <div class="actions">${actionsHtml(order)}</div>
        </article>`;
}

// Nút bấm tùy theo trạng thái đơn
function actionsHtml(order) {
    if (order.status === 'PENDING') {
        return actionButton(order.id, 'COOKING', 'Nhận đơn', 'primary') + actionButton(order.id, 'REJECTED', 'Từ chối', 'danger');
    }
    if (order.status === 'COOKING') {
        return actionButton(order.id, 'DONE', 'Nấu xong', 'success') + actionButton(order.id, 'REJECTED', 'Từ chối', 'danger');
    }
    return `<span class="badge ${order.status.toLowerCase()}">${FINISHED_LABELS[order.status]}</span>`;
}

function actionButton(orderId, status, text, style) {
    return `<button class="btn ${style}" data-id="${orderId}" data-status="${status}">${text}</button>`;
}

// Bấm nút trên thẻ đơn -> gửi trạng thái mới lên server -> khách thấy ngay trên app
document.querySelector('.board').addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-status]');
    if (!button) return;

    const status = button.dataset.status;
    let kitchenNote = '';
    if (status === 'REJECTED') {
        kitchenNote = prompt('Lý do từ chối (khách sẽ thấy dòng này):', 'Hết món');
        if (kitchenNote === null) return; // bấm Hủy
    }

    button.disabled = true;
    try {
        await api(`/api/kitchen/orders/${button.dataset.id}/status`, { method: 'PATCH', body: { status, kitchenNote } });
    } catch (err) {
        alert(err.message);
    }
    loadOrders();
});

// Tiện ích

function timeAgo(isoTime) {
    const minutes = Math.floor((Date.now() - new Date(isoTime).getTime()) / 60000);
    if (minutes < 1) return 'vừa đặt';
    if (minutes < 60) return `${minutes} phút trước`;
    return new Date(isoTime).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

function updateClock() {
    document.getElementById('clock').textContent = new Date().toLocaleTimeString('vi-VN');
}

function setConnection(ok) {
    const el = document.getElementById('connection');
    el.textContent = ok ? '● Đang cập nhật' : '● Mất kết nối server';
    el.className = 'connection ' + (ok ? 'ok' : 'error');
}

// Kêu "bíp" ngắn khi có đơn mới (trình duyệt chỉ cho phát âm thanh sau khi đã bấm vào trang)
function beep() {
    try {
        const audio = new AudioContext();
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.frequency.value = 880;
        gain.gain.value = 0.2;
        osc.connect(gain).connect(audio.destination);
        osc.start();
        osc.stop(audio.currentTime + 0.3);
        osc.onended = () => audio.close();
    } catch {
        // Trình duyệt không hỗ trợ thì bỏ qua 
    }
}