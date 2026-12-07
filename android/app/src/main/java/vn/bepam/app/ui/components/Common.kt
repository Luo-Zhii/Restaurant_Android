package vn.bepam.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.rounded.Restaurant
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil3.compose.SubcomposeAsyncImage
import vn.bepam.app.data.ApiProvider
import java.text.NumberFormat
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private val vnd = NumberFormat.getInstance(Locale.forLanguageTag("vi-VN"))
fun money(v: Int) = "${vnd.format(v)} đ"
fun qty(v: Double) = if (v % 1.0 == 0.0) v.toLong().toString() else "%.2f".format(Locale.US, v).trimEnd('0').trimEnd('.')

private val zone = ZoneId.systemDefault()
fun dateTime(iso: String?): String = iso?.let {
    runCatching { OffsetDateTime.parse(it).atZoneSameInstant(zone).format(DateTimeFormatter.ofPattern("HH:mm dd/MM/yyyy")) }.getOrNull()
} ?: ""
fun timeOnly(iso: String?): String = iso?.let {
    runCatching { OffsetDateTime.parse(it).atZoneSameInstant(zone).format(DateTimeFormatter.ofPattern("HH:mm")) }.getOrNull()
} ?: "—"
fun dateOnly(iso: String?): String = iso?.let {
    runCatching { OffsetDateTime.parse(it).atZoneSameInstant(zone).format(DateTimeFormatter.ofPattern("EEE dd/MM", Locale.forLanguageTag("vi"))) }.getOrNull()
} ?: ""

@Composable
fun Loading(modifier: Modifier = Modifier) {
    Box(modifier.fillMaxWidth().padding(48.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
}

@Composable
fun Message(
    title: String,
    detail: String? = null,
    icon: ImageVector = Icons.Outlined.Inbox,
    action: String? = null,
    onAction: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier.fillMaxWidth().padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(icon, null, Modifier.size(48.dp), tint = MaterialTheme.colorScheme.outline)
        Text(title, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
        if (detail != null) Text(detail, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
        if (action != null && onAction != null) FilledTonalButton(onClick = onAction) { Text(action) }
    }
}

@Composable
fun ErrorMessage(error: String, onRetry: () -> Unit, modifier: Modifier = Modifier) =
    Message("Không tải được dữ liệu", error, Icons.Outlined.CloudOff, "Thử lại", onRetry, modifier)

/** Ảnh món/ảnh album: url tương đối được ghép với server; lỗi/không có ảnh → ô màu + biểu tượng */
@Composable
fun NetImage(url: String?, modifier: Modifier = Modifier, corner: Dp = 12.dp, placeholderText: String? = null) {
    val shape = RoundedCornerShape(corner)
    val fallback: @Composable () -> Unit = {
        Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.primaryContainer), contentAlignment = Alignment.Center) {
            if (placeholderText != null) Text(
                placeholderText.take(1).uppercase(),
                style = MaterialTheme.typography.headlineSmall,
                color = MaterialTheme.colorScheme.onPrimaryContainer,
            ) else Icon(Icons.Rounded.Restaurant, null, tint = MaterialTheme.colorScheme.onPrimaryContainer)
        }
    }
    Box(modifier.clip(shape)) {
        val full = ApiProvider.imageUrl(url)
        if (full == null) fallback()
        else SubcomposeAsyncImage(
            model = full,
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxSize(),
            loading = { Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.surfaceVariant)) },
            error = { fallback() },
        )
    }
}

@Composable
fun StatusChip(text: String, color: Color, modifier: Modifier = Modifier) {
    Surface(color = color.copy(alpha = 0.15f), contentColor = color, shape = CircleShape, modifier = modifier) {
        Text(text, Modifier.padding(horizontal = 10.dp, vertical = 4.dp), style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
fun orderColor(status: String): Color = when (status) {
    "held" -> MaterialTheme.colorScheme.outline
    "pending", "waitlist" -> Color(0xFFD9822B)
    "confirmed", "seated", "completed" -> MaterialTheme.colorScheme.secondary
    "no_show" -> MaterialTheme.colorScheme.error
    "cooking", "done" -> MaterialTheme.colorScheme.tertiary
    "ready", "served" -> MaterialTheme.colorScheme.secondary
    "paid" -> Color(0xFF5F3DC4)
    else -> MaterialTheme.colorScheme.error
}

@Composable
fun Stars(rating: Double, size: Dp = 14.dp) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Icon(Icons.Rounded.Star, null, Modifier.size(size), tint = Color(0xFFF59F00))
        Spacer(Modifier.width(2.dp))
        Text(if (rating > 0) "%.1f".format(rating) else "Mới", style = MaterialTheme.typography.labelMedium)
    }
}

@Composable
fun SectionTitle(text: String, modifier: Modifier = Modifier) {
    Text(text, modifier.padding(top = 8.dp, bottom = 4.dp), style = MaterialTheme.typography.titleMedium)
}

/** Chip chất gây dị ứng; chất khách khai dị ứng tô đỏ */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
fun AllergenChips(allergens: List<String>, mine: List<String> = emptyList(), modifier: Modifier = Modifier) {
    if (allergens.isEmpty()) return
    FlowRow(modifier, horizontalArrangement = Arrangement.spacedBy(4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        allergens.forEach { a ->
            val hit = mine.any { a.lowercase().contains(it) || it.contains(a.lowercase()) }
            Surface(
                shape = RoundedCornerShape(6.dp),
                color = if (hit) MaterialTheme.colorScheme.errorContainer else MaterialTheme.colorScheme.surfaceVariant,
                contentColor = if (hit) MaterialTheme.colorScheme.onErrorContainer else MaterialTheme.colorScheme.onSurfaceVariant,
            ) {
                Text((if (hit) "⚠ " else "") + a, Modifier.padding(horizontal = 6.dp, vertical = 2.dp), style = MaterialTheme.typography.labelSmall)
            }
        }
    }
}

@Composable
fun VipBadge(modifier: Modifier = Modifier) {
    Surface(modifier, shape = RoundedCornerShape(6.dp), color = MaterialTheme.colorScheme.primary, contentColor = MaterialTheme.colorScheme.onPrimary) {
        Text("VIP", Modifier.padding(horizontal = 6.dp, vertical = 1.dp), style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold)
    }
}

@Composable
fun SignatureBadge(modifier: Modifier = Modifier) {
    Surface(modifier, shape = RoundedCornerShape(6.dp), color = MaterialTheme.colorScheme.primaryContainer,
        contentColor = MaterialTheme.colorScheme.onPrimaryContainer) {
        Row(Modifier.padding(horizontal = 6.dp, vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Rounded.Star, null, Modifier.size(12.dp))
            Spacer(Modifier.width(2.dp))
            Text("Signature", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold)
        }
    }
}

/** Đường kẻ vàng mảnh dưới tiêu đề mục — chi tiết trang trí kiểu thực đơn in */
@Composable
fun CourseHeader(text: String, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth().padding(top = 16.dp, bottom = 6.dp)) {
        Text(text.uppercase(), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
        Spacer(Modifier.height(4.dp))
        Box(Modifier.width(36.dp).height(2.dp).background(MaterialTheme.colorScheme.primary))
    }
}

fun dayLabel(isoDate: String): String = runCatching {
    java.time.LocalDate.parse(isoDate).format(DateTimeFormatter.ofPattern("EEEE, dd/MM/yyyy", Locale.forLanguageTag("vi")))
        .replaceFirstChar { it.uppercase() }
}.getOrDefault(isoDate)

/** Xin quyền POST_NOTIFICATIONS (Android 13+) một lần khi khách vào màn liên quan tới đơn/đặt bàn */
@Composable
fun RequestNotificationPermission() {
    if (android.os.Build.VERSION.SDK_INT < 33) return
    val context = androidx.compose.ui.platform.LocalContext.current
    val launcher = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.RequestPermission(),
    ) {}
    androidx.compose.runtime.LaunchedEffect(Unit) {
        val perm = android.Manifest.permission.POST_NOTIFICATIONS
        if (androidx.core.content.ContextCompat.checkSelfPermission(context, perm) != android.content.pm.PackageManager.PERMISSION_GRANTED)
            launcher.launch(perm)
    }
}
