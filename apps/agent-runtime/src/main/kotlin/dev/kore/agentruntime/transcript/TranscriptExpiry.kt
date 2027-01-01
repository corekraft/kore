package dev.kore.agentruntime.transcript

import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.TRANSCRIPT_DELETION
import java.time.Clock
import java.time.Duration
import java.time.Instant

val TRANSCRIPT_KEPT: Duration = Duration.ofDays(14)

sealed interface SandboxEnd {
    data class Ended(val suborg: String, val endedAt: Instant, val marked: Boolean) : SandboxEnd

    data object Running : SandboxEnd

    data object Unconfirmed : SandboxEnd
}

fun interface SandboxEnds {
    fun endWithMarkOrUnconfirmed(sandbox: String): SandboxEnd
}

class TranscriptExpiry(
    private val store: TranscriptFileStore,
    private val clock: Clock,
    private val flags: FlagSource,
    private val ends: SandboxEnds,
) {
    fun sweep(): List<String> {
        val now = clock.instant()
        return store.sandboxes().filter { sandbox ->
            val end = ends.endWithMarkOrUnconfirmed(sandbox)
            end is SandboxEnd.Ended &&
                !end.marked &&
                flags.isOn(TRANSCRIPT_DELETION, end.suborg) &&
                !now.isBefore(end.endedAt.plus(TRANSCRIPT_KEPT))
        }.onEach { store.remove(it) }
    }
}
