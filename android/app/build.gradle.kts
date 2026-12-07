import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

val localProps = Properties().apply {
    val f = rootProject.file("local.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}
fun lp(key: String) = "\"" + (localProps.getProperty(key) ?: "").trim() + "\""

android {
    namespace = "vn.bepam.app"
    compileSdk = 37

    defaultConfig {
        applicationId = "vn.bepam.app"
        minSdk = 26
        targetSdk = 37
        versionCode = 1
        versionName = "1.0.0"
        // ML Kit bundled kèm thư viện native cho mọi ABI — chỉ giữ máy thật (arm64) + máy ảo (x86_64)
        ndk { abiFilters += listOf("arm64-v8a", "x86_64") }
        buildConfigField("String", "DEFAULT_SERVER", "\"http://10.0.2.2:4000\"")
        buildConfigField("String", "FIREBASE_API_KEY", lp("FIREBASE_API_KEY"))
        buildConfigField("String", "FIREBASE_APP_ID", lp("FIREBASE_APP_ID"))
        buildConfigField("String", "FIREBASE_PROJECT_ID", lp("FIREBASE_PROJECT_ID"))
        buildConfigField("String", "FIREBASE_STORAGE_BUCKET", lp("FIREBASE_STORAGE_BUCKET"))
    }

    buildTypes {
        release {
            // R8 thu gọn code + bỏ resource thừa; ký bằng debug keystore để cài thử được
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    // Model TFLite phải để nguyên (không nén) để map thẳng vào bộ nhớ
    androidResources {
        noCompress += "tflite"
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    packaging {
        resources.excludes += setOf("/META-INF/{AL2.0,LGPL2.1}", "META-INF/INDEX.LIST", "META-INF/DEPENDENCIES")
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2026.09.00")
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended:1.7.8")
    debugImplementation("androidx.compose.ui:ui-tooling")

    implementation("androidx.core:core-ktx:1.19.1")
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("androidx.navigation:navigation-compose:2.10.2")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.11.0")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.11.0")
    implementation("androidx.datastore:datastore-preferences:1.2.1")

    // Mạng
    implementation("com.squareup.retrofit2:retrofit:2.12.0")
    implementation("com.squareup.retrofit2:converter-kotlinx-serialization:2.12.0")
    implementation("com.squareup.okhttp3:okhttp:5.5.1")
    implementation("com.squareup.okhttp3:logging-interceptor:5.5.1")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.10.2")
    implementation("io.socket:socket.io-client:2.1.2") {
        exclude(group = "org.json", module = "json")
    }

    // Ảnh
    implementation("io.coil-kt.coil3:coil-compose:3.6.3")
    implementation("io.coil-kt.coil3:coil-network-okhttp:3.6.3")

    // Camera + ML Kit (bundled model, chạy offline)
    val camerax = "1.6.2"
    implementation("androidx.camera:camera-core:$camerax")
    implementation("androidx.camera:camera-camera2:$camerax")
    implementation("androidx.camera:camera-lifecycle:$camerax")
    implementation("androidx.camera:camera-view:$camerax")
    implementation("com.google.mlkit:face-detection:16.1.7")
    implementation("com.google.mlkit:barcode-scanning:17.3.0")

    // Nhận diện khuôn mặt: MobileFaceNet chạy bằng LiteRT (TensorFlow Lite)
    implementation("com.google.ai.edge.litert:litert:1.4.2")
    // Mở khoá phiên bằng vân tay / khuôn mặt của máy
    implementation("androidx.biometric:biometric:1.1.0")
    implementation("androidx.fragment:fragment-ktx:1.9.1") // FragmentActivity cho BiometricPrompt (bản mới, khớp activity 1.13)

    testImplementation("junit:junit:4.13.2")

    // Firebase (khởi tạo tay, không dùng plugin google-services)
    implementation(platform("com.google.firebase:firebase-bom:35.1.0"))
    implementation("com.google.firebase:firebase-storage")
    implementation("com.google.firebase:firebase-firestore")
}
