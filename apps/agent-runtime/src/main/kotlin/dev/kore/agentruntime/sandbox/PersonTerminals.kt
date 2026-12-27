package dev.kore.agentruntime.sandbox

import java.io.FilterInputStream
import java.io.IOException
import java.io.InputStream
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap
import org.slf4j.LoggerFactory

private const val AUDIT_LOGGER = "dev.kore.agentruntime.audit"
private val LONGEST = Duration.ofHours(1)
private val CLOSE_WAIT = Duration.ofSeconds(1)

class AuditNotWritten : RuntimeException(
    "blocked: the audit log is off, so no terminal opens. " +
        "Ask the owner of agent-runtime to set the level of the logger $AUDIT_LOGGER to INFO.",
)

class PersonTerminalOpen(val id: String) : RuntimeException(
    "blocked: a terminal of the person is open in the agent sandbox $id. Close that terminal, then open a new one. " +
        "If its connection is lost, wait 2 minutes and open it again.",
)

fun interface PersonAudit {
    fun record(
        event: String,
        sandboxId: String,
    )
}

class LogPersonAudit : PersonAudit {
    private val audit = LoggerFactory.getLogger(AUDIT_LOGGER)

    override fun record(
        event: String,
        sandboxId: String,
    ) {
        if (!audit.isInfoEnabled) throw AuditNotWritten()
        audit.info("caller=person terminal={} sandbox={}", event, sandboxId)
    }
}

class PersonTerminals(
    private val audit: PersonAudit,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(PersonTerminals::class.java)
    private val open = ConcurrentHashMap<String, Place>()

    fun open(
        sandboxId: String,
        session: String,
        connect: () -> SandboxTerminal,
    ): SandboxTerminal {
        val place = Place(clock.instant(), session)
        if (open.putIfAbsent(sandboxId, place) != null) throw PersonTerminalOpen(sandboxId)
        try {
            audit.record("open", sandboxId)
        } catch (failed: RuntimeException) {
            open.remove(sandboxId, place)
            throw failed
        }
        val terminal = runCatching(connect).onFailure { release(sandboxId, place) }.getOrThrow()
        return Placed(terminal) { release(sandboxId, place) }.also { place.terminal = it }
    }

    fun close(sandboxId: String) {
        val terminal = open[sandboxId]?.terminal ?: return
        val closing = Thread.ofVirtual().start {
            runCatching(terminal::close).onFailure {
                log.warn(
                    "The terminal of the person in the agent sandbox {} did not close: {}. " +
                        "If this repeats, read the log of atenet-router.",
                    sandboxId,
                    it.javaClass.simpleName,
                    Trace(it),
                )
            }
        }
        if (!closing.join(CLOSE_WAIT)) {
            log.warn(
                "The terminal of the person in the agent sandbox {} is still closing, and the service goes on. " +
                    "If this repeats, read the log of atenet-router.",
                sandboxId,
            )
        }
    }

    fun closeStale(admits: (String) -> Boolean) {
        val oldest = clock.instant() - LONGEST
        open.forEach { (sandboxId, place) ->
            if (!place.since.isAfter(oldest) || !admits(sandboxId)) close(sandboxId)
        }
    }

    fun closeEnded(ended: (sandboxId: String, session: String) -> Boolean) {
        open.forEach { (sandboxId, place) -> if (ended(sandboxId, place.session)) close(sandboxId) }
    }

    fun closeAll() = open.keys.toList().forEach(::close)

    private fun release(
        sandboxId: String,
        place: Place,
    ) {
        if (!open.remove(sandboxId, place)) return
        runCatching { audit.record("close", sandboxId) }
            .onFailure {
                log.warn(
                    "The audit line of the closed terminal of {} is not written. " +
                        "Check the log setup of agent-runtime: set the logger {} to INFO.",
                    sandboxId,
                    AUDIT_LOGGER,
                    it,
                )
            }
    }

    private class Place(val since: Instant, val session: String) {
        @Volatile
        var terminal: SandboxTerminal? = null
    }

    private class Placed(
        private val terminal: SandboxTerminal,
        private val release: () -> Unit,
    ) : SandboxTerminal {
        override val accept = terminal.accept
        override val toSandbox = terminal.toSandbox
        override val fromSandbox: InputStream = Watched(terminal.fromSandbox, release)

        override fun close() {
            release()
            terminal.close()
        }
    }

    private class Watched(
        shown: InputStream,
        private val release: () -> Unit,
    ) : FilterInputStream(shown) {
        override fun read(): Int = watch { super.read() }

        override fun read(
            bytes: ByteArray,
            offset: Int,
            length: Int,
        ): Int = watch { super.read(bytes, offset, length) }

        private fun watch(read: () -> Int): Int =
            try {
                read().also { if (it < 0) release() }
            } catch (ended: IOException) {
                release()
                throw ended
            }
    }
}
