package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import org.slf4j.LoggerFactory

class ExpirySweeper(
    private val service: SandboxService,
    private val settings: AgentRuntimeSettings,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(ExpirySweeper::class.java)
    private val rules = EndRules(settings.expiry)

    fun sweep(): List<ArchiveNotConfirmed> {
        val suborgs = settings.quotas.keys + service.startedSuborgs()
        service.tellUnreadable(suborgs)
        service.finishEnds()
        return suborgs.flatMap { service.records(it) }.mapNotNull { sweep(it) }
    }

    private fun mustStop(record: SandboxRecord): Boolean = when (record.state) {
        SandboxState.HELD -> service.runEnded(record.spec.id)
        SandboxState.ARCHIVING -> true
        SandboxState.WARM, SandboxState.GONE -> false
    }

    private fun due(record: SandboxRecord): Boolean =
        record.state == SandboxState.HELD && rules.due(record, clock.instant(), service::hasSignedIn)

    private fun warned(record: SandboxRecord): Boolean =
        record.state == SandboxState.HELD && !rules.takesNewTickets(record, clock.instant())

    private fun sweep(record: SandboxRecord): ArchiveNotConfirmed? = try {
        val id = record.spec.id
        when {
            mustStop(record) -> service.stop(id)
            due(record) -> service.expire(id) { due(it) }
            warned(record) -> service.archiveAtWarning(id)
        }
        null
    } catch (unconfirmed: ArchiveNotConfirmed) {
        unconfirmed
    } catch (failed: RuntimeException) {
        log.warn("The sweep tries the agent sandbox {} again: {}", record.spec.id, failed.message, failed)
        null
    }
}
