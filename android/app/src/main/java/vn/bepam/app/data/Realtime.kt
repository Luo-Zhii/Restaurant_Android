package vn.bepam.app.data

import android.util.Log
import io.socket.client.IO
import io.socket.client.Socket
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/**
 * Socket.IO tới server: khách theo dõi đơn ("watch-order"), nhân viên tự vào phòng bếp
 * (server dựa vào token) để nhận "order:new"/"order:updated".
 */
object Realtime {
    private var socket: Socket? = null
    private val watching = mutableSetOf<Int>()

    private val _orders = MutableSharedFlow<Order>(extraBufferCapacity = 32, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    val orders: SharedFlow<Order> = _orders
    /** Tên sự kiện bất kỳ từ server (service:request, reservation:*, order:*) — màn nhân viên tải lại */
    private val _events = MutableSharedFlow<String>(extraBufferCapacity = 32, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    val events: SharedFlow<String> = _events
    private val _reservations = MutableSharedFlow<Reservation>(extraBufferCapacity = 16, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    val reservations: SharedFlow<Reservation> = _reservations
    private val _connected = MutableStateFlow(false)
    val connected: StateFlow<Boolean> = _connected

    @Synchronized
    fun connect() {
        if (socket != null) return
        val opts = IO.Options().apply {
            transports = arrayOf("websocket", "polling")
            reconnection = true
            Session.token.value?.let { auth = mapOf("token" to it) }
        }
        val s = runCatching { IO.socket(Session.serverUrl.value, opts) }.getOrElse {
            Log.w("Realtime", "Không tạo được socket", it); return
        }
        s.on(Socket.EVENT_CONNECT) {
            _connected.value = true
            synchronized(watching) { watching.forEach { id -> s.emit("watch-order", id) } }
        }
        s.on(Socket.EVENT_DISCONNECT) { _connected.value = false }
        val onOrder = { args: Array<Any?> ->
            args.firstOrNull()?.toString()?.let { raw ->
                runCatching { json.decodeFromString(Order.serializer(), raw) }.onSuccess { _orders.tryEmit(it) }
            }
            Unit
        }
        s.on("order:new") { onOrder(it); _events.tryEmit("order:new") }
        s.on("order:updated") { onOrder(it); _events.tryEmit("order:updated") }
        listOf("service:request", "service:done", "reservation:new", "reservation:updated", "attendance").forEach { ev ->
            s.on(ev) { args ->
                _events.tryEmit(ev)
                if (ev.startsWith("reservation")) args.firstOrNull()?.toString()?.let { raw ->
                    runCatching { json.decodeFromString(Reservation.serializer(), raw) }.onSuccess { _reservations.tryEmit(it) }
                }
            }
        }
        s.connect()
        socket = s
    }

    @Synchronized
    fun reconnect() {
        socket?.off(); socket?.disconnect(); socket = null
        _connected.value = false
        connect()
    }

    fun watch(orderId: Int) {
        synchronized(watching) { watching += orderId }
        connect()
        socket?.emit("watch-order", orderId)
    }

    fun isWatching(orderId: Int) = synchronized(watching) { orderId in watching }

    fun unwatch(orderId: Int) {
        synchronized(watching) { watching -= orderId }
        socket?.emit("unwatch-order", orderId)
    }
}
