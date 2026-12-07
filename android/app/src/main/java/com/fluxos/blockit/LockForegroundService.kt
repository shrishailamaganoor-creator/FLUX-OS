package com.fluxos.blockit

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.telecom.TelecomManager
import android.view.inputmethod.InputMethodManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import java.util.Locale

class LockForegroundService : Service() {

    private val handler = Handler(Looper.getMainLooper())
    private var isLoopRunning = false

    private val monitorRunnable = object : Runnable {
        override fun run() {
            val now = System.currentTimeMillis()
            val state = BlockitStateStore.evaluateState(applicationContext, now)

            if (state.expiredManualLock) {
                BlockitStateStore.broadcastStateChanged(applicationContext)
            }

            if (!state.shouldServiceStayAlive) {
                stopForegroundCompat()
                stopSelf()
                isLoopRunning = false
                return
            }

            updateNotification(state, now)

            if (state.isEnforcementActive) {
                detectForegroundPackage(now)?.let { foregroundPkg ->
                    if (shouldBlockPackage(applicationContext, foregroundPkg, state)) {
                        launchLockScreen(applicationContext, foregroundPkg)
                    }
                }
            }

            handler.postDelayed(this, POLL_INTERVAL_MS)
        }
    }

    override fun onCreate() {
        super.onCreate()
        ensureNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val now = System.currentTimeMillis()
        val state = BlockitStateStore.evaluateState(applicationContext, now)

        if (!state.shouldServiceStayAlive) {
            stopForegroundCompat()
            stopSelf()
            return START_NOT_STICKY
        }

        startForegroundCompat(buildNotification(state, now))

        if (!isLoopRunning) {
            isLoopRunning = true
            handler.removeCallbacks(monitorRunnable)
            handler.post(monitorRunnable)
        }

        return START_STICKY
    }

    override fun onDestroy() {
        isLoopRunning = false
        handler.removeCallbacks(monitorRunnable)
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun startForegroundCompat(notification: Notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun stopForegroundCompat() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java) ?: return
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return

        val channel = NotificationChannel(
            CHANNEL_ID,
            getString(R.string.blockit_notification_channel_name),
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = getString(R.string.blockit_notification_channel_description)
            setShowBadge(false)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        manager.createNotificationChannel(channel)
    }

    private fun updateNotification(state: BlockitStateStore.EffectiveState, nowMillis: Long) {
        val manager = getSystemService(NotificationManager::class.java) ?: return
        manager.notify(NOTIFICATION_ID, buildNotification(state, nowMillis))
    }

    private fun buildNotification(state: BlockitStateStore.EffectiveState, nowMillis: Long): Notification {
        val launchIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            this,
            0,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val remainingMillis = (state.effectiveEndTimeMillis - nowMillis).coerceAtLeast(0L)
        val countdown = formatRemaining(remainingMillis)
        val label = state.activeSourceLabel.ifBlank { getString(R.string.blockit_lock_header) }

        val contentText = when {
            state.cooldownUntilMillis > nowMillis -> {
                val cooldownLeft = formatRemaining(state.cooldownUntilMillis - nowMillis)
                "Parachute pause active • $cooldownLeft remaining"
            }
            state.isEnforcementActive && remainingMillis > 0L -> "$label • $countdown remaining"
            state.isEnforcementActive -> "$label • Active"
            else -> "Scheduled guard armed"
        }

        // Ongoing notification with no stop action button to prevent trivial notification-shade bypass.
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setContentTitle(getString(R.string.app_name))
            .setContentText(contentText)
            .setContentIntent(pendingIntent)
            .setOngoing(true)
            .setAutoCancel(false)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .build()
    }

    private fun detectForegroundPackage(nowMillis: Long): String? {
        val usageStatsManager = getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager
            ?: return null

        val events = try {
            usageStatsManager.queryEvents(nowMillis - USAGE_LOOKBACK_MS, nowMillis)
        } catch (_: Exception) {
            return null
        } ?: return null

        val event = UsageEvents.Event()
        var latestPackage: String? = null
        var latestTimestamp = 0L

        while (events.hasNextEvent()) {
            events.getNextEvent(event)
            val isForegroundEvent =
                event.eventType == UsageEvents.Event.ACTIVITY_RESUMED ||
                    (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q &&
                        event.eventType == UsageEvents.Event.MOVE_TO_FOREGROUND)
            if (isForegroundEvent && event.timeStamp >= latestTimestamp && !event.packageName.isNullOrBlank()) {
                latestTimestamp = event.timeStamp
                latestPackage = event.packageName
            }
        }

        return latestPackage
    }

    private fun formatRemaining(remainingMillis: Long): String {
        val totalSeconds = (remainingMillis / 1000L).coerceAtLeast(0L)
        val hours = totalSeconds / 3600L
        val minutes = (totalSeconds % 3600L) / 60L
        val seconds = totalSeconds % 60L
        return if (hours > 0L) {
            String.format(Locale.US, "%02d:%02d:%02d", hours, minutes, seconds)
        } else {
            String.format(Locale.US, "%02d:%02d", minutes, seconds)
        }
    }

    companion object {
        private const val CHANNEL_ID = "blockit_lock_channel"
        private const val NOTIFICATION_ID = 4107
        private const val POLL_INTERVAL_MS = 750L
        private const val USAGE_LOOKBACK_MS = 8_000L

        const val EXTRA_BLOCKED_PACKAGE = "extra_blocked_package"
        const val EXTRA_BLOCKED_APP_NAME = "extra_blocked_app_name"
        const val LAUNCH_DEBOUNCE_MS = 350L

        private val debounceLock = Any()
        private var lastLaunchElapsed = 0L
        private var lastLaunchedPackage: String? = null

        fun startOrSync(context: Context) {
            val appContext = context.applicationContext
            val state = BlockitStateStore.evaluateState(appContext, System.currentTimeMillis())
            val serviceIntent = Intent(appContext, LockForegroundService::class.java)
            if (state.shouldServiceStayAlive) {
                ContextCompat.startForegroundService(appContext, serviceIntent)
            } else {
                appContext.stopService(serviceIntent)
            }
        }

        fun resolveAppName(context: Context, packageName: String): String {
            if (packageName.isBlank()) return ""
            return try {
                val pm = context.packageManager
                val appInfo = pm.getApplicationInfo(packageName, 0)
                pm.getApplicationLabel(appInfo)?.toString()?.takeIf { it.isNotBlank() } ?: packageName
            } catch (_: Exception) {
                packageName
            }
        }

        fun shouldBlockPackage(
            context: Context,
            packageName: String,
            state: BlockitStateStore.EffectiveState
        ): Boolean {
            if (!state.isEnforcementActive) return false
            val pkg = packageName.trim()
            if (pkg.isEmpty()) return false

            if (isEssentialSystemPackage(context, pkg)) {
                return false
            }

            if (isBlockedSystemSurface(context, pkg)) {
                return true
            }

            return !state.effectiveAllowedPackages.contains(pkg)
        }

        fun launchLockScreen(context: Context, blockedPackage: String) {
            val nowElapsed = SystemClock.elapsedRealtime()
            synchronized(debounceLock) {
                if (lastLaunchedPackage == blockedPackage && (nowElapsed - lastLaunchElapsed) < LAUNCH_DEBOUNCE_MS) {
                    return
                }
                lastLaunchedPackage = blockedPackage
                lastLaunchElapsed = nowElapsed
            }

            val appContext = context.applicationContext
            val intent = Intent(appContext, LockScreenActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(EXTRA_BLOCKED_PACKAGE, blockedPackage)
                putExtra(EXTRA_BLOCKED_APP_NAME, resolveAppName(appContext, blockedPackage))
            }
            appContext.startActivity(intent)
        }

        private fun isEssentialSystemPackage(context: Context, pkg: String): Boolean {
            if (pkg == context.packageName || pkg == "android" || pkg == "com.android.systemui") {
                return true
            }
            if (pkg in resolveTelecomPackages(context)) {
                return true
            }
            if (pkg in resolveImePackages(context)) {
                return true
            }
            return false
        }

        private fun isBlockedSystemSurface(context: Context, pkg: String): Boolean {
            if (pkg in resolveSettingsPackages(context)) {
                return true
            }
            if (pkg in resolveHomeLauncherPackages(context)) {
                return true
            }
            return false
        }

        private fun resolveSettingsPackages(context: Context): Set<String> {
            val packages = mutableSetOf<String>()
            val pm = context.packageManager
            val settingsIntent = Intent(Settings.ACTION_SETTINGS)

            try {
                pm.resolveActivity(settingsIntent, PackageManager.MATCH_DEFAULT_ONLY)
                    ?.activityInfo
                    ?.packageName
                    ?.takeIf { it.isNotBlank() }
                    ?.let { packages.add(it) }
            } catch (_: Exception) {
            }

            try {
                pm.queryIntentActivities(settingsIntent, PackageManager.MATCH_DEFAULT_ONLY)
                    .mapNotNull { it.activityInfo?.packageName?.takeIf(String::isNotBlank) }
                    .forEach { packages.add(it) }
            } catch (_: Exception) {
            }

            return packages
        }

        private fun resolveHomeLauncherPackages(context: Context): Set<String> {
            val packages = mutableSetOf<String>()
            val pm = context.packageManager
            val homeIntent = Intent(Intent.ACTION_MAIN).apply {
                addCategory(Intent.CATEGORY_HOME)
            }

            try {
                pm.resolveActivity(homeIntent, PackageManager.MATCH_DEFAULT_ONLY)
                    ?.activityInfo
                    ?.packageName
                    ?.takeIf { it.isNotBlank() && it != "android" && it != context.packageName }
                    ?.let { packages.add(it) }
            } catch (_: Exception) {
            }

            try {
                pm.queryIntentActivities(homeIntent, PackageManager.MATCH_DEFAULT_ONLY)
                    .mapNotNull { it.activityInfo?.packageName?.takeIf(String::isNotBlank) }
                    .filter { it != "android" && it != context.packageName && it != "com.android.systemui" }
                    .forEach { packages.add(it) }
            } catch (_: Exception) {
            }

            return packages
        }

        private fun resolveImePackages(context: Context): Set<String> {
            val packages = mutableSetOf<String>()

            try {
                val imm = context.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
                imm?.enabledInputMethodList
                    ?.mapNotNull { it.packageName?.takeIf(String::isNotBlank) }
                    ?.forEach { packages.add(it) }
            } catch (_: Exception) {
            }

            try {
                val defaultIme = Settings.Secure.getString(
                    context.contentResolver,
                    Settings.Secure.DEFAULT_INPUT_METHOD
                )
                ComponentName.unflattenFromString(defaultIme ?: "")
                    ?.packageName
                    ?.takeIf { it.isNotBlank() }
                    ?.let { packages.add(it) }
            } catch (_: Exception) {
            }

            return packages
        }

        private fun resolveTelecomPackages(context: Context): Set<String> {
            val packages = mutableSetOf("com.android.server.telecom")

            try {
                val telecom = context.getSystemService(Context.TELECOM_SERVICE) as? TelecomManager
                telecom?.defaultDialerPackage
                    ?.takeIf { it.isNotBlank() }
                    ?.let { packages.add(it) }
            } catch (_: Exception) {
            }

            try {
                val dialIntent = Intent(Intent.ACTION_DIAL)
                context.packageManager.queryIntentActivities(dialIntent, PackageManager.MATCH_DEFAULT_ONLY)
                    .mapNotNull { it.activityInfo?.packageName?.takeIf(String::isNotBlank) }
                    .forEach { packages.add(it) }
            } catch (_: Exception) {
            }

            return packages
        }
    }
}
