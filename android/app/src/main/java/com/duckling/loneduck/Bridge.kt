package com.duckling.loneduck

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
import androidx.credentials.CredentialManager
import androidx.credentials.CredentialManagerCallback
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import org.json.JSONObject
import java.io.File

/**
 * 網頁和 App 之間的橋（window.LoneduckApp）。
 * 只開放給 App 內建的網頁（https://appassets.androidplatform.net）：
 * 老師上傳的 HTML 在沙盒裡、來源不同，拿不到這座橋，就不能偷存檔、偷錄影或打開系統設定。
 * 網頁送 JSON {id, cmd, …}，App 回 {id, ok, …}。
 */
class Bridge(private val a: MainActivity) {

    companion object {
        private const val MAX_SAVE = 80 * 1024 * 1024
        private var reply: JavaScriptReplyProxy? = null

        /** App 主動通知網頁（錄影開始、結束、分享的畫面等）；done 在送出後呼叫 */
        fun push(obj: JSONObject, done: (() -> Unit)? = null) {
            val r = reply
            val act = MainActivity.current
            if (r == null || act == null) { done?.invoke(); return }
            act.runOnUiThread {
                try { r.postMessage(obj.toString()) } catch (_: Exception) {}
                done?.invoke()
            }
        }
    }

    fun install(web: WebView): Boolean {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return false
        WebViewCompat.addWebMessageListener(web, "LoneduckApp", setOf("https://" + MainActivity.HOST)) { _, message: WebMessageCompat, origin: Uri, isMainFrame: Boolean, proxy: JavaScriptReplyProxy ->
            // 只收主頁面、而且是 App 內建網址送來的
            if (!isMainFrame || origin.host != MainActivity.HOST) return@addWebMessageListener
            reply = proxy
            val req = try { JSONObject(message.data ?: "") } catch (_: Exception) { return@addWebMessageListener }
            val res = JSONObject().put("id", req.optInt("id"))
            try {
                when (req.optString("cmd")) {
                    "state" -> res.put("ok", true).put("recording", CaptureService.recording).put("casting", CaptureService.casting).put("edge", edgeEnabled()).put("version", version())
                    "saveFile" -> res.put("ok", saveFile(req.optString("name"), req.optString("mime"), req.optString("data")))
                    "captureScreen" -> { a.runOnUiThread { a.askProjection(CaptureService.MODE_SHOT) }; res.put("ok", true) }
                    "startRecording" -> { a.runOnUiThread { a.askProjection(CaptureService.MODE_RECORD) }; res.put("ok", true) }
                    "startCast" -> { a.runOnUiThread { a.askProjection(CaptureService.MODE_CAST) }; res.put("ok", true) }
                    "stopCast" -> { a.runOnUiThread { CaptureService.stop(a) }; res.put("ok", true) }
                    "stopRecording" -> { a.runOnUiThread { CaptureService.stop(a) }; res.put("ok", true) }
                    "googleSignIn" -> { googleSignIn(req.optString("clientId"), req.optInt("id"), proxy); return@addWebMessageListener }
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

    /**
     * Google 登入：用系統的帳號選擇畫面（App 內嵌的網頁不能直接登入 Google）。
     * 拿到 Google 的 ID token 交給網頁，網頁再用它登入 Firebase。
     */
    private fun googleSignIn(clientId: String, id: Int, proxy: JavaScriptReplyProxy) {
        val res = JSONObject().put("id", id)
        if (!Regex("^[0-9]+-[a-z0-9]+\\.apps\\.googleusercontent\\.com$").matches(clientId)) {
            proxy.postMessage(res.put("ok", false).put("error", "noclient").toString()); return
        }
        val req = GetCredentialRequest.Builder().addCredentialOption(GetSignInWithGoogleOption.Builder(clientId).build()).build()
        CredentialManager.create(a).getCredentialAsync(a, req, android.os.CancellationSignal(), { r -> a.runOnUiThread(r) },
            object : CredentialManagerCallback<GetCredentialResponse, GetCredentialException> {
                override fun onResult(result: GetCredentialResponse) {
                    val c = result.credential
                    if (c is CustomCredential && c.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
                        try {
                            val g = GoogleIdTokenCredential.createFrom(c.data)
                            proxy.postMessage(res.put("ok", true).put("idToken", g.idToken).toString())
                        } catch (e: Exception) {
                            proxy.postMessage(res.put("ok", false).put("error", e.message ?: "parse").toString())
                        }
                    } else proxy.postMessage(res.put("ok", false).put("error", "type").toString())
                }
                override fun onError(e: GetCredentialException) {
                    val err = if (e is GetCredentialCancellationException) "cancelled" else (e.message ?: e.type)
                    proxy.postMessage(res.put("ok", false).put("error", err).toString())
                }
            })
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
