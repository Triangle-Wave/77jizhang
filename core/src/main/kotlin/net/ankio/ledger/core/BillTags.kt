package net.ankio.ledger.core

import java.util.Locale

/** Extracts, normalizes, and toggles inline #hashtags in bill notes without mutating core schemas. */
object BillTags {
    const val MAX_TAGS_PER_RECORD = 10
    const val MAX_TAG_LENGTH = 20

    private val inlineTagRegex = Regex("#([^\\s#,，;；/、#]{1,20})")
    private val legacyQianjiRegex = Regex("(?:^|[；;]\\s*)标签：([^；;\\r\\n]+)")
    private val legacySplitRegex = Regex("[,，、/\\s]+")
    private val disallowedChars = setOf(',', '，', ';', '；', '/', '、', '#')

    fun normalizeTagName(raw: String?): String? {
        if (raw == null) return null
        val cleaned = raw.trim().trimStart('#').trim()
        if (cleaned.isEmpty() || cleaned.length > MAX_TAG_LENGTH) return null
        if (cleaned.any { it.isWhitespace() || it.isISOControl() || it in disallowedChars }) return null
        return cleaned
    }

    fun extract(note: String?): List<String> {
        if (note.isNullOrBlank()) return emptyList()
        val result = mutableListOf<String>()
        val seen = mutableSetOf<String>()

        fun addIfValid(candidate: String?) {
            if (result.size >= MAX_TAGS_PER_RECORD) return
            val normalized = normalizeTagName(candidate) ?: return
            if (seen.add(normalized.lowercase(Locale.ROOT))) {
                result.add(normalized)
            }
        }

        for (match in inlineTagRegex.findAll(note)) {
            addIfValid(match.groupValues[1])
            if (result.size >= MAX_TAGS_PER_RECORD) return result
        }
        for (match in legacyQianjiRegex.findAll(note)) {
            val parts = match.groupValues[1].split(legacySplitRegex)
            for (part in parts) {
                addIfValid(part)
                if (result.size >= MAX_TAGS_PER_RECORD) return result
            }
        }
        return result
    }

    fun contains(note: String?, rawTag: String): Boolean {
        val target = normalizeTagName(rawTag)?.lowercase(Locale.ROOT) ?: return false
        return extract(note).any { it.lowercase(Locale.ROOT) == target }
    }

    fun toggle(note: String, rawTag: String, maxLength: Int = 500): String {
        val tag = normalizeTagName(rawTag) ?: throw IllegalArgumentException("标签格式无效")
        val targetKey = tag.lowercase(Locale.ROOT)
        var removed = false
        val stripped = inlineTagRegex.replace(note) { match ->
            if (match.groupValues[1].lowercase(Locale.ROOT) == targetKey) {
                removed = true
                ""
            } else {
                match.value
            }
        }
        if (removed) {
            return stripped
                .replace(Regex("[ \\t]{2,}"), " ")
                .replace(Regex(" ?\\r?\\n ?"), "\n")
                .trim()
        }
        val current = note.trim()
        val suffix = "#$tag"
        val next = if (current.isEmpty()) suffix else "$current $suffix"
        require(next.length <= maxLength) { "备注长度已达上限" }
        return next
    }

    fun appendImportedTags(rawNote: String, rawTags: Collection<String>, maxLength: Int = 500): String {
        var current = rawNote.trim()
        if (current.length > maxLength) {
            current = current.take(maxLength).trimEnd()
        }
        val existing = extract(current).mapTo(mutableSetOf()) { it.lowercase(Locale.ROOT) }
        for (raw in rawTags) {
            if (existing.size >= MAX_TAGS_PER_RECORD) break
            val tag = normalizeTagName(raw) ?: continue
            val key = tag.lowercase(Locale.ROOT)
            if (key in existing) continue
            val token = "#$tag"
            val candidate = if (current.isEmpty()) token else "$current $token"
            if (candidate.length > maxLength) break
            current = candidate
            existing.add(key)
        }
        return current
    }
}
