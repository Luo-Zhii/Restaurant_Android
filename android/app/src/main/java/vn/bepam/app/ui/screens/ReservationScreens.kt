package vn.bepam.app.ui.screens

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.provider.CalendarContract
import android.widget.Toast
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.outlined.EventBusy
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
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
import vn.bepam.app.ui.components.*
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZoneOffset

private val VN = ZoneId.of("Asia/Ho_Chi_Minh")
fun todayVN(): LocalDate = LocalDate.now(VN)

/** Mở app Lịch để thêm lịch hẹn đặt bàn */
fun addToCalendar(context: Context, r: Reservation, restaurant: RestaurantInfo) {
    val start = runCatching { OffsetDateTime.parse(r.reserved_at).toInstant().toEpochMilli() }.getOrNull() ?: return
    val intent = Intent(Intent.ACTION_INSERT).setData(CalendarContract.Events.CONTENT_URI)
        .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, start)
        .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, start + r.duration_minutes * 60_000L)
        .putExtra(CalendarContract.Events.TITLE, "Đặt bàn ${restaurant.name} (${r.party_size} khách)")
        .putExtra(CalendarContract.Events.EVENT_LOCATION, restaurant.address.ifBlank { restaurant.name })
        .putExtra(CalendarContract.Events.DESCRIPTION, "Mã đặt bàn ${r.code}${r.table_code?.let { " · bàn $it" } ?: ""}" +
            (r.occasion.takeIf { it.isNotBlank() }?.let { " · $it" } ?: ""))
    try { context.startActivity(intent) }
    catch (_: ActivityNotFoundException) { Toast.makeText(context, "Máy chưa có ứng dụng Lịch", Toast.LENGTH_LONG).show() }
}

/** Chọn ngày + số khách + khu → lưới khung giờ trống */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun SlotPicker(
    date: LocalDate, onDate: (LocalDate) -> Unit,
    party: Int, onParty: (Int) -> Unit,
    area: String?, onArea: ((String?) -> Unit)?,
    slot: String?, onSlot: (String?) -> Unit,
    onAvailability: (Availability?) -> Unit = {},
) {
    var dateOpen by remember { mutableStateOf(false) }
    var avail by remember { mutableStateOf<Availability?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var loading by remember { mutableStateOf(false) }

    LaunchedEffect(date, party, area) {
        loading = true; error = null
        safe { availability(date.toString(), party, area) }
            .onSuccess { a -> avail = a; onAvailability(a); if (a.slots.none { it.time == slot && it.available }) onSlot(null) }
            .onFailure { error = it.message; onAvailability(null) }
        loading = false
    }

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        OutlinedCard(onClick = { dateOpen = true }, modifier = Modifier.fillMaxWidth()) {
            Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Rounded.CalendarMonth, null, tint = MaterialTheme.colorScheme.primary)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text("Ngày", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(dayLabel(date.toString()), style = MaterialTheme.typography.titleMedium)
                }
                Icon(Icons.Rounded.ExpandMore, null)
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Rounded.Groups, null, tint = MaterialTheme.colorScheme.primary)
            Spacer(Modifier.width(12.dp))
            Text("Số khách", Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
            FilledTonalIconButton({ if (party > 1) onParty(party - 1) }) { Icon(Icons.Rounded.Remove, "Bớt khách") }
            Text("$party", Modifier.width(40.dp), style = MaterialTheme.typography.titleLarge, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
            FilledTonalIconButton({ if (party < 30) onParty(party + 1) }) { Icon(Icons.Rounded.Add, "Thêm khách") }
        }
        if (onArea != null) {
            val areas = avail?.areas.orEmpty()
            if (areas.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(area == null, { onArea(null) }, { Text("Khu bất kỳ") })
                areas.forEach { a -> FilterChip(area == a, { onArea(a) }, { Text(a) }) }
            }
        }
        CourseHeader("Khung giờ")
        when {
            error != null -> Text(error!!, color = MaterialTheme.colorScheme.error)
            avail == null || loading -> LinearProgressIndicator(Modifier.fillMaxWidth())
            avail!!.slots.isEmpty() -> Text("Hôm nay đã hết giờ nhận đặt bàn — chọn ngày khác.", color = MaterialTheme.colorScheme.onSurfaceVariant)
            else -> FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                avail!!.slots.forEach { s ->
                    FilterChip(
                        selected = slot == s.time, enabled = s.available,
                        onClick = { onSlot(s.time) },
                        label = { Text(s.time) },
                        modifier = Modifier.heightIn(min = 44.dp),
                    )
                }
            }
        }
        if (avail?.slots?.let { it.isNotEmpty() && it.none { s -> s.available } } == true)
            Text("Các khung giờ đã kín. Bạn vẫn có thể vào danh sách chờ.", color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
    }

    if (dateOpen) {
        val today = todayVN()
        val state = rememberDatePickerState(
            initialSelectedDateMillis = date.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli(),
            selectableDates = object : SelectableDates {
                override fun isSelectableDate(utcTimeMillis: Long): Boolean {
                    val d = Instant.ofEpochMilli(utcTimeMillis).atZone(ZoneOffset.UTC).toLocalDate()
                    return !d.isBefore(today) && !d.isAfter(today.plusDays(60))
                }
            },
        )
        DatePickerDialog(
            onDismissRequest = { dateOpen = false },
            confirmButton = {
                TextButton({
                    state.selectedDateMillis?.let { onDate(Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate()) }
                    dateOpen = false
                }) { Text("Chọn") }
            },
            dismissButton = { TextButton({ dateOpen = false }) { Text("Huỷ") } },
        ) { DatePicker(state) }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun ReserveScreen(nav: NavHostController, asTab: Boolean = false) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val user by Session.user.collectAsStateWithLifecycle()
    val settings by Settings.value.collectAsStateWithLifecycle()
    var date by remember { mutableStateOf(todayVN()) }
    var party by remember { mutableIntStateOf(2) }
    var area by remember { mutableStateOf<String?>(null) }
    var slot by remember { mutableStateOf<String?>(null) }
    var avail by remember { mutableStateOf<Availability?>(null) }
    var occasion by remember { mutableStateOf("") }
    var requests by remember { mutableStateOf("") }
    var name by remember(user?.id) { mutableStateOf(user?.full_name.orEmpty()) }
    var phone by remember(user?.id) { mutableStateOf(user?.phone.orEmpty()) }
    var email by remember(user?.id) { mutableStateOf(user?.email.orEmpty()) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var done by remember { mutableStateOf<Reservation?>(null) }
    var payDeposit by remember { mutableStateOf<Reservation?>(null) }

    LaunchedEffect(Unit) { Settings.refresh() }
    val full = avail?.slots?.let { it.isNotEmpty() && it.none { s -> s.available } } == true
    val phoneOk = Regex("^[0-9+ ]{8,15}$").matches(phone.trim())

    fun submit(waitlist: Boolean) = scope.launch {
        busy = true; error = null
        val time = slot ?: avail?.slots?.firstOrNull()?.time
        if (time == null) { error = "Chọn khung giờ"; busy = false; return@launch }
        safe {
            reserve(ReservationReq(date.toString(), time, party, area, occasion, requests.trim(),
                name.trim(), phone.trim(), email.trim().ifBlank { null }, waitlist))
        }.onSuccess { done = it; Notifier.remember(it) }.onFailure { error = it.message }
        busy = false
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Đặt bàn") },
                navigationIcon = { if (!asTab) IconButton({ nav.popBackStack() }) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Quay lại") } },
                actions = { if (user != null) TextButton({ nav.navigate("reservations") }) { Text("Đặt bàn của tôi") } },
            )
        },
        bottomBar = {
            Surface(tonalElevation = 3.dp) {
                Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp)) {
                    error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
                    val ready = name.isNotBlank() && phoneOk && !busy
                    if (full) Button({ submit(true) }, Modifier.fillMaxWidth().heightIn(min = 52.dp), enabled = ready) { Text("Vào danh sách chờ") }
                    else Button({ submit(false) }, Modifier.fillMaxWidth().heightIn(min = 52.dp), enabled = ready && slot != null) {
                        Text(if (busy) "Đang giữ bàn…" else slot?.let { "Đặt bàn $party khách lúc $it" } ?: "Chọn khung giờ")
                    }
                }
            }
        },
    ) { pad ->
        Column(
            Modifier.padding(pad).fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp).imePadding(),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(settings.restaurant.name, style = MaterialTheme.typography.headlineSmall)
            Text("Mỗi bàn được giữ ${settings.reservation.duration_minutes / 60} giờ. Nhận đặt từ ${settings.reservation.open} đến ${settings.reservation.last_seating}.",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            SlotPicker(date, { date = it }, party, { party = it }, area, { area = it }, slot, { slot = it }, { avail = it })
            (avail?.deposit ?: 0).takeIf { it > 0 }?.let { dep ->
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                    Row(Modifier.padding(14.dp)) {
                        Icon(Icons.Rounded.Payments, null, tint = MaterialTheme.colorScheme.primary)
                        Spacer(Modifier.width(10.dp))
                        Column {
                            Text("Đặt cọc ${money(dep)}", style = MaterialTheme.typography.titleMedium)
                            Text("Nhóm từ ${settings.reservation.deposit_min_party} khách cần cọc ${money(settings.reservation.deposit_per_guest)}/khách. " +
                                "Sau khi đặt, chuyển khoản với nội dung là mã đặt bàn; bàn được giữ 24 giờ. Tiền cọc được trừ vào hoá đơn.",
                                style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
            CourseHeader("Dịp đặc biệt")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Labels.OCCASIONS.forEach { o -> FilterChip(occasion == o, { occasion = if (occasion == o) "" else o }, { Text(o) }) }
            }
            OutlinedTextField(requests, { requests = it.take(500) }, Modifier.fillMaxWidth(), minLines = 2,
                label = { Text("Yêu cầu đặc biệt") }, placeholder = { Text("Ghế trẻ em, bánh sinh nhật, bàn cạnh cửa sổ…") })
            CourseHeader("Thông tin liên hệ")
            OutlinedTextField(name, { name = it }, Modifier.fillMaxWidth(), label = { Text("Họ tên") }, singleLine = true)
            OutlinedTextField(phone, { phone = it }, Modifier.fillMaxWidth(), label = { Text("Số điện thoại") }, singleLine = true,
                isError = phone.isNotBlank() && !phoneOk, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone))
            OutlinedTextField(email, { email = it }, Modifier.fillMaxWidth(), label = { Text("Email (nhận xác nhận + file lịch)") }, singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email))
            if (user == null) Text("Đăng nhập để quản lý đặt bàn, đổi giờ hoặc huỷ trong app.", style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }

    payDeposit?.let { r -> VietQrSheet("Đặt cọc ${r.code}", "vietqr-${r.code}", { payDeposit = null }) { reservationVietQr(r.id) } }
    done?.let { r ->
        if (payDeposit == null) AlertDialog(
            onDismissRequest = {},
            icon = { Icon(Icons.Rounded.EventAvailable, null, tint = MaterialTheme.colorScheme.primary) },
            title = { Text(if (r.status == "waitlist") "Đã vào danh sách chờ" else "Đã giữ bàn") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Mã đặt bàn: ${r.code}", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
                    Text("${r.party_size} khách · ${timeOnly(r.reserved_at)} ${dateOnly(r.reserved_at)}" +
                        (r.table_code?.let { " · bàn $it (${r.table_area})" } ?: ""))
                    Text("Trạng thái: ${Labels.rsv(r.status)}")
                    if (r.deposit_amount > 0 && !r.deposit_paid) Text(
                        "Vui lòng chuyển cọc ${money(r.deposit_amount)} với nội dung \"${r.code}\". Nhân viên xác nhận xong, đặt bàn chuyển sang Đã xác nhận.",
                        style = MaterialTheme.typography.bodySmall)
                    if (r.deposit_amount > 0 && !r.deposit_paid) FilledTonalButton({ payDeposit = r }) {
                        Icon(Icons.Rounded.QrCode2, null); Spacer(Modifier.width(6.dp)); Text("Trả cọc bằng VietQR")
                    }
                }
            },
            confirmButton = {
                TextButton({
                    done = null
                    if (user != null) nav.navigate("reservations") { popUpTo("reserve") { inclusive = true } } else nav.popBackStack()
                }) { Text(if (user != null) "Xem đặt bàn của tôi" else "Xong") }
            },
            dismissButton = { if (r.status != "waitlist") TextButton({ addToCalendar(context, r, settings.restaurant) }) { Text("Thêm vào lịch") } },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MyReservationsScreen(nav: NavHostController) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val user by Session.user.collectAsStateWithLifecycle()
    val settings by Settings.value.collectAsStateWithLifecycle()
    var list by remember { mutableStateOf<List<Reservation>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    var changing by remember { mutableStateOf<Reservation?>(null) }
    var cancelling by remember { mutableStateOf<Reservation?>(null) }
    var paying by remember { mutableStateOf<Reservation?>(null) }

    LaunchedEffect(user?.id, reload) {
        if (user == null) return@LaunchedEffect
        safe { myReservations() }.onSuccess { list = it; error = null; it.forEach(Notifier::remember) }.onFailure { error = it.message }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Đặt bàn của tôi") },
                navigationIcon = { IconButton({ nav.popBackStack() }) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Quay lại") } },
            )
        },
        floatingActionButton = {
            ExtendedFloatingActionButton(onClick = { nav.navigate("reserve") }, icon = { Icon(Icons.Rounded.Add, null) }, text = { Text("Đặt bàn mới") })
        },
    ) { pad ->
        Box(Modifier.padding(pad).fillMaxSize()) {
            when {
                user == null -> Message("Đăng nhập để xem đặt bàn", null, Icons.Rounded.EventSeat, "Đăng nhập", { nav.navigate("auth") })
                list == null && error != null -> ErrorMessage(error!!, { reload++ })
                list == null -> Loading()
                list!!.isEmpty() -> Message("Chưa có đặt bàn nào", "Giữ chỗ trước cho buổi tối đặc biệt của bạn.", Icons.Outlined.EventBusy)
                else -> LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp, 16.dp, 16.dp, 96.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    items(list!!, key = { it.id }) { r ->
                        val active = r.status in listOf("pending", "confirmed", "waitlist")
                        Card {
                            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Column(Modifier.weight(1f)) {
                                        Text("${timeOnly(r.reserved_at)} · ${dateOnly(r.reserved_at)}", style = MaterialTheme.typography.titleLarge)
                                        Text("${r.party_size} khách" + (r.table_code?.let { " · bàn $it, ${r.table_area}" } ?: r.area_pref?.let { " · $it" } ?: ""),
                                            style = MaterialTheme.typography.bodyMedium)
                                    }
                                    StatusChip(Labels.rsv(r.status), orderColor(r.status))
                                }
                                Text("Mã ${r.code}" + (r.occasion.takeIf { it.isNotBlank() }?.let { " · $it" } ?: ""),
                                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                if (r.special_requests.isNotBlank()) Text(r.special_requests, style = MaterialTheme.typography.bodySmall)
                                if (r.deposit_amount > 0) Text(
                                    if (r.deposit_paid) "Đã nhận cọc ${money(r.deposit_amount)}"
                                    else "Chờ cọc ${money(r.deposit_amount)} — chuyển khoản nội dung \"${r.code}\"",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = if (r.deposit_paid) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.error,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                if (active && r.deposit_amount > 0 && !r.deposit_paid) Button({ paying = r }, Modifier.fillMaxWidth()) {
                                    Icon(Icons.Rounded.QrCode2, null); Spacer(Modifier.width(8.dp)); Text("Trả cọc VietQR · ${money(r.deposit_amount)}")
                                }
                                if (active) Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                    TextButton({ addToCalendar(context, r, settings.restaurant) }) { Text("Thêm vào lịch") }
                                    TextButton({ changing = r }) { Text("Đổi") }
                                    TextButton({ cancelling = r }) { Text("Huỷ", color = MaterialTheme.colorScheme.error) }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    paying?.let { r -> VietQrSheet("Đặt cọc ${r.code}", "vietqr-${r.code}", { paying = null }) { reservationVietQr(r.id) } }
    RequestNotificationPermission()

    changing?.let { r ->
        ChangeReservationDialog(r, { changing = null }) { date, time, party, done ->
            scope.launch {
                safe { changeReservation(r.id, ReservationPatch(date, time, party)) }
                    .onSuccess { changing = null; reload++; Toast.makeText(context, "Đã đổi sang $time", Toast.LENGTH_SHORT).show() }
                    .onFailure { Toast.makeText(context, it.message, Toast.LENGTH_LONG).show() }
                done()
            }
        }
    }
    cancelling?.let { r ->
        AlertDialog(
            onDismissRequest = { cancelling = null },
            title = { Text("Huỷ đặt bàn ${r.code}?") },
            text = { Text("${r.party_size} khách lúc ${timeOnly(r.reserved_at)} ${dateOnly(r.reserved_at)}. Tiền cọc (nếu có) theo chính sách hoàn cọc của nhà hàng.") },
            confirmButton = {
                TextButton({
                    cancelling = null
                    scope.launch {
                        safe { cancelReservation(r.id, ReasonReq("Khách huỷ trên app")) }
                            .onSuccess { reload++ }.onFailure { Toast.makeText(context, it.message, Toast.LENGTH_LONG).show() }
                    }
                }) { Text("Huỷ đặt bàn", color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton({ cancelling = null }) { Text("Giữ lại") } },
        )
    }
}

@Composable
private fun ChangeReservationDialog(r: Reservation, onDismiss: () -> Unit, onSave: (String, String, Int, () -> Unit) -> Unit) {
    val start = runCatching { OffsetDateTime.parse(r.reserved_at).atZoneSameInstant(VN) }.getOrNull()
    var date by remember { mutableStateOf(start?.toLocalDate() ?: todayVN()) }
    var party by remember { mutableIntStateOf(r.party_size) }
    var slot by remember { mutableStateOf<String?>(start?.toLocalTime()?.toString()?.take(5)) }
    var busy by remember { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        title = { Text("Đổi đặt bàn ${r.code}") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                SlotPicker(date, { date = it }, party, { party = it }, null, null, slot, { slot = it })
                Text("Chỉ đổi được trước giờ hẹn 2 tiếng.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        },
        confirmButton = {
            Button({ busy = true; onSave(date.toString(), slot!!, party) { busy = false } }, enabled = slot != null && !busy) {
                Text(if (busy) "Đang lưu…" else "Lưu")
            }
        },
        dismissButton = { TextButton(onDismiss, enabled = !busy) { Text("Thôi") } },
    )
}
