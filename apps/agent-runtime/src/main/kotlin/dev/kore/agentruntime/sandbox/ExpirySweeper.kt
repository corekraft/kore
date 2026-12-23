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
        service.closePersonTerminals()
        val suborgs = settings.quotas.keys + service.startedSuborgs()
        service.tellUnreadable(suborgs)
        service.finishEnds()
        service.retryRevokes()
        suborgs.forEach(service::endLost)
        val defects = mutableListOf<RuntimeException>()
        val unconfirmed = suborgs.flatMap { service.records(it) }.mapNotNull { sweep(it, defects) }
        defects.firstOrNull()?.let { first ->
            defects.drop(1).forEach(first::addSuppressed)
            throw first
        }
        return unconfirmed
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

    private fun sweep(record: SandboxRecord, defects: MutableList<RuntimeException>): ArchiveNotConfirmed? = try {
        val id = record.spec.id
        when {
            record.spec.signIn && service.endFaulted(record.spec.suborg, id) -> Unit
            mustStop(record) -> service.stop(id)
            due(record) -> service.expire(id) { due(it) }
            warned(record) -> service.archiveAtWarning(id)
        }
        null
    } catch (unconfirmed: ArchiveNotConfirmed) {
        unconfirmed
    } catch (unrevoked: WorkerNotRevoked) {
        tryAgain(record, unrevoked)
    } catch (failed: SandboxActionFailed) {
        tryAgain(record, failed)
    } catch (defect: RuntimeException) {
        defects += defect
        null
    }

    private fun tryAgain(record: SandboxRecord, failed: RuntimeException): ArchiveNotConfirmed? {
        log.warn("The sweep tries the agent sandbox {} again: {}", record.spec.id, failed.message, failed)
        return null
    }
}
