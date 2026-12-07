package vn.bepam.app.ui.screens

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import android.provider.MediaStore
import android.util.Base64
import android.widget.Toast
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import vn.bepam.app.data.VietQr
import vn.bepam.app.data.safe
import vn.bepam.app.ui.components.Loading
import vn.bepam.app.ui.components.money
import java.io.File

/** "data:image/png;base64,...." → Bitmap */
fun decodeDataUrl(png: String): Bitmap? = runCatching {
    val b64 = png.substringAfter("base64,", png)
    val bytes = Base64.decode(b64, Base64.DEFAULT)
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
}.getOrNull()

private fun saveToGallery(context: Context, bmp: Bitmap, name: String): Boolean = runCatching {
    if (Build.VERSION.SDK_INT >= 29) {
        val values = ContentValues().apply {
            put(MediaStore.Images.Media.DISPLAY_NAME, "$name.png")
            put(MediaStore.Images.Media.MIME_TYPE, "image/png")
            put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/BepAm")
        }
        val uri = context.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)!!
        context.contentResolver.openOutputStream(uri)!!.use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    } else {
        val dir = context.getExternalFilesDir(android.os.Environment.DIRECTORY_PICTURES)!!
        File(dir, "$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
    true
}.getOrDefault(false)

private fun share(context: Context, bmp: Bitmap, name: String, text: String) {
    val dir = File(context.cacheDir, "share").apply { mkdirs() }
    val f = File(dir, "$name.png")
    f.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    val uri = FileProvider.getUriForFile(context, "${context.packageName}.files", f)
    val intent = Intent(Intent.ACTION_SEND).setType("image/png")
        .putExtra(Intent.EXTRA_STREAM, uri).putExtra(Intent.EXTRA_TEXT, text)
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    context.startActivity(Intent.createChooser(intent, "Gửi mã VietQR"))
}

/**
 * Bottom sheet thanh toán VietQR (chuẩn EMVCo/NAPAS do server sinh). [load] gọi
 * /api/orders/:id/vietqr hoặc /api/reservations/:id/vietqr.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VietQrSheet(title: String, fileName: String, onDismiss: () -> Unit, load: suspend vn.bepam.app.data.BepAmApi.() -> VietQr) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val clipboard = LocalClipboardManager.current
    var qr by remember { mutableStateOf<VietQr?>(null) }
    var bmp by remember { mutableStateOf<Bitmap?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) {
        safe(load).onSuccess { q -> qr = q; bmp = withContext(Dispatchers.Default) { decodeDataUrl(q.png) } }
            .onFailure { error = it.message }
    }
    ModalBottomSheet(onDismissRequest = onDismiss) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp).padding(bottom = 28.dp),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(title, style = MaterialTheme.typography.headlineSmall)
            val q = qr
            when {
                error != null -> Text(error!!, color = MaterialTheme.colorScheme.error)
                q == null -> Loading()
                else -> {
                    Text("Mở app ngân hàng bất kỳ → Quét QR. Số tiền và nội dung đã điền sẵn.",
                        style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    // QR luôn nền trắng để app ngân hàng đọc được cả khi dùng giao diện tối
                    Box(Modifier.size(260.dp).clip(RoundedCornerShape(16.dp)).background(Color.White).padding(12.dp), contentAlignment = Alignment.Center) {
                        bmp?.let { Image(it.asImageBitmap(), "Mã VietQR ${money(q.amount)}", Modifier.fillMaxSize(), filterQuality = FilterQuality.None) }
                            ?: Text("Không đọc được ảnh QR", color = Color.Black)
                    }
                    Text(money(q.amount), style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.primary)
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer), modifier = Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            InfoRow("Ngân hàng", q.bank_name)
                            InfoRow("Số tài khoản", q.account_no) { clipboard.setText(AnnotatedString(q.account_no)); Toast.makeText(context, "Đã chép số tài khoản", Toast.LENGTH_SHORT).show() }
                            InfoRow("Chủ tài khoản", q.account_name)
                            InfoRow("Nội dung", q.content) { clipboard.setText(AnnotatedString(q.content)); Toast.makeText(context, "Đã chép nội dung", Toast.LENGTH_SHORT).show() }
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(enabled = bmp != null, modifier = Modifier.weight(1f), onClick = {
                            scope.launch {
                                val ok = withContext(Dispatchers.IO) { saveToGallery(context, bmp!!, fileName) }
                                Toast.makeText(context, if (ok) "Đã lưu ảnh vào Thư viện (Pictures/BepAm)" else "Không lưu được ảnh", Toast.LENGTH_SHORT).show()
                            }
                        }) { Icon(Icons.Rounded.Download, null); Spacer(Modifier.width(6.dp)); Text("Lưu ảnh") }
                        Button(enabled = bmp != null, modifier = Modifier.weight(1f), onClick = {
                            runCatching { share(context, bmp!!, fileName, "Chuyển ${money(q.amount)} — nội dung ${q.content}") }
                        }) { Icon(Icons.Rounded.Share, null); Spacer(Modifier.width(6.dp)); Text("Chia sẻ") }
                    }
                    Text("Nhân viên xác nhận khi tiền về tài khoản nhà hàng.", style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}

@Composable
private fun InfoRow(label: String, value: String, onCopy: (() -> Unit)? = null) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.width(110.dp), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, Modifier.weight(1f), fontWeight = FontWeight.SemiBold)
        if (onCopy != null) IconButton(onCopy, Modifier.size(36.dp)) { Icon(Icons.Rounded.ContentCopy, "Chép $label", Modifier.size(18.dp)) }
    }
}
