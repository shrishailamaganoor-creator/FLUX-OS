package com.fluxos.blockit

import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.widget.Button
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import java.util.Locale

/**
 * Native Obsidian dark-retro lock overlay displayed over blocked applications during an active
 * Blockit session or Keep Me Out schedule.
 */
class LockScreenActivity : AppCompatActivity() {

    private lateinit var tvLockBadge: TextView
    private lateinit var tvSourceLabel: TextView
    private lateinit var tvCountdown: TextView
    private lateinit var tvCountdownSub: TextView
    private lateinit var tvBlockedAppName: TextView
    private lateinit var tvBlockedAppPackage: TextView
    private lateinit var btnReturnToBlockit: Button
    private lateinit var btnEmergencyParachute: Button
    private lateinit var tvParachuteStatus: TextView

    private val tickerHandler = Handler(Looper.getMainLooper())
    private var blockedPackage: String = ""
    private var blockedAppName: String = ""

    private val tickerRunnable = object : Runnable {
        override fun run() {
            if (refreshUiState()) {
                tickerHandler.postDelayed(this, TICK_INTERVAL_MS)
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        setContentView(R.layout.activity_lock_screen)

        val rootContainer = findViewById<View>(R.id.lockRootContainer)
        val baseLeft = rootContainer.paddingLeft
        val baseTop = rootContainer.paddingTop
        val baseRight = rootContainer.paddingRight
        val baseBottom = rootContainer.paddingBottom
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            view.setPadding(
                baseLeft + bars.left,
                baseTop + bars.top,
                baseRight + bars.right,
                baseBottom + bars.bottom
            )
            insets
        }

        tvLockBadge = findViewById(R.id.tvLockBadge)
        tvSourceLabel = findViewById(R.id.tvSourceLabel)
        tvCountdown = findViewById(R.id.tvCountdown)
        tvCountdownSub = findViewById(R.id.tvCountdownSub)
        tvBlockedAppName = findViewById(R.id.tvBlockedAppName)
        tvBlockedAppPackage = findViewById(R.id.tvBlockedAppPackage)
        btnReturnToBlockit = findViewById(R.id.btnReturnToBlockit)
        btnEmergencyParachute = findViewById(R.id.btnEmergencyParachute)
        tvParachuteStatus = findViewById(R.id.tvParachuteStatus)

        extractBlockedTarget(intent)

        btnReturnToBlockit.setOnClickListener {
            val mainIntent = Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP
            }
            startActivity(mainIntent)
            finish()
        }

        btnEmergencyParachute.setOnClickListener {
            val result = BlockitStateStore.attemptParachuteUnlock(this, System.currentTimeMillis())
            if (result.unlocked) {
                BlockitBlockerService.startOrSync(this)
                finish()
            } else {
                refreshUiState()
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                navigateHome()
            }
        })
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        extractBlockedTarget(intent)
        refreshUiState()
    }

    override fun onResume() {
        super.onResume()
        isForegroundVisible = true
        tickerHandler.removeCallbacks(tickerRunnable)
        if (refreshUiState()) {
            tickerHandler.postDelayed(tickerRunnable, TICK_INTERVAL_MS)
        }
    }

    override fun onPause() {
        isForegroundVisible = false
        tickerHandler.removeCallbacks(tickerRunnable)
        super.onPause()
    }

    override fun onDestroy() {
        isForegroundVisible = false
        tickerHandler.removeCallbacks(tickerRunnable)
        super.onDestroy()
    }

    private fun extractBlockedTarget(sourceIntent: Intent?) {
        val pkg = sourceIntent?.getStringExtra(BlockitBlockerService.EXTRA_BLOCKED_PACKAGE).orEmpty()
        val label = sourceIntent?.getStringExtra(BlockitBlockerService.EXTRA_BLOCKED_APP_NAME).orEmpty()
        if (pkg.isNotEmpty()) {
            blockedPackage = pkg
            blockedAppName = label.ifBlank { BlockitBlockerService.resolveAppName(this, pkg) }
        } else if (blockedPackage.isEmpty()) {
            blockedPackage = "restricted.application"
            blockedAppName = "Blocked App"
        }
        tvBlockedAppName.text = blockedAppName
        tvBlockedAppPackage.text = blockedPackage
    }

    private fun refreshUiState(): Boolean {
        val now = System.currentTimeMillis()
        val state = BlockitStateStore.evaluateState(this, now)
        if (state.expiredManualLock) {
            BlockitStateStore.broadcastStateChanged(this)
        }
        if (!state.isEnforcementActive) {
            BlockitBlockerService.startOrSync(this)
            finish()
            return false
        }

        tvSourceLabel.text = state.activeSourceLabel.uppercase(Locale.US)
        if (state.effectiveIsStrict) {
            tvLockBadge.text = "STRICT LOCK"
            tvLockBadge.setTextColor(ContextCompat.getColor(this, R.color.blockit_danger_soft))
        } else {
            tvLockBadge.text = "ACTIVE LOCK"
            tvLockBadge.setTextColor(ContextCompat.getColor(this, R.color.blockit_ok))
        }

        if (state.effectiveEndTimeMillis > 0L) {
            val remainingSec = ((state.effectiveEndTimeMillis - now).coerceAtLeast(0L) + 999L) / 1000L
            tvCountdown.text = formatDuration(remainingSec)
            tvCountdownSub.text = "TIME REMAINING"
        } else {
            tvCountdown.text = "LOCKED"
            tvCountdownSub.text = "INDEFINITE CONTAINMENT"
        }

        val parachutes = state.parachuteCount
        val cooldownUntil = state.cooldownUntilMillis
        when {
            parachutes > 0 -> {
                btnEmergencyParachute.isEnabled = true
                btnEmergencyParachute.alpha = 1.0f
                btnEmergencyParachute.text = getString(R.string.blockit_parachute_unlock)
                tvParachuteStatus.text = "PARACHUTES REMAINING: $parachutes"
                tvParachuteStatus.setTextColor(ContextCompat.getColor(this, R.color.blockit_ink_muted))
            }
            cooldownUntil <= 0L -> {
                btnEmergencyParachute.isEnabled = true
                btnEmergencyParachute.alpha = 1.0f
                btnEmergencyParachute.text = getString(R.string.blockit_parachute_unlock)
                tvParachuteStatus.text = "0 PARACHUTES LEFT // STARTS 60S COOLDOWN"
                tvParachuteStatus.setTextColor(ContextCompat.getColor(this, R.color.blockit_warn))
            }
            now < cooldownUntil -> {
                val remCooldownSec = ((cooldownUntil - now).coerceAtLeast(0L) + 999L) / 1000L
                btnEmergencyParachute.isEnabled = false
                btnEmergencyParachute.alpha = 0.65f
                btnEmergencyParachute.text = "COOLDOWN // ${remCooldownSec}S"
                tvParachuteStatus.text = "EMERGENCY COOLDOWN IN PROGRESS (${remCooldownSec}S)"
                tvParachuteStatus.setTextColor(ContextCompat.getColor(this, R.color.blockit_warn))
            }
            else -> {
                btnEmergencyParachute.isEnabled = true
                btnEmergencyParachute.alpha = 1.0f
                btnEmergencyParachute.text = "CONFIRM COOLDOWN UNLOCK"
                tvParachuteStatus.text = "60S COOLDOWN COMPLETE // TAP TO UNLOCK"
                tvParachuteStatus.setTextColor(ContextCompat.getColor(this, R.color.blockit_ok))
            }
        }

        return true
    }

    private fun navigateHome() {
        val homeIntent = Intent(Intent.ACTION_MAIN).apply {
            addCategory(Intent.CATEGORY_HOME)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK
        }
        startActivity(homeIntent)
        finish()
    }

    private fun formatDuration(totalSeconds: Long): String {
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
        private const val TICK_INTERVAL_MS = 1000L

        @Volatile
        var isForegroundVisible: Boolean = false
            private set
    }
}
