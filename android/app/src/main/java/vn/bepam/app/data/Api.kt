package vn.bepam.app.data

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.RequestBody
import retrofit2.HttpException
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import retrofit2.http.*
import java.io.IOException
import java.util.concurrent.TimeUnit

interface BepAmApi {
    @GET("api/health") suspend fun health(): Health

    // Tài khoản
    @POST("api/auth/login") suspend fun login(@Body b: LoginReq): AuthRes
    @POST("api/auth/register") suspend fun register(@Body b: RegisterReq): AuthRes
    @Multipart @POST("api/auth/qr-login")
    suspend fun qrLogin(@PartMap parts: Map<String, @JvmSuppressWildcards RequestBody>, @Part photo: MultipartBody.Part): AuthRes
    @GET("api/auth/me") suspend fun me(): User
    @PUT("api/auth/me") suspend fun updateMe(@Body b: UpdateMeReq): User

    // Thực đơn
    @GET("api/categories") suspend fun categories(): List<Category>
    @GET("api/dishes") suspend fun dishes(
        @Query("q") q: String? = null,
        @Query("category_id") categoryId: Int? = null,
        @Query("sort") sort: String? = null,
        @Query("course") course: String? = null,
        @Query("signature") signature: String? = null,
        @Query("exclude_allergens") excludeAllergens: String? = null,
    ): List<Dish>
    @GET("api/dishes/{id}") suspend fun dish(@Path("id") id: Int): DishDetail
    @GET("api/dishes/{id}/recommend") suspend fun recommend(@Path("id") id: Int): List<Recommend>
    @Multipart @POST("api/dishes/{id}/reviews")
    suspend fun review(
        @Path("id") id: Int,
        @PartMap parts: Map<String, @JvmSuppressWildcards RequestBody>,
        @Part image: MultipartBody.Part?,
    ): Review
    @GET("api/tables/by-token/{token}") suspend fun tableByToken(@Path("token") token: String): TableInfo
    @GET("api/promotions/{code}") suspend fun promo(@Path("code") code: String): Promo

    // Đơn
    @POST("api/orders") suspend fun createOrder(@Body b: CreateOrderReq): Order
    @POST("api/orders/{id}/items") suspend fun addItems(@Path("id") id: Int, @Body b: AddItemsReq): Order
    @GET("api/orders/mine") suspend fun myOrders(): List<Order>
    @GET("api/orders") suspend fun activeOrders(@Query("scope") scope: String = "active"): List<Order>
    @GET("api/orders/{id}") suspend fun order(@Path("id") id: Int): Order
    @PATCH("api/orders/{id}/status") suspend fun orderStatus(@Path("id") id: Int, @Body b: StatusReq): Order
    @PATCH("api/orders/items/{id}") suspend fun itemStatus(@Path("id") id: Int, @Body b: StatusReq): ItemStatusRes
    @POST("api/orders/{id}/email-invoice") suspend fun emailInvoice(@Path("id") id: Int, @Body b: EmailReq): MailRes

    @POST("api/orders/{id}/fire") suspend fun fire(@Path("id") id: Int, @Body b: Empty = Empty()): FireRes

    // Cài đặt + phục vụ tại bàn + đánh giá
    @GET("api/settings") suspend fun settings(): AppSettings
    @POST("api/service-requests") suspend fun serviceRequest(@Body b: ServiceReq): ServiceRequest
    @PATCH("api/service-requests/{id}") suspend fun doneServiceRequest(@Path("id") id: Int, @Body b: Empty = Empty()): ServiceRequest
    @POST("api/feedback") suspend fun feedback(@Body b: FeedbackReq): retrofit2.Response<Unit>
    @GET("api/floor") suspend fun floor(): Floor

    // Đặt bàn
    @GET("api/reservations/availability") suspend fun availability(
        @Query("date") date: String,
        @Query("party_size") partySize: Int,
        @Query("area") area: String? = null,
    ): Availability
    @POST("api/reservations") suspend fun reserve(@Body b: ReservationReq): Reservation
    @GET("api/reservations/mine") suspend fun myReservations(): List<Reservation>
    @GET("api/reservations") suspend fun reservationsOn(@Query("date") date: String): List<Reservation>
    @PATCH("api/reservations/{id}") suspend fun changeReservation(@Path("id") id: Int, @Body b: ReservationPatch): Reservation
    @POST("api/reservations/{id}/cancel") suspend fun cancelReservation(@Path("id") id: Int, @Body b: ReasonReq): Reservation
    @POST("api/reservations/{id}/seat") suspend fun seatReservation(@Path("id") id: Int, @Body b: Empty = Empty()): Reservation
    @POST("api/reservations/{id}/no-show") suspend fun noShow(@Path("id") id: Int, @Body b: Empty = Empty()): Reservation

    // v3: khuôn mặt (MobileFaceNet), VietQR, trợ lý AI
    @Multipart @POST("api/face/enroll")
    suspend fun faceEnroll(@PartMap parts: Map<String, @JvmSuppressWildcards RequestBody>, @Part photo: MultipartBody.Part?): EnrollRes
    @GET("api/face/status") suspend fun faceStatus(): FaceStatus
    @GET("api/orders/{id}/vietqr") suspend fun orderVietQr(@Path("id") id: Int): VietQr
    @GET("api/reservations/{id}/vietqr") suspend fun reservationVietQr(@Path("id") id: Int): VietQr
    @POST("api/ai/chat") suspend fun aiChat(@Body b: AiChatReq): AiChatRes

    // Ảnh (đề 10)
    @GET("api/photos") suspend fun photos(): List<Photo>
    @Multipart @POST("api/photos")
    suspend fun uploadPhoto(@PartMap parts: Map<String, @JvmSuppressWildcards RequestBody>, @Part image: MultipartBody.Part): Photo
    @POST("api/photos") suspend fun savePhotoUrl(@Body b: PhotoUrlReq): Photo
    @DELETE("api/photos/{id}") suspend fun deletePhoto(@Path("id") id: Int): retrofit2.Response<Unit>
    @POST("api/photos/email") suspend fun emailPhotos(@Body b: PhotoEmailReq): MailRes

    // Chấm công (đề 11)
    @Multipart @POST("api/attendance/scan")
    suspend fun attendanceScan(@PartMap parts: Map<String, @JvmSuppressWildcards RequestBody>, @Part photo: MultipartBody.Part): ScanRes
    @GET("api/attendance/me") suspend fun myAttendance(): List<Attendance>

    // Kho
    @GET("api/inventory/materials") suspend fun materials(@Query("low") low: String? = null, @Query("q") q: String? = null): List<Material>
    @GET("api/inventory/stocktakes") suspend fun stocktakes(): List<Stocktake>
    @GET("api/inventory/stocktakes/{id}") suspend fun stocktake(@Path("id") id: Int): StocktakeDetail
    @PUT("api/inventory/stocktakes/{id}/counts") suspend fun saveCounts(@Path("id") id: Int, @Body b: CountsReq): retrofit2.Response<Unit>
}

val json = Json {
    ignoreUnknownKeys = true
    coerceInputValues = true
    explicitNulls = false
    isLenient = true
}

/** Giữ Retrofit theo URL server hiện tại (đổi được trong Cài đặt) */
object ApiProvider {
    @Volatile private var cachedUrl: String? = null
    @Volatile private var cached: BepAmApi? = null

    val http: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS)
        .addInterceptor { chain ->
            val token = Session.token.value
            val req = if (token != null) chain.request().newBuilder().header("Authorization", "Bearer $token").build()
            else chain.request()
            chain.proceed(req)
        }
        .build()

    val api: BepAmApi
        get() {
            val url = Session.serverUrl.value.trimEnd('/') + "/"
            cached?.takeIf { cachedUrl == url }?.let { return it }
            return Retrofit.Builder()
                .baseUrl(url)
                .client(http)
                .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
                .build()
                .create(BepAmApi::class.java)
                .also { cached = it; cachedUrl = url }
        }

    /** Ảnh có url tương đối (/uploads/...) → ghép với server */
    fun imageUrl(url: String?): String? = when {
        url.isNullOrBlank() -> null
        url.startsWith("http") -> url
        else -> Session.serverUrl.value.trimEnd('/') + url
    }
}

/** Đổi exception thành câu tiếng Việt dễ hiểu */
fun Throwable.friendly(): String = when (this) {
    is HttpException -> {
        val body = response()?.errorBody()?.string()
        val msg = runCatching { json.parseToJsonElement(body!!).jsonObject["error"]?.jsonPrimitive?.content }.getOrNull()
        msg ?: when (code()) {
            401 -> "Phiên đăng nhập hết hạn, vui lòng đăng nhập lại"
            403 -> "Bạn không có quyền làm việc này"
            404 -> "Không tìm thấy dữ liệu"
            else -> "Lỗi máy chủ (${code()})"
        }
    }
    is IOException -> "Không kết nối được máy chủ. Kiểm tra mạng hoặc địa chỉ server trong Cài đặt."
    else -> message ?: "Có lỗi xảy ra"
}

suspend fun <T> safe(block: suspend BepAmApi.() -> T): Result<T> =
    runCatching { ApiProvider.api.block() }.recoverCatching { throw Exception(it.friendly(), it) }
