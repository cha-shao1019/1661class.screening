package com.duckling.loneduck

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Base64
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.File
import java.io.FileNotFoundException

/**
 * 浪達投影 App：全螢幕的 WebView，網站檔案內建在 App 裡（沒網路也能開，自動用單機模式）。
 * 網址用 https://appassets.androidplatform.net/assets/www/…，ES module、fetch 都跟一般網站一樣。
 */
class MainActivity : Activity() {

    companion object {
        const val HOST = "appassets.androidplatform.net"
        const val BASE = "https://$HOST/assets/www/"
        const val REQ_FILE = 11
        const val REQ_SHOT = 12
        const val REQ_RECORD = 13
        const val REQ_CAST = 14
        const val EXTRA_CAPTURE = "capture"
        var current: MainActivity? = null
    }

    lateinit var web: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var pendingCapture: String? = null
    private var pageReady = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        current = this
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        web = WebView(this)
        setContentView(web)
        hideBars()

        WebView.setWebContentsDebuggingEnabled(true)
        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = true
            loadWithOverviewMode = true
            useWideViewPort = true
            builtInZoomControls = false
            textZoom = 100
        }
        // 橋只開給 App 內建的網頁（見 Bridge.kt）
        Bridge(this).install(web)
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val url = request.url
                if (url.host != HOST) return null
                return asset(url.path ?: "/")
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == HOST) return false
                // 外部連結（例如 GitHub、說明文件）交給瀏覽器
                try { startActivity(Intent(Intent.ACTION_VIEW, request.url)) } catch (_: Exception) {}
                return true
            }

            override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
                pageReady = false
            }

            override fun onPageFinished(view: WebView, url: String) {
                pageReady = true
                deliverCapture()
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: WebChromeClient.FileChooserParams): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                val pick = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                    putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE)
                }
                return try {
                    startActivityForResult(Intent.createChooser(pick, "選擇檔案"), REQ_FILE)
                    true
                } catch (_: Exception) {
                    fileCallback = null
                    false
                }
            }
        }

        if (savedInstanceState != null) web.restoreState(savedInstanceState)
        else web.loadUrl(BASE + "index.html")
        handleIntent(intent)
    }

    /** 從 App 內建的網站檔案讀；沒有副檔名的網址補上 .html（跟 Vercel 的 cleanUrls 一樣） */
    private fun asset(rawPath: String): WebResourceResponse {
        var path = rawPath.removePrefix("/assets/www/").removePrefix("/assets/")
        if (path.isEmpty() || path.endsWith("/")) path += "index.html"
        val tries = if (path.substringAfterLast('/').contains('.')) listOf(path) else listOf("$path.html", path)
        for (p in tries) {
            try {
                val stream = assets.open("www/$p")
                return WebResourceResponse(mime(p), if (isText(p)) "utf-8" else null, stream).apply {
                    responseHeaders = mapOf("Access-Control-Allow-Origin" to "*", "Cache-Control" to "no-cache")
                }
            } catch (_: FileNotFoundException) {
            } catch (_: java.io.IOException) {
            }
        }
        return WebResourceResponse("text/plain", "utf-8", 404, "Not Found", mapOf(), "找不到 $path".byteInputStream())
    }

    private fun isText(p: String) = p.substringAfterLast('.').lowercase() in setOf("html", "htm", "js", "mjs", "css", "json", "svg", "txt", "webmanifest", "map")

    private fun mime(p: String): String = when (p.substringAfterLast('.').lowercase()) {
        "html", "htm" -> "text/html"
        "js", "mjs" -> "text/javascript"
        "css" -> "text/css"
        "json", "map" -> "application/json"
        "webmanifest" -> "application/manifest+json"
        "svg" -> "image/svg+xml"
        "png" -> "image/png"
        "jpg", "jpeg" -> "image/jpeg"
        "gif" -> "image/gif"
        "webp" -> "image/webp"
        "ico" -> "image/x-icon"
        "wasm" -> "application/wasm"
        "woff2" -> "font/woff2"
        "woff" -> "font/woff"
        "ttf" -> "font/ttf"
        "pdf" -> "application/pdf"
        "mp4" -> "video/mp4"
        "mp3" -> "audio/mpeg"
        else -> "application/octet-stream"
    }

    fun hideBars() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
            window.insetsController?.let {
                it.hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
                it.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                or View.SYSTEM_UI_FLAG_FULLSCREEN
                or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN)
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideBars()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIntent(intent)
    }

    /** 側邊按鈕或錄影服務截好的圖：交給放映端變成一張圖片頁 */
    private fun handleIntent(intent: Intent?) {
        val path = intent?.getStringExtra(EXTRA_CAPTURE) ?: return
        intent.removeExtra(EXTRA_CAPTURE)
        try {
            // 只接受自己截的圖：一定要在 App 的暫存資料夾、檔名符合，別的 App 傳來的路徑一律不讀
            val f = File(path).canonicalFile
            val dir = cacheDir.canonicalFile
            if (f.parentFile != dir || !Regex("^(capture|edge)_\\d{10,16}\\.jpg$").matches(f.name) || f.length() > 30L * 1024 * 1024) return
            pendingCapture = Base64.encodeToString(f.readBytes(), Base64.NO_WRAP)
            f.delete()
        } catch (_: Exception) {
            return
        }
        deliverCapture()
    }

    private fun deliverCapture() {
        val b64 = pendingCapture ?: return
        if (!pageReady) return
        val url = web.url ?: ""
        if (!url.contains("screen")) {
            // 截圖要放到放映端
            web.loadUrl(BASE + "screen.html")
            return
        }
        pendingCapture = null
        // base64 只有 A-Z a-z 0-9 + / =，不會跳出字串
        if (!Regex("^[A-Za-z0-9+/=]*$").matches(b64)) return
        web.evaluateJavascript("window.loneduckOnCapture && window.loneduckOnCapture('$b64')", null)
    }

    fun js(code: String) = runOnUiThread { web.evaluateJavascript(code, null) }

    /** 截整個螢幕／錄影：先問系統要「螢幕擷取」的許可 */
    /** mode：截圖、錄影或即時分享 */
    fun askProjection(mode: String) {
        val mpm = getSystemService(MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), 21)
        }
        val req = when (mode) { CaptureService.MODE_RECORD -> REQ_RECORD; CaptureService.MODE_CAST -> REQ_CAST; else -> REQ_SHOT }
        startActivityForResult(mpm.createScreenCaptureIntent(), req)
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        when (requestCode) {
            REQ_FILE -> {
                val cb = fileCallback ?: return
                fileCallback = null
                if (resultCode != RESULT_OK || data == null) { cb.onReceiveValue(null); return }
                val list = mutableListOf<Uri>()
                val clip = data.clipData
                if (clip != null) for (i in 0 until clip.itemCount) list.add(clip.getItemAt(i).uri)
                else data.data?.let { list.add(it) }
                cb.onReceiveValue(list.toTypedArray())
            }
            REQ_SHOT, REQ_RECORD, REQ_CAST -> {
                if (resultCode != RESULT_OK || data == null) {
                    js("window.toastFromApp && window.toastFromApp('沒有取得螢幕擷取的許可')")
                    if (requestCode == REQ_CAST) Bridge.push(org.json.JSONObject().put("event", "cast").put("state", "denied"))
                    return
                }
                val svc = Intent(this, CaptureService::class.java).apply {
                    putExtra(CaptureService.EXTRA_CODE, resultCode)
                    putExtra(CaptureService.EXTRA_DATA, data)
                    putExtra(CaptureService.EXTRA_MODE, when (requestCode) { REQ_RECORD -> CaptureService.MODE_RECORD; REQ_CAST -> CaptureService.MODE_CAST; else -> CaptureService.MODE_SHOT })
                }
                if (Build.VERSION.SDK_INT >= 26) startForegroundService(svc) else startService(svc)
            }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else @Suppress("DEPRECATION") super.onBackPressed()
    }

    override fun onDestroy() {
        if (current === this) current = null
        super.onDestroy()
    }
}
