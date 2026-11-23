package net.ankio.ledger

import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.os.SystemClock
import android.provider.MediaStore
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.TextView
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import net.ankio.ledger.core.Direction
import net.ankio.ledger.core.RefundInfo
import net.ankio.ledger.ui.MainActivity
import net.ankio.ledger.ui.MintDialog
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayOutputStream
import java.nio.charset.Charset
import java.util.UUID
import java.util.zip.CRC32
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/** Official WeChat (.xlsx) and Alipay (GB18030 .csv) imports must preview net amounts/skips and keep accounts untouched. */
@RunWith(AndroidJUnit4::class)
class OfficialStatementFlowTest {
    private fun views(view: View): List<View> =
        listOf(view) + (if (view is ViewGroup) (0 until view.childCount).flatMap { views(view.getChildAt(it)) } else emptyList())

    @Test
    fun importsWechatXlsxAndAlipayGb18030CsvThroughNativePreviewWithoutTouchingAccounts() {
        val app = ApplicationProvider.getApplicationContext<LedgerApp>()
        val tag = UUID.randomUUID().toString().replace("-", "").take(8)
        val wxTx1 = "420000900120261120$tag" + "01"
        val wxTx2 = "420000900120261120$tag" + "02"
        val wxTx3 = "420000900120261120$tag" + "03"
        val aliTx1 = "20261118220014$tag" + "01"
        val aliRefund1 = "20261119220014$tag" + "01_refund"
        val aliOrd1 = "ORD$tag" + "01"
        val aliRefundCross = "20261119220014$tag" + "99_refund"
        val aliNeutral = "20261118220014$tag" + "03"
        val testTxIds = setOf(wxTx1, wxTx2, aliTx1)
        val accountsBefore = app.store.accounts()

        val wxUri = app.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, "wechat-official-flow-$tag.xlsx")
            put(MediaStore.MediaColumns.MIME_TYPE, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        })!!
        val aliUri = app.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, "alipay-official-flow-$tag.csv")
            put(MediaStore.MediaColumns.MIME_TYPE, "text/csv")
        })!!

        try {
            app.contentResolver.openOutputStream(wxUri)!!.use { out ->
                out.write(buildWechatXlsx(wxTx1, wxTx2, wxTx3))
            }
            val alipayCsv = """
                ------------------------------------------------------------------------------------
                支付宝交易流水明细
                ------------------------------------------------------------------------------------
                交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注
                "2026-11-19 14:00:00","退款","合成书店","store@example.invalid","退款-技术书籍","不计收支",12.00,"余额","退款成功","$aliRefund1","$aliOrd1","部分退款"
                "2026-11-19 10:15:00","退款","跨期商户","old@example.invalid","退款-上月订单","收入",35.00,"余额","退款成功","$aliRefundCross","OLD$tag","/"
                "2026-11-18 19:20:30","教育培训","合成书店","store@example.invalid","技术书籍","支出",50.00,"花呗","交易成功","$aliTx1","$aliOrd1","/"
                "2026-11-18 08:00:00","转账","余额宝转入","/","余额宝自动转入","不计收支",500.00,"银行卡","交易成功","$aliNeutral","/","/"
                ------------------------------------------------------------------------------------
            """.trimIndent()
            app.contentResolver.openOutputStream(aliUri)!!.use { out ->
                out.write(alipayCsv.toByteArray(Charset.forName("GB18030")))
            }

            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                val web = WebUiProbe(scenario)
                web.ready()
                web.run("window.__importMessage='';window.__originalNotify=notify;notify=(message)=>{window.__importMessage=message;window.__originalNotify(message)}")

                fun openPreview(targetUri: android.net.Uri): MintDialog {
                    web.run("window.__importMessage=''")
                    scenario.onActivity { activity ->
                        MainActivity::class.java.getDeclaredMethod(
                            "onActivityResult",
                            Int::class.javaPrimitiveType,
                            Int::class.javaPrimitiveType,
                            Intent::class.java,
                        ).apply { isAccessible = true }.invoke(
                            activity,
                            MainActivity.CSV_IMPORT_REQUEST,
                            Activity.RESULT_OK,
                            Intent().setData(targetUri),
                        )
                    }
                    var preview: MintDialog? = null
                    val deadline = SystemClock.elapsedRealtime() + 15_000
                    while (preview == null && SystemClock.elapsedRealtime() < deadline) {
                        InstrumentationRegistry.getInstrumentation().runOnMainSync {
                            val activity = ActivityLifecycleMonitorRegistry.getInstance()
                                .getActivitiesInStage(Stage.RESUMED)
                                .filterIsInstance<MainActivity>()
                                .singleOrNull()
                            if (activity != null) {
                                preview = MainActivity::class.java.getDeclaredField("csvPreviewSheet")
                                    .apply { isAccessible = true }
                                    .get(activity) as MintDialog?
                            }
                        }
                        if (preview == null) {
                            val msg = web.text("window.__importMessage||''")
                            if (msg.isNotEmpty()) {
                                error("Import aborted with notify message before preview: $msg")
                            }
                            SystemClock.sleep(30)
                        }
                    }
                    return requireNotNull(preview) { "Timed out waiting for csvPreviewSheet" }
                }

                // 1. WeChat official .xlsx import
                val wxPreview = openPreview(wxUri)
                scenario.onActivity {
                    val texts = views(wxPreview.dialog.window!!.decorView).filterIsInstance<TextView>().map { it.text.toString() }
                    assertTrue("Expected WeChat header in $texts", texts.any { "微信支付官方账单" in it })
                    assertTrue("Expected ready count in $texts", texts.any { "共 3 笔 · 可导入 2 笔" in it })
                    assertTrue("Expected skipped neutral count in $texts", texts.any { "不计收支/退款跳过 1 笔" in it })
                    views(wxPreview.content).filterIsInstance<Button>().single { it.text.toString() == "确认导入 2 笔" }.performClick()
                }
                web.await("window.__importMessage.startsWith('已导入 2 笔')")

                // 2. Alipay official GB18030 .csv import
                web.run("window.__importMessage=''")
                val aliPreview = openPreview(aliUri)
                scenario.onActivity {
                    val texts = views(aliPreview.dialog.window!!.decorView).filterIsInstance<TextView>().map { it.text.toString() }
                    assertTrue("Expected Alipay header in $texts", texts.any { "支付宝官方账单" in it })
                    assertTrue("Expected ready count in $texts", texts.any { "共 4 笔 · 可导入 1 笔" in it })
                    assertTrue("Expected skipped neutral count in $texts", texts.any { "不计收支/退款跳过 3 笔" in it })
                    views(aliPreview.content).filterIsInstance<Button>().single { it.text.toString() == "确认导入 1 笔" }.performClick()
                }
                web.await("window.__importMessage.startsWith('已导入 1 笔')")

                val all = app.store.all()
                val wxNormal = all.single { it.bill.transactionId == wxTx1 }
                assertEquals(3500L, wxNormal.bill.amountCents)
                assertEquals(Direction.EXPENSE, wxNormal.bill.direction)

                val wxPartial = all.single { it.bill.transactionId == wxTx2 }
                assertEquals(1500L, wxPartial.bill.amountCents)
                assertEquals(RefundInfo("wechat", 2000L, 500L, "cumulative", null), wxPartial.bill.refund)

                val aliReconciled = all.single { it.bill.transactionId == aliTx1 }
                assertEquals(3800L, aliReconciled.bill.amountCents)
                assertEquals(RefundInfo("alipay", 5000L, 1200L, "cumulative", null), aliReconciled.bill.refund)

                assertEquals(accountsBefore, app.store.accounts())

                // 3. Repeated WeChat import shows duplicates and no confirm button
                val wxRepeat = openPreview(wxUri)
                scenario.onActivity {
                    val texts = views(wxRepeat.dialog.window!!.decorView).filterIsInstance<TextView>().map { it.text.toString() }
                    assertTrue("Expected duplicate count in $texts", texts.any { "重复 2 笔" in it })
                    assertFalse(views(wxRepeat.content).filterIsInstance<Button>().any { it.text.startsWith("确认导入") })
                    wxRepeat.dismiss()
                }
            }
        } finally {
            app.store.all().filter { it.bill.transactionId in testTxIds }.forEach { app.store.delete(it.id) }
            app.changed()
            app.contentResolver.delete(wxUri, null, null)
            app.contentResolver.delete(aliUri, null, null)
        }
    }

    private fun buildWechatXlsx(tx1: String, tx2: String, tx3: String): ByteArray {
        val strings = listOf(
            "微信支付账单明细",
            "交易时间", "交易类型", "交易对方", "商品", "收/支", "金额(元)", "支付方式", "当前状态", "交易单号", "商户单号", "备注",
            "2026-11-20 08:30:00", "商户消费", "瑞幸咖啡", "拿铁", "支出", "¥35.00", "零钱", "支付成功", tx1, "MCH01", "/",
            "2026-11-20 12:00:00", "商户消费", "合成商城", "外套", "支出", "¥20.00", "银行卡", "已退款(￥5.00)", tx2, "MCH02", "/",
            "2026-11-20 15:00:00", "零钱提现", "零钱提现到银行卡", "/", "/", "¥100.00", "零钱", "已到账", tx3, "/", "/",
        )
        val rows = listOf(
            listOf(0 to 0),
            (0..10).map { it to (it + 1) },
            (0..10).map { it to (it + 12) },
            (0..10).map { it to (it + 23) },
            (0..10).map { it to (it + 34) },
        )
        val contentTypes = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>"""
        val rootRels = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>"""
        val workbook = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>"""
        val wbRels = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>"""
        val sstXml = buildString {
            append("""<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.size}" uniqueCount="${strings.size}">""")
            for (text in strings) append("<si><t>${escapeXml(text)}</t></si>")
            append("</sst>")
        }
        val sheetXml = buildString {
            append("""<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>""")
            rows.forEachIndexed { idx, cells ->
                val r = idx + 1
                append("<row r=\"$r\">")
                for ((c, s) in cells) {
                    val col = ('A'.code + c).toChar()
                    append("<c r=\"$col$r\" t=\"s\"><v>$s</v></c>")
                }
                append("</row>")
            }
            append("</sheetData></worksheet>")
        }
        val out = ByteArrayOutputStream()
        ZipOutputStream(out).use { zip ->
            for ((name, raw) in listOf(
                "[Content_Types].xml" to contentTypes,
                "_rels/.rels" to rootRels,
                "xl/workbook.xml" to workbook,
                "xl/_rels/workbook.xml.rels" to wbRels,
                "xl/sharedStrings.xml" to sstXml,
                "xl/worksheets/sheet1.xml" to sheetXml,
            )) {
                val bytes = raw.toByteArray(Charsets.UTF_8)
                val entry = ZipEntry(name).apply {
                    crc = CRC32().apply { update(bytes) }.value
                    size = bytes.size.toLong()
                }
                zip.putNextEntry(entry)
                zip.write(bytes)
                zip.closeEntry()
            }
        }
        return out.toByteArray()
    }

    private fun escapeXml(s: String): String = s
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
}
