package vn.bepam.app.face

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.sqrt

class FaceMathTest {
    private fun norm(v: FloatArray) = sqrt(v.sumOf { it.toDouble() * it })

    @Test fun l2NormalizeGivesUnitLength() {
        val v = FaceMath.l2Normalize(floatArrayOf(3f, 4f))
        assertEquals(0.6f, v[0], 1e-6f)
        assertEquals(0.8f, v[1], 1e-6f)
        assertEquals(1.0, norm(v), 1e-6)
    }

    @Test fun l2NormalizeKeepsZeroVector() {
        val v = FaceMath.l2Normalize(floatArrayOf(0f, 0f, 0f))
        assertTrue(v.all { it == 0f })
    }

    @Test fun cosineOfSameDirectionIsOne() {
        assertEquals(1f, FaceMath.cosine(floatArrayOf(1f, 2f, 3f), floatArrayOf(2f, 4f, 6f)), 1e-6f)
    }

    @Test fun cosineOfOrthogonalIsZeroAndOppositeIsMinusOne() {
        assertEquals(0f, FaceMath.cosine(floatArrayOf(1f, 0f), floatArrayOf(0f, 5f)), 1e-6f)
        assertEquals(-1f, FaceMath.cosine(floatArrayOf(1f, 1f), floatArrayOf(-2f, -2f)), 1e-6f)
    }

    @Test fun averageIsNormalized() {
        val a = FaceMath.l2Normalize(floatArrayOf(1f, 0f, 0f))
        val b = FaceMath.l2Normalize(floatArrayOf(0f, 1f, 0f))
        val avg = FaceMath.average(listOf(a, b))
        assertEquals(1.0, norm(avg), 1e-6)
        assertEquals(avg[0], avg[1], 1e-6f)
    }

    @Test fun normalizePixelsMapsToMinusOneOne() {
        val out = FloatArray(6)
        FaceMath.normalizePixels(intArrayOf(0xFF000000.toInt(), 0xFFFFFFFF.toInt()), out)
        assertEquals(-127.5f / 128f, out[0], 1e-6f)
        assertEquals(127.5f / 128f, out[5], 1e-6f)
    }

    @Test fun jsonHasDimensionCount() {
        val json = FaceMath.toJson(FloatArray(FaceMath.DIM) { 0.1f })
        assertTrue(json.startsWith("[") && json.endsWith("]"))
        assertEquals(FaceMath.DIM, json.trim('[', ']').split(",").size)
    }
}
