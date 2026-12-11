package net.ankio.ledger.privilege

import android.os.ParcelFileDescriptor
import kotlin.system.exitProcess

/** shell 服务：只读采集与收起系统面板，不注入点击、按键，不读写应用数据文件。 */
class PrivilegeUserService : IPrivilegeUserService.Stub() {
    override fun destroy() { exitProcess(0) }

    override fun foregroundPackage(): String = runCatching {
        val process = ProcessBuilder("sh", "-c", FOREGROUND_CMD)
            .redirectErrorStream(true).start()
        val output = process.inputStream.bufferedReader().use { it.readText() }
        process.waitFor()
        FOCUS.find(output)?.groupValues?.get(1).orEmpty()
    }.getOrDefault("")

    override fun screencap(): ParcelFileDescriptor? {
        val pipe = runCatching { ParcelFileDescriptor.createPipe() }.getOrNull() ?: return null
        val (readEnd, writeEnd) = pipe
        runCatching {
            Thread({
                var process: Process? = null
                try {
                    process = ProcessBuilder("screencap", "-p").redirectErrorStream(true).start()
                    process.inputStream.use { input ->
                        ParcelFileDescriptor.AutoCloseOutputStream(writeEnd).use { output ->
                            input.copyTo(output)
                        }
                    }
                    process.waitFor()
                } catch (_: Throwable) {
                    runCatching { writeEnd.close() }
                } finally {
                    runCatching { process?.destroy() }
                }
            }, "ledger-privilege-screencap").apply { isDaemon = true }.start()
            readEnd
        }.getOrElse {
            runCatching { readEnd.close() }; runCatching { writeEnd.close() }
            null
        }
        return readEnd
    }

    override fun collapseStatusBar(): Boolean = runCatching {
        val process = ProcessBuilder("cmd", "statusbar", "collapse")
            .redirectErrorStream(true).start()
        process.inputStream.bufferedReader().use { it.readText() }
        process.waitFor() == 0
    }.getOrDefault(false)

    private companion object {
        const val FOREGROUND_CMD = "timeout 3 dumpsys window | grep -E 'mCurrentFocus|mFocusedApp'"
        val FOCUS = Regex("(?:mCurrentFocus|mFocusedApp)=Window\\{[^}]*?\\s([\\w.]+)/")
    }
}
