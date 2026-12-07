package net.ankio.ledger.ui.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.widget.RemoteViews
import android.widget.Toast
import net.ankio.ledger.R
import net.ankio.ledger.core.Direction
import net.ankio.ledger.data.LedgerBook
import net.ankio.ledger.data.LedgerStore
import net.ankio.ledger.data.QuickSmartEntryStore
import net.ankio.ledger.ledger
import org.json.JSONObject
import java.util.Locale

data class QuickTapSlot(
    val templateId: Long,
    val rawTitle: String,
    val shortTitle: String,
    val merchant: String,
    val amountCents: Long,
    val direction: Direction,
    val category: String,
    val subCategory: String,
    val note: String,
    val reimbursePending: Boolean,
    val iconId: String,
    val priceText: String,
    val isConfiguredTemplate: Boolean,
)

data class QuickTapWidgetState(
    val bookName: String,
    val slots: List<QuickTapSlot>,
    val isPrivacyMasked: Boolean = false,
)

internal data class QuickTapExecutionResult(
    val accepted: Boolean,
    val message: String,
    val recordId: Long = 0L,
)

class QuickTapAppWidgetProvider : AppWidgetProvider() {

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == WidgetSharedSupport.ACTION_EXECUTE_QUICK_TAP) {
            val token = intent.getStringExtra(WidgetSharedSupport.EXTRA_WIDGET_TOKEN)
            val templateId = intent.getLongExtra(WidgetSharedSupport.EXTRA_TEMPLATE_ID, 0L)
            if (WidgetSharedSupport.verifyAuthToken(context, token) && templateId > 0L) {
                val result = executeTemplateTap(context, templateId)
                if (result.accepted && result.message.isNotEmpty()) {
                    val appContext = context.applicationContext ?: context
                    Handler(Looper.getMainLooper()).post {
                        Toast.makeText(appContext, result.message, Toast.LENGTH_SHORT).show()
                    }
                }
            }
            return
        }
        super.onReceive(context, intent)
    }

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        if (appWidgetIds.isEmpty()) return
        val state = readWidgetState(context)
        for (id in appWidgetIds) {
            val options = runCatching { appWidgetManager.getAppWidgetOptions(id) }.getOrNull()
            appWidgetManager.updateAppWidget(id, buildRemoteViews(context, state, options))
        }
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: Bundle?,
    ) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions)
        val state = readWidgetState(context)
        appWidgetManager.updateAppWidget(appWidgetId, buildRemoteViews(context, state, newOptions))
    }

    companion object {
        private const val REQUEST_CODE_SLOT_BASE = 3500
        private const val REQUEST_CODE_VOICE = 3510
        private val SLOT_VIEW_IDS = intArrayOf(
            R.id.quick_tap_slot_0,
            R.id.quick_tap_slot_1,
            R.id.quick_tap_slot_2,
        )

        private data class FallbackPreset(
            val title: String,
            val merchant: String,
            val amountCents: Long,
            val category: String,
            val subCategory: String,
            val iconId: String,
        )

        private val DEFAULT_FALLBACKS = listOf(
            FallbackPreset("地铁", "地铁", 400L, "交通", "公共交通", "metro"),
            FallbackPreset("美式", "咖啡", 990L, "餐饮", "咖啡茶饮", "coffee"),
            FallbackPreset("简餐", "食堂午餐", 1800L, "餐饮", "三餐", "dining"),
        )

        fun buildSlotsFromTemplates(
            templates: List<QuickTapSlot>,
        ): List<QuickTapSlot> {
            val out = ArrayList<QuickTapSlot>(3)
            templates.take(3).forEach { out += it }
            val existingTitles = out.mapTo(HashSet()) { it.shortTitle.lowercase(Locale.ROOT) }
            for (preset in DEFAULT_FALLBACKS) {
                if (out.size >= 3) break
                if (preset.title.lowercase(Locale.ROOT) in existingTitles) continue
                out += QuickTapSlot(
                    templateId = 0L,
                    rawTitle = preset.title,
                    shortTitle = preset.title,
                    merchant = preset.merchant,
                    amountCents = preset.amountCents,
                    direction = Direction.EXPENSE,
                    category = preset.category,
                    subCategory = preset.subCategory,
                    note = "",
                    reimbursePending = false,
                    iconId = preset.iconId,
                    priceText = "点此速记",
                    isConfiguredTemplate = false,
                )
            }
            while (out.size < 3) {
                val preset = DEFAULT_FALLBACKS[out.size]
                out += QuickTapSlot(
                    templateId = 0L,
                    rawTitle = preset.title,
                    shortTitle = preset.title,
                    merchant = preset.merchant,
                    amountCents = preset.amountCents,
                    direction = Direction.EXPENSE,
                    category = preset.category,
                    subCategory = preset.subCategory,
                    note = "",
                    reimbursePending = false,
                    iconId = preset.iconId,
                    priceText = "点此速记",
                    isConfiguredTemplate = false,
                )
            }
            return out
        }

        internal fun readFromStore(
            store: LedgerStore,
            isPrivacyMasked: Boolean = false,
        ): QuickTapWidgetState {
            val activeBookUid = store.activeBookUid()
            val activeBookName = activeBookUid?.let(store::getBook)?.name ?: LedgerBook.DEFAULT_NAME
            val customChoices = runCatching {
                val iconState = store.widgetContext().ledger.categoryIcons.state(store.databaseName)
                val choices = iconState.optJSONObject("choices")
                buildMap {
                    if (choices != null) {
                        val keys = choices.keys()
                        while (keys.hasNext()) {
                            val k = keys.next()
                            put(k, choices.optString(k, ""))
                        }
                    }
                }
            }.getOrDefault(emptyMap())

            val payload = QuickSmartEntryStore.listTemplates(store)
            val arr = payload.optJSONArray("templates")
            val configured = ArrayList<QuickTapSlot>(3)
            if (arr != null) {
                val count = minOf(arr.length(), 3)
                for (i in 0 until count) {
                    val obj: JSONObject = arr.optJSONObject(i) ?: continue
                    val id = obj.optLong("id", 0L)
                    if (id <= 0L) continue
                    val rawTitle = obj.optString("title", "")
                    val merchant = obj.optString("merchant", "")
                    val amountCents = obj.optLong("amountCents", 0L).coerceAtLeast(1L)
                    val direction = if (obj.optString("direction", "EXPENSE").uppercase(Locale.ROOT) == "INCOME") {
                        Direction.INCOME
                    } else {
                        Direction.EXPENSE
                    }
                    val category = obj.optString("category", "其他")
                    val subCategory = obj.optString("subCategory", "")
                    val note = obj.optString("note", "")
                    val reimbursePending = obj.optBoolean("reimbursePending", false)
                    val customKey = "${direction.name.lowercase(Locale.ROOT)}:$category"
                    val iconId = WidgetSharedSupport.resolveStickerAssetId(
                        category = category,
                        direction = direction,
                        title = rawTitle,
                        merchant = merchant,
                        subCategory = subCategory,
                        customIconId = customChoices[customKey],
                    )
                    val prefix = if (direction == Direction.INCOME) "+" else ""
                    configured += QuickTapSlot(
                        templateId = id,
                        rawTitle = rawTitle,
                        shortTitle = WidgetSharedSupport.shortenCapsuleTitle(rawTitle, merchant),
                        merchant = merchant,
                        amountCents = amountCents,
                        direction = direction,
                        category = category,
                        subCategory = subCategory,
                        note = note,
                        reimbursePending = reimbursePending,
                        iconId = iconId,
                        priceText = "$prefix${WidgetSharedSupport.formatCompactCapsulePrice(amountCents)}",
                        isConfiguredTemplate = true,
                    )
                }
            }

            return QuickTapWidgetState(
                bookName = activeBookName,
                slots = buildSlotsFromTemplates(configured),
                isPrivacyMasked = isPrivacyMasked,
            )
        }

        fun readWidgetState(context: Context): QuickTapWidgetState = runCatching {
            val app = context.ledger
            val masked = WidgetSharedSupport.isPrivacyMasked(context)
            synchronized(app.store) {
                readFromStore(app.store, isPrivacyMasked = masked)
            }
        }.getOrElse {
            QuickTapWidgetState(
                bookName = LedgerBook.DEFAULT_NAME,
                slots = buildSlotsFromTemplates(emptyList()),
                isPrivacyMasked = runCatching { WidgetSharedSupport.isPrivacyMasked(context) }.getOrDefault(false),
            )
        }

        internal fun executeTemplateTap(
            context: Context,
            templateId: Long,
            nowMs: Long = System.currentTimeMillis(),
        ): QuickTapExecutionResult {
            if (templateId <= 0L) return QuickTapExecutionResult(false, "")
            if (!QuickTapDebounceGuard.tryAcquireTap(context, templateId, nowMs)) {
                return QuickTapExecutionResult(false, "")
            }
            val app = context.applicationContext.ledger
            val (saved, displayTitle) = synchronized(app.store) {
                val db = app.store.writableDatabase
                QuickSmartEntryStore.ensureTables(db)
                val row = db.rawQuery(
                    """SELECT title, merchant, amount_cents, direction, category, note, reimburse_pending, COALESCE(sub_category,'')
                       FROM quick_entry_templates WHERE id = ?""",
                    arrayOf(templateId.toString()),
                ).use { cursor ->
                    if (!cursor.moveToFirst()) return QuickTapExecutionResult(false, "")
                    listOf(
                        cursor.getString(0),
                        cursor.getString(1),
                        cursor.getLong(2),
                        cursor.getString(3),
                        cursor.getString(4),
                        cursor.getString(5),
                        cursor.getInt(6) == 1,
                        cursor.getString(7),
                    )
                }
                val title = row[0] as String
                val merchant = row[1] as String
                val amountCents = (row[2] as Long).coerceAtLeast(1L)
                val direction = if ((row[3] as String).uppercase(Locale.ROOT) == "INCOME") {
                    Direction.INCOME
                } else {
                    Direction.EXPENSE
                }
                val category = row[4] as String
                val note = row[5] as String
                val reimbursePending = row[6] as Boolean
                val subCategory = row[7] as String

                val record = QuickSmartEntryStore.executeQuickEntry(
                    store = app.store,
                    merchant = merchant,
                    amountCents = amountCents,
                    direction = direction,
                    category = category,
                    note = note,
                    reimbursePending = reimbursePending,
                    occurredAt = nowMs,
                    templateId = templateId,
                    subCategory = subCategory,
                )
                record to title.ifBlank { merchant }
            }

            runCatching { app.savingsReminders.reconcile() }
            app.changed()
            QuickTapDebounceGuard.refreshTapTimestamp(context, templateId)

            val sign = if (saved.bill.direction == Direction.INCOME) "+" else "-"
            val formatted = BudgetAppWidgetProvider.formatGroupedYuan(saved.bill.amountCents ?: 0L)
            return QuickTapExecutionResult(
                accepted = true,
                message = "已记一笔：$displayTitle $sign¥$formatted",
                recordId = saved.id,
            )
        }

        fun buildQuickTapBroadcastIntent(context: Context, templateId: Long): Intent =
            Intent(context, QuickTapAppWidgetProvider::class.java).apply {
                action = WidgetSharedSupport.ACTION_EXECUTE_QUICK_TAP
                putExtra(WidgetSharedSupport.EXTRA_TEMPLATE_ID, templateId)
                putExtra(WidgetSharedSupport.EXTRA_WIDGET_TOKEN, WidgetSharedSupport.ensureAuthToken(context))
            }

        fun buildRemoteViews(
            context: Context,
            state: QuickTapWidgetState,
            options: Bundle? = null,
        ): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_quick_tap)
            val (widthDp, heightDp) = ThemeTwoWidgetRenderer.extractWidgetSizeDp(
                context = context,
                options = options,
                defaultW = 356,
                defaultH = 84,
                minW = 220,
                maxW = 500,
                minH = 56,
                maxH = 140,
            )
            val bitmap = ThemeTwoWidgetRenderer.renderQuickTap4x1(context, state, widthDp, heightDp)
            views.setImageViewBitmap(R.id.quick_tap_widget_canvas, bitmap)

            val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            for (idx in SLOT_VIEW_IDS.indices) {
                val viewId = SLOT_VIEW_IDS[idx]
                val slot = state.slots.getOrNull(idx) ?: continue
                if (slot.isConfiguredTemplate && slot.templateId > 0L) {
                    views.setContentDescription(viewId, "一键记一笔：${slot.rawTitle} ${slot.priceText}")
                    views.setOnClickPendingIntent(
                        viewId,
                        PendingIntent.getBroadcast(
                            context,
                            REQUEST_CODE_SLOT_BASE + idx,
                            buildQuickTapBroadcastIntent(context, slot.templateId),
                            flags,
                        ),
                    )
                } else {
                    views.setContentDescription(viewId, "快速记一笔：${slot.shortTitle}")
                    views.setOnClickPendingIntent(
                        viewId,
                        PendingIntent.getActivity(
                            context,
                            REQUEST_CODE_SLOT_BASE + idx,
                            BudgetAppWidgetProvider.buildOpenScreenIntent(context, BudgetAppWidgetProvider.SCREEN_QUICK_MANUAL),
                            flags,
                        ),
                    )
                }
            }

            views.setContentDescription(R.id.quick_tap_btn_voice, "语音速记或算式输入")
            views.setOnClickPendingIntent(
                R.id.quick_tap_btn_voice,
                PendingIntent.getActivity(
                    context,
                    REQUEST_CODE_VOICE,
                    BudgetAppWidgetProvider.buildOpenScreenIntent(context, WidgetSharedSupport.SCREEN_QUICK_VOICE),
                    flags,
                ),
            )
            return views
        }

        fun notifyChanged(context: Context) {
            runCatching {
                val appContext = context.applicationContext ?: context
                val manager = AppWidgetManager.getInstance(appContext) ?: return
                val component = ComponentName(appContext, QuickTapAppWidgetProvider::class.java)
                val ids = manager.getAppWidgetIds(component)
                if (ids == null || ids.isEmpty()) return
                val state = readWidgetState(appContext)
                for (id in ids) {
                    val options = runCatching { manager.getAppWidgetOptions(id) }.getOrNull()
                    manager.updateAppWidget(id, buildRemoteViews(appContext, state, options))
                }
            }
        }
    }
}
