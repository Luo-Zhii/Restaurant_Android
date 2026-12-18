// Dùng chung cho các trang của nhân viên (màn hình bếp, trang in mã QR):
// lưu mã PIN, hiện hộp nhập PIN và gọi API có kèm PIN.

const Pin = {
    get: () => localStorage.getItem('staffPin') || '',
    save: (pin) => localStorage.setItem('staffPin', pin),
    clear: () => localStorage.removeItem('staffPin'),
};

let onPinReady = null;

// Gọi khi mở trang: có PIN rồi thì chạy luôn, chưa có thì hiện hộp nhập PIN
function requirePin(callback) {
    onPinReady = callback;
    if (Pin.get()) callback();
    else showPinDialog('');
}

function showPinDialog(message) {
    document.getElementById('pin-message').textContent = message;
    document.getElementById('pin-dialog').classList.remove('hidden');
    document.getElementById('pin-input').focus();
}

document.getElementById('pin-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = document.getElementById('pin-input');
    const res = await fetch('/api/staff/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: input.value }),
    });
    if (!res.ok) {
        document.getElementById('pin-message').textContent = 'Mã PIN không đúng';
        input.select();
        return;
    }
    Pin.save(input.value);
    input.value = '';
    document.getElementById('pin-dialog').classList.add('hidden');
    if (onPinReady) onPinReady();
});

// Gọi API của server, tự gắn header x-staff-pin. Lỗi thì ném Error có message tiếng Việt từ server.
async function api(path, options = {}) {
    const res = await fetch(path, {
        method: options.method || 'GET',
        headers: { 'Content-Type': 'application/json', 'x-staff-pin': Pin.get() },
        body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (res.status === 401) {
        Pin.clear();
        showPinDialog('Mã PIN đã thay đổi, vui lòng nhập lại');
        throw new Error('Sai mã PIN');
    }
    if (!res.ok) throw new Error(data?.message || `Lỗi ${res.status}`);
    return data;
}

// Chống chèn mã HTML khi hiển thị ghi chú, tên món... do người dùng nhập
function escapeHtml(text) {
    return String(text ?? '').replace(/[&<>"']/g, (ch) => (
        { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
    ));
}