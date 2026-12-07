package net.ankio.ledger.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import net.ankio.ledger.core.LocalOcrLine
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.security.MessageDigest
import java.util.Locale
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt

internal class CoolingPhotos(private val context: Context) {
    data class PickedPhoto(
        val key: String,
        val bytes: ByteArray,
        val width: Int,
        val height: Int,
    )

    companion object {
        const val MAX_BYTES = 6 * 1024 * 1024
        val keyPattern = Regex("[a-f0-9]{64}\\.jpg")

        fun key(bytes: ByteArray): String =
            MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) } + ".jpg"

        private val INLINE_PRICE_REGEX = Regex(
            "(券后价?|到手价?|折后价?|预估到手|秒杀价?|特惠价?|实付|合计|现价)?\\s*[¥￥]\\s*([0-9]{1,6}(?:,[0-9]{3})*(?:\\.[0-9]{1,2})?)",
        )
        private val PURE_NUMBER_HEAD_REGEX = Regex("^([0-9]{1,6}(?:,[0-9]{3})*(?:\\.[0-9]{1,2})?)(?:\\s*起)?$")
        private val COUPON_NOISE_REGEX = Regex("(满\\s*\\d+\\s*减|立减\\s*[¥￥]?\\s*\\d+|优惠\\s*[¥￥]?\\s*\\d+|省\\s*[¥￥]?\\s*\\d+|运费|定金|立省)")
        private val UI_CHROME_EXACT_REGEX = Regex(
            "^(?:店铺|客服|收藏|购物车|加入购物车|立即购买|领券购买|单独购买|发起拼单|去结算|先用后付|分享|关注|评价|宝贝评价|商品详情|猜你喜欢|为你推荐|全部宝贝|进店逛逛|去看看|查看全部|展开|收起|更多|返回)$",
        )
        private val UI_CHROME_CONTAINS_REGEX = Regex(
            "(?:7天无理由|退货宝|运费险|假一赔[三四十]|极速退款|顺丰包邮|全国包邮|小时内发货|已售\\s*\\d|月销\\s*\\d|人付款|人已买|人种草|好评率|回头客|回头率|配送至|发货地|选择\\s*颜色|选择\\s*尺码|先用后付|免息|分期|\\d{1,2}:\\d{2}|5G|4G|Wi-Fi)",
            RegexOption.IGNORE_CASE,
        )
        private val BADGE_PREFIX_REGEX = Regex(
            "^(?:【[^】]{1,8}】|\\[[^\\]]{1,8}]|天猫超市|天猫国际|天猫|淘宝|京东超市|京东自营|自营|百亿补贴|品牌直降|官方正品|新品上市|新品|热销|爆款)\\s*",
        )
        private val URL_REGEX = Regex("https?://\\S+", RegexOption.IGNORE_CASE)
        private val SHARE_TOKEN_WRAPPED_REGEX = Regex("[¥￥$€£¢₳][A-Za-z0-9]{5,20}[¥￥$€£¢₳]?")
        private val SHARE_CODE_META_REGEX = Regex("(?:\\b(?:CZ|HU|MF|CA)\\d{4}\\b|tk=[A-Za-z0-9]+)", RegexOption.IGNORE_CASE)
        private val SHARE_HEAD_NOISE_REGEX = Regex("^\\s*\\d{1,2}(?:\\.\\d{1,2})?\\s*(?:复制打开|復製打开|[!！🔑🔐📲🛒🎁🧧✨💬:/]+)\\s*")
        private val SHARE_BOILERPLATE_REGEX = Regex(
            "(?:点击链接直接打开|或者\\s*淘宝搜索直接打开|淘宝搜索直接打开|复制本段信息|打开【?手机淘宝】?即可查看|复制打开(?:抖音|小红书)[^，,。\\n]*[，,。]?|长按复制此条消息|直接打开)",
        )
        private val QUOTED_TITLE_REGEX = Regex("[「『]([^」』]{3,72})[」』]")
        private val SHOPPING_SIGNAL_REGEX = Regex(
            "(?:tb\\.cn|taobao\\.com|tmall\\.com|jd\\.com|3\\.cn|yangkeduo\\.com|pinduoduo\\.com|douyin\\.com|iesdouyin\\.com|xiaohongshu\\.com|xhslink\\.com|dewu\\.com|dw4\\.co|vip\\.com|suning\\.com|【淘宝】|【天猫】|【京东】|拼多多|百亿补贴|得物|小红书|点击链接|淘宝搜索|券后|到手价?|折后价?|预估到手|立减\\s*\\d+)",
            RegexOption.IGNORE_CASE,
        )
        private val REDEEM_CODE_REGEX = Regex("(?<![A-Z0-9])77(?:VIP|BOOK|INV)[-A-Z0-9]{4,32}", RegexOption.IGNORE_CASE)

        fun sanitizeCoolingSourceUrl(raw: String?): String {
            val cleaned = raw?.trim()
                ?.trimEnd(')', '）', ']', '】', '」', '』', ',', '，', '.', '。', ';', '；', '!', '！')
                .orEmpty()
            if (cleaned.length !in 10..300 || cleaned.any(Char::isWhitespace)) return ""
            if (!cleaned.startsWith("https://", ignoreCase = true)) return ""
            val normalized = "https://" + cleaned.substring(8)
            val parsed = runCatching { Uri.parse(normalized) }.getOrNull() ?: return ""
            if (parsed.scheme != "https" || parsed.host.isNullOrBlank()) return ""
            return normalized
        }

        fun parseSharedShoppingText(raw: String, requireShoppingSignal: Boolean = true): JSONObject? {
            val trimmed = raw.trim().take(800)
            if (trimmed.length < 3) return null
            if (REDEEM_CODE_REGEX.containsMatchIn(trimmed)) return null

            val firstSafeUrl = URL_REGEX.findAll(trimmed)
                .map { sanitizeCoolingSourceUrl(it.value) }
                .firstOrNull { it.isNotEmpty() }
                .orEmpty()

            val withoutTokens = trimmed
                .replace(URL_REGEX, " ")
                .replace(SHARE_TOKEN_WRAPPED_REGEX, " ")
                .replace(SHARE_CODE_META_REGEX, " ")

            val hasInlinePrice = INLINE_PRICE_REGEX.findAll(withoutTokens).any { m ->
                parseCents(m.groupValues[2]) != null
            }
            val hasBracketTitle = QUOTED_TITLE_REGEX.containsMatchIn(withoutTokens)
            val hasPlatformSignal = SHOPPING_SIGNAL_REGEX.containsMatchIn(trimmed)

            if (requireShoppingSignal && !hasPlatformSignal && !(hasInlinePrice && hasBracketTitle)) {
                return null
            }

            // 1. Extract best price from non-coupon text
            var bestPriceCents: Long? = null
            var bestPriceScore = Int.MIN_VALUE
            for (m in INLINE_PRICE_REGEX.findAll(withoutTokens)) {
                val prefix = m.groupValues[1]
                val cents = parseCents(m.groupValues[2]) ?: continue
                val beforeStart = (m.range.first - 6).coerceAtLeast(0)
                val contextBefore = withoutTokens.substring(beforeStart, m.range.first)
                if (prefix.isEmpty() && Regex("(?:立减|满\\s*\\d+\\s*减|优惠|省|定金)\\s*$").containsMatchIn(contextBefore)) {
                    continue
                }
                var score = 20
                if (prefix.isNotEmpty()) score += 50
                if (cents in 100L..5_000_000L) score += 15
                if (score > bestPriceScore) {
                    bestPriceScore = score
                    bestPriceCents = cents
                }
            }

            // 2. Extract clean product title
            val candidates = ArrayList<String>()
            for (qm in QUOTED_TITLE_REGEX.findAll(withoutTokens)) {
                val candidate = qm.groupValues[1]
                    .replace(BADGE_PREFIX_REGEX, "")
                    .replace(Regex("\\s+"), " ")
                    .trim()
                if (candidate.length in 3..60 && candidate !in setOf("手机淘宝", "淘宝", "京东", "拼多多", "小红书", "抖音")) {
                    candidates.add(candidate)
                }
            }

            val stripped = withoutTokens
                .replace(SHARE_HEAD_NOISE_REGEX, " ")
                .replace(SHARE_BOILERPLATE_REGEX, " ")
                .replace(Regex("(?:限时)?官方立减\\s*\\d+(?:\\.\\d{1,2})?\\s*元?"), " ")
                .replace(INLINE_PRICE_REGEX, " ")
                .replace(Regex("[「」『』]"), " ")

            for (part in stripped.split('\n', '\r', '|', '｜', '；', ';')) {
                val cleaned = cleanCandidateLine(part)
                if (cleaned != null && cleaned !in candidates) {
                    candidates.add(cleaned)
                }
            }

            val bestTitle = candidates.firstOrNull().orEmpty()
            if (bestTitle.isEmpty() && bestPriceCents == null) return null

            val inferredType = inferCoolingTypeKey(if (bestTitle.isNotEmpty()) bestTitle else stripped)
            val out = JSONObject()
                .put("name", bestTitle)
                .put("typeKey", inferredType)
                .put("candidates", JSONArray(candidates.take(3)))
            if (firstSafeUrl.isNotEmpty()) {
                out.put("sourceUrl", firstSafeUrl)
            }
            if (bestPriceCents != null && bestPriceCents > 0L) {
                out.put("amountCents", bestPriceCents)
                val yuanStr = if (bestPriceCents % 100L == 0L) {
                    (bestPriceCents / 100L).toString()
                } else {
                    String.format(Locale.US, "%.2f", bestPriceCents / 100.0)
                }
                out.put("amountYuan", yuanStr)
            }
            return out
        }

        private data class PriceHit(
            val cents: Long,
            val score: Int,
            val top: Int,
            val bottom: Int,
        )

        private data class TitleHit(
            val text: String,
            val score: Int,
        )

        fun parseShoppingScreenshot(lines: List<LocalOcrLine>, width: Int, height: Int): JSONObject {
            val safeW = width.coerceAtLeast(1)
            val safeH = height.coerceAtLeast(1)
            val topCutoff = if (safeH > 420) (safeH * 0.055).toInt() else 0
            val bottomCutoff = if (safeH > 520) (safeH * 0.915).toInt() else safeH

            val usable = lines.filter { line ->
                val t = line.text.trim()
                t.isNotEmpty() && line.bottom > topCutoff && line.top < bottomCutoff
            }

            // 1. Extract Price Candidates
            val priceHits = ArrayList<PriceHit>()
            for ((idx, line) in usable.withIndex()) {
                val raw = line.text.trim()
                val isCouponNoise = COUPON_NOISE_REGEX.containsMatchIn(raw)
                for (m in INLINE_PRICE_REGEX.findAll(raw)) {
                    val prefix = m.groupValues[1]
                    val cents = parseCents(m.groupValues[2]) ?: continue
                    val boxH = (line.bottom - line.top).coerceAtLeast(12)
                    var score = boxH * 2
                    if (prefix.isNotEmpty()) score += 55
                    if (isCouponNoise && prefix.isEmpty()) score -= 70
                    if (cents in 100L..5_000_000L) score += 18
                    if (line.top in (safeH / 10)..(safeH * 82 / 100)) score += 15
                    priceHits.add(PriceHit(cents, score, line.top, line.bottom))
                }

                // Handle split currency box ("¥" / "券后¥") + adjacent number box ("1699")
                if (raw.endsWith("¥") || raw.endsWith("￥") || raw == "券后" || raw == "到手价") {
                    val hasPromo = raw.contains("券后") || raw.contains("到手") || raw.contains("实付") || raw.contains("折后")
                    val cY = (line.top + line.bottom) / 2
                    for (j in (idx + 1)..minOf(usable.lastIndex, idx + 4)) {
                        val next = usable[j]
                        val nextCy = (next.top + next.bottom) / 2
                        val maxH = max(line.bottom - line.top, next.bottom - next.top).coerceAtLeast(16)
                        if (abs(cY - nextCy) <= maxH && next.left >= line.left - 8 && (next.left - line.right) <= safeW * 0.16) {
                            val numMatch = PURE_NUMBER_HEAD_REGEX.matchEntire(next.text.trim()) ?: continue
                            val cents = parseCents(numMatch.groupValues[1]) ?: continue
                            var score = maxH * 2 + 24
                            if (hasPromo) score += 50
                            if (cents in 100L..5_000_000L) score += 18
                            priceHits.add(PriceHit(cents, score, minOf(line.top, next.top), maxOf(line.bottom, next.bottom)))
                        }
                    }
                }
            }

            val bestPrice = priceHits.maxByOrNull { it.score }

            // 2. Extract Clean Product Title Candidates
            val cleanedLines = usable.mapNotNull { line ->
                val clean = cleanCandidateLine(line.text)
                if (clean == null) null else (line to clean)
            }

            val titleHits = ArrayList<TitleHit>()
            var i = 0
            while (i < cleanedLines.size) {
                val (line, text) = cleanedLines[i]
                var combined = text
                var bottom = line.bottom
                val lineH = (line.bottom - line.top).coerceAtLeast(14)

                // Merge immediately wrapped 2nd line of a long e-commerce product title
                if (i + 1 < cleanedLines.size && combined.length in 8..34) {
                    val (nextLine, nextText) = cleanedLines[i + 1]
                    val nextH = (nextLine.bottom - nextLine.top).coerceAtLeast(14)
                    val vGap = nextLine.top - line.bottom
                    val sameLeft = abs(nextLine.left - line.left) <= safeW * 0.12
                    val similarSize = abs(nextH - lineH) <= max(lineH, nextH) * 0.36
                    if (vGap in -4..(lineH * 1.15).toInt() && sameLeft && similarSize && (combined.length + nextText.length) <= 56) {
                        combined = (combined + nextText).take(60)
                        bottom = nextLine.bottom
                        i++
                    }
                }

                var score = 0
                val cjkCount = combined.count { it.code in 0x4E00..0x9FFF }
                val alphaCount = combined.count { it.isLetter() }
                score += minOf(combined.length, 32) * 2
                if (cjkCount >= 3) score += 28
                if (alphaCount >= 2 && cjkCount >= 2) score += 12 // Brand + Chinese product name
                score += lineH.coerceAtMost(48)
                if (bestPrice != null) {
                    val dist = if (line.top >= bestPrice.top) line.top - bestPrice.bottom else bestPrice.top - bottom
                    if (dist in -20..(safeH * 0.24).toInt()) score += 34
                }
                if (combined.endsWith("旗舰店") || combined.endsWith("专卖店") || combined.endsWith("专营店")) {
                    score -= 45
                }
                titleHits.add(TitleHit(combined, score))
                i++
            }

            val distinctCandidates = titleHits
                .sortedByDescending { it.score }
                .map { it.text }
                .distinct()
                .take(3)

            val bestTitle = distinctCandidates.firstOrNull().orEmpty()
            val fullSample = (listOf(bestTitle) + distinctCandidates).joinToString(" ")
            val inferredType = inferCoolingTypeKey(fullSample)

            val out = JSONObject()
                .put("name", bestTitle)
                .put("typeKey", inferredType)
                .put("candidates", JSONArray(distinctCandidates))
            if (bestPrice != null && bestPrice.cents > 0L) {
                out.put("amountCents", bestPrice.cents)
                val yuanStr = if (bestPrice.cents % 100L == 0L) {
                    (bestPrice.cents / 100L).toString()
                } else {
                    String.format(Locale.US, "%.2f", bestPrice.cents / 100.0)
                }
                out.put("amountYuan", yuanStr)
            }
            return out
        }

        private fun parseCents(raw: String): Long? {
            val clean = raw.replace(",", "").trim()
            val parts = clean.split('.')
            if (parts.size > 2) return null
            val yuan = parts[0].toLongOrNull() ?: return null
            val frac = if (parts.size == 2) parts[1].padEnd(2, '0').take(2).toLongOrNull() ?: return null else 0L
            val total = yuan * 100L + frac
            return total.takeIf { it in 1L..99_999_900L }
        }

        private fun cleanCandidateLine(raw: String): String? {
            var s = raw.trim()
                .replace(Regex("\\s+"), " ")
                .replace(BADGE_PREFIX_REGEX, "")
                .trim()
            if (s.length !in 3..60) return null
            if (UI_CHROME_EXACT_REGEX.matches(s)) return null
            if (UI_CHROME_CONTAINS_REGEX.containsMatchIn(s)) return null
            if (COUPON_NOISE_REGEX.containsMatchIn(s)) return null
            if (INLINE_PRICE_REGEX.matches(s) || PURE_NUMBER_HEAD_REGEX.matches(s)) return null
            val meaningful = s.count { it.code in 0x4E00..0x9FFF || it.isLetter() }
            if (meaningful < 2) return null
            if (s.count { it.isDigit() || it in "¥￥.,/-+:%()" } > s.length * 0.65) return null
            return s.take(60)
        }

        internal fun inferCoolingTypeKey(text: String): String {
            if (Regex("iphone|ipad|macbook|耳机|音箱|音响|相机|镜头|大疆|键盘|鼠标|笔记本|电脑|显示器|显卡|充电|手表|数码|平板", RegexOption.IGNORE_CASE).containsMatchIn(text)) return "digital"
            if (Regex("护肤|口红|精华|面霜|香水|美妆|面膜|防晒|粉底|眼影|吹风机|洁面").containsMatchIn(text)) return "beauty"
            if (Regex("鞋|靴|衣|裤|裙|外套|冲锋衣|羽绒服|穿搭|卫衣|衬衫|双肩包|托特包|连衣裙|牛仔").containsMatchIn(text)) return "fashion"
            if (Regex("switch|ps5|xbox|steam|游戏|卡带|手办|盲盒|潮玩|周边|乐高|积木|演出", RegexOption.IGNORE_CASE).containsMatchIn(text)) return "game"
            if (Regex("咖啡豆|奶茶|零食|蛋糕|甜品|巧克力|茶|酒|礼盒|坚果|烘焙").containsMatchIn(text)) return "food"
            if (Regex("咖啡机|空气炸锅|扫地|洗地|投影|台灯|香薰|床品|四件套|收纳|家电|锅|人体工学椅").containsMatchIn(text)) return "home"
            return "digital"
        }
    }

    fun read(book: String, key: String): ByteArray? = file(book, key).takeIf(File::isFile)?.readBytes()

    fun put(book: String, key: String, bytes: ByteArray) {
        require(bytes.size in 4..MAX_BYTES && bytes[0] == 0xff.toByte() && bytes[1] == 0xd8.toByte() && key(bytes) == key) {
            "商品图片校验失败"
        }
        val target = file(book, key)
        if (target.isFile) return
        val dir = requireNotNull(target.parentFile)
        dir.mkdirs()
        val temp = File.createTempFile("cool-", ".jpg", dir)
        try {
            temp.writeBytes(bytes)
            check(temp.renameTo(target) || target.isFile) { "商品图片保存失败" }
        } finally {
            temp.delete()
        }
    }

    fun decodeAndStore(book: String, uri: Uri): PickedPhoto {
        var outW = 1
        var outH = 1
        val bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { decoder, info, _ ->
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            val ratio = (1600.0 / maxOf(info.size.width, info.size.height)).coerceAtMost(1.0)
            outW = (info.size.width * ratio).roundToInt().coerceAtLeast(1)
            outH = (info.size.height * ratio).roundToInt().coerceAtLeast(1)
            decoder.setTargetSize(outW, outH)
        }
        val bytes = try {
            ByteArrayOutputStream().use { out ->
                check(bitmap.compress(Bitmap.CompressFormat.JPEG, 86, out)) { "商品图片处理失败" }
                out.toByteArray()
            }
        } finally {
            bitmap.recycle()
        }
        val savedKey = key(bytes).also { put(book, it, bytes) }
        return PickedPhoto(savedKey, bytes, outW, outH)
    }

    private fun file(book: String, key: String): File {
        require(keyPattern.matches(key) && book.matches(Regex("ledger(?:-cloud-[a-f0-9-]{36})?\\.db"))) {
            "商品图片标识无效"
        }
        return File(File(context.filesDir, "cooling-photos/$book"), key)
    }
}
