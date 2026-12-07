package com.fluxos.blockit

import android.Manifest
import android.accessibilityservice.AccessibilityServiceInfo
import android.annotation.SuppressLint
import android.app.AppOpsManager
import android.app.admin.DevicePolicyManager
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.os.Process
import android.provider.Settings
import android.util.Base64
import android.view.accessibility.AccessibilityManager
import androidx.activity.result.ActivityResult
import androidx.core.content.ContextCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import org.json.JSONArray
import java.io.ByteArrayOutputStream
import java.util.Locale
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Custom Capacitor plugin bridging the Blockit UI with the native Android app-blocking engine,
 * installed apps picker, Keep Me Out schedules, and special permission helpers.
 */
@CapacitorPlugin(
    name = "BlockitBlocker",
    permissions = [
        Permission(
            strings = [Manifest.permission.POST_NOTIFICATIONS],
            alias = "notifications"
        )
    ]
)
class BlockitBlockerPlugin : Plugin() {

    private val backgroundExecutor: ExecutorService = Executors.newSingleThreadExecutor()
    private var stateReceiver: BroadcastReceiver? = null

    override fun load() {
        super.load()
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(ctx: Context?, intent: Intent?) {
                if (intent?.action == BlockitStateStore.ACTION_LOCK_STATE_CHANGED) {
                    notifyListeners("lockStateChanged", BlockitStateStore.toStatusJSObject(context))
                }
            }
        }
        stateReceiver = receiver
        ContextCompat.registerReceiver(
            context,
            receiver,
            IntentFilter(BlockitStateStore.ACTION_LOCK_STATE_CHANGED),
            ContextCompat.RECEIVER_NOT_EXPORTED
        )
    }

    override fun handleOnDestroy() {
        stateReceiver?.let { receiver ->
            try {
                context.unregisterReceiver(receiver)
            } catch (_: Exception) {
            }
        }
        stateReceiver = null
        backgroundExecutor.shutdownNow()
        super.handleOnDestroy()
    }

    /**
     * Queries launchable user apps and returns { apps: [{ appName, packageName, icon }] }.
     */
    @PluginMethod
    fun getInstalledApps(call: PluginCall) {
        val appContext = context.applicationContext
        backgroundExecutor.execute {
            try {
                val pm = appContext.packageManager
                val mainIntent = Intent(Intent.ACTION_MAIN, null).apply {
                    addCategory(Intent.CATEGORY_LAUNCHER)
                }
                val resolveInfos = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    pm.queryIntentActivities(mainIntent, PackageManager.ResolveInfoFlags.of(0L))
                } else {
                    @Suppress("DEPRECATION")
                    pm.queryIntentActivities(mainIntent, 0)
                }

                data class AppEntry(val appName: String, val packageName: String, val icon: String)

                val seen = HashSet<String>()
                val entries = mutableListOf<AppEntry>()
                for (ri in resolveInfos) {
                    val pkg = ri.activityInfo?.packageName ?: continue
                    if (pkg == appContext.packageName || !seen.add(pkg)) continue

                    val label = ri.loadLabel(pm)?.toString()?.trim().orEmpty().ifBlank { pkg }
                    val iconBase64 = drawableToDataUri(ri.loadIcon(pm))
                    entries.add(AppEntry(label, pkg, iconBase64))
                }

                entries.sortBy { it.appName.lowercase(Locale.US) }

                val appsArray = JSArray()
                for (entry in entries) {
                    appsArray.put(
                        JSObject()
                            .put("appName", entry.appName)
                            .put("packageName", entry.packageName)
                            .put("icon", entry.icon)
                    )
                }
                call.resolve(JSObject().put("apps", appsArray))
            } catch (e: Exception) {
                call.reject("Failed to enumerate installed apps: ${e.message}", e)
            }
        }
    }

    /**
     * Checks Usage Access, Overlay, Battery Optimization exemption, Accessibility Service, and Notifications.
     */
    @PluginMethod
    override fun checkPermissions(call: PluginCall) {
        call.resolve(buildPermissionStatus())
    }

    /**
     * Launches the requested Android system permission screen and returns updated permission states on return.
     */
    @PluginMethod
    fun requestPermission(call: PluginCall) {
        val rawPerm = call.getString("permission")?.trim()?.lowercase(Locale.US).orEmpty()
        when (rawPerm) {
            "usageaccess", "usage_access", "usage", "usagestats" -> {
                val intent = resolveSettingsIntent(
                    primaryAction = Settings.ACTION_USAGE_ACCESS_SETTINGS,
                    includePackageUri = true,
                    fallbackAction = Settings.ACTION_USAGE_ACCESS_SETTINGS
                )
                launchSettingsForResult(call, intent)
            }

            "overlay", "displayoverotherapps", "display_over_other_apps", "drawoverapps", "systemalertwindow" -> {
                val intent = resolveSettingsIntent(
                    primaryAction = Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    includePackageUri = true,
                    fallbackAction = Settings.ACTION_MANAGE_OVERLAY_PERMISSION
                )
                launchSettingsForResult(call, intent)
            }

            "batteryoptimization", "battery_optimization", "battery", "ignorebatteryoptimizations" -> {
                @SuppressLint("BatteryLife")
                val intent = resolveSettingsIntent(
                    primaryAction = Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    includePackageUri = true,
                    fallbackAction = Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS
                )
                launchSettingsForResult(call, intent)
            }

            "accessibility", "accessibilityservice", "accessibility_service" -> {
                val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
                launchSettingsForResult(call, intent)
            }

            "notifications", "notification", "post_notifications" -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    requestPermissionForAlias("notifications", call, "onNotificationPermissionResult")
                } else {
                    call.resolve(buildPermissionStatus().apply { put("launched", false) })
                }
            }

            "deviceadmin", "device_admin", "admin" -> {
                val adminComponent = ComponentName(context, BlockitDeviceAdminReceiver::class.java)
                val intent = Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN).apply {
                    putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, adminComponent)
                    putExtra(
                        DevicePolicyManager.EXTRA_ADD_EXPLANATION,
                        context.getString(R.string.blockit_device_admin_description)
                    )
                }
                launchSettingsForResult(call, intent)
            }

            else -> {
                call.reject(
                    "Unsupported permission '$rawPerm'. Expected usageAccess, overlay, batteryOptimization, accessibility, notifications, or deviceAdmin."
                )
            }
        }
    }

    @ActivityCallback
    fun onSettingsResult(call: PluginCall?, result: ActivityResult?) {
        call?.resolve(buildPermissionStatus().apply { put("launched", true) })
    }

    @PermissionCallback
    fun onNotificationPermissionResult(call: PluginCall?) {
        call?.resolve(buildPermissionStatus().apply { put("launched", true) })
    }

    /**
     * Starts an immediate manual Blockit lock session and brings up the foreground blocker service.
     */
    @PluginMethod
    fun startLock(call: PluginCall) {
        val now = System.currentTimeMillis()
        val endTimeOpt = call.data.optLong("endTimeMillis", -1L)
        val durationMs = call.data.optLong("durationMs", -1L)
        val durationMin = call.data.optDouble("durationMinutes", -1.0)
        val endTimeMillis = when {
            endTimeOpt > 0L -> endTimeOpt
            durationMs > 0L -> now + durationMs
            durationMin > 0.0 -> now + (durationMin * 60_000.0).toLong()
            else -> 0L
        }

        val allowedSet = parsePackageSet(call.getArray("allowedPackages"))
        val isStrict = when {
            call.data.has("strict") && !call.data.isNull("strict") -> call.getBoolean("strict", false) ?: false
            else -> call.getBoolean("isStrict", false) ?: false
        }
        val parachuteCount = if (call.data.has("parachuteCount") && !call.data.isNull("parachuteCount")) {
            call.getInt("parachuteCount")
        } else {
            null
        }
        val label = call.getString("label")

        BlockitStateStore.startManualLock(
            context = context,
            endTimeMillis = endTimeMillis,
            allowedPackages = allowedSet,
            isStrict = isStrict,
            parachuteCount = parachuteCount,
            label = label
        )
        LockForegroundService.startOrSync(context)
        call.resolve(BlockitStateStore.toStatusJSObject(context))
    }

    @PluginMethod
    fun startSession(call: PluginCall) {
        startLock(call)
    }

    @PluginMethod
    fun syncSchedules(call: PluginCall) {
        setSchedules(call)
    }

    @PluginMethod
    fun launchApp(call: PluginCall) {
        val pkg = call.getString("packageName")?.trim().orEmpty()
        if (pkg.isEmpty()) {
            call.reject("packageName is required.")
            return
        }
        val launchIntent = context.packageManager.getLaunchIntentForPackage(pkg)
        if (launchIntent == null) {
            call.reject("App is not launchable: $pkg")
            return
        }
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            context.startActivity(launchIntent)
            call.resolve(JSObject().put("launched", true))
        } catch (e: Exception) {
            call.reject("Failed to launch $pkg: ${e.message}", e)
        }
    }

    /**
     * Stops the current manual session unless a strict Keep Me Out session is actively enforced.
     */
    @PluginMethod
    fun stopLock(call: PluginCall) {
        val now = System.currentTimeMillis()
        val state = BlockitStateStore.evaluateState(context, now)
        if (state.isManualActive && state.effectiveIsStrict) {
            call.reject("Strict lock is active. Complete the session or use Emergency Parachute Unlock.", "STRICT_LOCK_ACTIVE")
            return
        }
        BlockitStateStore.stopManualLock(context)
        LockForegroundService.startOrSync(context)
        call.resolve(BlockitStateStore.toStatusJSObject(context))
    }

    /**
     * Triggers the Emergency Parachute Unlock or starts/queries the 60-second cooldown timer.
     */
    @PluginMethod
    fun useParachute(call: PluginCall) {
        val result = BlockitStateStore.attemptParachuteUnlock(context, System.currentTimeMillis())
        if (result.unlocked) {
            LockForegroundService.startOrSync(context)
        }
        val response = JSObject()
            .put("unlocked", result.unlocked)
            .put("parachuteCount", result.parachuteCount)
            .put("cooldownUntilMillis", result.cooldownUntilMillis)
            .put("remainingCooldownMillis", result.remainingCooldownMillis)
        call.resolve(response)
    }

    /**
     * Persists weekly routines and named Keep Me Out schedules JSON and syncs the background service.
     */
    @PluginMethod
    fun setSchedules(call: PluginCall) {
        val schedulesArray = call.getArray("schedules")
        val rawJson = when {
            schedulesArray != null -> schedulesArray.toString()
            call.data.has("schedulesJson") -> call.getString("schedulesJson", "[]") ?: "[]"
            else -> "[]"
        }

        val validatedJson = try {
            JSONArray(rawJson).toString()
        } catch (e: Exception) {
            call.reject("Invalid schedules JSON array: ${e.message}", e)
            return
        }

        val state = BlockitStateStore.evaluateState(context)
        if (state.isEnforcementActive && state.effectiveIsStrict) {
            call.reject("Cannot modify Keep Me Out schedules while strict lock is active.", "STRICT_LOCK_ACTIVE")
            return
        }

        BlockitStateStore.setSchedulesJson(context, validatedJson)
        LockForegroundService.startOrSync(context)
        call.resolve(
            JSObject()
                .put("schedules", JSArray(validatedJson))
                .put("schedulesJson", validatedJson)
        )
    }

    @PluginMethod
    fun getSchedules(call: PluginCall) {
        val state = BlockitStateStore.evaluateState(context)
        call.resolve(
            JSObject()
                .put("schedules", JSArray(state.schedulesJson))
                .put("schedulesJson", state.schedulesJson)
        )
    }

    /**
     * Updates allowedPackages, strict mode, or parachute count when not locked in strict mode.
     */
    @PluginMethod
    fun updateConfig(call: PluginCall) {
        val state = BlockitStateStore.evaluateState(context)
        if (state.isEnforcementActive && state.effectiveIsStrict) {
            call.reject("Cannot loosen Blockit config while strict lock is active.", "STRICT_LOCK_ACTIVE")
            return
        }

        val allowedSet = parsePackageSet(call.getArray("allowedPackages"))
        if (state.isEnforcementActive && allowedSet != null) {
            call.reject("Cannot modify allowed apps while a Blockit session is active.", "SESSION_SNAPSHOT_LOCKED")
            return
        }
        val isStrict = if (call.data.has("isStrict") && !call.data.isNull("isStrict")) {
            call.getBoolean("isStrict")
        } else {
            null
        }
        val parachuteCount = if (call.data.has("parachuteCount") && !call.data.isNull("parachuteCount")) {
            call.getInt("parachuteCount")
        } else {
            null
        }

        BlockitStateStore.updateConfig(context, allowedSet, isStrict, parachuteCount)
        LockForegroundService.startOrSync(context)
        call.resolve(BlockitStateStore.toStatusJSObject(context))
    }

    @PluginMethod
    fun getStatus(call: PluginCall) {
        call.resolve(BlockitStateStore.toStatusJSObject(context))
    }

    private fun launchSettingsForResult(call: PluginCall, intent: Intent) {
        try {
            startActivityForResult(call, intent, "onSettingsResult")
        } catch (e: Exception) {
            call.reject("Unable to open Android settings screen: ${e.message}", e)
        }
    }

    private fun resolveSettingsIntent(
        primaryAction: String,
        includePackageUri: Boolean,
        fallbackAction: String
    ): Intent {
        val pm = context.packageManager
        if (includePackageUri) {
            val withPkg = Intent(primaryAction, Uri.parse("package:${context.packageName}"))
            if (withPkg.resolveActivity(pm) != null) {
                return withPkg
            }
        }
        val plain = Intent(primaryAction)
        if (plain.resolveActivity(pm) != null) {
            return plain
        }
        return Intent(fallbackAction)
    }

    private fun buildPermissionStatus(): JSObject {
        val usageAccess = hasUsageStatsPermission()
        val overlay = Settings.canDrawOverlays(context)
        val battery = isIgnoringBatteryOptimizations()
        val accessibility = isAccessibilityServiceEnabled()
        val notifications = hasNotificationPermission()
        val deviceAdmin = isDeviceAdminActive()
        val allGranted = usageAccess && overlay && battery && accessibility

        return JSObject()
            .put("usageAccess", usageAccess)
            .put("overlay", overlay)
            .put("batteryOptimization", battery)
            .put("accessibility", accessibility)
            .put("notifications", notifications)
            .put("deviceAdmin", deviceAdmin)
            .put("allGranted", allGranted)
    }

    private fun hasUsageStatsPermission(): Boolean {
        val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager ?: return false
        val mode = appOps.checkOpNoThrow(
            AppOpsManager.OPSTR_GET_USAGE_STATS,
            Process.myUid(),
            context.packageName
        )
        return if (mode == AppOpsManager.MODE_DEFAULT) {
            context.checkCallingOrSelfPermission(Manifest.permission.PACKAGE_USAGE_STATS) ==
                PackageManager.PERMISSION_GRANTED
        } else {
            mode == AppOpsManager.MODE_ALLOWED
        }
    }

    private fun isIgnoringBatteryOptimizations(): Boolean {
        val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return false
        return pm.isIgnoringBatteryOptimizations(context.packageName)
    }

    private fun isDeviceAdminActive(): Boolean {
        val dpm = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as? DevicePolicyManager
            ?: return false
        return dpm.isAdminActive(ComponentName(context, BlockitDeviceAdminReceiver::class.java))
    }

    private fun hasNotificationPermission(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED
    }

    private fun isAccessibilityServiceEnabled(): Boolean {
        val expected = ComponentName(context, BlockitAccessibilityService::class.java)
        val am = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
        val enabledList = am?.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)
        if (enabledList != null) {
            for (info in enabledList) {
                val svc = info.resolveInfo?.serviceInfo ?: continue
                if (svc.packageName == expected.packageName && svc.name == expected.className) {
                    return true
                }
            }
        }
        val rawSetting = Settings.Secure.getString(
            context.contentResolver,
            Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
        ) ?: return false
        return rawSetting.split(':').any { ComponentName.unflattenFromString(it) == expected }
    }

    private fun parsePackageSet(array: JSArray?): Set<String>? {
        if (array == null) return null
        val set = HashSet<String>()
        for (i in 0 until array.length()) {
            val pkg = array.optString(i).trim()
            if (pkg.isNotEmpty()) set.add(pkg)
        }
        return set
    }

    private fun drawableToDataUri(drawable: Drawable): String {
        val bitmap = if (drawable is BitmapDrawable && drawable.bitmap != null &&
            drawable.bitmap.width == ICON_SIZE_PX && drawable.bitmap.height == ICON_SIZE_PX
        ) {
            drawable.bitmap
        } else {
            val rendered = Bitmap.createBitmap(ICON_SIZE_PX, ICON_SIZE_PX, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(rendered)
            drawable.setBounds(0, 0, canvas.width, canvas.height)
            drawable.draw(canvas)
            rendered
        }

        val out = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.PNG, 90, out)
        val encoded = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
        return "data:image/png;base64,$encoded"
    }

    companion object {
        private const val ICON_SIZE_PX = 64
    }
}
