package vn.bepam.app.ui.screens

import android.widget.Toast
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.outlined.*
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import kotlinx.coroutines.launch
import vn.bepam.app.data.*
import vn.bepam.app.goHome
import vn.bepam.app.ui.components.*

private val STAFF_TABS = listOf("Sơ đồ" to Icons.Rounded.TableRestaurant, "Đặt bàn" to Icons.Rounded.EventSeat, "Bếp" to Icons.Rounded.SoupKitchen, "Kho" to Icons.Rounded.Inventory, "Chấm công" to Icons.Rounded.Badge)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun StaffScreen(nav: NavHostController) {
    val scope = rememberCoroutineScope()
    val user by Session.user.collectAsStateWithLifecycle()
    var tab by rememberSaveable { mutableIntStateOf(0) }
    var openStocktake by remember { mutableStateOf<Int?>(null) }

    if (openStocktake != null) { StocktakeDetailScreen(openStocktake!!) { openStocktake = null }; return }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(user?.full_name ?: "Nhân viên", style = MaterialTheme.typography.titleMedium)
                        Text(user?.roleLabel ?: "", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                },
                actions = {
                    IconButton({ nav.navigate("faceqr/enroll") }) { Icon(Icons.Rounded.Face, "Đăng ký khuôn mặt") }
                    IconButton({ nav.navigate("faceqr/kiosk") }) { Icon(Icons.Rounded.CoPresent, "Máy chấm công") }
                    IconButton({ nav.navigate("settings") }) { Icon(Icons.Rounded.Settings, "Cài đặt") }
                    IconButton({ scope.launch { Session.signOut(); nav.goHome() } }) { Icon(Icons.AutoMirrored.Rounded.Logout, "Đăng xuất") }
                },
            )
        },
        bottomBar = {
            NavigationBar {
                STAFF_TABS.forEachIndexed { i, (label, icon) ->
                    NavigationBarItem(tab == i, { tab = i }, { Icon(icon, null) }, label = { Text(label) })
                }
            }
        },
    ) { pad ->
        Box(Modifier.padding(pad).fillMaxSize()) {
            when (tab) {
                0 -> FloorTab()
                1 -> TodayReservationsTab()
                2 -> KitchenTab()
                3 -> StockTab { openStocktake = it }
                else -> AttendanceTab { nav.navigate("faceqr/enroll") }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun KitchenTab() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var orders by remember { mutableStateOf<List<Order>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    var refreshing by remember { mutableStateOf(false) }

    LaunchedEffect(reload) {
        safe { activeOrders() }.onSuccess { orders = it; error = null }.onFailure { error = it.message }
        refreshing = false
    }
    // Đơn mới / đổi trạng thái từ màn bếp web hoặc máy khác
    LaunchedEffect(Unit) {
        Realtime.connect()
        Realtime.orders.collect { o ->
            val list = orders.orEmpty()
            val active = o.status in listOf("pending", "cooking", "ready", "served")
            orders = when {
                list.none { it.id == o.id } && active -> list + o
                !active -> list.filterNot { it.id == o.id }
                else -> list.map { if (it.id == o.id) o else it }
            }
        }
    }

    fun act(block: suspend BepAmApi.() -> Unit) = scope.launch {
        safe(block).onSuccess { reload++ }.onFailure { Toast.makeText(context, it.message, Toast.LENGTH_LONG).show() }
    }

    when {
        orders == null && error != null -> ErrorMessage(error!!, { reload++ })
        orders == null -> Loading()
        else -> PullToRefreshBox(refreshing, { refreshing = true; reload++ }) {
            if (orders!!.isEmpty()) Message("Không có đơn đang chờ", "Đơn mới sẽ hiện ngay khi khách đặt.", Icons.Outlined.RoomService)
            else LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(orders!!, key = { it.id }) { o ->
                    Card {
                        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text("${o.table_code?.let { "Bàn $it" } ?: "Mang về"} · ${o.code}", style = MaterialTheme.typography.titleSmall)
                                    Text(timeOnly(o.created_at) + (o.customer_name?.let { " · $it" } ?: ""), style = MaterialTheme.typography.bodySmall)
                                }
                                StatusChip(Labels.order(o.status), orderColor(o.status))
                            }
                            if (o.note.isNotBlank()) Text("Ghi chú: ${o.note}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                            o.items.filter { it.status != "cancelled" }.forEach { it ->
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Column(Modifier.weight(1f)) {
                                        Text("${it.qty} × ${it.name}", fontWeight = FontWeight.SemiBold)
                                        if (it.note.isNotBlank()) Text(it.note, style = MaterialTheme.typography.bodySmall)
                                    }
                                    val next = when (it.status) { "pending" -> "cooking"; "cooking" -> "done"; else -> null }
                                    if (next != null) FilledTonalButton({ act { itemStatus(it.id, StatusReq(next)) } }, contentPadding = PaddingValues(horizontal = 12.dp)) {
                                        Text(if (next == "cooking") "Nấu" else "Xong")
                                    } else StatusChip(Labels.item(it.status), orderColor(it.status))
                                }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                when (o.status) {
                                    "pending" -> Button({ act { orderStatus(o.id, StatusReq("cooking")) } }) { Text("Nhận & nấu tất cả") }
                                    "cooking" -> Button({ act { orderStatus(o.id, StatusReq("ready")) } }) { Text("Xong tất cả") }
                                    "ready" -> Button({ act { orderStatus(o.id, StatusReq("served")) } }) { Text("Đã mang ra bàn") }
                                    else -> Text("Chờ thu ngân thanh toán · ${money(o.total)}", style = MaterialTheme.typography.bodySmall)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun StocktakeTab(onOpen: (Int) -> Unit) {
    var list by remember { mutableStateOf<List<Stocktake>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    LaunchedEffect(reload) { safe { stocktakes() }.onSuccess { list = it; error = null }.onFailure { error = it.message } }
    when {
        list == null && error != null -> ErrorMessage(error!!, { reload++ })
        list == null -> Loading()
        list!!.isEmpty() -> Message("Chưa có phiếu kiểm kê", "Quản lý tạo phiếu trên web, nhân viên nhập số đếm tại đây.", Icons.Outlined.Inventory2)
        else -> LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(list!!, key = { it.id }) { st ->
                Card(onClick = { onOpen(st.id) }) {
                    Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(st.code, style = MaterialTheme.typography.titleSmall)
                            Text("Đã đếm ${st.counted}/${st.line_count} · lệch ${st.diffs} · ${dateTime(st.created_at)}", style = MaterialTheme.typography.bodySmall)
                            if (st.counted < st.line_count && st.status == "draft")
                                LinearProgressIndicator({ st.counted.toFloat() / maxOf(1, st.line_count) }, Modifier.fillMaxWidth().padding(top = 6.dp))
                        }
                        Spacer(Modifier.width(8.dp))
                        StatusChip(if (st.status == "draft") "Đang đếm" else "Đã ghi sổ",
                            if (st.status == "draft") MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.secondary)
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun StocktakeDetailScreen(id: Int, onBack: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var st by remember { mutableStateOf<StocktakeDetail?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var query by remember { mutableStateOf("") }
    val input = remember { mutableStateMapOf<Int, String>() }
    var saving by remember { mutableStateOf(false) }

    LaunchedEffect(id) {
        safe { stocktake(id) }.onSuccess { d ->
            st = d
            d.lines.forEach { l -> l.counted_qty?.let { input[l.material_id] = qty(it) } }
        }.onFailure { error = it.message }
    }
    val editable = st?.status == "draft"
    val dirty = st?.lines?.count { l -> input[l.material_id]?.let { it.toDoubleOrNull() != l.counted_qty } == true } ?: 0

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(st?.code ?: "Kiểm kê") },
                navigationIcon = { IconButton(onBack) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Quay lại") } },
            )
        },
        bottomBar = {
            if (editable) Surface(tonalElevation = 3.dp) {
                Button(
                    enabled = dirty > 0 && !saving,
                    onClick = {
                        saving = true
                        val lines = st!!.lines.mapNotNull { l -> input[l.material_id]?.replace(',', '.')?.toDoubleOrNull()?.takeIf { it >= 0 }?.let { CountLine(l.material_id, it) } }
                        scope.launch {
                            safe { saveCounts(id, CountsReq(lines)) }
                                .onSuccess { Toast.makeText(context, "Đã lưu ${lines.size} dòng đếm", Toast.LENGTH_SHORT).show(); st = safe { stocktake(id) }.getOrNull() ?: st }
                                .onFailure { Toast.makeText(context, it.message, Toast.LENGTH_LONG).show() }
                            saving = false
                        }
                    },
                    modifier = Modifier.fillMaxWidth().padding(16.dp).heightIn(min = 52.dp),
                ) { Text(if (saving) "Đang lưu…" else "Lưu số đếm ($dirty thay đổi)") }
            }
        },
    ) { pad ->
        val d = st
        when {
            d == null && error != null -> Message("Lỗi", error, Icons.Outlined.CloudOff, modifier = Modifier.padding(pad))
            d == null -> Loading(Modifier.padding(pad))
            else -> LazyColumn(Modifier.padding(pad).fillMaxSize().imePadding(), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                item {
                    OutlinedTextField(query, { query = it }, Modifier.fillMaxWidth(), placeholder = { Text("Lọc NVL") },
                        leadingIcon = { Icon(Icons.Rounded.Search, null) }, singleLine = true)
                }
                val q = query.trim().lowercase()
                items(d.lines.filter { q.isEmpty() || it.name.lowercase().contains(q) || it.code.lowercase().contains(q) }, key = { it.material_id }) { l ->
                    val v = input[l.material_id].orEmpty()
                    val diff = v.replace(',', '.').toDoubleOrNull()?.minus(l.system_qty)
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(l.name, style = MaterialTheme.typography.titleSmall)
                            Text("${l.code} · sổ: ${qty(l.system_qty)} ${l.unit}", style = MaterialTheme.typography.bodySmall)
                            if (diff != null && kotlin.math.abs(diff) > 0.0005)
                                Text("Lệch ${if (diff > 0) "+" else ""}${qty(diff)} ${l.unit}", style = MaterialTheme.typography.labelSmall,
                                    color = if (diff < 0) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.secondary)
                        }
                        OutlinedTextField(
                            v, { input[l.material_id] = it.filter { c -> c.isDigit() || c == '.' || c == ',' } },
                            Modifier.width(110.dp), enabled = editable, singleLine = true,
                            label = { Text("Thực tế") }, suffix = { Text(l.unit, style = MaterialTheme.typography.labelSmall) },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun LowStockTab() {
    var list by remember { mutableStateOf<List<Material>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    LaunchedEffect(reload) { safe { materials(low = "1") }.onSuccess { list = it; error = null }.onFailure { error = it.message } }
    when {
        list == null && error != null -> ErrorMessage(error!!, { reload++ })
        list == null -> Loading()
        list!!.isEmpty() -> Message("Kho đủ hàng", "Không có NVL nào dưới mức tối thiểu.", Icons.Outlined.Verified)
        else -> LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            item { Text("${list!!.size} NVL dưới mức tối thiểu — báo quản lý đặt hàng", style = MaterialTheme.typography.bodyMedium) }
            items(list!!, key = { it.id }) { m ->
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer)) {
                    Column(Modifier.padding(12.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(m.name, Modifier.weight(1f), style = MaterialTheme.typography.titleSmall)
                            Text("${qty(m.stock)} / ${qty(m.min_stock)} ${m.unit}", color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.Bold)
                        }
                        LinearProgressIndicator({ (m.stock / maxOf(m.min_stock, 0.001)).toFloat().coerceIn(0f, 1f) }, Modifier.fillMaxWidth().padding(vertical = 6.dp),
                            color = MaterialTheme.colorScheme.error)
                        Text("${m.code}${m.supplier_name?.let { " · NCC: $it" } ?: ""}", style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
    }
}

@Composable
private fun AttendanceTab(onEnroll: () -> Unit) {
    var list by remember { mutableStateOf<List<Attendance>?>(null) }
    var face by remember { mutableStateOf<FaceStatus?>(null) }
    LaunchedEffect(Unit) { safe { faceStatus() }.onSuccess { face = it } }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    LaunchedEffect(reload) { safe { myAttendance() }.onSuccess { list = it; error = null }.onFailure { error = it.message } }
    when {
        list == null && error != null -> ErrorMessage(error!!, { reload++ })
        list == null -> Loading()
        list!!.isEmpty() -> Message("Chưa có lượt chấm công", "Dùng máy chấm công (mặt + thẻ QR) để vào ca.", Icons.Outlined.Badge)
        else -> LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            val total = list!!.sumOf { it.hours ?: 0.0 }
            item { FaceStatusCard(face, onEnroll) }
            item {
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer)) {
                    Row(Modifier.padding(16.dp).fillMaxWidth()) {
                        Column(Modifier.weight(1f)) { Text("${list!!.size}", style = MaterialTheme.typography.headlineSmall); Text("lượt chấm công") }
                        Column(Modifier.weight(1f)) { Text("%.1f".format(total), style = MaterialTheme.typography.headlineSmall); Text("giờ làm") }
                    }
                }
            }
            items(list!!, key = { it.id }) { a ->
                ListItem(
                    headlineContent = { Text(dateOnly(a.check_in)) },
                    supportingContent = { Text("Vào ${timeOnly(a.check_in)} · Ra ${a.check_out?.let { timeOnly(it) } ?: "đang trong ca"}") },
                    trailingContent = { Text("%.1f giờ".format(a.hours ?: 0.0), fontWeight = FontWeight.SemiBold) },
                    leadingContent = {
                        Icon(if (a.check_out == null) Icons.Rounded.Timelapse else Icons.Rounded.EventAvailable, null,
                            tint = if (a.check_out == null) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.secondary)
                    },
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun StockTab(onOpen: (Int) -> Unit) {
    var sub by rememberSaveable { mutableIntStateOf(0) }
    Column(Modifier.fillMaxSize()) {
        SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp)) {
            listOf("Kiểm kê", "NVL sắp hết").forEachIndexed { i, label ->
                SegmentedButton(sub == i, { sub = i }, SegmentedButtonDefaults.itemShape(i, 2)) { Text(label) }
            }
        }
        Box(Modifier.weight(1f)) { if (sub == 0) StocktakeTab(onOpen) else LowStockTab() }
    }
}

@Composable
private fun floorColor(state: String) = when (state) {
    "bill" -> MaterialTheme.colorScheme.error
    "seated" -> MaterialTheme.colorScheme.primary
    "reserved" -> MaterialTheme.colorScheme.tertiary
    else -> MaterialTheme.colorScheme.outline
}
private fun floorLabel(state: String) = when (state) {
    "bill" -> "Xin thanh toán"; "seated" -> "Có khách"; "reserved" -> "Sắp có khách đặt"; else -> "Trống"
}

/** Sơ đồ bàn theo khu: màu theo trạng thái, yêu cầu phục vụ (chạm = đã xử lý), nút Lên món course đang giữ */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun FloorTab() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var floor by remember { mutableStateOf<Floor?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    var refreshing by remember { mutableStateOf(false) }

    LaunchedEffect(reload) {
        safe { floor() }.onSuccess { floor = it; error = null }.onFailure { error = it.message }
        refreshing = false
    }
    LaunchedEffect(Unit) {
        Realtime.connect()
        Realtime.events.collect { ev -> if (ev.startsWith("service") || ev.startsWith("order") || ev.startsWith("reservation")) reload++ }
    }
    fun act(block: suspend BepAmApi.() -> Unit) = scope.launch {
        safe(block).onSuccess { reload++ }.onFailure { Toast.makeText(context, it.message, Toast.LENGTH_LONG).show() }
    }

    val f = floor
    when {
        f == null && error != null -> ErrorMessage(error!!, { reload++ })
        f == null -> Loading()
        else -> PullToRefreshBox(refreshing, { refreshing = true; reload++ }) {
            LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                item {
                    val counts = f.tables.groupingBy { it.state }.eachCount()
                    val reqs = f.tables.sumOf { it.requests.size }
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("free", "reserved", "seated", "bill").forEach { st ->
                            StatusChip("${floorLabel(st)}: ${counts[st] ?: 0}", floorColor(st))
                        }
                        if (reqs > 0) StatusChip("$reqs yêu cầu đang chờ", MaterialTheme.colorScheme.error)
                    }
                }
                f.areas.forEach { area ->
                    item(key = "a-$area") { CourseHeader(area) }
                    item(key = "g-$area") {
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp),
                            maxItemsInEachRow = 2) {
                            f.tables.filter { it.area == area }.forEach { t -> FloorCard(t, Modifier.weight(1f)) { b -> act(b) } }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FloorCard(t: FloorTable, modifier: Modifier, act: (suspend BepAmApi.() -> Unit) -> Unit) {
    val color = floorColor(t.state)
    OutlinedCard(modifier, border = androidx.compose.foundation.BorderStroke(if (t.state == "free") 1.dp else 2.dp, color)) {
        Column(Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(t.code, style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                if (t.vip == true) VipBadge()
                Spacer(Modifier.width(4.dp))
                Text("${t.seats} chỗ", style = MaterialTheme.typography.labelSmall)
            }
            Text(floorLabel(t.state), color = color, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
            if (t.order_code != null) Text("${t.order_code} · ${t.guests ?: 1} khách · ${money(t.order_total ?: 0)}",
                style = MaterialTheme.typography.bodySmall)
            t.customer_name?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
            if (t.next_rsv_code != null && t.order_id == null) Text(
                "${timeOnly(t.next_rsv_at)} · ${t.next_rsv_name} (${t.next_rsv_party})" + (t.next_rsv_occasion?.takeIf { it.isNotBlank() }?.let { " · $it" } ?: ""),
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.tertiary)
            t.requests.forEach { r ->
                AssistChip(
                    onClick = { act { doneServiceRequest(r.id) } },
                    label = { Text("${Labels.service(r.kind)} · ${timeOnly(r.created_at)}") },
                    leadingIcon = { Icon(Icons.Rounded.NotificationsActive, null, Modifier.size(16.dp)) },
                    colors = AssistChipDefaults.assistChipColors(containerColor = MaterialTheme.colorScheme.errorContainer,
                        labelColor = MaterialTheme.colorScheme.onErrorContainer),
                )
            }
            if (t.held_items > 0 && t.order_id != null) FilledTonalButton({ act { fire(t.order_id) } }, Modifier.fillMaxWidth()) {
                Text("Lên món (${t.held_items})")
            }
        }
    }
}

/** Sổ đặt bàn theo ngày: nhận bàn / không đến / gọi khách */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TodayReservationsTab() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var day by rememberSaveable { mutableStateOf(todayVN().toString()) }
    var list by remember { mutableStateOf<List<Reservation>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }

    LaunchedEffect(day, reload) {
        safe { reservationsOn(day) }.onSuccess { list = it; error = null }.onFailure { error = it.message }
    }
    LaunchedEffect(Unit) { Realtime.events.collect { if (it.startsWith("reservation")) reload++ } }
    fun act(block: suspend BepAmApi.() -> Unit) = scope.launch {
        safe(block).onSuccess { reload++ }.onFailure { Toast.makeText(context, it.message, Toast.LENGTH_LONG).show() }
    }

    Column(Modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton({ day = java.time.LocalDate.parse(day).minusDays(1).toString() }) { Icon(Icons.Rounded.ChevronLeft, "Ngày trước") }
            Text(dayLabel(day), Modifier.weight(1f), style = MaterialTheme.typography.titleMedium, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
            IconButton({ day = java.time.LocalDate.parse(day).plusDays(1).toString() }) { Icon(Icons.Rounded.ChevronRight, "Ngày sau") }
        }
        when {
            list == null && error != null -> ErrorMessage(error!!, { reload++ })
            list == null -> Loading()
            list!!.isEmpty() -> Message("Không có đặt bàn", "Ngày này chưa có khách đặt trước.", Icons.Outlined.EventAvailable)
            else -> LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                item {
                    val active = list!!.filter { it.status in listOf("pending", "confirmed", "seated") }
                    Text("${active.size} lượt · ${active.sumOf { it.party_size }} khách", style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                items(list!!, key = { it.id }) { r ->
                    Card {
                        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(timeOnly(r.reserved_at), style = MaterialTheme.typography.titleLarge)
                                Spacer(Modifier.width(10.dp))
                                Column(Modifier.weight(1f)) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Text(r.guest_name, style = MaterialTheme.typography.titleSmall)
                                        if (r.vip == true) { Spacer(Modifier.width(4.dp)); VipBadge() }
                                    }
                                    Text("${r.party_size} khách · ${r.table_code?.let { "bàn $it" } ?: "chưa xếp bàn"}" +
                                        (if (r.visits > 0) " · đã đến ${r.visits} lần" else " · khách mới"), style = MaterialTheme.typography.bodySmall)
                                }
                                StatusChip(Labels.rsv(r.status), orderColor(r.status))
                            }
                            if (r.occasion.isNotBlank()) Text("🎉 ${r.occasion}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
                            if (!r.allergies.isNullOrBlank()) Text("⚠ Dị ứng: ${r.allergies}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                            if (r.special_requests.isNotBlank()) Text(r.special_requests, style = MaterialTheme.typography.bodySmall)
                            if (r.deposit_amount > 0) Text(if (r.deposit_paid) "Đã cọc ${money(r.deposit_amount)}" else "Chưa cọc ${money(r.deposit_amount)}",
                                style = MaterialTheme.typography.labelMedium,
                                color = if (r.deposit_paid) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.error)
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                if (r.status in listOf("pending", "confirmed", "waitlist") && r.table_code != null)
                                    Button({ act { seatReservation(r.id) } }) { Text("Nhận bàn") }
                                if (r.status in listOf("pending", "confirmed"))
                                    OutlinedButton({ act { noShow(r.id) } }) { Text("Không đến") }
                                IconButton({
                                    runCatching { context.startActivity(android.content.Intent(android.content.Intent.ACTION_DIAL, android.net.Uri.parse("tel:${r.guest_phone}"))) }
                                }) { Icon(Icons.Rounded.Call, "Gọi ${r.guest_phone}") }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun FaceStatusCard(face: FaceStatus?, onEnroll: () -> Unit) {
    Card(onClick = onEnroll) {
        Row(Modifier.padding(14.dp).fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Icon(if (face?.enrolled == true) Icons.Rounded.VerifiedUser else Icons.Rounded.Face, null,
                tint = if (face?.enrolled == true) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.primary)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(if (face?.enrolled == true) "Đã đăng ký khuôn mặt" else "Chưa đăng ký khuôn mặt", style = MaterialTheme.typography.titleSmall)
                Text(
                    if (face?.enrolled == true) "MobileFaceNet · ${face.enrolled_at?.let { dateTime(it) } ?: ""} — chạm để quét lại"
                    else "Đăng ký để chấm công chỉ bằng khuôn mặt, không cần thẻ",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            Icon(Icons.Rounded.ChevronRight, null)
        }
    }
}
