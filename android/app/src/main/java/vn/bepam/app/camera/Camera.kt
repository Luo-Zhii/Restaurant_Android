package vn.bepam.app.camera

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.*
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.NoPhotography
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.face.FaceDetection
import com.google.mlkit.vision.face.FaceDetectorOptions
import kotlinx.coroutines.suspendCancellableCoroutine
import vn.bepam.app.ui.components.Message
import java.io.File
import java.util.concurrent.Executors
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Xin quyền camera đúng cách; chưa cho → hiện nút xin lại */
@Composable
fun WithCameraPermission(content: @Composable () -> Unit) {
    val context = LocalContext.current
    var granted by remember {
        mutableStateOf(ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED)
    }
    var asked by remember { mutableStateOf(false) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted = it; asked = true }
    LaunchedEffect(Unit) { if (!granted) launcher.launch(Manifest.permission.CAMERA) }
    if (granted) content()
    else Message(
        "Cần quyền camera",
        if (asked) "Bạn đã từ chối. Cho phép camera để quét mặt/QR (có thể bật lại trong Cài đặt máy)." else "Đang xin quyền…",
        Icons.Outlined.NoPhotography, "Cho phép camera", { launcher.launch(Manifest.permission.CAMERA) },
    )
}

/**
 * Xem trước camera + gắn bộ phân tích ảnh. [capture] (nếu có) cho phép chụp ảnh tĩnh.
 */
@Composable
fun CameraPreview(
    front: Boolean,
    analyzer: ImageAnalysis.Analyzer,
    modifier: Modifier = Modifier,
    capture: ImageCapture? = null,
) {
    val context = LocalContext.current
    val owner = LocalLifecycleOwner.current
    val executor = remember { Executors.newSingleThreadExecutor() }
    val previewView = remember { PreviewView(context).apply { scaleType = PreviewView.ScaleType.FILL_CENTER } }

    DisposableEffect(front, analyzer) {
        val future = ProcessCameraProvider.getInstance(context)
        var provider: ProcessCameraProvider? = null
        future.addListener({
            provider = future.get()
            val preview = Preview.Builder().build().also { it.setSurfaceProvider(previewView.surfaceProvider) }
            val analysis = ImageAnalysis.Builder()
                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                .build().also { it.setAnalyzer(executor, analyzer) }
            val selector = if (front) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
            runCatching {
                provider?.unbindAll()
                if (capture != null) provider?.bindToLifecycle(owner, selector, preview, analysis, capture)
                else provider?.bindToLifecycle(owner, selector, preview, analysis)
            }
        }, ContextCompat.getMainExecutor(context))
        onDispose { provider?.unbindAll() }
    }
    DisposableEffect(Unit) { onDispose { executor.shutdown() } }
    AndroidView({ previewView }, modifier)
}

/** Quét QR bằng ML Kit (model bundled) — gọi [onCode] một lần cho mỗi mã mới */
class QrAnalyzer(private val onCode: (String) -> Unit) : ImageAnalysis.Analyzer {
    private val scanner = BarcodeScanning.getClient(
        BarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).build(),
    )
    @Volatile private var last: String? = null

    @androidx.annotation.OptIn(ExperimentalGetImage::class)
    override fun analyze(proxy: ImageProxy) {
        val media = proxy.image ?: return proxy.close()
        scanner.process(InputImage.fromMediaImage(media, proxy.imageInfo.rotationDegrees))
            .addOnSuccessListener { codes ->
                codes.firstOrNull()?.rawValue?.let { if (it != last) { last = it; onCode(it) } }
            }
            .addOnCompleteListener { proxy.close() }
    }
    fun reset() { last = null }
}

/** Trạng thái kiểm tra người thật + lấy mẫu embedding */
data class FaceState(
    val faces: Int = 0,
    val bigEnough: Boolean = false,
    val eyeOpen: Float? = null,
    val sawOpen: Boolean = false,
    val sawClosed: Boolean = false,
    val live: Boolean = false,
    val score: Float = 0f,
    val samples: Int = 0,
    val samplesWanted: Int = 0,
) {
    /** Đủ điều kiện đi tiếp: đã chớp mắt và (nếu cần) đã gom đủ embedding */
    val done get() = live && samples >= samplesWanted
    val hint: String get() = when {
        done -> "Đã xác nhận người thật ✓"
        live -> "Giữ yên, nhìn thẳng — đang lấy mẫu khuôn mặt ($samples/$samplesWanted)"
        faces == 0 -> "Đưa khuôn mặt vào khung hình"
        faces > 1 -> "Chỉ một người trong khung hình"
        !bigEnough -> "Lại gần camera hơn"
        eyeOpen == null -> "Nhìn thẳng vào camera"
        !sawClosed -> "Hãy chớp mắt một lần"
        else -> "Mở mắt ra…"
    }
}

/**
 * ML Kit Face Detection + chống ảnh giả: đúng 1 mặt, đủ lớn (≥35% bề ngang), phải thấy mắt
 * mở (>0.7) → nhắm (<0.3) → mở lại (>0.7). Sau đó (nếu có [embedder]) lấy [samplesWanted]
 * embedding MobileFaceNet từ các khung mắt mở, cách nhau ≥250ms.
 */
class LivenessAnalyzer(
    private val embedder: vn.bepam.app.face.FaceEmbedder? = null,
    private val samplesWanted: Int = 0,
    private val onState: (FaceState) -> Unit,
) : ImageAnalysis.Analyzer {
    private val detector = FaceDetection.getClient(
        FaceDetectorOptions.Builder()
            .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_FAST)
            .setClassificationMode(FaceDetectorOptions.CLASSIFICATION_MODE_ALL)
            .setMinFaceSize(0.2f)
            .build(),
    )
    private val worker = Executors.newSingleThreadExecutor()
    private val wanted get() = if (embedder != null) samplesWanted else 0
    @Volatile private var state = FaceState(samplesWanted = wanted)
    private val collected = java.util.Collections.synchronizedList(mutableListOf<FloatArray>())
    @Volatile private var lastSampleAt = 0L

    /** Các embedding đã gom (đã chuẩn hoá L2) */
    val embeddings: List<FloatArray> get() = synchronized(collected) { collected.toList() }

    fun reset() {
        collected.clear(); lastSampleAt = 0L
        state = FaceState(samplesWanted = wanted); onState(state)
    }

    @androidx.annotation.OptIn(ExperimentalGetImage::class)
    override fun analyze(proxy: ImageProxy) {
        if (state.done) return proxy.close()
        val media = proxy.image ?: return proxy.close()
        val rot = proxy.imageInfo.rotationDegrees
        val width = if (rot == 90 || rot == 270) proxy.height else proxy.width
        detector.process(InputImage.fromMediaImage(media, rot))
            .addOnSuccessListener(worker) { faces ->
                val f = faces.singleOrNull()
                val big = f != null && f.boundingBox.width() >= width * 0.35f
                val l = f?.leftEyeOpenProbability
                val r = f?.rightEyeOpenProbability
                val eye = if (l != null && r != null) (l + r) / 2f else null
                var s = state.copy(faces = faces.size, bigEnough = big, eyeOpen = eye)
                if (f == null || !big || eye == null) {
                    // mất mặt giữa chừng → làm lại từ đầu (kể cả mẫu đã gom: có thể là người khác)
                    if (faces.size != 1) { s = s.copy(sawOpen = false, sawClosed = false, live = false, samples = 0); collected.clear() }
                } else {
                    if (eye > 0.7f && !s.sawOpen) s = s.copy(sawOpen = true)
                    if (eye < 0.3f && s.sawOpen) s = s.copy(sawClosed = true)
                    if (eye > 0.7f && s.sawOpen && s.sawClosed && !s.live) {
                        val ratio = f.boundingBox.width().toFloat() / width
                        s = s.copy(live = true, score = (0.6f + 0.2f * eye + 0.4f * ratio).coerceAtMost(0.99f))
                    }
                    val now = System.currentTimeMillis()
                    val emb = embedder
                    if (s.live && emb != null && collected.size < wanted && eye > 0.6f && now - lastSampleAt >= 250) {
                        runCatching {
                            val face = vn.bepam.app.face.FaceEmbedder.cropFace(proxy.toBitmap(), rot, f.boundingBox)
                            collected += emb.embed(face)
                            lastSampleAt = now
                        }.onFailure { android.util.Log.w("Liveness", "Không tính được embedding", it) }
                        s = s.copy(samples = collected.size)
                    }
                }
                state = s
                onState(s)
            }
            .addOnCompleteListener(worker) { proxy.close() }
    }
}

/** Chụp ảnh tĩnh ra file cache, trả về bytes JPEG */
suspend fun ImageCapture.shoot(context: Context): ByteArray = suspendCancellableCoroutine { cont ->
    val file = File(File(context.cacheDir, "camera").apply { mkdirs() }, "face-${System.currentTimeMillis()}.jpg")
    takePicture(
        ImageCapture.OutputFileOptions.Builder(file).build(),
        ContextCompat.getMainExecutor(context),
        object : ImageCapture.OnImageSavedCallback {
            override fun onImageSaved(output: ImageCapture.OutputFileResults) {
                cont.resume(file.readBytes().also { file.delete() })
            }
            override fun onError(e: ImageCaptureException) = cont.resumeWithException(e)
        },
    )
}

@Composable
fun rememberCapture(): ImageCapture = remember {
    ImageCapture.Builder()
        .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
        .setResolutionSelector(
            androidx.camera.core.resolutionselector.ResolutionSelector.Builder()
                .setResolutionStrategy(
                    androidx.camera.core.resolutionselector.ResolutionStrategy(
                        android.util.Size(960, 1280),
                        androidx.camera.core.resolutionselector.ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER,
                    ),
                ).build(),
        )
        .build()
}

@Composable
fun CameraFrame(modifier: Modifier = Modifier, content: @Composable BoxScope.() -> Unit) {
    Surface(modifier, shape = MaterialTheme.shapes.extraLarge, tonalElevation = 2.dp) {
        Box(Modifier.fillMaxSize(), content = content)
    }
}
