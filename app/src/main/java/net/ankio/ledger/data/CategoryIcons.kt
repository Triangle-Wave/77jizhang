package net.ankio.ledger.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.graphics.drawable.Drawable
import android.net.Uri
import android.util.Base64
import android.util.Log
import net.ankio.ledger.core.Direction
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import kotlin.math.roundToInt

internal class CategoryIcons(private val context: Context) {
    companion object {
        const val ASSETS = "web/themes/theme-2/assets/category-icons"
        const val ASSETS_THEME_THREE = "web/themes/theme-3/assets/category-icons"
        const val MAX_PHOTO_TEXT = 220_000
        const val PHOTO_PREFIX = "photo:"
        private const val SIZE = 192
        private val digestPattern = Regex("[a-f0-9]{64}")
        private val bookPattern = Regex("ledger(?:-cloud-[a-f0-9-]{36})?\\.db")
        private val expense = mapOf(
            "餐饮" to "dining", "交通" to "transit", "购物" to "shopping", "娱乐" to "entertainment",
            "居住" to "housing", "医疗" to "medical", "教育" to "education", "服饰" to "clothing",
            "日用" to "household", "通讯" to "phone", "人情" to "social", "其他" to "other"
        )
        private val income = mapOf(
            "工资" to "salary", "奖金" to "bonus", "礼物" to "gift",
            "退款" to "refund", "其他收入" to "other-income"
        )

        private fun defaults(direction: Direction) = if (direction == Direction.EXPENSE) expense else income
        fun isBuiltIn(category: CustomCategory) = category.name in defaults(category.direction)
    }

    private val library by lazy {
        requireNotNull(context.assets.list(ASSETS)).filter { it.endsWith(".png") }
            .mapTo(hashSetOf()) { it.removeSuffix(".png") }
    }

    private fun prefs(book: String) = context.getSharedPreferences("category-icons-${checkedBook(book)}", Context.MODE_PRIVATE)
    private fun orderPrefs(book: String) = context.getSharedPreferences("category-order-${checkedBook(book)}", Context.MODE_PRIVATE)
    private fun billPrefs(book: String) = context.getSharedPreferences("bill-icons-${checkedBook(book)}", Context.MODE_PRIVATE)
    private fun checkedBook(book: String) = book.also { require(bookPattern.matches(it)) { "账本标识无效" } }
    private fun key(category: CustomCategory) = "${category.direction.name.lowercase()}:${category.name}"
    private fun photoFile(book: String, digest: String): File {
        require(digestPattern.matches(digest)) { "图片标识无效" }
        return File(context.filesDir, "category-icons/${checkedBook(book)}/$digest.png")
    }

    fun state(book: String): JSONObject {
        val choices = JSONObject()
        prefs(book).all.forEach { (key, value) -> choices.put(key, value as String) }
        val order = JSONObject()
        val orderStore = orderPrefs(book)
        Direction.entries.forEach { dir ->
            val dirKey = dir.name.lowercase()
            val raw = orderStore.getString(dirKey, null)
            if (!raw.isNullOrBlank()) {
                runCatching { JSONArray(raw) }.getOrNull()?.let { order.put(dirKey, it) }
            }
        }
        return JSONObject().put("book", book).put("choices", choices).put("order", order)
    }

    @Synchronized
    fun saveOrder(book: String, direction: Direction, orderedNames: List<String>) {
        val clean = orderedNames.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        val arr = JSONArray(clean).toString()
        check(orderPrefs(book).edit().putString(direction.name.lowercase(), arr).commit()) {
            "分类排序保存失败"
        }
    }

    fun isBundledIcon(id: String) = id in library

    fun billIcon(book: String, uid: String): String? = billPrefs(book).getString(uid, null)

    fun saveBillIcon(book: String, uid: String, id: String) {
        val preferences = billPrefs(book)
        if (!preferences.edit().putString(uid, id).commit()) {
            preferences.edit().remove(uid).apply()
            error("本笔图标保存失败")
        }
    }

    fun readPhoto(book: String, digest: String): ByteArray? =
        photoFile(book, digest).takeIf(File::isFile)?.readBytes()

    fun drawable(book: String, direction: Direction, name: String): Drawable? {
        val reference = prefs(book).getString(key(CustomCategory(name, direction)), null)
            ?: (defaults(direction)[name] ?: "default")
        if (reference.startsWith(PHOTO_PREFIX)) {
            val file = photoFile(book, reference.removePrefix(PHOTO_PREFIX))
            return file.takeIf(File::isFile)?.inputStream()?.use { Drawable.createFromStream(it, file.name) }
        }
        val themeId = net.ankio.ledger.ui.theme.AppAppearance.current(context).id
        val assetsDir = when (themeId) {
            "theme-3" -> ASSETS_THEME_THREE
            "theme-2", "classic", "theme-0" -> ASSETS
            else -> "web/themes/$themeId/assets/category-icons"
        }
        val path = "$assetsDir/$reference.png"
        return net.ankio.ledger.ui.theme.ThemePackManager.openThemeStream(context, path).use { Drawable.createFromStream(it, path) }
    }

    fun preview(uri: Uri): String {
        val image = ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { decoder, info, _ ->
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            val width = info.size.width
            val height = info.size.height
            val ratio = (576.0 / maxOf(width, height)).coerceAtMost(1.0)
            decoder.setTargetSize((width * ratio).roundToInt().coerceAtLeast(1), (height * ratio).roundToInt().coerceAtLeast(1))
        }
        val size = minOf(image.width, image.height)
        val crop = Bitmap.createBitmap(image, (image.width - size) / 2, (image.height - size) / 2, size, size)
        val icon = Bitmap.createScaledBitmap(crop, SIZE, SIZE, true)
        try {
            val bytes = ByteArrayOutputStream().use { out ->
                check(icon.compress(Bitmap.CompressFormat.PNG, 100, out)) { "图片处理失败" }
                out.toByteArray()
            }
            return Base64.encodeToString(bytes, Base64.NO_WRAP)
        } finally {
            if (icon !== crop) icon.recycle()
            if (crop !== image) crop.recycle()
            image.recycle()
        }
    }

    @Synchronized
    fun save(book: String, category: CustomCategory, id: String, photo: String) {
        require(photo.length <= MAX_PHOTO_TEXT && (photo.isEmpty() || id.isEmpty())) { "图片数据无效" }
        require(id.isEmpty() || id in library) { "请选择图标库中的图标" }
        val preferences = prefs(book)
        val key = key(category)
        val before = preferences.getString(key, null)
        val value = if (photo.isEmpty()) id.takeIf { it.isNotEmpty() && it != (defaults(category.direction)[category.name] ?: "default") }
        else savePhoto(book, photo)
        if (value == before) return
        if (!preferences.edit().putString(key, value).commit()) {
            preferences.edit().putString(key, before).commit()
            removeUnusedPhoto(book, value)
            error("分类图标保存失败")
        }
        removeUnusedPhoto(book, before)
    }

    private fun savePhoto(book: String, photo: String): String {
        val bytes = Base64.decode(photo, Base64.NO_WRAP)
        val dimensions = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, dimensions)
        require(dimensions.outMimeType == "image/png" && dimensions.outWidth == SIZE && dimensions.outHeight == SIZE) {
            "请重新从相册选图"
        }
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        val target = photoFile(book, digest)
        if (!target.isFile) {
            val dir = requireNotNull(target.parentFile)
            check(dir.isDirectory || dir.mkdirs()) { "无法保存分类图片" }
            val temp = File.createTempFile("icon-", ".tmp", dir)
            try {
                temp.writeBytes(bytes)
                Files.move(temp.toPath(), target.toPath(), StandardCopyOption.ATOMIC_MOVE)
            } finally {
                temp.delete()
            }
        }
        return "$PHOTO_PREFIX$digest"
    }

    private fun removeUnusedPhoto(book: String, reference: String?) {
        if (reference == null || !reference.startsWith(PHOTO_PREFIX) || prefs(book).all.containsValue(reference)) return
        val file = photoFile(book, reference.removePrefix(PHOTO_PREFIX))
        if (file.isFile && !file.delete()) Log.w("CategoryIcons", "Could not remove an unused photo")
    }
}
