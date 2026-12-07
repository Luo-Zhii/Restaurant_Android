package vn.bepam.app.ui.screens

import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.PhotoLibrary
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import kotlinx.coroutines.launch
import vn.bepam.app.data.*
import vn.bepam.app.ui.components.*

/** Đề 10: album ảnh trên cloud — upload, xem, xoá, gửi email kèm ảnh, chia sẻ */
@OptIn(ExperimentalMaterial3Api::class, androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
fun AlbumScreen(nav: NavHostController) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val user by Session.user.collectAsStateWithLifecycle()
    var photos by remember { mutableStateOf<List<Photo>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    var selected by remember { mutableStateOf(setOf<Int>()) }
    var viewing by remember { mutableStateOf<Photo?>(null) }
    var uploading by remember { mutableIntStateOf(0) }
    var pendingCam by remember { mutableStateOf<Uri?>(null) }
    var emailOpen by remember { mutableStateOf(false) }
    var confirmDelete by remember { mutableStateOf(false) }

    LaunchedEffect(user?.id, reload) {
        if (user == null) return@LaunchedEffect
        safe { photos() }.onSuccess { photos = it; error = null }.onFailure { error = it.message }
    }

    fun upload(uris: List<Uri>) = scope.launch {
        uploading += uris.size
        var fail = 0
        uris.forEach { uri ->
            runCatching { CloudPhotos.upload(Images.jpegBytes(context, uri), "") }.onFailure { fail++ }
            uploading--
        }
        if (fail > 0) Toast.makeText(context, "$fail ảnh tải lên lỗi", Toast.LENGTH_LONG).show()
        reload++
    }

    val pick = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(10)) { if (it.isNotEmpty()) upload(it) }
    val shoot = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok -> if (ok) pendingCam?.let { upload(listOf(it)) } }
    val chosen = photos.orEmpty().filter { it.id in selected }

    Scaffold(
        topBar = {
            if (selected.isEmpty()) TopAppBar(
                title = { Text("Album ảnh") },
                actions = {
                    if (user != null) {
                        IconButton({ Images.newCameraUri(context).also { pendingCam = it; shoot.launch(it) } }) { Icon(Icons.Rounded.PhotoCamera, "Chụp ảnh") }
                        IconButton({ pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }) {
                            Icon(Icons.Rounded.AddPhotoAlternate, "Chọn ảnh")
                        }
                    }
                },
            ) else TopAppBar(
                title = { Text("Đã chọn ${selected.size}") },
                navigationIcon = { IconButton({ selected = emptySet() }) { Icon(Icons.Rounded.Close, "Bỏ chọn") } },
                actions = {
                    IconButton({ emailOpen = true }) { Icon(Icons.Rounded.Email, "Gửi email kèm ảnh") }
                    IconButton({
                        scope.launch {
                            runCatching { Images.share(context, chosen.map { it.url }, "Ảnh từ Bếp Ấm", "Gửi bạn ảnh ở Bếp Ấm 🍜") }
                                .onFailure { Toast.makeText(context, it.message, Toast.LENGTH_LONG).show() }
                        }
                    }) { Icon(Icons.Rounded.Share, "Chia sẻ qua ứng dụng khác") }
                    IconButton({ confirmDelete = true }) { Icon(Icons.Rounded.Delete, "Xoá") }
                },
            )
        },
    ) { pad ->
        Column(Modifier.padding(pad).fillMaxSize()) {
            if (uploading > 0) {
                LinearProgressIndicator(Modifier.fillMaxWidth())
                Text("Đang tải $uploading ảnh lên ${if (CloudPhotos.firebaseEnabled) "Firebase" else "máy chủ"}…",
                    Modifier.padding(horizontal = 16.dp, vertical = 4.dp), style = MaterialTheme.typography.bodySmall)
            }
            when {
                user == null -> Message("Đăng nhập để dùng album", "Ảnh được lưu trên cloud, xem lại ở mọi máy.", Icons.Outlined.PhotoLibrary,
                    "Đăng nhập", { nav.navigate("auth") })
                photos == null && error != null -> ErrorMessage(error!!, { reload++ })
                photos == null -> Loading()
                photos!!.isEmpty() -> Message("Album trống", "Chụp món ngon hoặc khoảnh khắc ở quán rồi lưu lên cloud nhé.",
                    Icons.Outlined.PhotoLibrary, "Chọn ảnh", { pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) })
                else -> {
                    if (selected.isEmpty()) Text("Nhấn giữ để chọn nhiều ảnh, gửi email hoặc chia sẻ",
                        Modifier.padding(horizontal = 16.dp, vertical = 4.dp), style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                    LazyVerticalGrid(GridCells.Adaptive(110.dp), Modifier.fillMaxSize(), contentPadding = PaddingValues(8.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        items(photos!!, key = { it.id }) { p ->
                            val sel = p.id in selected
                            Box(
                                Modifier.aspectRatio(1f)
                                    .then(if (sel) Modifier.border(3.dp, MaterialTheme.colorScheme.primary, RoundedCornerShape(10.dp)) else Modifier)
                                    .combinedClickable(
                                        onClick = { if (selected.isNotEmpty()) selected = if (sel) selected - p.id else selected + p.id else viewing = p },
                                        onLongClick = { selected = selected + p.id },
                                    ),
                            ) {
                                NetImage(p.url, Modifier.fillMaxSize(), corner = 10.dp)
                                if (sel) Icon(Icons.Rounded.CheckCircle, null, Modifier.align(Alignment.TopEnd).padding(4.dp),
                                    tint = MaterialTheme.colorScheme.primary)
                                if (p.storage == "firebase") Icon(Icons.Rounded.Cloud, "Firebase", Modifier.align(Alignment.BottomStart).padding(4.dp).size(16.dp),
                                    tint = MaterialTheme.colorScheme.surface)
                            }
                        }
                    }
                }
            }
        }
    }

    viewing?.let { p ->
        Dialog({ viewing = null }, DialogProperties(usePlatformDefaultWidth = false)) {
            Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.scrim) {
                Box {
                    coil3.compose.AsyncImage(ApiProvider.imageUrl(p.url), null, Modifier.fillMaxSize(),
                        contentScale = androidx.compose.ui.layout.ContentScale.Fit)
                    Row(Modifier.align(Alignment.TopEnd).statusBarsPadding().padding(8.dp)) {
                        FilledTonalIconButton({ selected = setOf(p.id); viewing = null; emailOpen = true }) { Icon(Icons.Rounded.Email, "Gửi email") }
                        FilledTonalIconButton({ viewing = null }) { Icon(Icons.Rounded.Close, "Đóng") }
                    }
                    Text("${dateTime(p.created_at)} · lưu tại ${if (p.storage == "firebase") "Firebase" else p.storage}",
                        Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(16.dp),
                        color = MaterialTheme.colorScheme.surface, style = MaterialTheme.typography.bodySmall)
                }
            }
        }
    }

    if (emailOpen) EmailMessageDialog("Gửi ${selected.size} ảnh qua email", "", true, { emailOpen = false }) { to, msg, done ->
        scope.launch {
            val r = safe { emailPhotos(PhotoEmailReq(to, msg, selected.toList())) }
            done(); emailOpen = false
            val text = r.fold({ if (it.ok) "Đã gửi email kèm ${selected.size} ảnh tới $to" else it.error ?: "Gửi lỗi" }, { it.message ?: "Lỗi" })
            if (r.getOrNull()?.ok == true) selected = emptySet()
            Toast.makeText(context, text, Toast.LENGTH_LONG).show()
        }
    }

    if (confirmDelete) AlertDialog(
        onDismissRequest = { confirmDelete = false },
        title = { Text("Xoá ${selected.size} ảnh?") },
        text = { Text("Ảnh sẽ bị xoá khỏi album.") },
        confirmButton = {
            TextButton({
                confirmDelete = false
                scope.launch {
                    selected.forEach { id -> safe { deletePhoto(id) } }
                    selected = emptySet(); reload++
                }
            }) { Text("Xoá", color = MaterialTheme.colorScheme.error) }
        },
        dismissButton = { TextButton({ confirmDelete = false }) { Text("Huỷ") } },
    )
}
