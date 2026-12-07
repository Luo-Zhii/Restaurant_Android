package vn.bepam.app.ui.screens

import android.widget.Toast
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.ReceiptLong
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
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

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MyOrdersScreen(nav: NavHostController) {
    val user by Session.user.collectAsStateWithLifecycle()
    var orders by remember { mutableStateOf<List<Order>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var refreshing by remember { mutableStateOf(false) }
    var reload by remember { mutableIntStateOf(0) }

    LaunchedEffect(user?.id, reload) {
        if (user == null) return@LaunchedEffect
        error = null
        safe { myOrders() }.onSuccess { orders = it; it.forEach(Notifier::remember) }.onFailure { error = it.message }
        refreshing = false
    }
    // Đơn đổi trạng thái (bếp bấm) → cập nhật ngay trong danh sách
    LaunchedEffect(Unit) {
        Realtime.orders.collect { o -> orders = orders?.map { if (it.id == o.id) o else it } }
    }

    Scaffold(topBar = { TopAppBar(title = { Text("Đơn của tôi") }) }) { pad ->
        Box(Modifier.padding(pad).fillMaxSize()) {
            when {
                user == null -> Message("Đăng nhập để xem lịch sử đơn", "Đơn gọi khi chưa đăng nhập vẫn theo dõi được ngay sau khi đặt.",
                    Icons.AutoMirrored.Outlined.ReceiptLong, "Đăng nhập", { nav.navigate("auth") })
                orders == null && error != null -> ErrorMessage(error!!, { reload++ })
                orders == null -> Loading()
                else -> PullToRefreshBox(refreshing, { refreshing = true; reload++ }) {
                    if (orders!!.isEmpty()) Message("Chưa có đơn nào", "Món ngon đang chờ bạn ở tab Thực đơn", Icons.AutoMirrored.Outlined.ReceiptLong)
                    else LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(orders!!, key = { it.id }) { o ->
                            Card(onClick = { nav.navigate("order/${o.id}") }) {
                                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Text(o.code, Modifier.weight(1f), style = MaterialTheme.typography.titleSmall)
                                        StatusChip(Labels.order(o.status), orderColor(o.status))
                                    }
                                    Text(o.items.filter { it.status != "cancelled" }.joinToString { "${it.qty}× ${it.name}" },
                                        style = MaterialTheme.typography.bodyMedium, maxLines = 2)
                                    Row {
                                        Text("${dateTime(o.created_at)}${o.table_code?.let { " · Bàn $it" } ?: ""}", Modifier.weight(1f),
                                            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        Text(money(o.total), fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

private val STEPS = listOf("pending" to "Đã gửi", "cooking" to "Đang nấu", "ready" to "Xong", "served" to "Đã phục vụ", "paid" to "Thanh toán")

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OrderScreen(nav: NavHostController, id: Int) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val user by Session.user.collectAsStateWithLifecycle()
    val live by Realtime.connected.collectAsStateWithLifecycle()
    val table by Cart.table.collectAsStateWithLifecycle()
    var order by remember { mutableStateOf<Order?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    var emailOpen by remember { mutableStateOf(false) }
    var confirmCancel by remember { mutableStateOf(false) }
    var qrOpen by remember { mutableStateOf(false) }

    LaunchedEffect(id, reload) {
        safe { order(id) }.onSuccess { order = it; error = null; Notifier.remember(it) }.onFailure { error = it.message }
    }
    // Giữ theo dõi cả khi rời màn để còn nhận thông báo "món đã xong" (khách vãng lai không có phòng user)
    LaunchedEffect(id) { Realtime.watch(id) }
    if (Session.user.value?.isStaff != true) RequestNotificationPermission()
    LaunchedEffect(id) {
        Realtime.orders.collect { o ->
            if (o.id == id) {
                if (order?.status != o.status && o.status == "ready")
                    Toast.makeText(context, "Món của quý khách đã sẵn sàng", Toast.LENGTH_LONG).show()
                if (order?.status != o.status && o.status == "paid")
                    Toast.makeText(context, "Cảm ơn quý khách! Mời đánh giá trải nghiệm.", Toast.LENGTH_LONG).show()
                order = o
            }
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(order?.code ?: "Đơn hàng") },
                navigationIcon = { IconButton({ if (!nav.popBackStack()) nav.navigate("menu") }) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Quay lại") } },
                actions = {
                    Icon(Icons.Rounded.Circle, if (live) "Đang cập nhật trực tiếp" else "Mất kết nối trực tiếp",
                        Modifier.size(10.dp), tint = if (live) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.outline)
                    IconButton({ reload++ }) { Icon(Icons.Rounded.Refresh, "Tải lại") }
                },
            )
        },
    ) { pad ->
        val o = order
        when {
            o == null && error != null -> ErrorMessage(error!!, { reload++ }, Modifier.padding(pad))
            o == null -> Loading(Modifier.padding(pad))
            else -> LazyColumn(Modifier.padding(pad).fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                item {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                        Column(Modifier.padding(16.dp).fillMaxWidth()) {
                            Text(Labels.order(o.status), style = MaterialTheme.typography.headlineSmall)
                            Text("${o.table_code?.let { "Bàn $it" } ?: "Mang về"} · ${dateTime(o.created_at)}", style = MaterialTheme.typography.bodyMedium)
                            if (o.status != "cancelled") {
                                Spacer(Modifier.height(12.dp))
                                val idx = STEPS.indexOfFirst { it.first == o.status }
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                    STEPS.forEachIndexed { i, (_, label) ->
                                        Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                                            LinearProgressIndicator(
                                                progress = { if (i <= idx) 1f else 0f }, Modifier.fillMaxWidth().height(6.dp),
                                                drawStopIndicator = {},
                                            )
                                            Text(label, style = MaterialTheme.typography.labelSmall, fontWeight = if (i == idx) FontWeight.Bold else null)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                if (o.allergy_alerts.isNotEmpty()) item {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer)) {
                        Row(Modifier.padding(14.dp)) {
                            Icon(Icons.Rounded.WarningAmber, null, tint = MaterialTheme.colorScheme.onErrorContainer)
                            Spacer(Modifier.width(10.dp))
                            Column {
                                Text("Lưu ý dị ứng", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onErrorContainer)
                                o.allergy_alerts.forEach { a ->
                                    Text("${a.name}: ${a.allergens.joinToString(", ")}", style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onErrorContainer)
                                }
                                Text("Nhà bếp đã được báo. Hãy nói với phục vụ nếu cần đổi món.", style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onErrorContainer)
                            }
                        }
                    }
                }
                if (o.occasion?.isNotBlank() == true || o.reservation_code != null) item {
                    Text(listOfNotNull(o.reservation_code?.let { "Đặt bàn $it" }, o.occasion?.takeIf { it.isNotBlank() }).joinToString(" · "),
                        style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.primary)
                }
                val byCourse = o.items.groupBy { it.course }
                Labels.COURSES.filter { byCourse.containsKey(it) }.forEach { c ->
                    val list = byCourse[c]!!
                    item(key = "c-$c") {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            CourseHeader(Labels.course(c), Modifier.weight(1f))
                            if (list.all { it.status == "held" }) StatusChip("Chờ lên món", orderColor("held"))
                        }
                    }
                    items(list, key = { it.id }) { it ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            NetImage(it.image_url, Modifier.size(48.dp), placeholderText = it.name)
                            Spacer(Modifier.width(12.dp))
                            Column(Modifier.weight(1f)) {
                                Text("${it.qty} × ${it.name}", style = MaterialTheme.typography.titleSmall)
                                if (it.options.isNotEmpty()) Text(it.options.joinToString(" · ") { o -> o.name }, style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                                if (it.note.isNotBlank()) Text(it.note, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            StatusChip(Labels.item(it.status), orderColor(it.status))
                        }
                        if (it.status == "cooking") LinearProgressIndicator(Modifier.fillMaxWidth().padding(top = 6.dp))
                    }
                }
                item {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer)) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            SumRow("Tạm tính", money(o.subtotal))
                            if (o.discount > 0) SumRow("Giảm giá${o.promo_code?.let { " ($it)" } ?: ""}", "-${money(o.discount)}")
                            if (o.service_charge > 0) SumRow("Phí phục vụ", money(o.service_charge))
                            if (o.vat > 0) SumRow("VAT", money(o.vat))
                            HorizontalDivider(Modifier.padding(vertical = 4.dp))
                            SumRow("Tổng cộng", money(o.total), bold = true)
                            if (o.tip > 0) SumRow("Tiền tip", money(o.tip))
                            if (o.paid_amount > 0 && o.status != "paid") {
                                SumRow("Đã thanh toán", money(o.paid_amount))
                                SumRow("Còn lại", money(o.remaining), bold = true)
                            }
                            if (o.points_earned > 0) Text("+${o.points_earned} điểm tích luỹ", color = MaterialTheme.colorScheme.secondary)
                        }
                    }
                }
                if (o.status == "paid") item {
                    Card(onClick = { nav.navigate("feedback/${o.id}") },
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text("Bữa tối của quý khách thế nào?", style = MaterialTheme.typography.titleMedium)
                                Text("Đánh giá đồ ăn, phục vụ, không gian — 30 giây", style = MaterialTheme.typography.bodySmall)
                            }
                            Icon(Icons.Rounded.RateReview, null, tint = MaterialTheme.colorScheme.primary)
                        }
                    }
                }
                val tbl = table
                if (tbl != null && o.table_id == tbl.second.id && o.status in listOf("pending", "cooking", "ready", "served")) item {
                    TableServicePanel(tbl.first, tbl.second.code)
                }
                val open = o.status in listOf("pending", "cooking", "ready", "served")
                val mine = o.customer_id == null || o.customer_id == user?.id
                val due = if (o.remaining > 0) o.remaining else if (o.paid_amount == 0) o.total else 0
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (o.status !in listOf("paid", "cancelled") && due > 0) Button({ qrOpen = true }, Modifier.fillMaxWidth().heightIn(min = 52.dp)) {
                            Icon(Icons.Rounded.QrCode2, null); Spacer(Modifier.width(8.dp)); Text("Thanh toán VietQR · ${money(due)}")
                        }
                        if (open && mine) Button({ Cart.startAddTo(o); nav.navigate("menu") { popUpTo("menu") { inclusive = true } } },
                            Modifier.fillMaxWidth()) { Icon(Icons.Rounded.AddCircleOutline, null); Spacer(Modifier.width(8.dp)); Text("Gọi thêm món") }
                        if (o.status == "pending" && user != null && o.customer_id == user?.id)
                            OutlinedButton({ confirmCancel = true }, Modifier.fillMaxWidth(),
                                colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error)) { Text("Huỷ đơn") }
                        if (user != null && o.customer_id == user?.id && o.status != "cancelled")
                            OutlinedButton({ emailOpen = true }, Modifier.fillMaxWidth()) {
                                Icon(Icons.Rounded.Email, null); Spacer(Modifier.width(8.dp)); Text("Gửi hoá đơn PDF qua email")
                            }
                    }
                }
            }
        }
    }

    if (qrOpen) order?.let { o -> VietQrSheet("Thanh toán đơn ${o.code}", "vietqr-${o.code}", { qrOpen = false }) { orderVietQr(o.id) } }

    if (confirmCancel) AlertDialog(
        onDismissRequest = { confirmCancel = false },
        title = { Text("Huỷ đơn này?") },
        text = { Text("Bếp chưa nhận đơn nên bạn có thể huỷ. Điểm đã dùng sẽ được hoàn lại.") },
        confirmButton = {
            TextButton({
                confirmCancel = false
                scope.launch {
                    safe { orderStatus(id, StatusReq("cancelled")) }.onSuccess { order = it }
                        .onFailure { Toast.makeText(context, it.message, Toast.LENGTH_LONG).show() }
                }
            }) { Text("Huỷ đơn", color = MaterialTheme.colorScheme.error) }
        },
        dismissButton = { TextButton({ confirmCancel = false }) { Text("Không") } },
    )

    if (emailOpen) EmailDialog(
        title = "Gửi hoá đơn",
        initial = user?.email.orEmpty(),
        onDismiss = { emailOpen = false },
    ) { email, done ->
        scope.launch {
            val r = safe { emailInvoice(id, EmailReq(email)) }
            val msg = r.fold({ if (it.ok) "Đã gửi hoá đơn tới $email" else (it.error ?: "Gửi thất bại") }, { it.message ?: "Lỗi" })
            done(); emailOpen = false
            Toast.makeText(context, msg, Toast.LENGTH_LONG).show()
        }
    }
}

@Composable
fun EmailDialog(title: String, initial: String, message: Boolean = false, onDismiss: () -> Unit, onSend: (String, () -> Unit) -> Unit) {
    EmailMessageDialog(title, initial, message, onDismiss) { e, _, done -> onSend(e, done) }
}

@Composable
fun EmailMessageDialog(title: String, initial: String, withMessage: Boolean, onDismiss: () -> Unit, onSend: (String, String, () -> Unit) -> Unit) {
    var email by remember { mutableStateOf(initial) }
    var text by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val valid = Regex("^\\S+@\\S+\\.\\S+$").matches(email.trim())
    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        title = { Text(title) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(email, { email = it }, label = { Text("Email nhận") }, singleLine = true, isError = email.isNotBlank() && !valid,
                    keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(keyboardType = androidx.compose.ui.text.input.KeyboardType.Email))
                if (withMessage) OutlinedTextField(text, { text = it }, label = { Text("Lời nhắn") }, minLines = 2)
            }
        },
        confirmButton = {
            Button(enabled = valid && !busy, onClick = { busy = true; onSend(email.trim(), text) { busy = false } }) {
                Text(if (busy) "Đang gửi…" else "Gửi")
            }
        },
        dismissButton = { TextButton(onDismiss, enabled = !busy) { Text("Huỷ") } },
    )
}

/** Đánh giá trải nghiệm sau bữa: đồ ăn / phục vụ / không gian (1–5 sao) + NPS 0–10 */
@OptIn(ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
fun FeedbackScreen(nav: NavHostController, orderId: Int) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var food by remember { mutableIntStateOf(5) }
    var service by remember { mutableIntStateOf(5) }
    var ambience by remember { mutableIntStateOf(5) }
    var nps by remember { mutableIntStateOf(-1) }
    var comment by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var done by remember { mutableStateOf(false) }

    Scaffold(topBar = {
        TopAppBar(title = { Text("Đánh giá trải nghiệm") },
            navigationIcon = { IconButton({ nav.popBackStack() }) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Quay lại") } })
    }) { pad ->
        if (done) {
            Message("Cảm ơn quý khách!", "Ý kiến của quý khách giúp Bếp Ấm phục vụ tốt hơn mỗi ngày.", Icons.Rounded.Favorite,
                "Về thực đơn", { nav.navigate("menu") { popUpTo("menu") { inclusive = true } } }, Modifier.padding(pad))
            return@Scaffold
        }
        Column(
            Modifier.padding(pad).fillMaxSize().verticalScroll(androidx.compose.foundation.rememberScrollState()).padding(20.dp).imePadding(),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text("Bữa ăn hôm nay của quý khách thế nào?", style = MaterialTheme.typography.headlineSmall)
            listOf(
                Triple("Món ăn", food) { v: Int -> food = v },
                Triple("Phục vụ", service) { v: Int -> service = v },
                Triple("Không gian", ambience) { v: Int -> ambience = v },
            ).forEach { (label, value, set) ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(label, Modifier.width(96.dp), style = MaterialTheme.typography.titleMedium)
                    StarPicker(value, set)
                }
            }
            CourseHeader("Khả năng giới thiệu Bếp Ấm cho bạn bè")
            Text("0 = chắc chắn không · 10 = chắc chắn có", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                (0..10).forEach { n ->
                    FilterChip(nps == n, { nps = n }, { Text("$n") }, modifier = Modifier.heightIn(min = 44.dp))
                }
            }
            OutlinedTextField(comment, { comment = it.take(1000) }, Modifier.fillMaxWidth(), label = { Text("Nhận xét thêm (tuỳ chọn)") }, minLines = 3)
            error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            Button(
                onClick = {
                    busy = true; error = null
                    scope.launch {
                        safe { feedback(FeedbackReq(orderId, food, service, ambience, nps, comment)) }
                            .onSuccess { r -> if (r.isSuccessful) done = true else error = "Gửi không thành công (${r.code()})" }
                            .onFailure { error = it.message }
                        busy = false
                    }
                },
                enabled = nps >= 0 && !busy, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
            ) { Text(if (nps < 0) "Chọn điểm 0–10 để gửi" else if (busy) "Đang gửi…" else "Gửi đánh giá") }
        }
    }
}
