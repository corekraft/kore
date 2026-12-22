package dev.kore.agentruntime.flags

import java.io.IOException
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService

class FlaggerSource(baseUrl: String, keyFile: String) : FlagSource, AutoCloseable {
    private val flags = AppFlags.withOfrep(baseUrl, readKey(keyFile))
    private val refresher: ScheduledExecutorService = Executors.newSingleThreadScheduledExecutor { task ->
        Thread(task, "flagger-refresh").apply { isDaemon = true }
    }

    init {
        flags.startRefresh(refresher)
    }

    override fun isOn(flag: String, subject: String): Boolean = flags.isOn(flag, subject)

    override fun close() {
        refresher.shutdownNow()
    }

    private companion object {
        fun readKey(keyFile: String): String {
            val key = try {
                Files.readString(Path.of(keyFile)).trim()
            } catch (unreadable: IOException) {
                throw IllegalStateException(
                    "The key file of Flagger, $keyFile, cannot be read. Mount the app key of agent-runtime there, " +
                        "or leave agent-runtime.flagger.base-url empty to read flags.yaml.",
                    unreadable,
                )
            }
            check(key.isNotEmpty()) { "The key file of Flagger, $keyFile, is empty. Put the app key of agent-runtime in it." }
            return key
        }
    }
}
