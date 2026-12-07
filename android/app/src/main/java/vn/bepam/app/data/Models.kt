package vn.bepam.app.data

import kotlinx.serialization.Serializable

@Serializable
data class User(
    val id: Int,
    val role: String,
    val full_name: String,
    val email: String? = null,
    val phone: String? = null,
    val points: Int = 0,
    val face_photo_url: String? = null,
    val birthday: String? = null,
    val allergies: String = "",
    val preferences: String = "",
    val vip: Boolean = false,
) {
    val isStaff get() = role != "customer"
    val roleLabel get() = when (role) {
        "admin" -> "Quản trị"; "manager" -> "Quản lý"; "kitchen" -> "Bếp"; "staff" -> "Phục vụ"; else -> "Khách hàng"
    }
    /** "hải sản, đậu phộng" → [hải sản, đậu phộng] */
    val allergyList get() = allergies.split(',', ';').map { it.trim().lowercase() }.filter { it.isNotEmpty() }
}

@Serializable data class AuthRes(val token: String, val user: User, val attendance: Attendance? = null, val face_match: FaceMatch? = null, val enrolled_now: Boolean = false)
@Serializable data class LoginReq(val email: String, val password: String)
@Serializable data class RegisterReq(val full_name: String, val email: String, val phone: String?, val password: String)
@Serializable
data class UpdateMeReq(
    val full_name: String? = null,
    val phone: String? = null,
    val password: String? = null,
    val birthday: String? = null,
    val allergies: String? = null,
    val preferences: String? = null,
)

@Serializable data class Category(val id: Int, val name: String, val sort: Int = 0)

@Serializable
data class Dish(
    val id: Int,
    val category_id: Int? = null,
    val name: String,
    val description: String = "",
    val price: Int,
    val image_url: String? = null,
    val available: Boolean = true,
    val prep_minutes: Int = 10,
    val category_name: String? = null,
    val can_make: Int? = null,
    val avg_rating: Double = 0.0,
    val reviews: Int = 0,
    val sold_30d: Int = 0,
    val sold_out: Boolean = false,
    val course: String = "main",
    val allergens: List<String> = emptyList(),
    val is_signature: Boolean = false,
)

@Serializable
data class DishOption(
    val id: Int,
    val group_name: String,
    val name: String,
    val price_delta: Int = 0,
    val required: Boolean = false,
)

@Serializable
data class Review(
    val id: Int,
    val rating: Int,
    val comment: String = "",
    val image_url: String? = null,
    val full_name: String? = null,
    val created_at: String = "",
)

@Serializable
data class Pairing(val id: Int, val name: String, val price: Int, val image_url: String? = null, val description: String = "")

@Serializable
data class DishDetail(
    val id: Int,
    val name: String,
    val description: String = "",
    val price: Int,
    val image_url: String? = null,
    val category_name: String? = null,
    val prep_minutes: Int = 10,
    val can_make: Int? = null,
    val avg_rating: Double = 0.0,
    val sold_30d: Int = 0,
    val sold_out: Boolean = false,
    val course: String = "main",
    val allergens: List<String> = emptyList(),
    val is_signature: Boolean = false,
    val reviews: List<Review> = emptyList(),
    val options: List<DishOption> = emptyList(),
    val pairing: Pairing? = null,
) {
    fun toDish() = Dish(id = id, name = name, description = description, price = price, image_url = image_url,
        can_make = can_make, sold_out = sold_out, avg_rating = avg_rating, course = course, allergens = allergens,
        is_signature = is_signature)
}

@Serializable
data class Recommend(val id: Int, val name: String, val price: Int, val image_url: String? = null, val confidence: Double = 0.0)

@Serializable data class TableInfo(val id: Int, val code: String, val seats: Int = 4)
@Serializable data class Promo(val code: String, val percent: Int)

@Serializable data class ItemOption(val id: Int = 0, val group: String = "", val name: String, val price_delta: Int = 0)

@Serializable
data class OrderItem(
    val id: Int,
    val dish_id: Int? = null,
    val name: String,
    val unit_price: Int,
    val qty: Int,
    val note: String = "",
    val status: String,
    val image_url: String? = null,
    val course: String = "main",
    val options: List<ItemOption> = emptyList(),
    val allergens: List<String> = emptyList(),
)

@Serializable data class AllergyAlert(val item_id: Int, val name: String, val allergens: List<String> = emptyList())
@Serializable data class Payment(val id: Int, val amount: Int, val tip: Int = 0, val method: String, val note: String = "")

@Serializable
data class Order(
    val id: Int,
    val code: String,
    val table_id: Int? = null,
    val customer_id: Int? = null,
    val status: String,
    val note: String = "",
    val subtotal: Int = 0,
    val discount: Int = 0,
    val service_charge: Int = 0,
    val vat: Int = 0,
    val tip: Int = 0,
    val total: Int = 0,
    val paid_amount: Int = 0,
    val remaining: Int = 0,
    val promo_code: String? = null,
    val points_used: Int = 0,
    val points_earned: Int = 0,
    val payment_method: String? = null,
    val created_at: String = "",
    val table_code: String? = null,
    val table_area: String? = null,
    val customer_name: String? = null,
    val guests: Int = 1,
    val coursed: Boolean = false,
    val reservation_code: String? = null,
    val occasion: String? = null,
    val items: List<OrderItem> = emptyList(),
    val payments: List<Payment> = emptyList(),
    val allergy_alerts: List<AllergyAlert> = emptyList(),
)

@Serializable data class ItemReq(val dish_id: Int, val qty: Int, val note: String = "", val options: List<Int> = emptyList())
@Serializable
data class CreateOrderReq(
    val table_token: String? = null,
    val items: List<ItemReq>,
    val note: String = "",
    val promo_code: String? = null,
    val points_use: Int = 0,
)
@Serializable data class AddItemsReq(val items: List<ItemReq>)
@Serializable data class StatusReq(val status: String)
@Serializable data class EmailReq(val email: String? = null)
@Serializable data class ItemStatusRes(val order: Order)
@Serializable data class FireRes(val order: Order, val fired: String? = null)
@Serializable class Empty

@Serializable
data class Attendance(
    val id: Int,
    val user_id: Int,
    val work_date: String = "",
    val check_in: String,
    val check_out: String? = null,
    val hours: Double? = null,
    val face_score: Double? = null,
)
@Serializable data class ScanUser(val id: Int, val full_name: String, val role: String)
@Serializable data class ScanRes(val action: String, val user: ScanUser, val attendance: Attendance, val face_match: FaceMatch? = null, val enrolled_now: Boolean = false)

@Serializable
data class Photo(
    val id: Int,
    val url: String,
    val caption: String = "",
    val storage: String = "server",
    val created_at: String = "",
    val full_name: String? = null,
)
@Serializable data class PhotoUrlReq(val url: String, val storage: String, val caption: String)
@Serializable data class PhotoEmailReq(val to: String, val message: String, val photo_ids: List<Int>)
@Serializable data class MailRes(val ok: Boolean, val error: String? = null, val outbox: Boolean? = null)

@Serializable
data class Material(
    val id: Int,
    val code: String,
    val name: String,
    val unit: String,
    val stock: Double = 0.0,
    val min_stock: Double = 0.0,
    val supplier_name: String? = null,
    val low: Boolean = false,
)

@Serializable
data class Stocktake(
    val id: Int,
    val code: String,
    val status: String,
    val note: String = "",
    val created_at: String = "",
    val line_count: Int = 0,
    val counted: Int = 0,
    val diffs: Int = 0,
)

@Serializable
data class StocktakeLine(
    val material_id: Int,
    val code: String,
    val name: String,
    val unit: String,
    val system_qty: Double,
    val counted_qty: Double? = null,
    val reason: String = "",
)
@Serializable data class StocktakeDetail(val id: Int, val code: String, val status: String, val lines: List<StocktakeLine> = emptyList())
@Serializable data class CountLine(val material_id: Int, val counted_qty: Double, val reason: String = "")
@Serializable data class CountsReq(val lines: List<CountLine>)
@Serializable data class Health(val ok: Boolean)

// ===== Cài đặt nhà hàng =====
@Serializable data class Billing(val service_charge_pct: Double = 5.0, val vat_pct: Double = 8.0)
@Serializable data class RestaurantInfo(val name: String = "Bếp Ấm", val address: String = "", val phone: String = "", val email: String = "")
@Serializable
data class RsvConfig(
    val open: String = "11:00",
    val last_seating: String = "21:00",
    val duration_minutes: Int = 120,
    val deposit_min_party: Int = 6,
    val deposit_per_guest: Int = 200000,
)
@Serializable
data class AppSettings(
    val restaurant: RestaurantInfo = RestaurantInfo(),
    val billing: Billing = Billing(),
    val reservation: RsvConfig = RsvConfig(),
)

// ===== Đặt bàn =====
@Serializable data class Slot(val time: String, val available: Boolean, val table_code: String? = null, val area: String? = null)
@Serializable
data class Availability(
    val date: String,
    val party_size: Int,
    val areas: List<String> = emptyList(),
    val slots: List<Slot> = emptyList(),
    val deposit: Int = 0,
    val duration_minutes: Int = 120,
)

@Serializable
data class Reservation(
    val id: Int,
    val code: String,
    val customer_id: Int? = null,
    val guest_name: String = "",
    val guest_phone: String = "",
    val guest_email: String? = null,
    val party_size: Int,
    val reserved_at: String,
    val duration_minutes: Int = 120,
    val table_code: String? = null,
    val table_area: String? = null,
    val area_pref: String? = null,
    val occasion: String = "",
    val special_requests: String = "",
    val status: String,
    val deposit_amount: Int = 0,
    val deposit_paid: Boolean = false,
    val vip: Boolean? = null,
    val allergies: String? = null,
    val visits: Int = 0,
)

@Serializable
data class ReservationReq(
    val date: String,
    val time: String,
    val party_size: Int,
    val area: String? = null,
    val occasion: String = "",
    val special_requests: String = "",
    val guest_name: String? = null,
    val guest_phone: String? = null,
    val guest_email: String? = null,
    val waitlist: Boolean = false,
)
@Serializable data class ReservationPatch(val date: String? = null, val time: String? = null, val party_size: Int? = null)
@Serializable data class ReasonReq(val reason: String = "")

// ===== Phục vụ tại bàn =====
@Serializable data class ServiceReq(val table_token: String, val kind: String, val note: String = "")
@Serializable
data class ServiceRequest(
    val id: Int,
    val kind: String,
    val note: String? = null,
    val created_at: String = "",
    val table_code: String? = null,
    val duplicate: Boolean = false,
)
@Serializable
data class FeedbackReq(val order_id: Int, val food: Int, val service: Int, val ambience: Int, val nps: Int, val comment: String)

@Serializable
data class FloorTable(
    val id: Int,
    val code: String,
    val seats: Int = 4,
    val area: String = "",
    val shape: String? = null,
    val state: String = "free",
    val order_id: Int? = null,
    val order_code: String? = null,
    val order_status: String? = null,
    val order_total: Int? = null,
    val guests: Int? = null,
    val seated_at: String? = null,
    val waiter_name: String? = null,
    val vip: Boolean? = null,
    val customer_name: String? = null,
    val next_rsv_id: Int? = null,
    val next_rsv_code: String? = null,
    val next_rsv_at: String? = null,
    val next_rsv_name: String? = null,
    val next_rsv_party: Int? = null,
    val next_rsv_occasion: String? = null,
    val requests: List<ServiceRequest> = emptyList(),
    val held_items: Int = 0,
)
@Serializable data class Floor(val areas: List<String> = emptyList(), val tables: List<FloorTable> = emptyList())

object Labels {
    fun order(s: String) = when (s) {
        "pending" -> "Chờ bếp nhận"; "cooking" -> "Đang chuẩn bị"; "ready" -> "Đã xong"
        "served" -> "Đã phục vụ"; "paid" -> "Đã thanh toán"; "cancelled" -> "Đã huỷ"; else -> s
    }
    fun item(s: String) = when (s) {
        "held" -> "Chờ lên món"; "pending" -> "Chờ"; "cooking" -> "Đang nấu"; "done" -> "Xong"; "cancelled" -> "Huỷ"; else -> s
    }
    val COURSES = listOf("amuse", "starter", "soup", "main", "dessert", "drink")
    fun course(c: String) = when (c) {
        "amuse" -> "Món chào"; "starter" -> "Khai vị"; "soup" -> "Súp"; "main" -> "Món chính"
        "dessert" -> "Tráng miệng"; "drink" -> "Đồ uống & rượu"; else -> c
    }
    fun rsv(s: String) = when (s) {
        "pending" -> "Chờ đặt cọc"; "confirmed" -> "Đã xác nhận"; "seated" -> "Đã nhận bàn"; "completed" -> "Hoàn tất"
        "cancelled" -> "Đã huỷ"; "no_show" -> "Không đến"; "waitlist" -> "Danh sách chờ"; else -> s
    }
    fun service(k: String) = when (k) {
        "call_waiter" -> "Gọi phục vụ"; "bill" -> "Xin hoá đơn"; "water" -> "Xin nước"; else -> "Yêu cầu khác"
    }
    val OCCASIONS = listOf("Sinh nhật", "Kỷ niệm", "Công việc", "Hẹn hò", "Gia đình")
    val COMMON_ALLERGENS = listOf("hải sản", "đậu phộng", "sữa", "gluten", "trứng", "đậu nành", "hạt cây", "cồn")
}

// ===== v3: khuôn mặt, VietQR, trợ lý AI =====
@Serializable data class FaceMatch(val score: Double? = null, val threshold: Double? = null, val method: String? = null)
@Serializable data class FaceStatus(val enrolled: Boolean = false, val face_model: String? = null, val enrolled_at: String? = null)
@Serializable data class EnrollRes(val enrolled: Boolean = false, val samples: Int? = null)

@Serializable
data class VietQr(
    val payload: String = "",
    val amount: Int = 0,
    val content: String = "",
    val png: String = "",
    val bank_name: String = "",
    val account_no: String = "",
    val account_name: String = "",
)

@Serializable data class AiMessage(val role: String, val content: String)
@Serializable data class AiChatReq(val messages: List<AiMessage>, val mode: String = "guest")
@Serializable data class AiDish(val id: Int, val name: String, val price: Int = 0, val image_url: String? = null)
@Serializable data class AiChatRes(val reply: String = "", val dishes: List<AiDish> = emptyList(), val source: String = "rules")
