package net.ankio.ledger.capture

import android.view.accessibility.AccessibilityNodeInfo
import net.ankio.ledger.core.PaymentPage
import org.json.JSONObject

/**
 * 有界 BFS 读取节点文本。上限 400 节点 / 64 层 / 16000 字符 / 单节点 80 子节点。
 * 遇到 isEditable 或 isPassword 立即判定为敏感页并返回 editable=true。
 * 被裁剪（超限）时返回 null，调用方必须按不可读处理。
 */
internal fun readPageTree(
    root: AccessibilityNodeInfo,
    packageName: String,
    windowId: Int,
    activity: String,
    detail: JSONObject,
): PaymentPage? {
    val queue = java.util.ArrayDeque<Pair<AccessibilityNodeInfo, Int>>()
    queue.add(root to 0)
    val texts = mutableListOf<String>(); var editable = false; var count = 0; var chars = 0; var clipped = false
    try {
        while (queue.isNotEmpty()) {
            val (node, depth) = queue.removeFirst()
            try {
                if (++count > 400 || depth > 64) {
                    detail.put("limit", if (count > 400) "nodes" else "depth").put("depth", depth)
                    clipped = true; break
                }
                if (node.isVisibleToUser) {
                    if (node.isEditable || node.isPassword) { editable = true; break }
                    listOfNotNull(node.text?.toString(), node.contentDescription?.toString()).distinct().forEach {
                        chars += it.length
                        if (it.isNotBlank() && it.length <= 2048) texts.add(it)
                    }
                }
                if (chars > 16000) { detail.put("limit", "text"); clipped = true; break }
                for (i in 0 until node.childCount.coerceAtMost(80)) node.getChild(i)?.let { queue.add(it to depth + 1) }
                if (node.childCount > 80) { detail.put("limit", "children"); clipped = true }
            } finally { node.recycle() }
        }
    } finally { queue.forEach { it.first.recycle() } }
    detail.put("nodes", count).put("textCount", texts.size).put("editable", editable)
    return if (clipped) null else PaymentPage(packageName, windowId, activity, texts, editable)
}
