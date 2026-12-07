package vn.bepam.app.face

import kotlin.math.sqrt

/** Toán vector cho embedding khuôn mặt — thuần Kotlin để unit test trên JVM */
object FaceMath {
    const val MODEL = "mobilefacenet-192"
    const val DIM = 192

    fun l2Normalize(v: FloatArray): FloatArray {
        var sum = 0.0
        for (x in v) sum += x.toDouble() * x
        val n = sqrt(sum)
        if (n == 0.0) return v.copyOf()
        return FloatArray(v.size) { (v[it] / n).toFloat() }
    }

    fun cosine(a: FloatArray, b: FloatArray): Float {
        require(a.size == b.size) { "Hai embedding khác số chiều" }
        var dot = 0.0; var na = 0.0; var nb = 0.0
        for (i in a.indices) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i] }
        if (na == 0.0 || nb == 0.0) return 0f
        return (dot / (sqrt(na) * sqrt(nb))).toFloat()
    }

    /** Trung bình nhiều khung (đã chuẩn hoá) rồi chuẩn hoá lại — dùng khi đăng ký */
    fun average(list: List<FloatArray>): FloatArray {
        require(list.isNotEmpty()) { "Chưa có khung nào" }
        val out = FloatArray(list[0].size)
        for (v in list) for (i in out.indices) out[i] += v[i]
        for (i in out.indices) out[i] /= list.size
        return l2Normalize(out)
    }

    /** Chuỗi JSON gửi trong field multipart `embedding` */
    fun toJson(v: FloatArray): String = v.joinToString(",", "[", "]") { "%.6f".format(java.util.Locale.US, it) }

    /** Ảnh ARGB (int pixel) → tensor RGB chuẩn hoá (x − 127.5) / 128 */
    fun normalizePixels(pixels: IntArray, out: FloatArray, offset: Int = 0) {
        var j = offset
        for (p in pixels) {
            out[j++] = (((p shr 16) and 0xFF) - 127.5f) / 128f
            out[j++] = (((p shr 8) and 0xFF) - 127.5f) / 128f
            out[j++] = ((p and 0xFF) - 127.5f) / 128f
        }
    }
}
