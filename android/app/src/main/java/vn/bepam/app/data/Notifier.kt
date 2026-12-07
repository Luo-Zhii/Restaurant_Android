package vn.bepam.app.data

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import vn.bepam.app.MainActivity
import vn.bepam.app.R

/**
 * Thông báo cục bộ (không cần FCM): socket báo món/đơn xong hoặc đặt bàn được xác nhận
 * → bắn notification kênh "Đơn hàng". Chỉ cho khách (nhân viên đã có màn bếp/sơ đồ).
 */
object Notifier {
    private const val CHANNEL = "orders"
    private lateinit var app: Context
    private val lastOrder = mutableMapOf<Int, Pair<String, Map<Int, String>>>() // id → (status, item statuses)
    private val lastRsv = mutableMapOf<Int, String>()

    fun init(context: Context) {
        app = context.applicationContext
        if (Build.VERSION.SDK_INT >= 26) {
            val ch = NotificationChannel(CHANNEL, "Đơn hàng", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Món đã xong, đơn sẵn sàng, đặt bàn được xác nhận"
            }
            app.getSystemService(NotificationManager::class.java).createNotificationChannel(ch)
        }
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        scope.launch { Realtime.orders.collect(::onOrder) }
        scope.launch { Realtime.reservations.collect(::onReservation) }
    }

    fun permitted(): Boolean = Build.VERSION.SDK_INT < 33 ||
        ContextCompat.checkSelfPermission(app, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    private fun mine(customerId: Int?, orderId: Int? = null): Boolean {
        val u = Session.user.value
        if (u?.isStaff == true) return false
        return (u != null && customerId == u.id) || (orderId != null && Realtime.isWatching(orderId))
    }

    @Synchronized
    private fun onOrder(o: Order) {
        val prev = lastOrder[o.id]
        lastOrder[o.id] = o.status to o.items.associate { it.id to it.status }
        if (prev == null || !mine(o.customer_id, o.id)) return
        val (prevStatus, prevItems) = prev
        when {
            o.status == "ready" && prevStatus != "ready" ->
                show(o.id, "Món đã sẵn sàng", "Đơn ${o.code}${o.table_code?.let { " · bàn $it" } ?: ""}: tất cả món đã xong, phục vụ đang mang ra.")
            else -> o.items.filter { it.status == "done" && prevItems[it.id] != null && prevItems[it.id] != "done" }
                .takeIf { it.isNotEmpty() }
                ?.let { done -> show(o.id, "Món đã xong", done.joinToString { "${it.qty}× ${it.name}" } + " — đơn ${o.code}") }
        }
    }

    /** Ghi nhớ trạng thái đơn hiện tại (khi mở màn đơn) để lần đổi sau mới báo */
    @Synchronized fun remember(o: Order) { lastOrder[o.id] = o.status to o.items.associate { it.id to it.status } }
    @Synchronized fun remember(r: Reservation) { lastRsv[r.id] = r.status }

    @Synchronized
    private fun onReservation(r: Reservation) {
        val prev = lastRsv.put(r.id, r.status)
        if (!mine(r.customer_id)) return
        if (r.status == "confirmed" && prev != "confirmed")
            show(100000 + r.id, "Đặt bàn đã xác nhận", "${r.code}: ${r.party_size} khách lúc ${r.reserved_at.substring(11, 16)} — hẹn gặp quý khách!")
    }

    private fun show(id: Int, title: String, text: String) {
        if (!permitted()) return
        val open = PendingIntent.getActivity(app, id, Intent(app, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val n = NotificationCompat.Builder(app, CHANNEL)
            .setSmallIcon(R.drawable.ic_notify)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(open)
            .build()
        runCatching { NotificationManagerCompat.from(app).notify(id, n) }
    }
}
