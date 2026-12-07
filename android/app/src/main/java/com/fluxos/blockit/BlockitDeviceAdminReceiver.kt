package com.fluxos.blockit

import android.app.admin.DeviceAdminReceiver
import android.content.Context
import android.content.Intent

class BlockitDeviceAdminReceiver : DeviceAdminReceiver() {

    override fun onEnabled(context: Context, intent: Intent) {
        super.onEnabled(context, intent)
        BlockitStateStore.broadcastStateChanged(context)
    }

    override fun onDisableRequested(context: Context, intent: Intent): CharSequence {
        val state = BlockitStateStore.evaluateState(context, System.currentTimeMillis())
        return if (state.isEnforcementActive) {
            "BLOCKIT ACTIVE SESSION WARNING: Disabling Device Admin removes uninstall protection while a focus lock is active."
        } else {
            "Disabling Blockit Device Admin will allow Blockit to be uninstalled or force-disabled without protection."
        }
    }

    override fun onDisabled(context: Context, intent: Intent) {
        super.onDisabled(context, intent)
        BlockitStateStore.broadcastStateChanged(context)
    }
}
