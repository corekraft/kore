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
        .mapNotNull { sweep(it) }

    private fun mustStop(record: SandboxRecord): Boolean = when (record.state) {
        SandboxState.HELD -> service.runEnded(record.spec.id)
        SandboxState.ARCHIVING -> true
        SandboxState.WARM, SandboxState.GONE -> false
    }

    private fun due(record: SandboxRecord): Boolean = record.state == SandboxState.HELD && expired(record)

    private fun sweep(record: SandboxRecord): ArchiveNotConfirmed? = try {
        val id = record.spec.id
        when {
            mustStop(record) -> service.stop(id)
            due(record) -> service.expire(id) { due(it) }
        }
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
