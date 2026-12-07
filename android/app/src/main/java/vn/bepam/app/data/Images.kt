package vn.bepam.app.data

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import androidx.core.content.FileProvider
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.storage.FirebaseStorage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import vn.bepam.app.BuildConfig
import java.io.ByteArrayOutputStream
import java.io.File

fun String.part(): RequestBody = toRequestBody("text/plain".toMediaType())

object Images {
    /** Ảnh từ Uri → JPEG cạnh dài tối đa 1600px (giảm dung lượng upload) */
    suspend fun jpegBytes(context: Context, uri: Uri, maxSide: Int = 1600): ByteArray = withContext(Dispatchers.IO) {
        val src = ImageDecoder.createSource(context.contentResolver, uri)
        val bmp = ImageDecoder.decodeBitmap(src) { decoder, info, _ ->
            val (w, h) = info.size.width to info.size.height
            val scale = maxSide.toFloat() / maxOf(w, h)
            if (scale < 1f) decoder.setTargetSize((w * scale).toInt(), (h * scale).toInt())
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        }
        ByteArrayOutputStream().use { out -> bmp.compress(Bitmap.CompressFormat.JPEG, 85, out); out.toByteArray() }
    }

    fun filePart(field: String, bytes: ByteArray, name: String = "image.jpg") =
        MultipartBody.Part.createFormData(field, name, bytes.toRequestBody("image/jpeg".toMediaType()))

    /** File tạm cho máy ảnh (TakePicture cần Uri FileProvider) */
    fun newCameraUri(context: Context): Uri {
        val dir = File(context.cacheDir, "camera").apply { mkdirs() }
        val f = File(dir, "cap-${System.currentTimeMillis()}.jpg")
        return FileProvider.getUriForFile(context, "${context.packageName}.files", f)
    }

    /** Tải ảnh (server/cloud) về cache rồi mở hộp chia sẻ — chọn Gmail để gửi email kèm ảnh */
    suspend fun share(context: Context, urls: List<String>, subject: String, text: String) {
        val uris = withContext(Dispatchers.IO) {
            val dir = File(context.cacheDir, "share").apply { mkdirs(); listFiles()?.forEach { it.delete() } }
            urls.mapIndexed { i, url ->
                val f = File(dir, "bepam-${i + 1}.jpg")
                ApiProvider.http.newCall(Request.Builder().url(ApiProvider.imageUrl(url)!!).build()).execute().use { r ->
                    if (!r.isSuccessful) error("Không tải được ảnh ${i + 1}")
                    f.outputStream().use { r.body.byteStream().copyTo(it) }
                }
                FileProvider.getUriForFile(context, "${context.packageName}.files", f)
            }
        }
        val intent = Intent(if (uris.size == 1) Intent.ACTION_SEND else Intent.ACTION_SEND_MULTIPLE).apply {
            type = "image/jpeg"
            putExtra(Intent.EXTRA_SUBJECT, subject)
            putExtra(Intent.EXTRA_TEXT, text)
            if (uris.size == 1) putExtra(Intent.EXTRA_STREAM, uris[0])
            else putParcelableArrayListExtra(Intent.EXTRA_STREAM, ArrayList(uris))
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(intent, "Gửi ảnh qua…").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    fun decodeFile(path: String): Bitmap? = BitmapFactory.decodeFile(path)
}

/**
 * Đề 10 — lưu ảnh lên cloud. Có cấu hình Firebase (local.properties) → Firebase Storage
 * + metadata vào Firestore, rồi báo url cho server. Không có → upload multipart lên server
 * (server tự đưa lên Cloudinary nếu được cấu hình).
 */
object CloudPhotos {
    private var firebase: FirebaseApp? = null
    val firebaseEnabled get() = firebase != null

    fun init(context: Context) {
        if (BuildConfig.FIREBASE_API_KEY.isBlank() || BuildConfig.FIREBASE_APP_ID.isBlank() ||
            BuildConfig.FIREBASE_PROJECT_ID.isBlank()) return
        firebase = runCatching {
            FirebaseApp.getApps(context).firstOrNull() ?: FirebaseApp.initializeApp(
                context,
                FirebaseOptions.Builder()
                    .setApiKey(BuildConfig.FIREBASE_API_KEY)
                    .setApplicationId(BuildConfig.FIREBASE_APP_ID)
                    .setProjectId(BuildConfig.FIREBASE_PROJECT_ID)
                    .setStorageBucket(BuildConfig.FIREBASE_STORAGE_BUCKET.ifBlank { "${BuildConfig.FIREBASE_PROJECT_ID}.appspot.com" })
                    .build(),
            )
        }.getOrNull()
    }

    suspend fun upload(bytes: ByteArray, caption: String): Photo {
        val app = firebase
        if (app != null) {
            val uid = Session.user.value?.id ?: 0
            val ref = FirebaseStorage.getInstance(app).reference
                .child("bep-am/photos/$uid/${System.currentTimeMillis()}.jpg")
            ref.putBytes(bytes).await()
            val url = ref.downloadUrl.await().toString()
            runCatching {
                FirebaseFirestore.getInstance(app).collection("photos").add(
                    mapOf("user_id" to uid, "url" to url, "caption" to caption, "created_at" to System.currentTimeMillis()),
                ).await()
            }
            return ApiProvider.api.savePhotoUrl(PhotoUrlReq(url, "firebase", caption))
        }
        return ApiProvider.api.uploadPhoto(mapOf("caption" to caption.part()), Images.filePart("image", bytes))
    }
}
