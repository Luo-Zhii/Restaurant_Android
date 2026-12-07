package vn.bepam.app.ui.screens

import android.widget.Toast
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Login
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.navigation.NavHostController
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.RequestBody
import vn.bepam.app.camera.*
import vn.bepam.app.data.*
import vn.bepam.app.face.FaceEmbedder
import vn.bepam.app.face.FaceMath
import vn.bepam.app.goHome
import vn.bepam.app.ui.components.*

private enum class Step { Face, Qr, Sending, Done }

/**
 * Đề 11 — xác thực nhân viên bằng khuôn mặt thật (MobileFaceNet trên máy) + QR thẻ.
 *  - mode "login": mặt + QR → đăng nhập + vào ca
 *  - mode "kiosk": máy chấm công dùng chung, chọn "Mặt + QR" hoặc "Chỉ khuôn mặt" (nhận diện 1:N)
 *  - mode "enroll": nhân viên đăng ký khuôn mặt (gom 5 mẫu → /api/face/enroll)
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FaceQrScreen(nav: NavHostController, mode: String) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val kiosk = mode == "kiosk"
    val enroll = mode == "enroll"
    var faceOnly by rememberSaveable { mutableStateOf(false) }
    var step by remember { mutableStateOf(Step.Face) }
    var face by remember { mutableStateOf(FaceState()) }
    var photo by remember { mutableStateOf<ByteArray?>(null) }
    var embedding by remember { mutableStateOf<FloatArray?>(null) }
    var score by remember { mutableFloatStateOf(0f) }
    var error by remember { mutableStateOf<String?>(null) }
    var result by remember { mutableStateOf<ScanRes?>(null) }
    var enrolled by remember { mutableStateOf<EnrollRes?>(null) }
    var status by remember { mutableStateOf<FaceStatus?>(null) }
    val capture = rememberCapture()

    // Nạp model MobileFaceNet ở luồng nền (5MB, ~1 giây lần đầu)
    var modelReady by remember { mutableStateOf(false) }
    var embedder by remember { mutableStateOf<FaceEmbedder?>(null) }
    LaunchedEffect(Unit) {
        embedder = withContext(Dispatchers.Default) { FaceEmbedder.get(context.applicationContext) }
        modelReady = true
    }
    LaunchedEffect(enroll) { if (enroll) safe { faceStatus() }.onSuccess { status = it } }

    val wanted = if (enroll) 5 else 2
    val liveness = remember(embedder, modelReady) { LivenessAnalyzer(embedder, wanted) { face = it } }

    fun parts(qr: String?): Map<String, RequestBody> = buildMap {
        qr?.let { put("qr_token", it.part()) }
        put("face_score", "%.3f".format(java.util.Locale.US, score).part())
        if (!kiosk) put("checkin", "1".part())
        embedding?.let { put("embedding", FaceMath.toJson(it).part()); put("face_model", FaceMath.MODEL.part()) }
    }

    fun restart() {
        photo = null; embedding = null; error = null; result = null; liveness.reset(); step = Step.Face
    }

    fun submit(qr: String?) {
        step = Step.Sending
        scope.launch {
            val img = Images.filePart("photo", photo!!, "face.jpg")
            when {
                enroll -> safe {
                    faceEnroll(mapOf("embedding" to FaceMath.toJson(embedding!!).part(), "face_model" to FaceMath.MODEL.part(),
                        "samples" to "${liveness.embeddings.size}".part()), img)
                }.onSuccess { enrolled = it; step = Step.Done; safe { faceStatus() }.onSuccess { s -> status = s } }
                    .onFailure { error = it.message; step = Step.Face; liveness.reset() }
                kiosk -> safe { attendanceScan(parts(qr), img) }
                    .onSuccess { result = it; step = Step.Done }
                    .onFailure { error = it.message; if (qr == null) { delay(3500); restart() } else step = Step.Qr }
                else -> safe { qrLogin(parts(qr), img) }
                    .onSuccess {
                        Session.signIn(it)
                        val pct = it.face_match?.score?.let { s -> " · khớp ${(s * 100).toInt()}%" } ?: ""
                        Toast.makeText(context, "Xin chào ${it.user.full_name}$pct${if (it.attendance != null) " — đã vào ca" else ""}" +
                            if (it.enrolled_now) " · đã lưu khuôn mặt" else "", Toast.LENGTH_LONG).show()
                        nav.goHome()
                    }
                    .onFailure { error = it.message; step = Step.Qr }
            }
        }
    }

    val qr = remember { QrAnalyzer { code -> if (step == Step.Qr) submit(code) } }

    // Người thật (+ đủ mẫu embedding) → chụp ảnh mặt rồi sang bước tiếp
    LaunchedEffect(face.done) {
        if (face.done && step == Step.Face) {
            runCatching { capture.shoot(context) }
                .onSuccess { bytes ->
                    photo = bytes; score = face.score; error = null
                    embedding = liveness.embeddings.takeIf { it.isNotEmpty() }?.let { FaceMath.average(it) }
                    when {
                        enroll -> if (embedding == null) { error = "Chưa tính được đặc trưng khuôn mặt, thử lại"; liveness.reset() } else submit(null)
                        kiosk && faceOnly -> submit(null)
                        else -> { qr.reset(); step = Step.Qr }
                    }
                }
                .onFailure { error = "Không chụp được ảnh: ${it.message}"; liveness.reset() }
        }
    }
    // Máy chấm công: hiện kết quả 5 giây rồi sẵn sàng cho người tiếp theo
    LaunchedEffect(step) { if (step == Step.Done && kiosk) { delay(5000); restart() } }
    LaunchedEffect(faceOnly) { restart() }

    Scaffold(topBar = {
        TopAppBar(
            title = { Text(when { enroll -> "Đăng ký khuôn mặt"; kiosk -> "Máy chấm công"; else -> "Đăng nhập nhân viên" }) },
            navigationIcon = { IconButton({ nav.popBackStack() }) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Quay lại") } },
        )
    }) { pad ->
        Column(Modifier.padding(pad).fillMaxSize().padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (kiosk) SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                SegmentedButton(!faceOnly, { faceOnly = false }, SegmentedButtonDefaults.itemShape(0, 2)) { Text("Mặt + QR") }
                SegmentedButton(faceOnly, { if (embedder != null) faceOnly = true }, SegmentedButtonDefaults.itemShape(1, 2),
                    enabled = embedder != null) { Text("Chỉ khuôn mặt") }
            }
            if (enroll) status?.let { st ->
                Text(if (st.enrolled) "Đã đăng ký ${st.enrolled_at?.let { dateTime(it) } ?: ""} — quét lại để cập nhật"
                    else "Chưa đăng ký khuôn mặt. Nhìn thẳng, chớp mắt, giữ yên để lấy 5 mẫu.",
                    style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center)
            } else StepBar(step, faceOnly = kiosk && faceOnly)
            if (modelReady && embedder == null) Text(
                "Không nạp được model nhận diện (${FaceEmbedder.loadError ?: "lỗi"}) — chỉ kiểm tra người thật + QR.",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center)
            WithCameraPermission {
                CameraFrame(Modifier.fillMaxWidth().aspectRatio(3f / 4f)) {
                    when {
                        step == Step.Done && result != null -> DoneCard(result!!)
                        step == Step.Done && enrolled != null -> EnrolledCard(enrolled!!)
                        !modelReady -> CircularProgressIndicator(Modifier.align(Alignment.Center))
                        step == Step.Face || (step == Step.Sending && (enroll || faceOnly)) -> {
                            CameraPreview(front = true, analyzer = liveness, capture = capture, modifier = Modifier.fillMaxSize())
                            FaceOverlay(face, Modifier.align(Alignment.BottomCenter))
                            if (step == Step.Sending) CircularProgressIndicator(Modifier.align(Alignment.Center))
                        }
                        else -> {
                            CameraPreview(front = false, analyzer = qr, modifier = Modifier.fillMaxSize())
                            if (step == Step.Sending) CircularProgressIndicator(Modifier.align(Alignment.Center))
                        }
                    }
                }
            }
            Text(
                when (step) {
                    Step.Face -> face.hint
                    Step.Qr -> "Đưa mã QR trên thẻ nhân viên vào camera sau"
                    Step.Sending -> if (kiosk && faceOnly) "Đang nhận diện…" else "Đang xác thực…"
                    Step.Done -> if (kiosk) "Mời người tiếp theo" else ""
                },
                style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center,
            )
            error?.let { Text(it, color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center, fontWeight = FontWeight.SemiBold) }
            if (step != Step.Face && !(enroll && step == Step.Done)) TextButton(::restart) { Text("Làm lại từ đầu") }
            if (enroll && step == Step.Done) Button({ nav.popBackStack() }) { Text("Xong") }
        }
    }
}

@Composable
private fun StepBar(step: Step, faceOnly: Boolean) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        val faceDone = step != Step.Face
        AssistChip({}, { Text("1. Khuôn mặt") }, leadingIcon = { Icon(if (faceDone) Icons.Rounded.CheckCircle else Icons.Rounded.Face, null) })
        if (!faceOnly) AssistChip({}, { Text("2. Thẻ QR") }, leadingIcon = { Icon(if (step == Step.Done) Icons.Rounded.CheckCircle else Icons.Rounded.QrCode2, null) })
        else AssistChip({}, { Text("2. Nhận diện 1:N") }, leadingIcon = { Icon(if (step == Step.Done) Icons.Rounded.CheckCircle else Icons.Rounded.ManageSearch, null) })
    }
}

@Composable
private fun FaceOverlay(f: FaceState, modifier: Modifier) {
    Surface(modifier.padding(12.dp), shape = MaterialTheme.shapes.medium, color = Color.Black.copy(alpha = 0.55f), contentColor = Color.White) {
        Column(Modifier.padding(horizontal = 12.dp, vertical = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(f.hint, style = MaterialTheme.typography.labelLarge, textAlign = TextAlign.Center)
            Text(
                "Mặt: ${f.faces} · Mắt mở: ${f.eyeOpen?.let { "%.0f%%".format(it * 100) } ?: "—"} · Chớp: ${if (f.sawClosed) "✓" else "…"}" +
                    if (f.samplesWanted > 0) " · Mẫu: ${f.samples}/${f.samplesWanted}" else "",
                style = MaterialTheme.typography.labelSmall,
            )
        }
    }
}

@Composable
private fun BoxScope.DoneCard(r: ScanRes) {
    val inCa = r.action == "in"
    Column(Modifier.align(Alignment.Center).padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Icon(if (inCa) Icons.AutoMirrored.Rounded.Login else Icons.AutoMirrored.Rounded.Logout, null, Modifier.size(72.dp),
            tint = if (inCa) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.tertiary)
        Text(r.user.full_name, style = MaterialTheme.typography.headlineSmall)
        Text(if (inCa) "Vào ca lúc ${timeOnly(r.attendance.check_in)}" else "Ra ca lúc ${timeOnly(r.attendance.check_out)}",
            style = MaterialTheme.typography.titleMedium)
        if (!inCa) Text("Vào ca ${timeOnly(r.attendance.check_in)}", style = MaterialTheme.typography.bodyMedium)
        r.face_match?.let { m ->
            Text(
                listOfNotNull(
                    m.score?.let { "Khớp khuôn mặt ${(it * 100).toInt()}%" },
                    m.threshold?.let { "ngưỡng ${(it * 100).toInt()}%" },
                    m.method?.let { methodLabel(it) },
                ).joinToString(" · "),
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary, textAlign = TextAlign.Center,
            )
        }
        if (r.enrolled_now) Text("Đã lưu khuôn mặt cho lần sau", style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
private fun BoxScope.EnrolledCard(r: EnrollRes) {
    Column(Modifier.align(Alignment.Center).padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Icon(Icons.Rounded.VerifiedUser, null, Modifier.size(72.dp), tint = MaterialTheme.colorScheme.secondary)
        Text("Đã đăng ký khuôn mặt", style = MaterialTheme.typography.headlineSmall)
        Text("Tổng ${r.samples ?: 5} mẫu. Từ nay chấm công được bằng khuôn mặt.", textAlign = TextAlign.Center)
    }
}

fun methodLabel(m: String) = when (m) {
    "qr+face" -> "Thẻ QR + khuôn mặt"; "face-only" -> "Chỉ khuôn mặt"; "qr+liveness" -> "Thẻ QR + người thật"; else -> m
}
