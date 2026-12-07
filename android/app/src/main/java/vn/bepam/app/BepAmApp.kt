package vn.bepam.app

import android.app.Application
import kotlinx.coroutines.runBlocking
import vn.bepam.app.data.CloudPhotos
import vn.bepam.app.data.Realtime
import vn.bepam.app.data.Session

class BepAmApp : Application() {
    override fun onCreate() {
        super.onCreate()
        // Đọc phiên đăng nhập trước khi vẽ màn đầu (DataStore nhỏ, nhanh)
        runBlocking { Session.load(this@BepAmApp) }
        CloudPhotos.init(this)
        Realtime.connect()
        vn.bepam.app.data.Notifier.init(this)
    }
}
