package net.ankio.ledger.data

import android.database.sqlite.SQLiteDatabase

internal object PlanIdentity {
    const val SQL_UUID = """lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' ||
        substr(hex(randomblob(2)),2) || '-' || substr('89ab',1+(random() & 3),1) ||
        substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6)))"""

    fun addSavingsUids(db: SQLiteDatabase) {
        for (table in listOf("savings_goals", "savings_deposits", "savings_withdrawals")) {
            db.execSQL("ALTER TABLE $table ADD COLUMN uid TEXT NOT NULL DEFAULT ''")
            db.execSQL("UPDATE $table SET uid=$SQL_UUID")
            db.execSQL("CREATE UNIQUE INDEX ${table}_uid ON $table(uid)")
        }
    }
}
