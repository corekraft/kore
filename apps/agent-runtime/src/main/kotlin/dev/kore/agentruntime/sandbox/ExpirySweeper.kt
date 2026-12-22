package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.time.Duration

class ExpirySweeper(
    private val service: SandboxService,
    private val settings: AgentRuntimeSettings,
    private val clock: Clock,
) {
    fun sweep(): List<ArchiveNotConfirmed> = (settings.quotas.keys + service.startedSuborgs())
        .flatMap { service.records(it) }
        .filter { due(it) }
        .mapNotNull { expire(it.spec.id) }

    private fun due(record: SandboxRecord): Boolean = when (record.state) {
        SandboxState.HELD -> expired(record)
        SandboxState.ARCHIVING -> record.endedBy == SandboxEnd.EXPIRY
        SandboxState.WARM, SandboxState.GONE -> false
    }

    private fun expire(id: String): ArchiveNotConfirmed? = try {
        service.expire(id)
        null
    } catch (unconfirmed: ArchiveNotConfirmed) {
        unconfirmed
    }

    private fun expired(record: SandboxRecord): Boolean {
        val now = clock.instant()
        val idle = Duration.between(record.lastActiveAt, now) >= Duration.ofHours(settings.expiry.idleHours.toLong())
        val old = Duration.between(record.startedAt, now) >= Duration.ofHours(settings.expiry.aliveHours.toLong())
        return idle || old
    }
}
