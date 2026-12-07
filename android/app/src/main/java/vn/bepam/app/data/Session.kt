package vn.bepam.app.data

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import vn.bepam.app.BuildConfig

private val Context.store by preferencesDataStore("bepam")

/** Phiên đăng nhập + cấu hình, lưu bằng DataStore */
object Session {
    private val KEY_URL = stringPreferencesKey("server_url")
    private val KEY_TOKEN = stringPreferencesKey("token")
    private val KEY_USER = stringPreferencesKey("user")
    private val KEY_BIO = booleanPreferencesKey("biometric_lock")

    private lateinit var app: Context
    private val _serverUrl = MutableStateFlow(BuildConfig.DEFAULT_SERVER)
    private val _token = MutableStateFlow<String?>(null)
    private val _user = MutableStateFlow<User?>(null)
    val serverUrl: StateFlow<String> = _serverUrl
    val token: StateFlow<String?> = _token
    val user: StateFlow<User?> = _user
    private val _biometric = MutableStateFlow(false)
    /** Mở app phải qua vân tay/khuôn mặt của máy mới vào phiên đã lưu */
    val biometricLock: StateFlow<Boolean> = _biometric

    suspend fun load(context: Context) {
        app = context.applicationContext
        val p = app.store.data.first()
        p[KEY_URL]?.let { _serverUrl.value = it }
        _token.value = p[KEY_TOKEN]
        _biometric.value = p[KEY_BIO] == true
        _user.value = p[KEY_USER]?.let { runCatching { json.decodeFromString(User.serializer(), it) }.getOrNull() }
    }

    suspend fun setServer(url: String) {
        val clean = url.trim().trimEnd('/').let { if (it.startsWith("http")) it else "http://$it" }
        _serverUrl.value = clean
        app.store.edit { it[KEY_URL] = clean }
    }

    suspend fun signIn(res: AuthRes) {
        _token.value = res.token
        setUser(res.user)
        app.store.edit { it[KEY_TOKEN] = res.token }
        Realtime.reconnect()
    }

    suspend fun setUser(u: User) {
        _user.value = u
        app.store.edit { it[KEY_USER] = json.encodeToString(User.serializer(), u) }
    }

    suspend fun setBiometricLock(on: Boolean) {
        _biometric.value = on
        app.store.edit { it[KEY_BIO] = on }
    }

    suspend fun signOut() {
        _token.value = null
        _user.value = null
        _biometric.value = false
        app.store.edit { it.remove(KEY_TOKEN); it.remove(KEY_USER); it.remove(KEY_BIO) }
        Realtime.reconnect()
    }
}
