plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val run = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()

android {
    namespace = "com.yadaojiao.loneduck"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.yadaojiao.loneduck"
        minSdk = 24
        targetSdk = 34
        versionCode = run
        versionName = "1.0.$run"
    }

    // 簽名金鑰從 GitHub 的 Secrets 來（雲端打包時寫成檔案），不放在 repo 裡。
    // 每一版都用同一把金鑰簽，新版才能直接覆蓋安裝。
    val ksFile = System.getenv("LONEDUCK_KEYSTORE_FILE")
    val ksPass = System.getenv("LONEDUCK_KEYSTORE_PASSWORD")
    signingConfigs {
        create("loneduck") {
            if (ksFile != null && ksPass != null) {
                storeFile = file(ksFile)
                storePassword = ksPass
                keyAlias = "langda"
                keyPassword = ksPass
            } else {
                // 沒設定 Secrets（例如自己電腦上測試）：用 Android 預設的除錯金鑰
                val dbg = signingConfigs.getByName("debug")
                storeFile = dbg.storeFile
                storePassword = dbg.storePassword
                keyAlias = dbg.keyAlias
                keyPassword = dbg.keyPassword
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("loneduck")
        }
        debug {
            signingConfig = signingConfigs.getByName("loneduck")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.webkit:webkit:1.11.0")
    // App 裡的 Google 登入（系統原生的帳號選擇畫面）
    implementation("androidx.credentials:credentials:1.3.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.3.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")
}
