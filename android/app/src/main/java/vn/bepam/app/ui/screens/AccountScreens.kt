package vn.bepam.app.ui.screens

import android.widget.Toast
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import kotlinx.coroutines.launch
import vn.bepam.app.camera.QrAnalyzer
import vn.bepam.app.camera.CameraPreview
import vn.bepam.app.camera.WithCameraPermission
import vn.bepam.app.data.*
import vn.bepam.app.goHome
import vn.bepam.app.tableToken
import vn.bepam.app.ui.components.*

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AuthScreen(nav: NavHostController) {
    val scope = rememberCoroutineScope()
    var register by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun submit() = scope.launch {
        busy = true; error = null
        val r = if (register) safe { register(RegisterReq(name.trim(), email.trim(), phone.ifBlank { null }, password)) }
        else safe { login(LoginReq(email.trim(), password)) }
        busy = false
        r.onSuccess { Session.signIn(it); nav.goHome() }.onFailure { error = it.message }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(if (register) "Tạo tài khoản" else "Đăng nhập") },
                navigationIcon = { IconButton({ nav.popBackStack() }) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Quay lại") } },
                actions = { IconButton({ nav.navigate("settings") }) { Icon(Icons.Rounded.Settings, "Cài đặt server") } },
            )
        },
    ) { pad ->
        Column(
            Modifier.padding(pad).fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp).imePadding(),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("Bếp Ấm", style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.primary)
            Text(if (register) "Tích điểm mỗi bữa ăn, theo dõi đơn mọi lúc." else "Chào mừng bạn quay lại!",
                color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (register) OutlinedTextField(name, { name = it }, Modifier.fillMaxWidth(), label = { Text("Họ tên") }, singleLine = true)
            OutlinedTextField(email, { email = it }, Modifier.fillMaxWidth(), label = { Text("Email") }, singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email))
            if (register) OutlinedTextField(phone, { phone = it }, Modifier.fillMaxWidth(), label = { Text("Số điện thoại (tuỳ chọn)") },
                singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone))
            OutlinedTextField(password, { password = it }, Modifier.fillMaxWidth(), label = { Text("Mật khẩu") }, singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                supportingText = { if (register) Text("Ít nhất 6 ký tự") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password))
            error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            Button({ submit() }, Modifier.fillMaxWidth().heightIn(min = 52.dp),
                enabled = !busy && email.isNotBlank() && password.length >= (if (register) 6 else 1) && (!register || name.isNotBlank())) {
                if (busy) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp) else Text(if (register) "Đăng ký" else "Đăng nhập")
            }
            TextButton({ register = !register; error = null }, Modifier.align(Alignment.CenterHorizontally)) {
                Text(if (register) "Đã có tài khoản? Đăng nhập" else "Chưa có tài khoản? Đăng ký")
            }
            HorizontalDivider()
            Text("Dành cho nhân viên", style = MaterialTheme.typography.titleSmall)
            OutlinedButton({ nav.navigate("faceqr/login") }, Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                Icon(Icons.Rounded.Face, null); Spacer(Modifier.width(8.dp)); Text("Đăng nhập bằng khuôn mặt + thẻ QR")
            }
            OutlinedButton({ nav.navigate("faceqr/kiosk") }, Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                Icon(Icons.Rounded.CoPresent, null); Spacer(Modifier.width(8.dp)); Text("Mở máy chấm công")
            }
            Text("Tài khoản demo: khach@bepam.vn / 123456 · nhân viên dùng thẻ NV-BEP-DEMO",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileScreen(nav: NavHostController) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val user by Session.user.collectAsStateWithLifecycle()
    var edit by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) { if (Session.token.value != null) safe { me() }.onSuccess { Session.setUser(it) } }

    Scaffold(topBar = {
        TopAppBar(title = { Text("Tài khoản") }, actions = { IconButton({ nav.navigate("settings") }) { Icon(Icons.Rounded.Settings, "Cài đặt") } })
    }) { pad ->
        Column(Modifier.padding(pad).fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            val u = user
            if (u == null) {
                Message("Bạn chưa đăng nhập", "Đăng nhập để tích điểm, xem lịch sử đơn và lưu album ảnh.", Icons.Rounded.AccountCircle,
                    "Đăng nhập / Đăng ký", { nav.navigate("auth") })
                return@Column
            }
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                Row(Modifier.padding(16.dp).fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    NetImage(u.face_photo_url, Modifier.size(56.dp), corner = 28.dp, placeholderText = u.full_name.substringAfterLast(' '))
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(u.full_name, style = MaterialTheme.typography.titleMedium)
                            if (u.vip) { Spacer(Modifier.width(6.dp)); VipBadge() }
                        }
                        Text("${u.roleLabel}${u.email?.let { " · $it" } ?: ""}", style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
            if (!u.isStaff) Card {
                Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.Loyalty, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(36.dp))
                    Spacer(Modifier.width(12.dp))
                    Column {
                        Text("${u.points} điểm", style = MaterialTheme.typography.headlineSmall)
                        Text("= ${money(u.points * 1000)} khi thanh toán · 10.000 đ được 1 điểm", style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
            if (u.isStaff) Button({ nav.navigate("staff") }, Modifier.fillMaxWidth()) { Text("Vào màn nhân viên") }
            BiometricToggle()
            if (!u.isStaff) OutlinedButton({ nav.navigate("reservations") }, Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                Icon(Icons.Rounded.EventSeat, null); Spacer(Modifier.width(8.dp)); Text("Đặt bàn của tôi")
            }
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer)) {
                Column(Modifier.padding(vertical = 4.dp)) {
                    ListItem(headlineContent = { Text("Số điện thoại") }, supportingContent = { Text(u.phone ?: "Chưa có") },
                        leadingContent = { Icon(Icons.Rounded.Phone, null) },
                        trailingContent = { TextButton({ edit = true }) { Text("Sửa hồ sơ") } })
                    ListItem(headlineContent = { Text("Sinh nhật") },
                        supportingContent = { Text(u.birthday?.let { birthdayText(it) } ?: "Chưa khai — nhận quà sinh nhật từ nhà hàng") },
                        leadingContent = { Icon(Icons.Rounded.Cake, null) })
                    ListItem(headlineContent = { Text("Dị ứng thực phẩm") },
                        supportingContent = { Text(u.allergies.ifBlank { "Không có" }) },
                        leadingContent = { Icon(Icons.Rounded.HealthAndSafety, null) })
                    ListItem(headlineContent = { Text("Sở thích") },
                        supportingContent = { Text(u.preferences.ifBlank { "Chưa khai (ví dụ: bàn cạnh cửa sổ, ít cay, vang đỏ)" }) },
                        leadingContent = { Icon(Icons.Rounded.Favorite, null) })
                }
            }
            ListItem(headlineContent = { Text("Album ảnh") }, leadingContent = { Icon(Icons.Rounded.PhotoLibrary, null) },
                modifier = Modifier.fillMaxWidth(), trailingContent = { TextButton({ nav.navigate("album") }) { Text("Mở") } })
            OutlinedButton({ scope.launch { Session.signOut(); Toast.makeText(context, "Đã đăng xuất", Toast.LENGTH_SHORT).show(); nav.goHome() } },
                Modifier.fillMaxWidth()) { Icon(Icons.AutoMirrored.Rounded.Logout, null); Spacer(Modifier.width(8.dp)); Text("Đăng xuất") }
            if (edit) EditProfileDialog(u) { edit = false }
        }
    }
}

fun birthdayText(iso: String): String = runCatching {
    java.time.LocalDate.parse(iso.take(10)).format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy"))
}.getOrDefault(iso)

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun EditProfileDialog(u: User, onClose: () -> Unit) {
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf(u.full_name) }
    var phone by remember { mutableStateOf(u.phone.orEmpty()) }
    var pw by remember { mutableStateOf("") }
    var birthday by remember { mutableStateOf(u.birthday?.take(10)) }
    val allergies = remember { mutableStateListOf<String>().apply { addAll(u.allergyList) } }
    var otherAllergy by remember { mutableStateOf("") }
    var prefs by remember { mutableStateOf(u.preferences) }
    var err by remember { mutableStateOf<String?>(null) }
    var dateOpen by remember { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text("Hồ sơ của tôi") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(name, { name = it }, label = { Text("Họ tên") }, singleLine = true)
                OutlinedTextField(phone, { phone = it }, label = { Text("Số điện thoại") }, singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone))
                if (!u.isStaff) {
                    OutlinedButton({ dateOpen = true }, Modifier.fillMaxWidth()) {
                        Icon(Icons.Rounded.Cake, null); Spacer(Modifier.width(8.dp))
                        Text(birthday?.let { "Sinh nhật: ${birthdayText(it)}" } ?: "Chọn ngày sinh")
                    }
                    Text("Dị ứng", style = MaterialTheme.typography.labelLarge)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        (Labels.COMMON_ALLERGENS + allergies.filter { it !in Labels.COMMON_ALLERGENS }).distinct().forEach { a ->
                            FilterChip(a in allergies, { if (a in allergies) allergies.remove(a) else allergies.add(a) }, { Text(a) })
                        }
                    }
                    OutlinedTextField(otherAllergy, { otherAllergy = it }, label = { Text("Dị ứng khác") }, singleLine = true,
                        trailingIcon = {
                            if (otherAllergy.isNotBlank()) IconButton({ allergies.add(otherAllergy.trim().lowercase()); otherAllergy = "" }) {
                                Icon(Icons.Rounded.Add, "Thêm")
                            }
                        })
                    OutlinedTextField(prefs, { prefs = it.take(300) }, label = { Text("Sở thích") }, minLines = 2,
                        placeholder = { Text("Bàn cạnh cửa sổ, bò chín vừa, vang đỏ…") })
                }
                OutlinedTextField(pw, { pw = it }, label = { Text("Mật khẩu mới (để trống nếu giữ)") }, singleLine = true,
                    visualTransformation = PasswordVisualTransformation())
                err?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        },
        confirmButton = {
            Button({
                if (pw.isNotEmpty() && pw.length < 6) { err = "Mật khẩu từ 6 ký tự"; return@Button }
                scope.launch {
                    safe {
                        updateMe(UpdateMeReq(name.trim(), phone.trim(), pw.ifBlank { null },
                            birthday = birthday, allergies = if (u.isStaff) null else allergies.joinToString(", "),
                            preferences = if (u.isStaff) null else prefs.trim()))
                    }.onSuccess { Session.setUser(it); onClose() }.onFailure { err = it.message }
                }
            }) { Text("Lưu") }
        },
        dismissButton = { TextButton(onClose) { Text("Huỷ") } },
    )
    if (dateOpen) {
        val state = rememberDatePickerState(
            initialSelectedDateMillis = birthday?.let { runCatching { java.time.LocalDate.parse(it).atStartOfDay(java.time.ZoneOffset.UTC).toInstant().toEpochMilli() }.getOrNull() },
            initialDisplayMode = DisplayMode.Input,
        )
        DatePickerDialog(
            onDismissRequest = { dateOpen = false },
            confirmButton = {
                TextButton({
                    state.selectedDateMillis?.let { birthday = java.time.Instant.ofEpochMilli(it).atZone(java.time.ZoneOffset.UTC).toLocalDate().toString() }
                    dateOpen = false
                }) { Text("Chọn") }
            },
            dismissButton = { TextButton({ dateOpen = false }) { Text("Huỷ") } },
        ) { DatePicker(state) }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(nav: NavHostController) {
    val scope = rememberCoroutineScope()
    val current by Session.serverUrl.collectAsStateWithLifecycle()
    var url by remember { mutableStateOf(current) }
    var status by remember { mutableStateOf<String?>(null) }
    var ok by remember { mutableStateOf<Boolean?>(null) }

    Scaffold(topBar = {
        TopAppBar(title = { Text("Cài đặt") },
            navigationIcon = { IconButton({ nav.popBackStack() }) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Quay lại") } })
    }) { pad ->
        Column(Modifier.padding(pad).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Địa chỉ máy chủ", style = MaterialTheme.typography.titleMedium)
            OutlinedTextField(url, { url = it; ok = null }, Modifier.fillMaxWidth(), singleLine = true,
                label = { Text("URL server") },
                supportingText = { Text("Máy ảo: http://10.0.2.2:4000 · Điện thoại thật: http://<IP máy tính>:4000") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button({
                    scope.launch {
                        Session.setServer(url)
                        status = "Đang kiểm tra…"
                        safe { health() }.onSuccess { ok = true; status = "Kết nối thành công"; Realtime.reconnect() }
                            .onFailure { ok = false; status = it.message }
                    }
                }) { Text("Lưu & kiểm tra") }
                TextButton({ url = vn.bepam.app.BuildConfig.DEFAULT_SERVER }) { Text("Mặc định") }
            }
            status?.let {
                Text(it, color = when (ok) { true -> MaterialTheme.colorScheme.secondary; false -> MaterialTheme.colorScheme.error; else -> MaterialTheme.colorScheme.onSurface })
            }
            HorizontalDivider()
            Text("Lưu trữ ảnh", style = MaterialTheme.typography.titleMedium)
            Text(
                if (CloudPhotos.firebaseEnabled) "Firebase Storage + Firestore (đã cấu hình)"
                else "Máy chủ Bếp Ấm (chưa cấu hình Firebase trong local.properties)",
                style = MaterialTheme.typography.bodyMedium,
            )
            Text("Phiên bản ${vn.bepam.app.BuildConfig.VERSION_NAME}", style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

/** Quét QR dán trên bàn: bepam://table/<token> */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ScanTableScreen(nav: NavHostController) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var message by remember { mutableStateOf("Hướng camera vào mã QR trên bàn") }
    var busy by remember { mutableStateOf(false) }
    val analyzer = remember {
        QrAnalyzer { raw ->
            val token = tableToken(raw)
            if (token == null) { message = "Đây không phải mã bàn của Bếp Ấm"; return@QrAnalyzer }
            if (busy) return@QrAnalyzer
            busy = true
            scope.launch {
                safe { tableByToken(token) }.onSuccess {
                    Cart.setTable(token, it)
                    Toast.makeText(context, "Đã chọn bàn ${it.code}", Toast.LENGTH_SHORT).show()
                    nav.popBackStack()
                }.onFailure { message = it.message ?: "Mã bàn không hợp lệ"; busy = false }
            }
        }
    }
    Scaffold(topBar = {
        TopAppBar(title = { Text("Quét QR bàn") },
            navigationIcon = { IconButton({ nav.popBackStack() }) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Quay lại") } })
    }) { pad ->
        Column(Modifier.padding(pad).fillMaxSize().padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(16.dp)) {
            WithCameraPermission {
                vn.bepam.app.camera.CameraFrame(Modifier.fillMaxWidth().aspectRatio(3f / 4f)) {
                    CameraPreview(front = false, analyzer = analyzer, modifier = Modifier.fillMaxSize())
                    if (busy) CircularProgressIndicator(Modifier.align(Alignment.Center))
                }
            }
            Text(message, style = MaterialTheme.typography.bodyLarge)
            TextButton({ Cart.clearTable(); nav.popBackStack() }) { Text("Không ngồi bàn — mang về") }
        }
    }
}

@Composable
private fun BiometricToggle() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val on by Session.biometricLock.collectAsStateWithLifecycle()
    val reason = remember { Biometric.unavailableReason(context) }
    val activity = context as? androidx.fragment.app.FragmentActivity
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer)) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Rounded.Fingerprint, null, tint = MaterialTheme.colorScheme.primary)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text("Mở khoá nhanh bằng vân tay/khuôn mặt", style = MaterialTheme.typography.titleSmall)
                Text(reason ?: "Mở app phải xác thực mới vào tài khoản đã lưu", style = MaterialTheme.typography.bodySmall,
                    color = if (reason != null) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Switch(
                checked = on, enabled = reason == null && activity != null,
                onCheckedChange = { want ->
                    if (!want) scope.launch { Session.setBiometricLock(false) }
                    // Bật: xác thực một lần để chắc người dùng mở được
                    else Biometric.prompt(activity!!, "Bật mở khoá nhanh", "Xác thực để xác nhận",
                        onSuccess = { scope.launch { Session.setBiometricLock(true) } },
                        onFail = { Toast.makeText(context, it, Toast.LENGTH_SHORT).show() })
                },
            )
        }
    }
}
