package com.fluxos.blockit

import android.app.ForegroundServiceStartNotAllowedException
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * Restores the Blockit foreground blocker service after device boot or package replacement
 * whenever an active lock session or enabled Keep Me Out schedule is stored.
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (
            action != Intent.ACTION_LOCKED_BOOT_COMPLETED &&
            action != Intent.ACTION_BOOT_COMPLETED &&
            action != Intent.ACTION_MY_PACKAGE_REPLACED
        ) {
            return
        }

        val state = BlockitStateStore.evaluateState(context, System.currentTimeMillis())
        if (!state.shouldServiceStayAlive) {
            return
        }

        try {
            LockForegroundService.startOrSync(context)
        } catch (e: Exception) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && e is ForegroundServiceStartNotAllowedException) {
                // Accessibility service or next foreground open will resume enforcement if FGS boot start is blocked.
            }
        }
    }
}
