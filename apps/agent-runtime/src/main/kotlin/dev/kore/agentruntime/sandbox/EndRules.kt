package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Duration
import java.time.Instant

private val WARNING = Duration.ofHours(2)

internal class EndRules(private val expiry: AgentRuntimeSettings.Expiry) {
    fun due(record: SandboxRecord, now: Instant, hasSignedIn: (String) -> Boolean): Boolean {
        if (now >= idleEnd(record) || now >= lastEnd(record)) return true
        if (!record.spec.signIn) return false
        return now >= after(record.startedAt, expiry.signInIdleHours) && !hasSignedIn(record.spec.id)
    }

    fun cause(record: SandboxRecord, now: Instant): EndCause = when {
        now >= lastEnd(record) -> EndCause.LAST_END
        now >= idleEnd(record) -> EndCause.IDLE
        else -> EndCause.NO_SIGN_IN
    }

    fun warning(record: SandboxRecord, now: Instant, hasSignedIn: (String) -> Boolean): String? {
        if (!record.spec.signIn || record.state != SandboxState.HELD) return null
        val last = lastEnd(record)
        val idle = idleEnd(record)
        val unsigned = after(record.startedAt, expiry.signInIdleHours)
        return when {
            now >= unsigned - WARNING && !hasSignedIn(record.spec.id) -> "ends at $unsigned with no sign-in; sign in before then"
            idle < last && now >= idle - WARNING -> "ends at $idle with no work; an opening of its terminal is work"
            now >= last - WARNING -> "ends at $last, its last end; its lane takes no new ticket"
            else -> null
        }
    }

    fun takesNewTickets(record: SandboxRecord, now: Instant): Boolean =
        !record.spec.signIn || now < lastEnd(record) - WARNING

    fun pastLastEnd(record: SandboxRecord, now: Instant): Boolean = now >= lastEnd(record)

    private fun idleEnd(record: SandboxRecord): Instant =
        after(record.lastActiveAt, if (record.spec.signIn) expiry.signInIdleHours else expiry.idleHours)

    fun lastEnd(record: SandboxRecord): Instant =
        after(record.startedAt, if (record.spec.signIn) expiry.signInAliveHours else expiry.aliveHours)

    private fun after(from: Instant, hours: Int): Instant = from.plus(Duration.ofHours(hours.toLong()))
}
