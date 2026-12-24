package com.yadaojiao.loneduck

import android.accessibilityservice.AccessibilityService
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.Display
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import java.io.File
import java.io.FileOutputStream

/**
 * 側邊按鈕（用無障礙服務做的）：螢幕右邊一個小橘條，不管在哪個 App 都看得到。
 * 點一下展開：「浪達投影」打開 App、「截圖寫筆記」把整個螢幕截下來交給放映端、「收起」。
 * 上下拖曳可以換位置。不讀取畫面內容（canRetrieveWindowContent = false）。
 */
class EdgeService : AccessibilityService() {

    private lateinit var wm: WindowManager
    private var tab: View? = null
    private var panel: View? = null
    private var y = 0
    private val handler = Handler(Looper.getMainLooper())

    override fun onServiceConnected() {
        super.onServiceConnected()
        wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        y = getSharedPreferences("edge", MODE_PRIVATE).getInt("y", 0)
        showTab()
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {}
    override fun onInterrupt() {}

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    private fun params(w: Int, h: Int) = WindowManager.LayoutParams(
        w, h,
        WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
        PixelFormat.TRANSLUCENT
    ).apply { gravity = Gravity.END or Gravity.CENTER_VERTICAL; this.y = this@EdgeService.y }

    @SuppressLint("ClickableViewAccessibility")
    private fun showTab() {
        removeAll()
        val v = View(this).apply {
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#CCF2994A"))
                cornerRadii = floatArrayOf(dp(12).toFloat(), dp(12).toFloat(), 0f, 0f, 0f, 0f, dp(12).toFloat(), dp(12).toFloat())
            }
            contentDescription = "浪達投影"
        }
        val lp = params(dp(16), dp(88))
        var downY = 0f; var startY = 0; var moved = false
        v.setOnTouchListener { _, e ->
            when (e.action) {
                MotionEvent.ACTION_DOWN -> { downY = e.rawY; startY = lp.y; moved = false; true }
                MotionEvent.ACTION_MOVE -> {
                    val dy = (e.rawY - downY).toInt()
                    if (kotlin.math.abs(dy) > dp(6)) moved = true
                    if (moved) { lp.y = startY + dy; y = lp.y; wm.updateViewLayout(v, lp) }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (moved) getSharedPreferences("edge", MODE_PRIVATE).edit().putInt("y", y).apply()
                    else showPanel()
                    true
                }
                else -> false
            }
        }
        wm.addView(v, lp)
        tab = v
    }

    private fun showPanel() {
        removeAll()
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(10), dp(10), dp(10), dp(10))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#F2FCFAF6"))
                cornerRadius = dp(18).toFloat()
                setStroke(dp(1), Color.parseColor("#22000000"))
            }
            elevation = dp(8).toFloat()
        }
        fun item(label: String, accent: Boolean, action: () -> Unit) {
            box.addView(TextView(this).apply {
                text = label
                textSize = 18f
                setTextColor(if (accent) Color.parseColor("#1C1D1F") else Color.parseColor("#2B2A27"))
                gravity = Gravity.CENTER
                setPadding(dp(18), dp(14), dp(18), dp(14))
                minWidth = dp(150)
                background = GradientDrawable().apply {
                    setColor(if (accent) Color.parseColor("#F2994A") else Color.TRANSPARENT)
                    cornerRadius = dp(12).toFloat()
                }
                setOnClickListener { action() }
            }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(4) })
        }
        item("截圖寫筆記", true) { showTab(); handler.postDelayed({ screenshot() }, 350) }
        item("打開浪達投影", false) { showTab(); openApp(null) }
        item("收起", false) { showTab() }
        wm.addView(box, params(WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT).apply { x = dp(8) })
        panel = box
    }

    private fun removeAll() {
        tab?.let { try { wm.removeView(it) } catch (_: Exception) {} }
        panel?.let { try { wm.removeView(it) } catch (_: Exception) {} }
        tab = null; panel = null
    }

    private fun openApp(capture: String?) {
        val i = Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        if (capture != null) i.putExtra(MainActivity.EXTRA_CAPTURE, capture)
        startActivity(i)
    }

    /** Android 11 以上可以直接截整個螢幕；舊版改成打開 App 再用「截整個螢幕」 */
    private fun screenshot() {
        if (Build.VERSION.SDK_INT < 30) {
            Toast.makeText(this, "這台的 Android 版本太舊，請在浪達投影選單裡用「截整個螢幕」", Toast.LENGTH_LONG).show()
            openApp(null)
            return
        }
        tab?.visibility = View.INVISIBLE
        handler.postDelayed({
            takeScreenshot(Display.DEFAULT_DISPLAY, mainExecutor, object : AccessibilityService.TakeScreenshotCallback {
                override fun onSuccess(result: AccessibilityService.ScreenshotResult) {
                    tab?.visibility = View.VISIBLE
                    try {
                        val hw = Bitmap.wrapHardwareBuffer(result.hardwareBuffer, result.colorSpace)
                        val bmp = hw?.copy(Bitmap.Config.ARGB_8888, false)
                        result.hardwareBuffer.close()
                        if (bmp == null) { fail(); return }
                        val f = File(cacheDir, "edge_${System.currentTimeMillis()}.jpg")
                        FileOutputStream(f).use { bmp.compress(Bitmap.CompressFormat.JPEG, 88, it) }
                        openApp(f.absolutePath)
                    } catch (_: Exception) { fail() }
                }

                override fun onFailure(errorCode: Int) {
                    tab?.visibility = View.VISIBLE
                    fail()
                }
            })
        }, 150)
    }

    private fun fail() = Toast.makeText(this, "截圖失敗，請再試一次", Toast.LENGTH_SHORT).show()

    override fun onDestroy() {
        removeAll()
        super.onDestroy()
    }
}
