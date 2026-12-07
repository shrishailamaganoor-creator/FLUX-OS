package com.fluxos.blockit

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo

class BlockitAccessibilityService : AccessibilityService() {

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null) return

        val state = BlockitStateStore.evaluateState(this, System.currentTimeMillis())
        if (!state.isEnforcementActive) {
            return
        }

        val candidates = LinkedHashSet<String>()

        event.packageName?.toString()
            ?.takeIf { it.isNotBlank() }
            ?.let { candidates.add(it) }

        readPackageNameSafely(rootInActiveWindow)?.let { candidates.add(it) }

        val activeWindows = try {
            windows.orEmpty()
        } catch (_: Exception) {
            emptyList()
        }
        for (window in activeWindows) {
            if (window.type == AccessibilityWindowInfo.TYPE_APPLICATION) {
                readPackageNameSafely(window.root)?.let { candidates.add(it) }
            }
        }

        for (pkg in candidates) {
            if (LockForegroundService.shouldBlockPackage(this, pkg, state)) {
                LockForegroundService.launchLockScreen(this, pkg)
                return
            }
        }
    }

    override fun onInterrupt() {
        // No-op; service remains bound across transient interrupts.
    }

    private fun readPackageNameSafely(node: AccessibilityNodeInfo?): String? {
        if (node == null) return null
        return try {
            node.packageName?.toString()?.takeIf { it.isNotBlank() }
        } finally {
            @Suppress("DEPRECATION")
            node.recycle()
        }
    }
}
