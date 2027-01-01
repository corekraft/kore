package dev.kore.lanes.push

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.line.RequestRead
import dev.kore.lanes.line.RequestSource
import dev.kore.lanes.line.SourceRequest
import java.time.Duration
import java.time.Instant

class LaneSubjectPushJob(
    private val flags: FlagSource,
    private val requests: RequestSource,
    private val port: LaneSubjectPort,
    private val now: () -> Instant,
    private val log: (String) -> Unit,
    private val fieldsFor: (String, List<SourceRequest>) -> SourceFields = { _, _ -> SourceFields() },
    private val build: (String, List<SourceRequest>, Instant, SourceFields) -> SubjectBuild = { product, requested, moment, fields ->
        buildSubject(product, requested, moment, fields)
    },
) {
    private val pushed = mutableMapOf<String, Pushed>()

    @Synchronized
    fun run() {
        if (!isOn(FLAG, flags)) return
        val read =
            when (val outcome = requests.read()) {
                is RequestRead.Refused -> {
                    log("read-refused ${outcome.code}: ${outcome.message}")
                    return
                }
                is RequestRead.Done -> outcome
            }
        val moment = now()
        val allRequests = read.requests
        val byProduct = allRequests.groupBy { it.product }
        for (product in (byProduct.keys + pushed.keys).sorted()) {
            val fields = fieldsFor(product, allRequests)
            when (val built = build(product, byProduct[product].orEmpty(), moment, fields)) {
                is SubjectBuild.Refused -> log("${built.code} $product: ${built.message}")
                is SubjectBuild.Built -> {
                    built.notices.forEach(log)
                    pushIfDue(product, built.subject, moment)
                }
            }
        }
    }

    private fun pushIfDue(product: String, subject: LaneSubject, moment: Instant) {
        val body = subject.copy(observedAt = "").toJson()
        val last = pushed[product]
        if (last != null && last.body == body && Duration.between(last.at, moment) < HEARTBEAT) return
        when (val result = port.push(subject)) {
            is PushResult.Accepted -> pushed[product] = Pushed(body, moment)
            is PushResult.Failed -> log("push-failed $product: ${result.message}")
        }
    }

    private class Pushed(val body: String, val at: Instant)

    private companion object {
        const val FLAG = "lanes-undercurrent-push"
        val HEARTBEAT: Duration = Duration.ofMinutes(60)
    }
}
