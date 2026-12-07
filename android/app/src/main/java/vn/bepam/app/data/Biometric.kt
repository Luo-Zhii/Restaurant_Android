package vn.bepam.app.data

import android.content.Context
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity

/** androidx.biometric: vân tay / face unlock của máy (hoặc mã PIN máy làm dự phòng) */
object Biometric {
    private const val AUTH = BIOMETRIC_WEAK or DEVICE_CREDENTIAL

    /** null = dùng được; khác null = lý do không dùng được (hiện cho người dùng) */
    fun unavailableReason(context: Context): String? = when (BiometricManager.from(context).canAuthenticate(AUTH)) {
        BiometricManager.BIOMETRIC_SUCCESS -> null
        BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> "Máy chưa cài vân tay/khuôn mặt hoặc khoá màn hình"
        BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE -> "Máy không có cảm biến sinh trắc học"
        BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE -> "Cảm biến đang bận, thử lại sau"
        else -> "Máy không hỗ trợ mở khoá sinh trắc học"
    }

    fun prompt(activity: FragmentActivity, title: String, subtitle: String, onSuccess: () -> Unit, onFail: (String) -> Unit) {
        val p = BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = onSuccess()
            override fun onAuthenticationError(code: Int, msg: CharSequence) = onFail(msg.toString())
        })
        p.authenticate(
            BiometricPrompt.PromptInfo.Builder()
                .setTitle(title).setSubtitle(subtitle)
                .setAllowedAuthenticators(AUTH)
                .build(),
        )
    }
}
