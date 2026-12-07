package vn.bepam.app

import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import androidx.fragment.app.FragmentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.*
import androidx.compose.ui.unit.dp
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material.icons.automirrored.outlined.*
import androidx.compose.material.icons.automirrored.rounded.*
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import kotlinx.coroutines.launch
import vn.bepam.app.data.Cart
import vn.bepam.app.data.Session
import vn.bepam.app.data.safe
import vn.bepam.app.ui.screens.*
import vn.bepam.app.ui.theme.BepAmTheme

class MainActivity : FragmentActivity() {
    /**
     * Android 17 (API 37) chặn app truy cập địa chỉ mạng nội bộ (10.0.2.2, 192.168.x.x…) nếu chưa có
     * quyền runtime ACCESS_LOCAL_NETWORK — server đồ án chạy trong LAN nên phải xin quyền này.
     */
    private val localNetworkPermission = registerForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.RequestPermission(),
    ) { /* onResume tự dựng lại màn khi quyền vừa được cấp — không recreate ở đây kẻo dựng hai lần */ }

    private fun hasLocalNetwork(): Boolean =
        android.os.Build.VERSION.SDK_INT < 37 ||
            checkSelfPermission("android.permission.ACCESS_LOCAL_NETWORK") == android.content.pm.PackageManager.PERMISSION_GRANTED

    /** Lúc mở app chưa có quyền ⇒ màn đã tải hỏng; cấp quyền ở Cài đặt rồi quay lại thì phải tải lại. */
    private var localNetworkAtStart = true

    private fun ensureLocalNetworkAccess() {
        localNetworkAtStart = hasLocalNetwork()
        if (!localNetworkAtStart) localNetworkPermission.launch("android.permission.ACCESS_LOCAL_NETWORK")
    }

    override fun onResume() {
        super.onResume()
        // Quyền được cấp ngoài hộp thoại (Cài đặt › Ứng dụng) không gọi callback ⇒ tự dựng lại màn để tải dữ liệu
        if (!localNetworkAtStart && hasLocalNetwork()) {
            localNetworkAtStart = true
            recreate()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        ensureLocalNetworkAccess()
        handleTableLink(intent)
        setContent {
            BepAmTheme {
                if (locked) LockScreen(onUnlock = ::unlock, onSignOut = {
                    lifecycleScope.launch { Session.signOut(); locked = false }
                }) else AppRoot()
            }
        }
        if (locked) unlock()
    }

    /** Khoá sinh trắc học: bật trong Tài khoản → mỗi lần mở app phải xác thực mới vào phiên đã lưu */
    private var locked by mutableStateOf(Session.biometricLock.value && Session.token.value != null)

    private fun unlock() {
        if (vn.bepam.app.data.Biometric.unavailableReason(this) != null) { locked = false; return }
        vn.bepam.app.data.Biometric.prompt(this, "Mở khoá Bếp Ấm", Session.user.value?.full_name ?: "Xác thực để tiếp tục",
            onSuccess = { locked = false }, onFail = { toast(it) })
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleTableLink(intent)
    }

    /** Mở từ QR bàn bằng camera hệ thống: bepam://table/<token> */
    private fun handleTableLink(intent: Intent?) {
        val token = tableToken(intent?.dataString) ?: return
        lifecycleScope.launch {
            safe { tableByToken(token) }
                .onSuccess { Cart.setTable(token, it); toast("Đang gọi món cho bàn ${it.code}") }
                .onFailure { toast(it.message ?: "Mã bàn không hợp lệ") }
        }
    }

    private fun toast(s: String) = Toast.makeText(this, s, Toast.LENGTH_SHORT).show()
}

fun tableToken(raw: String?): String? =
    raw?.trim()?.takeIf { it.startsWith("bepam://table/") }?.removePrefix("bepam://table/")?.takeIf { it.isNotBlank() }

private data class Tab(val route: String, val label: String, val icon: ImageVector, val selected: ImageVector)

private val TABS = listOf(
    Tab("menu", "Thực đơn", Icons.Outlined.RestaurantMenu, Icons.Rounded.RestaurantMenu),
    Tab("reserve", "Đặt bàn", Icons.Outlined.EventSeat, Icons.Rounded.EventSeat),
    Tab("orders", "Đơn", Icons.AutoMirrored.Outlined.ReceiptLong, Icons.AutoMirrored.Rounded.ReceiptLong),
    Tab("album", "Album", Icons.Outlined.PhotoLibrary, Icons.Rounded.PhotoLibrary),
    Tab("profile", "Tài khoản", Icons.Outlined.AccountCircle, Icons.Rounded.AccountCircle),
)

@Composable
fun AppRoot() {
    val nav = rememberNavController()
    val user by Session.user.collectAsStateWithLifecycle()
    val start = remember { if (Session.user.value?.isStaff == true) "staff" else "menu" }
    val entry by nav.currentBackStackEntryAsState()
    val route = entry?.destination?.route
    val showBar = route in TABS.map { it.route }

    Scaffold(
        bottomBar = {
            if (showBar) NavigationBar {
                TABS.forEach { t ->
                    val sel = route == t.route
                    NavigationBarItem(
                        selected = sel,
                        onClick = {
                            if (!sel) nav.navigate(t.route) {
                                popUpTo("menu") { saveState = true }
                                launchSingleTop = true
                                restoreState = true
                            }
                        },
                        icon = { Icon(if (sel) t.selected else t.icon, null) },
                        label = { Text(t.label) },
                    )
                }
            }
        },
    ) { pad ->
        // Màn có thanh tab dưới cần chừa chỗ; màn con tự xử lý insets bằng Scaffold riêng
        NavHost(nav, start, Modifier.padding(bottom = if (showBar) pad.calculateBottomPadding() else androidx.compose.ui.unit.Dp(0f))) {
            composable("menu") { MenuScreen(nav) }
            composable("orders") { MyOrdersScreen(nav) }
            composable("reserve") { ReserveScreen(nav, asTab = true) }
            composable("reservations") { MyReservationsScreen(nav) }
            composable("feedback/{id}", listOf(navArgument("id") { type = NavType.IntType })) {
                FeedbackScreen(nav, it.arguments!!.getInt("id"))
            }
            composable("album") { AlbumScreen(nav) }
            composable("profile") { ProfileScreen(nav) }
            composable("dish/{id}", listOf(navArgument("id") { type = NavType.IntType })) {
                DishScreen(nav, it.arguments!!.getInt("id"))
            }
            composable("cart") { CartScreen(nav) }
            composable("order/{id}", listOf(navArgument("id") { type = NavType.IntType })) {
                OrderScreen(nav, it.arguments!!.getInt("id"))
            }
            composable("scanTable") { ScanTableScreen(nav) }
            composable("auth") { AuthScreen(nav) }
            composable("settings") { SettingsScreen(nav) }
            composable("faceqr/{mode}") { FaceQrScreen(nav, it.arguments?.getString("mode") ?: "login") }
            composable("ai") { AiChatScreen(nav) }
            composable("staff") {
                if (user?.isStaff == true) StaffScreen(nav)
                else LaunchedEffect(Unit) { nav.goHome() }
            }
        }
    }
}

/** Về trang chủ đúng vai trò, xoá back stack */
fun NavHostController.goHome() {
    val dest = if (Session.user.value?.isStaff == true) "staff" else "menu"
    navigate(dest) { popUpTo(0) { inclusive = true }; launchSingleTop = true }
}

@Composable
private fun LockScreen(onUnlock: () -> Unit, onSignOut: () -> Unit) {
    val user by Session.user.collectAsStateWithLifecycle()
    Surface(Modifier.fillMaxSize()) {
        Column(
            Modifier.fillMaxSize().padding(32.dp),
            horizontalAlignment = androidx.compose.ui.Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Icon(Icons.Rounded.Fingerprint, null, Modifier.size(72.dp), tint = MaterialTheme.colorScheme.primary)
            Spacer(Modifier.height(16.dp))
            Text("Bếp Ấm đã khoá", style = MaterialTheme.typography.headlineSmall)
            Text(user?.full_name ?: "", style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(24.dp))
            Button(onUnlock, Modifier.fillMaxWidth().heightIn(min = 52.dp)) { Text("Mở khoá bằng vân tay / khuôn mặt") }
            TextButton(onSignOut) { Text("Đăng xuất và dùng tài khoản khác") }
        }
    }
}
