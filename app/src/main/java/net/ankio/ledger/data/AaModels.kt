package net.ankio.ledger.data

import android.content.ContentValues
import android.database.sqlite.SQLiteDatabase
import net.ankio.ledger.core.Money
import org.json.JSONArray
import org.json.JSONObject

data class AaRecordMeta(
    val kind: String = KIND_EXPENSE,
    val payer: String? = null,
    val mode: String = MODE_EQUAL,
    val members: List<String> = emptyList(),
    val shares: Map<String, Int> = emptyMap(),
    val amounts: Map<String, Long> = emptyMap(),
    val settleTo: String? = null,
) {
    val isDefault: Boolean
        get() = kind == KIND_EXPENSE &&
            payer == null &&
            mode == MODE_EQUAL &&
            members.isEmpty() &&
            shares.isEmpty() &&
            amounts.isEmpty() &&
            settleTo == null

    companion object {
        const val KIND_EXPENSE = "EXPENSE"
        const val KIND_REFUND = "REFUND"
        const val KIND_SETTLEMENT = "SETTLEMENT"
        const val KIND_EXCLUDED = "EXCLUDED"

        const val MODE_EQUAL = "EQUAL"
        const val MODE_SHARES = "SHARES"
        const val MODE_AMOUNTS = "AMOUNTS"
    }
}

data class AaBookProfile(
    val bookUid: String,
    val localEnabled: Boolean = false,
    val selfAlias: String = "我",
    val virtualMembers: List<String> = emptyList(),
    val updatedAt: Long = 0L,
)

object AaModels {
    const val MAX_VIRTUAL_MEMBERS = 12
    const val MAX_SPLIT_MEMBERS = 15
    const val MAX_SHARE_WEIGHT = 10_000

    /** Deterministic predicate matching canonical compact aa_meta (key order-independent). */
    const val NOT_SETTLEMENT_SQL = "COALESCE(r.aa_meta,'') NOT LIKE '%\"kind\":\"SETTLEMENT\"%'"

    private val ALLOWED_KINDS = setOf(
        AaRecordMeta.KIND_EXPENSE,
        AaRecordMeta.KIND_REFUND,
        AaRecordMeta.KIND_SETTLEMENT,
        AaRecordMeta.KIND_EXCLUDED,
    )
    private val ALLOWED_MODES = setOf(
        AaRecordMeta.MODE_EQUAL,
        AaRecordMeta.MODE_SHARES,
        AaRecordMeta.MODE_AMOUNTS,
    )

    fun ensureTables(db: SQLiteDatabase) {
        val recCols = db.rawQuery("PRAGMA table_info(records)", null).use { c ->
            buildSet { while (c.moveToNext()) add(c.getString(1)) }
        }
        if ("aa_meta" !in recCols) {
            db.execSQL("ALTER TABLE records ADD COLUMN aa_meta TEXT NOT NULL DEFAULT ''")
        }
        db.execSQL(
            """CREATE TABLE IF NOT EXISTS aa_book_profiles (
                book_uid TEXT PRIMARY KEY NOT NULL,
                local_enabled INTEGER NOT NULL DEFAULT 0,
                self_alias TEXT NOT NULL DEFAULT '我',
                virtual_members_json TEXT NOT NULL DEFAULT '[]',
                updated_at INTEGER NOT NULL DEFAULT 0
            )""",
        )
    }

    fun normalizeMemberName(raw: String?): String? {
        val trimmed = raw?.trim()?.removePrefix("@")?.trim().orEmpty()
        if (trimmed.isEmpty() || trimmed.length > 20) return null
        for (ch in trimmed) {
            if (ch < ' ' || ch == ',' || ch == '"' || ch == '\\') return null
        }
        return trimmed
    }

    fun normalizeMemberList(raw: List<String>, maxCount: Int = MAX_SPLIT_MEMBERS): List<String> =
        raw.mapNotNull(::normalizeMemberName).distinct().take(maxCount)

    fun readProfile(db: SQLiteDatabase, bookUid: String): AaBookProfile? =
        db.query(
            "aa_book_profiles",
            arrayOf("book_uid", "local_enabled", "self_alias", "virtual_members_json", "updated_at"),
            "book_uid = ?",
            arrayOf(bookUid),
            null,
            null,
            null,
        ).use { c ->
            if (!c.moveToFirst()) null
            else AaBookProfile(
                bookUid = c.getString(0),
                localEnabled = c.getInt(1) == 1,
                selfAlias = normalizeMemberName(c.getString(2)) ?: "我",
                virtualMembers = decodeStringList(c.getString(3)),
                updatedAt = c.getLong(4),
            )
        }

    fun readAllProfiles(db: SQLiteDatabase): Map<String, AaBookProfile> =
        db.query(
            "aa_book_profiles",
            arrayOf("book_uid", "local_enabled", "self_alias", "virtual_members_json", "updated_at"),
            null,
            null,
            null,
            null,
            null,
        ).use { c ->
            buildMap {
                while (c.moveToNext()) {
                    val uid = c.getString(0)
                    put(
                        uid,
                        AaBookProfile(
                            bookUid = uid,
                            localEnabled = c.getInt(1) == 1,
                            selfAlias = normalizeMemberName(c.getString(2)) ?: "我",
                            virtualMembers = decodeStringList(c.getString(3)),
                            updatedAt = c.getLong(4),
                        ),
                    )
                }
            }
        }

    fun writeProfile(db: SQLiteDatabase, profile: AaBookProfile) {
        val cleanAlias = normalizeMemberName(profile.selfAlias) ?: "我"
        val cleanVirtual = normalizeMemberList(profile.virtualMembers, MAX_VIRTUAL_MEMBERS)
            .filter { it != cleanAlias }
        db.insertWithOnConflict(
            "aa_book_profiles",
            null,
            ContentValues().apply {
                put("book_uid", profile.bookUid)
                put("local_enabled", if (profile.localEnabled) 1 else 0)
                put("self_alias", cleanAlias)
                put("virtual_members_json", encodeStringList(cleanVirtual))
                put("updated_at", profile.updatedAt)
            },
            SQLiteDatabase.CONFLICT_REPLACE,
        )
    }

    fun deleteProfile(db: SQLiteDatabase, bookUid: String) {
        db.delete("aa_book_profiles", "book_uid = ?", arrayOf(bookUid))
    }

    fun normalize(raw: AaRecordMeta): AaRecordMeta {
        val kind = raw.kind.trim().uppercase().takeIf { it in ALLOWED_KINDS } ?: AaRecordMeta.KIND_EXPENSE
        val payer = normalizeMemberName(raw.payer)
        if (kind == AaRecordMeta.KIND_SETTLEMENT) {
            val to = normalizeMemberName(raw.settleTo)?.takeIf { it != payer }
            return AaRecordMeta(kind = kind, payer = payer, settleTo = to)
        }
        if (kind == AaRecordMeta.KIND_EXCLUDED) {
            return AaRecordMeta(kind = kind, payer = payer)
        }
        val mode = raw.mode.trim().uppercase().takeIf { it in ALLOWED_MODES } ?: AaRecordMeta.MODE_EQUAL
        val members = normalizeMemberList(raw.members, MAX_SPLIT_MEMBERS)
        val shares = if (mode == AaRecordMeta.MODE_SHARES) {
            raw.shares.entries.mapNotNull { (k, v) ->
                val clean = normalizeMemberName(k) ?: return@mapNotNull null
                val w = v.coerceIn(0, MAX_SHARE_WEIGHT)
                if (w > 0) clean to w else null
            }.toMap()
        } else {
            emptyMap()
        }
        val amounts = if (mode == AaRecordMeta.MODE_AMOUNTS) {
            raw.amounts.entries.mapNotNull { (k, v) ->
                val clean = normalizeMemberName(k) ?: return@mapNotNull null
                val c = v.coerceIn(0L, Money.MAX_CENTS)
                if (c > 0L) clean to c else null
            }.toMap()
        } else {
            emptyMap()
        }
        val effectiveMembers = when (mode) {
            AaRecordMeta.MODE_SHARES -> shares.keys.toList()
            AaRecordMeta.MODE_AMOUNTS -> amounts.keys.toList()
            else -> members
        }
        return AaRecordMeta(
            kind = kind,
            payer = payer,
            mode = mode,
            members = effectiveMembers,
            shares = shares,
            amounts = amounts,
            settleTo = null,
        )
    }

    fun encode(raw: AaRecordMeta): String {
        val m = normalize(raw)
        if (m.isDefault) return ""
        val sb = StringBuilder("{")
        var first = true
        fun comma() {
            if (first) first = false else sb.append(',')
        }
        if (m.kind != AaRecordMeta.KIND_EXPENSE) {
            comma(); sb.append("\"kind\":"); appendJsonString(sb, m.kind)
        }
        if (m.payer != null) {
            comma(); sb.append("\"payer\":"); appendJsonString(sb, m.payer)
        }
        if (m.mode != AaRecordMeta.MODE_EQUAL) {
            comma(); sb.append("\"mode\":"); appendJsonString(sb, m.mode)
        }
        if (m.members.isNotEmpty() && m.mode == AaRecordMeta.MODE_EQUAL) {
            comma(); sb.append("\"members\":").append(encodeStringList(m.members))
        }
        if (m.shares.isNotEmpty()) {
            comma(); sb.append("\"shares\":{")
            m.shares.entries.forEachIndexed { idx, (k, v) ->
                if (idx > 0) sb.append(',')
                appendJsonString(sb, k); sb.append(':').append(v)
            }
            sb.append('}')
        }
        if (m.amounts.isNotEmpty()) {
            comma(); sb.append("\"amounts\":{")
            m.amounts.entries.forEachIndexed { idx, (k, v) ->
                if (idx > 0) sb.append(',')
                appendJsonString(sb, k); sb.append(':').append(v)
            }
            sb.append('}')
        }
        if (m.settleTo != null) {
            comma(); sb.append("\"settleTo\":"); appendJsonString(sb, m.settleTo)
        }
        sb.append('}')
        return sb.toString()
    }

    fun canonicalize(rawText: String?): String =
        if (rawText.isNullOrBlank()) "" else encode(parseOrDefault(rawText))

    fun fromJson(obj: JSONObject?): AaRecordMeta {
        if (obj == null) return AaRecordMeta()
        val rawKind = if (obj.has("kind") && !obj.isNull("kind")) {
            (obj.opt("kind") as? String)?.trim()?.uppercase()
                ?.takeIf { it in ALLOWED_KINDS }
                ?: throw IllegalArgumentException("AA 记录类型无效")
        } else {
            AaRecordMeta.KIND_EXPENSE
        }
        val rawPayer = if (obj.has("payer") && !obj.isNull("payer")) {
            val s = obj.opt("payer") as? String ?: throw IllegalArgumentException("垫付人名称无效")
            if (s.trim().isEmpty()) null else normalizeMemberName(s) ?: throw IllegalArgumentException("垫付人名称无效")
        } else {
            null
        }
        val rawSettleTo = if (obj.has("settleTo") && !obj.isNull("settleTo")) {
            val s = obj.opt("settleTo") as? String ?: throw IllegalArgumentException("收款成员名称无效")
            if (s.trim().isEmpty()) null else normalizeMemberName(s) ?: throw IllegalArgumentException("收款成员名称无效")
        } else {
            null
        }
        val rawMode = if (obj.has("mode") && !obj.isNull("mode")) {
            (obj.opt("mode") as? String)?.trim()?.uppercase()
                ?.takeIf { it in ALLOWED_MODES }
                ?: throw IllegalArgumentException("AA 分摊模式无效")
        } else {
            AaRecordMeta.MODE_EQUAL
        }
        val rawMembers = if (obj.has("members") && !obj.isNull("members")) {
            val arr = obj.optJSONArray("members") ?: throw IllegalArgumentException("分摊成员列表无效")
            require(arr.length() <= MAX_SPLIT_MEMBERS) { "分摊成员过多" }
            (0 until arr.length()).map { i ->
                val s = arr.opt(i) as? String ?: throw IllegalArgumentException("分摊成员名称无效")
                normalizeMemberName(s) ?: throw IllegalArgumentException("分摊成员名称无效")
            }
        } else {
            emptyList()
        }
        val rawShares = if (obj.has("shares") && !obj.isNull("shares")) {
            val mapObj = obj.optJSONObject("shares") ?: throw IllegalArgumentException("分摊份数格式无效")
            buildMap {
                val keys = mapObj.keys()
                while (keys.hasNext()) {
                    val key = keys.next()
                    val clean = normalizeMemberName(key) ?: throw IllegalArgumentException("分摊成员名称无效")
                    val num = (mapObj.opt(key) as? Number)?.toInt() ?: throw IllegalArgumentException("分摊份数无效")
                    require(num in 0..MAX_SHARE_WEIGHT) { "分摊份数超出范围" }
                    if (num > 0) put(clean, num)
                }
            }
        } else {
            emptyMap()
        }
        val rawAmounts = if (obj.has("amounts") && !obj.isNull("amounts")) {
            val mapObj = obj.optJSONObject("amounts") ?: throw IllegalArgumentException("分摊金额格式无效")
            buildMap {
                val keys = mapObj.keys()
                while (keys.hasNext()) {
                    val key = keys.next()
                    val clean = normalizeMemberName(key) ?: throw IllegalArgumentException("分摊成员名称无效")
                    val num = (mapObj.opt(key) as? Number)?.toLong() ?: throw IllegalArgumentException("分摊金额无效")
                    require(num in 0L..Money.MAX_CENTS) { "分摊金额超出范围" }
                    if (num > 0L) put(clean, num)
                }
            }
        } else {
            emptyMap()
        }
        return normalize(
            AaRecordMeta(
                kind = rawKind,
                payer = rawPayer,
                mode = rawMode,
                members = rawMembers,
                shares = rawShares,
                amounts = rawAmounts,
                settleTo = rawSettleTo,
            ),
        )
    }

    fun toJsonObject(raw: AaRecordMeta): JSONObject {
        val m = normalize(raw)
        return JSONObject().apply {
            if (m.kind != AaRecordMeta.KIND_EXPENSE) put("kind", m.kind)
            if (m.payer != null) put("payer", m.payer)
            if (m.mode != AaRecordMeta.MODE_EQUAL) put("mode", m.mode)
            if (m.members.isNotEmpty() && m.mode == AaRecordMeta.MODE_EQUAL) put("members", JSONArray(m.members))
            if (m.shares.isNotEmpty()) put("shares", JSONObject(m.shares.mapValues { it.value }))
            if (m.amounts.isNotEmpty()) put("amounts", JSONObject(m.amounts.mapValues { it.value }))
            if (m.settleTo != null) put("settleTo", m.settleTo)
        }
    }

    /** Pure-Kotlin JSON parser so JVM unit tests run cleanly without Android org.json stubs. */
    fun parseOrDefault(rawText: String?): AaRecordMeta {
        val text = rawText?.trim().orEmpty()
        if (text.isEmpty() || !text.startsWith('{')) return AaRecordMeta()
        val parsed = runCatching { SimpleJsonParser(text).readObject() }.getOrNull() ?: return AaRecordMeta()
        val kind = (parsed["kind"] as? String)?.trim()?.uppercase()?.takeIf { it in ALLOWED_KINDS } ?: AaRecordMeta.KIND_EXPENSE
        val payer = normalizeMemberName(parsed["payer"] as? String)
        val settleTo = normalizeMemberName(parsed["settleTo"] as? String)
        val mode = (parsed["mode"] as? String)?.trim()?.uppercase()?.takeIf { it in ALLOWED_MODES } ?: AaRecordMeta.MODE_EQUAL
        val members = (parsed["members"] as? List<*>)?.mapNotNull { normalizeMemberName(it as? String) }.orEmpty()
        val shares = (parsed["shares"] as? Map<*, *>)?.entries?.mapNotNull { (k, v) ->
            val name = normalizeMemberName(k as? String) ?: return@mapNotNull null
            val num = (v as? Number)?.toInt()?.coerceIn(0, MAX_SHARE_WEIGHT) ?: return@mapNotNull null
            if (num > 0) name to num else null
        }?.toMap().orEmpty()
        val amounts = (parsed["amounts"] as? Map<*, *>)?.entries?.mapNotNull { (k, v) ->
            val name = normalizeMemberName(k as? String) ?: return@mapNotNull null
            val num = (v as? Number)?.toLong()?.coerceIn(0L, Money.MAX_CENTS) ?: return@mapNotNull null
            if (num > 0L) name to num else null
        }?.toMap().orEmpty()
        return normalize(
            AaRecordMeta(
                kind = kind,
                payer = payer,
                mode = mode,
                members = members,
                shares = shares,
                amounts = amounts,
                settleTo = settleTo,
            ),
        )
    }

    fun replaceMemberInMeta(rawAaMeta: String?, oldMember: String, newMember: String): String {
        val oldClean = normalizeMemberName(oldMember) ?: return canonicalize(rawAaMeta)
        val newClean = normalizeMemberName(newMember) ?: return canonicalize(rawAaMeta)
        if (oldClean == newClean) return canonicalize(rawAaMeta)
        val m = parseOrDefault(rawAaMeta)
        if (m.isDefault) return ""
        val nextPayer = if (m.payer == oldClean) newClean else m.payer
        val nextSettleTo = if (m.settleTo == oldClean) newClean else m.settleTo
        val nextMembers = m.members.map { if (it == oldClean) newClean else it }.distinct()
        val nextShares = linkedMapOf<String, Int>()
        m.shares.forEach { (k, v) ->
            val targetKey = if (k == oldClean) newClean else k
            nextShares[targetKey] = ((nextShares[targetKey] ?: 0) + v).coerceAtMost(MAX_SHARE_WEIGHT)
        }
        val nextAmounts = linkedMapOf<String, Long>()
        m.amounts.forEach { (k, v) ->
            val targetKey = if (k == oldClean) newClean else k
            nextAmounts[targetKey] = ((nextAmounts[targetKey] ?: 0L) + v).coerceAtMost(Money.MAX_CENTS)
        }
        return encode(
            m.copy(
                payer = nextPayer,
                members = nextMembers,
                shares = nextShares,
                amounts = nextAmounts,
                settleTo = nextSettleTo,
            ),
        )
    }

    fun encodeStringList(list: List<String>): String = buildString {
        append('[')
        list.forEachIndexed { idx, s ->
            if (idx > 0) append(',')
            appendJsonString(this, s)
        }
        append(']')
    }

    fun decodeStringList(json: String?): List<String> {
        val text = json?.trim().orEmpty()
        if (text.isEmpty() || !text.startsWith('[')) return emptyList()
        val arr = runCatching { SimpleJsonParser(text).readArray() }.getOrNull() ?: return emptyList()
        return arr.mapNotNull { normalizeMemberName(it as? String) }.distinct()
    }

    private fun appendJsonString(sb: StringBuilder, text: String) {
        sb.append('"')
        for (ch in text) {
            when (ch) {
                '"' -> sb.append("\\\"")
                '\\' -> sb.append("\\\\")
                '\b' -> sb.append("\\b")
                '\n' -> sb.append("\\n")
                '\r' -> sb.append("\\r")
                '\t' -> sb.append("\\t")
                else -> if (ch < ' ') sb.append("\\u%04x".format(ch.code)) else sb.append(ch)
            }
        }
        sb.append('"')
    }

    private class SimpleJsonParser(private val s: String) {
        private var pos = 0

        fun readObject(): Map<String, Any?> {
            skipWs()
            require(nextChar() == '{')
            val out = linkedMapOf<String, Any?>()
            skipWs()
            if (peekChar() == '}') {
                pos++
                return out
            }
            while (pos < s.length) {
                skipWs()
                val key = readString()
                skipWs()
                require(nextChar() == ':')
                skipWs()
                out[key] = readValue()
                skipWs()
                when (nextChar()) {
                    ',' -> continue
                    '}' -> return out
                    else -> error("Invalid JSON object")
                }
            }
            error("Unterminated JSON object")
        }

        fun readArray(): List<Any?> {
            skipWs()
            require(nextChar() == '[')
            val out = mutableListOf<Any?>()
            skipWs()
            if (peekChar() == ']') {
                pos++
                return out
            }
            while (pos < s.length) {
                skipWs()
                out.add(readValue())
                skipWs()
                when (nextChar()) {
                    ',' -> continue
                    ']' -> return out
                    else -> error("Invalid JSON array")
                }
            }
            error("Unterminated JSON array")
        }

        private fun readValue(): Any? {
            skipWs()
            return when (peekChar()) {
                '"' -> readString()
                '{' -> readObject()
                '[' -> readArray()
                't' -> { expect("true"); true }
                'f' -> { expect("false"); false }
                'n' -> { expect("null"); null }
                else -> readNumber()
            }
        }

        private fun readString(): String {
            require(nextChar() == '"')
            val sb = StringBuilder()
            while (pos < s.length) {
                val ch = s[pos++]
                if (ch == '"') return sb.toString()
                if (ch == '\\') {
                    val esc = s[pos++]
                    when (esc) {
                        '"', '\\', '/' -> sb.append(esc)
                        'b' -> sb.append('\b')
                        'f' -> sb.append('\u000C')
                        'n' -> sb.append('\n')
                        'r' -> sb.append('\r')
                        't' -> sb.append('\t')
                        'u' -> {
                            val code = s.substring(pos, pos + 4).toInt(16)
                            sb.append(code.toChar())
                            pos += 4
                        }
                        else -> sb.append(esc)
                    }
                } else {
                    sb.append(ch)
                }
            }
            error("Unterminated JSON string")
        }

        private fun readNumber(): Long {
            val start = pos
            if (s[pos] == '-') pos++
            while (pos < s.length && (s[pos].isDigit() || s[pos] == '.')) pos++
            val raw = s.substring(start, pos)
            return raw.substringBefore('.').toLong()
        }

        private fun skipWs() {
            while (pos < s.length && s[pos].isWhitespace()) pos++
        }

        private fun peekChar(): Char = s[pos]
        private fun nextChar(): Char = s[pos++]
        private fun expect(lit: String) {
            require(s.startsWith(lit, pos))
            pos += lit.length
        }
    }
}
