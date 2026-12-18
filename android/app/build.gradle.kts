plugins {
    id("com.android.application")
}

android {
    namespace = "com.example.foodorder"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.example.foodorder"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    // Giao diện Material 3, danh sách RecyclerView
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.recyclerview:recyclerview:1.3.2")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")

    // Gọi REST API: Retrofit + Gson (đổi JSON <-> đối tượng Java)
    implementation("com.squareup.retrofit2:retrofit:2.11.0")
    implementation("com.squareup.retrofit2:converter-gson:2.11.0")

    // Tải ảnh món ăn từ URL
    implementation("com.github.bumptech.glide:glide:4.16.0")

    // Quét mã QR bằng camera
    implementation("com.journeyapps:zxing-android-embedded:4.3.0")
}