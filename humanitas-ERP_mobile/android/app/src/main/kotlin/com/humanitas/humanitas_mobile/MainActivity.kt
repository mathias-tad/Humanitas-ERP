package com.humanitas.humanitas_mobile

import android.content.Intent
import android.os.Build
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        // Screen sharing in calls: the foreground service runs while the screen is shared.
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "humanitas/screen_capture").setMethodCallHandler { call, result ->
            val intent = Intent(this, ScreenCaptureService::class.java)
            when (call.method) {
                "start" -> {
                    try {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(intent) else startService(intent)
                        result.success(null)
                    } catch (e: Exception) {
                        result.error("screen_capture", e.message, null)
                    }
                }
                "stop" -> {
                    stopService(intent)
                    result.success(null)
                }
                else -> result.notImplemented()
            }
        }
    }
}
