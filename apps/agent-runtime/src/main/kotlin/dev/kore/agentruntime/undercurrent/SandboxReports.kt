package dev.kore.agentruntime.undercurrent

import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SANDBOX_REPORTS
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.work.WorkState
import dev.kore.agentruntime.work.WorkStatus
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.concurrent.Executor

class SandboxReports(
    private val port: ReportPort,
    private val flags: FlagSource,
    private val clock: Clock,
    private val runs: Executor,
    private val log: ReportLog,
) {
    private val works = HashMap<String, WorkState>()
    private val tickets = HashMap<String, Int>()
    private val changes = HashMap<String, Long>()
    private val tracks = HashMap<String, Track>()
    private val ended = LinkedHashSet<String>()
    private val refusals = LinkedHashSet<Pair<String, String>>()

    fun sandboxChanged(record: SandboxRecord, stored: WorkStatus? = null) = sandboxChanged(record) { stored }

    fun sandboxChanged(record: SandboxRecord, stored: () -> WorkStatus?) {
        if (!flags.isOn(SANDBOX_REPORTS, record.spec.suborg)) return
        if (record.holder == null) return
        if (record.spec.product == WARM_PLACEHOLDER && record.spec.lane == WARM_PLACEHOLDER && record.spec.idea == WARM_PLACEHOLDER) {
            return
        }
        val readChange = synchronized(this) { changes[record.spec.id] ?: 0L }
        val work = stored()
        val state = synchronized(this) {
            if (work != null && (changes[record.spec.id] ?: 0L) == readChange) {
                works[record.spec.id] = work.state
                tickets[record.spec.id] = work.ticket
            }
            reportStateOf(record.state, record.runState, works[record.spec.id])
        } ?: return
        observe(
            SandboxObservation(
                suborg = record.spec.suborg,
                sandbox = record.spec.id,
                product = record.spec.product,
                lane = record.spec.lane,
                idea = record.spec.idea,
                state = state,
                ticket = null,
            ),
        )
    }

    fun workChanged(
        suborg: String,
        sandbox: String,
        product: String,
        lane: String,
        idea: String,
        status: WorkStatus,
    ) {
        if (!flags.isOn(SANDBOX_REPORTS, suborg)) return
        synchronized(this) {
            works[sandbox] = status.state
            changes[sandbox] = (changes[sandbox] ?: 0L) + 1
        }
        observe(
            SandboxObservation(
                suborg = suborg,
                sandbox = sandbox,
                product = product,
                lane = lane,
                idea = idea,
                state = reportStateOfWork(status.state),
                ticket = status.ticket,
            ),
        )
    }

    fun observe(observation: SandboxObservation) {
        if (!flags.isOn(SANDBOX_REPORTS, observation.suborg)) return
        val sandbox = observation.sandbox
        val link = synchronized(this) {
            observation.ticket?.let { tickets[sandbox] = it }
            linkOf(tickets[sandbox], observation.idea)
        }
        val report = checked(observation, link) ?: return
        val fresh = synchronized(this) { remember(observation.suborg, report) }
        if (fresh) runs.execute { deliver(sandbox) }
    }

    fun tick() {
        val now = clock.instant()
        val candidates = synchronized(this) { tracks.map { (sandbox, track) -> sandbox to track.suborg } }
        val enabled = candidates.filter { (_, suborg) -> flags.isOn(SANDBOX_REPORTS, suborg) }.map { it.first }
        val due = synchronized(this) {
            enabled.filter { dueAt(it, now) }.onEach { sandbox -> tracks[sandbox]?.failed = false }
        }
        due.forEach { sandbox -> runs.execute { deliver(sandbox) } }
    }

    private fun remember(suborg: String, report: SandboxReport): Boolean {
        val track = tracks[report.sandbox]
        return when {
            report.sandbox in ended -> false

            track == null -> {
                tracks[report.sandbox] = Track(suborg, report)
                true
            }

            track.wanted.state == ReportState.ENDED -> false

            track.wanted.state == report.state && track.wanted.workLink == report.workLink -> false

            else -> {
                track.wanted = report
                track.accepted = false
                true
            }
        }
    }

    private fun dueAt(sandbox: String, now: Instant): Boolean {
        val track = tracks[sandbox] ?: return false
        if (!track.accepted) return true
        if (Duration.between(track.acceptedAt, now) < PERIOD) return false
        track.wanted = track.wanted.copy(observedAt = now)
        track.accepted = false
        return true
    }

    private fun deliver(sandbox: String) {
        val report = synchronized(this) {
            val track = tracks[sandbox] ?: return
            if (!flags.isOn(SANDBOX_REPORTS, track.suborg)) return
            if (track.accepted || track.inFlight || track.failed) return
            track.inFlight = true
            track.wanted
        }
        when (val answer = answerOf(report)) {
            ReportAnswer.Accepted -> synchronized(this) {
                accepted(sandbox, report)
                tracks[sandbox]?.inFlight = false
            }
            is ReportAnswer.Failed -> {
                synchronized(this) {
                    tracks[sandbox]?.let {
                        it.inFlight = false
                        it.failed = true
                    }
                }
                log.warn(
                    "The Undercurrent report of the state ${report.state.word} of the agent sandbox ${report.sandbox} " +
                        "of the product ${report.product} is not sent. ${answer.cause} " +
                        "It is sent again at the next round.",
                )
            }
            null -> synchronized(this) {
                tracks[sandbox]?.let {
                    it.inFlight = false
                    it.failed = true
                }
            }
        }
        val again = synchronized(this) {
            val track = tracks[sandbox] ?: return@synchronized false
            !track.accepted && !track.failed
        }
        if (again) runs.execute { deliver(sandbox) }
    }

    private fun answerOf(report: SandboxReport): ReportAnswer? =
        try {
            port.send(report)
        } catch (failure: RuntimeException) {
            log.error(
                "The Undercurrent report of the state ${report.state.word} of the agent sandbox ${report.sandbox} " +
                    "of the product ${report.product} failed with a defect. " +
                    "It is sent again at the next round.",
                failure,
            )
            null
        }

    private fun accepted(sandbox: String, report: SandboxReport) {
        val track = tracks[sandbox] ?: return
        if (track.wanted != report) return
        track.accepted = true
        track.acceptedAt = report.observedAt
        if (report.state == ReportState.ENDED) {
            tracks.remove(sandbox)
            works.remove(sandbox)
            tickets.remove(sandbox)
            changes.remove(sandbox)
            ended.addBounded(sandbox)
        }
    }

    private fun <T> LinkedHashSet<T>.addBounded(value: T): Boolean {
        val fresh = add(value)
        if (size > CAP) remove(first())
        return fresh
    }

    private fun linkOf(remembered: Int?, idea: String): String? =
        (remembered ?: idea.toIntOrNull())?.takeIf { it >= 1 }?.let { ISSUE_LINK_PREFIX + it }

    private fun checked(observation: SandboxObservation, link: String?): SandboxReport? {
        val named = listOf("product" to observation.product, "lane" to observation.lane, "sandbox" to observation.sandbox)
        named.firstOrNull { (_, value) -> !isName(value) }?.let { (field, _) ->
            val change = if (field == "sandbox") {
                "The start request has no field sandbox; the service makes its id."
            } else {
                "Send the start with another $field."
            }
            refuse(
                observation,
                "The field $field of the agent sandbox ${observation.sandbox} must be a name of 1 to $NAME_LIMIT characters, " +
                    "with lower-case letters, digits and hyphens, and no run of 20 hex characters. $change " +
                    "The name is not shortened.",
            )
            return null
        }
        if (link == null) {
            refuse(
                observation,
                "The field workItem.link of the agent sandbox ${observation.sandbox} for product ${observation.product} " +
                    "has no issue number. Start the work with a ticket, or give the idea a number, " +
                    "then the next report sends.",
            )
            return null
        }
        return SandboxReport(
            observedAt = clock.instant().truncatedTo(ChronoUnit.SECONDS),
            product = observation.product,
            lane = observation.lane,
            sandbox = observation.sandbox,
            state = observation.state,
            workLink = link,
        )
    }

    private fun refuse(observation: SandboxObservation, reason: String) {
        val fresh = synchronized(this) { refusals.addBounded(observation.sandbox to reason) }
        if (fresh) log.warn("An Undercurrent report is not sent. $reason")
    }

    private class Track(val suborg: String, var wanted: SandboxReport) {
        var accepted: Boolean = false
        var acceptedAt: Instant = Instant.EPOCH
        var inFlight: Boolean = false
        var failed: Boolean = false
    }

    internal companion object {
        const val CAP = 10000
        val PERIOD: Duration = Duration.ofMinutes(30)
        const val WARM_PLACEHOLDER = "warm"
    }
}
