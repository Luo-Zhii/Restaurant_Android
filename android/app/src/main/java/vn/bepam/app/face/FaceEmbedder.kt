package vn.bepam.app.face

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Matrix
import android.graphics.Rect
import android.util.Log
import org.tensorflow.lite.Interpreter
import java.io.FileInputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.MappedByteBuffer
import java.nio.channels.FileChannel

/**
 * MobileFaceNet (assets/mobilefacenet.tflite): ảnh mặt 112×112 RGB → embedding 192 chiều (đã chuẩn hoá L2).
 * Model gốc nhận lô cố định (thường là 2 ảnh) — ta đưa cùng một ảnh vào mọi vị trí và lấy kết quả đầu.
 */
class FaceEmbedder private constructor(private val interpreter: Interpreter) {
    private val inShape = interpreter.getInputTensor(0).shape()   // [batch, 112, 112, 3]
    private val outShape = interpreter.getOutputTensor(0).shape() // [batch, 192]
    private val batch = inShape[0].coerceAtLeast(1)
    private val size = inShape[1]
    val dim = outShape.last()

    @Synchronized
    fun embed(face112: Bitmap): FloatArray {
        val bmp = if (face112.width == size && face112.height == size) face112 else Bitmap.createScaledBitmap(face112, size, size, true)
        val pixels = IntArray(size * size)
        bmp.getPixels(pixels, 0, size, 0, 0, size, size)
        val one = FloatArray(size * size * 3)
        FaceMath.normalizePixels(pixels, one)
        val input = ByteBuffer.allocateDirect(4 * one.size * batch).order(ByteOrder.nativeOrder())
        repeat(batch) { for (f in one) input.putFloat(f) }
        input.rewind()
        val output = Array(batch) { FloatArray(dim) }
        interpreter.run(input, output)
        return FaceMath.l2Normalize(output[0])
    }

    companion object {
        @Volatile private var instance: FaceEmbedder? = null
        @Volatile var loadError: String? = null; private set

        /** Nạp model một lần; lỗi (máy thiếu RAM, file hỏng) → null, app quay về chế độ QR + người thật */
        fun get(context: Context): FaceEmbedder? = instance ?: synchronized(this) {
            instance ?: runCatching {
                val fd = context.assets.openFd("mobilefacenet.tflite")
                val model: MappedByteBuffer = FileInputStream(fd.fileDescriptor).channel
                    .map(FileChannel.MapMode.READ_ONLY, fd.startOffset, fd.declaredLength)
                FaceEmbedder(Interpreter(model, Interpreter.Options().setNumThreads(2)))
            }.onFailure { loadError = it.message; Log.e("FaceEmbedder", "Không nạp được model", it) }
                .getOrNull().also { instance = it }
        }

        /**
         * Cắt mặt từ khung hình: xoay ảnh về chiều đứng theo [rotation], nới khung ML Kit 10% mỗi phía,
         * lấy vùng vuông quanh tâm rồi thu về 112×112.
         */
        fun cropFace(frame: Bitmap, rotation: Int, box: Rect, out: Int = 112): Bitmap {
            val upright = if (rotation == 0) frame
            else Bitmap.createBitmap(frame, 0, 0, frame.width, frame.height, Matrix().apply { postRotate(rotation.toFloat()) }, true)
            val side = (maxOf(box.width(), box.height()) * 1.2f).toInt()
            val cx = box.centerX(); val cy = box.centerY()
            val l = (cx - side / 2).coerceIn(0, upright.width - 1)
            val t = (cy - side / 2).coerceIn(0, upright.height - 1)
            val w = side.coerceAtMost(upright.width - l).coerceAtLeast(1)
            val h = side.coerceAtMost(upright.height - t).coerceAtLeast(1)
            val crop = Bitmap.createBitmap(upright, l, t, w, h)
            return Bitmap.createScaledBitmap(crop, out, out, true)
        }
    }
}
