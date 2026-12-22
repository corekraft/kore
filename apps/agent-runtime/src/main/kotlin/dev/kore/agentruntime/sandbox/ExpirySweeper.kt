package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.time.Duration

class ExpirySweeper(
    private val service: SandboxService,
    private val settings: AgentRuntimeSettings,
    private val clock: Clock,
) {
    fun sweep() {
        (settings.quotas.keys + service.startedSuborgs())
            .flatMap { service.records(it) }
            .filter { it.state == SandboxState.HELD && expired(it) }
            .forEach { service.expire(it.spec.id) }
    }

    private fun expired(record: SandboxRecord): Boolean {
        val now = clock.instant()
        val idle = Duration.between(record.lastActiveAt, now) >= Duration.ofHours(settings.expiry.idleHours.toLong())
        val old = Duration.between(record.startedAt, now) >= Duration.ofHours(settings.expiry.aliveHours.toLong())
        return idle || old
    }
}
