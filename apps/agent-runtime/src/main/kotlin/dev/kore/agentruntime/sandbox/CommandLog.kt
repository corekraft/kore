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

class CommandOutcomeUnknown : RuntimeException(
    "blocked: a command with this Idempotency-Key was started, and the service has no result of it. " +
        "Check what it did, then send a new Idempotency-Key.",
)

class CommandLog(private val marks: CommandMarks = MemoryCommandMarks()) {
    private val results = object : LinkedHashMap<Pair<String, String>, CommandResult>() {
        override fun removeEldestEntry(eldest: Map.Entry<Pair<String, String>, CommandResult>) = size > KEPT_RESULTS
    }

    @Synchronized
    fun begin(sandboxId: String, key: String, command: String): CommandResult? {
        val asked = digest(command)
        val before = marks.add(sandboxId, digest(key), asked) ?: return null
        if (before != asked) throw CommandKeyReused()
        return results[sandboxId to digest(key)] ?: throw CommandOutcomeUnknown()
    }

    @Synchronized
    fun finish(sandboxId: String, key: String, result: CommandResult) {
        results[sandboxId to digest(key)] = result
    }

    @Synchronized
    fun abandon(sandboxId: String, key: String) = marks.remove(sandboxId, digest(key))

    @Synchronized
    fun forget(sandboxId: String) {
        results.keys.removeIf { it.first == sandboxId }
        marks.forget(sandboxId)
    }

    private fun digest(text: String): String =
        MessageDigest.getInstance("SHA-256").digest(text.toByteArray()).toHexString()
}
