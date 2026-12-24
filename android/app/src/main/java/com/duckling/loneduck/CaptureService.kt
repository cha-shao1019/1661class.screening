package com.duckling.loneduck

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.media.MediaRecorder
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.MediaStore
import android.util.DisplayMetrics
import android.view.WindowManager
import java.io.File
import java.io.FileOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * 截整個螢幕、錄影。Android 規定要用前景服務（通知列會顯示），錄影時通知上有「停止錄影」。
 * 截圖：許可視窗關掉後等一下再截，存成暫存檔交給 App 變成一張圖片頁。
 * 錄影：存到「影片／浪達投影」，不錄聲音。
 */
class CaptureService : Service() {

    companion object {
        const val EXTRA_CODE = "code"
        const val EXTRA_DATA = "data"
        const val EXTRA_MODE = "mode"
        const val MODE_SHOT = "shot"
        const val MODE_RECORD = "record"
        const val MODE_CAST = "cast"
        const val ACTION_STOP = "stop"
        private const val CHANNEL = "capture"
        @Volatile var recording = false
        @Volatile var casting = false

        fun stop(c: Context) {
            c.startService(Intent(c, CaptureService::class.java).setAction(ACTION_STOP))
        }
    }

    private val handler = Handler(Looper.getMainLooper())
    private var projection: MediaProjection? = null
    private var display: VirtualDisplay? = null
    private var reader: ImageReader? = null
    private var recorder: MediaRecorder? = null
    private var tempVideo: File? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            if (casting) stopCast() else finishRecording()
            return START_NOT_STICKY
        }
        val mode = intent?.getStringExtra(EXTRA_MODE) ?: MODE_SHOT
        startForegroundNow(mode)
        val code = intent?.getIntExtra(EXTRA_CODE, 0) ?: 0
        @Suppress("DEPRECATION")
        val data: Intent? = if (Build.VERSION.SDK_INT >= 33) intent?.getParcelableExtra(EXTRA_DATA, Intent::class.java) else intent?.getParcelableExtra(EXTRA_DATA)
        if (data == null) { stopSelf(); return START_NOT_STICKY }
        val mpm = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        val p = try { mpm.getMediaProjection(code, data) } catch (_: Exception) { null }
        if (p == null) { stopSelf(); return START_NOT_STICKY }
        projection = p
        p.registerCallback(object : MediaProjection.Callback() {
            override fun onStop() { handler.post { if (recording) finishRecording() else if (casting) stopCast() else cleanup() } }
        }, handler)
        when (mode) {
            MODE_RECORD -> startRecording()
            MODE_CAST -> startCast()
            else -> handler.postDelayed({ shoot() }, 700)
        }
        return START_NOT_STICKY
    }

    private fun startForegroundNow(mode: String) {
        val record = mode == MODE_RECORD
        val cast = mode == MODE_CAST
        val nm = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(NotificationChannel(CHANNEL, "螢幕擷取", NotificationManager.IMPORTANCE_LOW))
        }
        val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CHANNEL) else @Suppress("DEPRECATION") Notification.Builder(this)
        builder.setSmallIcon(android.R.drawable.presence_video_online)
            .setContentTitle(if (cast) "浪達投影正在分享螢幕" else if (record) "浪達投影正在錄影" else "浪達投影正在截圖")
            .setOngoing(true)
        if (cast) {
            val stop = PendingIntent.getService(this, 2, Intent(this, CaptureService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            @Suppress("DEPRECATION")
            builder.addAction(android.R.drawable.ic_media_pause, "停止分享", stop)
            builder.setContentText("畫面正在傳到大屏，點「停止分享」結束")
        }
        if (record) {
            val stop = PendingIntent.getService(this, 1, Intent(this, CaptureService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            @Suppress("DEPRECATION")
            builder.addAction(android.R.drawable.ic_media_pause, "停止錄影", stop)
            builder.setContentText("點「停止錄影」存檔")
        }
        val n = builder.build()
        if (Build.VERSION.SDK_INT >= 29) startForeground(7, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)
        else startForeground(7, n)
    }

    private fun metrics(): DisplayMetrics {
        val dm = DisplayMetrics()
        val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        if (Build.VERSION.SDK_INT >= 30) {
            val b = wm.currentWindowMetrics.bounds
            dm.widthPixels = b.width(); dm.heightPixels = b.height()
            dm.densityDpi = resources.displayMetrics.densityDpi
        } else {
            @Suppress("DEPRECATION")
            wm.defaultDisplay.getRealMetrics(dm)
        }
        return dm
    }

    /* ---------- 即時分享：每秒約 12 張畫面傳給網頁，網頁再用 WebRTC 送到大屏 ---------- */
    private var castThread: android.os.HandlerThread? = null
    private var castHandler: Handler? = null
    private var castW = 0
    private var castH = 0
    private var lastFrame = 0L
    @Volatile private var busy = false

    private fun castSize(): Triple<Int, Int, Int> {
        val dm = metrics()
        // 最長邊 1280，寬高是偶數
        val k = minOf(1f, 1280f / maxOf(dm.widthPixels, dm.heightPixels))
        return Triple(((dm.widthPixels * k).toInt() / 2) * 2, ((dm.heightPixels * k).toInt() / 2) * 2, maxOf(120, (dm.densityDpi * k).toInt()))
    }

    private fun startCast() {
        val p = projection ?: return
        val t = android.os.HandlerThread("loneduck-cast").apply { start() }
        castThread = t
        val h = Handler(t.looper)
        castHandler = h
        val (w, hh, dpi) = castSize()
        castW = w; castH = hh
        val r = ImageReader.newInstance(w, hh, PixelFormat.RGBA_8888, 2)
        reader = r
        r.setOnImageAvailableListener({ onCastImage(it) }, h)
        display = p.createVirtualDisplay("loneduck-cast", w, hh, dpi, DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, r.surface, null, h)
        casting = true
        Bridge.push(org.json.JSONObject().put("event", "cast").put("state", "start"))
        // 每秒檢查一次有沒有轉向，轉了就換成新的大小
        h.postDelayed(object : Runnable {
            override fun run() {
                if (!casting) return
                val (nw, nh, nd) = castSize()
                if (nw != castW || nh != castH) {
                    val nr = ImageReader.newInstance(nw, nh, PixelFormat.RGBA_8888, 2)
                    nr.setOnImageAvailableListener({ onCastImage(it) }, h)
                    display?.resize(nw, nh, nd)
                    display?.surface = nr.surface
                    reader?.close()
                    reader = nr
                    castW = nw; castH = nh
                }
                h.postDelayed(this, 1000)
            }
        }, 1000)
    }

    private fun onCastImage(ir: ImageReader) {
        val img = try { ir.acquireLatestImage() } catch (_: Exception) { null } ?: return
        try {
            val now = System.currentTimeMillis()
            if (busy || now - lastFrame < 80) return
            busy = true; lastFrame = now
            val plane = img.planes[0]
            val w = img.width; val h = img.height
            val rowPad = plane.rowStride - plane.pixelStride * w
            val bmp = Bitmap.createBitmap(w + rowPad / plane.pixelStride, h, Bitmap.Config.ARGB_8888)
            bmp.copyPixelsFromBuffer(plane.buffer)
            val crop = if (rowPad > 0) Bitmap.createBitmap(bmp, 0, 0, w, h) else bmp
            val out = java.io.ByteArrayOutputStream()
            crop.compress(Bitmap.CompressFormat.JPEG, 70, out)
            if (crop !== bmp) crop.recycle()
            bmp.recycle()
            val b64 = android.util.Base64.encodeToString(out.toByteArray(), android.util.Base64.NO_WRAP)
            Bridge.push(org.json.JSONObject().put("event", "frame").put("w", w).put("h", h).put("data", b64)) { busy = false }
        } catch (_: Exception) {
            busy = false
        } finally {
            img.close()
        }
    }

    private fun stopCast() {
        if (!casting) { cleanup(); return }
        casting = false
        castHandler?.removeCallbacksAndMessages(null)
        Bridge.push(org.json.JSONObject().put("event", "cast").put("state", "stopped"))
        cleanup()
        castThread?.quitSafely(); castThread = null; castHandler = null
    }

    /* ---------- 截圖 ---------- */
    private fun shoot() {
        val p = projection ?: return
        val dm = metrics()
        val w = dm.widthPixels; val h = dm.heightPixels
        val r = ImageReader.newInstance(w, h, PixelFormat.RGBA_8888, 2)
        reader = r
        display = p.createVirtualDisplay("loneduck-shot", w, h, dm.densityDpi, DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, r.surface, null, handler)
        var done = false
        r.setOnImageAvailableListener({ ir ->
            if (done) return@setOnImageAvailableListener
            val img = ir.acquireLatestImage() ?: return@setOnImageAvailableListener
            done = true
            try {
                val plane = img.planes[0]
                val rowPad = plane.rowStride - plane.pixelStride * w
                val bmp = Bitmap.createBitmap(w + rowPad / plane.pixelStride, h, Bitmap.Config.ARGB_8888)
                bmp.copyPixelsFromBuffer(plane.buffer)
                val crop = Bitmap.createBitmap(bmp, 0, 0, w, h)
                val f = File(cacheDir, "capture_${System.currentTimeMillis()}.jpg")
                FileOutputStream(f).use { crop.compress(Bitmap.CompressFormat.JPEG, 88, it) }
                startActivity(Intent(this, MainActivity::class.java)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                    .putExtra(MainActivity.EXTRA_CAPTURE, f.absolutePath))
            } catch (_: Exception) {
            } finally {
                img.close()
                cleanup()
            }
        }, handler)
    }

    /* ---------- 錄影 ---------- */
    private fun startRecording() {
        val p = projection ?: return
        val dm = metrics()
        // 最長邊 1920，寬高都要是偶數
        val scale = minOf(1f, 1920f / maxOf(dm.widthPixels, dm.heightPixels))
        val w = ((dm.widthPixels * scale).toInt() / 2) * 2
        val h = ((dm.heightPixels * scale).toInt() / 2) * 2
        val out = File(getExternalFilesDir(Environment.DIRECTORY_MOVIES) ?: cacheDir, "rec_${System.currentTimeMillis()}.mp4")
        tempVideo = out
        val rec = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(this) else @Suppress("DEPRECATION") MediaRecorder()
        try {
            rec.setVideoSource(MediaRecorder.VideoSource.SURFACE)
            rec.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            rec.setVideoEncoder(MediaRecorder.VideoEncoder.H264)
            rec.setVideoSize(w, h)
            rec.setVideoFrameRate(30)
            rec.setVideoEncodingBitRate(6_000_000)
            rec.setOutputFile(out.absolutePath)
            rec.prepare()
            display = p.createVirtualDisplay("loneduck-rec", w, h, dm.densityDpi, DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, rec.surface, null, handler)
            rec.start()
            recorder = rec
            recording = true
            Bridge.push(org.json.JSONObject().put("event", "record").put("state", "start"))
        } catch (e: Exception) {
            rec.release()
            Bridge.push(org.json.JSONObject().put("event", "record").put("state", "error").put("name", e.message ?: ""))
            cleanup()
        }
    }

    private fun finishRecording() {
        val rec = recorder
        recorder = null
        val wasRecording = recording
        recording = false
        var name = ""
        if (rec != null) {
            try { rec.stop() } catch (_: Exception) {}
            rec.release()
        }
        display?.release(); display = null
        val f = tempVideo
        if (wasRecording && f != null && f.exists() && f.length() > 0) {
            name = "浪達投影_" + SimpleDateFormat("yyyy-MM-dd_HHmm", Locale.TAIWAN).format(Date()) + ".mp4"
            try { saveVideo(f, name) } catch (_: Exception) { name = "" }
            f.delete()
        }
        val state = if (name.isNotEmpty()) "saved" else "error"
        Bridge.push(org.json.JSONObject().put("event", "record").put("state", state).put("name", if (name.isNotEmpty()) name else "沒有錄到內容"))
        cleanup()
    }

    private fun saveVideo(src: File, name: String) {
        if (Build.VERSION.SDK_INT >= 29) {
            val values = ContentValues().apply {
                put(MediaStore.Video.Media.DISPLAY_NAME, name)
                put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
                put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/浪達投影")
            }
            val uri = contentResolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values) ?: return
            contentResolver.openOutputStream(uri)?.use { o -> src.inputStream().use { it.copyTo(o) } }
        } else {
            @Suppress("DEPRECATION")
            val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES), "浪達投影")
            dir.mkdirs()
            src.copyTo(File(dir, name), overwrite = true)
        }
    }

    private fun cleanup() {
        display?.release(); display = null
        reader?.close(); reader = null
        projection?.stop(); projection = null
        if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE) else @Suppress("DEPRECATION") stopForeground(true)
        stopSelf()
    }

    override fun onDestroy() {
        if (casting) stopCast()
        if (recording) finishRecording()
        super.onDestroy()
    }
}
