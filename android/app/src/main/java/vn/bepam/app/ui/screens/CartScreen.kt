package vn.bepam.app.ui.screens

import android.widget.Toast
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.outlined.ShoppingBag
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import kotlinx.coroutines.launch
import vn.bepam.app.data.*
import vn.bepam.app.ui.components.*
import kotlin.math.min
import kotlin.math.roundToInt

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CartScreen(nav: NavHostController) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val lines by Cart.lines.collectAsStateWithLifecycle()
    val table by Cart.table.collectAsStateWithLifecycle()
    val addTo by Cart.addToOrder.collectAsStateWithLifecycle()
    val user by Session.user.collectAsStateWithLifecycle()
    var note by rememberSaveable { mutableStateOf("") }
    var promoInput by rememberSaveable { mutableStateOf("") }
    var promo by remember { mutableStateOf<Promo?>(null) }
    var promoErr by remember { mutableStateOf<String?>(null) }
    var usePoints by remember { mutableFloatStateOf(0f) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val subtotal = Cart.subtotal(lines)
    val promoOff = promo?.let { (subtotal * it.percent / 100.0).roundToInt() } ?: 0
    val maxPoints = min(user?.points ?: 0, (subtotal - promoOff) / 1000)
    val pointsOff = usePoints.toInt().coerceAtMost(maxPoints) * 1000
    val settings by Settings.value.collectAsStateWithLifecycle()
    val bill = Cart.estimate(subtotal, promoOff + pointsOff, settings.billing)
    val total = bill.total
    LaunchedEffect(Unit) { Settings.refresh() }

    fun submit() = scope.launch {
        busy = true; error = null
        val items = lines.map { ItemReq(it.dish.id, it.qty, it.note, it.options.map { o -> o.id }) }
        val res = if (addTo != null) safe { addItems(addTo!!.id, AddItemsReq(items)) }
        else safe {
            createOrder(CreateOrderReq(
                table_token = table?.first, items = items, note = note,
                promo_code = promo?.code, points_use = usePoints.toInt().coerceAtMost(maxPoints),
            ))
        }
        busy = false
        res.onSuccess { o ->
            Cart.clear()
            if (user != null) safe { me() }.onSuccess { Session.setUser(it) }
            Toast.makeText(context, if (addTo != null) "Đã gọi thêm món" else "Đã gửi đơn ${o.code} xuống bếp", Toast.LENGTH_SHORT).show()
            nav.navigate("order/${o.id}") { popUpTo("menu") }
        }.onFailure { error = it.message }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(if (addTo != null) "Gọi thêm · ${addTo!!.code}" else "Giỏ hàng") },
                navigationIcon = { IconButton({ nav.popBackStack() }) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Quay lại") } },
            )
        },
        bottomBar = {
            if (lines.isNotEmpty()) Surface(tonalElevation = 3.dp) {
                Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp)) {
                    error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
                    Button(onClick = { submit() }, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp), enabled = !busy) {
                        if (busy) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
                        else Text(if (addTo != null) "Gọi thêm · ${money(subtotal)}" else "Đặt món · ${money(total)}")
                    }
                }
            }
        },
    ) { pad ->
        if (lines.isEmpty()) {
            Message("Giỏ hàng trống", "Chọn vài món ngon trong thực đơn nhé", Icons.Outlined.ShoppingBag, "Xem thực đơn",
                { nav.popBackStack() }, Modifier.padding(pad))
            return@Scaffold
        }
        LazyColumn(Modifier.padding(pad).fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (addTo == null) item {
                Card {
                    Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(if (table != null) Icons.Rounded.TableRestaurant else Icons.Rounded.TakeoutDining, null)
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(table?.second?.let { "Bàn ${it.code} · ${it.seats} chỗ" } ?: "Mang về / chưa chọn bàn", style = MaterialTheme.typography.titleSmall)
                            Text("Quét mã QR dán trên bàn để bếp mang món đúng chỗ", style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        if (table != null) TextButton({ Cart.clearTable() }) { Text("Mang về") }
                        else FilledTonalButton({ nav.navigate("scanTable") }) { Text("Quét") }
                    }
                }
            }
            items(lines, key = { it.key }) { l ->
                Column {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        NetImage(l.dish.image_url, Modifier.size(56.dp), placeholderText = l.dish.name)
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(l.dish.name, style = MaterialTheme.typography.titleSmall)
                            if (l.options.isNotEmpty()) Text(l.optionText, style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text(money(l.unitPrice * l.qty), color = MaterialTheme.colorScheme.primary)
                        }
                        IconButton({ Cart.setQty(l.key, l.qty - 1) }) {
                            Icon(if (l.qty == 1) Icons.Rounded.DeleteOutline else Icons.Rounded.Remove, "Bớt")
                        }
                        Text("${l.qty}", style = MaterialTheme.typography.titleMedium)
                        IconButton({ Cart.setQty(l.key, l.qty + 1) }) { Icon(Icons.Rounded.Add, "Thêm") }
                    }
                    OutlinedTextField(
                        l.note, { Cart.setNote(l.key, it.take(200)) }, Modifier.fillMaxWidth(),
                        placeholder = { Text("Ghi chú cho bếp: độ chín, ít cay…") }, singleLine = true,
                        textStyle = MaterialTheme.typography.bodyMedium,
                    )
                }
            }
            if (addTo == null) {
                item {
                    OutlinedTextField(note, { note = it.take(300) }, Modifier.fillMaxWidth(), label = { Text("Ghi chú cho cả đơn") })
                }
                item {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        OutlinedTextField(
                            promoInput, { promoInput = it.uppercase(); promoErr = null }, Modifier.weight(1f),
                            label = { Text("Mã giảm giá") }, singleLine = true,
                            supportingText = {
                                when {
                                    promo != null -> Text("Giảm ${promo!!.percent}%", color = MaterialTheme.colorScheme.secondary)
                                    promoErr != null -> Text(promoErr!!, color = MaterialTheme.colorScheme.error)
                                    else -> Text("Thử CHAOBAN hoặc SINHVIEN")
                                }
                            },
                        )
                        Spacer(Modifier.width(8.dp))
                        if (promo == null) FilledTonalButton(enabled = promoInput.isNotBlank(), onClick = {
                            scope.launch { safe { promo(promoInput.trim()) }.onSuccess { promo = it }.onFailure { promoErr = it.message } }
                        }) { Text("Áp dụng") }
                        else TextButton({ promo = null; promoInput = "" }) { Text("Bỏ") }
                    }
                }
                if (user != null && (user?.points ?: 0) > 0 && user?.isStaff == false) item {
                    Column {
                        Text("Dùng điểm: ${usePoints.toInt().coerceAtMost(maxPoints)} / ${user!!.points} điểm (1 điểm = 1.000 đ)",
                            style = MaterialTheme.typography.bodyMedium)
                        Slider(usePoints.coerceAtMost(maxPoints.toFloat()), { usePoints = it },
                            valueRange = 0f..maxOf(1, maxPoints).toFloat(), enabled = maxPoints > 0)
                    }
                }
                if (user == null) item {
                    Text("Đăng nhập để tích điểm (10.000 đ = 1 điểm) và theo dõi đơn ở mọi nơi.",
                        style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            item {
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer)) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        SumRow("Tạm tính", money(subtotal))
                        if (promoOff > 0) SumRow("Mã ${promo!!.code}", "-${money(promoOff)}")
                        if (pointsOff > 0) SumRow("Dùng điểm", "-${money(pointsOff)}")
                        if (addTo == null) {
                            SumRow("Phí phục vụ ${pct(settings.billing.service_charge_pct)}", money(bill.service))
                            SumRow("VAT ${pct(settings.billing.vat_pct)}", money(bill.vat))
                        }
                        HorizontalDivider(Modifier.padding(vertical = 4.dp))
                        SumRow(if (addTo != null) "Tạm tính thêm vào đơn" else "Tổng ước tính", money(if (addTo != null) subtotal else total), bold = true)
                        Text("Số tiền chính thức theo hoá đơn của nhà hàng.", style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }
    }
}

@Composable
fun SumRow(label: String, value: String, bold: Boolean = false) {
    Row(Modifier.fillMaxWidth()) {
        Text(label, Modifier.weight(1f), fontWeight = if (bold) FontWeight.Bold else null)
        Text(value, fontWeight = if (bold) FontWeight.Bold else null, color = if (bold) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface)
    }
}

fun pct(v: Double) = (if (v % 1.0 == 0.0) v.toInt().toString() else v.toString()) + "%"
