// Trang in mã QR: mỗi bàn một thẻ gồm ảnh QR + mã nhập tay.
// QR do server tạo
const grid = document.getElementById('qr-grid');
const errorText = document.getElementById('qr-error');

requirePin(loadTables);

async function loadTables() {
    try {
        const tables = await api('/api/tables');
        grid.innerHTML = tables.map(cardHtml).join('');
        errorText.textContent = '';
    } catch (err) {
        errorText.textContent = err.message;
    }
}

function cardHtml(table) {
    return `
        <article class="qr-card">
            <h3>${escapeHtml(table.name)}</h3>
            <img src="${table.qrImage}" alt="Mã QR ${escapeHtml(table.name)}">
            <p class="qr-caption">Mở camera điện thoại hoặc app quán để quét mã gọi món</p>
            <p class="qr-code">Mã bàn: <b>${table.token}</b></p>
            <p class="qr-url">${escapeHtml(table.qrText)}</p>
            <button class="btn danger small no-print" data-id="${table.id}" data-name="${escapeHtml(table.name)}">Xóa bàn</button>
        </article>`;
}

// Thêm bàn mới
document.getElementById('add-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = document.getElementById('table-name');
    try {
        await api('/api/tables', { method: 'POST', body: { name: input.value } });
        input.value = '';
        loadTables();
    } catch (err) {
        errorText.textContent = err.message;
    }
});

// Xóa bàn (chỉ xóa được bàn chưa có đơn nào)
grid.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-id]');
    if (!button || !confirm(`Xóa ${button.dataset.name}?`)) return;
    try {
        await api(`/api/tables/${button.dataset.id}`, { method: 'DELETE' });
        loadTables();
    } catch (err) {
        errorText.textContent = err.message;
    }
});

document.getElementById('print-button').addEventListener('click', () => window.print());