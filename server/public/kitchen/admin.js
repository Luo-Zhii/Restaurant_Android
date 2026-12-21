// Trang quản lý quán trên web.

const $ = (id) => document.getElementById(id);
const state = {
    categories: [],
    foods: [],
    editingId: null, // null: đang thêm món mới; số: đang sửa món có id đó
    days: 7,
};
let searchTimer = null;

function start() {
    bindEvents();
    loadCategories();
    loadFoods();
}

function bindEvents() {
    document.querySelector('.tabs').addEventListener('click', (event) => {
        const tab = event.target.closest('[data-tab]');
        if (tab) switchTab(tab.dataset.tab);
    });

    // Món ăn
    $('food-search').addEventListener('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(loadFoods, 400);
    });
    $('food-filter').addEventListener('change', loadFoods);
    $('add-food').addEventListener('click', () => openFoodForm(null));
    $('food-rows').addEventListener('click', onFoodRowClick);
    $('food-rows').addEventListener('change', onFoodToggle);
    $('food-form').addEventListener('submit', saveFood);
    $('food-cancel').addEventListener('click', closeFoodForm);
    $('food-image').addEventListener('input', showPreview);

    // Danh mục
    $('category-form').addEventListener('submit', addCategory);
    $('category-rows').addEventListener('click', onCategoryRowClick);

    // Thống kê
    $('periods').addEventListener('click', (event) => {
        const button = event.target.closest('[data-days]');
        if (!button) return;
        state.days = Number(button.dataset.days);
        document.querySelectorAll('#periods [data-days]').forEach((b) => b.classList.toggle('active', b === button));
        loadStats();
    });
}

function switchTab(name) {
    document.querySelectorAll('.tab').forEach((tab) => tab.classList.toggle('active', tab.dataset.tab === name));
    ['foods', 'categories', 'stats'].forEach((tab) => $(`tab-${tab}`).classList.toggle('hidden', tab !== name));
    showError('');
    if (name === 'stats') loadStats();
}

// ---------- Danh mục ----------
async function loadCategories() {
    try {
        state.categories = await api('/api/categories');
        renderCategories();
    } catch (err) {
        showError(err.message);
    }
}

function renderCategories() {
    $('category-rows').innerHTML = state.categories.map((category) => `
        <tr>
            <td>${escapeHtml(category.name)}</td>
            <td class="num">${category.foodCount}</td>
            <td class="row-actions">
                <button type="button" class="btn ghost small" data-rename="${category.id}">Đổi tên</button>
                <button type="button" class="btn danger small" data-delete="${category.id}">Xóa</button>
            </td>
        </tr>`).join('');

    // Danh sách chọn danh mục ở ô lọc và trong form món
    const options = state.categories.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
    const filter = $('food-filter');
    const selected = filter.value;
    filter.innerHTML = `<option value="">Tất cả danh mục</option>${options}`;
    filter.value = selected;
    $('food-category').innerHTML = options;
}

async function addCategory(event) {
    event.preventDefault();
    try {
        await api('/api/categories', { method: 'POST', body: { name: $('category-name').value } });
        $('category-name').value = '';
        showError('');
        loadCategories();
    } catch (err) {
        showError(err.message);
    }
}

async function onCategoryRowClick(event) {
    const rename = event.target.closest('[data-rename]');
    const remove = event.target.closest('[data-delete]');
    if (!rename && !remove) return;
    const id = Number((rename || remove).dataset.rename || (rename || remove).dataset.delete);
    const category = state.categories.find((c) => c.id === id);

    try {
        if (rename) {
            const name = prompt('Tên mới của danh mục', category.name);
            if (name === null || name.trim() === category.name) return;
            await api(`/api/categories/${id}`, { method: 'PUT', body: { name } });
        } else {
            if (!confirm(`Xóa danh mục "${category.name}"?`)) return;
            await api(`/api/categories/${id}`, { method: 'DELETE' });
        }
        showError('');
        await loadCategories();
        loadFoods(); // tên danh mục trong bảng món có thể đã đổi
    } catch (err) {
        showError(err.message);
    }
}

// Món ăn
async function loadFoods() {
    const params = new URLSearchParams();
    const keyword = $('food-search').value.trim();
    if (keyword) params.set('keyword', keyword);
    if ($('food-filter').value) params.set('categoryId', $('food-filter').value);
    try {
        state.foods = await api(`/api/foods?${params}`);
        renderFoods();
    } catch (err) {
        showError(err.message);
    }
}

function renderFoods() {
    if (state.foods.length === 0) {
        $('food-rows').innerHTML = '<tr><td colspan="5" class="empty">Không có món nào</td></tr>';
        return;
    }
    $('food-rows').innerHTML = state.foods.map((food) => `
        <tr class="${food.isAvailable ? '' : 'off'}">
            <td><span class="food-name">${escapeHtml(food.name)}</span>
                <span class="food-desc">${escapeHtml(food.description)}</span></td>
            <td>${escapeHtml(food.categoryName)}</td>
            <td class="num">${money(food.price)}</td>
            <td><input type="checkbox" data-toggle="${food.id}" ${food.isAvailable ? 'checked' : ''}></td>
            <td class="row-actions">
                <button type="button" class="btn ghost small" data-edit="${food.id}">Sửa</button>
                <button type="button" class="btn danger small" data-delete="${food.id}">Xóa</button>
            </td>
        </tr>`).join('');
}

async function onFoodRowClick(event) {
    const edit = event.target.closest('[data-edit]');
    const remove = event.target.closest('[data-delete]');
    if (edit) {
        openFoodForm(state.foods.find((f) => f.id === Number(edit.dataset.edit)));
    } else if (remove) {
        const food = state.foods.find((f) => f.id === Number(remove.dataset.delete));
        if (!confirm(`Xóa món "${food.name}"? Các đơn cũ vẫn giữ tên món này.`)) return;
        try {
            await api(`/api/foods/${food.id}`, { method: 'DELETE' });
            showError('');
            loadFoods();
            loadCategories(); // số món của danh mục thay đổi
        } catch (err) {
            showError(err.message);
        }
    }
}

// Bật / tắt "còn bán" ngay trong bảng: gửi lại cả món, chỉ đổi isAvailable
async function onFoodToggle(event) {
    const box = event.target.closest('[data-toggle]');
    if (!box) return;
    const food = state.foods.find((f) => f.id === Number(box.dataset.toggle));
    try {
        await api(`/api/foods/${food.id}`, { method: 'PUT', body: { ...food, isAvailable: box.checked } });
        showError('');
        loadFoods();
    } catch (err) {
        box.checked = !box.checked;
        showError(err.message);
    }
}

function openFoodForm(food) {
    state.editingId = food ? food.id : null;
    $('food-form-title').textContent = food ? 'Sửa món' : 'Thêm món';
    $('food-name').value = food ? food.name : '';
    $('food-category').value = food ? food.categoryId : (state.categories[0]?.id ?? '');
    $('food-price').value = food ? food.price : '';
    $('food-description').value = food ? food.description : '';
    $('food-image').value = food ? food.imageUrl : '';
    $('food-available').checked = food ? food.isAvailable : true;
    $('food-form-error').textContent = '';
    showPreview();
    $('food-dialog').classList.remove('hidden');
    $('food-name').focus();
}

function closeFoodForm() {
    $('food-dialog').classList.add('hidden');
}

async function saveFood(event) {
    event.preventDefault();
    const price = $('food-price').value.trim();
    if (!/^\d+$/.test(price)) {
        $('food-form-error').textContent = 'Nhập giá là số, ví dụ 45000';
        return;
    }
    const body = {
        name: $('food-name').value,
        categoryId: Number($('food-category').value),
        price: Number(price),
        description: $('food-description').value,
        imageUrl: $('food-image').value,
        isAvailable: $('food-available').checked,
    };
    try {
        if (state.editingId) {
            await api(`/api/foods/${state.editingId}`, { method: 'PUT', body });
        } else {
            await api('/api/foods', { method: 'POST', body });
        }   
        closeFoodForm();
        showError('');
        loadFoods();
        loadCategories();
    } catch (err) {
        $('food-form-error').textContent = err.message;
    }
}

// Xem trước ảnh: link hỏng thì ẩn khung ảnh
function showPreview() {
    const img = $('food-preview');
    const url = $('food-image').value.trim();
    img.classList.toggle('hidden', !url);
    img.onerror = () => img.classList.add('hidden');
    img.src = url;
}

// Thống kê
async function loadStats() {
    const days = state.days;
    try {
        const [summary, revenue, top] = await Promise.all([
            api(`/api/stats/summary?days=${days}`),
            api(`/api/stats/revenue?days=${days}`),
            api(`/api/stats/top-foods?days=${days}&limit=5`),
        ]);
        $('stat-revenue').textContent = money(summary.revenue);
        $('stat-done').textContent = summary.doneOrders;
        $('stat-cancelled').textContent = summary.cancelledOrders;
        $('stat-average').textContent = money(summary.averageOrderValue);
        $('chart-title').textContent = days === 1 ? 'Doanh thu hôm nay' : `Doanh thu ${days} ngày gần nhất`;
        renderChart(revenue);
        renderTopFoods(top);
    } catch (err) {
        showError(err.message);
    }
}

// Mỗi ngày một cột, cao theo phần trăm so với ngày nhiều doanh thu nhất
function renderChart(rows) {
    const max = Math.max(...rows.map((r) => r.revenue), 1);
    $('chart').innerHTML = rows.map((row) => {
        const [, month, day] = row.date.split('-');
        const showLabel = rows.length <= 10 || Number(day) % 5 === 1; // 30 ngày: chỉ ghi vài nhãn cho khỏi chồng chữ
            return `
        <div class="bar-wrap" title="${day}/${month}: ${money(row.revenue)}, ${row.orders} đơn">
            <div class="bar" style="height: ${(row.revenue / max) * 100}%"></div>
            <span class="bar-label">${showLabel ? `${day}/${month}` : '&nbsp;'}</span>
        </div>`;
    }).join('');
}

function renderTopFoods(rows) {
    $('top-foods').innerHTML = rows.length
        ? rows.map((row) => `<li>${escapeHtml(row.name)}<span class="meta">${row.quantity} phần · ${money(row.revenue)}</span></li>`).join('')
        : '<li class="empty">Chưa bán được món nào trong khoảng thời gian này</li>';
}

// Tiện ích
function money(value) {
    return `${Number(value).toLocaleString('vi-VN')}đ`;
}

function showError(message) {
    $('admin-error').textContent = message;
}

// Gọi sau cùng, khi mọi hằng số và hàm ở trên đã sẵn sàng
requirePin(start);