package com.fluxos.blockit

import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.os.Build
import android.os.SystemClock
import android.os.UserManager
import android.provider.Settings
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar
import java.util.Locale

/**
 * Thread-safe persistence store and schedule evaluator for Blockit app locking and Keep Me Out rules.
 * Mirrors active containment state to device-protected storage (Direct Boot) and guards against
 * wall-clock tampering via monotonic elapsedRealtime() + boot count tracking.
 */
object BlockitStateStore {
    const val PREFS_NAME = "blockit_prefs"

    const val KEY_IS_ACTIVE = "isActive"
    const val KEY_END_TIME_MILLIS = "endTimeMillis"
    const val KEY_ALLOWED_PACKAGES = "allowedPackages"
    const val KEY_IS_STRICT = "isStrict"
    const val KEY_PARACHUTE_COUNT = "parachuteCount"
    const val KEY_COOLDOWN_UNTIL_MILLIS = "cooldownUntilMillis"
    const val KEY_SCHEDULES_JSON = "schedulesJson"

    private const val KEY_SESSION_LABEL = "sessionLabel"
    private const val KEY_SESSION_ALLOWED_PACKAGES = "sessionAllowedPackages"
    private const val KEY_HAS_SESSION_SNAPSHOT = "hasSessionSnapshot"
    private const val KEY_MANUAL_ELAPSED_DEADLINE = "manualElapsedDeadline"
    private const val KEY_MANUAL_BOOT_COUNT = "manualBootCount"
    private const val KEY_COOLDOWN_ELAPSED_UNTIL = "cooldownElapsedUntil"
    private const val KEY_COOLDOWN_BOOT_COUNT = "cooldownBootCount"
    private const val KEY_BYPASSED_SCHEDULE_KEYS = "bypassedScheduleKeys"
    private const val KEY_BYPASSED_UNTIL_MILLIS = "bypassedUntilMillis"
    private const val KEY_BYPASSED_ELAPSED_UNTIL = "bypassedElapsedUntil"
    private const val KEY_BYPASSED_BOOT_COUNT = "bypassedBootCount"

    const val DEFAULT_PARACHUTE_COUNT = 3
    const val COOLDOWN_DURATION_MS = 60_000L
    const val ACTION_LOCK_STATE_CHANGED = "com.fluxos.blockit.LOCK_STATE_CHANGED"

    private val lock = Any()

    data class EffectiveState(
        val isManualActive: Boolean,
        val isScheduleActive: Boolean,
        val isEnforcementActive: Boolean,
        val shouldServiceStayAlive: Boolean,
        val effectiveIsStrict: Boolean,
        val effectiveEndTimeMillis: Long,
        val effectiveAllowedPackages: Set<String>,
        val activeSourceLabel: String,
        val activeScheduleKeys: Set<String>,
        val parachuteCount: Int,
        val cooldownUntilMillis: Long,
        val schedulesJson: String,
        val expiredManualLock: Boolean
    )

    data class ParachuteResult(
        val unlocked: Boolean,
        val parachuteCount: Int,
        val cooldownUntilMillis: Long,
        val remainingCooldownMillis: Long
    )

    private data class ScheduleMatch(
        val windowKey: String,
        val label: String,
        val windowEndMillis: Long,
        val isStrict: Boolean,
        val allowedPackages: Set<String>?
    )

    private fun isUserUnlocked(context: Context): Boolean {
        return try {
            val um = context.applicationContext.getSystemService(Context.USER_SERVICE) as? UserManager
            um?.isUserUnlocked ?: true
        } catch (_: Exception) {
            true
        }
    }

    private fun deviceProtectedPrefs(context: Context): SharedPreferences {
        val dpContext = context.applicationContext.createDeviceProtectedStorageContext()
        return dpContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    }

    private fun primaryPrefs(context: Context): SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    /**
     * Returns credential-encrypted storage once unlocked (migrating/reading from Direct Boot
     * device-protected storage cleanly before unlock).
     */
    private fun readablePrefs(context: Context): SharedPreferences {
        val dp = deviceProtectedPrefs(context)
        if (!isUserUnlocked(context)) {
            return dp
        }
        val ce = primaryPrefs(context)
        if (!ce.contains(KEY_IS_ACTIVE) && dp.contains(KEY_IS_ACTIVE)) {
            return dp
        }
        return ce
    }

    private fun commitMirrored(context: Context, mutate: (SharedPreferences.Editor, SharedPreferences) -> Unit) {
        val dp = deviceProtectedPrefs(context)
        val dpEditor = dp.edit()
        mutate(dpEditor, dp)
        dpEditor.commit()

        if (isUserUnlocked(context)) {
            val ce = primaryPrefs(context)
            val ceEditor = ce.edit()
            mutate(ceEditor, ce)
            ceEditor.commit()
        }
    }

    private fun getBootCount(context: Context): Int {
        return try {
            Settings.Global.getInt(context.applicationContext.contentResolver, Settings.Global.BOOT_COUNT, -1)
        } catch (_: Exception) {
            -1
        }
    }

    private fun readStringSet(sp: SharedPreferences, key: String): Set<String> =
        HashSet(sp.getStringSet(key, emptySet()) ?: emptySet())

    fun broadcastStateChanged(context: Context) {
        val intent = Intent(ACTION_LOCK_STATE_CHANGED).apply {
            setPackage(context.packageName)
        }
        context.applicationContext.sendBroadcast(intent)
    }

    /**
     * Starts or updates a manual Blockit lock session and snapshots the allowed app bag.
     */
    fun startManualLock(
        context: Context,
        endTimeMillis: Long,
        allowedPackages: Set<String>?,
        isStrict: Boolean,
        parachuteCount: Int?,
        label: String?
    ): EffectiveState {
        val now = System.currentTimeMillis()
        val nowElapsed = SystemClock.elapsedRealtime()
        val bootCount = getBootCount(context)

        val elapsedDeadline = if (endTimeMillis > 0L) {
            nowElapsed + (endTimeMillis - now).coerceAtLeast(0L)
        } else {
            0L
        }

        synchronized(lock) {
            val baseSp = readablePrefs(context)
            val snapshotAllowed = if (allowedPackages != null) {
                HashSet(allowedPackages)
            } else {
                readStringSet(baseSp, KEY_ALLOWED_PACKAGES)
            }

            commitMirrored(context) { editor, sp ->
                editor
                    .putBoolean(KEY_IS_ACTIVE, true)
                    .putLong(KEY_END_TIME_MILLIS, endTimeMillis)
                    .putLong(KEY_MANUAL_ELAPSED_DEADLINE, elapsedDeadline)
                    .putInt(KEY_MANUAL_BOOT_COUNT, bootCount)
                    .putBoolean(KEY_IS_STRICT, isStrict)
                    .putStringSet(KEY_SESSION_ALLOWED_PACKAGES, snapshotAllowed)
                    .putBoolean(KEY_HAS_SESSION_SNAPSHOT, true)
                    .putLong(KEY_COOLDOWN_UNTIL_MILLIS, 0L)
                    .putLong(KEY_COOLDOWN_ELAPSED_UNTIL, 0L)
                    .putInt(KEY_COOLDOWN_BOOT_COUNT, -1)
                    .remove(KEY_BYPASSED_SCHEDULE_KEYS)
                    .putLong(KEY_BYPASSED_UNTIL_MILLIS, 0L)
                    .putLong(KEY_BYPASSED_ELAPSED_UNTIL, 0L)
                    .putInt(KEY_BYPASSED_BOOT_COUNT, -1)

                if (allowedPackages != null) {
                    editor.putStringSet(KEY_ALLOWED_PACKAGES, HashSet(allowedPackages))
                }
                if (parachuteCount != null) {
                    editor.putInt(KEY_PARACHUTE_COUNT, parachuteCount.coerceAtLeast(0))
                } else if (!sp.contains(KEY_PARACHUTE_COUNT)) {
                    editor.putInt(KEY_PARACHUTE_COUNT, DEFAULT_PARACHUTE_COUNT)
                }
                if (label != null) {
                    editor.putString(KEY_SESSION_LABEL, label)
                }
            }
        }
        broadcastStateChanged(context)
        return evaluateState(context, now)
    }

    /**
     * Stops an active manual lock session and clears its snapshot.
     */
    fun stopManualLock(context: Context) {
        synchronized(lock) {
            commitMirrored(context) { editor, _ ->
                editor
                    .putBoolean(KEY_IS_ACTIVE, false)
                    .putLong(KEY_END_TIME_MILLIS, 0L)
                    .putLong(KEY_MANUAL_ELAPSED_DEADLINE, 0L)
                    .putInt(KEY_MANUAL_BOOT_COUNT, -1)
                    .putBoolean(KEY_IS_STRICT, false)
                    .remove(KEY_SESSION_ALLOWED_PACKAGES)
                    .putBoolean(KEY_HAS_SESSION_SNAPSHOT, false)
                    .putLong(KEY_COOLDOWN_UNTIL_MILLIS, 0L)
                    .putLong(KEY_COOLDOWN_ELAPSED_UNTIL, 0L)
                    .putInt(KEY_COOLDOWN_BOOT_COUNT, -1)
            }
        }
        broadcastStateChanged(context)
    }

    /**
     * Persists weekly routines and named Keep Me Out schedules JSON.
     */
    fun setSchedulesJson(context: Context, schedulesJson: String) {
        synchronized(lock) {
            commitMirrored(context) { editor, _ ->
                editor
                    .putString(KEY_SCHEDULES_JSON, schedulesJson)
                    .remove(KEY_BYPASSED_SCHEDULE_KEYS)
                    .putLong(KEY_BYPASSED_UNTIL_MILLIS, 0L)
                    .putLong(KEY_BYPASSED_ELAPSED_UNTIL, 0L)
                    .putInt(KEY_BYPASSED_BOOT_COUNT, -1)
            }
        }
        broadcastStateChanged(context)
    }

    /**
     * Updates allowed packages, strict mode, and parachute count when idle.
     */
    fun updateConfig(
        context: Context,
        allowedPackages: Set<String>?,
        isStrict: Boolean?,
        parachuteCount: Int?
    ) {
        synchronized(lock) {
            commitMirrored(context) { editor, _ ->
                if (allowedPackages != null) {
                    editor.putStringSet(KEY_ALLOWED_PACKAGES, HashSet(allowedPackages))
                }
                if (isStrict != null) {
                    editor.putBoolean(KEY_IS_STRICT, isStrict)
                }
                if (parachuteCount != null) {
                    editor.putInt(KEY_PARACHUTE_COUNT, parachuteCount.coerceAtLeast(0))
                }
            }
        }
        broadcastStateChanged(context)
    }

    /**
     * Evaluates manual session state (with monotonic clock-skew protection), active snapshot,
     * and scheduled Keep Me Out windows across normal and Direct Boot contexts.
     */
    fun evaluateState(context: Context, nowMillis: Long = System.currentTimeMillis()): EffectiveState {
        synchronized(lock) {
            val sp = readablePrefs(context)
            val nowElapsed = SystemClock.elapsedRealtime()
            val currentBoot = getBootCount(context)

            var isManualActive = sp.getBoolean(KEY_IS_ACTIVE, false)
            var manualEndTime = sp.getLong(KEY_END_TIME_MILLIS, 0L)
            val manualElapsedDeadline = sp.getLong(KEY_MANUAL_ELAPSED_DEADLINE, 0L)
            val manualBootCount = sp.getInt(KEY_MANUAL_BOOT_COUNT, -1)
            var manualStrict = sp.getBoolean(KEY_IS_STRICT, false)
            var expiredManualLock = false

            if (isManualActive && manualEndTime > 0L) {
                val sameBoot = currentBoot >= 0 && manualBootCount == currentBoot && manualElapsedDeadline > 0L
                if (sameBoot) {
                    if (nowElapsed >= manualElapsedDeadline) {
                        expiredManualLock = true
                    } else {
                        // Anchor remaining wall-clock time monotonically against clock skew edits.
                        manualEndTime = nowMillis + (manualElapsedDeadline - nowElapsed)
                    }
                } else {
                    if (nowMillis >= manualEndTime) {
                        expiredManualLock = true
                    } else if (currentBoot >= 0) {
                        val reanchoredDeadline = nowElapsed + (manualEndTime - nowMillis).coerceAtLeast(0L)
                        commitMirrored(context) { editor, _ ->
                            editor
                                .putLong(KEY_MANUAL_ELAPSED_DEADLINE, reanchoredDeadline)
                                .putInt(KEY_MANUAL_BOOT_COUNT, currentBoot)
                        }
                    }
                }

                if (expiredManualLock) {
                    isManualActive = false
                    manualEndTime = 0L
                    manualStrict = false
                    commitMirrored(context) { editor, _ ->
                        editor
                            .putBoolean(KEY_IS_ACTIVE, false)
                            .putLong(KEY_END_TIME_MILLIS, 0L)
                            .putLong(KEY_MANUAL_ELAPSED_DEADLINE, 0L)
                            .putInt(KEY_MANUAL_BOOT_COUNT, -1)
                            .putBoolean(KEY_IS_STRICT, false)
                            .remove(KEY_SESSION_ALLOWED_PACKAGES)
                            .putBoolean(KEY_HAS_SESSION_SNAPSHOT, false)
                            .putLong(KEY_COOLDOWN_UNTIL_MILLIS, 0L)
                            .putLong(KEY_COOLDOWN_ELAPSED_UNTIL, 0L)
                            .putInt(KEY_COOLDOWN_BOOT_COUNT, -1)
                    }
                }
            }

            val globalAllowed = readStringSet(sp, KEY_ALLOWED_PACKAGES)
            val hasSnapshot = sp.getBoolean(KEY_HAS_SESSION_SNAPSHOT, false)
            val sessionSnapshotAllowed = if (isManualActive && hasSnapshot) {
                readStringSet(sp, KEY_SESSION_ALLOWED_PACKAGES)
            } else {
                globalAllowed
            }

            val parachuteCount = sp.getInt(KEY_PARACHUTE_COUNT, DEFAULT_PARACHUTE_COUNT).coerceAtLeast(0)
            var cooldownUntilMillis = sp.getLong(KEY_COOLDOWN_UNTIL_MILLIS, 0L)
            val cooldownElapsedUntil = sp.getLong(KEY_COOLDOWN_ELAPSED_UNTIL, 0L)
            val cooldownBoot = sp.getInt(KEY_COOLDOWN_BOOT_COUNT, -1)
            if (cooldownUntilMillis > 0L && currentBoot >= 0 && cooldownBoot == currentBoot && cooldownElapsedUntil > 0L) {
                cooldownUntilMillis = if (nowElapsed >= cooldownElapsedUntil) {
                    0L
                } else {
                    nowMillis + (cooldownElapsedUntil - nowElapsed)
                }
            }

            val schedulesJson = sp.getString(KEY_SCHEDULES_JSON, "[]") ?: "[]"
            val sessionLabel = sp.getString(KEY_SESSION_LABEL, "")?.trim().orEmpty()

            var bypassedKeys = readStringSet(sp, KEY_BYPASSED_SCHEDULE_KEYS)
            val bypassedUntil = sp.getLong(KEY_BYPASSED_UNTIL_MILLIS, 0L)
            val bypassedElapsedUntil = sp.getLong(KEY_BYPASSED_ELAPSED_UNTIL, 0L)
            val bypassedBoot = sp.getInt(KEY_BYPASSED_BOOT_COUNT, -1)
            val bypassExpired = if (currentBoot >= 0 && bypassedBoot == currentBoot && bypassedElapsedUntil > 0L) {
                nowElapsed >= bypassedElapsedUntil
            } else {
                nowMillis >= bypassedUntil
            }
            if (bypassedKeys.isNotEmpty() && bypassExpired) {
                bypassedKeys = emptySet()
                commitMirrored(context) { editor, _ ->
                    editor
                        .remove(KEY_BYPASSED_SCHEDULE_KEYS)
                        .putLong(KEY_BYPASSED_UNTIL_MILLIS, 0L)
                        .putLong(KEY_BYPASSED_ELAPSED_UNTIL, 0L)
                        .putInt(KEY_BYPASSED_BOOT_COUNT, -1)
                }
            }

            val scheduleEval = evaluateSchedules(schedulesJson, nowMillis, bypassedKeys)
            val isScheduleActive = scheduleEval.matches.isNotEmpty()
            val isEnforcementActive = isManualActive || isScheduleActive
            val shouldServiceStayAlive = isManualActive || scheduleEval.hasPendingOrActiveSchedules

            val effectiveAllowed = HashSet<String>(sessionSnapshotAllowed)
            if (!isManualActive && isScheduleActive) {
                val customScheduleAllowed = scheduleEval.matches.mapNotNull { it.allowedPackages }
                if (customScheduleAllowed.isNotEmpty()) {
                    effectiveAllowed.clear()
                    customScheduleAllowed.forEach { effectiveAllowed.addAll(it) }
                }
            }

            val effectiveIsStrict = manualStrict || scheduleEval.matches.any { it.isStrict }

            val scheduleMaxEnd = scheduleEval.matches.maxOfOrNull { it.windowEndMillis } ?: 0L
            val effectiveEndTime = when {
                isManualActive && manualEndTime > 0L && isScheduleActive ->
                    maxOf(manualEndTime, scheduleMaxEnd)
                isManualActive -> manualEndTime
                isScheduleActive -> scheduleMaxEnd
                else -> 0L
            }

            val activeSourceLabel = when {
                isManualActive && sessionLabel.isNotEmpty() -> sessionLabel
                isManualActive -> "FOCUS SESSION"
                isScheduleActive -> scheduleEval.matches.first().label
                else -> "STANDBY"
            }

            return EffectiveState(
                isManualActive = isManualActive,
                isScheduleActive = isScheduleActive,
                isEnforcementActive = isEnforcementActive,
                shouldServiceStayAlive = shouldServiceStayAlive,
                effectiveIsStrict = effectiveIsStrict,
                effectiveEndTimeMillis = effectiveEndTime,
                effectiveAllowedPackages = effectiveAllowed,
                activeSourceLabel = activeSourceLabel,
                activeScheduleKeys = scheduleEval.matches.map { it.windowKey }.toSet(),
                parachuteCount = parachuteCount,
                cooldownUntilMillis = cooldownUntilMillis,
                schedulesJson = schedulesJson,
                expiredManualLock = expiredManualLock
            )
        }
    }

    /**
     * Attempts an Emergency Parachute Unlock or starts/updates the monotonic 60-second cooldown.
     */
    fun attemptParachuteUnlock(
        context: Context,
        nowMillis: Long = System.currentTimeMillis()
    ): ParachuteResult {
        val result: ParachuteResult
        synchronized(lock) {
            val state = evaluateState(context, nowMillis)
            val nowElapsed = SystemClock.elapsedRealtime()
            val bootCount = getBootCount(context)

            if (!state.isEnforcementActive) {
                result = ParachuteResult(
                    unlocked = true,
                    parachuteCount = state.parachuteCount,
                    cooldownUntilMillis = 0L,
                    remainingCooldownMillis = 0L
                )
            } else if (state.parachuteCount > 0) {
                val nextCount = state.parachuteCount - 1
                applyUnlockAndBypass(context, state, nextCount, nowMillis, nowElapsed, bootCount)
                result = ParachuteResult(
                    unlocked = true,
                    parachuteCount = nextCount,
                    cooldownUntilMillis = 0L,
                    remainingCooldownMillis = 0L
                )
            } else {
                val cooldownUntil = state.cooldownUntilMillis
                if (cooldownUntil <= 0L) {
                    val targetUntil = nowMillis + COOLDOWN_DURATION_MS
                    val targetElapsedUntil = nowElapsed + COOLDOWN_DURATION_MS
                    commitMirrored(context) { editor, _ ->
                        editor
                            .putLong(KEY_COOLDOWN_UNTIL_MILLIS, targetUntil)
                            .putLong(KEY_COOLDOWN_ELAPSED_UNTIL, targetElapsedUntil)
                            .putInt(KEY_COOLDOWN_BOOT_COUNT, bootCount)
                    }
                    result = ParachuteResult(
                        unlocked = false,
                        parachuteCount = 0,
                        cooldownUntilMillis = targetUntil,
                        remainingCooldownMillis = COOLDOWN_DURATION_MS
                    )
                } else if (nowMillis < cooldownUntil) {
                    result = ParachuteResult(
                        unlocked = false,
                        parachuteCount = 0,
                        cooldownUntilMillis = cooldownUntil,
                        remainingCooldownMillis = cooldownUntil - nowMillis
                    )
                } else {
                    applyUnlockAndBypass(context, state, 0, nowMillis, nowElapsed, bootCount)
                    result = ParachuteResult(
                        unlocked = true,
                        parachuteCount = 0,
                        cooldownUntilMillis = 0L,
                        remainingCooldownMillis = 0L
                    )
                }
            }
        }
        broadcastStateChanged(context)
        return result
    }

    private fun applyUnlockAndBypass(
        context: Context,
        state: EffectiveState,
        nextParachuteCount: Int,
        nowMillis: Long,
        nowElapsed: Long,
        bootCount: Int
    ) {
        val bypassDurationMs = if (state.activeScheduleKeys.isNotEmpty()) {
            maxOf(state.effectiveEndTimeMillis - nowMillis, 60_000L)
        } else {
            0L
        }
        val bypassUntil = nowMillis + bypassDurationMs
        val bypassElapsedUntil = nowElapsed + bypassDurationMs

        commitMirrored(context) { editor, sp ->
            editor
                .putBoolean(KEY_IS_ACTIVE, false)
                .putLong(KEY_END_TIME_MILLIS, 0L)
                .putLong(KEY_MANUAL_ELAPSED_DEADLINE, 0L)
                .putInt(KEY_MANUAL_BOOT_COUNT, -1)
                .putBoolean(KEY_IS_STRICT, false)
                .remove(KEY_SESSION_ALLOWED_PACKAGES)
                .putBoolean(KEY_HAS_SESSION_SNAPSHOT, false)
                .putInt(KEY_PARACHUTE_COUNT, nextParachuteCount)
                .putLong(KEY_COOLDOWN_UNTIL_MILLIS, 0L)
                .putLong(KEY_COOLDOWN_ELAPSED_UNTIL, 0L)
                .putInt(KEY_COOLDOWN_BOOT_COUNT, -1)

            if (state.activeScheduleKeys.isNotEmpty()) {
                val mergedBypass = readStringSet(sp, KEY_BYPASSED_SCHEDULE_KEYS).toMutableSet()
                mergedBypass.addAll(state.activeScheduleKeys)
                editor.putStringSet(KEY_BYPASSED_SCHEDULE_KEYS, mergedBypass)
                editor.putLong(KEY_BYPASSED_UNTIL_MILLIS, bypassUntil)
                editor.putLong(KEY_BYPASSED_ELAPSED_UNTIL, bypassElapsedUntil)
                editor.putInt(KEY_BYPASSED_BOOT_COUNT, bootCount)
            }
        }
    }

    fun toStatusJSObject(context: Context, nowMillis: Long = System.currentTimeMillis()): JSObject {
        val state = evaluateState(context, nowMillis)
        val remainingMillis = if (state.isEnforcementActive && state.effectiveEndTimeMillis > nowMillis) {
            state.effectiveEndTimeMillis - nowMillis
        } else {
            0L
        }
        val remainingCooldown = if (state.cooldownUntilMillis > nowMillis) {
            state.cooldownUntilMillis - nowMillis
        } else {
            0L
        }
        return JSObject().apply {
            put("isActive", state.isManualActive)
            put("isScheduleActive", state.isScheduleActive)
            put("isEnforcementActive", state.isEnforcementActive)
            put("isStrict", state.effectiveIsStrict)
            put("endTimeMillis", state.effectiveEndTimeMillis)
            put("remainingMillis", remainingMillis)
            put("activeSourceLabel", state.activeSourceLabel)
            put("allowedPackages", JSArray(state.effectiveAllowedPackages.toList()))
            put("parachuteCount", state.parachuteCount)
            put("cooldownUntilMillis", state.cooldownUntilMillis)
            put("remainingCooldownMillis", remainingCooldown)
            put("schedulesJson", state.schedulesJson)
        }
    }

    private data class ScheduleEvalResult(
        val matches: List<ScheduleMatch>,
        val hasPendingOrActiveSchedules: Boolean
    )

    private fun evaluateSchedules(
        schedulesJson: String,
        nowMillis: Long,
        bypassedKeys: Set<String>
    ): ScheduleEvalResult {
        if (schedulesJson.isBlank()) return ScheduleEvalResult(emptyList(), false)
        val array = try {
            JSONArray(schedulesJson)
        } catch (_: Exception) {
            return ScheduleEvalResult(emptyList(), false)
        }

        val matches = mutableListOf<ScheduleMatch>()
        var hasPendingOrActive = false

        val cal = Calendar.getInstance().apply { timeInMillis = nowMillis }
        val todayDayOfWeek = cal.get(Calendar.DAY_OF_WEEK)
        val yesterdayCal = (cal.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, -1) }
        val yesterdayDayOfWeek = yesterdayCal.get(Calendar.DAY_OF_WEEK)
        val nowMinute = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
        val todayKey = dateKey(cal)
        val yesterdayKey = dateKey(yesterdayCal)

        for (i in 0 until array.length()) {
            val obj = array.optJSONObject(i) ?: continue
            if (!obj.optBoolean("enabled", true)) continue

            val id = obj.optString("id", "sched-$i").ifBlank { "sched-$i" }
            val label = obj.optString("name")
                .ifBlank { obj.optString("title") }
                .ifBlank { obj.optString("label") }
                .ifBlank { "KEEP ME OUT" }
            val isStrict = obj.optBoolean("isStrict", obj.optBoolean("strict", false))
            val scheduleAllowed = parseAllowedPackages(obj)

            val startMillis = obj.optLong("startMillis", 0L)
            val endMillis = obj.optLong("endMillis", 0L)
            if (startMillis > 0L && endMillis > startMillis) {
                if (nowMillis < endMillis) {
                    hasPendingOrActive = true
                }
                if (nowMillis in startMillis until endMillis) {
                    val windowKey = "$id:$startMillis:$endMillis"
                    if (windowKey !in bypassedKeys) {
                        matches.add(ScheduleMatch(windowKey, label, endMillis, isStrict, scheduleAllowed))
                    }
                }
                continue
            }

            val startMin = parseMinuteOfDay(obj, "startMinute", "startTime") ?: continue
            val endMin = parseMinuteOfDay(obj, "endMinute", "endTime") ?: continue
            val days = parseCalendarDays(obj.optJSONArray("days"))
            hasPendingOrActive = true

            when {
                startMin < endMin -> {
                    if (todayDayOfWeek in days && nowMinute in startMin until endMin) {
                        val windowEnd = computeDayMinuteMillis(cal, endMin, 0)
                        val windowKey = "$id:$todayKey:$startMin-$endMin"
                        if (windowKey !in bypassedKeys) {
                            matches.add(ScheduleMatch(windowKey, label, windowEnd, isStrict, scheduleAllowed))
                        }
                    }
                }
                startMin > endMin -> {
                    if (todayDayOfWeek in days && nowMinute >= startMin) {
                        val windowEnd = computeDayMinuteMillis(cal, endMin, 1)
                        val windowKey = "$id:$todayKey:$startMin-$endMin"
                        if (windowKey !in bypassedKeys) {
                            matches.add(ScheduleMatch(windowKey, label, windowEnd, isStrict, scheduleAllowed))
                        }
                    } else if (yesterdayDayOfWeek in days && nowMinute < endMin) {
                        val windowEnd = computeDayMinuteMillis(cal, endMin, 0)
                        val windowKey = "$id:$yesterdayKey:$startMin-$endMin"
                        if (windowKey !in bypassedKeys) {
                            matches.add(ScheduleMatch(windowKey, label, windowEnd, isStrict, scheduleAllowed))
                        }
                    }
                }
                else -> {
                    if (todayDayOfWeek in days) {
                        val windowEnd = computeDayMinuteMillis(cal, endMin, 1)
                        val windowKey = "$id:$todayKey:$startMin-$endMin"
                        if (windowKey !in bypassedKeys) {
                            matches.add(ScheduleMatch(windowKey, label, windowEnd, isStrict, scheduleAllowed))
                        }
                    }
                }
            }
        }

        return ScheduleEvalResult(matches, hasPendingOrActive)
    }

    private fun parseAllowedPackages(obj: JSONObject): Set<String>? {
        if (!obj.has("allowedPackages") || obj.isNull("allowedPackages")) return null
        val arr = obj.optJSONArray("allowedPackages") ?: return null
        val result = HashSet<String>()
        for (i in 0 until arr.length()) {
            val pkg = arr.optString(i).trim()
            if (pkg.isNotEmpty()) result.add(pkg)
        }
        return result
    }

    private fun parseMinuteOfDay(obj: JSONObject, intKey: String, strKey: String): Int? {
        if (obj.has(intKey) && !obj.isNull(intKey)) {
            val mins = obj.optInt(intKey, -1)
            if (mins in 0..1439) return mins
        }
        val raw = obj.optString(strKey, "").trim()
        if (raw.isEmpty()) return null
        val parts = raw.split(":")
        if (parts.size < 2) return null
        val h = parts[0].toIntOrNull() ?: return null
        val m = parts[1].toIntOrNull() ?: return null
        if (h !in 0..23 || m !in 0..59) return null
        return h * 60 + m
    }

    private fun parseCalendarDays(daysArray: JSONArray?): Set<Int> {
        if (daysArray == null || daysArray.length() == 0) {
            return setOf(
                Calendar.MONDAY,
                Calendar.TUESDAY,
                Calendar.WEDNESDAY,
                Calendar.THURSDAY,
                Calendar.FRIDAY,
                Calendar.SATURDAY,
                Calendar.SUNDAY
            )
        }
        val result = HashSet<Int>()
        for (i in 0 until daysArray.length()) {
            val raw = daysArray.opt(i) ?: continue
            val mapped = when (raw) {
                is Number -> when (raw.toInt()) {
                    0, 7 -> Calendar.SUNDAY
                    1 -> Calendar.MONDAY
                    2 -> Calendar.TUESDAY
                    3 -> Calendar.WEDNESDAY
                    4 -> Calendar.THURSDAY
                    5 -> Calendar.FRIDAY
                    6 -> Calendar.SATURDAY
                    else -> null
                }
                else -> when (raw.toString().trim().uppercase(Locale.US)) {
                    "0", "7", "SUN", "SUNDAY", "SU" -> Calendar.SUNDAY
                    "1", "MON", "MONDAY", "MO" -> Calendar.MONDAY
                    "2", "TUE", "TUESDAY", "TU" -> Calendar.TUESDAY
                    "3", "WED", "WEDNESDAY", "WE" -> Calendar.WEDNESDAY
                    "4", "THU", "THURSDAY", "TH" -> Calendar.THURSDAY
                    "5", "FRI", "FRIDAY", "FR" -> Calendar.FRIDAY
                    "6", "SAT", "SATURDAY", "SA" -> Calendar.SATURDAY
                    else -> null
                }
            }
            if (mapped != null) result.add(mapped)
        }
        return result
    }

    private fun computeDayMinuteMillis(baseCal: Calendar, minuteOfDay: Int, dayOffset: Int): Long {
        return (baseCal.clone() as Calendar).apply {
            add(Calendar.DAY_OF_YEAR, dayOffset)
            set(Calendar.HOUR_OF_DAY, minuteOfDay / 60)
            set(Calendar.MINUTE, minuteOfDay % 60)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
    }

    private fun dateKey(cal: Calendar): String =
        String.format(
            Locale.US,
            "%04d-%02d-%02d",
            cal.get(Calendar.YEAR),
            cal.get(Calendar.MONTH) + 1,
            cal.get(Calendar.DAY_OF_MONTH)
        )
}
