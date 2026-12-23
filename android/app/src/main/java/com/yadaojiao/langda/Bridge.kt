package com.yadaojiao.langda

import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.io.File

/**
 * 網頁和 App 之間的橋（window.LangdaApp）。
 * 只開放給 App 內建的網頁（https://appassets.androidplatform.net）：
 * 老師上傳的 HTML 在沙盒裡、來源不同，拿不到這座橋，就不能偷存檔、偷錄影或打開系統設定。
 * 網頁送 JSON {id, cmd, …}，App 回 {id, ok, …}。
 */
class Bridge(private val a: MainActivity) {

    companion object {
        private const val MAX_SAVE = 80 * 1024 * 1024
        private var reply: JavaScriptReplyProxy? = null

        /** App 主動通知網頁（錄影開始、結束等） */
        fun push(obj: JSONObject) {
            val r = reply ?: return
            MainActivity.current?.runOnUiThread { try { r.postMessage(obj.toString()) } catch (_: Exception) {} }
        }
    }

    fun install(web: WebView): Boolean {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return false
        WebViewCompat.addWebMessageListener(web, "LangdaApp", setOf("https://" + MainActivity.HOST)) { _, message: WebMessageCompat, origin: Uri, isMainFrame: Boolean, proxy: JavaScriptReplyProxy ->
            // 只收主頁面、而且是 App 內建網址送來的
            if (!isMainFrame || origin.host != MainActivity.HOST) return@addWebMessageListener
            reply = proxy
            val req = try { JSONObject(message.data ?: "") } catch (_: Exception) { return@addWebMessageListener }
            val res = JSONObject().put("id", req.optInt("id"))
            try {
                when (req.optString("cmd")) {
                    "state" -> res.put("ok", true).put("recording", CaptureService.recording).put("edge", edgeEnabled()).put("version", version())
                    "saveFile" -> res.put("ok", saveFile(req.optString("name"), req.optString("mime"), req.optString("data")))
                    "captureScreen" -> { a.runOnUiThread { a.askProjection(false) }; res.put("ok", true) }
                    "startRecording" -> { a.runOnUiThread { a.askProjection(true) }; res.put("ok", true) }
                    "stopRecording" -> { a.runOnUiThread { CaptureService.stop(a) }; res.put("ok", true) }
                    "openAccessibility" -> { a.runOnUiThread { a.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }; res.put("ok", true) }
                    else -> res.put("ok", false).put("error", "unknown")
                }
            } catch (e: Exception) {
                res.put("ok", false).put("error", e.message ?: "error")
            }
            proxy.postMessage(res.toString())
        }
        return true
    }

    private fun version(): String = try {
        @Suppress("DEPRECATION")
        a.packageManager.getPackageInfo(a.packageName, 0).versionName ?: ""
    } catch (_: Exception) { "" }

    private fun edgeEnabled(): Boolean {
        val list = Settings.Secure.getString(a.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
        return list.contains(a.packageName + "/") && list.contains("EdgeService")
    }

    /** 存到「下載／浪達投影」；檔名只留安全的字元，大小有上限 */
    private fun saveFile(name: String, mime: String, b64: String): Boolean {
        if (b64.length > MAX_SAVE * 4 / 3 + 16) return false
        val bytes = Base64.decode(b64, Base64.DEFAULT)
        val safe = name.replace(Regex("[\\\\/:*?\"<>|\\u0000-\\u001f]"), " ").trim().take(120).ifEmpty { "浪達投影" }
        val type = if (Regex("^[a-z]+/[a-z0-9.+-]+$").matches(mime)) mime else "application/octet-stream"
        if (Build.VERSION.SDK_INT >= 29) {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, safe)
                put(MediaStore.Downloads.MIME_TYPE, type)
                put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/浪達投影")
            }
            val uri = a.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return false
            a.contentResolver.openOutputStream(uri)?.use { it.write(bytes) } ?: return false
        } else {
            @Suppress("DEPRECATION")
            val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "浪達投影")
            dir.mkdirs()
            File(dir, safe).writeBytes(bytes)
        }
        return true
    }
}
