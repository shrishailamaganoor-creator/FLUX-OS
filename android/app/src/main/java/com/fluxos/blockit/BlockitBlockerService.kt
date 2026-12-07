package com.fluxos.blockit

import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

/**
 * Persistent Foreground Service (specialUse) that evaluates Blockit sessions & Keep Me Out
 * schedules and polls foreground app usage every 500ms via UsageStatsManager.
 */
class BlockitBlockerService : Service() {

    private var monitorThread: HandlerThread? = null
    private var monitorHandler: Handler? = null
    private var lastDetectedPackage: String? = null
    private var lastNotificationSignature: String = ""

    private val pollRunnable = object : Runnable {
        override fun run() {
            tickMonitor()
            monitorHandler?.postDelayed(this, POLL_INTERVAL_MS)
        }
    }

    override fun onCreate() {
        super.onCreate()
        ensureNotificationChannel()
        monitorThread = HandlerThread("BlockitMonitorThread").also { thread ->
            thread.start()
            monitorHandler = Handler(thread.looper)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action
        if (action == ACTION_STOP) {
            stopMonitoringAndSelf()
            return START_NOT_STICKY
        }

        val state = BlockitStateStore.evaluateState(this, System.currentTimeMillis())
        val notification = buildNotification(state)
        startForegroundWithType(notification)
        lastNotificationSignature = notificationSignature(state)

        if (!state.shouldServiceStayAlive) {
            stopMonitoringAndSelf()
            return START_NOT_STICKY
        }

        monitorHandler?.let { handler ->
            handler.removeCallbacks(pollRunnable)
            handler.post(pollRunnable)
        }
        return START_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        val state = BlockitStateStore.evaluateState(this, System.currentTimeMillis())
        if (state.shouldServiceStayAlive) {
            startOrSync(applicationContext)
        }
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        monitorHandler?.removeCallbacks(pollRunnable)
        monitorThread?.quitSafely()
        monitorHandler = null
        monitorThread = null
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun tickMonitor() {
        val now = System.currentTimeMillis()
        val state = BlockitStateStore.evaluateState(this, now)

        if (state.expiredManualLock) {
            BlockitStateStore.broadcastStateChanged(this)
        }

        if (!state.shouldServiceStayAlive) {
            stopMonitoringAndSelf()
            return
        }

        val signature = notificationSignature(state)
        if (signature != lastNotificationSignature) {
            lastNotificationSignature = signature
            val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            manager?.notify(FOREGROUND_ID, buildNotification(state))
        }

        if (!state.isEnforcementActive) {
            return
        }

        val powerManager = getSystemService(Context.POWER_SERVICE) as? PowerManager
        val keyguardManager = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
        if (powerManager != null && !powerManager.isInteractive) {
            return
        }
        if (keyguardManager != null && keyguardManager.isKeyguardLocked) {
            return
        }

        val foregroundPkg = detectForegroundPackage(now) ?: return
        if (shouldBlockPackage(this, foregroundPkg, state)) {
            launchLockScreen(this, foregroundPkg)
        }
    }

    private fun detectForegroundPackage(nowMillis: Long): String? {
        val usm = getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return null
        val recentPkg = queryLatestResumedPackage(usm, nowMillis - RECENT_EVENT_WINDOW_MS, nowMillis)
        if (recentPkg != null) {
            lastDetectedPackage = recentPkg
            return recentPkg
        }

        if (lastDetectedPackage == null) {
            val hourAgo = nowMillis - FALLBACK_EVENT_WINDOW_MS
            lastDetectedPackage = queryLatestResumedPackage(usm, hourAgo, nowMillis)
                ?: queryLatestUsageStatPackage(usm, hourAgo, nowMillis)
        }

        return lastDetectedPackage
    }

    private fun queryLatestResumedPackage(
        usm: UsageStatsManager,
        startMillis: Long,
        endMillis: Long
    ): String? {
        val events = try {
            usm.queryEvents(startMillis, endMillis)
        } catch (_: SecurityException) {
            return null
        } catch (_: Exception) {
            return null
        } ?: return null

        val resumedEventType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            UsageEvents.Event.ACTIVITY_RESUMED
        } else {
            @Suppress("DEPRECATION")
            UsageEvents.Event.MOVE_TO_FOREGROUND
        }

        val event = UsageEvents.Event()
        var latestPkg: String? = null
        var latestTimestamp = -1L

        while (events.hasNextEvent()) {
            events.getNextEvent(event)
            if (event.eventType == resumedEventType && event.timeStamp >= latestTimestamp) {
                val pkg = event.packageName
                if (!pkg.isNullOrBlank()) {
                    latestTimestamp = event.timeStamp
                    latestPkg = pkg
                }
            }
        }
        return latestPkg
    }

    private fun queryLatestUsageStatPackage(
        usm: UsageStatsManager,
        startMillis: Long,
        endMillis: Long
    ): String? {
        val stats = try {
            usm.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, startMillis, endMillis)
        } catch (_: SecurityException) {
            return null
        } catch (_: Exception) {
            return null
        } ?: return null

        return stats
            .filter { it.lastTimeUsed > 0L && !it.packageName.isNullOrBlank() }
            .maxByOrNull { it.lastTimeUsed }
            ?.packageName
    }

    private fun startForegroundWithType(notification: Notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                FOREGROUND_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            )
        } else {
            startForeground(FOREGROUND_ID, notification)
        }
    }

    private fun stopMonitoringAndSelf() {
        monitorHandler?.removeCallbacks(pollRunnable)
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun ensureNotificationChannel() {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        val existing = manager.getNotificationChannel(CHANNEL_ID)
        if (existing != null) return

        val channel = NotificationChannel(
            CHANNEL_ID,
            getString(R.string.blockit_notification_channel_name),
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = getString(R.string.blockit_notification_channel_description)
            setShowBadge(false)
            enableLights(false)
            enableVibration(false)
        }
        manager.createNotificationChannel(channel)
    }

    private fun notificationSignature(state: BlockitStateStore.EffectiveState): String {
        val minuteBucket = if (state.isEnforcementActive && state.effectiveEndTimeMillis > 0L) {
            ((state.effectiveEndTimeMillis - System.currentTimeMillis()).coerceAtLeast(0L)) / 60_000L
        } else {
            -1L
        }
        return "${state.isEnforcementActive}:${state.effectiveIsStrict}:${state.activeSourceLabel}:$minuteBucket"
    }

    private fun buildNotification(state: BlockitStateStore.EffectiveState): Notification {
        val launchIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            this,
            0,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val title = when {
            state.isEnforcementActive && state.effectiveIsStrict -> "Blockit Strict Lock Active"
            state.isEnforcementActive -> "Blockit Lock Active"
            else -> "Blockit Keep Me Out Armed"
        }

        val contentText = if (state.isEnforcementActive) {
            if (state.effectiveEndTimeMillis > 0L) {
                val minsLeft = ((state.effectiveEndTimeMillis - System.currentTimeMillis()).coerceAtLeast(0L) + 59_999L) / 60_000L
                "${state.activeSourceLabel} • ${minsLeft}m remaining"
            } else {
                "${state.activeSourceLabel} • Active containment"
            }
        } else {
            "Monitoring scheduled Keep Me Out windows"
        }

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_lock_shield)
            .setContentTitle(title)
            .setContentText(contentText)
            .setOngoing(true)
            .setSilent(true)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setContentIntent(pendingIntent)
            .build()
    }

    companion object {
        private const val CHANNEL_ID = "blockit_lock_channel"
        private const val FOREGROUND_ID = 4105
        private const val POLL_INTERVAL_MS = 500L
        private const val RECENT_EVENT_WINDOW_MS = 15_000L
        private const val FALLBACK_EVENT_WINDOW_MS = 3_600_000L
        private const val LAUNCH_DEBOUNCE_MS = 350L

        const val ACTION_START = "com.fluxos.blockit.action.START_MONITOR"
        const val ACTION_SYNC = "com.fluxos.blockit.action.SYNC_MONITOR"
        const val ACTION_STOP = "com.fluxos.blockit.action.STOP_MONITOR"

        const val EXTRA_BLOCKED_PACKAGE = "extra_blocked_package"
        const val EXTRA_BLOCKED_APP_NAME = "extra_blocked_app_name"

        private val STRICT_SENSITIVE_PACKAGES = setOf(
            "com.android.settings",
            "com.android.permissioncontroller",
            "com.google.android.permissioncontroller",
            "com.android.packageinstaller",
            "com.google.android.packageinstaller"
        )

        @Volatile
        private var lastLaunchElapsedMs: Long = 0L

        @Volatile
        private var lastLaunchedPackage: String? = null

        /**
         * Starts the foreground blocker service if a session or schedule requires it, or stops it when idle.
         */
        fun startOrSync(context: Context) {
            val appCtx = context.applicationContext
            val state = BlockitStateStore.evaluateState(appCtx)
            val intent = Intent(appCtx, BlockitBlockerService::class.java).apply {
                action = if (state.shouldServiceStayAlive) ACTION_SYNC else ACTION_STOP
            }
            if (state.shouldServiceStayAlive) {
                ContextCompat.startForegroundService(appCtx, intent)
            } else {
                appCtx.stopService(intent)
            }
        }

        /**
         * Determines whether the foreground package must be intercepted and covered by LockScreenActivity.
         */
        fun shouldBlockPackage(
            context: Context,
            packageName: String?,
            state: BlockitStateStore.EffectiveState
        ): Boolean {
            if (packageName.isNullOrBlank()) return false
            if (!state.isEnforcementActive) return false
            if (packageName == context.packageName) return false
            if (packageName == "com.android.systemui") return false

            if (isDefaultHomePackage(context, packageName)) return false

            if (state.effectiveIsStrict && packageName in STRICT_SENSITIVE_PACKAGES) {
                return true
            }

            return packageName !in state.effectiveAllowedPackages
        }

        /**
         * Checks whether packageName matches the active home launcher (or installed home activities
         * when no single default launcher is pinned).
         */
        fun isDefaultHomePackage(context: Context, packageName: String): Boolean {
            val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
            val pm = context.packageManager
            val resolveInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.resolveActivity(intent, PackageManager.ResolveInfoFlags.of(PackageManager.MATCH_DEFAULT_ONLY.toLong()))
            } else {
                @Suppress("DEPRECATION")
                pm.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)
            }
            val defaultPkg = resolveInfo?.activityInfo?.packageName
            if (!defaultPkg.isNullOrBlank() && defaultPkg != "android") {
                return packageName == defaultPkg
            }

            val homeActivities = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.queryIntentActivities(intent, PackageManager.ResolveInfoFlags.of(PackageManager.MATCH_DEFAULT_ONLY.toLong()))
            } else {
                @Suppress("DEPRECATION")
                pm.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY)
            }
            return homeActivities.any { it.activityInfo?.packageName == packageName }
        }

        /**
         * Resolves a human-readable application label for a given package name.
         */
        fun resolveAppName(context: Context, packageName: String): String {
            return try {
                val pm = context.packageManager
                val appInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    pm.getApplicationInfo(packageName, PackageManager.ApplicationInfoFlags.of(0L))
                } else {
                    @Suppress("DEPRECATION")
                    pm.getApplicationInfo(packageName, 0)
                }
                pm.getApplicationLabel(appInfo).toString().ifBlank { packageName }
            } catch (_: Exception) {
                packageName
            }
        }

        /**
         * Launches LockScreenActivity over a blocked foreground app with rapid re-entry debouncing.
         */
        fun launchLockScreen(context: Context, blockedPackage: String) {
            val nowElapsed = SystemClock.elapsedRealtime()
            if (
                LockScreenActivity.isForegroundVisible &&
                blockedPackage == lastLaunchedPackage &&
                (nowElapsed - lastLaunchElapsedMs) < LAUNCH_DEBOUNCE_MS
            ) {
                return
            }

            lastLaunchElapsedMs = nowElapsed
            lastLaunchedPackage = blockedPackage

            val appName = resolveAppName(context, blockedPackage)
            val lockIntent = Intent(context.applicationContext, LockScreenActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP or
                    Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
                putExtra(EXTRA_BLOCKED_PACKAGE, blockedPackage)
                putExtra(EXTRA_BLOCKED_APP_NAME, appName)
            }
            try {
                context.applicationContext.startActivity(lockIntent)
            } catch (_: Exception) {
                // Background activity starts require overlay or accessibility permissions; silently ignore if revoked.
            }
        }
    }
}
