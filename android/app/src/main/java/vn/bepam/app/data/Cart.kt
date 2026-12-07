package vn.bepam.app.data

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlin.math.roundToInt

/** Một dòng giỏ = món + bộ tuỳ chọn; cùng món khác tuỳ chọn là 2 dòng riêng */
data class CartLine(val dish: Dish, val qty: Int, val note: String = "", val options: List<DishOption> = emptyList()) {
    val key get() = "${dish.id}:" + options.map { it.id }.sorted().joinToString(",")
    val unitPrice get() = dish.price + options.sumOf { it.price_delta }
    val optionText get() = options.joinToString(" · ") { it.name }
}

data class BillEstimate(val subtotal: Int, val discount: Int, val service: Int, val vat: Int) {
    val total get() = subtotal - discount + service + vat
}

/** Giỏ hàng trong bộ nhớ + bàn đang ngồi + đơn đang gọi thêm */
object Cart {
    private val _lines = MutableStateFlow<List<CartLine>>(emptyList())
    val lines: StateFlow<List<CartLine>> = _lines
    private val _table = MutableStateFlow<Pair<String, TableInfo>?>(null) // token → bàn
    val table: StateFlow<Pair<String, TableInfo>?> = _table
    private val _addToOrder = MutableStateFlow<Order?>(null)
    val addToOrder: StateFlow<Order?> = _addToOrder

    fun add(dish: Dish, qty: Int = 1, options: List<DishOption> = emptyList()) = _lines.update { list ->
        val line = CartLine(dish, qty, options = options)
        val i = list.indexOfFirst { it.key == line.key }
        if (i < 0) list + line else list.toMutableList().also { it[i] = it[i].copy(qty = (it[i].qty + qty).coerceAtMost(50)) }
    }

    fun setQty(key: String, qty: Int) = _lines.update { list ->
        if (qty <= 0) list.filterNot { it.key == key }
        else list.map { if (it.key == key) it.copy(qty = qty.coerceAtMost(50)) else it }
    }

    fun setNote(key: String, note: String) = _lines.update { list -> list.map { if (it.key == key) it.copy(note = note) else it } }
    fun qtyOf(dishId: Int) = _lines.value.filter { it.dish.id == dishId }.sumOf { it.qty }
    fun setTable(token: String, t: TableInfo) { _table.value = token to t }
    fun clearTable() { _table.value = null }
    fun startAddTo(order: Order?) { _addToOrder.value = order }
    fun clear() { _lines.value = emptyList(); _addToOrder.value = null }

    fun subtotal(lines: List<CartLine>) = lines.sumOf { it.unitPrice * it.qty }

    /** Ước tính giống server: (tạm tính − giảm) + phí phục vụ + VAT trên cả phí phục vụ */
    fun estimate(subtotal: Int, discount: Int, billing: Billing): BillEstimate {
        val base = (subtotal - discount).coerceAtLeast(0)
        val service = (base * billing.service_charge_pct / 100.0).roundToInt()
        val vat = ((base + service) * billing.vat_pct / 100.0).roundToInt()
        return BillEstimate(subtotal, discount, service, vat)
    }
}

/** Cài đặt nhà hàng (% phí phục vụ, VAT, cọc) — tải 1 lần, dùng để ước tính */
object Settings {
    private val _value = MutableStateFlow(AppSettings())
    val value: StateFlow<AppSettings> = _value
    suspend fun refresh() { safe { settings() }.onSuccess { _value.value = it } }
}
