package net.ankio.ledger

import android.content.Context
import android.content.ContextWrapper
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.TextView
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import net.ankio.ledger.capture.RecognitionBanner
import net.ankio.ledger.core.Capture
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.ParsedBill
import net.ankio.ledger.core.Source
import net.ankio.ledger.data.IngestResult
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class RecognitionBannerFallbackTest {
    @Test fun savedResultIsTouchableAndOpensItsBillWhilePermissionRepairTakesPriority() {
        val app=ApplicationProvider.getApplicationContext<LedgerApp>()
        var capsule:View?=null
        var flags=0
        var opened:android.content.Intent?=null
        val manager=object:WindowManager by app.getSystemService(WindowManager::class.java) {
            override fun addView(view:View,params:ViewGroup.LayoutParams) { capsule=view;flags=(params as WindowManager.LayoutParams).flags }
            override fun removeViewImmediate(view:View) { capsule=null }
        }
        val context=object:ContextWrapper(app) {
            override fun getSystemService(name:String):Any?=if(name==Context.WINDOW_SERVICE)manager else super.getSystemService(name)
            override fun startActivity(intent:android.content.Intent) { opened=intent }
        }
        val banner=RecognitionBanner(context)
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        fun waitForCapsule() {
            val until=SystemClock.elapsedRealtime()+2000
            while(capsule==null && SystemClock.elapsedRealtime()<until)SystemClock.sleep(10)
            assertNotNull(capsule)
        }
        val missingId = 999_999_942L
        try {
            banner.show("已记账 ¥ 22.50",recordId=missingId);waitForCapsule()
            assertEquals(0,flags and WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE)
            instrumentation.runOnMainSync { capsule!!.performClick() }
            assertEquals(net.ankio.ledger.ui.MainActivity.OPEN_RECORD,opened!!.action)
            assertEquals(missingId,opened!!.getLongExtra("recordId",0))
            opened=null;var repaired=false
            banner.show("请开启页面识别权限",onRepair={repaired=true},recordId=missingId);waitForCapsule()
            instrumentation.runOnMainSync { capsule!!.performClick() }
            assertTrue(repaired);assertNull(opened)
        } finally { instrumentation.runOnMainSync { banner.removeNow() } }
    }

    @Test fun postedBillUsesTwoStageCapsuleToEditInPlaceWithoutOpeningActivity() {
        val app = ApplicationProvider.getApplicationContext<LedgerApp>()
        val now = System.currentTimeMillis()
        val saved = (app.store.ingest(
            Capture(Source.OCR, "com.tencent.mm", "测试支付 ${UUID.randomUUID()}", now),
            ParsedBill(2600L, Direction.EXPENSE, "胶囊测试商户-${UUID.randomUUID()}", "餐饮", now, null, true, "", true),
        ) as IngestResult.Saved).record

        var capsule: View? = null
        var flags = 0
        var layoutUpdates = 0
        var opened: android.content.Intent? = null
        val manager = object : WindowManager by app.getSystemService(WindowManager::class.java) {
            override fun addView(view: View, params: ViewGroup.LayoutParams) {
                capsule = view
                flags = (params as WindowManager.LayoutParams).flags
            }
            override fun updateViewLayout(view: View, params: ViewGroup.LayoutParams) {
                layoutUpdates++
                flags = (params as WindowManager.LayoutParams).flags
            }
            override fun removeViewImmediate(view: View) {
                capsule = null
            }
        }
        val context = object : ContextWrapper(app) {
            override fun getSystemService(name: String): Any? =
                if (name == Context.WINDOW_SERVICE) manager else super.getSystemService(name)
            override fun startActivity(intent: android.content.Intent) {
                opened = intent
            }
        }
        val banner = RecognitionBanner(context)
        val instrumentation = InstrumentationRegistry.getInstrumentation()

        fun findClickableByText(root: View, text: String): View? {
            if (root is TextView && root.text?.toString() == text) {
                var current: View? = root
                while (current != null) {
                    if (current.isClickable) return current
                    current = current.parent as? View
                }
            }
            if (root is ViewGroup) {
                for (i in 0 until root.childCount) {
                    findClickableByText(root.getChildAt(i), text)?.let { return it }
                }
            }
            return null
        }

        fun findByDescription(root: View, desc: String): View? {
            if (root.contentDescription?.toString() == desc) return root
            if (root is ViewGroup) {
                for (i in 0 until root.childCount) {
                    findByDescription(root.getChildAt(i), desc)?.let { return it }
                }
            }
            return null
        }

        try {
            banner.show("已记账 ¥26.00", recordId = saved.id)
            val until = SystemClock.elapsedRealtime() + 2000
            while (capsule == null && SystemClock.elapsedRealtime() < until) SystemClock.sleep(10)
            assertNotNull(capsule)
            assertTrue((flags and WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE) != 0)
            assertEquals(0, flags and WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE)

            instrumentation.runOnMainSync { capsule!!.performClick() }
            assertNull("Expanding capsule must not launch MainActivity", opened)
            assertEquals(1, layoutUpdates)
            assertTrue((flags and WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH) != 0)
            assertTrue((flags and WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE) != 0)

            instrumentation.runOnMainSync {
                findClickableByText(capsule!!, "交通")!!.performClick()
                findClickableByText(capsule!!, "#待报销")!!.performClick()
            }

            val editUntil = SystemClock.elapsedRealtime() + 3000
            while (SystemClock.elapsedRealtime() < editUntil) {
                val current = app.store.get(saved.id)
                if (current?.bill?.category == "交通" && current.reimburseStatus == "PENDING") break
                SystemClock.sleep(20)
            }
            val updated = requireNotNull(app.store.get(saved.id))
            assertEquals("交通", updated.bill.category)
            assertEquals("PENDING", updated.reimburseStatus)
            assertTrue(updated.excludeFromBudget)
            assertTrue("#待报销" in updated.note)
            assertEquals(2600L, updated.bill.amountCents)

            instrumentation.runOnMainSync {
                findByDescription(capsule!!, "查看账单详情")!!.performClick()
            }
            assertEquals(net.ankio.ledger.ui.MainActivity.OPEN_RECORD, opened?.action)
            assertEquals(saved.id, opened?.getLongExtra("recordId", 0L))
            assertNull(capsule)
        } finally {
            instrumentation.runOnMainSync { banner.removeNow() }
            app.store.delete(saved.id)
        }
    }
}
