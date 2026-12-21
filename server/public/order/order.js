// Trang gọi món cho khách. Khách mở bằng cách dùng camera điện thoại quét mã QR trên bàn:
// http://<IP máy tính>:3000/order/?token=K8SY3Y
// Trang dùng chung API với app Android: /api/tables/verify, /api/foods, /api/orders...

const TABLE_VALID_MS = 4 * 60 * 60 * 1000; // quét QR có hiệu lực 4 tiếng, giống app
const REFRESH_MS = 5000;                   // tab "Đơn của tôi" tự tải lại mỗi 5 giây
const STATUS = {
    PENDING: ['Chờ xác nhận', 'Bếp chưa nhận đơn, bạn vẫn hủy được.'],
    COOKING: ['Đang nấu', 'Bếp đang chế biến món cho bạn.'],
    DONE: ['Hoàn thành', 'Món đã xong, nhân viên sẽ mang ra bàn.'],
    CANCELLED: ['Đã hủy', 'Bạn đã hủy đơn này.'],
    REJECTED: ['Bếp từ chối', 'Rất tiếc, bếp không thể làm đơn này.'],
};

const state = {
    table: null,        // { id, name, token, savedAt }
    foods: [],          // danh sách món đang hiện
    categoryId: null,   // null = tất cả danh mục
    cart: new Map(),    // foodId -> { food, quantity }
    tab: 'menu',
};

let searchTimer = null;
let loadSeq = 0; // đánh số lần tải món, chỉ hiện kết quả của lần mới nhất

// Khởi động

async function start() {
    checkApk();

    // Vừa quét QR: trên địa chỉ có ?token=...
    const token = new URLSearchParams(location.search).get('token');
    if (token) {
        try {
            const table = await api(`/api/tables/verify?token=${encodeURIComponent(token)}`);
            const old = store.get('table');
            if (!old || old.id !== table.id) store.set('cart', []); // sang bàn khác thì làm trống giỏ
            store.set('table', { ...table, savedAt: Date.now() });
            history.replaceState(null, '', location.pathname);     // bỏ ?token=... khỏi thanh địa chỉ
        } catch (err) {
            showNoTable(err.message);
            return;
        }
    }

    // Không có token: dùng bàn đã lưu nếu chưa quá 4 tiếng
    const saved = store.get('table');
    if (!saved || Date.now() - saved.savedAt > TABLE_VALID_MS) {
        showNoTable();
        return;
    }

    state.table = saved;
    document.getElementById('table-name').textContent = `Bạn đang ngồi ${saved.name}`;
    setVisible('app', true);
    setVisible('tabs', true);
    loadCart();
    bindEvents();
    loadCategories();
    loadFoods();
    setInterval(() => {
        if (state.tab === 'orders') loadOrders();
    }, REFRESH_MS);
}

function showNoTable(message) {
    if (message) {
        document.getElementById('no-table-text').textContent = `${message}. Hãy quét lại mã QR dán trên bàn.`;
    }
    setVisible('no-table', true);
}

// Có file app Android trên server thì hiện nút "Tải app Android"
async function checkApk() {
    try {
        const res = await fetch('/download/pho-co-truyen.apk', { method: 'HEAD' });
        setVisible('app-link', res.ok);
    } catch {
        // không có bỏ qua
    }
}

// Gắn sự kiện (một bộ lắng nghe cho mỗi vùng) 

function bindEvents() {
    document.getElementById('tabs').addEventListener('click', (event) => {
        const button = event.target.closest('button[data-tab]');
        if (button) switchTab(button.dataset.tab);
    });

    document.getElementById('chips').addEventListener('click', (event) => {
        const chip = event.target.closest('.chip');
        if (!chip) return;
        state.categoryId = chip.dataset.id ? Number(chip.dataset.id) : null;
        document.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c === chip));
        loadFoods();
    });

    // Gõ xong 0,4 giây mới tìm, tránh gọi server sau mỗi chữ
    document.getElementById('search').addEventListener('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(loadFoods, 400);
    });

    document.getElementById('food-list').addEventListener('click', (event) => {
        const button = event.target.closest('[data-add]');
        if (button) addToCart(Number(button.dataset.add));
    });

    document.getElementById('cart-list').addEventListener('click', (event) => {
        const minus = event.target.closest('[data-minus]');
        const plus = event.target.closest('[data-plus]');
        if (minus) changeQuantity(Number(minus.dataset.minus), -1);
        if (plus) changeQuantity(Number(plus.dataset.plus), 1);
    });

    document.getElementById('note').addEventListener('input', (event) => store.set('note', event.target.value));
    document.getElementById('send-order').addEventListener('click', sendOrder);

    document.getElementById('order-list').addEventListener('click', (event) => {
        const button = event.target.closest('[data-cancel]');
        if (button) cancelOrder(Number(button.dataset.cancel));
    });
}

function switchTab(tab) {
    state.tab = tab;
    for (const name of ['menu', 'cart', 'orders']) setVisible(`tab-${name}`, name === tab);
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    if (tab === 'menu') renderFoods();
    if (tab === 'cart') renderCart();
    if (tab === 'orders') loadOrders();
    window.scrollTo(0, 0);
}

// Thực đơn 

async function loadCategories() {
    try {
        const categories = await api('/api/categories');
        const chips = [{ id: null, name: 'Tất cả' }, ...categories];
        document.getElementById('chips').innerHTML = chips
            .map((c) => `<button type="button" class="chip${c.id === state.categoryId ? ' active' : ''}" data-id="${c.id ?? ''}">${escapeHtml(c.name)}</button>`)
            .join('');
    } catch {
        // lỗi kết nối đã hiện ở danh sách món
    }
}

async function loadFoods() {
    const params = new URLSearchParams();
    const keyword = document.getElementById('search').value.trim();
    if (keyword) params.set('keyword', keyword);
    if (state.categoryId) params.set('categoryId', state.categoryId);

    const seq = ++loadSeq;
    try {
        const foods = await api(`/api/foods?${params}`);
        if (seq !== loadSeq) return; // đã có lần tải mới hơn
        state.foods = foods;
        renderFoods();
    } catch (err) {
        if (seq === loadSeq) document.getElementById('food-list').innerHTML = `<p class="empty">${escapeHtml(err.message)}</p>`;
    }
}

function renderFoods() {
    const list = document.getElementById('food-list');
    if (state.foods.length === 0) {
        list.innerHTML = '<p class="empty">Không tìm thấy món phù hợp</p>';
        return;
    }
    list.innerHTML = state.foods.map((food) => {
        const inCart = state.cart.get(food.id)?.quantity || 0;
        return `
            <article class="food${food.isAvailable ? '' : ' sold-out'}">
            ${imageHtml(food.imageUrl)}
            <div class="food-info">
                <h3>${escapeHtml(food.name)}</h3>
                <p class="desc">${escapeHtml(food.description)}</p>
                <p class="price">${money(food.price)}${inCart ? `<span class="in-cart">Đã chọn ${inCart}</span>` : ''}</p>
            </div>
            <button type="button" class="btn add" data-add="${food.id}" ${food.isAvailable ? '' : 'disabled'}>
                ${food.isAvailable ? 'Thêm' : 'Tạm hết'}
            </button>
        </article>`;
    }).join('');
}

function imageHtml(url) {
    if (!url) return '<div class="thumb placeholder" aria-hidden="true"></div>';
    return `<img class="thumb" src="${escapeHtml(url)}" alt="" loading="lazy" onerror="this.className='thumb placeholder';this.removeAttribute('src')">`;
}

// Giỏ hàng (lưu trong trình duyệt, tải lại trang không mất) 

function loadCart() {
    state.cart = new Map((store.get('cart') || []).map((line) => [line.food.id, line]));
    document.getElementById('note').value = store.get('note') || '';
    saveCart();
}

function saveCart() {
    store.set('cart', [...state.cart.values()]);
    const count = [...state.cart.values()].reduce((sum, line) => sum + line.quantity, 0);
    const badge = document.getElementById('cart-count');
    badge.textContent = count;
    setVisible('cart-count', count > 0);
}

function addToCart(foodId) {
    const food = state.foods.find((f) => f.id === foodId);
    if (!food) return;
    const line = state.cart.get(foodId) || { food, quantity: 0 };
    line.quantity = Math.min(line.quantity + 1, 99);
    state.cart.set(foodId, line);
    saveCart();
    renderFoods();
    toast(`Đã thêm ${food.name}`);
}

function changeQuantity(foodId, delta) {
    const line = state.cart.get(foodId);
    if (!line) return;
    line.quantity += delta;
    if (line.quantity <= 0) state.cart.delete(foodId); // bớt về 0 là bỏ món
    else line.quantity = Math.min(line.quantity, 99);
    saveCart();
    renderCart();
}

function renderCart() {
    const lines = [...state.cart.values()];
    document.getElementById('cart-list').innerHTML = lines.map((line) => `
        <article class="cart-line">
            <div class="food-info">
                <h3>${escapeHtml(line.food.name)}</h3>
                <p class="desc">${money(line.food.price)} / phần</p>
                <p class="price">${money(line.food.price * line.quantity)}</p>
            </div>
            <div class="stepper">
                <button type="button" data-minus="${line.food.id}" aria-label="Bớt 1">−</button>
                <span>${line.quantity}</span>
                <button type="button" data-plus="${line.food.id}" aria-label="Thêm 1">+</button>
            </div>
        </article>`).join('');
    const total = lines.reduce((sum, line) => sum + line.food.price * line.quantity, 0);
    document.getElementById('cart-total').textContent = money(total);
    setVisible('cart-empty', lines.length === 0);
    setVisible('checkout', lines.length > 0);
}

async function sendOrder() {
    const lines = [...state.cart.values()];
    if (lines.length === 0) return;
    const total = lines.reduce((sum, line) => sum + line.food.price * line.quantity, 0);
    if (!confirm(`Gửi đơn tới bếp cho ${state.table.name}?\nTổng cộng: ${money(total)}`)) return;

    const button = document.getElementById('send-order');
    button.disabled = true;
    try {
        const order = await api('/api/orders', {
            method: 'POST',
            body: {
                tableToken: state.table.token,
                deviceId: deviceId(),
                note: document.getElementById('note').value.trim(),
                items: lines.map((line) => ({ foodId: line.food.id, quantity: line.quantity })),
            },
        });
        state.cart.clear();
        saveCart();
        document.getElementById('note').value = '';
        store.set('note', '');
        toast(`Đã gửi đơn #${order.id} tới bếp`);
        switchTab('orders');
    } catch (err) {
        alert(err.message); // ví dụ: Món "Phở tái" vừa hết...
    } finally {
        button.disabled = false;
    }
}

// Đơn của tôi

async function loadOrders() {
    const list = document.getElementById('order-list');
    try {
        const orders = await api(`/api/orders?deviceId=${encodeURIComponent(deviceId())}`);
        list.innerHTML = orders.length
            ? orders.map(orderHtml).join('')
            : '<p class="empty">Bạn chưa đặt đơn nào. Chọn món ở tab Thực đơn nhé.</p>';
    } catch (err) {
        list.innerHTML = `<p class="empty">${escapeHtml(err.message)}</p>`;
    }
}

function orderHtml(order) {
    const [label, description] = STATUS[order.status] || [order.status, ''];
    const items = order.items.map((item) => `<li>${item.quantity} × ${escapeHtml(item.foodName)}</li>`).join('');
    return `
        <article class="order">
            <div class="order-head">
                <h3>Đơn #${order.id}</h3>
                <span class="pill ${order.status.toLowerCase()}">${label}</span>
            </div>
            <p class="desc">${escapeHtml(order.tableName)} · ${time(order.createdAt)}</p>
            <ul class="items">${items}</ul>
            ${order.note ? `<p class="note">Ghi chú: ${escapeHtml(order.note)}</p>` : ''}
            ${order.kitchenNote ? `<p class="kitchen-note">Bếp nhắn: ${escapeHtml(order.kitchenNote)}</p>` : ''}
            <p class="desc">${description}</p>
            <div class="order-foot">
                <b>${money(order.totalAmount)}</b>
                ${order.status === 'PENDING' ? `<button type="button" class="btn danger" data-cancel="${order.id}">Hủy đơn</button>` : ''}
            </div>
        </article>`;
}

async function cancelOrder(id) {
    if (!confirm(`Hủy đơn #${id}? Bếp sẽ không làm đơn này nữa.`)) return;
    try {
        await api(`/api/orders/${id}/cancel`, { method: 'PATCH', body: { deviceId: deviceId() } });
        toast('Đã hủy đơn');
    } catch (err) {
        alert(err.message); // ví dụ: Bếp đã nhận đơn nên không hủy được nữa
    }
    loadOrders();
}

// Tiện ích 

// Gọi API; lỗi thì ném Error kèm câu báo tiếng Việt của server
async function api(path, options = {}) {
    let res;
    try {
        res = await fetch(path, {
            method: options.method || 'GET',
            headers: { 'Content-Type': 'application/json' },
            body: options.body ? JSON.stringify(options.body) : undefined,
        });
    } catch {
        throw new Error('Không kết nối được máy chủ, kiểm tra Wi-Fi');
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.message || `Lỗi ${res.status}`);
    return data;
}

// Lưu dữ liệu nhỏ trong trình duyệt (localStorage), tự đổi qua lại JSON
const store = {
    get(key) {
        try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
    },
    set(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* trình duyệt chặn lưu */ }
    },
};

// Mã ngẫu nhiên cho trình duyệt này, giống deviceId của app, để biết "đơn của tôi"
function deviceId() {
    let id = store.get('deviceId');
    if (!id) {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        id = 'web-' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
        store.set('deviceId', id);
    }
    return id;
}

function money(amount) {
    return Number(amount).toLocaleString('vi-VN') + 'đ';
}

function time(isoTime) {
    const date = new Date(isoTime);
    return date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
        + ' · ' + date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
}

function setVisible(id, visible) {
    document.getElementById(id).classList.toggle('hidden', !visible);
}

let toastTimer = null;
function toast(text) {
    const el = document.getElementById('toast');
    el.textContent = text;
    setVisible('toast', true);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => setVisible('toast', false), 2000);
}

// Chống chèn mã HTML khi hiển thị tên món, ghi chú...
function escapeHtml(text) {
    return String(text ?? '').replace(/[&<>"']/g, (ch) => (
        { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
    ));
}

// Chạy khi mở trang (đặt cuối file để mọi hàm và biến ở trên đã sẵn sàng)
start();