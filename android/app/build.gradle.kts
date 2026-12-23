plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val run = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()

android {
    namespace = "com.yadaojiao.langda"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.yadaojiao.langda"
        minSdk = 24
        targetSdk = 34
        versionCode = run
        versionName = "1.0.$run"
    }

    // 簽名金鑰放在 repo 裡，每次雲端打包出來的 APK 才能直接覆蓋安裝更新
    signingConfigs {
        create("langda") {
            storeFile = file("../langda.keystore")
            storePassword = "langda1661"
            keyAlias = "langda"
            keyPassword = "langda1661"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("langda")
        }
        debug {
            signingConfig = signingConfigs.getByName("langda")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}
