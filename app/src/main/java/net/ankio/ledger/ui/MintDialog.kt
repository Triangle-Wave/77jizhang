package net.ankio.ledger.ui

import android.content.Context
import net.ankio.ledger.ui.theme.AppAppearance
import net.ankio.ledger.ui.theme.NativePanel
import net.ankio.ledger.ui.theme.NativePanelId

/** Feature actions stay here; each theme provides the sheet's view. */
internal class MintDialog private constructor(private val panel: NativePanel) : NativePanel by panel {
    constructor(context: Context, surface: NativePanelId, title: String, subtitle: String = "") :
        this(AppAppearance.current(context).panel(context, surface, title, subtitle))

    companion object {
        fun confirmRecognition(context: Context, title: String, message: String, positive: String, onConfirm: () -> Unit) {
            val sheet = MintDialog(context, NativePanelId.DISABLE_RECOGNITION, title)
            sheet.content.addView(sheet.text(message, 14, sheet.muted))
            sheet.action(positive, true) { sheet.dialog.dismiss(); onConfirm() }
            sheet.action("取消") { sheet.dialog.dismiss() }
            sheet.show()
        }
    }
}
