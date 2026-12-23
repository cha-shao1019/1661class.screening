package com.yadaojiao.langda

import android.content.ContentValues
import android.content.Intent
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.webkit.JavascriptInterface
import java.io.File

/** 網頁裡的 window.LangdaApp：存檔、截整個螢幕、錄影、側邊按鈕 */
class Bridge(private val a: MainActivity) {

    @JavascriptInterface
    fun isApp(): Boolean = true

    @JavascriptInterface
    fun version(): String = try {
        a.packageManager.getPackageInfo(a.packageName, 0).versionName ?: ""
    } catch (_: Exception) { "" }

    /** 存到「下載／浪達投影」 */
    @JavascriptInterface
    fun saveFile(name: String, mime: String, b64: String): Boolean = try {
        val bytes = Base64.decode(b64, Base64.DEFAULT)
        val safe = name.replace(Regex("[\\\\/:*?\"<>|]"), " ")
        if (Build.VERSION.SDK_INT >= 29) {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, safe)
                put(MediaStore.Downloads.MIME_TYPE, mime)
                put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/浪達投影")
            }
            val uri = a.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: throw Exception("no uri")
            a.contentResolver.openOutputStream(uri)?.use { it.write(bytes) } ?: throw Exception("no stream")
        } else {
            @Suppress("DEPRECATION")
            val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "浪達投影")
            dir.mkdirs()
            File(dir, safe).writeBytes(bytes)
        }
        true
    } catch (_: Exception) {
        false
    }

    @JavascriptInterface
    fun captureScreen() = a.runOnUiThread { a.askProjection(false) }

    @JavascriptInterface
    fun startRecording() = a.runOnUiThread { a.askProjection(true) }

    @JavascriptInterface
    fun stopRecording() = a.runOnUiThread { CaptureService.stop(a) }

    @JavascriptInterface
    fun isRecording(): Boolean = CaptureService.recording

    /** 側邊按鈕是用「無障礙」功能做的，要使用者自己到設定裡打開 */
    @JavascriptInterface
    fun edgeEnabled(): Boolean {
        val list = Settings.Secure.getString(a.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
        return list.contains(a.packageName + "/") && list.contains("EdgeService")
    }

    @JavascriptInterface
    fun openAccessibilitySettings() = a.runOnUiThread {
        a.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
