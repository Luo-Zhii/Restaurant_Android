# Model JSON (kotlinx.serialization) + interface Retrofit
-keepattributes Signature, InnerClasses, EnclosingMethod, *Annotation*, RuntimeVisibleAnnotations, RuntimeVisibleParameterAnnotations
-keep class vn.bepam.app.data.** { *; }
-keepclassmembers class vn.bepam.app.data.** { *** Companion; kotlinx.serialization.KSerializer serializer(...); }
-keep,allowobfuscation,allowshrinking interface retrofit2.Call
-keep,allowobfuscation,allowshrinking class kotlin.coroutines.Continuation

# Socket.IO client (Java) dùng org.json + OkHttp
-keep class io.socket.** { *; }
-dontwarn io.socket.**
-dontwarn org.json.**
-dontwarn okhttp3.internal.platform.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
