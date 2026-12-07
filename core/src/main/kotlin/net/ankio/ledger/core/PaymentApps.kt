package net.ankio.ledger.core

data class PaymentApp(val packageName: String, val label: String)

/** Supported adapters are an explicit allow-list, not permission to inspect every installed app. */
object PaymentApps {
    const val WECHAT = "com.tencent.mm"
    const val ALIPAY = "com.eg.android.AlipayGphone"
    const val TAOBAO = "com.taobao.taobao"
    const val UNIONPAY = "com.unionpay"
    const val JD = "com.jingdong.app.mall"
    const val MEITUAN = "com.sankuai.meituan"
    const val PINDUODUO = "com.xunmeng.pinduoduo"
    const val DOUYIN = "com.ss.android.ugc.aweme"
    val entries = listOf(
        PaymentApp(WECHAT, "微信"),
        PaymentApp(ALIPAY, "支付宝"),
        PaymentApp(TAOBAO, "淘宝"),
        PaymentApp(UNIONPAY, "云闪付"),
        PaymentApp(JD, "京东"),
        PaymentApp(MEITUAN, "美团"),
        PaymentApp(PINDUODUO, "拼多多"),
        PaymentApp(DOUYIN, "抖音"),
    )
    fun supported(packageName: String) = entries.any { it.packageName == packageName }
}
