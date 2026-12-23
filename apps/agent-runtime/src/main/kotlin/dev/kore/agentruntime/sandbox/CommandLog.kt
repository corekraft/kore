package dev.kore.agentruntime.sandbox

import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

private const val KEPT_RESULTS = 32

interface CommandMarks {
    fun add(sandboxId: String, key: String, command: String): String?

    fun remove(sandboxId: String, key: String)

    fun forget(sandboxId: String)
}

class MemoryCommandMarks : CommandMarks {
    private val marks = ConcurrentHashMap<Pair<String, String>, String>()

    override fun add(sandboxId: String, key: String, command: String): String? =
        marks.putIfAbsent(sandboxId to key, command)

    override fun remove(sandboxId: String, key: String) {
        marks.remove(sandboxId to key)
    }

    override fun forget(sandboxId: String) {
        marks.keys.removeIf { it.first == sandboxId }
    }
}

class CommandKeyReused : RuntimeException(
    "blocked: an earlier command with this Idempotency-Key is another one; send a new Idempotency-Key",
)

class CommandStillRuns : RuntimeException(
    "blocked: the command of this Idempotency-Key still runs; send the same key again later",
)

class CommandOutcomeUnknown : RuntimeException(
    "blocked: a command with this Idempotency-Key was started, and the service has no result of it. " +
        "Check what it did, then send a new Idempotency-Key.",
)

class CommandLog(private val marks: CommandMarks = MemoryCommandMarks()) {
    private val results = object : LinkedHashMap<Pair<String, String>, CommandResult>() {
        override fun removeEldestEntry(eldest: Map.Entry<Pair<String, String>, CommandResult>) = size > KEPT_RESULTS
    }

    private val running = mutableSetOf<Pair<String, String>>()

    fun once(sandboxId: String, key: String, command: String, run: () -> CommandResult): CommandResult {
        val entry = sandboxId to digest(key)
        begin(entry, digest(command))?.let { return it }
        var mayHaveRun = true
        try {
            return run().also { keep(entry, it) }
        } catch (failed: SandboxActionFailed) {
            mayHaveRun = failed.mayHaveRun
            throw failed
        } catch (refused: SandboxActionUnavailable) {
            mayHaveRun = false
            throw refused
        } finally {
            end(entry, mayHaveRun)
        }
    }

    @Synchronized
    fun forget(sandboxId: String) {
        results.keys.removeIf { it.first == sandboxId }
        marks.forget(sandboxId)
    }

    @Synchronized
    private fun begin(entry: Pair<String, String>, asked: String): CommandResult? {
        val before = marks.add(entry.first, entry.second, asked)
        if (before == null) {
            running += entry
            return null
        }
        if (before != asked) throw CommandKeyReused()
        if (entry in running) throw CommandStillRuns()
        return results[entry] ?: throw CommandOutcomeUnknown()
    }

    @Synchronized
    private fun keep(entry: Pair<String, String>, result: CommandResult) {
        results[entry] = result
    }

    @Synchronized
    private fun end(entry: Pair<String, String>, mayHaveRun: Boolean) {
        running -= entry
        if (!mayHaveRun) marks.remove(entry.first, entry.second)
    }

    private fun digest(text: String): String =
        MessageDigest.getInstance("SHA-256").digest(text.toByteArray()).toHexString()
}
