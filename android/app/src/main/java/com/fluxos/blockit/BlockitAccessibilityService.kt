package com.fluxos.blockit

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent

/**
 * Anti-bypass AccessibilityService guard active while isStrict == true.
 * Intercepts Android Settings, permission/package controllers, and blocked apps to immediately
 * bring LockScreenActivity back to the front.
 */
class BlockitAccessibilityService : AccessibilityService() {

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null) return
        val eventType = event.eventType
        if (
            eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED &&
            eventType != AccessibilityEvent.TYPE_WINDOWS_CHANGED
        ) {
            return
        }

        val state = BlockitStateStore.evaluateState(this, System.currentTimeMillis())
        if (!state.isEnforcementActive || !state.effectiveIsStrict) {
            return
        }

        val pkg = event.packageName?.toString()
            ?.takeIf { it.isNotBlank() }
            ?: rootInActiveWindow?.packageName?.toString()
            ?: return

        if (pkg == packageName || pkg == "com.android.systemui") {
            return
        }

        if (pkg in ANTI_TAMPER_PACKAGES || BlockitBlockerService.shouldBlockPackage(this, pkg, state)) {
            BlockitBlockerService.launchLockScreen(this, pkg)
        }
    }

    override fun onInterrupt() {
        // No transient state to clean up when system interrupts feedback.
    }

    companion object {
        private val ANTI_TAMPER_PACKAGES = setOf(
            "com.android.settings",
            "com.android.permissioncontroller",
            "com.google.android.permissioncontroller",
            "com.android.packageinstaller",
            "com.google.android.packageinstaller",
            "com.miui.securitycenter",
            "com.samsung.android.lool",
            "com.coloros.safecenter",
            "com.oplus.safecenter"
        )
    }
}
