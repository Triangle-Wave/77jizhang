package net.ankio.ledger.ui.widget

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

class QuickRecordTileService : TileService() {

    override fun onStartListening() {
        super.onStartListening()
        qsTile?.apply {
            state = Tile.STATE_INACTIVE
            label = "记一笔"
            subtitle = "77记账"
            updateTile()
        }
    }

    override fun onClick() {
        super.onClick()
        val launchIntent = buildLaunchIntent(this)
        if (Build.VERSION.SDK_INT >= 34) {
            val pendingIntent = PendingIntent.getActivity(
                this,
                REQUEST_CODE_QS_QUICK_MANUAL,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            startActivityAndCollapse(pendingIntent)
        } else {
            @Suppress("DEPRECATION")
            @android.annotation.SuppressLint("StartActivityAndCollapseDeprecated")
            startActivityAndCollapse(launchIntent)
        }
    }

    companion object {
        const val REQUEST_CODE_QS_QUICK_MANUAL = 3201

        fun buildLaunchIntent(context: Context): Intent =
            BudgetAppWidgetProvider.buildOpenScreenIntent(
                context,
                BudgetAppWidgetProvider.SCREEN_QUICK_MANUAL,
            )
    }
}
