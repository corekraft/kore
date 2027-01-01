package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.undercurrent.SandboxReports
import dev.kore.agentruntime.work.RelayFailed
import dev.kore.agentruntime.work.TicketWork
import dev.kore.agentruntime.work.WorkStatus
import java.time.Clock
import org.slf4j.LoggerFactory

class ExpirySweeper(
    private val service: SandboxService,
    private val settings: AgentRuntimeSettings,
    private val clock: Clock,
    private val reports: SandboxReports? = null,
    private val ticketWork: TicketWork? = null,
) {
    private val log = LoggerFactory.getLogger(ExpirySweeper::class.java)
    private val rules = EndRules(settings.expiry)

    fun sweep(): List<ArchiveNotConfirmed> {
        val suborgs = settings.quotas.keys + service.startedSuborgs()
        val defects = mutableListOf<RuntimeException>()
        step("send the sandbox reports", defects) { reports?.tick() }
        step("close the terminals of the person", defects) { service.closePersonTerminals() }
        step("tell of unreadable records", defects) { service.tellUnreadable(suborgs) }
        step("finish the ends that started", defects) { service.finishEnds() }
        step("revoke the worker identities", defects) { service.retryRevokes() }
        suborgs.forEach { suborg -> step("end the lost ones of $suborg", defects) { service.endLost(suborg) } }
        val records = suborgs.flatMap { suborg ->
            step("list the agent sandboxes of $suborg", defects) { service.records(suborg) }.orEmpty()
        }
        records.forEach { record ->
            step("observe the stored agent sandbox ${record.spec.id} for reports", defects) {
                reports?.sandboxChanged(record) { storedWork(record) }
            }
        }
        val unconfirmed = records.mapNotNull { sweep(it, defects) }
        defects += service.takeDefects()
        defects.firstOrNull()?.let { first ->
            val thrown = Trace(first)
            defects.drop(1).forEach { thrown.addSuppressed(Trace(it)) }
            throw thrown
        }
        return unconfirmed
    }

    private fun <T> step(what: String, defects: MutableList<RuntimeException>, run: () -> T): T? = try {
        run()
    } catch (failed: SandboxActionFailed) {
        log.warn("The sweep failed to {}, and tries again: {}", what, failed.withoutOutput)
        null
    } catch (defect: RuntimeException) {
        defects += defect
        null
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

    private fun storedWork(record: SandboxRecord): WorkStatus? {
        if (record.state != SandboxState.HELD) return null
        val work = ticketWork ?: return null
        return try {
            val ticket = work.currentTicket(record.spec.id) ?: return null
            work.state(record.spec.id, ticket)
        } catch (failed: RelayFailed) {
            log.warn(
                "The sweep reads no work state of the agent sandbox {}. The relay to the agent sandbox failed to answer. " +
                    "The sweep observes the sandbox with its stored work state and tries the read again at the next round. " +
                    "If the read fails again, ask the owner of agent-runtime.",
                record.spec.id,
                failed,
            )
            work.storedStatus(record.spec.id)
        }
    }

    private fun sweep(record: SandboxRecord, defects: MutableList<RuntimeException>): ArchiveNotConfirmed? = try {
        val id = record.spec.id
        when {
            record.state == SandboxState.HELD && service.endIsPending(id) -> Unit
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
        log.warn("The sweep tries the agent sandbox {} again: {}", record.spec.id, withoutOutput(failed))
        return null
    }
}
