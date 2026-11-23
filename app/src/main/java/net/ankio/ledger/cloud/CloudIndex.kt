package net.ankio.ledger.cloud

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONObject

data class CloudBase(val version: Long, val hash: String)

class CloudIndex(context: Context, user: String) : SQLiteOpenHelper(context, "cloud-$user.db", null, 1) {
    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE items (kind TEXT NOT NULL,key TEXT NOT NULL,version INTEGER NOT NULL,hash TEXT NOT NULL,PRIMARY KEY(kind,key))")
        db.execSQL("CREATE TABLE state (key TEXT PRIMARY KEY,value TEXT NOT NULL)")
    }
    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = error("Unsupported cloud index migration")
    fun bases(): Map<String,CloudBase> = readableDatabase.rawQuery("SELECT kind,key,version,hash FROM items", null).use { c ->
        buildMap { while(c.moveToNext()) put("${c.getString(0)}:${c.getString(1)}", CloudBase(c.getLong(2),c.getString(3))) }
    }
    fun put(kind: String, key: String, version: Long, hash: String) {
        writableDatabase.insertWithOnConflict("items", null, ContentValues().apply {
            put("kind",kind);put("key",key);put("version",version);put("hash",hash)
        }, SQLiteDatabase.CONFLICT_REPLACE)
    }
    fun state(key: String): String? = readableDatabase.rawQuery("SELECT value FROM state WHERE key=?", arrayOf(key)).use { if(it.moveToFirst()) it.getString(0) else null }
    fun state(key: String, value: String?) {
        if(value==null) writableDatabase.delete("state","key=?",arrayOf(key))
        else writableDatabase.insertWithOnConflict("state",null,ContentValues().apply { put("key",key);put("value",value) },SQLiteDatabase.CONFLICT_REPLACE)
    }
    var cursor: Long
        get() = state("cursor")?.toLong() ?: 0
        set(value) = state("cursor",value.toString())
    var pending: JSONObject?
        get() = state("pending")?.let(::JSONObject)
        set(value) = state("pending",value?.toString())
}
