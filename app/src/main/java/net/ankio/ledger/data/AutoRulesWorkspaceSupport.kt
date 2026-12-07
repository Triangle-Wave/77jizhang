package net.ankio.ledger.data

import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.YearMonth
import java.time.ZoneId
import java.util.Locale

/**
 * Read-only workspace analytics, ledger merchant discovery, corporate payee cleanup hints,
 * live rule hit preview, and pipeline simulation for the Theme 2 Auto-Categorization module.
 */
internal object AutoRulesWorkspaceSupport {

    private data class ExpenseSnap(
        val id: Long,
        val merchant: String,
        val category: String,
        val subCategory: String,
        val amountCents: Long?,
        val occurredAt: Long,
        val reimburseStatus: String,
    )

    private val CORPORATE_PATTERN = Regex("(有限责任公司|股份有限公司|有限公司|分公司|管理中心|信息科技|网络科技|电子商务|餐饮管理|商贸|个体工商户|特约商户)")
    private val KNOWN_BRAND_MAP = listOf(
        "拉扎斯" to "饿了么",
        "饿了么" to "饿了么",
        "三快在线" to "美团",
        "美团" to "美团",
        "瑞幸" to "瑞幸咖啡",
        "星巴克" to "星巴克",
        "铁塔能源" to "铁塔充电",
        "特来电" to "特来电充电",
        "星星充电" to "星星充电",
        "小桔" to "滴滴出行",
        "滴滴" to "滴滴出行",
        "高德" to "高德打车",
        "货拉拉" to "货拉拉",
        "顺丰" to "顺丰速运",
        "盒马" to "盒马鲜生",
        "山姆" to "山姆会员店",
        "霸王茶姬" to "霸王茶姬",
        "喜茶" to "喜茶",
        "蜜雪冰城" to "蜜雪冰城",
    )

    private fun ruleHourMatches(afterHour: Int, occurredAt: Long, zone: ZoneId): Boolean {
        if (afterHour !in 0..23) return true
        val hour = Instant.ofEpochMilli(occurredAt).atZone(zone).hour
        return if (afterHour >= 20) (hour >= afterHour || hour < 5) else (hour >= afterHour)
    }

    private fun ruleMatches(
        rule: MerchantCategoryRule,
        merchant: String,
        amountCents: Long?,
        occurredAt: Long,
        zone: ZoneId,
    ): Boolean {
        if (rule.minAmountCents > 0L && (amountCents == null || amountCents < rule.minAmountCents)) return false
        if (!ruleHourMatches(rule.afterHour, occurredAt, zone)) return false
        return if (rule.matchMode == "CONTAINS") {
            val kw = rule.merchantName.trim()
            kw.isNotEmpty() && merchant.contains(kw, ignoreCase = true)
        } else {
            val targetKey = MerchantNames.key(merchant) ?: return false
            rule.merchantKey == targetKey
        }
    }

    private fun pickWinningRule(
        rules: List<MerchantCategoryRule>,
        merchant: String,
        amountCents: Long?,
        occurredAt: Long,
        zone: ZoneId,
    ): Pair<MerchantCategoryRule?, Int> {
        val allHits = rules.filter { ruleMatches(it, merchant, amountCents, occurredAt, zone) }
        if (allHits.isEmpty()) return null to 0
        val exactHit = allHits.firstOrNull { it.matchMode == "EXACT" }
        if (exactHit != null) return exactHit to allHits.size
        val containsHit = allHits
            .filter { it.matchMode == "CONTAINS" }
            .sortedWith(compareByDescending<MerchantCategoryRule> { it.merchantName.length }.thenByDescending { it.updatedAt })
            .firstOrNull()
        return containsHit to allHits.size
    }

    private fun suggestCleanShopName(raw: String): String? {
        val trimmed = raw.trim()
        if (trimmed.length < 6) return null
        for ((kw, clean) in KNOWN_BRAND_MAP) {
            if (trimmed.contains(kw, ignoreCase = true) && !trimmed.equals(clean, ignoreCase = true)) {
                return clean
            }
        }
        if (!CORPORATE_PATTERN.containsMatchIn(trimmed)) return null
        var cleaned = trimmed
            .replace(Regex("（[^）]*）|\\([^)]*\\)"), "")
            .replace(CORPORATE_PATTERN, "")
            .replace(Regex("(北京|上海|广州|深圳|杭州|成都|武汉|南京|苏州|重庆|天津|西安|长沙|郑州|东莞|佛山|宁波|青岛|合肥)市?"), "")
            .replace(Regex("(第一|第二|第三|[0-9]+)?(分店|门店|店|经营部|服务部)$"), "")
            .trim()
        if (cleaned.length in 2..10 && cleaned != trimmed) return cleaned
        return null
    }

    private fun inferSmartCategory(
        merchant: String,
        dominantCat: String,
        nightRatio: Double,
        validCategories: Set<String>,
    ): Triple<String, String, Boolean> {
        val m = merchant.lowercase(Locale.ROOT)
        fun pickCat(preferred: String, fallback: String = "其他"): String =
            when {
                preferred in validCategories -> preferred
                dominantCat in validCategories && dominantCat != "其他" -> dominantCat
                fallback in validCategories -> fallback
                else -> validCategories.firstOrNull() ?: "其他"
            }

        return when {
            listOf("充电", "铁塔", "特来电", "星星充电", "加油", "石化", "石油").any { m.contains(it) } ->
                Triple(pickCat("交通"), "养车加油", false)
            listOf("滴滴", "高德", "打车", "出行", "曹操", "T3", "t3", "快车", "专车").any { m.contains(it) } ->
                Triple(pickCat("交通"), "打车", nightRatio >= 0.5)
            listOf("地铁", "公交", "一卡通", "乘车码", "铁路", "12306").any { m.contains(it) } ->
                Triple(pickCat("交通"), "公共交通", false)
            listOf("瑞幸", "星巴克", "manner", "咖啡", "喜茶", "霸王茶姬", "奈雪", "蜜雪", "茶百道", "古茗").any { m.contains(it) } ->
                Triple(pickCat("餐饮"), "咖啡茶饮", false)
            listOf("外卖", "拉扎斯", "饿了么", "美团", "三快", "肯德基", "麦当劳", "必胜客").any { m.contains(it) } ->
                Triple(pickCat("餐饮"), "外卖水果", false)
            listOf("山姆", "盒马", "超市", "沃尔玛", "永辉", "奥乐齐", "罗森", "全家", "便利").any { m.contains(it) } ->
                Triple(pickCat("购物"), "日用百货", false)
            listOf("药房", "药店", "医院", "诊所", "门诊").any { m.contains(it) } ->
                Triple(pickCat("医疗"), "常备药品", false)
            else -> Triple(pickCat(if (dominantCat != "其他") dominantCat else "餐饮"), "", false)
        }
    }

    fun buildWorkspaceJson(store: LedgerStore, zone: ZoneId = ZoneId.systemDefault()): JSONObject = synchronized(store) {
        val db = store.writableDatabase
        PayeeAliasAndTrialReport.ensureTables(db)
        val validCategories = store.wechatExpenseCategories().toSet()
        val rules = store.merchantCategoryRules()

        val ym = YearMonth.now(zone)
        val monthStartMs = ym.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
        val monthEndMs = ym.plusMonths(1).atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()

        val expenses = ArrayList<ExpenseSnap>()
        db.rawQuery(
            """SELECT r.id, r.merchant, r.category, COALESCE(r.sub_category,''), r.amount, r.occurred_at,
                      COALESCE(r.reimburse_status,'NONE')
               FROM records r
               WHERE r.direction = 'EXPENSE' AND r.state = 'POSTED'
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)
               ORDER BY r.occurred_at DESC
               LIMIT 2500""",
            null,
        ).use { c ->
            while (c.moveToNext()) {
                expenses.add(
                    ExpenseSnap(
                        id = c.getLong(0),
                        merchant = c.getString(1).orEmpty().trim(),
                        category = c.getString(2).orEmpty(),
                        subCategory = SubcategoryCatalog.sanitizeOptional(c.getString(3).orEmpty()),
                        amountCents = if (c.isNull(4)) null else c.getLong(4),
                        occurredAt = c.getLong(5),
                        reimburseStatus = c.getString(6).orEmpty(),
                    ),
                )
            }
        }

        // Aliases & total purified counts
        val aliasItems = JSONArray()
        val existingRawAliases = HashSet<String>()
        var aliasPurifiedTotal = 0
        db.rawQuery(
            "SELECT raw_payee, display_name, updated_at, hit_count FROM payee_aliases ORDER BY hit_count DESC, updated_at DESC",
            null,
        ).use { c ->
            while (c.moveToNext()) {
                val rawP = c.getString(0)
                val disp = c.getString(1)
                val updatedAt = c.getLong(2)
                val hitCount = c.getInt(3)
                existingRawAliases.add(rawP.lowercase(Locale.ROOT))
                val ledgerMatches = expenses.count {
                    it.merchant.equals(disp, ignoreCase = true) || it.merchant.equals(rawP, ignoreCase = true)
                }
                val effectiveCount = maxOf(hitCount, ledgerMatches)
                aliasPurifiedTotal += effectiveCount
                aliasItems.put(
                    JSONObject()
                        .put("rawPayee", rawP)
                        .put("displayName", disp)
                        .put("updatedAt", updatedAt)
                        .put("hitCount", effectiveCount),
                )
            }
        }

        // Monthly & cumulative rule metrics + latest hit
        var monthExpenseCount = 0
        var monthMatchedCount = 0
        var reimburseProtectedCents = 0L
        var latestHitJson: JSONObject? = null

        for (exp in expenses) {
            val inMonth = exp.occurredAt in monthStartMs until monthEndMs
            if (inMonth) monthExpenseCount++
            val (won, _) = pickWinningRule(rules, exp.merchant, exp.amountCents, exp.occurredAt, zone)
            if (won != null) {
                if (inMonth) monthMatchedCount++
                if (won.autoReimburse && exp.amountCents != null && exp.amountCents > 0) {
                    reimburseProtectedCents += exp.amountCents
                }
                if (latestHitJson == null && exp.merchant.isNotEmpty()) {
                    latestHitJson = JSONObject()
                        .put("merchant", exp.merchant)
                        .put("amountCents", exp.amountCents ?: 0L)
                        .put("category", won.category)
                        .put("subCategory", won.subCategory)
                        .put("autoReimburse", won.autoReimburse)
                        .put("autoTag", won.autoTag)
                        .put("occurredAt", exp.occurredAt)
                }
            }
        }
        val totalMatchedCount = rules.sumOf { it.matchingBillCount }

        // Group unruled rememberable merchants for Smart Discovery & Hot Words
        data class MerchantAgg(
            val displayMerchant: String,
            var count: Int = 0,
            var scatterCount: Int = 0,
            var noSubCount: Int = 0,
            var nightCount: Int = 0,
            val catCounts: MutableMap<String, Int> = HashMap(),
            var latestAt: Long = 0L,
            var sampleAmountCents: Long = 0L,
        )

        val aggByKey = LinkedHashMap<String, MerchantAgg>()
        for (exp in expenses) {
            if (!store.isRememberableMerchant(exp.merchant)) continue
            val key = MerchantNames.key(exp.merchant) ?: continue
            val agg = aggByKey.getOrPut(key) { MerchantAgg(displayMerchant = exp.merchant, latestAt = exp.occurredAt, sampleAmountCents = exp.amountCents ?: 1850L) }
            agg.count++
            if (exp.category in setOf("其他", "购物")) agg.scatterCount++
            if (exp.subCategory.isEmpty()) agg.noSubCount++
            val hr = Instant.ofEpochMilli(exp.occurredAt).atZone(zone).hour
            if (hr >= 21 || hr < 5) agg.nightCount++
            agg.catCounts[exp.category] = (agg.catCounts[exp.category] ?: 0) + 1
        }

        // Hot words (top 5 frequent merchants)
        val hotMerchants = JSONArray()
        aggByKey.values
            .sortedWith(compareByDescending<MerchantAgg> { it.count }.thenByDescending { it.latestAt })
            .take(5)
            .forEach { agg ->
                val cleanShort = suggestCleanShopName(agg.displayMerchant) ?: agg.displayMerchant
                hotMerchants.put(cleanShort.take(12))
            }

        // Smart Discoveries: unruled merchants needing categorization/subcategorization
        val discoveries = JSONArray()
        aggByKey.values
            .filter { agg ->
                val (alreadyHit, _) = pickWinningRule(rules, agg.displayMerchant, agg.sampleAmountCents, agg.latestAt, zone)
                alreadyHit == null && (agg.scatterCount > 0 || agg.noSubCount > 0 || agg.count >= 2)
            }
            .sortedWith(
                compareByDescending<MerchantAgg> { (it.scatterCount * 3) + (it.noSubCount * 2) + it.count }
                    .thenByDescending { it.latestAt },
            )
            .take(3)
            .forEach { agg ->
                val dominantCat = agg.catCounts.maxByOrNull { it.value }?.key ?: "其他"
                val nightRatio = if (agg.count > 0) agg.nightCount.toDouble() / agg.count.toDouble() else 0.0
                val (sugCat, sugSub, sugReimburse) = inferSmartCategory(agg.displayMerchant, dominantCat, nightRatio, validCategories)
                val reason = when {
                    dominantCat == "其他" -> "散落「其他」"
                    agg.scatterCount > 0 && sugCat != dominantCat -> "散落「$dominantCat」"
                    nightRatio >= 0.5 && sugReimburse -> "21:00 后乘车"
                    agg.noSubCount > 0 && sugSub.isNotEmpty() -> "未设二级子类"
                    else -> "高频重复记账"
                }
                discoveries.put(
                    JSONObject()
                        .put("merchantName", agg.displayMerchant)
                        .put("count", agg.count)
                        .put("reason", reason)
                        .put("suggestedCategory", sugCat)
                        .put("suggestedSubCategory", sugSub)
                        .put("suggestedAfterHour", if (nightRatio >= 0.5 && sugReimburse) 21 else -1)
                        .put("suggestedAutoReimburse", sugReimburse),
                )
            }

        // Corporate Payee Cleanup Candidates
        val aliasCandidates = JSONArray()
        aggByKey.values
            .filter { agg -> agg.displayMerchant.lowercase(Locale.ROOT) !in existingRawAliases }
            .mapNotNull { agg ->
                val clean = suggestCleanShopName(agg.displayMerchant) ?: return@mapNotNull null
                Triple(agg, clean, agg.count)
            }
            .sortedByDescending { it.third }
            .take(3)
            .forEach { (agg, cleanName, cnt) ->
                aliasCandidates.put(
                    JSONObject()
                        .put("rawPayee", agg.displayMerchant)
                        .put("suggestedDisplayName", cleanName)
                        .put("count", cnt),
                )
            }

        // Sample bills for Sandbox quick chips
        val sampleBills = JSONArray()
        expenses.filter { it.merchant.isNotBlank() && (it.amountCents ?: 0L) > 0L }
            .distinctBy { it.merchant }
            .take(3)
            .forEach { exp ->
                val hr = Instant.ofEpochMilli(exp.occurredAt).atZone(zone)
                val hhmm = String.format(Locale.ROOT, "%02d:%02d", hr.hour, hr.minute)
                sampleBills.put(
                    JSONObject()
                        .put("merchant", exp.merchant)
                        .put("amountCents", exp.amountCents ?: 1850L)
                        .put("time", hhmm)
                        .put("hour", hr.hour),
                )
            }

        val rulesJson = JSONArray()
        for (rule in rules) {
            rulesJson.put(
                JSONObject()
                    .put("merchantKey", rule.merchantKey)
                    .put("merchantName", rule.merchantName)
                    .put("category", rule.category)
                    .put("subCategory", rule.subCategory)
                    .put("updatedAt", rule.updatedAt)
                    .put("matchingBillCount", rule.matchingBillCount)
                    .put("matchMode", rule.matchMode)
                    .put("targetBookUid", rule.targetBookUid ?: JSONObject.NULL)
                    .put("autoTag", rule.autoTag)
                    .put("autoReimburse", rule.autoReimburse)
                    .put("minAmountCents", rule.minAmountCents)
                    .put("afterHour", rule.afterHour),
            )
        }

        val hitRatePct = if (monthExpenseCount > 0) {
            ((monthMatchedCount * 100.0) / monthExpenseCount.toDouble()).toInt().coerceIn(0, 100)
        } else 0

        return JSONObject()
            .put("ok", true)
            .put("rules", rulesJson)
            .put("aliases", aliasItems)
            .put("discoveries", discoveries)
            .put("aliasCandidates", aliasCandidates)
            .put("hotMerchants", hotMerchants)
            .put("sampleBills", sampleBills)
            .put(
                "stats",
                JSONObject()
                    .put("ruleCount", rules.size)
                    .put("aliasCount", aliasItems.length())
                    .put("monthMatchedCount", monthMatchedCount)
                    .put("monthExpenseCount", monthExpenseCount)
                    .put("hitRatePct", hitRatePct)
                    .put("totalMatchedCount", totalMatchedCount)
                    .put("reimburseProtectedCents", reimburseProtectedCents)
                    .put("aliasPurifiedCount", aliasPurifiedTotal)
                    .put("latestHit", latestHitJson ?: JSONObject.NULL),
            )
    }

    fun previewRuleHits(
        store: LedgerStore,
        matchMode: String,
        merchantName: String,
        minAmountCents: Long,
        afterHour: Int,
        zone: ZoneId = ZoneId.systemDefault(),
    ): JSONObject = synchronized(store) {
        val cleanMode = if (matchMode.equals("CONTAINS", ignoreCase = true)) "CONTAINS" else "EXACT"
        val cleanName = merchantName.trim()
        if (cleanName.isEmpty() || (cleanMode == "CONTAINS" && cleanName.length < 2)) {
            return JSONObject().put("ok", true).put("matchingCount", 0)
        }
        val exactKey = if (cleanMode == "EXACT") MerchantNames.key(cleanName) else "contains:preview"
        if (exactKey == null) {
            return JSONObject().put("ok", true).put("matchingCount", 0)
        }
        val probe = MerchantCategoryRule(
            merchantKey = exactKey,
            merchantName = cleanName,
            category = "餐饮",
            updatedAt = 0L,
            matchingBillCount = 0,
            matchMode = cleanMode,
            minAmountCents = minAmountCents.coerceAtLeast(0L),
            afterHour = afterHour.coerceIn(-1, 23),
        )
        var count = 0
        store.readableDatabase.rawQuery(
            """SELECT r.merchant, r.amount, r.occurred_at
               FROM records r
               WHERE r.direction = 'EXPENSE'
                 AND NOT EXISTS(SELECT 1 FROM record_deletions d WHERE d.record_id = r.id)""",
            null,
        ).use { c ->
            while (c.moveToNext()) {
                val m = c.getString(0).orEmpty()
                val amt = if (c.isNull(1)) null else c.getLong(1)
                val occ = c.getLong(2)
                if (ruleMatches(probe, m, amt, occ, zone)) count++
            }
        }
        return JSONObject().put("ok", true).put("matchingCount", count)
    }

    fun simulatePipeline(
        store: LedgerStore,
        rawMerchant: String,
        amountCents: Long,
        hour: Int,
        zone: ZoneId = ZoneId.systemDefault(),
    ): JSONObject = synchronized(store) {
        val db = store.writableDatabase
        PayeeAliasAndTrialReport.ensureTables(db)
        val cleanRaw = rawMerchant.trim()
        if (cleanRaw.isEmpty()) {
            return JSONObject().put("ok", false).put("error", "请输入模拟商户名称")
        }
        val aliasDisplay = PayeeAliasAndTrialReport.lookupDisplayName(db, cleanRaw)
        val effectiveMerchant = aliasDisplay ?: cleanRaw
        val safeHour = hour.coerceIn(0, 23)
        val simulatedMs = LocalDate.now(zone).atTime(LocalTime.of(safeHour, 30)).atZone(zone).toInstant().toEpochMilli()

        val rules = store.merchantCategoryRules()
        val (won, totalCandidateHits) = pickWinningRule(rules, effectiveMerchant, amountCents, simulatedMs, zone)
            .let { firstTry ->
                if (firstTry.first != null || effectiveMerchant == cleanRaw) firstTry
                else pickWinningRule(rules, cleanRaw, amountCents, simulatedMs, zone)
            }

        val targetBookName = won?.targetBookUid?.let { uid -> store.getBook(uid)?.name } ?: ""
        val ruleIndex = if (won != null) rules.indexOfFirst { it.merchantKey == won.merchantKey } + 1 else 0
        val priorityReason = when {
            won == null -> "未命中已建规则，将按默认分类入账"
            won.matchMode == "EXACT" && totalCandidateHits > 1 -> "精确商户规则优先于模糊关键词规则"
            won.afterHour >= 0 && won.minAmountCents > 0L -> "同时满足「${won.merchantName} + 满额 + 时段」限定"
            won.afterHour >= 0 -> "满足「含“${won.merchantName}” + ${String.format(Locale.ROOT, "%02d:00", won.afterHour)}后」条件"
            won.minAmountCents > 0L -> "满足「${won.merchantName} + 满额门槛」条件"
            totalCandidateHits > 1 -> "多条关键词同时匹配，长关键词精确度更高优先命中"
            won.matchMode == "CONTAINS" -> "包含关键词「${won.merchantName}」匹配成功"
            else -> "精确商户「${won.merchantName}」直接命中"
        }

        val ruleObj = if (won != null) {
            JSONObject()
                .put("index", ruleIndex)
                .put("merchantKey", won.merchantKey)
                .put("merchantName", won.merchantName)
                .put("matchMode", won.matchMode)
                .put("category", won.category)
                .put("subCategory", won.subCategory)
                .put("autoTag", won.autoTag)
                .put("autoReimburse", won.autoReimburse)
                .put("targetBookUid", won.targetBookUid ?: JSONObject.NULL)
                .put("targetBookName", targetBookName)
                .put("minAmountCents", won.minAmountCents)
                .put("afterHour", won.afterHour)
        } else JSONObject.NULL

        return JSONObject()
            .put("ok", true)
            .put("rawMerchant", cleanRaw)
            .put("effectiveMerchant", effectiveMerchant)
            .put("aliasMatched", aliasDisplay != null)
            .put("suggestedCleanName", suggestCleanShopName(cleanRaw) ?: JSONObject.NULL)
            .put("candidateHitCount", totalCandidateHits)
            .put("priorityReason", priorityReason)
            .put("matchedRule", ruleObj)
    }
}
